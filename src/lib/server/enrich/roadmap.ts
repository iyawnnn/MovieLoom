// Puts the picks of a catalog plan (candidates.ts) in the order they should be imported, and says why. Evidence is a set of
// stated points, so the owner can disagree with one of them. Jobs only; nothing here is shown on the site.
import { cell, table, tally } from './batch-report';
import type { Candidate, Left } from './candidates';

/** What viewers ask for by name, read from a title's TMDB keywords, genres and score. The words are never shown to a viewer. */
export const THEMES: [name: string, has: (t: ThemeInput) => boolean][] = [
	[
		'plot twists',
		(t) => /\b(plot twists?|twist ending|twist reveal|surprise ending)\b/.test(t.words)
	],
	[
		'psychological thrillers',
		(t) =>
			t.genres.includes('Thriller') &&
			/\b(psycholog\w*|mind games?|unreliable narrator|gaslight\w*)\b/.test(t.words)
	],
	['survival', (t) => /\b(surviv\w*|stranded|shipwreck\w*|castaway|death game)\b/.test(t.words)],
	['mysteries', (t) => t.genres.includes('Mystery')],
	[
		'romance',
		(t) => t.genres.includes('Romance') || /\b(romance|romantic comedy|love story)\b/.test(t.words)
	],
	['time travel', (t) => /\btime (travel|loop|machine|paradox)\b/.test(t.words)],
	[
		'emotional dramas',
		(t) =>
			t.genres.includes('Drama') &&
			/\b(tearjerker|grief|grieving|terminal illness|loss of loved one|death of (?:child|mother|father|wife|husband)|melodrama)\b/.test(
				t.words
			)
	],
	// Well liked by the few who found it.
	['hidden gems', (t) => t.score >= 7.4 && t.votes >= 100 && t.votes < (t.show ? 500 : 1500)]
];
export type ThemeInput = {
	genres: string[];
	/** Keywords, lower case, joined. */
	words: string;
	score: number;
	votes: number;
	show: boolean;
};

export type Origin = { service: string; status: string };

/**
 * The titles in one of Wikipedia's lists of a service's originals, with what the list's own headings say about them. A list is a
 * series of tables, and a title is the first link in the first cell of its row.
 */
