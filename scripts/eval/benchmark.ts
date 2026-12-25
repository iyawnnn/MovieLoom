// Fixed recommendation benchmark: 50 prompts (some are whole conversations) run through the catalog retrieval that feeds
// the companion, scored by deterministic checks against the films' own data (labels, runtime, country, credits, series,
// Wikipedia lead). No AI call is made, so it is free and repeatable; a model can only re-order or drop what retrieval
// offers, so a film that fails here is one the model could be handed.
//   node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/eval/benchmark.ts <label> [--print]
// Writes docs/eval/benchmark-<label>.json. Read-only against the dev database.
import { writeFileSync, mkdirSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { connect } from '../ingest/lib';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';

const db = connect();

interface Fact {
	id: string;
	title: string;
	year: number | null;
	runtime: number | null;
	countries: string[];
	languages: string[];
	genres: string[];
	lead: string;
	directors: string[];
	cast: string[];
	series: string[];
}
interface Turn {
	message: string;
	picks: Fact[];
	candidates: number;
	notes: string[];
	intent: Record<string, unknown>;
}
interface Ctx {
	turns: Turn[];
	last: Turn;
	picks: Fact[];
	all: Fact[];
}
interface Case {
	id: number;
	group: string;
	turns: string[];
	/** Viewer with the Mature setting on (default for the benchmark, which judges relevance); false is the signed-out default. */
	mature: boolean;
	/** Failures; empty means the case passes. */
	check: (c: Ctx) => string[];
}

const SUPERNATURAL =
	/ghost|demon|devil|satan|possess|haunt|supernatural|paranormal|occult|spirit|witch|curse|exorcis|vampir|werewol|zombi|undead|poltergeist|afterlife|resurrect|reincarnat|sorcer/i;
const text = (f: Fact) => `${f.title} ${f.lead} ${f.genres.join(' ')}`;
// A film is of a genre when its labels or the first sentence of its Wikipedia lead say so; Wikidata labels are uneven
// ("action comedy" in the lead, "comedy film" alone in the labels).
const has = (f: Fact, re: RegExp) => re.test(f.genres.join(' ')) || re.test(f.lead.slice(0, 220));
const years = (fs: Fact[]) => fs.flatMap((f) => (f.year === null ? [] : [f.year]));

// Small combinators: each returns the failure messages for one property of the picks.
const atLeast = (c: Ctx, n: number) =>
	c.picks.length >= n ? [] : [`only ${c.picks.length} picks (need ${n})`];
const every = (c: Ctx, what: string, ok: (f: Fact) => boolean) =>
	c.picks.filter((f) => !ok(f)).map((f) => `${f.title} (${f.year}): ${what}`);
const noRepeat = (c: Ctx) => {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const f of c.all) {
		if (seen.has(f.id)) out.push(`${f.title} repeated`);
		seen.add(f.id);
	}
	return out;
};
const notTitled = (c: Ctx, re: RegExp) =>
	c.picks.filter((f) => re.test(f.title)).map((f) => `${f.title}: should not be offered`);

const carriesExclusions = (c: Ctx) =>
	Object.entries(c.last.intent).some(
		([k, v]) => /exclude/i.test(k) && Array.isArray(v) && v.length > 0
	);
const CASES: Case[] = [];
const add = (group: string, turns: string | string[], check: (c: Ctx) => string[], mature = true) =>
	CASES.push({
		id: CASES.length + 1,
		group,
		turns: Array.isArray(turns) ? turns : [turns],
		mature,
		check
	});
const ex = (c: Ctx, re: RegExp = SUPERNATURAL) =>
	every(c, 'ruled out by the request', (f) => !re.test(text(f)));

