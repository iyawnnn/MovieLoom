// Picks the next titles to add, for the owner to approve before anything is written (docs/DEVELOPMENT.md): each list takes its
// share of the most-rated titles we do not hold, and every pick is read in full, so its tier, artwork and cast are known in
// advance. Reads only; importing the approved file is `importOne`. Jobs only, like everything else in enrich/.
import { embedText, estimateNeurons } from '../ai/embed';
import type { MediaKind } from '../../types';
import { cell, table, tally } from './batch-report';
import type { TmdbDetails, TmdbListItem } from './tmdb';
import { classified } from './tmdb-discover';
import { pickArtwork, toRecord } from './tmdb-run';
import type { ShowParts } from './tmdb-show';

export type Source = {
	list: string;
	kind: MediaKind;
	/** How many titles this list may add. What it cannot fill goes to the lists with `rest`. */
	share: number;
	rest?: boolean;
	/** One page of the list, most wanted first; null when there are no more. */
	page(n: number): Promise<TmdbListItem[] | null>;
	votes: number;
};

type Details = { kind: 'found'; movie: TmdbDetails; show?: ShowParts } | { kind: string };

export type Candidate = {
	kind: MediaKind;
	tmdbId: number;
	list: string;
	title: string;
	year: number | null;
	language: string;
	countries: string[];
	genres: string[];
	votes: number;
	certification: string | null;
	mature: boolean;
	networks: string[];
	collection: string;
	wikidata: string;
	poster: boolean;
	backdrop: boolean;
	cast: number;
	characters: number;
	neurons: number;
};
export type Left = { kind: MediaKind; tmdbId: number; list: string; title: string; reason: string };

const WORKERS = 12;
/** A list is read this far at most, however few of its titles are missing. */
const MAX_PAGES = 60;

/** `held` has what the catalog has: `film:<tmdb id>`, `show:<tmdb id>`, and IMDb and Wikidata ids for a film without a TMDB number. */
export async function pickCandidates(
	details: (kind: MediaKind, id: number) => Promise<Details>,
	sources: Source[],
	held: ReadonlySet<string>,
	total: number,
	now: Date
): Promise<{ picks: Candidate[]; left: Left[] }> {
	const picks: Candidate[] = [];
	const left: Left[] = [];
	const seen = new Set(held);

	const take = async (src: Source, want: number) => {
		let got = 0;
		for (let n = 1; got < want && n <= MAX_PAGES; n++) {
			const items = await src.page(n);
			if (!items) break;
			const fresh = items.filter(
				(i) => !i.adult && i.release_date && !seen.has(`${src.kind}:${i.id}`)
			);
			// Lists are ordered by votes: once a whole page is under the floor, so is the rest.
			const strong = fresh.filter((i) => (i.vote_count ?? 0) >= src.votes);
			for (let at = 0; at < strong.length && got < want;) {
				const batch = strong.slice(at, at + Math.min(WORKERS, want - got));
				at += batch.length;
				const read = await Promise.all(batch.map((i) => details(src.kind, i.id)));
				for (const [k, r] of read.entries()) {
					const i = batch[k];
					seen.add(`${src.kind}:${i.id}`);
					const drop = (reason: string, title = i.title ?? '') =>
						left.push({ kind: src.kind, tmdbId: i.id, list: src.list, title, reason });
					if (!('movie' in r)) {
						if (r.kind === 'rate_limited') throw new Error('TMDB rate limit: try again later');
						drop(`could not be read: ${r.kind}`);
						continue;
					}
					const c = describe(src, r.movie, now, r.show);
					const ids = [
						r.movie.external_ids?.imdb_id ?? r.movie.imdb_id,
						r.movie.external_ids?.wikidata_id
					];
					if (ids.some((x) => x && held.has(x))) drop('already held, without its TMDB number');
					else if (r.movie.adult || c.tier === 'C') drop('adult', '');
					else if (c.tier !== 'A')
						drop('would be in search only: too little evidence for the shelves');
					else if (!c.pick.poster || !r.movie.overview?.trim()) drop('no poster or no overview');
					else if (!c.pick.cast) drop('no cast');
					else {
						picks.push(c.pick);
						got++;
					}
				}
			}
			if (items.length && items.every((i) => (i.vote_count ?? 0) < src.votes)) break;
		}
	};

	for (const src of sources) await take(src, Math.min(src.share, total - picks.length));
	for (const src of sources.filter((x) => x.rest)) await take(src, total - picks.length);
	return { picks, left };
}

