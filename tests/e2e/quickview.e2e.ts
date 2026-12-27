// The quick view runs on the style guide's synthetic cards (no database needed); its data endpoint is answered locally.
import { expect, test } from '@playwright/test';

const payload = {
	film: {
		id: 'sample-4',
		title: 'Sample Film 4',
		titleOriginal: null,
		year: 1994,
		runtime: 101,
		genres: ['Drama'],
		mature: false,
		posterUrl: null,
		backdropUrl: null,
		synopsis: {
			text: 'A synthetic synopsis.',
			source: 'wikipedia',
			url: 'https://en.wikipedia.org/wiki/Example',
			license: 'CC BY-SA 4.0'
		},
		directors: ['Sam Director'],
		cast: [{ name: 'Ana Actor', photoUrl: null }],
		logoUrl: null,
		hasTrailer: true
	},
	state: null,
	signedIn: false
};

test.beforeEach(async ({ page }) => {
	await page.route('**/api/film/*/quick', (r) => r.fulfill({ json: payload }));
	await page.route('**/api/film/*/trailer', (r) => r.fulfill({ status: 404, body: '' }));
});

const card = (page: import('@playwright/test').Page) =>
	page.getByRole('link', { name: /Sample Film 4/ }).first();

test('a plain click opens the quick view, Escape closes it and focus returns to the card', async ({
	page
}) => {
	await page.goto('/styleguide');
	await card(page).scrollIntoViewIfNeeded();
	const y = await page.evaluate(() => scrollY);
	await card(page).click();
	const dialog = page.getByRole('dialog', { name: 'Sample Film 4' });
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText('A synthetic synopsis.');
	await expect(dialog).toContainText('Sam Director');
	await expect(dialog.getByRole('button', { name: 'Watch trailer' })).toBeVisible();
	await expect(dialog.getByRole('link', { name: 'Sign in' })).toBeVisible();
	await expect(dialog.getByRole('link', { name: 'Full details' })).toHaveAttribute(
		'href',
		'/film/sample-4'
	);
	// No navigation, no scroll jump, page behind is inert.
	expect(new URL(page.url()).pathname).toBe('/styleguide');
	expect(await page.evaluate(() => scrollY)).toBe(y);
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(card(page)).toBeFocused();
	expect(await page.evaluate(() => scrollY)).toBe(y);
});

test('Tab never reaches the page behind the dialog', async ({ page }) => {
	await page.goto('/styleguide');
	await card(page).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toBeVisible();
	for (let i = 0; i < 8; i++) {
		await page.keyboard.press('Tab');
		// Inside the dialog, or out in the browser's own UI (body); never a control of the inert page.
		expect(
			await dialog.evaluate(
				(d) => document.activeElement === document.body || d.contains(document.activeElement)
			)
		).toBe(true);
	}
});

test('a modifier click keeps the normal navigation and opens no dialog', async ({ page }) => {
	await page.goto('/styleguide');
	await card(page).click({ modifiers: ['Shift'] });
	await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a failed load offers a retry and Close', async ({ page }) => {
	await page.unroute('**/api/film/*/quick');
	let calls = 0;
	await page.route('**/api/film/*/quick', (r) => {
		calls++;
		return calls === 1 ? r.fulfill({ status: 503, body: '' }) : r.fulfill({ json: payload });
	});
	await page.goto('/styleguide');
	await card(page).click();
	await expect(page.getByText('Could not load this film')).toBeVisible();
	await page.getByRole('dialog').getByRole('button', { name: 'Try again' }).click();
	await expect(page.getByRole('dialog', { name: 'Sample Film 4' })).toBeVisible();
});

test('on a phone it is a bottom sheet within 90% of the height', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/styleguide');
	await card(page).click();
	const box = await page.getByRole('dialog').boundingBox();
	expect(box!.y + box!.height).toBeGreaterThanOrEqual(843);
	expect(box!.height).toBeLessThanOrEqual(844 * 0.9 + 1);
	expect(box!.width).toBeGreaterThanOrEqual(370);
});

test('the rating control opens, takes one click, and Escape closes only it', async ({ page }) => {
	await page.goto('/styleguide');
	const rate = page.getByRole('button', { name: 'Your rating 7/10' });
	await rate.click();
	await expect(page.getByRole('radio', { name: '7 out of 10', exact: true })).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Escape');
	await expect(rate).toBeFocused();
	await rate.click();
	await page
		.locator('label', { has: page.getByRole('radio', { name: '9 out of 10', exact: true }) })
		.click();
	const nine = page.getByRole('button', { name: 'Your rating 9/10' });
	await expect(nine).toBeFocused();
	await nine.press('Enter');
	await expect(page.getByRole('radio', { name: '9 out of 10', exact: true })).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'Your rating 10/10' })).toBeFocused();
});
