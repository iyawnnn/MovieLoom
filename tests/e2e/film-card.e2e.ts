// Film cards and the rating control on the style guide's synthetic data (no database needed).
import { expect, test } from '@playwright/test';

test('a film card goes straight to the film page, and Back returns to the same place', async ({
	page
}) => {
	await page.goto('/styleguide');
	const card = page.getByRole('link', { name: /Sample Film 4/ }).first();
	await card.scrollIntoViewIfNeeded();
	const y = await page.evaluate(() => scrollY);
	await card.click();
	await expect(page).toHaveURL(/\/film\/sample-4$/);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await page.goBack();
	await expect(page).toHaveURL(/\/styleguide$/);
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
});

test('the rating control opens, takes one click, and Escape closes only it', async ({ page }) => {
	await page.goto('/styleguide');
	const rate = page.getByRole('button', { name: 'Your rating 7/10' });
	const layout = () =>
		rate.evaluate((e: HTMLElement) => [
			document.documentElement.scrollHeight,
			e.offsetWidth,
			Math.round(e.getBoundingClientRect().top + scrollY)
		]);
	const before = await layout();
	await rate.click();
	await expect(page.getByRole('radio', { name: '7 out of 10', exact: true })).toBeFocused();
	expect(await layout()).toEqual(before); // it opens over the page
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
