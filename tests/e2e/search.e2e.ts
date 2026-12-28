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
	person: null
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

test('a missing page answers 404 with a way on', async ({ page }) => {
	const res = await page.goto('/nothing-here');
	expect(res!.status()).toBe(404);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('This scene is missing.');
	const main = page.locator('#main');
	await expect(main.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
	await expect(main.getByRole('link', { name: 'Discover' })).toHaveAttribute('href', '/discover');
});

test('small screens reach the footer links from More, desktops from the footer', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto('/about', { waitUntil: 'networkidle' });
	await expect(page.getByRole('contentinfo')).toBeHidden();
	await page.getByRole('button', { name: 'More' }).click();
	const sheet = page.getByRole('dialog', { name: 'More' });
	await expect(sheet.getByRole('link')).toHaveText([
		'About',
		'Sources & Credits',
		'Privacy',
		'Terms'
	]);
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(page.getByRole('button', { name: 'More' })).toBeFocused();
	await page.getByRole('button', { name: 'More' }).click();
	await sheet.getByRole('link', { name: 'Privacy' }).click();
	await expect(page).toHaveURL(/\/privacy$/);
	await expect(sheet).toBeHidden();
	await page.setViewportSize({ width: 1280, height: 800 });
	await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Terms' })).toBeVisible();
});

test('a grouped dropdown: beside the list by keyboard, under its row on a phone', async ({
	page
}) => {
	await page.setViewportSize({ width: 1024, height: 800 });
	await page.goto('/styleguide', { waitUntil: 'networkidle' });
	const year = page.getByRole('button', { name: 'Year' });
	const panel = page.getByRole('group', { name: 'Year' });
	await year.focus();
	await page.keyboard.press('ArrowDown');
	await expect(panel.getByRole('button', { name: 'Any year' })).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	await expect(panel.getByRole('button', { name: '2010s', exact: true })).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await expect(panel.getByRole('button', { name: 'All of the 2010s' })).toBeFocused();
	await page.keyboard.press('ArrowLeft');
	await expect(panel.getByRole('button', { name: '2010s', exact: true })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(panel).toBeHidden();
	await expect(year).toBeFocused();

	await page.setViewportSize({ width: 390, height: 800 });
	await year.click();
	await expect(panel.getByRole('button', { name: '2011' })).toBeHidden();
	await panel.getByRole('button', { name: '2010s', exact: true }).click();
	await panel.getByRole('button', { name: '2011' }).click();
	await expect(panel).toBeHidden();
	await expect(year).toContainText('2011');

	// A press outside only closes the sheet; what lies under it is not pressed.
	await year.click();
	const sort = page.getByRole('button', { name: 'Sort' });
	await sort.evaluate((el) => {
		el.style.cssText = 'position:fixed;top:80px;left:10px';
		el.addEventListener('click', () => (document.title = 'pressed'));
	});
	await page.mouse.click(40, 100);
	await expect(panel).toBeHidden();
	expect(await page.title()).not.toBe('pressed');
});
