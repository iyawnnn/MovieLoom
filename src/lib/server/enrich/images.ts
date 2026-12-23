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

export async function fetchImage(url: string, o: { fetch: typeof fetch }): Promise<ImageResult> {
	let res: Response;
	try {
		res = await o.fetch(url, { signal: AbortSignal.timeout(20_000) });
	} catch (e) {
		return { ok: false, why: `network: ${(e as Error).name}` };
	}
	if (res.status !== 200) return { ok: false, why: `HTTP ${res.status}` };
	const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
	if (!EXT[type]) return { ok: false, why: `content-type ${type || 'missing'}` };
	let bytes: Uint8Array;
	try {
		bytes = new Uint8Array(await res.arrayBuffer());
	} catch {
		return { ok: false, why: 'body read failed' };
	}
	if (bytes.byteLength < MIN_BYTES) return { ok: false, why: 'too small' };
	if (bytes.byteLength > MAX_BYTES) return { ok: false, why: 'too large' };
	return { ok: true, bytes, type };
}

/** Stable key per film, kind and format; `ml:` ids have a colon that does not belong in a path. */
export const blobKey = (filmId: string, kind: 'poster' | 'backdrop', type: string) =>
	`art/${filmId.replace(/[^\w-]/g, '_')}/${kind}.${EXT[type] ?? 'bin'}`;
