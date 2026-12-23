import { expect, test } from '@playwright/test';

// The provider and the database are not involved: /api/companion is stubbed, so this checks the page itself.
const film = {
	id: 'Q1',
	title: 'Synthetic Film',
	titleEn: null,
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
	await expect(page.getByTestId('fallback-note')).toContainText('plain matches');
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
