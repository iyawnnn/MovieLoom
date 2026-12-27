// Runs against `vite preview` with a dummy DATABASE_URL, so only what works without a database is covered:
// the pages must degrade to error or empty states, stay noindex, and never leak internals.
import { expect, test } from '@playwright/test';

test('home degrades to an error state with a heading, noindex and no stack trace', async ({
	page
}) => {
	await page.goto('/');
	await expect(page.locator('h1')).toHaveCount(1);
	await expect(page.getByRole('alert')).toContainText('could not be loaded');
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
	expect(await page.content()).not.toMatch(/ECONNREFUSED|at async|node_modules/);
});

test('search without a query works without the database, with no empty trending row', async ({
	page
}) => {
	await page.goto('/search');
	await expect(
		page.getByRole('heading', { level: 1, name: 'Find something to watch' })
	).toBeVisible();
	await expect(page.getByRole('searchbox')).toBeVisible();
	await expect(page.getByText('Trending Now')).toHaveCount(0);
});

test('a film id with the database down gives a plain error page, not a stack', async ({ page }) => {
	const res = await page.goto('/film/does-not-exist');
	expect([404, 503]).toContain(res?.status());
	await expect(page.getByRole('alert')).toBeVisible();
	expect(await page.content()).not.toMatch(/ECONNREFUSED|at async|node_modules/);
});

test('browse and series never show a blank page', async ({ page }) => {
	for (const path of ['/discover?genre=Drama&page=2', '/series']) {
		await page.goto(path);
		await expect(page.locator('h1')).toBeVisible();
	}
});

test('a very long search query wraps instead of widening the page', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto('/search?q=' + 'a'.repeat(200));
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
