// The signed-in user's Google profile picture, served from our own origin. The CSP allows no third-party image host
// (docs/ARTWORK.md), so the browser never contacts Google: the server fetches the one stored URL and the browser caches it.

import { createHash } from 'node:crypto';

/** Only Google's avatar CDN (lh3.googleusercontent.com and its siblings). */
const HOST = /^lh\d\.googleusercontent\.com$/;
const PATH = /^\/[A-Za-z0-9/._=-]+$/;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BYTES = 300_000;
const TIMEOUT_MS = 5_000;

/** The URL if it is https on Google's avatar CDN with no credentials, port, query or fragment; otherwise null. */
export function parseAvatarSource(raw: string | null | undefined): URL | null {
	if (!raw) return null;
	let u: URL;
	try {
		u = new URL(raw);
	} catch {
		return null;
	}
	const ok =
		u.protocol === 'https:' &&
		HOST.test(u.hostname) &&
		!u.username &&
		!u.password &&
		!u.port &&
		!u.search &&
		!u.hash &&
		PATH.test(u.pathname);
	return ok ? u : null;
}

/**
 * The picture's address inside our own origin. The version is a hash of the stored URL, so two accounts never share a
 * cached address on one browser and a changed picture gets a new one; the route refuses any other version.
 */
export const avatarVersion = (image: string) =>
	createHash('sha256').update(image).digest('base64url').slice(0, 16);
export const avatarHref = (image: string | null | undefined) =>
	image && parseAvatarSource(image) ? `/avatar?v=${avatarVersion(image)}` : null;

export type AvatarResult = { ok: true; bytes: Uint8Array; type: string } | { ok: false };

/** One bounded GET: no redirects (a redirect could leave the allowlist), a time limit and a size cap. */
export async function fetchProfileImage(
	raw: string | null | undefined,
	o: { fetch: typeof fetch }
): Promise<AvatarResult> {
	const u = parseAvatarSource(raw);
	if (!u) return { ok: false };
	try {
		const res = await o.fetch(u.href, {
			redirect: 'error',
			referrerPolicy: 'no-referrer',
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
		if (!res.ok || !TYPES.has(type)) return { ok: false };
		if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return { ok: false };
		const bytes = new Uint8Array(await res.arrayBuffer());
		return bytes.byteLength > 0 && bytes.byteLength <= MAX_BYTES
			? { ok: true, bytes, type }
			: { ok: false };
	} catch {
		return { ok: false };
	}
}
