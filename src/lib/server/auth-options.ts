// Better Auth's settings, apart from auth.ts so tests can run the real library against an in-memory database.
import { eq } from 'drizzle-orm';
import type { BetterAuthOptions } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { PASSWORD_MAX, PASSWORD_MIN } from '../auth-form';
import { user as users } from './db/schema';
import type { Db } from './db/types';
import type { SendMail } from './mail';
import { errorLabel } from './security';

const HOUR = 3600;
/** Deleting an account needs a sign-in at most this old, whatever the method. */
const RECENT_MS = 15 * 60_000;
export const signedInRecently = (session: { createdAt: Date }, now = Date.now()) =>
	now - new Date(session.createdAt).getTime() < RECENT_MS;

export function authOptions(o: {
	db: Db;
	baseURL: string | undefined;
	secret: string | undefined;
	google?: { clientId: string; clientSecret: string };
	/** Null turns password accounts off entirely, endpoints included. */
	mail: SendMail | null;
	/** Lets the reply go out before the email does, so timing does not reveal whether an address has an account. */
	background?: (p: Promise<unknown>) => void;
}) {
	const { db, mail } = o;
	return {
		baseURL: o.baseURL,
		secret: o.secret,
		onAPIError: { errorURL: '/login' },
		database: drizzleAdapter(db, { provider: 'pg' }),
		emailAndPassword: {
			enabled: !!mail,
			requireEmailVerification: true, // also makes registration answer the same for a taken address
			minPasswordLength: PASSWORD_MIN,
			maxPasswordLength: PASSWORD_MAX,
			resetPasswordTokenExpiresIn: HOUR,
			revokeSessionsOnPasswordReset: true,
			sendResetPassword: async ({ user, url }) =>
				mail?.({
					to: user.email,
					subject: 'Choose a new password',
					text: 'Use this link to choose your MovieLoom password. It works once, for one hour, and signs you out everywhere.',
					action: { label: 'Choose a password', url },
					ignore: 'If you did not ask for this, ignore this email. Nothing changes.'
				}),
			// The link reached the inbox, which is the same proof a verification link gives.
			onPasswordReset: async ({ user }) => {
				await db.update(users).set({ emailVerified: true }).where(eq(users.id, user.id));
			},
			// Not a verification link: whoever registered first chose the password, and it may not have been this reader.
			onExistingUserSignUp: async ({ user }) =>
				mail?.({
					to: user.email,
					subject: 'You already have an account',
					text: 'Someone tried to create a MovieLoom account with this email, but one exists. Sign in as usual, or choose a new password if you cannot.',
					action: { label: 'Choose a new password', url: `${o.baseURL}/forgot-password` },
					ignore: 'If this was not you, ignore this email. Nothing changes.'
				})
		},
		emailVerification: {
			expiresIn: HOUR,
			sendOnSignUp: true,
			// Verifying never signs anyone in: the password is still needed, so a stray click cannot hand over a session.
			autoSignInAfterVerification: false,
			sendVerificationEmail: async ({ user, url }) =>
				mail?.({
					to: user.email,
					subject: 'Confirm your email',
					text: 'Confirm this address to finish creating your MovieLoom account. The link works for one hour.',
					action: { label: 'Confirm email', url },
					ignore: 'If you did not create an account, do not use the link. Ignore this email.'
				})
		},
		socialProviders: o.google ? { google: o.google } : {},
		// Same email is never enough to join two sign-in methods: someone could register your address with their password and
		// wait for you to arrive through Google. Google is added from Account, a password through an emailed link.
		account: { accountLinking: { enabled: true, disableImplicitLinking: true } },
		session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
		// Reset links are stored hashed, so reading the table does not give anyone a working one.
		verification: { storeIdentifier: 'hashed' },
		// In Postgres because serverless instances share no memory. A window restarts with each allowed request.
		rateLimit: {
			enabled: true,
			storage: 'database',
			customRules: {
				'/sign-in/email': { window: 5 * 60, max: 10 },
				'/sign-up/email': { window: HOUR, max: 5 },
				'/send-verification-email': { window: 15 * 60, max: 4 },
				'/request-password-reset': { window: 15 * 60, max: 4 },
				'/reset-password': { window: 15 * 60, max: 10 },
				'/change-password': { window: 15 * 60, max: 5 }
			}
		},
		databaseHooks: {
			user: {
				create: {
					before: (u) => Promise.resolve({ data: { ...u, name: u.name.trim().slice(0, 80) } })
				}
			}
		},
		advanced: {
			disableOriginCheck: false, // the default, except that the library skips it under NODE_ENV=test
			...(o.background ? { backgroundTasks: { handler: o.background } } : {})
		},
		// First line and labels only: what follows in a database error is the values, password hash included.
		logger: {
			level: 'error',
			log: (_level, message, ...args) =>
				console.error('auth', String(message).split('\n')[0].slice(0, 120), ...args.map(errorLabel))
		}
	} satisfies BetterAuthOptions;
}
