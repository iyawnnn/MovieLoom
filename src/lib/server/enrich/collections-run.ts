// Keeps TMDB movie collections current (docs/FRANCHISE-DATA.md). Collections are discovered from the films we hold: every
// TMDB record names the collection its film belongs to. Bounded and incremental: a run fetches only collections that are new
// or due, most watched first, then imports the best-known members we lack. Ingest jobs only, like everything else in enrich/.
import { and, eq, notInArray, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import { TmdbAuthError, type createTmdb } from './tmdb';
import { hideAdult, importOne } from './tmdb-discover';

type Deps = {
	tmdb: Pick<ReturnType<typeof createTmdb>, 'collection' | 'details'>;
	now(): Date;
};

/** A settled collection hardly changes; one with a film just out or on the way does. */
const REFRESH_DAYS = 45;
const REFRESH_DAYS_ACTIVE = 7;
/** A member we lack is imported when a real audience has seen it, or it is a dated, already followed upcoming film. */
export const IMPORT_VOTES = 200;
const IMPORT_UPCOMING_POPULARITY = 3;
const WORKERS = 6;

export type CollectionStats = {
	due: number;
	saved: number;
	gone: number;
	imported: number;
	errors: number;
	stoppedBy: 'rate_limited' | 'errors' | null;
	failures: string[];
};

/** `extra`: collection ids to fetch whatever their age (found by name, not through a film we hold). */
export async function syncCollections(
	db: Db,
	deps: Deps,
	o: { max?: number; maxImports?: number; extra?: number[] } = {}
): Promise<CollectionStats> {
	const st: CollectionStats = {
		due: 0,
		saved: 0,
		gone: 0,
		imported: 0,
		errors: 0,
		stoppedBy: null,
		failures: []
	};
	const now = deps.now().toISOString();
	const due = (await db.execute(sql`
		select k.id from (
			select (t.extras->>'collectionId')::int as id, sum(coalesce(t.vote_count, 0)) as votes
			from film_tmdb t join films f on f.id = t.film_id and f.tier <> 'C'
			where not t.adult and t.extras->>'collectionId' is not null group by 1
			union all
			select c.id, 0 from collections c
		) k
		left join collections c on c.id = k.id
		where c.id is null or c.fetched_at < ${now}::timestamptz - make_interval(days => case when exists (
			select 1 from collection_members m where m.collection_id = c.id and m.release_date > ${now}::timestamptz - interval '30 days'
		) then ${REFRESH_DAYS_ACTIVE}::int else ${REFRESH_DAYS}::int end)
		group by k.id order by bool_or(c.id is null) desc, max(k.votes) desc, k.id
		limit ${o.max ?? 500}`)) as { rows: { id: number }[] };
	const queue = [...new Set([...(o.extra ?? []), ...due.rows.map((r) => r.id)])];
	st.due = queue.length;
	const fail = (what: string) => {
		st.failures.push(what);
		if (++st.errors > 50) st.stoppedBy = 'errors';
	};
	const work = async (list: number[], one: (id: number) => Promise<void>) => {
		const run = async () => {
			for (let id = list.shift(); id !== undefined && !st.stoppedBy; id = list.shift())
				try {
					await one(id);
				} catch (e) {
					if (e instanceof TmdbAuthError) throw e;
					fail(`${id}: ${(e as Error).name}`);
				}
		};
		await Promise.all(Array.from({ length: WORKERS }, run));
	};

	await work(queue, async (id) => {
		const r = await deps.tmdb.collection(id);
		if (r.kind === 'rate_limited') st.stoppedBy = 'rate_limited';
		else if (r.kind === 'error') fail(`${id}: ${r.why}`);
		else if (r.kind === 'found' && (await save(r.collection))) st.saved++;
		else {
			// TMDB dropped it, or nothing in it may be shown.
			await db.delete(s.collections).where(eq(s.collections.id, id));
			st.gone++;
		}
	});

	if (o.maxImports && !st.stoppedBy) {
		const missing = (await db.execute(sql`
			select m.tmdb_id as id from collection_members m
			where not exists (select 1 from films f where f.tmdb_id = m.tmdb_id) and m.release_date is not null
				and (m.votes >= ${IMPORT_VOTES} or (m.release_date > ${now}::date and m.popularity >= ${IMPORT_UPCOMING_POPULARITY}))
			group by m.tmdb_id order by max(m.votes) desc, m.tmdb_id limit ${o.maxImports}`)) as {
			rows: { id: number }[];
		};
		await work(
			missing.rows.map((r) => r.id),
			async (id) => {
				const r = await importOne(db, deps, id);
				if (r.kind === 'rate_limited') st.stoppedBy = 'rate_limited';
				else if (r.kind === 'error') fail(`film ${id}: ${r.why}`);
				else if (r.kind === 'ok') st.imported++;
				// Its full record says adult: it does not stay listed by name either.
				else await db.delete(s.collectionMembers).where(eq(s.collectionMembers.tmdbId, id));
			}
		);
	}
	return st;

	async function save(
		c: Extract<Awaited<ReturnType<Deps['tmdb']['collection']>>, { kind: 'found' }>['collection']
	) {
		const parts = c.parts ?? [];
		const adult = parts.filter((p) => p.adult).map((p) => p.id);
		if (adult.length) await hideAdult(db, adult);
		const seen = new Set<number>();
		const members = parts.flatMap((p) => {
			if (p.adult || !p.title?.trim() || seen.has(p.id)) return [];
			seen.add(p.id);
			return [
				{
					collectionId: c.id,
					tmdbId: p.id,
					title: p.title.trim(),
					releaseDate: /^\d{4}-\d\d-\d\d$/.test(p.release_date ?? '') ? p.release_date! : null,
					votes: p.vote_count ?? 0,
					popularity: p.popularity ?? 0
				}
			];
		});
		if (!c.name?.trim() || !members.length) return false;
		const row = {
			name: c.name.trim(),
			overview: c.overview?.trim() || null,
			posterPath: c.poster_path ?? null,
			backdropPath: c.backdrop_path ?? null,
			fetchedAt: deps.now()
		};
		await db
			.insert(s.collections)
			.values({ id: c.id, ...row })
			.onConflictDoUpdate({ target: s.collections.id, set: row });
		// Written before the leavers are removed, so an interrupted run never leaves a collection empty.
		await db
			.insert(s.collectionMembers)
			.values(members)
			.onConflictDoUpdate({
				target: [s.collectionMembers.collectionId, s.collectionMembers.tmdbId],
				set: {
					title: sql`excluded.title`,
					releaseDate: sql`excluded.release_date`,
					votes: sql`excluded.votes`,
					popularity: sql`excluded.popularity`
				}
			});
		await db.delete(s.collectionMembers).where(
			and(
				eq(s.collectionMembers.collectionId, c.id),
				notInArray(
					s.collectionMembers.tmdbId,
					members.map((m) => m.tmdbId)
				)
			)
		);
		return true;
	}
}
