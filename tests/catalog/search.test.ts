import { afterAll, describe, expect, it } from 'vitest';
import { searchFilms } from '../../src/lib/server/catalog';
import { testDb } from '../helpers/db';
import { addCredit, addFilm, addPerson } from './seed';

const { db, close } = await testDb();
afterAll(close);

await addFilm(db, 'Q1', { titleOriginal: 'Amélie', searchText: 'amelie' });
await addFilm(db, 'Q2', { titleOriginal: 'Himala', searchText: 'himala', year: 1982 });
await addFilm(db, 'Q3', { titleOriginal: 'Himala', searchText: 'himala', year: 2010 });
await addFilm(db, 'Q4', { titleOriginal: 'Adult Himala', searchText: 'adult himala', tier: 'C' });
await addFilm(db, 'Q5', {
	titleOriginal: 'Mature Himala',
	searchText: 'mature himala',
	mature: true
});
await addFilm(db, 'Q6', {
	titleOriginal: 'Unrated Himala',
	searchText: 'unrated himala',
	tier: 'B'
});
await addFilm(db, 'Q7', { titleOriginal: 'Zebra Tale', searchText: 'zebra tale' });
await addPerson(db, 'P1', 'Agnès Varda');
await addCredit(db, 'Q7', 'P1', 'director');

const ids = async (q: string, o = {}) => (await searchFilms(db, q, o)).map((f) => f.id);

describe('searchFilms', () => {
	it('is accent-insensitive in both directions', async () => {
		expect(await ids('amelie')).toEqual(['Q1']);
		expect(await ids('Amélie')).toEqual(['Q1']);
	});
	it('tolerates typos', async () => {
		expect(await ids('himla')).toContain('Q2');
	});
	it('finds films by director name', async () => {
		expect(await ids('agnes varda')).toEqual(['Q7']);
	});
	it('uses a year hint to rank the matching year first', async () => {
		const r = await ids('himala 1982');
		expect(r[0]).toBe('Q2');
		expect(r).toContain('Q3');
	});
	it('never returns tier C, even when mature is allowed', async () => {
		expect(await ids('himala', { includeMature: true })).not.toContain('Q4');
	});
	it('hides mature films by default and shows them on opt-in', async () => {
		expect(await ids('himala')).not.toContain('Q5');
		expect(await ids('himala', { includeMature: true })).toContain('Q5');
	});
	it('reaches tier B films (search and direct link only)', async () => {
		expect(await ids('himala')).toContain('Q6');
	});
	it('returns [] for empty, short or year-only queries', async () => {
		expect(await ids('')).toEqual([]);
		expect(await ids('a')).toEqual([]);
		expect(await ids('1982')).toEqual([]);
	});
	it('treats injection-looking input as plain text', async () => {
		for (const q of [
			"'; DROP TABLE films; --",
			'%',
			'_%_',
			'a\\',
			'" OR 1=1 --',
			'x'.repeat(5000)
		]) {
			await expect(searchFilms(db, q)).resolves.toBeInstanceOf(Array);
		}
		expect(await ids('himala')).toContain('Q2');
	});
	it('paginates with limit and offset', async () => {
		const all = await ids('himala', { includeMature: true });
		expect(await ids('himala', { includeMature: true, limit: 1, offset: 1 })).toEqual([all[1]]);
	});
});
