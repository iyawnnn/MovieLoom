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
	await expect(page.getByText('Search by title, director or cast')).toBeVisible();
});