// ---- explicit exclusions ------------------------------------------------------------------------------------------------
add('exclusion', 'horror movies without ghosts, demons, or supernatural elements', (c) => [
	...atLeast(c, 3),
	...ex(c),
	...every(c, 'not horror', (f) => has(f, /horror|thriller/i) || /horror/i.test(f.lead))
]);
add('exclusion', 'I want a scary movie but nothing supernatural', (c) => [
	...atLeast(c, 3),
	...ex(c)
]);
add('exclusion', 'horror without ghosts', (c) => [
	...atLeast(c, 3),
	...ex(c, /ghost|haunt|spirit|poltergeist/i)
]);
add('exclusion', 'horror movies but no zombies or vampires', (c) => [
	...atLeast(c, 3),
	...ex(c, /zombi|vampir|undead/i)
]);
add('exclusion', 'action movies but not superhero ones', (c) => [
	...atLeast(c, 3),
	...every(c, 'a superhero film', (f) => !/superhero|marvel|dc comics|avenger/i.test(text(f))),
	...every(c, 'not action', (f) => has(f, /action/i))
]);
add('exclusion', 'comedies with no romance', (c) => [
	...atLeast(c, 3),
	...every(c, 'romance', (f) => !has(f, /romance|romantic/i) && !/romantic/i.test(f.lead)),
	...every(c, 'not a comedy', (f) => has(f, /comedy/i))
]);
add('exclusion', 'Christopher Nolan movies excluding Batman', (c) => [
	...atLeast(c, 3),
	...every(c, 'not by Nolan', (f) => f.directors.some((d) => /nolan/i.test(d))),
	...notTitled(c, /batman|dark knight/i)
]);
add('exclusion', 'family movies that are not animated', (c) => [
	...atLeast(c, 3),
	...every(c, 'animated', (f) => !has(f, /animat/i))
]);
add('exclusion', 'thrillers without violence', (c) => [
	...atLeast(c, 3),
	...every(c, 'violent per its description', (f) => !/violen|gore|brutal|slasher/i.test(text(f)))
]);

// ---- "like X" -----------------------------------------------------------------------------------------------------------
add('similar', 'movies like Shutter Island with psychological twists', (c) => [
	...atLeast(c, 3),
	...notTitled(c, /shutter island/i),
	...every(c, 'not a thriller or mystery', (f) =>
		has(f, /thriller|mystery|psycholog|crime|horror/i)
	)
]);
add('similar', 'movies like Coherence', (c) => [
	...atLeast(c, 3),
	...notTitled(c, /^coherence$/i),
	...every(c, 'no sci-fi, thriller or mystery', (f) => has(f, /science fiction|thriller|mystery/i))
]);
add('similar', 'something like Interstellar but more about space exploration', (c) => [
	...atLeast(c, 3),
	...notTitled(c, /^interstellar$/i),
	...every(c, 'not science fiction', (f) => has(f, /science fiction/i)),
	...(c.picks.filter((f) =>
		/\b(space|astronaut|planet|mars|moon|spacecraft|galaxy|orbit)/i.test(f.lead)
	).length >= Math.ceil(c.picks.length / 2)
		? []
		: ['fewer than half are about space'])
]);
add('similar', 'movies like Inception', (c) => [...atLeast(c, 3), ...notTitled(c, /^inception$/i)]);
add('similar', 'movies like Parasite', (c) => [...atLeast(c, 3), ...notTitled(c, /^parasite$/i)]);
add('similar', 'something like The Notebook', (c) => [
	...atLeast(c, 3),
	...notTitled(c, /^the notebook$/i),
	...every(c, 'not romance or drama', (f) => has(f, /romance|drama/i))
]);

// ---- era, place, language, length ----------------------------------------------------------------------------------------
add('filters', 'old romantic comedies', (c) => [
	...atLeast(c, 3),
	...every(c, 'not old', (f) => (f.year ?? 9999) <= 1995),
	...every(c, 'not a romance or comedy', (f) => has(f, /romance|comedy/i))
]);
add('filters', 'Filipino romantic comedies, gusto ko yung kilig', (c) => [
	...atLeast(c, 3),
	...every(c, 'not Filipino', (f) => f.countries.includes('Philippines')),
	...every(c, 'not a romance or comedy', (f) => has(f, /romance|comedy/i))
]);
add('filters', 'Korean thriller movies', (c) => [
	...atLeast(c, 3),
	...every(c, 'not Korean', (f) => f.countries.includes('South Korea')),
	...every(c, 'not a thriller', (f) => has(f, /thriller/i))
]);
add('filters', '90s comedies', (c) => [
	...atLeast(c, 3),
	...every(c, 'not from the 90s', (f) => (f.year ?? 0) >= 1990 && (f.year ?? 0) <= 1999),
	...every(c, 'not a comedy', (f) => has(f, /comedy/i))
]);
add('filters', 'short sci-fi movies under 100 minutes', (c) => [
	...atLeast(c, 3),
	...every(c, 'runtime over 100 or unknown', (f) => f.runtime !== null && f.runtime <= 100),
	...every(c, 'not sci-fi', (f) => has(f, /science fiction/i))
]);
add('filters', 'action movies under two hours', (c) => [
	...atLeast(c, 3),
	...every(c, 'runtime over 120 or unknown', (f) => f.runtime !== null && f.runtime <= 120),
	...every(c, 'not action', (f) => has(f, /action/i))
]);
add('filters', 'Filipino horror movies', (c) => [
	...atLeast(c, 3),
	...every(c, 'not Filipino', (f) => f.countries.includes('Philippines')),
	...every(c, 'not horror', (f) => has(f, /horror/i) || /horror/i.test(f.lead))
]);
add('filters', 'Japanese animated movies', (c) => [
	...atLeast(c, 3),
	...every(c, 'not Japanese', (f) => f.countries.includes('Japan')),
	...every(c, 'not animated', (f) => has(f, /animat/i))
]);
add('filters', 'French dramas', (c) => [
	...atLeast(c, 3),
	...every(c, 'not French', (f) => f.countries.includes('France')),
	...every(c, 'not a drama', (f) => has(f, /drama/i))
]);
add('filters', 'Spanish language thrillers', (c) => [
	...atLeast(c, 3),
	...every(c, 'not in Spanish', (f) => f.languages.includes('Spanish')),
	...every(c, 'not a thriller', (f) => has(f, /thriller/i))
]);

