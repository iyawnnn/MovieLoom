// Pure trailer helpers ported from the lab's trailers2.mjs. No I/O: the channel allowlist is an argument.

export type Allowlist = { official: Record<string, string> };

export type Video = { title: string; channelId: string; channelTitle: string; playable: boolean };

export type RawFilm = {
	id: string;
	title: string;
	altTitles?: string[];
	director?: string;
	/** Video IDs from ID-matched sources (Trakt record, Wikidata P1651). */
	sourced: string[];
	/** Video IDs from a capped YouTube search. */
	search?: string[];
};

/** `videos[id]` is null when YouTube did not return the video (deleted or private). */
export type RawTrailerData = { films: RawFilm[]; videos: Record<string, Video | null> };

export type TrailerStatus = 'official' | 'filmmaker' | 'unverified';
export type TrailerResult = {
	id: string;
	status: TrailerStatus;
	videoId: string | null;
	channel: string | null;
	videoTitle: string | null;
};

const norm = (s: string) =>
	s
		.normalize('NFD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N} ]+/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();

export const ytId = (u: string | null | undefined): string | null =>
	String(u ?? '').match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/)?.[1] ?? null;

// Substring matching accepted a sequel, a TV series and a homonym; a segment must EQUAL the title instead.
const STOP = new Set([
	'official',
	'trailer',
	'teaser',
	'full',
	'movie',
	'film',
	'hd',
	'digitally',
	'restored',
	'remastered',
	'supercut',
	'final',
	'new',
	'trailers',
	'teasers'
]);

export function segmentMatch(videoTitle: string, titles: string[]): boolean {
	const clean = (seg: string) =>
		norm(seg.replace(/\[[^\]]*\]|\([^)]*\)|#\S+/g, ' ').replace(/\bby\b.*$/i, ' '))
			.split(' ')
			.filter((w) => w && !STOP.has(w) && !/^(19|20)\d\d$/.test(w) && !/^\d$/.test(w))
			.join(' ');
	const segs = videoTitle.split('|').flatMap((x) => [x, ...x.split(/\s[-–]\s|:\s/)]);
	const want = new Set(titles.map(norm).filter(Boolean));
	return segs.some((seg) => {
		const c = clean(seg);
		return !!c && want.has(c); // an empty segment must not match an empty title
	});
}

export function classify(raw: RawTrailerData, allow: Allowlist): TrailerResult[] {
	const playable = (id: string) => !!raw.videos[id]?.playable;
	const official = (id: string) => !!raw.videos[id] && raw.videos[id].channelId in allow.official;
	return raw.films.map((f) => {
		const titles = [f.title, ...(f.altTitles ?? [])];
		const looksLike = (id: string) => {
			const v = raw.videos[id];
			return !!v && /trailer|teaser/i.test(v.title) && segmentMatch(v.title, titles);
		};
		// Filmmaker-owned: channel name equals the director or the film title. Weaker than the allowlist, spoofable.
		const ownedBy = (id: string) => {
			const c = norm(raw.videos[id]?.channelTitle ?? '');
			return (
				!!c &&
				(c === norm(f.director ?? '') ||
					titles.some(
						(t) => c.replace(/ ?(the )?movie$/, '') === norm(t).replace(/ /g, '') || c === norm(t)
					))
			);
		};
		const sourced = [...new Set(f.sourced)];
		const official1 = sourced.find((id) => playable(id) && official(id));
		const searched = (f.search ?? []).find((id) => playable(id) && official(id) && looksLike(id));
		// A channel name alone is spoofable, so the video title must also read as a trailer for this film.
		const own = sourced.find((id) => playable(id) && ownedBy(id) && looksLike(id));
		const any = sourced.find(playable);
		const [status, videoId]: [TrailerStatus, string | null] = official1
			? ['official', official1]
			: searched
				? ['official', searched]
				: own
					? ['filmmaker', own]
					: ['unverified', any ?? null];
		const v = videoId ? raw.videos[videoId] : null;
		return {
			id: f.id,
			status,
			videoId,
			channel: v?.channelTitle ?? null,
			videoTitle: v?.title ?? null
		};
	});
}
