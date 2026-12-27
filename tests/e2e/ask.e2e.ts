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
	await expect(page.getByRole('link', { name: /Synthetic Film/ })).toHaveAttribute(
		'href',
		'/film/Q1'
	);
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
	const ph = page.locator('#pick-Q1 a > span').first();
	await expect(ph).toBeVisible();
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

test('Show more extends the row and Different picks adds one, both keeping the request and what was shown', async ({
	page
}) => {
	const sent: unknown[] = [];
	await page.route('**/api/companion', async (route) => {
		sent.push(route.request().postDataJSON() as unknown);
		const n = sent.length;
		await new Promise((r) => setTimeout(r, 150));
		await route.fulfill({
			json: {
				reply: `Answer ${n}.`,
				picks: [{ film: { ...film, id: `Q${n}`, title: `Film ${n}` }, reason: '' }],
				notFound: false,
				mode: n === 1 ? 'ai' : 'catalog',
				hasMore: n < 3,
				intent: { query: 'x' },
				...(n === 1 ? { remaining: 4 } : {})
			}
		});
	});
	await page.goto('/ask');
	await page.getByLabel('Ask for a movie').fill('Jane Example movies');
	await page.getByRole('button', { name: 'Ask', exact: true }).click();
	const more = page.getByRole('button', { name: 'Show more' });
	// Pressed three times at once: one request.
	await more.evaluate((b: HTMLButtonElement) => [b.click(), b.click(), b.click()]);
	await expect(page.getByText('1 more movie added.')).toBeVisible();
	expect(sent).toHaveLength(2);
	expect(sent[1]).toMatchObject({
		message: 'Jane Example movies, more',
		shown: ['Q1'],
		intent: { query: 'x' }
	});
	await expect(page.locator('ul:has(#pick-Q1) > #pick-Q2')).toBeVisible();
	await expect(page.getByText('4 AI turns left today')).toBeVisible();

	await page.getByRole('button', { name: 'Different picks' }).click();
	await expect(page.getByRole('heading', { name: 'Different picks' }).first()).toBeVisible();
	await expect(page.locator('#pick-Q3')).toBeVisible();
	expect(sent[2]).toMatchObject({ message: 'Jane Example movies, six more', shown: ['Q1', 'Q2'] });
	// Nothing left to add: only refining remains, and it puts the cursor in the composer.
	await expect(more).toHaveCount(0);
	await expect(page.getByText('No more movies match this request.')).toBeVisible();
	await page.getByRole('button', { name: 'Refine picks' }).click();
	await expect(page.getByLabel('Ask for a movie')).toBeFocused();
});

test('suggestions send a full request, and Ask is reached from its header icon', async ({
	page
}) => {
	const sent: string[] = [];
	await page.route('**/api/companion', (route) => {
		sent.push((route.request().postDataJSON() as { message: string }).message);
		return route.fulfill({
			json: { reply: 'Nothing fits.', picks: [], notFound: true, mode: 'ai', remaining: 2 }
		});
	});
	await page.goto('/about');
	const header = page.getByRole('banner');
	await expect(header.getByRole('navigation').getByRole('link', { name: 'Ask' })).toHaveCount(0);
	await header.getByRole('link', { name: 'Ask MovieLoom' }).click();
	await expect(header.getByRole('link', { name: 'Ask MovieLoom' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await page.getByRole('button', { name: /similar to a movie I liked/ }).click();
	await expect(page.getByLabel('Ask for a movie')).toHaveValue('Something similar to ');
	expect(sent).toEqual([]);
	await page.getByRole('button', { name: 'Movies for tonight' }).click();
	await expect(page.getByRole('log')).toContainText('Nothing fits.');
	expect(sent).toEqual(['Recommend something to watch tonight']);
	// No films: the suggestions come back.
	await expect(page.getByRole('button', { name: 'Underrated thrillers' })).toBeVisible();
});
