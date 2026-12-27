import { defineEnvVars } from '@sveltejs/kit/env';
import { building } from '$app/env';

// Every variable is private (server-only): none is `public: true`, and `$app/env/private` cannot be imported
// into browser code. Required values are enforced when the app starts, not while building.
const required = (name: string) => (value: string | undefined) => {
	if (building) return value;
	if (!value) throw new Error(`${name} is required`);
	return value;
};
const optional = (value: string | undefined) => value || undefined;
const count = (name: string, fallback: number) => (value: string | undefined) => {
	if (value === undefined || value === '') return fallback;
	const n = Number(value);
	if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer`);
	return n;
};
const flag = (fallback: boolean) => (value: string | undefined) =>
	value === undefined || value === '' ? fallback : value === 'true';

export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'Neon connection string for this environment.',
		schema: required('DATABASE_URL')
	},
	ORIGIN: {
		description: 'The app origin, e.g. http://localhost:5173.',
		schema: required('ORIGIN')
	},
	BETTER_AUTH_SECRET: {
		description: '32+ random characters.',
		schema: required('BETTER_AUTH_SECRET')
	},

	GOOGLE_CLIENT_ID: { schema: optional },
	GOOGLE_CLIENT_SECRET: { schema: optional },
	RESEND_API_KEY: {
		description: 'Sends verification and recovery emails. Password accounts stay off without it.',
		schema: optional
	},
	EMAIL_FROM: {
		description: 'Sender on a domain verified in Resend, e.g. MovieLoom <hello@example.com>.',
		schema: optional
	},
	VERCEL_ENV: { description: 'Set by Vercel: production or preview.', schema: optional },
	UA_CONTACT: {
		description:
			'A contact URL (never a personal email) put in the User-Agent of Wikidata lookups, per their policy.',
		schema: optional
	},
	ADMIN_USER_IDS: {
		description: 'Comma-separated user ids allowed into /admin.',
		schema: optional
	},

	CF_ACCOUNT_ID: { schema: optional },
	CF_API_TOKEN: { description: 'Workers AI scope only.', schema: optional },
	// Artwork is fetched on demand by /art and kept by the CDN (docs/ARTWORK.md). Set false to stop provider calls.
	ART_ENABLED: { schema: flag(true) },

	// TMDB is the primary metadata and artwork source while true. False hides everything derived from it (docs/PROVIDERS.md).
	// Only the ingest job needs TMDB_READ_TOKEN, so it is deliberately not declared here and never set on Vercel.
	TMDB_ENABLED: { schema: flag(false) },

	// Application-level limits. Conservative defaults; see docs/SAFEGUARDS.md section 3.
	AI_ENABLED: { schema: flag(true) },
	AI_DAILY_NEURON_BUDGET: { schema: count('AI_DAILY_NEURON_BUDGET', 5000) },
	AI_USER_TURNS_PER_DAY: { schema: count('AI_USER_TURNS_PER_DAY', 10) },
	AI_IP_TURNS_PER_DAY: { schema: count('AI_IP_TURNS_PER_DAY', 3) }
	// TRAKT_CLIENT_ID, YOUTUBE_API_KEY and the YT_* budgets are ingest-only (GitHub Actions), never read by the app.
});
