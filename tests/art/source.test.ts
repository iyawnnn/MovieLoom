import { describe, expect, it } from 'vitest';
import { artPath, parseArtSource } from '../../src/lib/server/art/source';

describe('parseArtSource', () => {
	it.each([
		'https://image.tmdb.org/t/p/w500/abc123_X-y.jpg',
		'https://media.trakt.tv/movies/55761/medium/poster.webp',
		'https://walter-r2.trakt.tv/images/movies/000/012/601/posters/thumb/e0d9dd35c5.jpg.webp'
	])('accepts %s', (u) => expect(parseArtSource(u)?.href).toBe(u));
	it.each([
		null,
		'',
		'not a url',
		'https://image.tmdb.org.evil.example/t/p/w500/a.jpg',
		'https://image.tmdb.org/t/p/w500/a.jpg?api_key=x',
		'http://image.tmdb.org/t/p/w500/a.jpg',
		'https://www.themoviedb.org/t/p/w500/a.jpg',
		'http://media.trakt.tv/a.webp',
		'https://trakt.tv/a.webp',
		'https://cdn.trakt.tv/a.webp',
		'https://media.trakt.tv.evil.example/a.webp',
		'https://evil.example/media.trakt.tv/a.webp',
		'https://user:pw@media.trakt.tv/a.webp',
		'https://media.trakt.tv:8443/a.webp',
		'https://media.trakt.tv/a.webp?x=1',
		'https://media.trakt.tv/a.webp#f',
		'https://media.trakt.tv/a b.webp',
		'https://127.0.0.1/a.webp',
		'file:///etc/passwd',
		'javascript:alert(1)'
	])('refuses %s', (u) => expect(parseArtSource(u)).toBeNull());
});

it('builds a same-origin path with the colon of a local id escaped', () => {
	expect(artPath('Q238211', 'poster')).toBe('/art/Q238211/poster');
	expect(artPath('ml:some-film', 'backdrop')).toBe('/art/ml%3Asome-film/backdrop');
});
