// LOCAL-ONLY end-to-end for saved chats against a real Neon `dev` database (skipped unless E2E_DB=1; same signed-session
// mechanism as library.e2e.ts, no OAuth provider involved). It drives the real page and the real /api/companion, so a
// turn may spend a few dozen Workers AI neurons through the app's own budget.
//   pnpm build && E2E_DB=1 ORIGIN=http://localhost:4173 node --env-file=.env node_modules/@playwright/test/cli.js test tests/e2e/conversations.e2e.ts
import { createHmac, randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const BASE = 'http://localhost:4173';
test.skip(process.env.E2E_DB !== '1', 'local-only: set E2E_DB=1 with a Neon dev DATABASE_URL');
test.describe.configure({ mode: 'serial' });

const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
const q = (text: string, params: unknown[] = []) => sql!.query(text, params);
const run = randomUUID().slice(0, 8);
const users = { a: `e2e-chat-a-${run}`, b: `e2e-chat-b-${run}` };

async function signIn(context: BrowserContext, userId: string) {
	const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '').slice(0, 8);
	await q(
		`insert into "user" (id, name, email, email_verified) values ($1, $2, $3, true) on conflict do nothing`,
		[userId, `Chat Tester ${userId.slice(-1)}`, `${userId}@example.invalid`]
	);
	await q(
		`insert into session (id, expires_at, token, updated_at, user_id) values ($1, now() + interval '1 day', $2, now(), $3)`,
		[randomUUID(), token, userId]
	);
	const sig = createHmac('sha256', process.env.BETTER_AUTH_SECRET ?? '')
		.update(token)
		.digest('base64');
	await context.addCookies([
		{ name: 'better-auth.session_token', value: encodeURIComponent(`${token}.${sig}`), url: BASE }
	]);
}
test.afterAll(async () => {
	if (sql) await q(`delete from "user" where id = any($1)`, [Object.values(users)]);
});

const ask = async (page: Page, text: string) => {
	await page.getByLabel('Ask for a movie').fill(text);
	await page.getByRole('button', { name: 'Ask', exact: true }).click();
	await expect(page.getByRole('log')).toContainText(text);
	// The turn is done when the working note is gone and the saved list has caught up.
	await expect(page.getByText('Looking through the catalog…')).toHaveCount(0, { timeout: 45_000 });
};
const list = async (page: Page) =>
	(
		(await (await page.request.get('/api/conversations')).json()) as {
			items: { id: string; title: string; messageCount: number }[];
		}
	).items;
const headers = { origin: BASE, 'content-type': 'application/json' };

let idA1 = '';
let idA2 = '';
let titleA1 = '';

test('a signed-in chat is created, saved automatically, and restored after a refresh', async ({
	page,
	context
}) => {
	await signIn(context, users.a);
	await page.goto('/ask');
	await expect(page.getByRole('navigation', { name: 'Saved chats' }).first()).toBeAttached();
	await ask(page, 'Filipino horror movies');
	await expect.poll(async () => (await list(page)).length, { timeout: 15_000 }).toBe(1);
	const [c] = await list(page);
	idA1 = c.id;
	titleA1 = c.title;
	expect(c.messageCount).toBeGreaterThanOrEqual(2);
	expect(titleA1.length).toBeGreaterThan(0);
	await page.reload();
	await expect(page.getByRole('navigation', { name: 'Saved chats' }).first()).toContainText(
		titleA1
	);
	await page
		.getByRole('navigation', { name: 'Saved chats' })
		.first()
		.getByRole('button', { name: titleA1, exact: true })
		.click();
	await expect(page.getByRole('log')).toContainText('Filipino horror movies');
});

test('a new chat starts clean, history switches between chats, and neither carries the other', async ({
	page,
	context
}) => {
	await signIn(context, users.a); // fresh context: the same account on a new session
	await page.goto('/ask');
	await page.getByRole('button', { name: 'New chat' }).first().click();
	await expect(page.getByRole('log')).not.toContainText('Filipino horror movies');
	await ask(page, 'comedy movies from the 90s');
	await expect.poll(async () => (await list(page)).length, { timeout: 15_000 }).toBe(2);
	idA2 = (await list(page)).find((c) => c.id !== idA1)!.id;
	// continuity across sessions: this context never saw the first chat, the server did
	const nav = page.getByRole('navigation', { name: 'Saved chats' }).first();
	await expect(nav).toContainText(titleA1);
	await nav.getByRole('button', { name: titleA1, exact: true }).click();
	await expect(page.getByRole('log')).toContainText('Filipino horror movies');
	await expect(page.getByRole('log')).not.toContainText('comedy movies from the 90s');
});

test('rename and delete persist across a refresh', async ({ page, context }) => {
	await signIn(context, users.a);
	await page.goto('/ask');
	const nav = page.getByRole('navigation', { name: 'Saved chats' }).first();
	await nav.getByRole('button', { name: `Rename ${titleA1}` }).click();
	await page.getByLabel('Chat name').fill('Pinoy scares');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(nav).toContainText('Pinoy scares');
	const second = (await list(page)).find((c) => c.id === idA2)!;
	await nav.getByRole('button', { name: `Delete ${second.title}` }).click();
	await page
		.getByRole('group', { name: 'Delete chat' })
		.getByRole('button', { name: 'Delete' })
		.click();
	await page.reload();
	const after = await list(page);
	expect(after.map((c) => c.id)).toEqual([idA1]);
	expect(after[0].title).toBe('Pinoy scares');
});

test("another account cannot list, read, rename or delete someone else's chat", async ({
	page,
	context,
	request
}) => {
	// anonymous: refused
	expect((await request.get('/api/conversations')).status()).toBe(401);
	expect((await request.get(`/api/conversations/${idA1}`)).status()).toBe(401);
	await signIn(context, users.b);
	await page.goto('/ask');
	expect(await list(page)).toEqual([]);
	for (const [method, data] of [
		['get', undefined],
		['patch', { title: 'stolen' }],
		['delete', undefined]
	] as const) {
		const res = await page.request.fetch(`/api/conversations/${idA1}`, {
			method,
			headers,
			...(data ? { data } : {})
		});
		expect(res.status(), method).toBe(404);
	}
	// and the owner's chat is untouched
	const rows = (await q(`select title from conversations where id = $1`, [idA1])) as {
		title: string;
	}[];
	expect(rows[0].title).toBe('Pinoy scares');
});

test('deleting the account removes its chats and messages', async () => {
	await q(`delete from "user" where id = $1`, [users.a]);
	const left = (await q(
		`select (select count(*) from conversations where id = $1)::int c, (select count(*) from conversation_messages where conversation_id = $1)::int m`,
		[idA1]
	)) as { c: number; m: number }[];
	expect(left[0]).toEqual({ c: 0, m: 0 });
});
