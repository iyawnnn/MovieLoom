import { afterAll, describe, expect, it } from 'vitest';
import * as s from '../../src/lib/server/db/schema';
import { createYouTube, QuotaStop, YouTubeError } from '../../src/lib/server/enrich/youtube';
import { createYtLedger, pacificDay } from '../../src/lib/server/enrich/ledger';
import { testDb } from '../helpers/db';

const item = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	snippet: { title: 'T Official Trailer', channelId: 'UCx', channelTitle: 'Studio' },
	status: { privacyStatus: 'public', embeddable: true },
	contentDetails: {},
	...over
});
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
function rig(res: () => Response, allow = true) {
	const calls: string[] = [];
	const spent: [string, number][] = [];
	const yt = createYouTube({
		key: 'SECRETKEY',
		ledger: { spend: (k, n) => (spent.push([k, n]), Promise.resolve(allow)) },
		fetch: ((u: string) => (
			calls.push(String(u)),
			Promise.resolve(res())
		)) as unknown as typeof fetch
	});
	return { yt, calls, spent };
}
const ids = (n: number) => Array.from({ length: n }, (_, i) => `vid${String(i).padStart(8, '0')}`);

describe('youtube client', () => {
	it('validates up to 50 ids per call, 1 unit each call, and marks missing videos null', async () => {
		const r = rig(() => json({ items: [item(ids(1)[0])] }));
		const out = await r.yt.videos(ids(60));
		expect(r.calls).toHaveLength(2);
		expect(r.spent).toEqual([
			['units', 1],
			['units', 1]
		]);
		expect(out[ids(1)[0]]).toMatchObject({ playable: true, channelId: 'UCx' });
		expect(out[ids(60)[59]]).toBeNull();
	});

	it('treats private, non-embeddable and PH-blocked videos as not playable', async () => {
		const [a, b, c, d] = ids(4);
		const r = rig(() =>
			json({
				items: [
					item(a, { status: { privacyStatus: 'private', embeddable: true } }),
					item(b, { status: { privacyStatus: 'public', embeddable: false } }),
					item(c, { contentDetails: { regionRestriction: { blocked: ['PH'] } } }),
					item(d, { contentDetails: { regionRestriction: { allowed: ['US'] } } })
				]
			})
		);
		const out = await r.yt.videos([a, b, c, d]);
		expect([a, b, c, d].map((i) => out[i]?.playable)).toEqual([false, false, false, false]);
	});

	it('stops with QuotaStop and makes no call when the ledger refuses', async () => {
		const r = rig(() => json({}), false);
		await expect(r.yt.videos(ids(1))).rejects.toBeInstanceOf(QuotaStop);
		await expect(r.yt.search('x')).rejects.toBeInstanceOf(QuotaStop);
		expect(r.calls).toHaveLength(0);
	});

	it('maps a provider quotaExceeded 403 and a 429 to QuotaStop', async () => {
		const q = rig(() => json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, 403));
		await expect(q.yt.videos(ids(1))).rejects.toBeInstanceOf(QuotaStop);
		await expect(rig(() => json({}, 429)).yt.videos(ids(1))).rejects.toBeInstanceOf(QuotaStop);
	});

	it('throws YouTubeError, without the key, on 5xx and on malformed JSON', async () => {
		for (const res of [() => json({}, 503), () => new Response('<html>', { status: 200 })]) {
			const err: unknown = await rig(res)
				.yt.videos(ids(1))
				.catch((e: unknown) => e);
			expect(err).toBeInstanceOf(YouTubeError);
			expect((err as Error).message).not.toContain('SECRETKEY');
		}
	});

	it('search spends one search call and returns video ids', async () => {
		const r = rig(() => json({ items: [{ id: { videoId: 'aaaaaaaaaaa' } }, { id: {} }] }));
		expect(await r.yt.search('Himala 1982 trailer')).toEqual(['aaaaaaaaaaa']);
		expect(r.spent).toEqual([['search', 1]]);
		expect(r.calls[0]).toContain('type=video');
	});
});

describe('yt ledger', () => {
	const t = testDb();
	afterAll(async () => (await t).close());
	const now = () => new Date('2026-12-24T12:00:00Z');

	it('uses the Pacific day', () => {
		expect(pacificDay(new Date('2026-12-24T07:30:00Z'))).toBe('2026-12-23');
		expect(pacificDay(new Date('2026-12-24T08:30:00Z'))).toBe('2026-12-24');
	});

	it('refuses the call that would pass the limit and never exceeds it', async () => {
		const { db } = await t;
		const l = createYtLedger(db, now, { units: 3, searches: 2 });
		expect([
			await l.spend('units', 1),
			await l.spend('units', 1),
			await l.spend('units', 1),
			await l.spend('units', 1)
		]).toEqual([true, true, true, false]);
		expect([
			await l.spend('search', 1),
			await l.spend('search', 1),
			await l.spend('search', 1)
		]).toEqual([true, true, false]);
		const [row] = await db.select().from(s.usage);
		expect(row).toMatchObject({ scope: 'youtube', ytUnits: 3, ytSearches: 2 });
	});

	it('a second ledger instance sees the earlier spend (reruns cannot exceed the day)', async () => {
		const { db } = await t;
		const l = createYtLedger(db, now, { units: 3, searches: 2 });
		expect(await l.spend('units', 1)).toBe(false);
	});
});
