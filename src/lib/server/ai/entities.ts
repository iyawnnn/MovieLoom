// Which titles the people and characters a request names are really in. Evidence only: credits (Wikidata and TMDB) and the
// character names of TMDB's cast lists, which are stored with each title. A model never decides who appears in what.
// shortcut: reads every stored cast list (about 150 ms for 6,500 titles), index the names if the catalog grows several times over.
import { inArray, sql, type SQL } from 'drizzle-orm';
import { searchAll } from '../catalog';
import type { Db } from '../db/types';
import { franchiseEntries, seriesMembers } from '../db/schema';
import { norm } from '../ingest/match';
import { tmdbEnabled } from '../providers';
import { editDistance } from '../reco/cues';
import { characterNames, plainName, type Named } from '../reco/names';

export interface Entity {
	/** As the catalog spells it. */
	name: string;
	by: boolean;
	/** The titles, with the line that says why ("Tom Hiddleston as Loki"). */
	films: Map<string, string>;
	/** Titles outside the best-known bearer of a one-word character name: possibly somebody else. */
	others: Set<string>;
	/** How many titles the best-known bearer is in, and whether nobody else of that name comes close. */
	main: number;
	clear: boolean;
}

interface Row {
	film: string;
	role: 'cast' | 'director';
	person: string;
	/** The cast label; null where the source has none. */
	label: string | null;
}

const LETTERS: Record<string, string> = {
	a: 'aàáâãäåā',
	c: 'cçć',
	e: 'eèéêëē',
	i: 'iìíîïī',
	n: 'nñń',
	o: 'oòóôõöøō',
	s: 'sšş',
	u: 'uùúûüū',
	y: 'yýÿ',
	z: 'zžż'
};
/** The words in order, whatever stands between them, with or without their accents. */
const patternOf = (key: string) =>
	key
		.split(' ')
		.map((w) => [...w].map((c) => (LETTERS[c] ? `[${LETTERS[c]}]` : c)).join(''))
		.join('[^[:alnum:]]+');

async function rowsFor(db: Db, keys: string[]): Promise<Row[]> {
	const any = `\\m(${keys.map(patternOf).join('|')})\\M`;
	const parts: SQL[] = [
		// A show is by its creators, stored as writers.
		sql`select c.film_id as film, case when c.role = 'cast' then 'cast' else 'director' end as role, p.name as person, null as label
			from credits c join people p on p.id = c.person_id join films f on f.id = c.film_id
			where p.search_text ~ ${`(^| )(${keys.join('|')})$`} and (c.role <> 'writer' or f.kind = 'show')`
	];
	if (tmdbEnabled())
		parts.push(
			sql`select t.film_id, 'cast', c.x ->> 'name', c.x ->> 'character'
				from film_tmdb t cross join lateral jsonb_array_elements(t.extras -> 'cast') c(x)
				where t.extras ->> 'cast' ~* ${any} and (c.x ->> 'name' ~* ${any} or c.x ->> 'character' ~* ${any})`,
			sql`select t.film_id, 'director', d, null from film_tmdb t, unnest(t.directors) d where d ~* ${any}`
		);
	const r = (await db.execute(sql.join(parts, sql` union all `))) as { rows: unknown[] };
	return r.rows as Row[];
}

