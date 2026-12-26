import { afterAll, expect, it } from 'vitest';
import * as s from '../../src/lib/server/db/schema';
import { filmCollection } from '../../src/lib/server/franchise/for-film';
import { addFilm } from '../catalog/seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

for (const n of [1, 2, 3, 4])
	await addFilm(db, `Q${n}`, { titleOriginal: `Film ${n}`, searchText: `film ${n}` });
await addFilm(db, 'Q9', { titleOriginal: 'Hidden', searchText: 'hidden', tier: 'C' });

const ids = (c: Awaited<ReturnType<typeof filmCollection>>) => c?.films.map((f) => f.id);

it('falls back to the Wikidata series, without films that are not shown', async () => {
	const series = { id: 'S1', name: 'Saga', members: [{ id: 'Q2' }, { id: 'Q9' }, { id: 'Q1' }] };
	const c = await filmCollection(db, 'Q1', series);
	expect(ids(c)).toEqual(['Q2', 'Q1']);
	expect(c).toMatchObject({ name: 'Saga', href: '/series/S1', watched: null });
	expect(await filmCollection(db, 'Q1', null)).toBeNull();
});

it('picks the closest franchise, in its own order, with what the viewer has watched', async () => {
	const franchise = (slug: string) => ({ slug, name: slug, kind: 'franchise', description: '' });
	await db.insert(s.franchises).values([franchise('big'), franchise('small')] as never);
	const entry = (franchiseSlug: string, position: number, filmId: string) => ({
		franchiseSlug,
		position,
		filmId,
		title: filmId,
		type: 'film',
		confidence: 'reviewed'
	});
	await db
		.insert(s.franchiseEntries)
		.values([
			entry('big', 1, 'Q1'),
			entry('big', 2, 'Q2'),
			entry('big', 3, 'Q3'),
			entry('small', 1, 'Q3'),
			entry('small', 2, 'Q1')
		] as never);
	await db.insert(s.user).values({ id: 'u', name: 'U', email: 'u@example.com' });
	await db.insert(s.watchEvents).values({ userId: 'u', filmId: 'Q3' } as never);
	const c = await filmCollection(db, 'Q1', null, 'u');
	expect(ids(c)).toEqual(['Q3', 'Q1']);
	expect(c).toMatchObject({ href: '/franchises/small', watched: ['Q3'] });
	expect(ids(await filmCollection(db, 'Q2', null))).toEqual(['Q1', 'Q2', 'Q3']);
});