function describe(src: Source, d: TmdbDetails, now: Date, show?: ShowParts) {
	const { row, tier, mature } = classified('', d, now, show);
	const rec = toRecord(d);
	const art = pickArtwork(d.images, d);
	const text = embedText({
		title: row.titleEn ?? row.titleOriginal,
		titleOriginal: row.titleOriginal,
		year: row.year,
		genres: row.genres,
		countries: row.countries,
		director: rec.directors[0],
		tmdb: rec
	});
	const pick: Candidate = {
		kind: src.kind,
		tmdbId: d.id,
		list: src.list,
		title: row.titleEn ?? row.titleOriginal,
		year: row.year,
		language: d.original_language ?? '',
		countries: row.countries,
		genres: row.genres,
		votes: d.vote_count ?? 0,
		certification: rec.certification,
		mature,
		networks: show?.networks ?? [],
		collection: d.belongs_to_collection?.name ?? '',
		wikidata: d.external_ids?.wikidata_id ?? '',
		poster: !!art.poster,
		backdrop: !!art.backdrop,
		cast: rec.extras.cast.length,
		characters: rec.extras.cast.filter((c) => c.character).length,
		neurons: estimateNeurons([text])
	};
	return { tier, pick };
}

const HEAD = [
	'media_type',
	'tmdb_id',
	'list',
	'title',
	'year',
	'language',
	'countries',
	'genres',
	'tmdb_votes',
	'certification',
	'mature',
	'networks',
	'collection',
	'wikidata',
	'poster',
	'backdrop',
	'cast',
	'characters'
];

export function candidateReport(
	r: { picks: Candidate[]; left: Left[] },
	sources: Pick<Source, 'list' | 'share'>[],
	notes: string[]
): { csv: string; leftCsv: string; markdown: string } {
	const { picks, left } = r;
	const lines = (rows: (string | number | null)[][]) =>
		rows
			.map((x) => x.map(cell).join(','))
			.join('\r\n')
			.concat('\r\n');
	const yes = (b: boolean) => (b ? 'yes' : 'no');
	const csv = lines([
		HEAD,
		...picks.map((c) => [
			c.kind,
			c.tmdbId,
			c.list,
			c.title,
			c.year,
			c.language,
			c.countries.join('; '),
			c.genres.join('; '),
			c.votes,
			c.certification,
			yes(c.mature),
			c.networks.join('; '),
			c.collection,
			c.wikidata,
			yes(c.poster),
			yes(c.backdrop),
			c.cast,
			c.characters
		])
	]);
	const leftCsv = lines([
		['media_type', 'tmdb_id', 'list', 'title', 'reason'],
		...left.map((l) => [l.kind, l.tmdbId, l.list, l.title, l.reason])
	]);
	const count = (f: (c: Candidate) => boolean) => picks.filter(f).length;
	const by = (name: string, keys: (c: Candidate) => string[], top = 15) =>
		table(
			[name, 'Titles'],
			tally(picks, keys)
				.slice(0, top)
				.map((x) => [...x])
		);
	const markdown = `# Import plan: ${picks.length} titles

Nothing has been imported. Every title is in \`candidates.csv\`, and what was looked at and left out is in \`left-out.csv\`. Delete a row from \`candidates.csv\` to leave that title out of the import.

- Films: ${count((c) => c.kind === 'film')}
- Shows: ${count((c) => c.kind === 'show')}

## Where they come from

${table(
	['List', 'Share', 'Picked'],
	sources.map((s) => [s.list, s.share, count((c) => c.list === s.list)])
)}

A title counts under the first list that found it. A list short of its share had no more missing titles that qualify; the general lists fill the gap.

## What is in them

${by('Language', (c) => [c.language])}

${by('Genre', (c) => c.genres)}

## Completeness

${table(
	['Has', 'Titles'],
	[
		['Poster', count((c) => c.poster)],
		['Backdrop', count((c) => c.backdrop)],
		['Cast', count((c) => c.cast > 0)],
		['Character names', count((c) => c.characters > 0)],
		['Wikidata id', count((c) => !!c.wikidata)],
		['A film collection', count((c) => !!c.collection)]
	]
)}

## Left out

${table(
	['Reason', 'Titles'],
	tally(left, (l) => [l.reason]).map((x) => [...x])
)}

## Cost

- Embeddings: about ${picks.reduce((n, c) => n + c.neurons, 0)} neurons at most (each title is rounded up)
${notes.map((n) => `- ${n}`).join('\n')}
`;
	return { csv, leftCsv, markdown };
}

/** The approved rows: only the first two columns are read, so a spreadsheet may reformat the rest. */
export function readCandidates(csv: string): { kind: MediaKind; tmdbId: number }[] {
	const [head, ...rows] = csv
		.replace(/^\ufeff/, '')
		.trim()
		.split(/\r?\n/);
	if (!head.startsWith('media_type,tmdb_id')) throw new Error('not a candidates.csv');
	const seen = new Set<string>();
	return rows.flatMap((row, i) => {
		const m = /^(film|show),(\d+)(?:,|$)/.exec(row);
		if (!m) throw new Error(`candidates.csv row ${i + 2} is malformed`);
		if (seen.has(m[0])) return [];
		seen.add(m[0]);
		return [{ kind: m[1] as MediaKind, tmdbId: Number(m[2]) }];
	});
}
