// Picks an image size in the browser. Only TMDB's CDN has sizes; a /art path is one fixed image.
const SIZED = /^(https:\/\/image\.tmdb\.org\/t\/p\/)w\d+(\/.+)$/;
// The widths TMDB serves for each shape.
const WIDTHS = {
	poster: [185, 342, 500],
	backdrop: [300, 500, 780, 1280],
	logo: [300, 500]
} as const;

/** The same image at `width` (one of TMDB's), or the URL unchanged when it has no sizes. */
export const artSize = (url: string, width: number) => url.replace(SIZED, `$1w${width}$2`);

export const artSrcset = (url: string, kind: keyof typeof WIDTHS) =>
	SIZED.test(url) ? WIDTHS[kind].map((w) => `${artSize(url, w)} ${w}w`).join(', ') : undefined;

/** Our own copy of a film's image, asked for when the direct one does not load. Null when `url` already is that copy. */
export const artFallback = (
	url: string,
	filmId: string | undefined,
	kind: 'poster' | 'backdrop'
) => (filmId && SIZED.test(url) ? `/art/${encodeURIComponent(filmId)}/${kind}` : null);
