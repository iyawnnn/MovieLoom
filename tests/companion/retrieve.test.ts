import { afterAll, describe, expect, it } from 'vitest';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addPerson } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);

await addPerson(db, 'P1', 'Dir One');
await addFilm(db, 'Q1', {
	titleOriginal: 'Scary Ph',
	genres: ['horror film'],
	countries: ['Philippines'],
	year: 1990
});
await addFilm(db, 'Q2', {
	titleOriginal: 'Scary Us',
	genres: ['horror film'],
	countries: ['United States'],
	year: 2005,
	titleEn: 'Scary Us EN'
});
await addFilm(db, 'Q3', { titleOriginal: 'Scary Mature', genres: ['horror film'], mature: true });
await addFilm(db, 'Q4', { titleOriginal: 'Scary Tier C', genres: ['horror film'], tier: 'C' });
await addFilm(db, 'Q5', { titleOriginal: 'Scary Unrated', genres: ['horror film'], tier: 'B' });
await addFilm(db, 'Q6', {
	titleOriginal: 'Laugh Riot',
	genres: ['comedy film'],
	countries: ['Philippines']
});
await addCredit(db, 'Q1', 'P1', 'director');
for (let i = 10; i < 50; i++)
	await addFilm(db, `Q${i}`, { titleOriginal: `Bulk ${i}`, genres: ['drama film'] });

const ids = (r: { candidates: { id: string }[] }) => r.candidates.map((c) => c.id);

describe('retrieveCandidates', () => {
	it('matches a genre word to the catalog genre label, tier A only for structured queries', async () => {
		const r = await retrieveCandidates(db, 'a scary movie please', {});
		expect(ids(r).sort()).toEqual(['Q1', 'Q2']);
	});
	it('applies the Filipino origin filter', async () => {
		expect(ids(await retrieveCandidates(db, 'scary pinoy movie'))).toEqual(['Q1']);
		expect(ids(await retrieveCandidates(db, 'komedya na pinoy'))).toEqual(['Q6']);
	});
	it('applies a decade', async () => {
		expect(ids(await retrieveCandidates(db, 'horror from the 2000s'))).toEqual(['Q2']);
	});
	it('never returns mature (unless opted in) or tier C', async () => {
		expect(ids(await retrieveCandidates(db, 'scary'))).not.toContain('Q3');
		const r = await retrieveCandidates(db, 'scary', { includeMature: true });
		expect(ids(r)).toContain('Q3');
		expect(ids(r)).not.toContain('Q4');
	});
	it('reaches tier B only through title search', async () => {
		expect(ids(await retrieveCandidates(db, 'a horror movie'))).not.toContain('Q5');
		expect(ids(await retrieveCandidates(db, 'Scary Unrated'))).toContain('Q5');
	});
	it('caps candidates at 30', async () => {
		expect((await retrieveCandidates(db, 'drama')).candidates.length).toBeLessThanOrEqual(30);
		expect((await retrieveCandidates(db, 'drama')).candidates.length).toBe(30);
	});
	it('builds candidates from catalog columns only, with directors and the English title as alt', async () => {
		const r = await retrieveCandidates(db, 'scary');
		const q1 = r.candidates.find((c) => c.id === 'Q1')!;
		expect(q1).toEqual({
			id: 'Q1',
			title: 'Scary Ph',
			altTitles: [],
			year: 1990,
			genres: ['horror film'],
			directors: ['Dir One']
		});
		expect(r.candidates.find((c) => c.id === 'Q2')!.altTitles).toEqual(['Scary Us EN']);
		expect(Object.keys(q1).sort()).toEqual([
			'altTitles',
			'directors',
			'genres',
			'id',
			'title',
			'year'
		]);
	});
	it('returns the summaries for the candidates, keyed by id', async () => {
		const r = await retrieveCandidates(db, 'scary');
		expect(r.films.get('Q1')?.title).toBe('Scary Ph');
	});
	it('carries a previous genre into a follow-up with no genre of its own', async () => {
		const r = await retrieveCandidates(db, 'something older', { previousText: 'scary movie' });
		expect(ids(r).sort()).toEqual(['Q1', 'Q2']);
	});
	it('offers newer picks beyond the last turn, even outside the initial decade', async () => {
		const r = await retrieveCandidates(db, 'anything newer?', {
			previousText: 'scary movie from the 1990s',
			lastYears: [1990]
		});
		expect(ids(r)).toEqual(['Q2']);
	});
	it('returns nothing, not everything, for text that matches nothing', async () => {
		expect((await retrieveCandidates(db, "'; drop table films; --")).candidates).toEqual([]);
		expect((await retrieveCandidates(db, 'hello')).candidates).toEqual([]);
	});
});