/** Titles that belong together: the same actor plays the part, or they share a franchise or series. Largest group first. */
async function groupsOf(db: Db, rows: Row[]): Promise<Set<string>[]> {
	const ids = [...new Set(rows.map((r) => r.film))];
	if (!ids.length) return [];
	const [fr, se] = await Promise.all([
		db
			.select({ film: franchiseEntries.filmId, key: franchiseEntries.franchiseSlug })
			.from(franchiseEntries)
			.where(inArray(franchiseEntries.filmId, ids)),
		db
			.select({ film: seriesMembers.filmId, key: seriesMembers.seriesId })
			.from(seriesMembers)
			.where(inArray(seriesMembers.filmId, ids))
	]);
	const links = new Map<string, Set<string>>();
	for (const [key, film] of [
		...rows.map((r) => [`actor:${norm(r.person)}`, r.film]),
		...fr.map((x) => [`franchise:${x.key}`, x.film!]),
		...se.map((x) => [`series:${x.key}`, x.film])
	])
		links.set(key, (links.get(key) ?? new Set()).add(film));
	let groups = ids.map((id) => new Set([id]));
	for (const link of links.values()) {
		const joined = groups.filter((g) => [...g].some((id) => link.has(id)));
		groups = [...groups.filter((g) => !joined.includes(g)), new Set(joined.flatMap((g) => [...g]))];
	}
	return groups.sort((a, b) => b.size - a.size);
}

const commonest = (xs: string[]) => {
	const n = new Map<string, number>();
	for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
	return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
};
const reasonFor = (r: Row, as?: string) =>
	r.role === 'director' ? `By ${r.person}` : as ? `${r.person} as ${as}` : `With ${r.person}`;

async function characterOf(db: Db, key: string, n: Named, all: Row[]): Promise<Entity | null> {
	const labelled = all.flatMap((row) => characterNames(row.label).map((as) => ({ row, as })));
	const plain = plainName(key);
	let hits = labelled.filter((x) => norm(x.as) === key || plainName(x.as) === plain);
	const titles = (xs: typeof hits) => new Set(xs.map((x) => x.row.film)).size;
	// Part of a longer name ("Katniss"): the full name most titles use, when it is clearly the one meant.
	const partial = labelled.filter((x) => {
		const w = plainName(x.as);
		return w !== plain && (w.startsWith(`${plain} `) || w.endsWith(` ${plain}`));
	});
	const full = commonest(partial.map((x) => plainName(x.as)));
	const longer = partial.filter((x) => plainName(x.as) === full);
	let whole = key.includes(' ');
	// Lower-case or uncued words are too often plain ones: "war movies" are not War Machine's.
	const partOf = n.cue === 'strong' || (n.proper && n.cue === 'plain');
	if (partOf && titles(longer) >= 2 && titles(longer) > titles(hits)) {
		hits = longer;
		whole = true;
	}
	if (!hits.length) return null;
	// "Bruce Wayne / Batman" in one title: the same actor's plain "Bruce Wayne" in another is Batman too.
	const actors = new Set(hits.map((x) => norm(x.row.person)));
	const alter = new Set(
		hits
			.flatMap((x) => characterNames(x.row.label))
			.map(norm)
			.filter((x) => x.includes(' ') && plainName(x) !== plain && /^[\p{L}\p{N} ]+$/u.test(x))
	);
	if (alter.size && alter.size <= 12)
		for (const row of await rowsFor(db, [...alter]))
			for (const as of characterNames(row.label))
				if (alter.has(norm(as)) && actors.has(norm(row.person))) hits.push({ row, as });
	const groups = await groupsOf(
		db,
		hits.map((x) => x.row)
	);
	const [first] = groups;
	const share = first.size / titles(hits);
	// Lower-case words and "about" may well not be a name: only somebody known from several related titles counts.
	const known = first.size >= 3 && share >= 0.4;
	const ok =
		n.cue === 'about' || n.cue === 'loose'
			? known || (whole && first.size >= 2 && share >= 0.15)
			: n.proper ||
				known ||
				(first.size >= 2 && (key.includes(' ') ? share >= 0.15 : n.cue === 'strong'));
	if (!ok) return null;
	const called = hits.filter((x) => (whole ? !alter.has(norm(x.as)) : norm(x.as) === key));
	const films = new Map<string, string>();
	for (const { row, as } of hits) if (!films.has(row.film)) films.set(row.film, reasonFor(row, as));
	return {
		name: commonest((called.length ? called : hits).map((x) => x.as)),
		by: false,
		films,
		// A full name is one character however many play it; a single word may be several.
		others: new Set(whole ? [] : [...films.keys()].filter((id) => !first.has(id))),
		main: whole ? films.size : first.size,
		clear: known
	};
}

