// One cheap, real request per provider to prove each credential works. Prints status only, never key values.
// Keys that are not set are reported SKIP. Exit code 1 if any key that IS set fails.
// Quota cost per run: YouTube 1 unit (general bucket), Workers AI 0 neurons (token verify + model list only).
// Usage: node --env-file=.env scripts/verify-keys.mjs
const E = process.env;
const UA = `MovieLoom/2 (+${E.UA_CONTACT || 'https://github.com/iyawnnn/MovieLoom'}) node/${process.versions.node}`;
let failed = 0;
const line = (name, state, detail = '') => {
	if (state === 'FAIL') failed++;
	console.log(`${state.padEnd(4)}  ${name.padEnd(24)} ${detail}`);
};
async function get(url, headers = {}) {
	const t0 = performance.now();
	try {
		const r = await fetch(url, {
			headers: { 'User-Agent': UA, ...headers },
			signal: AbortSignal.timeout(20000)
		});
		const text = await r.text();
		let json;
		try {
			json = JSON.parse(text);
		} catch {
			/* not json */
		}
		return { ok: r.ok, status: r.status, ms: Math.round(performance.now() - t0), json };
	} catch (e) {
		return {
			ok: false,
			status: 0,
			ms: Math.round(performance.now() - t0),
			error: String(e.cause?.code || e.name)
		};
	}
}
const short = (r) => (r.error ? `error ${r.error}` : `HTTP ${r.status} ${r.ms}ms`);

{
	const r = await get(
		'https://www.wikidata.org/w/api.php?action=wbsearchentities&search=Himala&language=en&format=json'
	);
	line(
		'Wikimedia (contact UA)',
		r.ok ? 'PASS' : 'FAIL',
		`${short(r)}${r.status === 429 ? ' still throttled: check UA_CONTACT' : ''}`
	);
}
if (!E.TRAKT_CLIENT_ID) line('Trakt', 'SKIP', 'TRAKT_CLIENT_ID not set');
else {
	const r = await get('https://api.trakt.tv/movies/trending?limit=1', {
		'trakt-api-version': '2',
		'trakt-api-key': E.TRAKT_CLIENT_ID
	});
	line('Trakt', r.ok && Array.isArray(r.json) ? 'PASS' : 'FAIL', short(r));
}
if (!E.YOUTUBE_API_KEY) line('YouTube Data API', 'SKIP', 'YOUTUBE_API_KEY not set');
else {
	// Key goes in a header so it never appears in URLs or logs.
	const r = await get('https://www.googleapis.com/youtube/v3/videos?part=id&id=jNQXAC9IVRw', {
		'x-goog-api-key': E.YOUTUBE_API_KEY
	});
	line(
		'YouTube Data API',
		r.ok && r.json?.items?.length === 1 ? 'PASS' : 'FAIL',
		`${short(r)} ${r.json?.error?.errors?.[0]?.reason ?? ''}`
	);
}
if (!E.CF_API_TOKEN || !E.CF_ACCOUNT_ID)
	line('Cloudflare Workers AI', 'SKIP', 'CF_ACCOUNT_ID / CF_API_TOKEN not set');
else {
	const H = { Authorization: `Bearer ${E.CF_API_TOKEN}` };
	const base = `https://api.cloudflare.com/client/v4/accounts/${E.CF_ACCOUNT_ID}`;
	let t = await get(`${base}/tokens/verify`, H);
	if (!t.ok) t = await get('https://api.cloudflare.com/client/v4/user/tokens/verify', H); // user-owned token
	line(
		'Cloudflare token',
		t.ok && t.json?.result?.status === 'active' ? 'PASS' : 'FAIL',
		`${short(t)} status=${t.json?.result?.status ?? t.json?.errors?.[0]?.message ?? '?'}`
	);
	const m = await get(`${base}/ai/models/search?per_page=1`, H);
	line(
		'Workers AI model list',
		m.ok && m.json?.success ? 'PASS' : 'FAIL',
		`${short(m)} ${m.json?.errors?.[0]?.message ?? ''}`
	);
}
for (const k of [
	'DATABASE_URL',
	'BETTER_AUTH_SECRET',
	'GOOGLE_CLIENT_ID',
	'GOOGLE_CLIENT_SECRET',
	'GITHUB_CLIENT_ID',
	'GITHUB_CLIENT_SECRET',
	'BLOB_READ_WRITE_TOKEN'
]) {
	line(
		k,
		E[k] ? 'SET' : 'SKIP',
		E[k] ? 'present (live check belongs to its checkpoint)' : 'not set'
	);
}
process.exitCode = failed ? 1 : 0; // not process.exit(): avoids a libuv assertion on Windows with open sockets
