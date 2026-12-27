// The sign-in pages in a browser. Replies from /api/auth are mocked, so no database, Google or email is involved;
// tests/auth/accounts.test.ts covers what the server does with them.
import { expect, test, type Page } from '@playwright/test';

const base = 'http://localhost:4173';
type Reply = { status?: number; code?: string };
/** Answers one auth endpoint and records what the page sent it. */
async function mock(page: Page, path: string, ...replies: Reply[]) {
	const sent: Record<string, unknown>[] = [];
	await page.route(`**/api/auth/${path}`, async (route) => {
		sent.push(route.request().postDataJSON() as Record<string, unknown>);
		const r = replies[Math.min(sent.length, replies.length) - 1] ?? {};
		await route.fulfill({
			status: r.status ?? 200,
			json: r.code ? { code: r.code } : { status: true }
		});
	});
	return sent;
}
const open = (page: Page, path: string) => page.goto(base + path, { waitUntil: 'networkidle' });

test('sign-in checks the fields, reports a wrong password and offers a new link when unconfirmed', async ({
	page
}) => {
	const sent = await mock(
		page,
		'sign-in/email',
		{ status: 401, code: 'INVALID_EMAIL_OR_PASSWORD' },
		{ status: 403, code: 'EMAIL_NOT_VERIFIED' },
		{ status: 429 }
	);
	const links = await mock(page, 'send-verification-email', {});
	await open(page, '/login?next=/library');
	const submit = page.getByRole('button', { name: 'Sign in', exact: true });
	const email = page.getByLabel('Email');
	const password = page.getByLabel('Password', { exact: true });

	await submit.click();
	await expect(email).toBeFocused();
	await expect(email).toHaveAccessibleDescription(/Enter an email address/);
	expect(sent).toHaveLength(0);

	await email.fill('ann@example.test');
	await password.fill('wrong password');
	await password.press('Enter');
	await expect(page.getByRole('alert').filter({ hasText: 'do not match' })).toBeVisible();
	expect(sent[0]).toMatchObject({ email: 'ann@example.test', password: 'wrong password' });

	await submit.click();
	await page.getByRole('button', { name: 'Send a new link' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Sent.' })).toBeVisible();
	expect(links[0]).toMatchObject({ callbackURL: '/verify-email?next=%2Flibrary' });

	await submit.click();
	await expect(page.getByText('Too many tries')).toBeVisible();
	expect(page.url()).not.toContain('password');
});

test('registration validates, then asks for the emailed link', async ({ page }) => {
	const sent = await mock(page, 'sign-up/email', {});
	await open(page, '/register');
	await page.getByLabel('Name').fill('Ann');
	await page.getByLabel('Email').fill('ann@example.test');
	const password = page.getByLabel('Password', { exact: true });
	await password.fill('short');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(password).toBeFocused();
	expect(sent).toHaveLength(0);

	await password.fill('correct horse battery');
	await page.getByRole('button', { name: 'Show password' }).click();
	await expect(password).toHaveAttribute('type', 'text');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page.getByRole('heading', { name: 'Check your email' })).toBeFocused();
	await expect(page.getByText('ann@example.test')).toBeVisible();
	expect(sent[0]).toMatchObject({ name: 'Ann', callbackURL: '/verify-email' });

	// The server sends three an hour to one address, so the page stops offering more.
	await mock(page, 'send-verification-email', {}, {});
	const again = page.getByRole('button', { name: 'Send it again' });
	await again.click();
	await expect(page.getByText('It can take a minute')).toBeVisible();
	await again.click();
	await expect(page.getByText('try again in an hour')).toBeVisible();
	await expect(again).toHaveCount(0);
});

test('recovery: ask, choose a password with a cleaned address, and handle a spent link', async ({
	page
}) => {
	await mock(page, 'request-password-reset', {});
	const sent = await mock(page, 'reset-password', { status: 400, code: 'INVALID_TOKEN' });
	await open(page, '/forgot-password');
	await page.getByLabel('Email').fill('ann@example.test');
	await page.getByRole('button', { name: 'Email me a link' }).click();
	await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
	await expect(page.getByText(/^If .* has an account/)).toBeVisible();

	await open(page, '/reset-password?token=secret-token');
	await expect(page).toHaveURL(base + '/reset-password');
	await page.getByLabel('New password', { exact: true }).fill('correct horse battery');
	await page.getByRole('button', { name: 'Save password' }).click();
	expect(sent[0]).toMatchObject({ token: 'secret-token' });
	await expect(page.getByRole('heading', { name: 'This link has expired' })).toBeVisible();
});

test('the pages carry their own frame, keep next, and are not cached', async ({ page }) => {
	const res = await page.goto(base + '/login?next=/library');
	expect(res!.headers()['cache-control']).toContain('no-store');
	await expect(page.getByRole('navigation')).toHaveCount(0);
	await expect(page.getByRole('contentinfo').getByRole('link')).toHaveText([
		'Privacy',
		'Terms',
		'Sources & Credits'
	]);
	await page.getByRole('link', { name: 'Create an account' }).click();
	await expect(page).toHaveURL(/\/register\?next=%2Flibrary$/);
	await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
	await page.goto(base + '/login?error=account_not_linked');
	await expect(page.getByRole('alert').filter({ hasText: 'connect Google' })).toBeVisible();
});

test('a form sent before the page has started never puts the password in the address', async ({
	browser
}) => {
	const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
	await page.goto(base + '/login');
	await page.getByLabel('Email').fill('ann@example.test');
	await page.getByLabel('Password', { exact: true }).fill('correct horse');
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	expect(page.url()).not.toContain('horse');
	await page.context().close();
});

test('phones never download the artwork', async ({ page }) => {
	const art: string[] = [];
	page.on('request', (r) => r.url().includes('loom.svg') && art.push(r.url()));
	await page.setViewportSize({ width: 390, height: 844 });
	await open(page, '/login');
	expect(art).toEqual([]);
});

test('a confirmation link confirms only with the password the account was made with', async ({
	page
}) => {
	const verified: string[] = [];
	await page.route('**/api/auth/verify-email?*', async (route) => {
		verified.push(new URL(route.request().url()).searchParams.get('token')!);
		await route.fulfill({ json: { status: true } });
	});
	await mock(
		page,
		'sign-in/email',
		{ status: 401, code: 'INVALID_EMAIL_OR_PASSWORD' },
		{ status: 403, code: 'EMAIL_NOT_VERIFIED' },
		{}
	);
	const token = `h.${Buffer.from(JSON.stringify({ email: 'ann@example.test' })).toString('base64url')}.s`;
	await open(page, `/verify-email?token=${token}&next=/about`);
	await expect(page).toHaveURL(base + '/verify-email');
	await expect(page.getByText('ann@example.test')).toBeVisible();
	const password = page.getByLabel('Password', { exact: true });
	const confirm = page.getByRole('button', { name: 'Confirm and sign in' });
	await password.fill('not the one');
	await confirm.click();
	await expect(page.getByRole('link', { name: 'Choose a new password instead' })).toBeVisible();
	expect(verified).toEqual([]);
	await password.fill('correct horse battery');
	await confirm.click();
	await expect(page).toHaveURL(base + '/about');
	expect(verified).toEqual([token]);
});

test('sign-in and registration fit a laptop window, and scroll once errors need the room', async ({
	page
}) => {
	const over = () =>
		page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
	// What a 1366x768 screen leaves for the page, with and without a bookmarks bar.
	for (const height of [600, 650]) {
		await page.setViewportSize({ width: 1366, height });
		for (const path of ['/login', '/register']) {
			await open(page, path);
			expect(await over(), `${path} at ${height}px`).toBeLessThanOrEqual(0);
		}
	}
	await page.setViewportSize({ width: 1366, height: 560 });
	await page.getByRole('button', { name: 'Create account' }).click();
	expect(await over()).toBeGreaterThan(0);
	const last = page.getByRole('link', { name: 'Privacy', exact: true });
	await last.scrollIntoViewIfNeeded();
	await expect(last).toBeInViewport({ ratio: 1 });
});
