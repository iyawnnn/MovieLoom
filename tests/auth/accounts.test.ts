// The real Better Auth against a migrated in-memory Postgres: registration, verification, recovery, linking and limits.
import { randomBytes } from 'node:crypto';
import { betterAuth } from 'better-auth/minimal';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { authOptions, signedInRecently } from '../../src/lib/server/auth-options';
import {
	account,
	films,
	library,
	rateLimit,
	session,
	user,
	verification
} from '../../src/lib/server/db/schema';
import type { Db } from '../../src/lib/server/db/types';
import type { Mail } from '../../src/lib/server/mail';
import { testDb } from '../helpers/db';

const ORIGIN = 'http://localhost:4173';
const signingKey = randomBytes(32).toString('hex');
const PW = 'correct horse battery';
let db: Db;
let close: () => Promise<void>;
let auth: ReturnType<typeof make>;
let inbox: Mail[] = [];
/** Who Google says is signing in. */
let google = { sub: 'g-1', email: 'x@example.test', email_verified: true, name: 'X' };

const make = (mail = true) =>
	betterAuth(
		authOptions({
			db,
			baseURL: ORIGIN,
			secret: signingKey,
			google: { clientId: 'id', clientSecret: 'x' },
			mail: mail ? (m) => Promise.resolve(void inbox.push(m)) : null
		})
	);

/** A tiny browser: keeps cookies, sends Origin, follows nothing. */
function browser(ip = `10.0.0.${Math.floor(Math.random() * 250)}`, a = auth) {
	const jar = new Map<string, string>();
	const go = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
		const res = await a.handler(
			new Request(path.startsWith('http') ? path : `${ORIGIN}/api/auth${path}`, {
				method: body ? 'POST' : 'GET',
				headers: {
					origin: ORIGIN,
					'x-forwarded-for': ip,
					cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
					...(body ? { 'content-type': 'application/json' } : {}),
					...headers
				},
				body: body ? JSON.stringify(body) : undefined
			})
		);
		for (const c of res.headers.getSetCookie()) {
			const [k, ...v] = c.split(';')[0].split('=');
			if (/max-age=0/i.test(c)) jar.delete(k);
			else jar.set(k, v.join('='));
		}
		const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
		return { status: res.status, location: res.headers.get('location') ?? '', data };
	};
	return {
		go,
		me: async () => (await go('/get-session')).data?.user as { id: string } | undefined
	};
}
type Browser = ReturnType<typeof browser>;

const register = (b: Browser, email: string, password = PW) =>
	b.go('/sign-up/email', { name: 'Ann', email, password, callbackURL: '/verify-email' });
const signIn = (b: Browser, email: string, password = PW) =>
	b.go('/sign-in/email', { email, password });
const lastLink = () => inbox.at(-1)!.action.url;
/** What our page does with the emailed link once the password has matched. */
const confirm = (b: Browser, link = lastLink()) =>
	b.go(`/verify-email?token=${new URL(link).searchParams.get('token')}`);
/** Opens the emailed reset link and returns the token it hands to the page. */
async function resetToken(b: Browser, email: string) {
	await b.go('/request-password-reset', { email, redirectTo: '/reset-password' });
	const { location } = await b.go(lastLink());
	return new URL(location, ORIGIN).searchParams.get('token')!;
}
/** The whole Google round trip, with Google's token endpoint answered below. */
async function viaGoogle(b: Browser, start = '/sign-in/social') {
	const { data } = await b.go(start, { provider: 'google', callbackURL: '/library' });
	const state = new URL(data!.url as string).searchParams.get('state')!;
	return b.go(`/callback/google?code=c&state=${state}`);
}
const rows = (email: string) => db.select().from(user).where(eq(user.email, email));

beforeAll(async () => {
	({ db, close } = await testDb());
	vi.stubGlobal('fetch', (url: string | URL) => {
		if (!String(url).startsWith('https://oauth2.googleapis.com/token'))
			throw new Error(`unexpected request to ${String(url)}`);
		const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
		const id_token = `${part({ alg: 'none' })}.${part({ ...google, aud: 'id', iss: 'https://accounts.google.com' })}.x`;
		return Promise.resolve(
			Response.json({ access_token: 'a', id_token, token_type: 'Bearer', expires_in: 3600 })
		);
	});
	auth = make();
});
afterAll(async () => {
	vi.unstubAllGlobals();
	await close();
});
beforeEach(async () => {
	inbox = [];
	await db.delete(rateLimit);
	await db.delete(user);
});

