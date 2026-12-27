// Automated WCAG 2.x A/AA checks (axe) at phone and desktop widths, plus a 44px touch-target check.
// CI runs the pages that need no database. Set A11Y_BASE=http://localhost:4180 to audit a running preview with
// real data: it adds home, browse, search, series and a film page.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const live = !!process.env.A11Y_BASE;
const base = process.env.A11Y_BASE ?? 'http://localhost:4173';
const staticPages = [
	'/about',
	'/legal',
	'/privacy',
	'/terms',
	'/ask',
	'/search',
	'/styleguide',
	'/login',
	'/register',
	'/forgot-password',
	'/reset-password?token=t',
	'/reset-password',
	'/verify-email'
];
const dataPages = [
	'/',
	'/movies',
	'/tv',
	'/discover',
	'/search?q=anak',
	'/series',
	'/franchises',
	process.env.A11Y_FILM ?? '/discover',
	process.env.A11Y_SHOW ?? '/discover'
];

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

// Keyboard, motion, reflow and forced-colours checks. They use only pages that need no database.
test('the skip link is the first tab stop, shows itself, and moves focus into main', async ({
	page,
	browserName
}) => {
	test.skip(browserName === 'webkit', 'Safari does not Tab to links unless the user enables it');
	await page.setViewportSize({ width: 360, height: 800 });
	await page.goto(base + '/about', { waitUntil: 'networkidle' });
	await page.keyboard.press('Tab');
	const skip = page.getByRole('link', { name: 'Skip to content' });
	await expect(skip).toBeFocused();
	const box = await skip.boundingBox();
	expect(box && box.width > 40 && box.height > 20).toBe(true); // visible when focused, not clipped away
	await page.keyboard.press('Enter');
	expect(await page.evaluate(() => document.activeElement?.id)).toBe('main');
});

test('every tab stop is visible and shows a focus ring (no keyboard trap)', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto(base + '/styleguide', { waitUntil: 'networkidle' });
	const seen = new Set<string>();
	for (let i = 0; i < 80; i++) {
		await page.keyboard.press('Tab');
		const s = await page.evaluate(() => {
			const el = document.activeElement as HTMLElement | null;
			if (!el || el === document.body) return null;
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle(el);
			return {
				key: el.tagName + (el.id || el.getAttribute('href') || el.textContent?.trim().slice(0, 20)),
				visible: el.checkVisibility() && r.width > 0 && r.height > 0,
				ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2
			};
		});
		if (!s) break; // focus left the document: the cycle is complete
		expect(s, `stop ${i}`).toMatchObject({ visible: true, ring: true });
		seen.add(s.key);
	}
	expect(seen.size).toBeGreaterThan(10);
});

test('with prefers-reduced-motion nothing animates or transitions for more than a frame', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(base + '/styleguide', { waitUntil: 'networkidle' });
	const slow = await page.evaluate(() => {
		const secs = (v: string) =>
			v.split(',').map((x) => parseFloat(x) * (x.includes('ms') ? 0.001 : 1));
		return [...document.querySelectorAll('*')]
			.filter((el) => {
				const cs = getComputedStyle(el);
				return Math.max(...secs(cs.transitionDuration), ...secs(cs.animationDuration)) > 0.001;
			})
			.map((el) => el.tagName + '.' + String(el.getAttribute('class')).slice(0, 40));
	});
	expect(slow).toEqual([]);
});

test('content reflows at 320px (400% zoom) without sideways scrolling', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	for (const path of live ? [...staticPages, ...dataPages] : staticPages) {
		await page.goto(base + path, { waitUntil: 'networkidle' });
		const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
		expect(over, `${path} overflows by ${over}px`).toBeLessThanOrEqual(0);
	}
});

test('filled buttons keep an edge in forced-colours mode', async ({ page }) => {
	await page.emulateMedia({ forcedColors: 'active' });
	await page.goto(base + '/styleguide', { waitUntil: 'networkidle' });
	const edge = await page.evaluate(() => {
		const el = document.querySelector('[class~="bg-accent-deep"]');
		return el ? parseFloat(getComputedStyle(el).borderTopWidth) : -1;
	});
	expect(edge).toBeGreaterThan(0);
});

test('back to top appears halfway down, returns to the top and hands focus to the content', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/styleguide');
	const button = page.getByRole('button', { name: 'Back to top' });
	await expect(button).toBeHidden();
	const to = (part: number) =>
		page.evaluate(
			(p) => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * p),
			part
		);
	await to(0.4);
	await expect(button).toBeHidden();
	await to(1);
	await expect(button).toBeVisible();
	// Clear of the phone navigation and, where there is a footer, of its links.
	const nav = page.getByRole('navigation', { name: 'Primary, mobile' });
	for (const width of [320, 390, 820, 1024, 1440]) {
		await page.setViewportSize({ width, height: 700 });
		// The page's length settles a moment after a resize, so scroll and measure again until it has. A real overlap stays.
		await expect(async () => {
			await to(1);
			await expect(button).toBeVisible({ timeout: 1000 });
			const box = (await button.boundingBox())!;
			if (width < 1024)
				expect(box.y + box.height).toBeLessThanOrEqual((await nav.boundingBox())!.y);
			for (const a of await page.locator('footer a').filter({ visible: true }).all()) {
				const b = (await a.boundingBox())!;
				const apart =
					b.x + b.width <= box.x || b.y + b.height <= box.y || b.y >= box.y + box.height;
				expect(apart, `${await a.innerText()} at ${width}`).toBe(true);
			}
		}).toPass({ timeout: 5000 });
	}
	await button.focus();
	await page.keyboard.press('Enter');
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
	await expect(button).toBeHidden();
	await expect(page.locator('#main')).toBeFocused();
});
