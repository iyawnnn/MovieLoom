import { artPath, parseArtSource, type ArtKind } from '../art/source';

/**
 * Where the browser loads a stored image from. TMDB documents building CDN URLs directly, so its images go straight from its
 * CDN (sizes are picked in the page, src/lib/art.ts). Trakt forbids hotlinking, so its images only ever come through /art.
 */
export const imageUrl = (filmId: string, kind: ArtKind, source: string | null | undefined) => {
	if (!source) return null;
	const url = parseArtSource(source);
	return url?.hostname === 'image.tmdb.org' ? url.href : artPath(filmId, kind);
};
