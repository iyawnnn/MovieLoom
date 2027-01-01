import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
	adultKeywords,
	classifyFilm,
	hintKeywords,
	isAdult,
	worstCert,
	type TierContext,
	type TierInput
} from '../../src/lib/server/policy/tier';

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

describe('certification canonicalization (security review)', () => {
	it('treats spelling variants of an adult rating as adult', () => {
		for (const cert of ['R18', 'r-18', ' R 18 ', 'nc17', 'NC 17', 'x', 'xxx']) {
			expect(tier({ cert, awards: 3, distributors: ['Studio One'] }), cert).toBe('C');
		}
	});
	it('accepts spelling variants of an allowed rating', () => {
		for (const cert of ['pg13', 'PG 13', 'r16', 'G']) expect(tier({ cert }), cert).toBe('A');
	});
	it('fails closed on a rating it does not recognise, even with awards or a distributor', () => {
		expect(tier({ cert: 'MATURE-ISH', awards: 4, distributors: ['Studio One'] })).toBe('B');
	});
	it('still lets the owner-curated canon keep a film with an unrecognised rating', () => {
		expect(classifyFilm(film({ id: 'canon-ok', cert: 'MATURE-ISH' }), ctx).tier).toBe('A');
	});
	it('keeps the bare-R behaviour: no evidence by itself, promoted only by other signals', () => {
		expect(tier({ cert: 'R' })).toBe('B');
		expect(tier({ cert: 'R', awards: 1 })).toBe('A');
	});
});

describe('adult evidence from Wikidata (docs/TIERS.md)', () => {
	const adult = ['class:Q185529 pornographic film'];
	it('an adult signal beats canon, awards, a clean rating and a distributor', () => {
		expect(tier({ adultSignals: adult, awards: 9 })).toBe('C');
		expect(tier({ adultSignals: adult, cert: 'PG', distributors: ['Studio One'] })).toBe('C');
		expect(tier({ id: 'canon-ok', adultSignals: adult })).toBe('C');
		expect(tier({ id: 'canon-mature', adultSignals: adult })).toBe('C');
	});
	it('missing or empty signals change nothing', () => {
		expect(tier({ awards: 1 })).toBe('A');
		expect(tier({ awards: 1, adultSignals: [] })).toBe('A');
		expect(tier({ adultSignals: [] })).toBe('B');
	});
	it('a film promoted by an award without an all-ages rating is A but mature (hidden by default)', () => {
		for (const cert of ['R', 'NR', null])
			expect(classifyFilm(film({ cert, awards: 1 }), ctx)).toEqual({ tier: 'A', mature: true });
		expect(classifyFilm(film({ cert: 'PG', awards: 1 }), ctx)).toEqual({
			tier: 'A',
			mature: false
		});
	});
	it('a distributor alone never promotes a film with a bare R or NR', () => {
		expect(tier({ cert: 'R', distributors: ['Studio One'] })).toBe('B');
		expect(tier({ cert: 'NR', distributors: ['Studio One'] })).toBe('B');
		expect(tier({ cert: null, distributors: ['Studio One'] })).toBe('A');
	});
	it('worstCert picks the most restrictive rating of several sources', () => {
		expect(worstCert([])).toBeNull();
		expect(worstCert([null, undefined])).toBeNull();
		expect(worstCert(['PG', 'R'])).toBe('R');
		expect(worstCert(['NR', 'R'])).toBe('R');
		expect(worstCert(['NR', 'PG'])).toBe('PG'); // no rating never outweighs a real one
		expect(worstCert(['NR'])).toBe('NR');
		expect(worstCert(['PG', 'XYZ'])).toBe('XYZ');
		expect(worstCert(['PG-13', 'r18', 'R'])).toBe('R-18');
		expect(worstCert(['pg13'])).toBe('PG-13');
	});
	it('isAdult looks at rating, genre and signals', () => {
		expect(isAdult({ cert: null, genres: [], adultSignals: [] })).toBe(false);
		expect(isAdult({ cert: 'R18', genres: [] })).toBe(true);
		expect(isAdult({ cert: null, genres: ['softcore pornography'] })).toBe(true);
		expect(isAdult({ cert: null, genres: [], adultSignals: ['x'] })).toBe(true);
	});
});

