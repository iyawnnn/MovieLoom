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
	GITHUB_CLIENT_ID: { schema: optional },
	GITHUB_CLIENT_SECRET: { schema: optional },
	ADMIN_USER_IDS: {
		description: 'Comma-separated user ids allowed into /admin.',
		schema: optional
	},

	CF_ACCOUNT_ID: { schema: optional },
	CF_API_TOKEN: { description: 'Workers AI scope only.', schema: optional },
	BLOB_READ_WRITE_TOKEN: { schema: optional },
	BLOB_PUBLIC_URL: {
		description: 'Public base URL of the Blob store, for image URLs.',
		schema: optional
	},

	// Application-level limits. Conservative defaults; see docs/SAFEGUARDS.md section 3.
	AI_ENABLED: { schema: flag(true) },
	AI_DAILY_NEURON_BUDGET: { schema: count('AI_DAILY_NEURON_BUDGET', 5000) },
	AI_USER_TURNS_PER_DAY: { schema: count('AI_USER_TURNS_PER_DAY', 10) },
	AI_IP_TURNS_PER_DAY: { schema: count('AI_IP_TURNS_PER_DAY', 3) }
	// TRAKT_CLIENT_ID, YOUTUBE_API_KEY and the YT_* budgets are ingest-only (GitHub Actions), never read by the app.
});
