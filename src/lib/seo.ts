// Page metadata helpers shared by the catalog pages.

/** Single switch for crawler access. The site is private for now; flip this to 'index,follow' at launch. */
export const ROBOTS: 'noindex' | 'index,follow' = 'noindex';

/** Shared caches may keep anonymous pages only. */
export function cacheControl({
	private: isPrivate,
	long = false
}: {
	private: boolean;
	long?: boolean;
}) {
	if (isPrivate) return 'private, no-store';
	return long
		? 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400'
		: 'public, s-maxage=300, stale-while-revalidate=600';
}

/** JSON for a ld+json script: `<` is escaped so a title can never close the tag. */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');

export function clip(text: string, max: number) {
	if (text.length <= max) return text;
	const cut = text.slice(0, max - 1);
	return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : cut.length) + '…';
}

/** Apply the cache policy: anything personal (signed in) stays out of shared caches. */
export function applyCache(
	setHeaders: (h: Record<string, string>) => void,
	locals: { user?: unknown },
	failed = false
) {
	setHeaders({ 'cache-control': cacheControl({ private: failed || !!locals.user }) });
}