// ---- people -------------------------------------------------------------------------------------------------------------
add('people', 'movies directed by Quentin Tarantino', (c) => [
	...atLeast(c, 3),
	...every(c, 'not by Tarantino', (f) => f.directors.some((d) => /tarantino/i.test(d)))
]);
add('people', 'Tom Hanks movies', (c) => [
	...atLeast(c, 3),
	...every(c, 'without Tom Hanks', (f) => f.cast.some((d) => /tom hanks/i.test(d)))
]);
add('people', 'Bong Joon-ho films', (c) => [
	...atLeast(c, 2),
	...every(c, 'not by Bong', (f) => f.directors.some((d) => /bong joon/i.test(d)))
]);
add('people', 'Kathryn Bigelow war movies', (c) => [
	...atLeast(c, 2),
	...every(c, 'not by Bigelow', (f) => f.directors.some((d) => /bigelow/i.test(d)))
]);

// ---- Taglish, slang, typos ----------------------------------------------------------------------------------------------
add('language', 'gusto ko ng nakakaiyak na pelikula', (c) => [
	...atLeast(c, 3),
	...every(c, 'not a drama or romance', (f) => has(f, /drama|romance/i))
]);
add('language', 'horor movis na pinoy', (c) => [
	...atLeast(c, 3),
	...every(c, 'not Filipino', (f) => f.countries.includes('Philippines')),
	...every(c, 'not horror', (f) => has(f, /horror/i) || /horror/i.test(f.lead))
]);
add('language', 'pelikulang pampamilya na masaya', (c) => [
	...atLeast(c, 3),
	...every(c, 'not family or comedy', (f) => has(f, /family|comedy|animat|children/i))
]);
add('language', 'scarry movies from the 80s', (c) => [
	...atLeast(c, 3),
	...every(c, 'not from the 80s', (f) => (f.year ?? 0) >= 1980 && (f.year ?? 0) <= 1989),
	...every(c, 'not horror', (f) => has(f, /horror|thriller/i))
]);

// ---- franchises ---------------------------------------------------------------------------------------------------------
const ascending = (c: Ctx) => {
	const y = years(c.picks);
	return y.every((v, i) => i === 0 || v >= y[i - 1])
		? []
		: [`not in release order: ${y.join(', ')}`];
};
add('franchise', 'Marvel Cinematic Universe movies in release order', (c) => [
	...atLeast(c, 4),
	...every(c, 'not in the MCU', (f) =>
		f.series.some((s) => /marvel cinematic|infinity saga|multiverse saga/i.test(s))
	),
	...ascending(c)
]);
add('franchise', 'X-Men movies', (c) => [
	...atLeast(c, 3),
	...every(c, 'not an X-Men film', (f) => f.series.some((s) => /x-men/i.test(s)))
]);
add('franchise', 'Star Wars movies', (c) => [
	...atLeast(c, 3),
	...every(
		c,
		'not Star Wars',
		(f) => f.series.some((s) => /star wars/i.test(s)) || /star wars/i.test(f.title)
	)
]);
add('franchise', 'Fast and Furious movies in order', (c) => [
	...atLeast(c, 3),
	...every(
		c,
		'not Fast & Furious',
		(f) => f.series.some((s) => /fast/i.test(s)) || /fast|furious/i.test(f.title)
	),
	...ascending(c)
]);

