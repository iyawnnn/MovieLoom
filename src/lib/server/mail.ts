// Account emails (verification, recovery) through Resend's HTTP API. Off until RESEND_API_KEY and EMAIL_FROM are set, and
// password registration is off with it: an account nobody can verify or recover must not exist.
import { createHmac } from 'node:crypto';
import type { UsageStore } from './ai/budget';

export interface Mail {
	to: string;
	subject: string;
	/** One or two plain sentences. Never put user-supplied text here: anyone can type anything into a registration form. */
	text: string;
	action: { label: string; url: string };
	/** What to do if the reader did not ask for this. */
	ignore: string;
	/** Password recovery: has its own share of the quota, so registrations cannot use it up. */
	recovery?: boolean;
}
export type SendMail = (mail: Mail) => Promise<void>;

/**
 * Resend's free plan stops at 100 a day; 30 of ours are kept for recovery. The hourly cap per address stops anyone from
 * flooding an inbox, and is as long as a link lasts: whoever hits it still holds one that works.
 */
export const MAIL_LIMITS = { recoveryPerDay: 30, otherPerDay: 60, perAddressHour: 3 };

export function mailConfig(env: { key?: string; from?: string; vercelEnv?: string }) {
	if (!env.key || !env.from) return null;
	// Resend delivers mail from its shared test domain only to the owner's own address: fine to try out, useless in production.
	if (env.vercelEnv === 'production' && /@resend\.dev>?$/i.test(env.from.trim())) return null;
	return { key: env.key, from: env.from };
}

const esc = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderMail(m: Mail): { text: string; html: string } {
	return {
		text: `${m.text}\n\n${m.action.label}: ${m.action.url}\n\n${m.ignore}\n\nMovieLoom`,
		html: `<!doctype html><html lang="en"><body style="margin:0;background:#09090b;padding:32px 16px;font-family:Manrope,system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#fff"><table role="presentation" align="center" width="100%" style="max-width:480px;background:#131316;border-radius:16px"><tr><td style="padding:32px"><p style="margin:0 0 24px;font-size:20px;font-weight:800;color:#fff">MovieLoom</p><h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#fff">${esc(m.subject)}</h1><p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#d6d6db">${esc(m.text)}</p><p style="margin:0 0 24px"><a href="${esc(m.action.url)}" style="display:inline-block;background:#c9020f;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 26px;border-radius:999px">${esc(m.action.label)}</a></p><p style="margin:0;font-size:13px;line-height:1.55;color:#aeaeb6">${esc(m.ignore)}</p></td></tr></table></body></html>`
	};
}

export function createMailer(o: {
	config: { key: string; from: string };
	usage: UsageStore;
	secret: string;
	fetch?: typeof fetch;
	now?: () => Date;
}): SendMail {
	return async (mail) => {
		const now = (o.now?.() ?? new Date()).toISOString();
		const kind = mail.recovery ? 'mail-recovery' : 'mail';
		const who = createHmac('sha256', o.secret)
			.update(mail.to.toLowerCase())
			.digest('hex')
			.slice(0, 32);
		// Over a cap the mail is dropped quietly: saying so on the page would reveal which addresses have an account.
		if (
			(await o.usage.increment(`${kind}:${who}`, now.slice(0, 13), 1)) > MAIL_LIMITS.perAddressHour
		)
			return;
		const max = mail.recovery ? MAIL_LIMITS.recoveryPerDay : MAIL_LIMITS.otherPerDay;
		if ((await o.usage.increment(kind, now.slice(0, 10), 1)) > max) {
			console.error('mail daily cap reached');
			return;
		}
		const res = await (o.fetch ?? fetch)('https://api.resend.com/emails', {
			method: 'POST',
			headers: { authorization: `Bearer ${o.config.key}`, 'content-type': 'application/json' },
			body: JSON.stringify({
				from: o.config.from,
				to: [mail.to],
				subject: mail.subject,
				...renderMail(mail)
			}),
			signal: AbortSignal.timeout(10_000)
		});
		// Status only: the body can echo the address, and the message holds a secret link.
		if (!res.ok) console.error('mail not sent', res.status);
	};
}
