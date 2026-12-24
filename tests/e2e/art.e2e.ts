// The art route needs no database to refuse junk, and every answer carries the security headers and no cookie.
import { expect, test } from '@playwright/test';

test('art route refuses junk cheaply and never sets a cookie', async ({ request }) => {
	for (const path of [
		'/art/Q1/logo',
		'/art/Q1/poster?x=1',
		'/art/not-an-id/poster',
		'/art/Q1;x/poster',
		'/art/%511/poster', // an alias of Q1 would be a second cache key
		'/art/Q1/%70oster'
	]) {
		const res = await request.get(path);
		expect(res.status(), path).toBe(404);
		expect(res.headers()['set-cookie']).toBeUndefined();
		expect(res.headers()['x-content-type-options']).toBe('nosniff');
		expect(res.headers()['cache-control']).toMatch(/s-maxage=3600/);
	}
});

test('art route with the database down is a short-lived miss, not a 500', async ({ request }) => {
	const res = await request.get('/art/Q1/poster');
	expect(res.status()).toBe(404);
	expect(res.headers()['cache-control']).toMatch(/s-maxage=60/);
});