function personOf(key: string, n: Named, all: Row[]): Entity | null {
	const single = !key.includes(' ');
	// "Nolan movies": a surname with no cue is a director's, or it is an ordinary word ("black movies").
	const role = n.role === 'any' && n.cue === 'loose' && single ? 'director' : n.role;
	const rows = all.filter((r) => role === 'any' || r.role === role);
	const people = new Map<string, Row[]>();
	for (const r of rows) {
		const name = norm(r.person);
		if (name === key || (single && name.endsWith(` ${key}`)))
			people.set(name, [...(people.get(name) ?? []), r]);
	}
	const size = (rs: Row[]) => new Set(rs.map((r) => r.film)).size;
	const own = people.get(key);
	const ranked = [...people.values()].sort((a, b) => size(b) - size(a));
	const best = own ?? ranked[0];
	if (!best) return null;
	if (single) {
		// A surname, or a one-word name that is also a word: many titles, and nobody else it could as well be.
		const next = ranked.find((x) => x !== best);
		if (!(role !== 'any' || n.proper)) return null;
		if (size(best) < (n.cue === 'loose' ? 8 : 3) && !(own && n.role !== 'any')) return null;
		if (next && size(best) < 2 * size(next)) return null;
	}
	const films = new Map<string, string>();
	// A row that names the part says more than one that does not.
	for (const r of [...best].sort((a, b) => Number(!!b.label) - Number(!!a.label)))
		if (!films.has(r.film)) films.set(r.film, reasonFor(r, characterNames(r.label)[0]));
	const name = commonest(best.map((r) => r.person));
	return { name, by: role === 'director', films, others: new Set(), main: films.size, clear: true };
}

/** What each name stands for, in order; null where the catalog's credits know nobody by it. */
export async function resolveNames(
	db: Db,
	names: Named[]
): Promise<({ entity: Entity; said: string } | null)[]> {
	const keys = [...new Set(names.flatMap((n) => n.tries.map(norm)))].filter((k) =>
		/^[\p{L}\p{N} ]{2,60}$/u.test(k)
	);
	if (!keys.length) return names.map(() => null);
	const rows = await rowsFor(db, [...new Set(keys.flatMap((k) => [k, plainName(k)]))]);
	const out: ({ entity: Entity; said: string } | null)[] = [];
	for (const n of names) {
		let found: { entity: Entity; said: string } | null = null;
		for (const said of n.tries) {
			const key = norm(said);
			if (!keys.includes(key)) continue;
			// "About Paris" is not a request for an actor of that surname.
			const nobody = n.role === 'character' || (n.cue === 'about' && !key.includes(' '));
			const person = nobody ? null : personOf(key, n, rows);
			const character =
				n.role === 'director' || (n.role === 'cast' && person)
					? null
					: await characterOf(db, key, n, rows);
			// One name, both an actor's and a character's: the one in more titles, where a surname weighs half as much.
			const weight = key.includes(' ') ? 1 : 2;
			const part = character && (!person || weight * character.main > person.main);
			const entity = part ? character : person;
			if (entity) {
				found = { entity, said };
				break;
			}
		}
		// "Cristopher Nolan": people search forgives a slip in a full name.
		if (!found && n.role !== 'character' && n.tries[0].includes(' ')) {
			const { people } = await searchAll(db, n.tries[0], { limit: 1 });
			const near = people.find((p) => close(n.tries[0], p.name));
			if (near) {
				const key = norm(near.name);
				const entity = personOf(key, n, await rowsFor(db, [key]));
				if (entity) found = { entity, said: n.tries[0] };
			}
		}
		out.push(found);
	}
	return out;
}
const close = (a: string, b: string) => {
	const [x, y] = [norm(a), norm(b)];
	const long = Math.max(x.length, y.length);
	return 1 - editDistance(x, y, long) / long >= 0.9;
};
