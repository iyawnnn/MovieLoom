// LOCAL-ONLY end-to-end for sign-in-gated library flows. It needs a real Neon (neon-http) database, so it is skipped
// unless E2E_DB=1. Run it against the Neon `dev` branch, never anything else:
//   E2E_DB=1 ORIGIN=http://localhost:4173 node --env-file=.env node_modules/@playwright/test/cli.js test tests/e2e/library.e2e.ts
// (the explicit ORIGIN overrides .env so the Better Auth cookie name matches the preview server on :4173).
// No OAuth provider is involved: it inserts a user and session row and signs the session cookie exactly as Better Auth
// does (HMAC-SHA256 of the token with BETTER_AUTH_SECRET, base64, "token.signature", URI-encoded).
import { createHmac, randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { expect, test, type BrowserContext } from '@playwright/test';

// The API checks Origin like a browser's own fetch sends it; Playwright's request context sends none.
const ORIGIN = 'http://localhost:4173';

test.skip(process.env.E2E_DB !== '1', 'local-only: set E2E_DB=1 with a Neon dev DATABASE_URL');
test.describe.configure({ mode: 'serial' });

const DATABASE_URL = process.env.DATABASE_URL ?? '';
const COOKIE_KEY = process.env.BETTER_AUTH_SECRET ?? '';
const BASE = 'http://localhost:4173';
const run = randomUUID().slice(0, 8);
const FILM = `ml:e2e-${run}`;
const SHOW = `ml:e2e-${run}-show`;
const sql = DATABASE_URL ? neon(DATABASE_URL) : null;
const q = (text: string, params: unknown[] = []) => sql!.query(text, params);

const users = {
	a: `e2e-a-${run}`,
	b: `e2e-b-${run}`,
	c: `e2e-c-${run}`,
	d: `e2e-d-${run}`,
	e: `e2e-e-${run}`
};
// A genre only these synthetic films carry, so the For you reason is deterministic on a shared dev database.
const GENRE = `E2E Genre ${run}`;
const LIKED = [1, 2, 3].map((n) => `ml:e2e-${run}-liked${n}`);
const CANDIDATE = `ml:e2e-${run}-cand`;
// 26 films fill one page of 25 and leave one on the second.
const MANY = Array.from(
	{ length: 26 },
	(_, i) => `ml:e2e-${run}-page${String(i + 1).padStart(2, '0')}`
);

async function signIn(context: BrowserContext, userId: string) {
	const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '').slice(0, 8);
	await q(
		`insert into "user" (id, name, email, email_verified) values ($1, $2, $3, true) on conflict do nothing`,
		[userId, `Tester ${userId.slice(4, 5).toUpperCase()}`, `${userId}@example.invalid`]
	);
	await q(
		`insert into session (id, expires_at, token, updated_at, user_id) values ($1, now() + interval '1 day', $2, now(), $3)`,
		[randomUUID(), token, userId]
	);
	const sig = createHmac('sha256', COOKIE_KEY).update(token).digest('base64');
	await context.addCookies([
		{
			name: 'better-auth.session_token',
			value: encodeURIComponent(`${token}.${sig}`),
			url: BASE
		}
	]);
}

test.beforeAll(async () => {
	await q(
		`insert into films (id, title_original, tier, mature, search_text) values ($1, $2, 'A', false, $3)`,
		[FILM, `E2E Film ${run}`, `e2e film ${run}`]
	);
	await q(
		`insert into films (id, title_original, tier, mature, search_text, kind) values ($1, $2, 'A', false, $3, 'show')`,
		[SHOW, `E2E Show ${run}`, `e2e show ${run}`]
	);
	await q(`insert into show_details (film_id, seasons, episodes) values ($1, 2, 16)`, [SHOW]);
	for (const id of [...LIKED, CANDIDATE]) {
		await q(
			`insert into films (id, title_original, tier, mature, genres, search_text) values ($1, $2, 'A', false, $3, $4)`,
			[id, `E2E ${id.slice(-8)}`, [GENRE], `e2e ${id}`]
		);
	}
	// For You picks among well-known films, so the one it should offer needs an audience: Wikipedia reach with TMDB off, votes
	// with it on. The id is one TMDB never uses.
	await q(`update films set src = '{"sitelinks":{"value":500}}'::jsonb where id = $1`, [CANDIDATE]);
	await q(
		`insert into film_tmdb (film_id, tmdb_id, vote_average, vote_count, popularity) values ($1, $2, 9.5, 30000, 90)`,
		[CANDIDATE, -Math.floor(Math.random() * 1e9) - 1]
	);
});

