// The promoted collections: a curated list of identifiers, members and order from the data, other franchises left out.
import { afterAll, describe, expect, it } from 'vitest';
import { franchiseEntries, franchises } from '../../src/lib/server/db/schema';
import { listFeatured } from '../../src/lib/server/franchise/collections';
import { listFranchises } from '../../src/lib/server/franchise/queries';
import { FEATURED_FRANCHISES, FEATURED_SERIES } from '../../src/lib/server/franchise/featured';
import { addFilm, addSeries } from '../catalog/seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

for (const [i, id] of ['A1', 'A2', 'A3', 'S1', 'S2', 'S3', 'S4', 'P1', 'P2'].entries())
	await addFilm(db, id, { titleOriginal: id, year: 2000 + i });
const group = (slug: string, wikidata: string | null) =>
	db.insert(franchises).values({ slug, name: slug, kind: 'franchise', wikidata, description: 'd' });
await group(FEATURED_FRANCHISES[1], 'Q462'); // featured
await group('philippine-franchises', null); // loaded but not promoted
for (const [pos, f] of ['A1', 'A2'].entries()) {
	await db.insert(franchiseEntries).values({
		franchiseSlug: FEATURED_FRANCHISES[1],
		filmId: f,
		position: pos + 1,
		type: 'film',
		title: f,
		confidence: 'official'
	} as never);
}
for (const [pos, f] of ['P1', 'P2'].entries())
	await db.insert(franchiseEntries).values({
		franchiseSlug: 'philippine-franchises',
		filmId: f,
		position: pos + 1,
		type: 'film',
		title: f,
		confidence: 'official'
	} as never);
await addSeries(db, FEATURED_SERIES[0], 'Big Series', [
	{ filmId: 'S1' },
	{ filmId: 'S2' },
	{ filmId: 'S3' },
	{ filmId: 'S4' }
]);
await addSeries(db, FEATURED_SERIES[1], 'Two Film Series', [{ filmId: 'A1' }, { filmId: 'A2' }]);

describe('featured collections', () => {
	it('keeps every loaded franchise in the data but promotes only the featured ones', async () => {
		expect((await listFranchises(db)).map((f) => f.slug).sort()).toEqual([
			'philippine-franchises',
			FEATURED_FRANCHISES[1]
		]);
		const slugs = (await listFeatured(db)).map((f) => f.slug);
		expect(slugs).toContain(FEATURED_FRANCHISES[1]);
		expect(slugs).not.toContain('philippine-franchises');
	});
	it('adds a Wikidata series as a card that links to its own page, and skips one with under three films', async () => {
		const cards = await listFeatured(db);
		const big = cards.find((c) => c.slug === FEATURED_SERIES[0]);
		expect(big).toMatchObject({
			name: 'Big Series',
			films: 4,
			href: `/series/${FEATURED_SERIES[0]}`
		});
		expect(cards.find((c) => c.slug === FEATURED_SERIES[1])).toBeUndefined();
	});
	it('does not list a series twice when a franchise file already covers its Wikidata id', async () => {
		await db.update(franchises).set({ wikidata: FEATURED_SERIES[0] });
		expect((await listFeatured(db)).filter((c) => c.slug === FEATURED_SERIES[0])).toEqual([]);
	});
});
