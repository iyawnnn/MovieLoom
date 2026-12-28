import { describe, expect, it } from 'vitest';
import { limitsFrom, readComparison, type Length } from '../../src/lib/server/reco/length';
import { titleSpans } from '../../src/lib/server/reco/reference';

describe('readComparison', () => {
	it.each([
		['but shorter', 'shorter', 'total'],
		['not as long', 'shorter', 'total'],
		['nothing longer than', 'shorter', 'total'],
		['mas maikli', 'shorter', 'total'],
		['mas mahaba', 'longer', 'total'],
		['with fewer episodes', 'shorter', 'episodes'],
		['with more seasons', 'longer', 'seasons'],
		['with shorter episodes', 'shorter', 'episode']
	])('%s', (text, dir, by) => expect(readComparison(text)).toEqual({ dir, by }));
	it.each(['shorter than 2 hours', 'nothing longer than 100 minutes', 'no longer on air', 'more'])(
		'"%s" compares nothing',
		(text) => expect(readComparison(text)).toBeNull()
	);
	it('a title may follow "shorter than", a length may not', () => {
		expect(titleSpans('shows shorter than Glass Desert').map((s) => s.key)).toContain(
			'glass desert'
		);
		expect(titleSpans('a movie shorter than 90 minutes')).toEqual([]);
	});
});

describe('limitsFrom', () => {
	const show = (seasons: number, episodes: number, runtime: number | null): Length => ({
		kind: 'show',
		seasons,
		episodes,
		runtime
	});
	const shorter = { dir: 'shorter', by: 'total' } as const;
	it('holds several shows to the middle one, so a miniseries among them does not decide', () => {
		const than = [show(1, 6, 50), show(3, 40, 50), show(5, 62, 50)];
		expect(limitsFrom(shorter, than, 'show')).toEqual({
			maxEpisodes: 30,
			maxSeasons: 3,
			maxTotal: 1500
		});
	});
	it('never asks for fewer than one season, and does without an unknown length', () => {
		expect(limitsFrom({ dir: 'shorter', by: 'seasons' }, [show(1, 10, 50)], 'show')).toEqual({
			maxEpisodes: 9
		});
		expect(limitsFrom(shorter, [show(2, 20, null)], 'show')).toEqual({
			maxEpisodes: 15,
			maxSeasons: 2
		});
		expect(limitsFrom(shorter, [show(0, 0, null)], 'show')).toBeNull();
		expect(limitsFrom(shorter, [show(5, 62, 48)], 'film')).toBeNull();
	});
});