test.afterAll(async () => {
	if (!sql) return;
	await q(`delete from "user" where id = any($1)`, [Object.values(users)]);
	await q(`delete from films where id = any($1)`, [[FILM, SHOW, CANDIDATE, ...LIKED, ...MANY]]);
});

test('anonymous visitors are sent to login with a safe next, and the API refuses them', async ({
	page,
	request
}) => {
	await page.goto('/library?tab=watched');
	await expect(page).toHaveURL(/\/login\?next=%2Flibrary%3Ftab%3Dwatched/);
	await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
	expect((await request.get('/api/library/export')).status()).toBe(401);
	const post = await request.post('/api/library', {
		data: { action: 'watchlist', filmId: FILM, on: true }
	});
	expect(post.status()).toBe(401);
	await page.goto('/login?next=//evil.example');
	await expect(page).toHaveURL(/\/login/);
});

test('watchlist, watched with undo, and rating work on the film page and persist', async ({
	page,
	context
}) => {
	await signIn(context, users.a);
	await page.goto(`/film/${FILM}`);
	const group = page.getByRole('group', { name: 'Your actions' });
	const watchlist = group.getByRole('button', { name: 'Watchlist' });
	const watched = group.getByRole('button', { name: 'Watched' });

	await watchlist.click();
	await expect(watchlist).toHaveAttribute('aria-pressed', 'true');
	await page.reload();
	await expect(watchlist).toHaveAttribute('aria-pressed', 'true');

	await watched.click();
	await expect(watched).toHaveAttribute('aria-pressed', 'true');
	await expect(watchlist).toHaveAttribute('aria-pressed', 'false');
	const toast = page.getByRole('status').filter({ hasText: 'Marked as watched' });
	await expect(toast).toContainText('Removed from your watchlist');
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(toast).toHaveCount(0);
	await expect(watched).toHaveAttribute('aria-pressed', 'false');
	await expect(watchlist).toHaveAttribute('aria-pressed', 'true');
	await page.reload();
	await expect(watched).toHaveAttribute('aria-pressed', 'false');
	await expect(watchlist).toHaveAttribute('aria-pressed', 'true');

	// With the pointer one click saves; with the keyboard the arrows choose and Enter saves.
	await page.getByRole('button', { name: 'Rate this' }).click();
	await page.locator('label', { has: page.getByRole('radio', { name: '8 out of 10' }) }).click();
	await expect(page.getByRole('button', { name: 'Your rating 8/10' })).toBeFocused();
	await page.reload();
	await page.getByRole('button', { name: 'Your rating 8/10' }).click();
	await expect(page.getByRole('radio', { name: '8 out of 10' })).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Enter');
	await page.getByRole('button', { name: 'Your rating 9/10' }).click();
	await page.getByRole('button', { name: 'Remove' }).click();
	await expect(page.getByRole('button', { name: 'Rate this' })).toBeVisible();

	await watchlist.click();
	await expect(watchlist).toHaveAttribute('aria-pressed', 'false');
});

test('a show goes from Watching to Watched and back with Undo, and the Library filters by type', async ({
	page,
	context
}) => {
	await signIn(context, users.a);
	await page.goto(`/film/${SHOW}`);
	await expect(page).toHaveURL(`${BASE}/tv/${encodeURI(SHOW)}`);
	const group = page.getByRole('group', { name: 'Your actions' });
	const watching = group.getByRole('button', { name: 'Watching' });
	const watched = group.getByRole('button', { name: 'Watched' });
	await watching.click();
	await expect(watching).toHaveAttribute('aria-pressed', 'true');
	await watched.click();
	await expect(watched).toHaveAttribute('aria-pressed', 'true');
	await expect(watching).toHaveAttribute('aria-pressed', 'false');
	const saved = page.waitForResponse((r) => !!r.request().postData()?.includes('undo-watched'));
	await page.getByRole('button', { name: 'Undo' }).click();
	await saved;
	await expect(watching).toHaveAttribute('aria-pressed', 'true');
	await expect(watched).toHaveAttribute('aria-pressed', 'false');

	await page.goto('/library?tab=watching');
	const card = page.getByRole('link', { name: new RegExp(`E2E Show ${run}`) });
	await expect(card).toBeVisible();
	// The dropdown by keyboard alone: open, move, choose; the choice is in the address.
	const type = page.getByRole('button', { name: 'Type' });
	await type.focus();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/type=movies/);
	await expect(card).toHaveCount(0);
	await page.getByRole('button', { name: 'Type' }).focus();
	await page.keyboard.press('Enter');
	await page.keyboard.press('Escape');
	await expect(page.getByRole('button', { name: 'Type' })).toBeFocused();
});

