// Card quick actions, their sheet and the toast, on the style guide with the library API answered here (no database).
import { devices, expect, test, type Page } from '@playwright/test';

const NAME = 'Sample Film 6';
async function open(page: Page) {
	const sent: Record<string, unknown>[] = [];
	await page.route('**/api/library', (r) => {
		if (r.request().method() === 'GET') return r.fulfill({ json: { states: {} } });
		sent.push(r.request().postDataJSON() as Record<string, unknown>);
		return r.fulfill({ json: { ok: true, eventId: 5 } });
	});
	await page.goto('/styleguide');
	const group = page.getByRole('group', { name: `Actions for ${NAME}` });
	await group.scrollIntoViewIfNeeded();
	return { sent, group };
}

test('with a mouse the actions appear on hover and on focus, and never open the title', async ({
	page
}) => {
	const { sent, group } = await open(page);
	await page.mouse.move(0, 0);
	await expect(group).toHaveCSS('opacity', '0');
	const box = (await group.boundingBox())!;
	await page.mouse.move(box.x - 20, box.y - 20);
	await expect(group).toHaveCSS('opacity', '1');
	await expect(group.getByRole('button')).toHaveCount(3);
	const save = group.getByRole('button', { name: `Watchlist: ${NAME}` });
	await save.click();
	await expect(save).toHaveAttribute('aria-pressed', 'true');
	await expect(page).toHaveURL(/\/styleguide$/);
	const toast = page.getByRole('status').filter({ hasText: 'Added to your watchlist' });
	const wide = (await page.locator('.toast').boundingBox())!.width;
	expect(wide).toBeGreaterThanOrEqual(400);
	expect(wide).toBeLessThanOrEqual(440);
	await toast.getByRole('button', { name: 'Undo' }).click();
	await expect(save).toHaveAttribute('aria-pressed', 'false');
	await expect(toast).toHaveCount(0);
	expect(sent.map((b) => b.on)).toEqual([true, false]);

	await page.mouse.move(0, 0);
	await page.locator('main').focus();
	await expect(group).toHaveCSS('opacity', '0');
	await save.focus();
	await expect(group).toHaveCSS('opacity', '1');
});

test.describe('on a phone', () => {
	test.use({ viewport: devices['Pixel 7'].viewport, hasTouch: true, isMobile: true });

	test('one button opens the three as a sheet, and the toast stands centred above the navigation', async ({
		page
	}) => {
		const { sent, group } = await open(page);
		await expect(group.getByRole('button')).toHaveCount(1);
		const more = group.getByRole('button', { name: `Actions: ${NAME}` });
		const size = (await more.boundingBox())!;
		expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
		await more.tap();
		const sheet = page.getByRole('dialog', { name: NAME });
		await expect(sheet.getByRole('button', { name: 'Favorite' })).toBeVisible();
		await expect(sheet.locator('[aria-pressed]')).toHaveCount(3);
		await sheet.getByRole('button', { name: 'Watched' }).tap();
		await expect(sheet).toHaveCount(0);
		expect(sent.map((b) => b.action)).toEqual(['watched']);

		const undo = page.getByRole('status').getByRole('button', { name: 'Undo' });
		await expect(undo).toBeVisible();
		await page.waitForTimeout(300); // its entrance
		const toast = (await page.locator('.toast').boundingBox())!;
		const nav = (await page.getByRole('navigation', { name: 'Primary, mobile' }).boundingBox())!;
		const width = page.viewportSize()!.width;
		expect(toast.y + toast.height).toBeLessThan(nav.y);
		expect(Math.abs(toast.x + toast.width / 2 - width / 2)).toBeLessThan(2);
		await undo.tap();
		await expect(page.locator('.toast')).toHaveCount(0);
		expect(sent.at(-1)).toMatchObject({ action: 'undo-watched', eventId: 5 });
	});
});