describe('registration', () => {
	it('needs the emailed link before it lets anyone in, and hashes the password', async () => {
		const b = browser();
		expect((await register(b, 'Ann@example.test')).status).toBe(200);
		expect(await b.me()).toBeUndefined();
		const early = await signIn(b, 'ann@example.test');
		expect(early).toMatchObject({ status: 403, data: { code: 'EMAIL_NOT_VERIFIED' } });

		expect((await confirm(b)).status).toBe(200);
		expect(await b.me()).toBeUndefined(); // the link proves the address, it is not a sign-in
		expect((await signIn(b, 'ann@example.test')).status).toBe(200);
		expect(await b.me()).toBeDefined();

		const [a] = await db.select().from(account);
		expect(a.providerId).toBe('credential');
		expect(a.password).not.toContain(PW);
		expect(a.password).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/); // salt:scrypt key
	});

	it('answers the same for a taken address, creates nothing and tells only the owner', async () => {
		const first = await register(browser(), 'ann@example.test');
		await confirm(browser());
		const again = await register(browser(), 'ann@example.test', 'another password');
		expect(again.status).toBe(first.status);
		expect(Object.keys(again.data!)).toEqual(Object.keys(first.data!));
		expect(Object.keys(again.data!.user as object).sort()).toEqual(
			Object.keys(first.data!.user as object).sort()
		);
		expect(await rows('ann@example.test')).toHaveLength(1);
		expect(inbox.at(-1)!.subject).toBe('You already have an account');
	});

	it('emails a link to our page, never to the endpoint that confirms, and keeps the first registration', async () => {
		await browser().go('/sign-up/email', {
			name: 'Ann',
			email: 'ann@example.test',
			password: PW,
			callbackURL: '/verify-email?next=%2Flibrary'
		});
		const link = new URL(lastLink());
		expect(link.origin + link.pathname).toBe(`${ORIGIN}/verify-email`);
		expect(link.searchParams.get('next')).toBe('/library');
		// Someone else registering the address again changes nothing: the first link and password still work.
		const [before] = await rows('ann@example.test');
		await register(browser(), 'ann@example.test', 'attacker password');
		expect((await rows('ann@example.test'))[0].id).toBe(before.id);
		await browser().go(`/verify-email?token=${link.searchParams.get('token')}`);
		expect((await signIn(browser(), 'ann@example.test')).status).toBe(200);
		expect((await signIn(browser(), 'ann@example.test', 'attacker password')).status).toBe(401);
	});

	it('refuses a tampered or expired verification link', async () => {
		const b = browser();
		await register(b, 'ann@example.test');
		const bad = await b.go('/verify-email?token=nope');
		expect(bad.data).toMatchObject({ code: 'INVALID_TOKEN' });
		vi.useFakeTimers({ now: Date.now() + 61 * 60_000, toFake: ['Date'] });
		const late = await confirm(b);
		vi.useRealTimers();
		expect(late.data).toMatchObject({ code: 'TOKEN_EXPIRED' });
		expect((await rows('ann@example.test'))[0].emailVerified).toBe(false);
	});

	it('is off entirely without a mailer', async () => {
		const off = make(false);
		const b = browser(undefined, off);
		expect((await register(b, 'ann@example.test')).status).toBe(400);
		expect((await signIn(b, 'ann@example.test')).status).toBe(400);
		expect(await rows('ann@example.test')).toHaveLength(0);
	});
});

describe('recovery', () => {
	it('resets once, signs out everywhere and refuses the old password', async () => {
		const b = browser();
		await register(b, 'ann@example.test');
		await confirm(b);
		await signIn(b, 'ann@example.test');
		const token = await resetToken(browser(), 'ann@example.test');
		const kept = JSON.stringify([
			await db.select().from(rateLimit),
			await db.select().from(verification)
		]);
		expect(kept).not.toContain(token);
		const other = browser();
		expect((await other.go('/reset-password', { token, newPassword: 'short' })).status).toBe(400);
		expect(
			(await other.go('/reset-password', { token, newPassword: 'a fresh password' })).status
		).toBe(200);
		expect(await b.me()).toBeUndefined();
		expect((await signIn(other, 'ann@example.test')).status).toBe(401);
		expect((await signIn(other, 'ann@example.test', 'a fresh password')).status).toBe(200);
		const twice = await other.go('/reset-password', { token, newPassword: 'third password!' });
		expect(twice).toMatchObject({ status: 400, data: { code: 'INVALID_TOKEN' } });
	});

	it('expires after an hour', async () => {
		await register(browser(), 'ann@example.test');
		const token = await resetToken(browser(), 'ann@example.test');
		vi.useFakeTimers({ now: Date.now() + 61 * 60_000, toFake: ['Date'] });
		const late = await browser().go('/reset-password', { token, newPassword: 'a fresh password' });
		vi.useRealTimers();
		expect(late.status).toBe(400);
	});

	it('does not say whether an address has an account', async () => {
		await register(browser(), 'ann@example.test');
		inbox = [];
		const ask = (path: string, email: string) =>
			browser().go(path, { email, redirectTo: '/reset-password' });
		for (const path of ['/request-password-reset', '/send-verification-email'])
			expect(await ask(path, 'nobody@example.test')).toEqual(await ask(path, 'ann@example.test'));
		expect(inbox.map((m) => m.to)).toEqual(['ann@example.test', 'ann@example.test']);
		const wrong = await signIn(browser(), 'ann@example.test', 'wrong password');
		expect(await signIn(browser(), 'nobody@example.test', 'wrong password')).toEqual(wrong);
	});

	it('refuses links and callbacks that lead off the site', async () => {
		await register(browser(), 'ann@example.test');
		for (const url of ['https://evil.test', '//evil.test', '/\\evil.test']) {
			const r = await browser().go('/request-password-reset', {
				email: 'ann@example.test',
				redirectTo: url
			});
			expect(r.status, url).toBe(403);
			const s = await browser().go('/sign-in/social', { provider: 'google', callbackURL: url });
			expect(s.status, url).toBe(403);
		}
	});
});