test('a failed save rolls back and announces the error', async ({ page, context }) => {
	await signIn(context, users.a);
	await page.goto(`/film/${FILM}`);
	await page.route('**/api/library', (r) => r.fulfill({ status: 500, body: 'no' }));
	const fav = page.getByRole('button', { name: 'Favorite' });
	await fav.click();
	await expect(fav).toHaveAttribute('aria-pressed', 'false');
	await expect(page.getByRole('alert').getByText('did not save')).toBeVisible();
});

test('library page lists the film, export returns it, and user B sees none of it', async ({
	page,
	context,
	browser
}) => {
	await signIn(context, users.a);
	await page.request.post('/api/library', {
		headers: { origin: ORIGIN },
		data: { action: 'watchlist', filmId: FILM, on: true, userId: users.b }
	});
	await page.goto('/library');
	await expect(page.getByRole('link', { name: new RegExp(`E2E Film ${run}`) })).toBeVisible();
	await page.getByRole('button', { name: /^Watched/ }).click();
	await expect(page.getByText('You have not marked anything as watched.')).toBeVisible();

	const exp = await page.request.get('/api/library/export');
	expect(exp.status()).toBe(200);
	expect(exp.headers()['content-disposition']).toContain('attachment');
	const body = (await exp.json()) as { library: { filmId: string }[] };
	expect(body.library.map((r) => r.filmId)).toContain(FILM);

	// The body's userId must be ignored: B has nothing.
	const ctxB = await browser.newContext({ baseURL: BASE });
	await signIn(ctxB, users.b);
	const pageB = await ctxB.newPage();
	await pageB.goto('/library');
	await expect(pageB.getByText('Nothing on your watchlist yet.')).toBeVisible();
	const expB = (await (await pageB.request.get('/api/library/export')).json()) as {
		library: unknown[];
	};
	expect(expB.library).toHaveLength(0);
	await ctxB.close();
});

test('deleting the account needs the typed word and removes the user', async ({
	page,
	context
}) => {
	await signIn(context, users.b);
	await page.goto('/account');
	await page.getByRole('button', { name: 'Privacy & data' }).click();
	const del = page.getByRole('button', { name: 'Delete my account' });
	await expect(del).toHaveCount(0); // nothing sensitive until asked for
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(del).toBeDisabled();
	await page.getByLabel('Type DELETE to confirm').fill('DELETE');
	await del.click();
	await expect(page).toHaveURL(BASE + '/');
	const rows = await q(`select id from "user" where id = $1`, [users.b]);
	expect(rows).toHaveLength(0);
});

test('library unmarks watched and clears a rating', async ({ page, context }) => {
	await signIn(context, users.a);
	const post = (data: Record<string, unknown>) =>
		page.request.post('/api/library', { data, headers: { origin: ORIGIN } });
	await post({ action: 'watched', filmId: FILM });
	await post({ action: 'rating', filmId: FILM, rating: 6 });
	await page.goto('/library');
	await page.getByRole('button', { name: /^Watched/ }).click();
	await page.getByRole('button', { name: /Unmark watched/ }).click();
	await expect(page.getByText('You have not marked anything as watched.')).toBeVisible();
	await page.getByRole('button', { name: /^Rated/ }).click();
	await page.getByRole('button', { name: /Your rating 6\/10/ }).click();
	await page.getByRole('button', { name: 'Remove' }).click();
	await expect(page.getByText('You have not rated anything.')).toBeVisible();
});

