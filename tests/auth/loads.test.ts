import { describe, expect, it, vi } from 'vitest';
type Load = (e: Record<string, unknown>) => unknown;

vi.mock('#lib/server/db/index.ts', () => ({ db: {} }));
vi.mock('#lib/server/auth.ts', () => ({ enabledProviders: ['google'] }));
vi.mock('#lib/server/library/index.ts', () => ({
	getLibrary: vi.fn(() => Promise.resolve({ watchlist: [], favorites: [], rated: [], watched: [] }))
}));

const url = (p: string) => new URL('http://localhost' + p);
const redirectOf = async (fn: () => unknown) => {
	try {
		await fn();
	} catch (e) {
		return e as { status: number; location: string };
	}
	return null;
};

describe('root layout load', () => {
	it('exposes only name and image of the user, providers and whether TMDB is on', async () => {
		const { load } = await import('../../src/routes/+layout.server');
		const user = { id: 'u', name: 'Ann', email: 'a@x.invalid', image: null, emailVerified: true };
		const data = await (load as unknown as Load)({ locals: { user } });
		expect(data).toEqual({
			user: { name: 'Ann', image: null },
			chatOwner: expect.stringMatching(/^[0-9a-f]{16}$/) as string,
			providers: ['google'],
			tmdb: false
		});
		// The tab learns a one-way tag of the account, never its id.
		expect((data as { chatOwner: string }).chatOwner).not.toContain('u');
		const anon = await (load as unknown as Load)({ locals: {} });
		expect(anon).toMatchObject({ user: null, chatOwner: 'anon' });
	});
});

describe('protected pages', () => {
	it.each([
		['library', '../../src/routes/library/+page.server'],
		['account', '../../src/routes/account/+page.server']
	])('%s redirects anonymous visitors to login with a safe next', async (name, mod) => {
		const { load } = (await import(/* @vite-ignore */ mod)) as { load: Load };
		const r = await redirectOf(() => load({ locals: {}, url: url(`/${name}?tab=watched`) }));
		expect(r?.status).toBe(303);
		expect(r?.location).toBe(`/login?next=${encodeURIComponent(`/${name}?tab=watched`)}`);
	});
});

describe('login load', () => {
	it('lists configured providers and sanitises next', async () => {
		const { load } = await import('../../src/routes/(auth)/login/+page.server');
		const d = await (load as unknown as Load)({
			locals: {},
			url: url('/login?next=//evil.example')
		});
		expect(d).toEqual({ providers: ['google'], next: '/', callbackError: '', reset: false });
	});
	it('explains why Google did not join a password account', async () => {
		const { load } = await import('../../src/routes/(auth)/login/+page.server');
		const d = await (load as unknown as Load)({
			locals: {},
			url: url('/login?error=account_not_linked')
		});
		expect((d as { callbackError: string }).callbackError).toContain('connect Google');
	});
	it('keeps recovery closed while no email can be sent', async () => {
		for (const page of ['forgot-password', 'reset-password', 'verify-email']) {
			const { load } = (await import(`../../src/routes/(auth)/${page}/+page.server.ts`)) as {
				load: Load;
			};
			const r = await redirectOf(() => load({ locals: {}, url: url(`/${page}`) }));
			expect(r?.location, page).toBe('/login');
		}
	});
	it('sends an already signed-in user to a safe next', async () => {
		const { load } = await import('../../src/routes/(auth)/login/+page.server');
		const r = await redirectOf(() =>
			(load as unknown as Load)({ locals: { user: { id: 'u' } }, url: url('/login?next=/library') })
		);
		expect(r?.location).toBe('/library');
		const bad = await redirectOf(() =>
			(load as unknown as Load)({
				locals: { user: { id: 'u' } },
				url: url('/login?next=https://evil.example')
			})
		);
		expect(bad?.location).toBe('/');
	});
});
