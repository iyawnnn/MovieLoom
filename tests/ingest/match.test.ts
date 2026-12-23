import { describe, expect, it } from 'vitest';
import {
	decide,
	directorAgrees,
	norm,
	type Candidate,
	type Film
} from '../../src/lib/server/ingest/match';

const film: Film = {
	title: 'Orapronobis',
	year: 1989,
	director: 'Lino Brocka',
	altTitles: ['Fight for Us']
};
const cand = (c: Partial<Candidate>): Candidate => ({ id: 'Q1', titles: [], year: null, ...c });

describe('norm', () => {
	it('folds case, accents and punctuation', () => {
		expect(norm('  Café   Noir! ')).toBe('cafe noir');
	});
});

describe('directorAgrees', () => {
	it('matches on normalised name, any of several directors', () => {
		expect(directorAgrees('Lino Brocka', ['Someone', 'LINO  brocka'])).toBe(true);
		expect(directorAgrees('Lino Brocka', ['Ishmael Bernal'])).toBe(false);
		expect(directorAgrees(undefined, ['Lino Brocka'])).toBe(false);
	});
});

describe('decide', () => {
	it('accepts on IMDb agreement even when titles differ', () => {
		const d = decide({ ...film, imdb: 'tt1' }, [
			cand({ imdb: 'tt1', titles: ['Other'], year: 2000 })
		]);
		expect(d.verdict).toBe('accept');
		expect(d.reason).toMatch(/imdb/i);
	});
	it('accepts on Trakt id agreement', () => {
		expect(decide({ ...film, trakt: '9' }, [cand({ trakt: '9' })]).verdict).toBe('accept');
	});
	it('does not accept when ids disagree and nothing else supports it', () => {
		expect(decide({ ...film, imdb: 'tt1' }, [cand({ imdb: 'tt2' })]).verdict).not.toBe('accept');
	});
	it('accepts alt title + year within 1 + director agreement', () => {
		const d = decide(film, [
			cand({ titles: ['Fight for Us'], year: 1990, directors: ['Lino Brocka'] })
		]);
		expect(d.verdict).toBe('accept');
		expect(d.pick?.id).toBe('Q1');
	});
	it('sends title+year without director agreement to review', () => {
		expect(decide(film, [cand({ titles: ['Orapronobis'], year: 1989 })]).verdict).toBe('review');
		expect(
			decide(film, [cand({ titles: ['Orapronobis'], year: 1989, directors: ['Other Person'] })])
				.verdict
		).toBe('review');
	});
	it('never accepts on title alone and sends an undated candidate to review', () => {
		const d = decide(film, [
			cand({ titles: ['Orapronobis'], year: null, directors: ['Lino Brocka'] })
		]);
		expect(d.verdict).toBe('review');
		expect(d.reason).toMatch(/undated/i);
	});
	it('rejects a same-year candidate with another title (lab self-check)', () => {
		const d = decide(film, [
			cand({ titles: ['Macho Dancer'], year: 1988, directors: ['Lino Brocka'] })
		]);
		expect(d.verdict).toBe('reject');
		expect(d.pick).toBeNull();
	});
	it('rejects a title match more than 1 year away', () => {
		expect(
			decide(film, [cand({ titles: ['Orapronobis'], year: 1991, directors: ['Lino Brocka'] })])
				.verdict
		).toBe('reject');
	});
	it('reviews ambiguity instead of picking one', () => {
		const a = cand({ id: 'Q1', titles: ['Orapronobis'], year: 1989, directors: ['Lino Brocka'] });
		const b = cand({ id: 'Q2', titles: ['Orapronobis'], year: 1990, directors: ['Lino Brocka'] });
		expect(decide(film, [a, b]).verdict).toBe('review');
	});
	it('rejects when there are no candidates', () => {
		expect(decide(film, []).verdict).toBe('reject');
	});
});

describe('hardening (security review)', () => {
	it('keeps non-Latin letters instead of collapsing them to nothing', () => {
		expect(norm('千と千尋の神隠し')).toBe('千と千尋の神隠し');
		expect(norm('千と千尋の神隠し')).not.toBe(norm('もののけ姫'));
	});
	it('never matches two titles that normalize to an empty key', () => {
		const f: Film = { title: '!!!', year: 2000, director: 'A B' };
		const d = decide(f, [cand({ titles: ['???'], year: 2000, directors: ['A B'] })]);
		expect(d.verdict).toBe('reject');
	});
	it('sends an ID agreement with a conflicting second ID to review', () => {
		const f: Film = { title: 'X', year: 2000, imdb: 'tt1', trakt: '10' };
		const d = decide(f, [cand({ titles: ['X'], year: 2000, imdb: 'tt1', trakt: '99' })]);
		expect(d.verdict).toBe('review');
		expect(d.reason).toMatch(/conflict/);
	});
	it('sends a title, year and director match with a conflicting ID to review', () => {
		const f: Film = { title: 'X', year: 2000, director: 'A B', imdb: 'tt1' };
		const d = decide(f, [cand({ titles: ['X'], year: 2000, directors: ['A B'], imdb: 'tt2' })]);
		expect(d.verdict).toBe('review');
	});
	it('still accepts a clean cross-ID agreement', () => {
		const f: Film = { title: 'X', year: 2000, imdb: 'tt1', trakt: '10' };
		expect(decide(f, [cand({ titles: ['Y'], imdb: 'tt1', trakt: '10' })]).verdict).toBe('accept');
	});
});