export function parseOriginals(wikitext: string): { page: string; status: string }[] {
	const out: { page: string; status: string }[] = [];
	const heads: string[] = [];
	for (const block of wikitext.split(/^(?==+[^=\n].*=+\s*$)/m)) {
		const h = /^(=+)\s*(.*?)\s*=+\s*$/m.exec(block);
		if (h && block.startsWith('=')) heads.splice(h[1].length - 2, 9, h[2]);
		const status = statusOf(heads.join(' / '));
		for (const row of block.split(/^\|-.*$/m).slice(1)) {
			const cellText = /^[|!][^\n]*/m.exec(row)?.[0] ?? '';
			const link = /\[\[(?!file:|image:)([^\][|#]+)(?:#[^\][|]*)?(?:\|[^\][]*)?\]\]/i.exec(
				cellText.split('||')[0]
			);
			if (link) out.push({ page: link[1].trim(), status });
		}
	}
	return out;
}
const statusOf = (heading: string) =>
	/exclusive|distribut/i.test(heading)
		? 'exclusive distribution'
		: /continuation/i.test(heading)
			? 'continued from another network'
			: /co-?production/i.test(heading)
				? 'co-production'
				: /upcoming|in development/i.test(heading)
					? 'announced original'
					: 'original';

export type Evidence = {
	/** By Wikidata id: whose original it is, as Wikipedia lists it. */
	origins: ReadonlyMap<string, Origin>;
	/** Streaming services as TMDB names their networks. */
	services: ReadonlySet<string>;
	/** `film:<tmdb id>`: missing part of a collection we hold. */
	gaps: ReadonlySet<string>;
	/** `film:<tmdb id>`: what people were asking for when they named it. */
	named: ReadonlyMap<string, string>;
	/** Wikidata ids on Netflix's most-watched list, as Wikipedia reports it. */
	mostWatched: ReadonlySet<string>;
	/** `film:<tmdb id>`: subscription services that have it in the Philippines. */
	philippines: ReadonlyMap<string, string[]>;
	now: Date;
};
export type Ranked = Candidate & { score: number; why: string[]; platform: string };

/** Original, or only available: a network TMDB names is not proof of an original, so that is said. */
function platformOf(c: Candidate, e: Evidence): string {
	const o = e.origins.get(c.wikidata);
	if (o) return `${o.service}: ${o.status}`;
	const on = c.networks.filter((n) => e.services.has(n));
	return on.length ? `${on.join(', ')}: on the service, original not confirmed` : '';
}

const STEPS = { film: [1000, 3000, 10_000], show: [200, 500, 2000] };

export function rank(picks: Candidate[], e: Evidence): Ranked[] {
	return picks
		.map((c): Ranked => {
			const key = `${c.kind}:${c.tmdbId}`;
			const platform = platformOf(c, e);
			const why: string[] = [];
			let score = 0;
			const add = (points: number, reason: string) => {
				score += points;
				why.push(`${reason} +${points}`);
			};
			const audience = STEPS[c.kind].filter((v) => c.votes >= v).length;
			if (audience) add(audience, 'audience');
			if (e.gaps.has(key)) add(3, 'missing part of a franchise');
			const named = e.named.get(key);
			if (named) add(3, `recommended for ${named}`);
			if (e.mostWatched.has(c.wikidata)) add(3, 'most watched on Netflix');
			if (/: (original|co-production)$/.test(platform)) add(2, 'streaming original');
			if (focus(c)) add(2, focus(c)!);
			else if (c.language !== 'en') add(1, 'international');
			if (c.themes.length) add(Math.min(c.themes.length, 2), 'requested themes');
			if (e.philippines.has(key)) add(1, 'streaming in the Philippines');
			if (c.year && c.year >= e.now.getUTCFullYear() - 1) add(1, 'recent');
			return { ...c, score, why, platform };
		})
		.sort((a, b) => b.score - a.score || b.votes - a.votes || a.tmdbId - b.tmdbId);
}

/** The coverage the owner asked to widen. */
export function focus(c: Pick<Candidate, 'kind' | 'language' | 'countries' | 'genres'>) {
	if (c.countries.includes('Philippines') || c.language === 'tl') return 'Filipino';
	if (c.language === 'ja' && c.genres.some((g) => /anim/i.test(g))) return 'anime';
	if (c.language === 'ko') return c.kind === 'show' ? 'K-drama' : 'Korean film';
	return null;
}

const HEAD =
	'media_type,tmdb_id,batch,priority,title,year,why,platform,philippines_streaming,themes,recommended_for,found_by,language,countries,genres,tmdb_votes,certification,mature,collection,wikidata,poster,backdrop,cast,characters';

/** The ranked titles, one file for each batch as well as one for all, and what was left out. An import reads the first two columns. */
export function roadmapCsv(
	ranked: Ranked[],
	left: Left[],
	e: Evidence,
	batch: number,
	first: number
) {
	const yes = (b: boolean) => (b ? 'yes' : 'no');
	const rows = ranked.map((c, i) => {
		const key = `${c.kind}:${c.tmdbId}`;
		return [
			c.kind,
			c.tmdbId,
			first + Math.floor(i / batch),
			c.score,
			c.title,
			c.year,
			c.why.join('; '),
			c.platform,
			(e.philippines.get(key) ?? []).join('; '),
			c.themes.join('; '),
			e.named.get(key) ?? '',
			c.list,
			c.language,
			c.countries.join('; '),
			c.genres.join('; '),
			c.votes,
			c.certification,
			yes(c.mature),
			c.collection,
			c.wikidata,
			yes(c.poster),
			yes(c.backdrop),
			c.cast,
			c.characters
		]
			.map(cell)
			.join(',');
	});
	const file = (r: string[], head = HEAD) => [head, ...r].join('\r\n') + '\r\n';
	const batches: { n: number; csv: string }[] = [];
	for (let i = 0; i < rows.length; i += batch)
		batches.push({ n: first + i / batch, csv: file(rows.slice(i, i + batch)) });
	const out = left.map((l) => [l.kind, l.tmdbId, l.list, l.title, l.reason].map(cell).join(','));
	return { all: file(rows), batches, left: file(out, 'media_type,tmdb_id,found_by,title,reason') };
}

export function roadmapSummary(
	ranked: Ranked[],
	left: Left[],
	e: Evidence,
	o: { batch: number; first: number; held: { film: number; show: number }; notes: string[] }
): string {
	const count = (rows: Ranked[], f: (c: Ranked) => boolean) => rows.filter(f).length;
	const original = (c: Ranked) => /: (original|co-production)$/.test(c.platform);
	const row = (name: string | number, r: Ranked[]) => [
		name,
		r.length,
		count(r, (c) => c.kind === 'film'),
		count(r, (c) => c.kind === 'show'),
		count(r, original),
		count(r, (c) => e.gaps.has(`${c.kind}:${c.tmdbId}`)),
		count(r, (c) => focus(c) === 'K-drama'),
		count(r, (c) => focus(c) === 'Filipino'),
		count(r, (c) => focus(c) === 'anime'),
		count(r, (c) => c.themes.length > 0),
		r.length ? `${r[0].score} to ${r[r.length - 1].score}` : ''
	];
	const batches = [];
	for (let i = 0; i < ranked.length; i += o.batch)
		batches.push(row(o.first + i / o.batch, ranked.slice(i, i + o.batch)));
	const by = (name: string, keys: (c: Ranked) => string[], top = 30) =>
		table(
			[name, 'Films', 'Shows'],
			tally(ranked, keys)
				.slice(0, top)
				.map(([k]) => [
					k,
					count(ranked, (c) => c.kind === 'film' && keys(c).includes(k)),
					count(ranked, (c) => c.kind === 'show' && keys(c).includes(k))
				])
		);
	const films = count(ranked, (c) => c.kind === 'film');
	return `# Expansion roadmap: ${ranked.length} titles

Nothing has been imported. \`candidates.csv\` has every title in priority order with the reasons for its place, \`batch-NN.csv\` has the same rows cut into batches that can be approved and imported one at a time, and \`left-out.csv\` has what was looked at and refused.

- Films: ${films} (${o.held.film} held or approved already, ${o.held.film + films} afterwards)
- Shows: ${ranked.length - films} (${o.held.show} held or approved already, ${o.held.show + ranked.length - films} afterwards)

## Batches

${table(['Batch', 'Titles', 'Films', 'Shows', 'Streaming originals', 'Franchise gaps', 'K-drama', 'Filipino', 'Anime', 'Requested themes', 'Priority'], [...batches, row('All', ranked)])}

## Originals and titles that are only available

Whose original a title is comes from Wikipedia's lists of originals, matched by Wikidata id. A network named by TMDB alone is not counted as an original.

${by('Platform', (c) => (c.platform ? [c.platform] : []))}

## Requested themes

${by('Theme', (c) => c.themes)}

## Streaming in the Philippines now

${by('Service', (c) => e.philippines.get(`${c.kind}:${c.tmdbId}`) ?? [])}

## Found by

${by('List', (c) => [c.list], 60)}

## Language

${by('Language', (c) => [c.language], 20)}

## Completeness

${table(
	['Has', 'Titles'],
	[
		['Poster', count(ranked, (c) => c.poster)],
		['Backdrop', count(ranked, (c) => c.backdrop)],
		['Cast', count(ranked, (c) => c.cast > 0)],
		['Character names', count(ranked, (c) => c.characters > 0)],
		['Wikidata id', count(ranked, (c) => !!c.wikidata)],
		['A film collection', count(ranked, (c) => !!c.collection)],
		['Mature', count(ranked, (c) => c.mature)]
	]
)}

## Left out

${table(
	['Reason', 'Titles'],
	tally(left, (l) => [l.reason]).map((x) => [...x])
)}

## Cost

- Embeddings: about ${ranked.reduce((n, c) => n + c.neurons, 0)} neurons at most (each title is rounded up)
${o.notes.map((n) => `- ${n}`).join('\n')}
`;
}
