import { browser } from '$app/env';
import { TYPE_PARAM } from '#lib/media.ts';
import { cacheControl } from '#lib/seo.ts';
import type {
	HeroDetail,
	PersonHit,
	SearchFacets,
	SearchHit,
	SeriesHit
} from '#lib/server/catalog/index.ts';
import type { FranchiseHit } from '#lib/server/franchise/queries.ts';
import type { FilmSummary, Shelf } from '#lib/types.ts';
import type { PageLoad } from './$types';
import { parseSearch } from './params.ts';

interface Results {
	films: SearchHit[];
	hasMore: boolean;
	/** Set when the first film is a clear title match: it gets the large card. */
	best: HeroDetail | null;
	people: PersonHit[];
	series: SeriesHit[];
	franchises: FranchiseHit[];
	facets: SearchFacets;
	/** Set when the results are one person's titles. */
	person: { id: string; name: string } | null;
}
const NONE: Results = {
	films: [],
	hasMore: false,
	best: null,
	people: [],
	series: [],
	franchises: [],
	facets: { decades: [], genres: [] },
	person: null
};

// Answers from this visit: backspacing and coming back from a film are instant. Browser only; the server never keeps them.
const seen = new Map<string, Results>();
const KEEP = 60;
let inflight: AbortController | undefined;
let trending: FilmSummary[] | undefined;

/** The home page's Trending Now row. A bonus here: without it the page is just the search field. */
async function loadTrending(fetch: typeof globalThis.fetch) {
	if (trending) return trending;
	try {
		const r = await fetch('/api/shelves?from=0&scope=all&order=trending');
		const films = r.ok ? ((await r.json()) as { shelves: Shelf[] }).shelves[0]?.films : undefined;
		if (browser && films) trending = films;
		return films;
	} catch {
		return undefined;
	}
}

export const load: PageLoad = async ({ url, fetch, parent, setHeaders, depends }) => {
	depends('app:search'); // Retry
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const { person: personId, ...filters } = parseSearch(url.searchParams);
	const view = { q, personId, ...filters };
	const params = new URLSearchParams({ q: personId ? q : q.toLowerCase() });
	if (personId) params.set('person', personId);
	if (view.kind !== 'all') params.set('type', TYPE_PARAM[view.kind]!);
	if (view.decade !== undefined) params.set('decade', String(view.decade));
	if (view.genre) params.set('genre', view.genre);
	if (view.sort !== 'relevance') params.set('sort', view.sort);
	if (view.page > 1) params.set('page', String(view.page));
	const key = params.toString();

	// A newer keystroke makes the previous request pointless: drop it. SvelteKit also ignores the older navigation's data.
	const idle = q.length < 2;
	if (browser && !idle) inflight?.abort();
	let found: Results | undefined = idle ? NONE : seen.get(key);
	if (!found) {
		const ctl = new AbortController();
		if (browser) inflight = ctl;
		try {
			const r = await fetch(`/api/search?${key}`, { signal: ctl.signal });
			if (r.ok) found = (await r.json()) as Results;
		} catch {
			// Offline or superseded: reported as failed below, and never shown when superseded.
		}
		if (browser && found) {
			seen.set(key, found);
			if (seen.size > KEEP) seen.delete(seen.keys().next().value!);
		}
	}
	const popular = idle ? await loadTrending(fetch) : trending;
	const { user } = await parent();
	setHeaders({
		'cache-control': cacheControl({ private: !found || (idle && !popular) || !!user })
	});
	return { ...view, ...(found ?? NONE), trending: popular ?? [], failed: !found };
};
