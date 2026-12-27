// LOCAL-ONLY, like library.e2e.ts: the whole password journey through the built app and the Neon dev database (neon-http has
// no transactions, which the in-memory tests cannot show). Emails are not delivered; the link is rebuilt from the secret.
//   E2E_DB=1 ORIGIN=http://localhost:4173 node --env-file=.env node_modules/@playwright/test/cli.js test tests/e2e/accounts-db.e2e.ts
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { expect, test } from '@playwright/test';

test.skip(process.env.E2E_DB !== '1', 'local-only: set E2E_DB=1 with a Neon dev DATABASE_URL');
const base = 'http://localhost:4173';
const run = randomUUID().slice(0, 8);
const email = `e2e-${run}@example.invalid`;
const sql = process.env.E2E_DB === '1' ? neon(process.env.DATABASE_URL ?? '') : null;
const q = (text: string, params: unknown[] = []) => sql!.query(text, params);

test.afterAll(async () => {
	if (sql) await q(`delete from "user" where email = $1`, [email]);
});

test('register, confirm, sign in, change and reset the password, delete the account', async ({
	page
}) => {
	const open = (path: string) => page.goto(base + path, { waitUntil: 'networkidle' });
	const signIn = async (password: string) => {
		await page.getByLabel('Email').fill(email);
		await page.getByLabel('Password', { exact: true }).fill(password);
		await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	};
	await open('/register?next=/account');
	await page.getByLabel('Name').fill('E2E Ann');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password', { exact: true }).fill('first password');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();

	await open('/login?next=/account');
	await signIn('first password');
	await expect(page.getByText('Confirm your email first')).toBeVisible();

	const [{ id }] = (await q(`select id from "user" where email = $1`, [email])) as { id: string }[];
	const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
	const body = `${part({ alg: 'HS256' })}.${part({ email, userId: id, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600 })}`;
	const sig = createHmac('sha256', process.env.BETTER_AUTH_SECRET ?? '')
		.update(body)
		.digest('base64url');
	await open(`/verify-email?token=${body}.${sig}&next=%2Faccount`);
	await page.getByLabel('Password', { exact: true }).fill('first password');
	await page.getByRole('button', { name: 'Confirm and sign in' }).click();
	await expect(page.getByRole('heading', { name: 'E2E Ann' })).toBeVisible();

	// Four cards, one dialog: Escape closes it and focus goes back to the card.
	const card = page.getByRole('button', { name: 'Personal information' });
	await card.click();
	await page.getByLabel('Name', { exact: true }).fill('E2E Anna');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByText('Name saved.')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(card).toBeFocused();
	await expect(page.getByRole('heading', { name: 'E2E Anna' })).toBeVisible();

	await page.getByRole('button', { name: 'Login & security' }).click();
	await page.getByRole('button', { name: 'Change password' }).click();
	await page.getByLabel('Current password', { exact: true }).fill('first password');
	await page.getByLabel('New password', { exact: true }).fill('second password');
	await page.getByRole('button', { name: 'Save password' }).click();
	await expect(page.getByText('Password changed.')).toBeVisible();

	// The reset link's token is stored hashed, so plant one the way the server does.
	const token = randomUUID();
	const hashed = createHash('sha256').update(`reset-password:${token}`).digest('base64url');
	await q(
		`insert into verification (id, identifier, value, expires_at) values ($1, $2, $3, now() + interval '10 minutes')`,
		[randomUUID(), hashed, id]
	);
	await open(`/reset-password?token=${token}`);
	await page.getByLabel('New password', { exact: true }).fill('third password');
	await page.getByRole('button', { name: 'Save password' }).click();
	await expect(page.getByText('Password saved.')).toBeVisible();
	expect(await q(`select 1 from session where user_id = $1`, [id])).toHaveLength(0);
	expect(await q(`select 1 from verification where identifier = $1`, [hashed])).toHaveLength(0);
	await signIn('third password');
	await expect(page).toHaveURL(base + '/');

	// An old sign-in cannot delete the account; a new one can.
	await q(`update session set created_at = now() - interval '1 hour' where user_id = $1`, [id]);
	await open('/account');
	await page.getByRole('button', { name: 'Privacy & data' }).click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await page.getByRole('button', { name: 'Sign in again' }).click();
	await expect(page).toHaveURL(/\/login\?next=%2Faccount/);
	await signIn('third password');
	await page.getByRole('button', { name: 'Delete', exact: true }).click(); // back in the same panel
	await page.getByLabel('Type DELETE to confirm').fill('DELETE');
	await page.getByRole('button', { name: 'Delete my account' }).click();
	await expect(page).toHaveURL(base + '/');
	expect(await q(`select 1 from "user" where id = $1`, [id])).toHaveLength(0);
});
