// Artwork download (CP-04). The bytes are stored as received: no resize step is installed (docs: PROGRESS.md CP-04).
export type ImageResult =
	{ ok: true; bytes: Uint8Array; type: string } | { ok: false; why: string };

const EXT: Record<string, string> = {
	'image/webp': 'webp',
	'image/jpeg': 'jpg',
	'image/png': 'png'
};
const MIN_BYTES = 2000; // below this the CDN returned a placeholder, not art (lab: posters-results.json)
const MAX_BYTES = 5_000_000;

const MAX_REDIRECTS = 3;
const trusted = (u: URL) => u.protocol === 'https:' && /(^|\.)trakt\.tv$/.test(u.hostname);

/** Reads at most MAX_BYTES; stops downloading as soon as the cap is passed. */
async function readCapped(res: Response): Promise<Uint8Array | 'too large'> {
	const declared = Number(res.headers.get('content-length'));
	if (declared > MAX_BYTES) return 'too large';
	if (!res.body) return new Uint8Array(await res.arrayBuffer());
	const chunks: Uint8Array[] = [];
	let total = 0;
	const reader = res.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > MAX_BYTES) {
			await reader.cancel();
			return 'too large';
		}
		chunks.push(value);
	}
	const out = new Uint8Array(total);
	let at = 0;
	for (const c of chunks) {
		out.set(c, at);
		at += c.byteLength;
	}
	return out;
}

export async function fetchImage(url: string, o: { fetch: typeof fetch }): Promise<ImageResult> {
	let res: Response;
	let current = url;
	try {
		// Redirects are followed by hand so every hop stays https on trakt.tv (the URL is untrusted upstream data).
		for (let hop = 0; ; hop++) {
			let u: URL;
			try {
				u = new URL(current);
			} catch {
				return { ok: false, why: 'bad url' };
			}
			if (!trusted(u)) return { ok: false, why: 'untrusted host' };
			res = await o.fetch(u.href, { signal: AbortSignal.timeout(20_000), redirect: 'manual' });
			const next = res.headers.get('location');
			if (res.status >= 300 && res.status < 400 && next) {
				if (hop >= MAX_REDIRECTS) return { ok: false, why: 'too many redirects' };
				current = new URL(next, u).href;
				continue;
			}
			break;
		}
	} catch (e) {
		return { ok: false, why: `network: ${(e as Error).name}` };
	}
	if (res.status !== 200) return { ok: false, why: `HTTP ${res.status}` };
	const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
	if (!EXT[type]) return { ok: false, why: `content-type ${type || 'missing'}` };
	let bytes: Uint8Array | 'too large';
	try {
		bytes = await readCapped(res);
	} catch {
		return { ok: false, why: 'body read failed' };
	}
	if (bytes === 'too large') return { ok: false, why: 'too large' };
	if (bytes.byteLength < MIN_BYTES) return { ok: false, why: 'too small' };
	return { ok: true, bytes, type };
}

/** Stable key per film, kind and format; `ml:` ids have a colon that does not belong in a path. */
export const blobKey = (filmId: string, kind: 'poster' | 'backdrop', type: string) =>
	`art/${filmId.replace(/[^\w-]/g, '_')}/${kind}.${EXT[type] ?? 'bin'}`;