test('library pages hold 25 films, keep their place, and survive removing the last film of a page', async ({
	page,
	context
}) => {
	await signIn(context, users.d);
	await q(
		`insert into films (id, title_original, tier, mature, search_text)
		 select id, 'Paged ' || right(id, 2), 'A', false, id from unnest($1::text[]) as id`,
		[MANY]
	);
	await q(
		`insert into library (user_id, film_id, watchlist, rating) select $1, id, true, 7 from unnest($2::text[]) as id`,
		[users.d, MANY]
	);
	const cards = page.locator('main li a[href^="/film/"]');
	const pager = page.getByRole('navigation', { name: 'Pagination' });

	await page.goto('/library?tab=rated&sort=title');
	await expect(cards).toHaveCount(25);
	await expect(pager).toContainText('Page 1 of 2');
	await pager.getByRole('link', { name: 'Next' }).click();
	await expect(page).toHaveURL(/tab=rated&sort=title&page=2/);
	await expect(cards).toHaveCount(1);
	// A changed rating leaves the film where it is.
	await page.getByRole('button', { name: /Your rating 7\/10/ }).click();
	await page.locator('label', { has: page.getByRole('radio', { name: '9 out of 10' }) }).click();
	await expect(page.getByRole('button', { name: /Your rating 9\/10/ })).toBeVisible();
	await expect(cards).toHaveCount(1);

	// Another section starts at its first page, in the same order.
	await page.getByRole('button', { name: /^Watchlist/ }).click();
	await expect(page).toHaveURL(/tab=watchlist&sort=title$/);

	// Back from a film returns to the same page and the same scroll position.
	await page.setViewportSize({ width: 390, height: 700 });
	// On a phone the sections are one line, with the count below them.
	const sections = page.getByRole('group', { name: 'Library sections' });
	expect((await sections.boundingBox())!.height).toBeLessThan(50);
	await expect(page.getByText('26 titles')).toBeVisible();
	const last = cards.last();
	await last.scrollIntoViewIfNeeded();
	const y = await page.evaluate(() => scrollY);
	expect(y).toBeGreaterThan(200);
	await last.click();
	await expect(page).toHaveURL(/\/film\//);
	await page.goBack();
	await expect(cards).toHaveCount(25);
	await expect.poll(() => page.evaluate((v) => Math.abs(scrollY - v), y)).toBeLessThan(40);

	// Taking out the only film of page 2 shows page 1 rather than an empty page.
	await page.goto('/library?tab=watchlist&sort=title&page=2');
	await page.getByRole('button', { name: /Remove from watchlist/ }).click();
	await expect(cards).toHaveCount(25);
	await expect(pager).toHaveCount(0);
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Discover leaves out what was marked on a card, and Include watched brings it back', async ({
	page,
	context
}) => {
	await signIn(context, users.e);
	let reads = 0;
	page.on('request', (r) => {
		if (r.url().endsWith('/api/library') && r.method() === 'GET') reads++;
	});
	const url = `/discover?genre=${encodeURIComponent(GENRE)}&sort=title`;
	const card = page.locator(`main a[href="/film/${LIKED[1]}"]`);
	await page.goto(url);
	await expect(page.locator('main a[href^="/film/ml:e2e-"]').first()).toBeVisible();
	await card.hover();
	const actions = page.getByRole('group', { name: `Actions for E2E ${LIKED[1].slice(-8)}` });
	await actions.getByRole('button', { name: 'Watched' }).click();
	await expect(page).toHaveURL(/\/discover/); // the card under the button did not open
	await expect(page.getByRole('status').getByText('Marked as watched')).toBeVisible();
	await page.locator(`main a[href="/film/${LIKED[2]}"]`).hover();
	expect(reads).toBe(1);

	await page.reload();
	await expect(page.locator(`main a[href="/film/${LIKED[2]}"]`)).toBeVisible();
	await expect(card).toHaveCount(0);
	await page.getByRole('switch', { name: 'Include watched' }).click();
	await expect(page).toHaveURL(/watched=1/);
	await expect(card).toBeVisible();
	await expect(page.getByRole('switch', { name: 'Include watched' })).toBeChecked();
	await expect(
		page.locator('li', { has: page.locator(`a[href="/film/${LIKED[1]}"]`) }).getByText('Watched')
	).toBeAttached();

	// Search still finds a watched title.
	await page.request.post('/api/library', {
		headers: { origin: ORIGIN },
		data: { action: 'watched', filmId: FILM }
	});
	await page.goto(`/search?q=${encodeURIComponent(`E2E Film ${run}`)}`);
	await expect(page.locator(`main a[href="/film/${FILM}"]`).first()).toBeVisible();
});

test('For You is personal only for signed-in users with enough signals, and stays private', async ({
	page,
	context,
	request
}) => {
	// Anonymous: no shelf, shared-cacheable.
	const anon = await request.get('/');
	expect(anon.headers()['cache-control']).toContain('s-maxage');
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'For you' })).toHaveCount(0);

	await signIn(context, users.c);
	await page.goto('/');
	// A new account gets popular films, said to be so, with no personal reasons.
	await expect(page.getByText(/^Because you like/)).toHaveCount(0);

	for (const [i, id] of LIKED.entries()) {
		const r = await page.request.post('/api/library', {
			headers: { origin: ORIGIN },
			data:
				i === 0
					? { action: 'favorite', filmId: id, on: true }
					: { action: 'rating', filmId: id, rating: 9 }
		});
		expect(r.ok()).toBe(true);
	}
	const res = await page.goto('/');
	expect(res?.headers()['cache-control']).toContain('no-store');
	const shelf = page.getByRole('region', { name: 'For You' });
	await expect(shelf.getByRole('link', { name: new RegExp(CANDIDATE.slice(-8)) })).toBeVisible();
	for (const id of LIKED) await expect(shelf.locator(`a[href="/film/${id}"]`)).toHaveCount(0);
});
