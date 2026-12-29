import { describe, expect, it, vi } from 'vitest';

const lookup = vi.fn(() => Promise.resolve({ status: 'miss' as const }));
vi.mock('$app/env/private', () => ({ BETTER_AUTH_SECRET: 'x'.repeat(32), UA_CONTACT: undefined }));
vi.mock('../../src/lib/server/db/index.ts', () => ({ db: {} }));
vi.mock('../../src/lib/server/ingest/ondemand.ts', () => ({ createResolver: () => lookup }));
const { POST } = await import('../../src/routes/api/lookup/+server');

const post = (body: string, origin = 'https://site.test') =>
	Promise.resolve(
		POST({
			request: new Request('https://site.test/api/lookup', {
				method: 'POST',
				headers: { origin, 'content-type': 'application/json' },
				body
			}),
			url: new URL('https://site.test/api/lookup'),
			locals: {},
			getClientAddress: () => '203.0.113.1',
			fetch
		} as unknown as Parameters<typeof POST>[0])
	);

describe('POST /api/lookup', () => {
	it.each([
		['not json', 400],
		['null', 400],
		['{"title":5}', 400],
		['{"title":"a"}', 400],
		[`{"title":"${'a'.repeat(101)}"}`, 400],
		['{"title":"Harbor","userId":"someone"}', 400],
		['{"title":"Harbor","id":"tt0000001"}', 400],
		['{"title":"Harbor","id":7}', 400]
	])('refuses %s', async (body, status) => {
		await expect(post(body)).rejects.toMatchObject({ status });
		expect(lookup).not.toHaveBeenCalled();
	});

	it('refuses another origin', async () => {
		await expect(post('{"title":"Harbor"}', 'https://other.test')).rejects.toMatchObject({
			status: 403
		});
	});

	it('looks a title up once and is never cached', async () => {
		const res = await post('{"title":"Harbor"}');
		expect(await res.json()).toEqual({ status: 'miss' });
		expect(res.headers.get('cache-control')).toBe('no-store');
		expect(lookup).toHaveBeenCalledTimes(1);
	});

	it('passes a picked title on', async () => {
		await post('{"title":"Harbor","id":"Q42"}');
		expect(lookup).toHaveBeenLastCalledWith('Harbor', expect.anything(), 'Q42');
	});
});
