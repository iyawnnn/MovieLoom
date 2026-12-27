import { expect, test } from '@playwright/test';

// Live search against a stubbed API, so it runs without a database: what matters here is the order of events.
const film = (title: string) => ({
	id: 'Q' + title.length,
	title,
	titleOriginal: null,
	year: 2001,
	tier: 'A',
	genres: [],
	posterUrl: null,
	backdropUrl: null,
	cardUrl: null,
	rating: null
});
const answer = (q: string) => ({
	films: [film(`Result for ${q}`)],
	hasMore: false,
	best: null,
	people: [],
	series: [],
	franchises: [],
	facets: { decades: [], genres: [] },
	strong: true
});

test('results follow the typing, a late answer never replaces a newer one, and the address keeps the query', async ({
	page
}) => {
	const asked: string[] = [];
	await page.route('**/api/shelves?*', (route) =>
		route.fulfill({ json: { shelves: [{ films: [film('A trending film')] }], next: null } })
	);
	await page.route('**/api/search?*', async (route) => {
		const q = new URL(route.request().url()).searchParams.get('q') ?? '';
		asked.push(q);
		if (q === 'du') await new Promise((r) => setTimeout(r, 1500));
		await route.fulfill({ json: answer(q) }).catch(() => {}); // a cancelled request has nobody to answer
	});
	await page.goto('/search');
	const box = page.getByRole('searchbox');
	await expect(box).toBeFocused();
	await box.pressSequentially('du');
	await expect.poll(() => asked).toEqual(['du']);
	await box.pressSequentially('ne', { delay: 30 });
	await expect(page.getByText('Result for dune').first()).toBeVisible();
	await page.waitForTimeout(1600);
	await expect(page.getByText('Result for dune').first()).toBeVisible();
	await expect(box).toHaveValue('dune');
	await expect(box).toBeFocused();
	expect(asked).toEqual(['du', 'dune']); // one request per pause, not per key
	expect(new URL(page.url()).search).toBe('?q=dune');

	// Away and back: the search is as it was left.
	await page.getByRole('link', { name: 'About' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'About MovieLoom' })).toBeVisible();
	await page.goBack();
	await expect(box).toHaveValue('dune');
	await expect(page.getByText('Result for dune').first()).toBeVisible();

	await page.getByRole('button', { name: 'Clear search' }).click();
	await expect(box).toHaveValue('');
	await expect(page.getByRole('heading', { name: 'Trending Now' })).toBeVisible();
	await expect(page.getByText('Result for dune')).toHaveCount(0);
});

test('words typed before the page script has loaded are kept and searched for', async ({
	page
}) => {
	await page.route('**/api/search?*', (route) =>
		route.fulfill({ json: answer(new URL(route.request().url()).searchParams.get('q') ?? '') })
	);
	let load = () => {};
	const typed = new Promise<void>((r) => (load = r));
	await page.route(/\.(?:js|ts|svelte)(?:\?|$)|\/@/, async (route) => {
		await typed;
		await route.continue();
	});
	await page.goto('/search', { waitUntil: 'commit' });
	const box = page.getByRole('searchbox');
	await box.fill('dune');
	load();
	await expect(page.getByText('Result for dune').first()).toBeVisible({ timeout: 15_000 });
	await expect(box).toHaveValue('dune');
});

test('only used searches are remembered; each can be run again or removed', async ({ page }) => {
	await page.route('**/api/search?*', (route) =>
		route.fulfill({ json: answer(new URL(route.request().url()).searchParams.get('q') ?? '') })
	);
	await page.goto('/search');
	const box = page.getByRole('searchbox');
	const recent = page.getByRole('region', { name: 'Recent searches' });
	for (const q of ['heat', 'alien', 'dune']) {
		await box.fill(q);
		await expect(page.getByText(`Result for ${q}`).first()).toBeVisible();
		if (q !== 'alien') await box.press('Enter'); // alien was typed, never used
		await box.fill('');
	}
	await expect(recent.getByRole('link')).toHaveText(['dune', 'heat']);

	await recent.getByRole('link', { name: 'heat' }).click();
	await expect(box).toHaveValue('heat');
	await expect(page.getByText('Result for heat').first()).toBeVisible();
	await page.reload({ waitUntil: 'networkidle' }); // a press before the script has loaded does nothing
	await page.getByRole('button', { name: 'Clear search' }).click();
	await expect(recent.getByRole('link')).toHaveText(['heat', 'dune']);

	await page.getByRole('button', { name: 'Remove heat from recent searches' }).click();
	await expect(
		page.getByRole('button', { name: 'Remove dune from recent searches' })
	).toBeFocused();
	await page.getByRole('button', { name: 'Remove dune from recent searches' }).click();
	await expect(recent).toHaveCount(0);
	await expect(box).toBeFocused();
});

test('a failed search says so and Retry runs it again', async ({ page }) => {
	let up = false;
	await page.route('**/api/search?*', (route) =>
		up ? route.fulfill({ json: answer('dune') }) : route.fulfill({ status: 503, body: '' })
	);
	await page.goto('/search');
	await page.getByRole('searchbox').fill('dune');
	await expect(page.getByRole('alert')).toContainText('Search is not answering');
	up = true;
	await page.getByRole('link', { name: 'Retry' }).click();
	await expect(page.getByText('Result for dune').first()).toBeVisible();
	await expect(page.getByRole('searchbox')).toHaveValue('dune');
});
