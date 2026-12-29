import { expect, it } from 'vitest';
import type { Candidate } from '../../src/lib/server/enrich/candidates';
import {
	parseOriginals,
	rank,
	roadmapCsv,
	roadmapSummary,
	THEMES,
	type Evidence
} from '../../src/lib/server/enrich/roadmap';

const pick = (over: Partial<Candidate> = {}): Candidate => ({
	kind: 'film',
	tmdbId: 1,
	list: 'l',
	title: 'A film',
	year: 2015,
	language: 'en',
	countries: ['United States'],
	genres: ['drama film'],
	votes: 1500,
	certification: 'PG',
	mature: false,
	networks: [],
	collection: '',
	wikidata: 'Q1',
	poster: true,
	backdrop: true,
	cast: 5,
	characters: 5,
	neurons: 1,
	themes: [],
	...over
});
const evidence = (over: Partial<Evidence> = {}): Evidence => ({
	origins: new Map(),
	services: new Set(['Netflix']),
	gaps: new Set(),
	named: new Map(),
	mostWatched: new Set(),
	philippines: new Map(),
	now: new Date('2026-12-29T00:00:00Z'),
	...over
});

// A genre in a later cell, or in the row of an unlinked title, is not a title.
it('reads titles and their standing from the headings of a list of originals', () => {
	const text = `== Original programming ==
=== Drama ===
{| class="wikitable"
! Title !! Genre
|-
| ''[[Alpha (TV series)|Alpha]]'' || [[Thriller]]
|-
! scope="row" | ''[[Beta#Season 2|Beta]]''
| [[Drama]]
|-
| ''Unlinked'' || [[Comedy]]
|}
=== Continuations ===
{|
|-
| ''[[Gamma]]''
|}
== Exclusive distribution ==
{|
|-
| [[File:x.png]] ''[[Delta]]''
|}
== Upcoming ==
{|
|-
| style="a" | ''[[Epsilon]]''
|}`;
	const rows = parseOriginals(text);
	expect(rows).toEqual([
		{ page: 'Alpha (TV series)', status: 'original' },
		{ page: 'Beta', status: 'original' },
		{ page: 'Gamma', status: 'continued from another network' },
		{ page: 'Delta', status: 'exclusive distribution' },
		{ page: 'Epsilon', status: 'announced original' }
	]);
});

it('puts wanted titles first, says why, and never calls a network an original', () => {
	const ranked = rank(
		[
			pick({ tmdbId: 1, votes: 12_000 }),
			pick({ tmdbId: 2, wikidata: 'Q2', themes: ['survival', 'mysteries', 'romance'] }),
			pick({
				kind: 'show',
				tmdbId: 3,
				wikidata: 'Q3',
				networks: ['tvN', 'Netflix'],
				language: 'ko'
			})
		],
		evidence({
			origins: new Map([['Q2', { service: 'Netflix', status: 'original' }]]),
			gaps: new Set(['film:2', 'show:1'])
		})
	);
	expect(ranked.map((c) => [c.tmdbId, c.score])).toEqual([
		[2, 8],
		[3, 4],
		[1, 3]
	]);
	expect(ranked[0].why).toEqual([
		'audience +1',
		'missing part of a franchise +3',
		'streaming original +2',
		'requested themes +2'
	]);
	expect(ranked[1].platform).toBe('Netflix: on the service, original not confirmed');
});

it('cuts the ranking into numbered batches an import can read', () => {
	const ranked = rank(
		[1, 2, 3].map((n) => pick({ tmdbId: n, title: '=A, "b"' })),
		evidence()
	);
	const left = [{ kind: 'film' as const, tmdbId: 9, list: 'l', title: '', reason: 'adult' }];
	const out = roadmapCsv(ranked, left, evidence(), 2, 2);
	expect(out.batches.map((b) => [b.n, b.csv.trim().split('\r\n').length])).toEqual([
		[2, 3],
		[3, 2]
	]);
	expect(out.batches[1].csv).toMatch(/^media_type,tmdb_id,.*\r\nfilm,3,3,/);
	expect(out.all).toContain(`"'=A, ""b"""`); // never runs as a formula
	expect(out.left).toContain('film,9,l,,adult');
	const summary = roadmapSummary(ranked, left, evidence(), {
		batch: 2,
		first: 2,
		held: { film: 10, show: 4 },
		notes: []
	});
	expect(summary).toContain('Films: 3 (10 held or approved already, 13 afterwards)');
	expect(summary).toContain('| adult | 1 |');
});

it('reads the requested themes from evidence, not from one stray word', () => {
	const themes = (words: string, genres: string[] = [], score = 6, votes = 5000) =>
		THEMES.filter(([, has]) => has({ words, genres, score, votes, show: false })).map(([n]) => n);
	expect(themes('twist ending | small town')).toEqual(['plot twists']);
	expect(themes('oliver twist')).toEqual([]);
	expect(themes('psychological drama', ['Drama'])).toEqual([]);
	expect(themes('time loop | stranded', ['Mystery'])).toEqual([
		'survival',
		'mysteries',
		'time travel'
	]);
	expect(themes('', [], 7.8, 900)).toEqual(['hidden gems']);
});
