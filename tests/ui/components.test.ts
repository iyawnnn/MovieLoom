// Server-render each component and assert on the accessible markup (no browser needed).
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { Component } from 'svelte';
import type { FilmSummary, Shelf as ShelfData } from '../../src/lib/types';
import Poster from '../../src/lib/components/Poster.svelte';
import FilmCard from '../../src/lib/components/FilmCard.svelte';
import Shelf from '../../src/lib/components/Shelf.svelte';
import Badge from '../../src/lib/components/Badge.svelte';
import Icon from '../../src/lib/ui/Icon.svelte';
import Rating from '../../src/lib/components/Rating.svelte';
import WatchActions from '../../src/lib/components/WatchActions.svelte';
import SiteHeader from '../../src/lib/components/SiteHeader.svelte';
import Credits from '../../src/routes/legal/+page.svelte';
import { MODEL } from '../../src/lib/server/ai/workers-ai';
import SiteFooter from '../../src/lib/components/SiteFooter.svelte';
import SourcesList from '../../src/lib/components/SourcesList.svelte';
import EmptyState from '../../src/lib/components/EmptyState.svelte';
import ErrorState from '../../src/lib/components/ErrorState.svelte';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const html = (c: Component<any>, props: Record<string, unknown> = {}) => render(c, { props }).body;

const film = (n: number, over: Partial<FilmSummary> = {}): FilmSummary => ({
	id: `sample-${n}`,
	title: `Sample Film ${n}`,
	titleOriginal: null,
	year: 2000 + n,
	genres: ['Drama'],
	tier: 'A',
	mature: false,
	posterUrl: `https://example.test/p${n}.jpg`,
	backdropUrl: null,
	...over
});

describe('Poster', () => {
	it('renders a sized, described image when a poster exists', () => {
		const out = html(Poster, { film: film(1) });
		expect(out).toMatch(/<img[^>]+alt="Sample Film 1 \(2001\) poster"/);
		expect(out).toMatch(/width="\d+"/);
		expect(out).toMatch(/height="\d+"/);
		expect(out).toContain('loading="lazy"');
	});
	it('loads eagerly with high priority when marked priority', () => {
		const out = html(Poster, { film: film(1), priority: true });
		expect(out).toContain('fetchpriority="high"');
		expect(out).not.toContain('loading="lazy"');
	});
	it('a deferred poster asks for no image on the server but keeps a no-JavaScript fallback', () => {
		const out = html(Poster, { film: film(1), defer: true });
		expect(out.replace(/<noscript>[\s\S]*<\/noscript>/, '')).not.toContain('<img');
		expect(out).toMatch(/<noscript>\s*<img[^>]+alt="Sample Film 1 \(2001\) poster"/);
	});
	it('falls back to a typographic placeholder with the title when posterUrl is null', () => {
		const out = html(Poster, { film: film(2, { posterUrl: null }) });
		expect(out).not.toContain('<img');
		expect(out).toContain('role="img"');
		expect(out).toContain('Sample Film 2');
	});
});

describe('FilmCard', () => {
	it('links to the film with an accessible name including year', () => {
		const out = html(FilmCard, { film: film(3) });
		expect(out).toContain('href="/film/sample-3"');
		expect(out).toContain('Sample Film 3');
		expect(out).toContain('2003');
	});
	it('does not badge mature films: the age rating is the classification shown', () => {
		const out = html(FilmCard, { film: film(4, { mature: true }) });
		expect(out).not.toContain('Mature');
	});
});

describe('Shelf', () => {
	const shelf: ShelfData = {
		id: 's1',
		title: 'Sample Shelf',
		reason: 'Because it is a test',
		films: [film(1), film(2), film(3)]
	};
	it('is a labelled region with a heading, the reason and a list of films', () => {
		const out = html(Shelf, { shelf });
		expect(out).toContain('<h2');
		expect(out).toContain('Sample Shelf');
		expect(out).toContain('Because it is a test');
		expect(out).toMatch(/aria-labelledby/);
		expect((out.match(/<li/g) ?? []).length).toBe(3);
		expect(out).toContain('Scroll left');
		expect(out).toContain('Scroll right');
	});
	it('renders nothing for an empty shelf', () => {
		expect(html(Shelf, { shelf: { ...shelf, films: [] } })).not.toContain('Sample Shelf');
	});
});

