import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	TmdbAuthError,
	createTmdb,
	loadTmdb,
	verifyTmdbMovie
} from '../../src/lib/server/enrich/tmdb';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function rig(res: () => Response | Promise<Response>) {
	let t = 0;
	const calls: { url: string; headers: Record<string, string> }[] = [];
	const deps = {
		now: () => t,
		sleep: (ms: number) => ((t += ms), Promise.resolve()),
		fetch: ((u: string, i?: RequestInit) => {
			calls.push({ url: String(u), headers: i?.headers as Record<string, string> });
			return Promise.resolve(res());
		}) as typeof fetch
	};
	return { deps, calls };
}

describe('TMDB provider is disabled unless explicitly switched on', () => {
	const { deps, calls } = rig(() => json({}));
	it.each([
		['nothing set', {}],
		['flag only', { TMDB_ENABLED: 'true' }],
		['token only', { TMDB_READ_TOKEN: 't' }],
		['flag false', { TMDB_ENABLED: 'false', TMDB_READ_TOKEN: 't' }],
		['blank token', { TMDB_ENABLED: 'true', TMDB_READ_TOKEN: '  ' }]
	])('returns null and makes no request: %s', (_n, env) => {
		expect(loadTmdb(env, deps)).toBeNull();
		expect(calls).toHaveLength(0);
	});
	it('builds a client only with the flag and a token', () => {
		expect(loadTmdb({ TMDB_ENABLED: 'true', TMDB_READ_TOKEN: 't' }, deps)).not.toBeNull();
	});
	it('is imported only by the ingest job, never by a page, route, hook or the request path', () => {
		const walk = (d: string): string[] =>
			readdirSync(d).flatMap((n) =>
				statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]
			);
		const allowed = (f: string) =>
			/enrich[\\/]tmdb(-run|-discover)?\.ts$|scripts[\\/]enrich[\\/]/.test(f);
		const users = ['src', 'scripts']
			.flatMap(walk)
			.filter((f) => /\.(ts|js|mjs|svelte)$/.test(f) && !allowed(f))
			.filter((f) => /enrich\/tmdb/.test(readFileSync(f, 'utf8')));
		expect(users).toEqual([]);
	});
});

describe('createTmdb.byImdb', () => {
	const make = (res: () => Response | Promise<Response>) => {
		const r = rig(res);
		return { ...r, tmdb: createTmdb({ token: 'secret-token', ...r.deps }) };
	};
	it('sends the token as a header, never in the URL', async () => {
		const { tmdb, calls } = make(() => json({ movie_results: [{ id: 9, title: 'Himala' }] }));
		expect(await tmdb.byImdb('tt0083001')).toEqual({
			kind: 'found',
			movie: { id: 9, title: 'Himala' }
		});
		expect(calls[0].url).toContain('/3/find/tt0083001');
		expect(calls[0].url).not.toContain('secret-token');
		expect(calls[0].headers.authorization).toBe('Bearer secret-token');
	});
	it('rejects a malformed id without a request', async () => {
		const { tmdb, calls } = make(() => json({}));
		expect(await tmdb.byImdb('../x')).toEqual({ kind: 'error', why: 'invalid imdb id' });
		expect(calls).toHaveLength(0);
	});
	it('maps empty, 429, 5xx, bad JSON and a bad token', async () => {
		expect(await make(() => json({ movie_results: [] })).tmdb.byImdb('tt0083001')).toEqual({
			kind: 'not_found'
		});
		expect(await make(() => json({}, 429)).tmdb.byImdb('tt0083001')).toEqual({
			kind: 'rate_limited'
		});
		expect(await make(() => json({}, 503)).tmdb.byImdb('tt0083001')).toEqual({
			kind: 'error',
			why: 'HTTP 503'
		});
		expect(await make(() => new Response('<html>')).tmdb.byImdb('tt0083001')).toEqual({
			kind: 'error',
			why: 'malformed JSON'
		});
		expect(await make(() => json({ movie_results: 1 })).tmdb.byImdb('tt0083001')).toEqual({
			kind: 'error',
			why: 'unexpected response shape'
		});
		await expect(make(() => json({}, 401)).tmdb.byImdb('tt0083001')).rejects.toBeInstanceOf(
			TmdbAuthError
		);
	});
	it('keeps the gap between calls', async () => {
		const { tmdb, deps } = (() => {
			const r = make(() => json({ movie_results: [] }));
			return { tmdb: r.tmdb, deps: r.deps };
		})();
		await tmdb.byImdb('tt0083001');
		await tmdb.byImdb('tt0083002');
		expect(deps.now()).toBeGreaterThanOrEqual(250);
	});
});

describe('createTmdb.details', () => {
	const make = (res: () => Response) => {
		const r = rig(res);
		return { ...r, tmdb: createTmdb({ token: 'secret-token', ...r.deps }) };
	};
	it('asks for credits, keywords and recommendations in one header-authenticated call', async () => {
		const { tmdb, calls } = make(() =>
			json({ id: 9, title: 'Himala', keywords: { keywords: [] } })
		);
		const out = await tmdb.details(9);
		expect(out.kind).toBe('found');
		expect(calls).toHaveLength(1);
		expect(calls[0].url).toContain(
			'/3/movie/9?append_to_response=credits,keywords,recommendations,similar'
		);
		expect(calls[0].url).not.toContain('secret-token');
	});
	it('maps invalid id, 404, 429 and a mismatched body', async () => {
		expect(await make(() => json({})).tmdb.details(-1)).toEqual({
			kind: 'error',
			why: 'invalid tmdb id'
		});
		expect(await make(() => json({}, 404)).tmdb.details(9)).toEqual({ kind: 'not_found' });
		expect(await make(() => json({}, 429)).tmdb.details(9)).toEqual({ kind: 'rate_limited' });
		expect(await make(() => json({ id: 10 })).tmdb.details(9)).toEqual({
			kind: 'error',
			why: 'unexpected response shape'
		});
	});
});

describe('verifyTmdbMovie', () => {
	const film = { imdb: 'tt0083001', title: 'Himala', year: 1982 };
	it('never auto-accepts on title and year alone (no second source)', () => {
		expect(
			verifyTmdbMovie(film, { id: 9, title: 'Himala', release_date: '1982-12-25' }).verdict
		).toBe('review');
	});
	it('rejects a different film', () => {
		expect(
			verifyTmdbMovie(film, { id: 9, title: 'Another Film', release_date: '2001-01-01' }).verdict
		).toBe('reject');
	});
});
