import { browser } from '$app/env';
import { cacheControl } from '#lib/seo.ts';
import type {
	HeroDetail,
	PersonHit,
	SearchFacets,
	SearchHit,
	SeriesHit
} from '#lib/server/catalog/index.ts';
import type { FranchiseHit } from '#lib/server/franchise/queries.ts';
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
	strong: boolean;
}
const NONE: Results = {
	films: [],
	hasMore: false,
	best: null,
	people: [],
	series: [],
	franchises: [],
	facets: { decades: [], genres: [] },
	strong: false
};

// Answers from this visit: backspacing and coming back from a film are instant. Browser only; the server never keeps them.
const seen = new Map<string, Results>();
const KEEP = 60;
let inflight: AbortController | undefined;

export const load: PageLoad = async ({ url, fetch, parent, setHeaders }) => {
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const view = { q, ...parseSearch(url.searchParams) };
	const params = new URLSearchParams({ q: q.toLowerCase() });
	if (view.decade !== undefined) params.set('decade', String(view.decade));
	if (view.genre) params.set('genre', view.genre);
	if (view.sort !== 'relevance') params.set('sort', view.sort);
	if (view.page > 1) params.set('page', String(view.page));
	const key = params.toString();

	// A newer keystroke makes the previous request pointless: drop it. SvelteKit also ignores the older navigation's data.
	if (browser) inflight?.abort();
	let found: Results | undefined = q.length < 2 ? NONE : seen.get(key);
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
	const { user } = await parent();
	setHeaders({ 'cache-control': cacheControl({ private: !found || !!user }) });
	return { ...view, ...(found ?? NONE), failed: !found };
};