// ---- follow-ups and conversations ---------------------------------------------------------------------------------------
add('follow-up', ['horror movies', 'more'], (c) => [
	...atLeast(c, 3),
	...noRepeat(c),
	...every(c, 'not horror', (f) => has(f, /horror/i))
]);
add('follow-up', ['comedy movies', 'give me five more'], (c) => [
	...(c.picks.length === 5 ? [] : [`${c.picks.length} picks, asked for 5`]),
	...noRepeat(c),
	...every(c, 'not a comedy', (f) => has(f, /comedy/i))
]);
add('follow-up', ['action movies from the 90s', 'something newer'], (c) => {
	const before = years(c.turns[0].picks);
	return [
		...atLeast(c, 3),
		...every(
			c,
			`not newer than ${Math.min(...before)}`,
			(f) => (f.year ?? 0) > Math.min(...before)
		),
		...every(c, 'not action', (f) => has(f, /action/i))
	];
});
add('follow-up', ['horror movies', 'less scary'], (c) => {
	const horror = c.picks.filter((f) => has(f, /horror/i)).length;
	return [
		...atLeast(c, 3),
		...(horror <= c.picks.length / 2 ? [] : [`${horror} of ${c.picks.length} are still horror`])
	];
});
add('follow-up', ['horror movies', 'only Filipino movies'], (c) => [
	...atLeast(c, 3),
	...every(c, 'not Filipino', (f) => f.countries.includes('Philippines')),
	...every(c, 'not horror', (f) => has(f, /horror/i) || /horror/i.test(f.lead))
]);
add('follow-up', ['movies like Inception', 'similar but shorter'], (c) => [
	...atLeast(c, 2),
	...every(c, 'not shorter than Inception (148 min)', (f) => f.runtime !== null && f.runtime < 148)
]);
add('follow-up', ['surprise me', 'surprise me'], (c) => [...atLeast(c, 3), ...noRepeat(c)]);
add(
	'follow-up',
	['horror without ghosts or demons', "let's discuss a different movie", 'comedies'],
	(c) => [
		...atLeast(c, 3),
		...every(c, 'not a comedy', (f) => has(f, /comedy/i)),
		...(carriesExclusions(c) ? ['the old exclusions were carried into a new topic'] : [])
	]
);
add('follow-up', ['horror without ghosts', 'actually show me comedies'], (c) => [
	...atLeast(c, 3),
	...every(c, 'not a comedy', (f) => has(f, /comedy/i)),
	...(carriesExclusions(c) ? ['the old exclusions were carried'] : [])
]);
add('follow-up', ['thrillers', 'exclude movies I already watched'], (c) => [
	...atLeast(c, 3),
	...(c.last.notes.includes('watched_signin')
		? []
		: ['a signed-out viewer is not told there is no watched log'])
]);
// The catalog holds only so many Filipino horror films; once they are all shown, "more" correctly has nothing left.
add('follow-up', ['Filipino horror', 'more', 'more'], (c) => [
	...noRepeat(c),
	...every(c, 'not Filipino', (f) => f.countries.includes('Philippines'))
]);
add('follow-up', ['horror without ghosts or demons', 'more'], (c) => [
	...atLeast(c, 1),
	...noRepeat(c),
	...ex(c)
]);

// ---- titles that are misspelled or unknown ------------------------------------------------------------------------------
add('titles', 'movies like Shuter Ilend', (c) => [
	...atLeast(c, 3),
	...notTitled(c, /shutter island/i)
]);
add('titles', 'movies like Zxqv Blorp Chronicles', (c) =>
	c.picks.length === 0 || c.last.notes.length > 0
		? []
		: ['an unknown title returned unrelated films without saying so']
);

// ---- the default viewer: Mature hidden -------------------------------------------------------------------------------------
add(
	'mature',
	'movies directed by Quentin Tarantino',
	(c) =>
		c.picks.length > 0 || c.last.notes.includes('hidden_mature')
			? []
			: ['nothing shown and no offer to show hidden films'],
	false
);
add(
	'mature',
	'Kathryn Bigelow war movies',
	(c) =>
		c.picks.every((f) => f.directors.some((d) => /bigelow/i.test(d))) &&
		(c.picks.length > 0 || c.last.notes.includes('hidden_mature'))
			? []
			: ['not her films, and no offer to show hidden ones'],
	false
);

