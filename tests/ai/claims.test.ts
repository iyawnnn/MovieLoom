// A model may only claim what retrieval verified, and may only quote the rating the catalog holds.
import { describe, expect, it } from 'vitest';
import { claimErrors, verifiedLines, type Verified } from '../../src/lib/server/ai/claims';
import { validate, type Candidate } from '../../src/lib/server/ai/companion';
import { evidenceReason, ratingText } from '../../src/lib/server/reco/reason';

const none: Verified = { milder: false, noSupernatural: false, twist: false };
const cands = [{ rating: { score: 7.4, votes: 12000 } }, {}];

describe('claimErrors', () => {
	it.each([
		'A gentler pick that is less violent than most.',
		'Tense, but not too violent.',
		'No gore, and family-friendly.',
		'Horror with no ghosts at all.',
		'A non-supernatural chiller.',
		'It has a great plot twist.',
		'A shocking ending reveal.'.replace('ending reveal', 'reveal')
	])('rejects an unverified claim: %s', (t) => {
		expect(claimErrors(t, none, 'a movie', cands).length).toBeGreaterThan(0);
	});
	it('accepts the same words once retrieval verified them', () => {
		const all: Verified = { milder: true, noSupernatural: true, twist: true };
		expect(claimErrors('Less violent, with no ghosts and a twist.', all, 'x', cands)).toEqual([]);
	});
	it('leaves ordinary plot-free descriptions alone', () => {
		expect(claimErrors('Moody films set on remote islands.', none, 'x', cands)).toEqual([]);
		expect(claimErrors('A story about violence in a small town.', none, 'x', cands)).toEqual([]);
	});
	it('only lets a rating through when the catalog holds that number, and never another site', () => {
		expect(claimErrors('Rated 7.4/10 on TMDB.', none, 'x', cands)).toEqual([]);
		expect(claimErrors('Rated 8.1/10.', none, 'x', cands)).toHaveLength(1);
		expect(claimErrors('A 7.4 out of 10 on IMDb.', none, 'x', cands)).toHaveLength(1);
		expect(claimErrors('IMDb says so.', none, 'what is on imdb', cands)).toEqual([]);
	});
	it("says what was verified, in the catalog's own words", () => {
		expect(verifiedLines(none)).toEqual([]);
		expect(verifiedLines({ ...none, milder: true })[0]).toMatch(/PG-13 or below.*TMDB/);
	});
});

describe('validate rejects unverified claims in the reply and in a pick reason', () => {
	const c: Candidate = {
		id: 'a',
		title: 'A',
		altTitles: [],
		year: 2000,
		genres: [],
		directors: []
	};
	it('catches both', () => {
		const reply = {
			reply: 'Less violent picks.',
			picks: [{ id: 'a', reason: '' }],
			not_found: false
		};
		expect(validate(reply, [c], 'something calm')).toHaveLength(1);
		const reason = {
			reply: 'Calm picks.',
			picks: [{ id: 'a', reason: 'Has a twist' }],
			not_found: false
		};
		expect(validate(reason, [c], 'something calm')).toHaveLength(1);
		expect(validate(reply, [c], 'something calm', { ...none, milder: true })).toEqual([]);
	});
});

describe('evidenceReason', () => {
	const film = (rating: { source: 'TMDB'; score: number; votes: number } | null) =>
		({ id: 'a', title: 'A', rating }) as never;
	const facts = { concepts: [], milder: false, noSupernatural: false };
	it('names the provider and the vote count', () => {
		expect(ratingText({ source: 'TMDB', score: 7.44, votes: 12345 })).toBe(
			'7.4/10 on TMDB from 12.3K votes'
		);
		expect(ratingText(null)).toBeNull();
	});
	it('keeps a specific basis, adds the score, and drops a generic genre line', () => {
		const r = { source: 'TMDB' as const, score: 8, votes: 9000 };
		expect(evidenceReason(film(r), { ...facts, basis: 'Like Heat: crime' })).toBe(
			'Like Heat: crime. 8.0/10 on TMDB from 9K votes'
		);
		expect(evidenceReason(film(r), { ...facts, basis: 'Genres: horror film' })).toBe(
			'8.0/10 on TMDB from 9K votes'
		);
	});
	it('states a verified rule in words and leaves the basis alone when there is no evidence', () => {
		const r = { source: 'TMDB' as const, score: 7, votes: 500 };
		expect(evidenceReason(film(r), { ...facts, concepts: ['plot_twist'] })).toMatch(
			/^Tagged with a plot twist.*TMDB\. 7\.0\/10/
		);
		expect(evidenceReason(film(r), { ...facts, milder: true })).toMatch(/^Rated PG-13 or below/);
		expect(evidenceReason(film(null), { ...facts, basis: 'Genres: drama' })).toBe('Genres: drama');
	});
	it('claims the supernatural is absent only for a film TMDB described', () => {
		const r = { source: 'TMDB' as const, score: 6.5, votes: 800 };
		expect(evidenceReason(film(r), { ...facts, noSupernatural: true })).toMatch(/No supernatural/);
		expect(evidenceReason(film(null), { ...facts, noSupernatural: true, basis: 'x' })).toBe('x');
	});
});
