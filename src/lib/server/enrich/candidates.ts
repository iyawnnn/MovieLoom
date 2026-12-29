// Picks the next titles to add, for the owner to approve before anything is written (docs/DEVELOPMENT.md): each list takes its
// share of the most-rated titles we do not hold, and every pick is read in full, so its tier, artwork and cast are known in
// advance. Reads only; importing the approved file is `importOne`. Jobs only, like everything else in enrich/.
import { sql } from 'drizzle-orm';
import { embedText, estimateNeurons } from '../ai/embed';
import type { Db } from '../db/types';
import type { MediaKind } from '../../types';
import type { TmdbDetails, TmdbListItem } from './tmdb';
import { classified } from './tmdb-discover';
import { THEMES } from './roadmap';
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
	/** The requested themes it fits (roadmap.ts). */
	themes: string[];
};
export type Left = { kind: MediaKind; tmdbId: number; list: string; title: string; reason: string };

const WORKERS = 12;
/** A list is read this far at most, however few of its titles are missing. */
const MAX_PAGES = 500;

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
		neurons: estimateNeurons([text]),
		themes: THEMES.filter(([, has]) =>
			has({
				genres: (d.genres ?? []).map((g) => g.name),
				words: (d.keywords?.keywords ?? [])
					.map((k) => k.name)
					.join(' | ')
					.toLowerCase(),
				score: d.vote_average ?? 0,
				votes: d.vote_count ?? 0,
				show: !!show
			})
		).map(([name]) => name)
	};
	return { tier, pick };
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

/** After an import: the approved titles each check fails for, by name. An empty list everywhere is a clean import. */
export async function checkImported(db: Db, rows: { kind: MediaKind; tmdbId: number }[]) {
	const res = await db.execute(sql`
		with want as (select kind, "tmdbId" as num from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as x(kind text, "tmdbId" int)),
		held as (
			select w.kind, w.num, f.id, f.tier, f.year, f.search_text, coalesce(f.title_en, f.title_original) as title
			from want w left join films f on f.kind::text = w.kind and f.tier <> 'C'
				and w.num = case w.kind when 'show' then f.tmdb_tv_id else f.tmdb_id end
		)
		select kind || ' ' || num || coalesce(' ' || title, '') as label,
			id is null as missing,
			tier <> 'A' as "notOnShelves",
			not exists (select 1 from images i where i.film_id = h.id and i.kind = 'poster') as "noPoster",
			not exists (select 1 from credits c where c.film_id = h.id and c.role = 'cast') as "noCast",
			not exists (select 1 from film_embeddings e where e.film_id = h.id) as "noEmbedding",
			kind = 'film' and exists (select 1 from film_tmdb t where t.film_id = h.id
				and (t.extras->>'collectionId')::int not in (select m.collection_id from collection_members m where m.tmdb_id = h.num)) as "noCollection",
			exists (select 1 from films o where o.id <> h.id and o.kind::text = h.kind and o.year = h.year
				and o.search_text = h.search_text) as "possibleDuplicate"
		from held h order by 1`);
	const found = (res as { rows: ({ label: string } & Record<string, boolean>)[] }).rows;
	const failing = (check: string) => found.filter((r) => r[check]).map((r) => r.label);
	const missing = failing('missing');
	return {
		approved: rows.length,
		held: found.length - missing.length,
		missing,
		...Object.fromEntries(
			[
				'notOnShelves',
				'noPoster',
				'noCast',
				'noEmbedding',
				'noCollection',
				'possibleDuplicate'
			].map((c) => [c, failing(c).filter((l) => !missing.includes(l))])
		)
	};
}
