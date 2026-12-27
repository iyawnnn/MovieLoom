// Display names and aliases sit on top of the stored records: what a visitor types finds the franchise, whatever it is called.
import { afterAll, describe, expect, it } from 'vitest';
import { franchiseEntries, franchiseGroups, franchises } from '../../src/lib/server/db/schema';
import { loadHub, searchHub } from '../../src/lib/server/franchise/collections';
import { franchisePicks, namedFranchise } from '../../src/lib/server/franchise/companion';
import { franchiseTitle } from '../../src/lib/server/franchise/featured';
import { findFranchises } from '../../src/lib/server/franchise/queries';
import { addFilm } from '../catalog/seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

const stored = {
	'harry-potter': 'Harry Potter and Fantastic Beasts films',
	'lord-of-the-rings': 'Middle-earth films (The Lord of the Rings and The Hobbit)',
	mcu: 'Marvel Cinematic Universe',
	'dc-films': 'DC live-action films (separate continuities)',
	'fantastic-four': 'Fantastic Four films'
};
let n = 0;
for (const [slug, name] of Object.entries(stored)) {
	await db.insert(franchises).values({ slug, name, kind: 'universe', description: 'd' });
	for (const grp of slug === 'harry-potter'
		? ['harry-potter-films', 'fantastic-beasts-films']
		: [null]) {
		if (grp)
			await db.insert(franchiseGroups).values({
				franchiseSlug: slug,
				key: grp,
				name: grp,
				kind: 'group',
				position: n
			});
		await addFilm(db, `Q${++n}`, { year: 2000 + n });
		await db.insert(franchiseEntries).values({
			franchiseSlug: slug,
			position: n,
			title: `Film ${n}`,
			type: 'film',
			filmId: `Q${n}`,
			grp,
			releaseOrder: n,
			confidence: 'reviewed'
		});
	}
}

describe('franchise names', () => {
	it('finds a franchise by its heading, its stored name and its other names', async () => {
		const hub = await loadHub(db);
		for (const [typed, slug] of [
			['harry potter', 'harry-potter'],
			['Wizarding World', 'harry-potter'],
			['fantastic beasts', 'harry-potter'],
			['Middle-earth', 'lord-of-the-rings'],
			['the hobbit', 'lord-of-the-rings'],
			['LOTR', 'lord-of-the-rings'],
			['mcu', 'mcu'],
			['marvel', 'mcu'],
			['dc movies', 'dc-films']
		]) {
			expect((await findFranchises(db, typed)).map((f) => f.slug)).toEqual([slug]);
			expect(searchHub(hub, typed).map((f) => f.slug)).toEqual([slug]);
		}
		expect(franchiseTitle({ slug: 'mcu', name: stored.mcu })).toBe(
			'Marvel Cinematic Universe (MCU)'
		);
	});

	it('gives the assistant the same names, and only the group when a group is named', async () => {
		const ask = async (text: string) => {
			const hit = await namedFranchise(db, text, text);
			return hit && (await franchisePicks(db, hit.slug, text, {}, {}, hit.continuity));
		};
		expect(await ask('LOTR movies in order')).toMatchObject({ name: 'The Lord of the Rings' });
		expect(await ask('DC movies in order')).toMatchObject({ name: 'DC Movies and TV' });
		expect((await ask('Wizarding World movies'))!.films).toHaveLength(2);
		const beasts = await ask('Fantastic Beasts movies');
		expect(beasts).toMatchObject({ slug: 'harry-potter', name: 'fantastic-beasts-films' });
		expect(beasts!.films.map((x) => x.film.id)).toEqual(['Q2']);
		expect(await ask('films set in Washington DC')).toBeNull();
	});
});
