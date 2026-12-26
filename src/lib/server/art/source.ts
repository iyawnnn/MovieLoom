// Strict validation of artwork source URLs: the only hosts the server will ever fetch images from (docs/ARTWORK.md).
// Mirrors the CHECK constraint images_source_url_host_chk, so a bad value cannot be stored or fetched.
export const ART_HOSTS = ['image.tmdb.org', 'media.trakt.tv', 'walter-r2.trakt.tv'] as const;
export type ArtKind = 'poster' | 'backdrop';
export const isArtKind = (k: string): k is ArtKind => k === 'poster' || k === 'backdrop';

const PATH = /^\/[A-Za-z0-9/._-]+$/;

/** The URL if it is https on an allowlisted host with no credentials, port, query or fragment; otherwise null. */
export function parseArtSource(raw: string | null | undefined): URL | null {
	if (!raw) return null;
	let u: URL;
	try {
		u = new URL(raw);
	} catch {
		return null;
	}
	const ok =
		u.protocol === 'https:' &&
		(ART_HOSTS as readonly string[]).includes(u.hostname) &&
		!u.username &&
		!u.password &&
		!u.port &&
		!u.search &&
		!u.hash &&
		PATH.test(u.pathname);
	return ok ? u : null;
}

/** Same-origin path the browser uses. Film ids contain no characters that need escaping beyond the colon. */
export const artPath = (filmId: string, kind: ArtKind) =>
	`/art/${encodeURIComponent(filmId)}/${kind}`;