describe('Google and passwords together', () => {
	it('keeps an existing Google account, its library and its sign-in when a password is added', async () => {
		google = { sub: 'g-1', email: 'gia@example.test', email_verified: true, name: 'Gia' };
		const b = browser();
		expect((await viaGoogle(b)).location).toBe('/library');
		const me = (await b.me())!;
		await db
			.insert(films)
			.values({ id: 'ml:t', titleOriginal: 'T', tier: 'A', searchText: 't' })
			.onConflictDoNothing();
		await db.insert(library).values({ userId: me.id, filmId: 'ml:t', watchlist: true });

		// Someone else cannot attach a password by registering or by guessing.
		await register(browser(), 'gia@example.test', 'attacker password');
		expect((await signIn(browser(), 'gia@example.test', 'attacker password')).status).toBe(401);

		const token = await resetToken(b, 'gia@example.test');
		await b.go('/reset-password', { token, newPassword: PW });
		const pw = browser();
		expect((await signIn(pw, 'gia@example.test')).status).toBe(200);
		expect((await pw.me())!.id).toBe(me.id);
		const g = browser();
		await viaGoogle(g);
		expect((await g.me())!.id).toBe(me.id);
		expect(await rows('gia@example.test')).toHaveLength(1);
		expect(await db.select().from(library).where(eq(library.userId, me.id))).toHaveLength(1);
	});

	it('never joins Google to a password account by email alone, and the owner can take it back', async () => {
		// An attacker registers the victim's address, and the victim clicks the link.
		const attacker = browser();
		await register(attacker, 'vic@example.test', 'attacker password');
		await confirm(attacker);
		await signIn(attacker, 'vic@example.test', 'attacker password');

		google = { sub: 'g-2', email: 'vic@example.test', email_verified: true, name: 'Vic' };
		const victim = browser();
		expect((await viaGoogle(victim)).location).toContain('error=account_not_linked');
		expect(await victim.me()).toBeUndefined();

		const token = await resetToken(victim, 'vic@example.test');
		await victim.go('/reset-password', { token, newPassword: PW });
		expect(await attacker.me()).toBeUndefined();
		expect((await signIn(attacker, 'vic@example.test', 'attacker password')).status).toBe(401);

		// Signed in, the owner may connect Google explicitly.
		await signIn(victim, 'vic@example.test');
		expect((await viaGoogle(victim, '/link-social')).location).toBe('/library');
		const g = browser();
		await viaGoogle(g);
		expect((await g.me())!.id).toBe((await victim.me())!.id);
	});

	it('will not connect a Google account with another email', async () => {
		const b = browser();
		await register(b, 'ann@example.test');
		await confirm(b);
		await signIn(b, 'ann@example.test');
		google = { sub: 'g-3', email: 'other@example.test', email_verified: true, name: 'O' };
		expect((await viaGoogle(b, '/link-social')).location).toContain('error=email_does_not_match');
		expect(await db.select().from(account).where(eq(account.providerId, 'google'))).toHaveLength(0);
	});

	it('proves an unverified address when its owner resets the password', async () => {
		await register(browser(), 'ann@example.test', 'attacker password');
		const b = browser();
		const token = await resetToken(b, 'ann@example.test');
		await b.go('/reset-password', { token, newPassword: PW });
		expect((await signIn(b, 'ann@example.test')).status).toBe(200);
	});
});

