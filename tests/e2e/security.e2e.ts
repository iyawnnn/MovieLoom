import { expect, test } from '@playwright/test';

const pages = ['/about', '/legal', '/privacy', '/terms', '/styleguide'];

for (const path of pages) {
	test(`${path} sends security headers, a nonce CSP and no console violations`, async ({
		page
	}) => {
		const problems: string[] = [];
		page.on('console', (m) => {
			if (m.type() === 'error' || /content security policy/i.test(m.text()))
				problems.push(m.text());
		});
		page.on('pageerror', (e) => problems.push(e.message));

		const res = await page.goto(path);
		const h = res!.headers();
		expect(h['x-content-type-options']).toBe('nosniff');
		expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
		expect(h['cross-origin-opener-policy']).toBe('same-origin');
		expect(h['permissions-policy']).toContain('camera=()');
		const csp = h['content-security-policy'];
		expect(csp).toContain("default-src 'self'");
		expect(csp).toContain("frame-ancestors 'none'");
		expect(csp).toContain('https://www.youtube-nocookie.com');
		expect(csp).toMatch(/script-src 'self' 'nonce-[\w+/=-]+'/);
		await expect(page.locator('h1')).toBeVisible();
		await page.waitForLoadState('networkidle');
		expect(problems).toEqual([]);
	});
}

test('legal page carries the required Trakt notice and names the AI model in use', async ({
	page
}) => {
	await page.goto('/legal');
	await expect(
		page.getByRole('main').getByText('not endorsed or certified by Trakt')
	).toBeVisible();
	await expect(page.getByRole('main').getByText('Mistral Small 3.1').first()).toBeVisible();
	await expect(page.getByText('Llama')).toHaveCount(0);
});

test('robots.txt disallows everything and sitemap is empty while private', async ({ request }) => {
	expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /');
	expect(await (await request.get('/sitemap.xml')).text()).not.toContain('<url>');
});

test('a cross-origin POST is refused by the CSRF origin check', async ({ request }) => {
	const res = await request.post('/api/account', {
		headers: { origin: 'https://evil.test' },
		form: { confirm: 'DELETE' }
	});
	expect(res.status()).toBe(403);
});
