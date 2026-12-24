// CP-04: attach Trakt ids and artwork references to films that already carry an IMDb id. Trakt text is never stored
// (only ids, a certification pointer for tiering, a trailer video id and the image URL). Image bytes are NOT downloaded
// or uploaded here: the /art route fetches them on demand and the CDN caches them (docs/ARTWORK.md).
import { and, eq, ne, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { ytId } from '../ingest/trailers';
import { parseArtSource } from '../art/source';
import { pickImageUrl, verifyTraktMovie, type TraktLookup } from './trakt';

export type Target = {
	id: string;
	imdb: string;
	title: string;
	year: number | null;
	traktId: number | null;
};
export type Deps = {
	trakt: { byImdb(imdb: string): Promise<TraktLookup> };
	now(): Date;
};
export type Stats = {
	processed: number;
	attached: number;
	posters: number;
	backdrops: number;
	noImage: number;
	notFound: number;
	review: number;
	errors: number;
	stoppedBy: 'rate_limited' | 'errors' | null;
	failures: string[];
};

async function queueReview(db: Db, t: Target, why: string, extra: Record<string, unknown>) {
	const open = await db
		.select({ id: s.matchReview.id })
		.from(s.matchReview)
		.where(
			and(eq(s.matchReview.filmId, t.id), sql`${s.matchReview.candidate}->>'provider' = 'trakt'`)
		)
		.limit(1);
	if (open.length) return;
	await db.insert(s.matchReview).values({
		filmId: t.id,
		candidate: { provider: 'trakt', filmId: t.id, imdb: t.imdb, ...extra },
		signals: { reason: why }
	});
}

export async function enrichTraktFilms(
	db: Db,
	deps: Deps,
	targets: Target[],
	o: { maxErrors?: number; concurrency?: number } = {}
): Promise<Stats> {
	const maxErrors = o.maxErrors ?? 5;
	const st: Stats = {
		processed: 0,
		attached: 0,
		posters: 0,
		backdrops: 0,
		noImage: 0,
		notFound: 0,
		review: 0,
		errors: 0,
		stoppedBy: null,
		failures: []
	};
	let streak = 0;
	const one = async (t: Target) => {
		const r = await deps.trakt.byImdb(t.imdb);
		st.processed++;
		if (r.kind === 'rate_limited') {
			st.stoppedBy = 'rate_limited';
			return;
		}
		if (r.kind === 'error') {
			st.errors++;
			streak++;
			st.failures.push(`${t.id}: ${r.why}`);
			if (streak >= maxErrors) st.stoppedBy = 'errors';
			return;
		}
		streak = 0;
		if (r.kind === 'not_found') {
			st.notFound++;
			return;
		}
		const { movie } = r;
		const verdict = verifyTraktMovie(t, movie);
		const traktId = movie.ids?.trakt;
		if (verdict.verdict !== 'accept' || !Number.isInteger(traktId) || (traktId as number) <= 0) {
			st.review++;
			await queueReview(db, t, `trakt record not accepted: ${verdict.reason}`, {
				traktId: traktId ?? null,
				traktImdb: movie.ids?.imdb ?? null,
				title: movie.title ?? null,
				year: movie.year ?? null
			});
			return;
		}
		const held = await db
			.select({ id: s.films.id })
			.from(s.films)
			.where(and(eq(s.films.traktId, traktId as number), ne(s.films.id, t.id)))
			.limit(1);
		if (held.length) {
			st.review++;
			await queueReview(db, t, `trakt id already held by ${held[0].id}`, { traktId });
			return;
		}

		const at = deps.now().toISOString();
		const cert = typeof movie.certification === 'string' ? movie.certification.trim() : '';
		await db
			.update(s.films)
			.set({
				traktId,
				src: sql`${s.films.src} || ${JSON.stringify({
					trakt: { source: 'trakt', at },
					...(cert ? { cert: { source: 'trakt', at, value: cert } } : {})
				})}::jsonb`
			})
			.where(eq(s.films.id, t.id));
		st.attached++;

		const vid = ytId(movie.trailer);
		if (vid)
			await db
				.insert(s.trailers)
				.values({ filmId: t.id, videoId: vid, origin: 'trakt' })
				.onConflictDoNothing();

		const have = new Set(
			(
				await db
					.select({ kind: s.images.kind })
					.from(s.images)
					.where(and(eq(s.images.filmId, t.id), eq(s.images.provider, 'trakt')))
			).map((i) => i.kind)
		);
		let missing = false;
		for (const kind of ['poster', 'backdrop'] as const) {
			if (have.has(kind)) continue;
			const url = pickImageUrl(movie, kind);
			if (!url) {
				missing = true;
				continue;
			}
			const source = parseArtSource(url);
			if (!source) {
				st.failures.push(`${t.id} ${kind}: source host not allowed`);
				missing = true;
				continue;
			}
			await db
				.insert(s.images)
				.values({
					filmId: t.id,
					kind,
					sourceUrl: source.href,
					provider: 'trakt',
					attribution: { source: 'trakt' },
					fetchedAt: deps.now()
				})
				.onConflictDoUpdate({
					target: [s.images.filmId, s.images.kind, s.images.provider],
					set: { sourceUrl: source.href, fetchedAt: deps.now() }
				});
			if (kind === 'poster') st.posters++;
			else st.backdrops++;
		}
		if (missing) st.noImage++;
	};
	// Workers share one Trakt pacer, so concurrency overlaps the DB and image work, not the API calls.
	let next = 0;
	await Promise.all(
		Array.from({ length: Math.max(1, o.concurrency ?? 1) }, async () => {
			while (!st.stoppedBy && next < targets.length) await one(targets[next++]);
		})
	);
	return st;
}
