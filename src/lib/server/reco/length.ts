// "Shorter", "longer", "fewer episodes": a comparison, read from the words and worked out against titles whose length is known.
// A film is measured by its running time; a show by its episodes, its seasons and the hours they add up to. The length of one
// episode is compared only when the request is about episodes. Pure: no film data lives here.
import type { MediaKind } from '../../types';

export interface Comparison {
	dir: 'shorter' | 'longer';
	by: 'total' | 'seasons' | 'episodes' | 'episode';
}
/** `runtime` is one episode for a show. Null or 0: not known. */
export interface Length {
	kind: MediaKind;
	runtime: number | null;
	seasons: number | null;
	episodes: number | null;
}
export interface LengthLimits {
	minRuntime?: number;
	maxRuntime?: number;
	minSeasons?: number;
	maxSeasons?: number;
	minEpisodes?: number;
	maxEpisodes?: number;
	/** Minutes for the whole show: episodes times the length of one. */
	minTotal?: number;
	maxTotal?: number;
}

const UNIT = String.raw`(?:minutes?|mins?|hours?|hrs?|episodes?|eps?|seasons?)\b`;
/** "Shorter than 2 hours" states a length of its own: medium.ts and parse.ts read those. */
const STATED = new RegExp(
	String.raw`\b(?:(?:nothing|not|no|never)(?: any)? )?(?:shorter|longer|fewer|less|more) than (?:\S+ ){1,2}${UNIT}`,
	'gi'
);
const SHORTER =
	/\b(?:shorter|briefer|less long|not (?:as|so|that) long|(?:not|nothing|no) longer than|mas (?:maikli|maiksi)(?:ng)?)\b/i;
const LONGER = /(?<!\b(?:no|not|nothing|any) )\blonger\b|\bmas mahaba(?:ng)?\b/i;

export function readComparison(raw: string): Comparison | null {
	const t = raw.replace(STATED, ' ');
	const count = /\b(fewer|less|more) (episode|season)s?\b/i.exec(t);
	if (count)
		return {
			dir: count[1].toLowerCase() === 'more' ? 'longer' : 'shorter',
			by: count[2].toLowerCase() === 'season' ? 'seasons' : 'episodes'
		};
	const dir = SHORTER.test(t) ? 'shorter' : LONGER.test(t) ? 'longer' : null;
	if (!dir) return null;
	return { dir, by: /\b(?:shorter|longer) episodes?\b/i.test(t) ? 'episode' : 'total' };
}

/** Below or above by at least this share: a show with one episode fewer is not what "shorter" asks for. */
const LESS = 0.75;
const MORE = 1.25;
/** Running times vary far less than runs of a show do. */
const LESS_TIME = 0.9;
const MORE_TIME = 1.1;

const middle = (n: number[]) => n.sort((a, b) => a - b)[Math.floor((n.length - 1) / 2)];

/**
 * The limits a comparison sets. `than` holds the title named, or the titles last shown: films are then held to the shortest
 * (or longest) of them, shows to the middle one, because one miniseries among them would leave nothing shorter.
 * Null when no title of this kind has a known length: the caller says so instead of guessing.
 */
export function limitsFrom(c: Comparison, than: Length[], kind: MediaKind): LengthLimits | null {
	const shorter = c.dir === 'shorter';
	const same = than.filter((l) => l.kind === kind);
	const known = (k: 'runtime' | 'seasons' | 'episodes') =>
		same.flatMap((l) => (l[k] ? [l[k]] : []));
	const times = known('runtime');
	if (kind === 'film' || c.by === 'episode') {
		if (!times.length) return null;
		return shorter
			? { maxRuntime: Math.floor(Math.min(...times) * LESS_TIME) }
			: { minRuntime: Math.ceil(Math.max(...times) * MORE_TIME) };
	}
	const [episodes, seasons] = [middle(known('episodes')), middle(known('seasons'))];
	// Fewer than one season is no request at all: the episodes decide.
	if (c.by === 'seasons' && seasons && (!shorter || seasons > 1))
		return shorter ? { maxSeasons: seasons - 1 } : { minSeasons: seasons + 1 };
	if (!episodes) return null;
	if (c.by !== 'total')
		return shorter ? { maxEpisodes: Math.max(1, episodes - 1) } : { minEpisodes: episodes + 1 };
	const total = middle(
		same.flatMap((l) => (l.runtime && l.episodes ? [l.runtime * l.episodes] : []))
	);
	return shorter
		? {
				maxEpisodes: Math.max(1, Math.floor(episodes * LESS)),
				...(seasons ? { maxSeasons: seasons } : {}),
				...(total ? { maxTotal: Math.floor(total * LESS) } : {})
			}
		: {
				minEpisodes: Math.ceil(episodes * MORE),
				...(total ? { minTotal: Math.ceil(total * MORE) } : {})
			};
}

/** What the comparison rests on, in words: "Breaking Bad has 62 episodes, so each of these has at most 46." */
export function explainLimits(title: string, l: Length, limits: LengthLimits): string | null {
	const n = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
	const film = l.kind === 'film';
	const say = (have: string, bound: string) =>
		`${title} ${have}, so each of these ${film ? 'runs' : 'has'} ${bound}.`;
	const { maxEpisodes, minEpisodes, maxSeasons, minSeasons, maxRuntime, minRuntime } = limits;
	const episodes = maxEpisodes ?? minEpisodes;
	if (episodes && l.episodes)
		return say(
			`has ${n(l.episodes, 'episode')}`,
			`${maxEpisodes ? 'at most' : 'at least'} ${episodes}`
		);
	const seasons = maxSeasons ?? minSeasons;
	if (seasons && l.seasons)
		return say(
			`has ${n(l.seasons, 'season')}`,
			`${maxSeasons ? 'at most' : 'at least'} ${seasons}`
		);
	const time = maxRuntime ?? minRuntime;
	if (time && l.runtime)
		return say(
			film ? `runs ${n(l.runtime, 'minute')}` : `has episodes of about ${n(l.runtime, 'minute')}`,
			`${film ? '' : 'episodes of '}${maxRuntime ? 'at most' : 'at least'} ${n(time, 'minute')}`
		);
	return null;
}
