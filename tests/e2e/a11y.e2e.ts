// Automated WCAG 2.x A/AA checks (axe) at phone and desktop widths, plus a 44px touch-target check.
// CI runs the pages that need no database. Set A11Y_BASE=http://localhost:4180 to audit a running preview with
// real data: it adds home, browse, search, series and a film page.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const live = !!process.env.A11Y_BASE;
const base = process.env.A11Y_BASE ?? 'http://localhost:4173';
const staticPages = ['/about', '/legal', '/privacy', '/terms', '/ask', '/search', '/styleguide'];
const dataPages = ['/', '/browse', '/search?q=anak', '/series', process.env.A11Y_FILM ?? '/browse'];

for (const width of [360, 1280]) {
	for (const path of live ? [...staticPages, ...dataPages] : staticPages) {
		test(`${path} has no axe violations at ${width}px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 900 });
			await page.goto(base + path, { waitUntil: 'networkidle' });
			const { violations } = await new AxeBuilder({ page })
				.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
				.analyze();
			expect(
				violations.map(
					(v) => `${v.id}: ${v.nodes.length} node(s), e.g. ${v.nodes[0]?.target.join(' ')}`
				)
			).toEqual([]);
		});
	}
}

test('interactive controls are at least 44px on a phone', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await page.goto(base + '/about', { waitUntil: 'networkidle' });
	const small = await page.evaluate(() =>
		[...document.querySelectorAll('header a, header button, footer a, nav a, main button')]
			.filter((el) => el.checkVisibility())
			.map((el) => ({ el, r: el.getBoundingClientRect() }))
			.filter(({ r }) => r.width > 1 && r.height > 1 && (r.height < 44 || r.width < 44)) // 1px = visually hidden
			.map(
				({ el, r }) =>
					`${el.tagName} "${(el.textContent ?? '').trim().slice(0, 24)}" ${Math.round(r.width)}x${Math.round(r.height)}`
			)
	);
	expect(small).toEqual([]);
});
