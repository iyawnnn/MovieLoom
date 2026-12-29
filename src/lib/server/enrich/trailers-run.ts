// Validate the trailer pointers Trakt gave us and, within a small search cap, look for an official one.
// Only the video id, channel id, status and validation time are stored (YouTube policy: revalidate within 30 days).
import { and, eq, inArray, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import type { MediaKind } from '../../types';
import { classify, type Allowlist, type RawFilm, type Video } from '../ingest/trailers';
import { QuotaStop, YouTubeError } from './youtube';

export const FRESH_DAYS = 25;
const SEARCH_RETRY_DAYS = 30;
const DAY = 86_400_000;

type Yt = {
	videos(ids: string[]): Promise<Record<string, Video | null>>;
	search(q: string): Promise<string[]>;
};
export type TrailerStats = {
	films: number;
	skippedFresh: number;
	validatedCalls: number;
	official: number;
	filmmaker: number;
	unverified: number;
	removed: number;
	searched: number;
	errors: number;
	/** The validation budget (units) ran out: nothing more can be checked today. */
	stoppedBy: 'quota' | null;
	/** The search budget ran out: validation continues without searching. */
	searchStopped: boolean;
	failures: string[];
};

/**
 * The shelf titles today's run has work for: stored trailers never checked or due again, and `searches` titles that have none
 * playable and were not looked up lately. Most popular first. Reading only these keeps a daily run small. `freshDays` below
 * the default rechecks earlier than needed.
 */
export async function trailersDue(
	db: Db,
	o: { kind: MediaKind; searches: number; now: Date; freshDays?: number }
): Promise<string[]> {
	const now = o.now.toISOString();
	const fresh = o.freshDays ?? FRESH_DAYS;
	const res = await db.execute(sql`
		with shelf as (
			select f.id, t.popularity,
				exists (select 1 from trailers r where r.film_id = f.id
					and (r.validated_at is null or r.validated_at <= ${now}::timestamptz - make_interval(days => ${fresh}))) as "check",
				coalesce((f.src #>> '{trailerSearch,at}')::timestamptz, 'epoch')
					<= ${now}::timestamptz - make_interval(days => ${SEARCH_RETRY_DAYS}) as search
			from films f left join film_tmdb t on t.film_id = f.id
			where f.tier = 'A' and f.kind = ${o.kind} and not exists (select 1 from trailers r where r.film_id = f.id
				and r.status <> 'unverified' and r.validated_at > ${now}::timestamptz - make_interval(days => ${fresh}))
		), ranked as (
			select *, row_number() over (partition by search order by popularity desc nulls last, id) as n from shelf
		)
		select id from ranked where "check" or (search and n <= ${o.searches})
		order by popularity desc nulls last, id`);
	return (res as { rows: { id: string }[] }).rows.map((r) => r.id);
}

export async function validateTrailers(
	db: Db,
	yt: Yt,
	o: { ids: string[]; now: () => Date; maxSearches?: number; chunk?: number; freshDays?: number }
): Promise<TrailerStats> {
	const st: TrailerStats = {
		films: 0,
		skippedFresh: 0,
		validatedCalls: 0,
		official: 0,
		filmmaker: 0,
		unverified: 0,
		removed: 0,
		searched: 0,
		errors: 0,
		stoppedBy: null,
		searchStopped: false,
		failures: []
	};
	let searchesLeft = o.maxSearches ?? 30;
	const CHUNK = o.chunk ?? 40;
	const now = o.now();
	const allow: Allowlist = {
		official: Object.fromEntries(
			(
				await db
					.select({ id: s.channels.channelId, name: s.channels.name })
					.from(s.channels)
					.where(eq(s.channels.class, 'official'))
			).map((c) => [c.id, c.name])
		)
	};

	for (let i = 0; i < o.ids.length && !st.stoppedBy; i += CHUNK) {
		const ids = o.ids.slice(i, i + CHUNK);
		const films = new Map(
			(await db.select().from(s.films).where(inArray(s.films.id, ids))).map((f) => [f.id, f])
		);
		const trailers = await db.select().from(s.trailers).where(inArray(s.trailers.filmId, ids));
		const directors = await db
			.select({ filmId: s.credits.filmId, name: s.people.name })
			.from(s.credits)
			.innerJoin(s.people, eq(s.people.id, s.credits.personId))
			.where(and(inArray(s.credits.filmId, ids), eq(s.credits.role, 'director')));

		const work = ids.filter((id) => {
			const fresh = trailers.some(
				(t) =>
					t.filmId === id &&
					(t.status === 'official' || t.status === 'filmmaker') &&
					t.validatedAt &&
					now.getTime() - t.validatedAt.getTime() < (o.freshDays ?? FRESH_DAYS) * DAY
			);
			if (fresh) st.skippedFresh++;
			return films.has(id) && !fresh;
		});
		if (!work.length) continue;
		st.films += work.length;

		const raw = new Map<string, RawFilm>(
			work.map((id) => {
				const f = films.get(id)!;
				return [
					id,
					{
						id,
						title: f.titleEn ?? f.titleOriginal,
						altTitles: [f.titleOriginal, f.titleTl, ...f.altTitles].filter((x): x is string => !!x),
						director: directors.find((d) => d.filmId === id)?.name,
						sourced: trailers.filter((t) => t.filmId === id).map((t) => t.videoId)
					}
				];
			})
		);
		const videos: Record<string, Video | null> = {};
		try {
			const need = [...new Set([...raw.values()].flatMap((f) => f.sourced))];
			if (need.length) {
				st.validatedCalls += Math.ceil(need.length / 50);
				Object.assign(videos, await yt.videos(need));
			}
		} catch (e) {
			if (e instanceof QuotaStop) {
				st.stoppedBy = 'quota';
				break;
			}
			if (!(e instanceof YouTubeError)) throw e;
			st.errors++;
			st.failures.push(e.message);
			continue; // old rows stay untouched
		}

		// Search only the films that still have no official or filmmaker trailer, and not twice in 30 days.
		const first = classify({ films: [...raw.values()], videos }, allow);
		for (const r of first) {
			if (r.status !== 'unverified' || searchesLeft <= 0 || st.stoppedBy || st.searchStopped)
				continue;
			const f = films.get(r.id)!;
			const at = (f.src as { trailerSearch?: { at?: string } }).trailerSearch?.at;
			if (at && now.getTime() - Date.parse(at) < SEARCH_RETRY_DAYS * DAY) continue;
			try {
				const found = await yt.search(
					[f.titleEn ?? f.titleOriginal, f.year, 'trailer'].filter(Boolean).join(' ')
				);
				searchesLeft--;
				st.searched++;
				await db
					.update(s.films)
					.set({
						src: sql`${s.films.src} || ${JSON.stringify({ trailerSearch: { source: 'youtube', at: now.toISOString() } })}::jsonb`
					})
					.where(eq(s.films.id, r.id));
				raw.get(r.id)!.search = found;
				const more = found.filter((v) => !(v in videos));
				if (more.length) {
					st.validatedCalls += Math.ceil(more.length / 50);
					Object.assign(videos, await yt.videos(more));
				}
			} catch (e) {
				if (e instanceof QuotaStop) {
					// Search has its own bucket: a refusal there must not stop trailer validation.
					if (e.kind === 'search') st.searchStopped = true;
					else st.stoppedBy = 'quota';
				} else if (e instanceof YouTubeError) {
					st.errors++;
					st.failures.push(e.message);
				} else throw e;
			}
		}

		for (const r of classify({ films: [...raw.values()], videos }, allow)) {
			const have = trailers.filter((t) => t.filmId === r.id);
			for (const t of have) {
				const v = videos[t.videoId];
				if (t.videoId in videos && (!v || !v.playable)) {
					await db
						.delete(s.trailers)
						.where(and(eq(s.trailers.filmId, r.id), eq(s.trailers.videoId, t.videoId)));
					st.removed++;
				} else if (v) {
					await db
						.update(s.trailers)
						.set({
							channelId: v.channelId,
							validatedAt: now,
							status: t.videoId === r.videoId ? r.status : 'unverified'
						})
						.where(and(eq(s.trailers.filmId, r.id), eq(s.trailers.videoId, t.videoId)));
				}
			}
			if (r.videoId && !have.some((t) => t.videoId === r.videoId) && r.status === 'official')
				await db.insert(s.trailers).values({
					filmId: r.id,
					videoId: r.videoId,
					channelId: videos[r.videoId]?.channelId ?? null,
					status: r.status,
					validatedAt: now,
					origin: 'search'
				});
			if (r.videoId) st[r.status]++;
		}
	}
	return st;
}
