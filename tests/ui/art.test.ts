import { expect, it } from 'vitest';
import { artFallback, artSize, artSrcset } from '../../src/lib/art';
import { pickArtwork } from '../../src/lib/server/enrich/tmdb-run';

const T = 'https://image.tmdb.org/t/p/w1280/b.jpg';

it('sizes only TMDB images, and falls back to our own copy only from them', () => {
	expect(artSize(T, 300)).toBe('https://image.tmdb.org/t/p/w300/b.jpg');
	expect(artSize('/art/Q1/backdrop', 300)).toBe('/art/Q1/backdrop');
	expect(artSrcset(T, 'backdrop')).toContain('/w780/b.jpg 780w');
	expect(artSrcset('/art/Q1/backdrop', 'backdrop')).toBeUndefined();
	expect(artFallback(T, 'Q1', 'backdrop')).toBe('/art/Q1/backdrop');
	expect(artFallback('/art/Q1/backdrop', 'Q1', 'backdrop')).toBeNull();
	expect(artFallback(T, undefined, 'backdrop')).toBeNull();
});

it('prefers English posters and wordless stills, and never a foreign-language one over the primary image', () => {
	const img = (file_path: string, iso_639_1: string | null, vote_average = 5, vote_count = 10) => ({
		file_path,
		iso_639_1,
		vote_average,
		vote_count,
		width: 1920,
		height: 1080
	});
	const art = pickArtwork(
		{
			posters: [img('/ko.jpg', 'ko', 9), img('/en.jpg', 'en', 8), img('/lone.jpg', 'en', 10, 1)],
			backdrops: [img('/title.jpg', 'en', 8), img('/plain.jpg', null, 5)],
			logos: [img('/logo.svg', 'en', 9), img('/logo.png', 'en', 5)]
		},
		{ poster_path: '/main.jpg', backdrop_path: '/main-b.jpg' }
	);
	expect(art).toMatchObject({
		poster: '/en.jpg',
		backdrop: '/plain.jpg',
		card: '/title.jpg',
		logo: '/logo.png'
	});
	expect(pickArtwork(undefined, { poster_path: '/main.jpg', backdrop_path: '/m.jpg' })).toEqual({
		poster: '/main.jpg',
		backdrop: '/m.jpg',
		card: null,
		logo: null
	});
});
