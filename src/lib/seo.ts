// Page metadata helpers shared by the catalog pages.

/** Single switch for crawler access. The site is private for now; flip this to 'index,follow' at launch. */
export const ROBOTS: 'noindex' | 'index,follow' = 'noindex';

export const MATURE_COOKIE = 'ml_mature';

/** Catalog visibility from the (read-only here) mature cookie. */
export function catalogOptions(cookies: { get(name: string): string | undefined }) {
	return { includeMature: cookies.get(MATURE_COOKIE) === '1' };
}

/** Shared caches may keep anonymous, non-mature pages only. */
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

/** Apply the cache policy: anything personal (signed in, mature cookie) stays out of shared caches. */
export function applyCache(
	setHeaders: (h: Record<string, string>) => void,
	locals: { user?: unknown },
	o: { includeMature?: boolean },
	failed = false
) {
	setHeaders({
		'cache-control': cacheControl({ private: failed || !!locals.user || !!o.includeMature })
	});
}