describe('classifyFilm: notability', () => {
	it('treats a widely documented film (many Wikipedia editions) like an awarded one: A, but opt-in only', () => {
		expect(classifyFilm(film({ sitelinks: 60 }), ctx)).toEqual({ tier: 'A', mature: true });
		expect(classifyFilm(film({ sitelinks: 60, cert: 'PG-13' }), ctx)).toEqual({
			tier: 'A',
			mature: false
		});
	});
	it('does not promote a thinly documented film', () => {
		expect(tier({ sitelinks: 12 })).toBe('B');
		expect(tier({ sitelinks: undefined })).toBe('B');
	});
	it('never outweighs an explicit signal or an unrecognised rating', () => {
		expect(tier({ sitelinks: 90, genres: ['pornographic film'] })).toBe('C');
		expect(tier({ sitelinks: 90, adultSignals: ['softcore pornography'] })).toBe('C');
		expect(tier({ sitelinks: 90, cert: 'M18' })).toBe('B');
	});
});

// Wikidata calls Deadpool an "erotic film", Rebecca an "erotic thriller" and Superbad a "sex comedy"; Midnight Cowboy was rated X.
describe('a loose label or an X rating is a hint, not proof', () => {
	const erotic = { adultHints: ['class:Q599558 erotic film'] };
	const big = { votes: 30_000, popularity: 20 };
	it('a well-known film keeps its shelf, flagged mature unless a board cleared it for younger viewers', () => {
		const as = (over: Partial<TierInput>) => classifyFilm(film(over), ctx);
		expect(as({ ...erotic, cert: 'R', tmdb: big })).toEqual({ tier: 'A', mature: true });
		expect(as({ ...erotic, tmdb: big })).toEqual({ tier: 'A', mature: true });
		expect(as({ ...erotic, cert: 'KR-15', tmdb: big })).toEqual({ tier: 'A', mature: false });
		expect(as({ genres: ['sex comedy', 'erotic film'], sitelinks: 47 })).toEqual({
			tier: 'A',
			mature: true
		});
		for (const cert of ['X', 'NC-17'])
			expect(as({ cert, sitelinks: 59 })).toEqual({ tier: 'A', mature: true });
		expect(as({ id: 'canon-ok', cert: 'NC-17', sitelinks: 59 })).toEqual({
			tier: 'A',
			mature: true
		});
	});
	it('a known film without enough for the shelves is found by search only', () => {
		expect(tier({ ...erotic, cert: 'R', tmdb: { votes: 280, popularity: 3 } })).toBe('B');
		expect(tier({ cert: 'NC-17', sitelinks: 30 })).toBe('B');
	});
	it('hides an obscure film, whatever its rating, awards or passing popularity', () => {
		for (const over of [
			{ cert: 'PG' },
			{ cert: 'TV-MA', show: true, tmdb: { votes: 28, popularity: 14 } },
			{ awards: 9 },
			{ sitelinks: 3, tmdb: { votes: 30, popularity: 60 } }
		])
			expect(tier({ ...erotic, ...over }), JSON.stringify(over)).toBe('C');
	});
	it('an explicit signal wins over any audience', () => {
		expect(tier({ adultSignals: ['tmdb: flagged adult'], tmdb: big, sitelinks: 90 })).toBe('C');
	});
});

describe('adultKeywords', () => {
	it('flags tags that name an explicit film category and their spellings', () => {
		for (const k of ['soft-core', 'softcore', 'hardcore porn', 'pinku eiga', 'hentai'])
			expect(adultKeywords([k]), k).toHaveLength(1);
	});
	it('treats tags that viewers also give mainstream films about sex as hints', () => {
		for (const k of ['erotica', 'erotic movie', 'Sexploitation', 'adult film', 'porn films']) {
			expect(hintKeywords([k]), k).toHaveLength(1);
			expect(adultKeywords([k]), k).toHaveLength(0);
		}
	});
	it('leaves music scenes and the themes of mainstream mature cinema alone', () => {
		for (const k of [
			'hardcore punk',
			'nudity',
			'murder',
			'sex education',
			'love triangle',
			'eroticism',
			'pornography',
			'porn industry',
			'porn actor',
			'torture porn',
			'sexual obsession',
			'psychosexual',
			'child pornography'
		])
			expect([...adultKeywords([k]), ...hintKeywords([k])], k).toHaveLength(0);
	});
});