describe('Badge', () => {
	it('pairs an icon shape with text', () => {
		const out = html(Badge, { kind: 'official-trailer' });
		expect(out).toContain('Official trailer');
		expect(out).toContain('<svg');
	});
	it('labels tiers', () => {
		expect(html(Badge, { kind: 'tier', tier: 'B' })).toContain('Tier B');
	});
});

describe('Rating', () => {
	const onchange = () => {};
	it('shows the saved rating as one lit control', () => {
		const out = html(Rating, { value: 7, onchange });
		expect(out).toContain('7/10');
		expect(out).toContain('data-on');
		expect((out.match(/<button/g) ?? []).length).toBe(1);
	});
	it('offers to rate, without a default value, when there is none', () => {
		const out = html(Rating, { value: null, onchange });
		expect(out).toContain('Rate movie');
		expect(out).not.toContain('/10');
		expect(out).not.toContain('data-on');
	});
});

describe('WatchActions', () => {
	it('uses aria-pressed toggles', () => {
		const out = html(WatchActions, { watchlist: true, watched: false, favorite: false });
		expect((out.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
		expect((out.match(/aria-pressed="false"/g) ?? []).length).toBe(2);
	});
});

describe('shell', () => {
	it('header links to the search page and the sections', () => {
		const out = html(SiteHeader, { currentPath: '/franchises' });
		expect(out).toMatch(/<a[^>]+href="\/search"[^>]+aria-label="Search"/);
		for (const l of ['Browse', 'Franchises', 'Library']) expect(out).toContain(l);
		expect(out).toContain('aria-current="page"');
	});
	it('sources list reads as words, not field names', () => {
		const out = html(SourcesList, {
			canon: null,
			sources: {
				cert: { source: 'trakt', at: '2026-12-01' },
				trakt: { source: 'trakt', at: '2026-12-01' },
				tier: { source: 'rule', at: '2026-12-02' },
				name: { source: 'wikidata', at: '2026-12-03' }
			}
		});
		expect(out).toContain('Trakt: certification, record');
		expect(out).toContain('MovieLoom rules: tier');
		expect(out).toContain('Wikidata (CC0): name');
	});
	it('footer links to the credits, which lead with the TMDB logo and notice and name the model in use', () => {
		const out = html(SiteFooter);
		for (const p of ['/about', '/legal', '/privacy', '/terms'])
			expect(out).toContain(`href="${p}"`);
		const credits = html(Credits, { data: { tmdb: true } }).replace(/\s+/g, ' ');
		expect(credits).toContain('src="/tmdb.svg"');
		expect(credits).toContain(
			'This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.'
		);
		expect(credits.indexOf('id="tmdb"')).toBeLessThan(credits.indexOf('id="wikidata"'));
		expect(credits).toContain('not endorsed or certified by Trakt');
		// A change of model has to change the credit too.
		expect(MODEL).toContain('mistral-small-3.1');
		expect(credits).toContain('Mistral Small 3.1');
		expect(html(Credits, { data: { tmdb: false } })).not.toContain('/tmdb.svg');
	});
});

describe('states', () => {
	it('empty state has a heading', () => {
		expect(html(EmptyState, { title: 'Nothing here' })).toContain('Nothing here');
	});
	it('error state is announced', () => {
		expect(html(ErrorState, { title: 'Broke' })).toContain('role="alert"');
	});
});

describe('Icon', () => {
	it('never fills an open stroke such as the check, which would draw a wedge', () => {
		expect(html(Icon, { name: 'check', filled: true })).toContain('fill="none"');
		expect(html(Icon, { name: 'heart', filled: true })).toContain('fill="currentColor"');
	});
});
