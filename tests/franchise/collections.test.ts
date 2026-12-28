// The hub: sourced files and TMDB collections as one list, without duplicates, ranked by audience, off with TMDB.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import * as s from '../../src/lib/server/db/schema';
import {
	collectionId,
	collectionName,
	collectionSlug,
	coveredBy,
	findCollections,
	getCollection,
	loadHub,
	partsOf,
	searchHub
} from '../../src/lib/server/franchise/collections';
import { filmCollection } from '../../src/lib/server/franchise/for-film';
import { FEATURED_FRANCHISES, PROMINENT } from '../../src/lib/server/franchise/featured';
import { configureProviders } from '../../src/lib/server/providers';
import { addFilm } from '../catalog/seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(async () => {
	configureProviders({ tmdb: false });
	await close();
});
beforeEach(() => configureProviders({ tmdb: true }));

const UNIVERSE = 'star-wars'; // one shown under its stored name
const film = async (n: number, votes: number, over = {}) => {
	await addFilm(db, `F${n}`, { titleOriginal: `Film ${n}`, tmdbId: n, year: 2000 + n, ...over });
	await db.insert(s.filmTmdb).values({ filmId: `F${n}`, tmdbId: n, voteCount: votes });
};
for (const n of [1, 2, 3, 4, 5, 6, 7]) await film(n, 1000);
await film(11, 50);
await film(12, 50);
await film(21, 9000);
await film(22, 9000);
await film(23, 9000, { tier: 'C' });
await film(31, 10, { tier: 'C' });
await film(32, 10);
await db.insert(s.franchises).values({
	slug: UNIVERSE,
	name: 'Big Universe',
	kind: 'universe',
	description: 'd'
});
await db.insert(s.franchiseEntries).values(
	[1, 2, 3, 4, 5, 6, 7].map((n) => ({
		franchiseSlug: UNIVERSE,
		position: n,
		title: `Film ${n}`,
		type: 'film',
		filmId: `F${n}`,
		confidence: 'official'
	}))
);
const collection = async (id: number, name: string, parts: [number, string | null, string?][]) => {
	await db.insert(s.collections).values({ id, name, posterPath: `/c${id}.jpg` });
	await db.insert(s.collectionMembers).values(
		parts.map(([tmdbId, releaseDate, title]) => ({
			collectionId: id,
			tmdbId,
			title: title ?? `Film ${tmdbId}`,
			releaseDate
		}))
	);
};
await collection(
	100,
	'Whole Universe Collection',
	[1, 2, 3, 4, 5].map((n) => [n, '2001-01-01'])
);
await collection(101, 'Solo Hero Collection', [
	[1, '2001-01-01'],
	[2, '2002-01-01']
]);
await collection(102, 'Small Saga Collection', [
	[11, '2011-01-01'],
	[12, '2012-01-01']
]);
await collection(103, 'Famous Saga Collection', [
	[22, '2022-01-01'],
	[21, '2021-01-01'],
	[23, '2023-01-01'],
	[24, '2098-05-01', 'The Next One'],
	[25, null, 'Only A Rumour'],
	[26, '1999-01-01', 'The One We Lack']
]);
await collection(104, 'Hidden Collection', [
	[31, '2001-01-01'],
	[32, '2002-01-01']
]);
const famous = collectionSlug(103, 'Famous Saga Collection');

describe('identity', () => {
	it('keeps the TMDB id in the address and drops the word Collection from the name', () => {
		expect(famous).toBe('famous-saga-103');
		expect(collectionId(famous)).toBe(103);
		expect(collectionId('x-men')).toBeNull();
		expect(collectionName('Saga (Reboot) Collection')).toBe('Saga (Reboot)');
		expect(collectionName('Collection')).toBe('Collection');
	});
	it('puts a collection inside the smallest file that holds all of it', () => {
		const files = new Map([
			['big', new Set(['a', 'b', 'c', 'd', 'e'])],
			['small', new Set(['a', 'b', 'c'])]
		]);
		expect(coveredBy(['a', 'b'], files)).toEqual({ slug: 'small', same: true });
		expect(coveredBy(['d', 'e'], files)).toEqual({ slug: 'big', same: false });
		expect(coveredBy(['a', 'z'], files)).toBeNull();
	});
});

