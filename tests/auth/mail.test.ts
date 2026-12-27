import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMailer, MAIL_LIMITS, mailConfig, renderMail } from '../../src/lib/server/mail';

const mail = {
	to: 'ann@example.test',
	subject: 'Confirm your email',
	text: 'Text.',
	action: { label: 'Confirm', url: 'https://x.test/verify?token=SECRET&callbackURL=%2F"><b>' },
	ignore: 'Ignore.'
};
const store = () => {
	const m = new Map<string, number>();
	return {
		m,
		get: (s: string, k: string) => Promise.resolve(m.get(s + k) ?? 0),
		increment: (s: string, k: string, by: number) => {
			m.set(s + k, (m.get(s + k) ?? 0) + by);
			return Promise.resolve(m.get(s + k)!);
		}
	};
};
afterEach(() => vi.restoreAllMocks());

describe('mailConfig', () => {
	it('is off without both values, and in production with the shared test sender', () => {
		expect(mailConfig({ key: 'k' })).toBeNull();
		expect(mailConfig({ from: 'a@b.test' })).toBeNull();
		const from = 'MovieLoom <onboarding@resend.dev>';
		expect(mailConfig({ key: 'k', from, vercelEnv: 'production' })).toBeNull();
		expect(mailConfig({ key: 'k', from, vercelEnv: 'preview' })).not.toBeNull();
	});
});

describe('createMailer', () => {
	it('sends through Resend, escapes the link and stores no address', async () => {
		const usage = store();
		const fetch = vi.fn(() => Promise.resolve(Response.json({ id: '1' })));
		await createMailer({ config: { key: 'k', from: 'f@x.test' }, usage, secret: 's', fetch })(mail);
		const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('https://api.resend.com/emails');
		expect(JSON.parse(init.body as string)).toMatchObject({ from: 'f@x.test', to: [mail.to] });
		expect(renderMail(mail).html).not.toContain('"><b>');
		expect([...usage.m.keys()].join()).not.toContain('ann');
	});

	it('stops at the caps and never logs the address or the link', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const fetch = vi.fn(() =>
			Promise.resolve(new Response('ann@example.test SECRET', { status: 422 }))
		);
		const send = createMailer({
			config: { key: 'k', from: 'f' },
			usage: store(),
			secret: 's',
			fetch
		});
		for (let i = 0; i < 20; i++) await send(mail);
		expect(fetch).toHaveBeenCalledTimes(MAIL_LIMITS.perAddressHour);
		for (let i = 0; i < 200; i++) await send({ ...mail, to: `u${i}@example.test` });
		expect(fetch).toHaveBeenCalledTimes(MAIL_LIMITS.otherPerDay);
		// Registrations have used their share: recovery still goes out, to the same address too.
		await send({ ...mail, recovery: true });
		expect(fetch).toHaveBeenCalledTimes(MAIL_LIMITS.otherPerDay + 1);
		expect(JSON.stringify(log.mock.calls)).not.toMatch(/SECRET|example\.test/);
	});
});
