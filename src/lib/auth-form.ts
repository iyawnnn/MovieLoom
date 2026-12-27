// Shared by the sign-in pages, the account page and the server: password limits, field checks and plain-words errors.
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export const checkName = (v: string) => (v.trim() ? '' : 'Enter your name.');
export const checkEmail = (v: string) =>
	/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())
		? ''
		: 'Enter an email address, like name@example.com.';
export const checkNewPassword = (v: string) =>
	v.length < PASSWORD_MIN
		? `Use at least ${PASSWORD_MIN} characters.`
		: v.length > PASSWORD_MAX
			? `Use at most ${PASSWORD_MAX} characters.`
			: '';

const TRY_AGAIN = 'That did not work. Check your connection and try again.';
const messages: Record<string, string> = {
	INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match. Try again.',
	INVALID_PASSWORD: 'Your current password is not right.',
	INVALID_EMAIL: 'Enter a valid email address.',
	PASSWORD_TOO_SHORT: `Use at least ${PASSWORD_MIN} characters.`,
	PASSWORD_TOO_LONG: `Use at most ${PASSWORD_MAX} characters.`,
	EMAIL_NOT_VERIFIED: 'Confirm your email first. The link is in your inbox.',
	INVALID_TOKEN: 'This link is no longer valid. Ask for a new one.'
};

export type AuthError = { status?: number; code?: string } | null | undefined;
export const authMessage = (e: AuthError) =>
	e?.status === 429
		? 'Too many tries. Take a break, then try again later.'
		: (messages[e?.code ?? ''] ??
			(e?.status === 401 ? 'You have been signed out. Sign in again.' : TRY_AGAIN));

/** Better Auth's client returns errors, but a dropped connection throws: this makes both a returned error. */
export async function attempt(
	call: Promise<{ error: AuthError }>
): Promise<{ status?: number; code?: string } | null> {
	try {
		return (await call).error ?? null;
	} catch {
		return {};
	}
}

/** What Google's round trip can come back to /login or /account with (?error=...). */
export const callbackMessage = (code: string | null) =>
	!code
		? ''
		: code === 'account_not_linked'
			? 'This email already has a MovieLoom password. Sign in with it, or use Forgot password, then connect Google from your account page.'
			: code === 'email_does_not_match'
				? 'That Google account uses a different email from your MovieLoom account.'
				: 'Google sign-in did not finish. Try again.';

/** Keeps the page a visitor was heading for while they move between the sign-in pages. */
export const withNext = (path: string, next: string) =>
	next === '/' ? path : `${path}${path.includes('?') ? '&' : '?'}next=${encodeURIComponent(next)}`;