// ---- running ------------------------------------------------------------------------------------------------------------
type Row = {
	id: string;
	title: string;
	year: number | null;
	runtime: number | null;
	countries: string[];
	languages: string[];
	genres: string[];
	lead: string | null;
	directors: string[] | null;
	cast: string[] | null;
	series: string[] | null;
};
async function facts(ids: string[]): Promise<Map<string, Fact>> {
	if (!ids.length) return new Map();
	const list = sql.join(
		ids.map((i) => sql`${i}`),
		sql`, `
	);
	const rows = (await db.execute(sql`
		select f.id, f.title_original as title, f.year, f.runtime, f.countries, f.languages, f.genres, t.lead,
			(select array_agg(p.name) from credits c join people p on p.id = c.person_id where c.film_id = f.id and c.role = 'director') as directors,
			(select array_agg(p.name) from credits c join people p on p.id = c.person_id where c.film_id = f.id and c.role = 'cast') as "cast",
			(select array_agg(s.name) from series_members m join series s on s.id = m.series_id where m.film_id = f.id) as series
		from films f left join film_text t on t.film_id = f.id
		where f.id in (${list})`)) as { rows: Row[] };
	return new Map(
		rows.rows.map((r) => [
			r.id,
			{
				id: r.id,
				title: r.title,
				year: r.year,
				runtime: r.runtime,
				countries: r.countries ?? [],
				languages: r.languages ?? [],
				genres: r.genres ?? [],
				lead: r.lead ?? '',
				directors: r.directors ?? [],
				cast: r.cast ?? [],
				series: r.series ?? []
			}
		])
	);
}

async function runCase(c: Case) {
	let intent: Record<string, unknown> | undefined;
	let previous: string | undefined;
	const shown: string[] = [];
	let lastYears: number[] = [];
	const turns: Turn[] = [];
	for (const message of c.turns) {
		const r = await retrieveCandidates(db, message, {
			previousText: previous,
			shown,
			lastYears,
			intent,
			seed: `bench-${turns.length}`,
			includeMature: c.mature
		});
		const out = r as unknown as {
			intent?: { count?: number; more?: boolean } & Record<string, unknown>;
		};
		const want = Math.min(out.intent?.count ?? (out.intent?.more ? 5 : 6), 8);
		const ids = r.candidates.slice(0, want).map((x) => x.id);
		const f = await facts(ids);
		const picks = ids.flatMap((id) => (f.has(id) ? [f.get(id)!] : []));
		shown.push(...ids);
		lastYears = years(picks);
		intent = out.intent;
		previous = message;
		turns.push({
			message,
			picks,
			candidates: r.candidates.length,
			notes: r.notes.map((n) => n.kind),
			intent: out.intent ?? {}
		});
	}
	const last = turns[turns.length - 1];
	const ctx: Ctx = { turns, last, picks: last.picks, all: turns.flatMap((t) => t.picks) };
	const failures = c.check(ctx);
	return {
		id: c.id,
		group: c.group,
		turns: c.turns,
		pass: failures.length === 0,
		failures,
		last: last.picks.map((p) => `${p.title} (${p.year})`),
		notes: last.notes
	};
}

const label = process.argv[2] ?? 'run';
const results = [];
for (const c of CASES) results.push(await runCase(c));
const passed = results.filter((r) => r.pass).length;
const byGroup = new Map<string, [number, number]>();
for (const r of results) {
	const g = byGroup.get(r.group) ?? [0, 0];
	byGroup.set(r.group, [g[0] + (r.pass ? 1 : 0), g[1] + 1]);
}
console.log(
	`\n${label}: ${passed}/${results.length} cases pass (${Math.round((100 * passed) / results.length)}%)`
);
for (const [g, [p, n]] of byGroup) console.log(`  ${g.padEnd(10)} ${p}/${n}`);
if (process.argv.includes('--print'))
	for (const r of results)
		console.log(
			`\n#${r.id} [${r.group}] ${r.pass ? 'PASS' : 'FAIL'} ${r.turns.join(' | ')}\n  ${r.last.join('; ')}${r.failures.length ? '\n  ! ' + r.failures.slice(0, 4).join('\n  ! ') : ''}`
		);
mkdirSync('docs/eval', { recursive: true });
writeFileSync(
	`docs/eval/benchmark-${label}.json`,
	JSON.stringify({ label, passed, total: results.length, results }, null, 1)
);
process.exit(0);
