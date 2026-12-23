import { describe, expect, it } from 'vitest';
import {
	classify,
	segmentMatch,
	ytId,
	type Allowlist,
	type RawTrailerData
} from '../../src/lib/server/ingest/trailers';

describe('ytId', () => {
	it('extracts the 11-char id from watch, short and embed urls', () => {
		expect(ytId('https://www.youtube.com/watch?v=abcdefghijk')).toBe('abcdefghijk');
		expect(ytId('https://youtu.be/abcdefghijk?t=3')).toBe('abcdefghijk');
		expect(ytId('https://www.youtube.com/embed/abc_def-hij')).toBe('abc_def-hij');
	});
	it('returns null for junk', () => {
		expect(ytId(undefined)).toBeNull();
		expect(ytId('https://example.com')).toBeNull();
	});
});

describe('segmentMatch', () => {
	it('rejects a sequel that substring matching would accept', () => {
		expect(segmentMatch('Kimmy Dora and the Temple of Kiyeme Trailer', ['Kimmy Dora'])).toBe(false);
	});
	it('rejects a TV series that substring matching would accept', () => {
		expect(segmentMatch("FPJ's Ang Probinsyano SAF Comeback Trailer", ['Ang Probinsyano'])).toBe(
			false
		);
	});
	it('rejects a homonym that substring matching would accept', () => {
		expect(
			segmentMatch('Michael Jackson: The Verdict | Official Trailer | Netflix', ['Verdict'])
		).toBe(false);
	});
	it('accepts real trailers', () => {
		expect(segmentMatch('Trailer: ENDO by Jade Castro - Cinemalaya 2007 Finalist', ['Endo'])).toBe(
			true
		);
		expect(
			segmentMatch("Meet Carla, Michael, and Daday | 'Anak' | Supercut Teaser", ['Anak'])
		).toBe(true);
		expect(
			segmentMatch('Goyo - Ang Batang Heneral | Trailer 2 | Jerrold Tarog', [
				'Goyo: Ang Batang Heneral'
			])
		).toBe(true);
		expect(
			segmentMatch('Four Sisters and a Wedding Official Trailer | Bea', [
				'Four Sisters and a Wedding'
			])
		).toBe(true);
	});
});

const allow: Allowlist = { official: { UCofficial: 'Studio' } };
const vid = (title: string, channelId: string, channelTitle: string, playable = true) => ({
	title,
	channelId,
	channelTitle,
	playable
});
const raw = (
	v: RawTrailerData['videos'],
	film: Partial<RawTrailerData['films'][0]> = {}
): RawTrailerData => ({
	videos: v,
	films: [{ id: 'f1', title: 'Anak', director: 'Rory Quintos', sourced: [], search: [], ...film }]
});

describe('classify', () => {
	it('official: sourced video from an allowlisted channel', () => {
		const r = classify(
			raw({ a: vid('Anak trailer', 'UCofficial', 'Studio') }, { sourced: ['a'] }),
			allow
		);
		expect(r[0]).toMatchObject({ status: 'official', videoId: 'a' });
	});
	it('official: searched hit needs allowlisted channel and a trailer-like exact title', () => {
		const ok = raw(
			{ s: vid("'Anak' | Official Trailer", 'UCofficial', 'Studio') },
			{ search: ['s'] }
		);
		expect(classify(ok, allow)[0].status).toBe('official');
		const sequel = raw(
			{ s: vid('Anak ng Pasig Trailer', 'UCofficial', 'Studio') },
			{ search: ['s'] }
		);
		expect(classify(sequel, allow)[0].status).toBe('unverified');
	});
	it('filmmaker: channel named after the director or film, not allowlisted', () => {
		const r = classify(
			raw({ a: vid('Anak teaser', 'UCx', 'Rory Quintos') }, { sourced: ['a'] }),
			allow
		);
		expect(r[0]).toMatchObject({ status: 'filmmaker', videoId: 'a' });
	});
	it('unverified: playable sourced video of unknown channel; and unplayable ones do not count', () => {
		const a = classify(raw({ a: vid('Anak trailer', 'UCx', 'Random') }, { sourced: ['a'] }), allow);
		expect(a[0]).toMatchObject({ status: 'unverified', videoId: 'a' });
		const b = classify(
			raw({ a: vid('Anak trailer', 'UCofficial', 'Studio', false) }, { sourced: ['a'] }),
			allow
		);
		expect(b[0]).toMatchObject({ status: 'unverified', videoId: null });
	});
});

describe('segmentMatch hardening (security review)', () => {
	it('compares non-Latin titles instead of treating them as empty', () => {
		expect(segmentMatch('千と千尋の神隠し | Official Trailer', ['千と千尋の神隠し'])).toBe(true);
		expect(segmentMatch('もののけ姫 | Official Trailer', ['千と千尋の神隠し'])).toBe(false);
	});
	it('never matches an empty segment against an empty title', () => {
		expect(segmentMatch('!!! | ???', ['***'])).toBe(false);
		expect(segmentMatch('Official Trailer', ['...'])).toBe(false);
	});
});