describe('changing a password', () => {
	it('needs the current one and signs out other devices', async () => {
		const b = browser();
		await register(b, 'ann@example.test');
		await confirm(b);
		await signIn(b, 'ann@example.test');
		const other = browser();
		await signIn(other, 'ann@example.test');
		const change = (currentPassword: string) =>
			b.go('/change-password', {
				currentPassword,
				newPassword: 'a fresh password',
				revokeOtherSessions: true
			});
		expect(await change('not my password')).toMatchObject({
			status: 400,
			data: { code: 'INVALID_PASSWORD' }
		});
		expect((await change(PW)).status).toBe(200);
		expect(await b.me()).toBeDefined();
		expect(await other.me()).toBeUndefined();
	});

	it('refuses requests from another site and from nobody', async () => {
		const body = { currentPassword: PW, newPassword: 'a fresh password' };
		expect((await browser().go('/change-password', body)).status).toBe(401);
		const b = browser();
		await register(b, 'ann@example.test');
		await confirm(b);
		await signIn(b, 'ann@example.test');
		expect((await b.go('/change-password', body, { origin: 'https://evil.test' })).status).toBe(
			403
		);
	});
});

describe('limits', () => {
	it('are kept in the database, so a new server instance still enforces them', async () => {
		const ip = '10.1.1.1';
		for (let i = 0; i < 10; i++)
			expect((await signIn(browser(ip), 'ann@example.test', 'wrong password')).status).toBe(401);
		expect((await signIn(browser(ip, make()), 'ann@example.test', 'wrong password')).status).toBe(
			429
		);
		expect((await signIn(browser('10.1.1.2'), 'ann@example.test', 'wrong password')).status).toBe(
			401
		);
		const [row] = await db
			.select()
			.from(rateLimit)
			.where(and(eq(rateLimit.count, 10)));
		expect(row.key).toContain('/sign-in/email');
	});

	it('hold when requests arrive together', async () => {
		const all = await Promise.all(
			Array.from({ length: 12 }, () => register(browser('10.1.1.3'), 'ann@example.test'))
		);
		expect(all.filter((r) => r.status === 200).length).toBeLessThanOrEqual(8);
		expect(await rows('ann@example.test')).toHaveLength(1);
	});
});

it('answers the same when an email cannot be sent, logs no address, and a later resend works', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
	const down = betterAuth(
		authOptions({
			db,
			baseURL: ORIGIN,
			secret: signingKey,
			mail: () => Promise.reject(new Error('to ann@example.test failed'))
		})
	);
	expect((await register(browser('10.1.1.4', down), 'ann@example.test')).status).toBe(200);
	const ask = { email: 'ann@example.test', redirectTo: '/reset-password' };
	expect((await browser('10.1.1.4', down).go('/request-password-reset', ask)).status).toBe(200);
	expect(log).toHaveBeenCalled();
	expect(JSON.stringify(log.mock.calls)).not.toContain('ann@example.test');
	log.mockRestore();
	const b = browser();
	await b.go('/send-verification-email', { email: 'ann@example.test' });
	await confirm(b);
	expect((await signIn(b, 'ann@example.test')).status).toBe(200);
});

it('ends sessions: other devices on request, any when expired, this one on sign-out', async () => {
	const [a, b, c] = [browser(), browser(), browser()];
	await register(a, 'ann@example.test');
	await confirm(a);
	for (const x of [a, b, c]) await signIn(x, 'ann@example.test');
	expect((await a.go('/revoke-other-sessions', {})).status).toBe(200);
	expect([!!(await a.me()), !!(await b.me()), !!(await c.me())]).toEqual([true, false, false]);
	await signIn(b, 'ann@example.test');
	await a.go('/sign-out', {});
	expect([!!(await a.me()), !!(await b.me())]).toEqual([false, true]);
	await db.update(session).set({ expiresAt: new Date(Date.now() - 1000) });
	expect(await b.me()).toBeUndefined();
});

it('lets a signed-in person rename themselves, within the limit', async () => {
	const b = browser();
	await register(b, 'ann@example.test');
	await confirm(b);
	expect((await b.go('/update-user', { name: 'Eve' })).status).toBe(401);
	await signIn(b, 'ann@example.test');
	await b.go('/update-user', { name: `  ${'n'.repeat(200)}` });
	expect((await rows('ann@example.test'))[0]).toMatchObject({
		name: 'n'.repeat(80),
		emailVerified: true
	});
});

it('counts only a fresh sign-in as recent', async () => {
	const at = (min: number) => signedInRecently({ createdAt: new Date(Date.now() - min * 60_000) });
	expect([at(1), at(14), at(16), at(600)]).toEqual([true, true, false, false]);
	expect(await db.select().from(session)).toEqual([]);
});
