import { expect, test } from '@playwright/test';

// The provider and the database are not involved: /api/companion is stubbed, so this checks the page itself.
const film = {
	id: 'Q1',
	title: 'Synthetic Film',
	titleOriginal: null,
	year: 1999,
	genres: [],
	tier: 'A',
	mature: false,
	posterUrl: null,
	backdropUrl: null
};

test('asks, shows a grounded pick, and says when it is catalog-only', async ({ page }) => {
	await page.route('**/api/companion', (route) =>
		route.fulfill({
			json: {
				reply: 'Eto yung mga movies sa MovieLoom catalog.',
				picks: [{ film, reason: '' }],
				notFound: false,
				mode: 'fallback',
				why: 'ip_limit',
				remaining: 0
			}
		})
	);
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto('/ask');
	await page.getByLabel('Ask for a movie').fill('gusto ko ng scary na movie');
	await page.getByRole('button', { name: 'Ask', exact: true }).click();
	await expect(page.getByRole('log')).toContainText('Eto yung mga movies');
	await expect(page.getByTestId('fallback-note')).toContainText('straight from the catalog');
	await expect(page.getByRole('link', { name: 'Synthetic Film' })).toHaveAttribute(
		'href',
		'/film/Q1'
	);
	await expect(page.getByRole('main').getByText('Built with Llama')).toBeVisible();
});

test('offers a retry when the request fails', async ({ page }) => {
	let n = 0;
	await page.route('**/api/companion', (route) =>
		++n === 1
			? route.abort()
			: route.fulfill({
					json: { reply: 'ok', picks: [], notFound: true, mode: 'ai', remaining: 2 }
				})
	);
	await page.goto('/ask');
	await page.getByLabel('Ask for a movie').fill('hello there');
	await page.getByRole('button', { name: 'Ask', exact: true }).click();
	await page.getByRole('button', { name: 'Try again' }).click();
	await expect(page.getByRole('log')).toContainText('ok');
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a rate-limit status and a malformed reply both give the friendly error, not a crash', async ({
	page
}) => {
	for (const [route, text] of [
		[{ status: 429, body: 'slow down' }, /busy right now/],
		[{ json: {} }, /Couldn't reach MovieLoom/]
	] as const) {
		await page.route('**/api/companion', (r) => r.fulfill(route));
		await page.goto('/ask');
		await page.getByLabel('Ask for a movie').fill('scary movie');
		await page.getByRole('button', { name: 'Ask', exact: true }).click();
		await expect(page.getByRole('alert')).toContainText(text);
		await page.unroute('**/api/companion');
	}
});

test('a placeholder poster at pick size does not clip its label', async ({ page }) => {
	await page.route('**/api/companion', (r) =>
		r.fulfill({
			json: {
				reply: 'ok',
				picks: [{ film: { ...film, posterUrl: '/art/Q1/poster' }, reason: 'x' }],
				notFound: false,
				mode: 'ai',
				remaining: 1
			}
		})
	);
	await page.route('**/art/**', (r) => r.fulfill({ status: 404, body: '' }));
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto('/ask');
	await page.getByLabel('Ask for a movie').fill('anything');
	await page.getByRole('button', { name: 'Ask', exact: true }).click();
	const ph = page.getByRole('img', { name: /no poster available/ });
	await expect(ph).toBeVisible();
	await expect(ph.getByText('No poster')).toBeHidden(); // the "No poster" eyebrow is dropped when the frame is tiny
	expect(await ph.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});

test('the conversation lives in this tab: it survives a refresh and a visit to a film, and New chat clears it', async ({
	page,
	context
}) => {
	await page.route('**/api/companion', (route) =>
		route.fulfill({
			json: {
				reply: 'Here is one.',
				picks: [{ film, reason: '' }],
				notFound: false,
				mode: 'fallback',
				remaining: 3
			}
		})
	);
	await page.goto('/ask');
	await page.getByLabel('Ask for a movie').fill('something quiet');
	await page.getByRole('button', { name: 'Ask', exact: true }).click();
	await expect(page.getByRole('log')).toContainText('Here is one.');

	await page.reload();
	await expect(page.getByRole('log')).toContainText('something quiet');
	await expect(page.getByRole('log')).toContainText('Here is one.');

	await page.goto('/about');
	await page.goBack();
	await expect(page.getByRole('log')).toContainText('Here is one.');

	// Another tab has its own, empty, conversation: nothing was stored on the server or in shared storage.
	const other = await context.newPage();
	await other.route('**/api/companion', (r) => r.abort());
	await other.goto('/ask');
	await expect(other.getByRole('log')).not.toContainText('Here is one.');
	await other.close();

	await page.getByRole('button', { name: 'New chat' }).click();
	await expect(page.getByRole('log')).not.toContainText('Here is one.');
	await page.reload();
	await expect(page.getByRole('log')).not.toContainText('Here is one.');
	await expect(page.getByRole('link', { name: /your chats/i })).toHaveCount(0);
});