describe('the hub', () => {
	it('ranks collections by audience and leaves out what a file covers or a visitor may not see', async () => {
		const hub = await loadHub(db);
		expect(hub.prominent.map((c) => c.name)).toEqual(['Big Universe']);
		expect(hub.ranked.map((c) => c.name)).toEqual(['Famous Saga', 'Small Saga']);
		expect(hub.ranked[0]).toMatchObject({
			films: 2,
			posterUrl: 'https://image.tmdb.org/t/p/w500/c103.jpg',
			progress: null
		});
	});
	it('features every large card once, from a list that fills its grid', () => {
		expect(new Set(PROMINENT).size).toBe(PROMINENT.length);
		// The banner, two wide cards and rows of three.
		expect((PROMINENT.length - 3) % 3).toBe(0);
		for (const p of PROMINENT) if (typeof p === 'string') expect(FEATURED_FRANCHISES).toContain(p);
	});
	it('finds a part of a universe by name, but not the same thing twice', async () => {
		const hub = await loadHub(db);
		expect(searchHub(hub, 'solo').map((c) => c.name)).toEqual(['Solo Hero']);
		expect(searchHub(hub, 'universe').map((c) => c.name)).toEqual(['Big Universe']);
		expect(searchHub(hub, '%')).toEqual([]);
		expect((await partsOf(db, UNIVERSE)).map((c) => c.name)).toEqual(['Solo Hero']);
	});
	it('counts what the viewer has watched', async () => {
		await db.insert(s.user).values({ id: 'u', name: 'U', email: 'u@example.invalid' });
		await db.insert(s.watchEvents).values([
			{ userId: 'u', filmId: 'F21' },
			{ userId: 'u', filmId: 'F21' }
		]);
		const hub = await loadHub(db, 'u');
		expect(hub.ranked[0].progress).toEqual({ watched: 1, total: 2 });
	});
	it('shows nothing from TMDB while it is off', async () => {
		configureProviders({ tmdb: false });
		expect((await loadHub(db)).ranked).toEqual([]);
		expect(await getCollection(db, famous)).toBeNull();
		expect(await findCollections(db, 'famous')).toEqual([]);
	});
});

describe('one collection', () => {
	it('is in release order with dated upcoming films, without hidden ones or undated rumours', async () => {
		const c = (await getCollection(db, famous, 'u'))!;
		expect(c.entries.map((e) => [e.title, e.type, !!e.film, e.watched])).toEqual([
			['The One We Lack', 'film', false, null],
			['Film 21', 'film', true, true],
			['Film 22', 'film', true, false],
			['The Next One', 'upcoming', false, null]
		]);
		expect(c.entries.every((e) => e.storyOrder === null)).toBe(true);
	});
	it('does not exist when fewer than two of its films may be shown', async () => {
		expect(await getCollection(db, 'hidden-104')).toBeNull();
	});
	it('points back to the universe it is part of, and is what a film outside any file belongs to', async () => {
		expect((await getCollection(db, 'solo-hero-101'))!.related).toMatchObject([
			{ slug: UNIVERSE, direction: 'parent' }
		]);
		expect(await filmCollection(db, 'F21', null)).toMatchObject({
			name: 'Famous Saga',
			href: `/franchises/${famous}`
		});
		expect((await filmCollection(db, 'F1', null))!.name).toBe('Big Universe');
	});
	it('is found by a search, unless a file already is that collection', async () => {
		expect((await findCollections(db, 'saga')).map((h) => h.name).sort()).toEqual([
			'Famous Saga',
			'Small Saga'
		]);
		expect(await findCollections(db, 'whole universe')).toEqual([]);
	});
});
