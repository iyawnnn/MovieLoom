import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { classifyFilm, type TierContext, type TierInput } from '../../src/lib/server/policy/tier';

const ctx: TierContext = {
	canon: new Map([
		['canon-ok', { mature: false }],
		['canon-mature', { mature: true }]
	]),
	distributors: new Set(['Studio One'])
};
const film = (over: Partial<TierInput> = {}): TierInput => ({
	id: 'x',
	cert: null,
	genres: [],
	awards: 0,
	distributors: [],
	...over
});
const tier = (over?: Partial<TierInput>) => classifyFilm(film(over), ctx).tier;

describe('classifyFilm', () => {
	it('puts unrated, unevidenced films in B', () => {
		expect(tier()).toBe('B');
	});
	it('does not accept a bare R or NR as evidence', () => {
		expect(tier({ cert: 'R' })).toBe('B');
		expect(tier({ cert: 'NR' })).toBe('B');
	});
	it.each(['G', 'PG', 'PG-13', 'R-13', 'R-16', 'SPG'])('accepts %s as evidence', (cert) => {
		expect(tier({ cert })).toBe('A');
	});
	it('accepts an award or nomination', () => {
		expect(tier({ awards: 1 })).toBe('A');
	});
	it('accepts a mainstream distributor from the supplied list only', () => {
		expect(tier({ distributors: ['Studio One'] })).toBe('A');
		expect(tier({ distributors: ['Unknown Co'] })).toBe('B');
	});
	it.each(['R-18', 'NC-17', 'X', 'XXX'])('excludes adult rating %s', (cert) => {
		expect(tier({ cert })).toBe('C');
	});
	it('excludes adult genres case-insensitively', () => {
		expect(tier({ genres: ['Erotic film'] })).toBe('C');
		expect(tier({ genres: ['pink film'] })).toBe('C');
	});
	it('adult beats awards, rating evidence and distributors (lab order: C is tested first)', () => {
		expect(tier({ genres: ['erotic film'], awards: 5 })).toBe('C');
		expect(tier({ cert: 'R-18', distributors: ['Studio One'] })).toBe('C');
	});
	it('adult beats canon too, even a mature canon entry', () => {
		expect(tier({ id: 'canon-ok', cert: 'NC-17' })).toBe('C');
		expect(tier({ id: 'canon-mature', genres: ['sexploitation'] })).toBe('C');
	});
	it('puts canon films in A without other evidence', () => {
		expect(classifyFilm(film({ id: 'canon-ok' }), ctx)).toEqual({ tier: 'A', mature: false });
	});
	it('flags mature canon films as A + mature', () => {
		expect(classifyFilm(film({ id: 'canon-mature' }), ctx)).toEqual({ tier: 'A', mature: true });
	});
	it('does not flag non-canon films as mature', () => {
		expect(classifyFilm(film({ cert: 'PG' }), ctx).mature).toBe(false);
	});
});

// Opt-in: feasibility 7.7 benchmark against lab data (never copied into the repo).
describe.skipIf(!process.env.LAB_DIR)('lab regression (LAB_DIR)', () => {
	type Row = {
		imdb: string;
		cert: string | null;
		wdGenres: string[];
		awards: number;
		distributors: string[];
	};
	let d: { benchmark: Row[]; feed: Row[] };
	beforeAll(() => {
		d = JSON.parse(
			readFileSync(join(process.env.LAB_DIR ?? '', 'results', 'discovery-policy-v2.json'), 'utf8')
		) as typeof d;
	});
	// Studio names copied from the lab script's Wikidata-derived list.
	const mainstream = new Set([
		'Star Cinema',
		'ABS-CBN Studios',
		'ABS-CBN Film Productions',
		'ABS-CBN',
		'ABS-CBN Corporation',
		'GMA Pictures',
		'GMA Network',
		'Regal Entertainment',
		'TBA Studios',
		'Black Sheep',
		'Netflix',
		'Quantum Films',
		'Solar Entertainment Corporation',
		'APT Entertainment',
		'LVN Pictures',
		'Sampaguita Pictures',
		'Experimental Cinema of the Philippines',
		'Columbia Pictures',
		'The Cinema Guild',
		'Path�',
		'Cinemalaya'
	]);
	const rowTier = (r: Row, canon: boolean) =>
		classifyFilm(
			{
				id: r.imdb,
				cert: r.cert,
				genres: r.wdGenres,
				awards: r.awards,
				distributors: r.distributors
			},
			{ canon: new Map(canon ? [[r.imdb, { mature: false }]] : []), distributors: mainstream }
		).tier;

	it('benchmark with canon is 100% tier A', () => {
		expect(d.benchmark.every((r) => rowTier(r, true) === 'A')).toBe(true);
	});
	it('raw feed sample is at most 10% tier A', () => {
		const a = d.feed.filter((r) => rowTier(r, false) === 'A').length;
		expect(a / d.feed.length).toBeLessThanOrEqual(0.1);
	});
});
