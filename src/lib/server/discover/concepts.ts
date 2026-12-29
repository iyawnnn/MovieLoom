// Evidence concepts: "plot twist", "psychological thriller", "time travel", "feel-good", "supernatural", "violent", "recent".
// One definition is shared by the home categories and the film assistant, so a shelf titled "Movies with great plot twists"
// and a request for "movies with a great twist" mean the same thing. Every rule is evidence the data carries (TMDB keywords
// and genres, the US age rating, release dates, audience size). No title or film id appears anywhere in this file.
// Evidence comes from film_tmdb, so with TMDB switched off a wanted concept matches nothing (honestly: no evidence) and
// the older lead-text exclusions in ai/retrieve.ts still apply.
import { sql, type SQL } from 'drizzle-orm';
import { voteFloor } from '../catalog/quality';
import { whenTmdb } from '../providers';
import { TWIST_LIST } from '../policy/twists';

/** Age ratings of PG-13 or below, and their equivalents. Korea's 15 is not one: it covers films the US rates R. */
const GENTLE = sql.raw(
	[
		'G',
		'PG',
		'PG-13',
		'TV-Y',
		'TV-Y7',
		'TV-Y7-FV',
		'TV-G',
		'TV-PG',
		'TV-14',
		'KR-ALL',
		'KR-7',
		'KR-12'
	]
		.map((c) => `'${c}'`)
		.join(',')
);

/** `exists` over the film's TMDB keywords. `re` is a Postgres regex (case-insensitive). */
const keyword = (re: string): SQL =>
	sql`${whenTmdb(
		() =>
			sql`exists (select 1 from film_tmdb t, unnest(t.keywords) k where t.film_id = films.id and k ~* ${re})`,
		() => sql`false`
	)}`;

/** At least `n` of the film's TMDB keywords match `re`: one stray tag ("obsession") is not evidence of a theme, several are. */
const keywords = (re: string, n: number): SQL =>
	sql`${whenTmdb(
		() =>
			sql`(select count(*) from film_tmdb t, unnest(t.keywords) k where t.film_id = films.id and k ~* ${re}) >= ${n}`,
		() => sql`false`
	)}`;

/**
 * The film has this genre. Wikidata's genre labels are crowd-sourced and over-inclusive (a war drama carries "horror film" and
 * "psychological thriller film"), TMDB's genres are a short curated list, so once TMDB has described a film its genres decide;
 * the labels (or `otherwise`) answer only for films TMDB has no genres for.
 */
export const tmdbGenreOr = (tmdbName: string, otherwise: SQL): SQL =>
	sql`${whenTmdb(
		() =>
			sql`(case when exists (select 1 from film_tmdb t where t.film_id = films.id and cardinality(t.genres) > 0) then exists (select 1 from film_tmdb t where t.film_id = films.id and ${tmdbName} = any(t.genres)) else ${otherwise} end)`,
		() => otherwise
	)}`;

export const hasGenre = (tmdbName: string, labelStem: string): SQL =>
	tmdbGenreOr(
		tmdbName,
		sql`exists (select 1 from unnest(films.genres) g where g ilike ${'%' + labelStem + '%'})`
	);

/** TMDB lists a film's genres by prominence: the position (1-based) of a genre, or null. Only meaningful once TMDB described the film. */
const genreRank = (name: string): SQL =>
	sql`(select array_position(t.genres, ${name}) from film_tmdb t where t.film_id = films.id)`;

/** The request keys whose meaning is one of TMDB's genre names. */
export const TMDB_GENRE: Record<string, string> = {
	action: 'Action',
	adventure: 'Adventure',
	animated: 'Animation',
	comedy: 'Comedy',
	crime: 'Crime',
	documentary: 'Documentary',
	drama: 'Drama',
	family: 'Family',
	fantasy: 'Fantasy',
	historical: 'History',
	horror: 'Horror',
	musical: 'Music',
	mystery: 'Mystery',
	romance: 'Romance',
	'science fiction': 'Science Fiction',
	thriller: 'Thriller',
	war: 'War',
	western: 'Western'
};

const anyGenre = (pairs: [string, string][]): SQL =>
	sql`(${sql.join(
		pairs.map(([n, l]) => hasGenre(n, l)),
		sql` or `
	)})`;

/** TMDB has described this film at all: silence is not evidence that something is absent. */
export const described = sql`${whenTmdb(
	() =>
		sql`exists (select 1 from film_tmdb t where t.film_id = films.id and cardinality(t.keywords) >= 3)`,
	() => sql`false`
)}`;

/** How many different kinds of mind-bending theme the film's TMDB keywords show (0 to 5): how it is told, reality, identity, time, memory. */
const MIND_GROUPS = [
	'unreliable narrator|non-?linear|fragmented narrative|twist ending|plot twist|twist reveal',
	'dream (sequence|world)|dreamlike|lucid dream|recurring dream|surreal\\w*|hallucinat\\w*|simulat\\w*|virtual reality|alternate (reality|dimension|universe|timeline)|parallel (world|universe|lives)|multiverse|reality',
	'split personality|dissociat\\w*|multiple personalit\\w*|identity crisis|mind (game|control|transfer|manipulation|uploading)|schizophreni\\w*',
	'time loop|time paradox|time travel',
	'amnesia|memory loss|false memor\\w*|implanted memor\\w*|repressed memor\\w*|suppressed memor\\w*'
];
const mindKinds = (): SQL =>
	sql`${whenTmdb(
		() =>
			sql`(${sql.join(
				MIND_GROUPS.map(
					(g) =>
						sql`(case when exists (select 1 from film_tmdb t, unnest(t.keywords) k where t.film_id = films.id and k ~* ${'\\m(' + g + ')'}) then 1 else 0 end)`
				),
				sql` + `
			)})`,
		() => sql`0`
	)}`;
/** The theme count as a ranking value. */
export const mindKindsScore = mindKinds;

/** Rated PG-13 or below (an unrated film is not a pass). */
const gentle = (): SQL =>
	sql`${whenTmdb(
		() =>
			sql`exists (select 1 from film_tmdb t where t.film_id = films.id and t.certification in (${GENTLE}))`,
		() => sql`false`
	)}`;

const SUPERNATURAL =
	'\\m(supernatural|ghosts?|haunt\\w*|demon\\w*|possess\\w*|paranormal|vampires?|zombies?|witch\\w*|curses?|cursed|occult|exorcis\\w*|spirits?|devil|satan\\w*|werewol\\w*|undead|poltergeist|ghoul\\w*|monsters?|sorcer\\w*|black magic|evil force|reincarnat\\w*)';
/** TMDB says nothing supernatural about the film: no such keyword, no such word in its overview. True when TMDB has no row. */
export const notSupernatural = (): SQL =>
	sql`${whenTmdb(
		() =>
			sql`not exists (select 1 from film_tmdb t where t.film_id = films.id and (t.overview ~* ${SUPERNATURAL_TEXT} or exists (select 1 from unnest(t.keywords) k where k ~* ${SUPERNATURAL})))`,
		() => sql`true`
	)}`;

const SUPERNATURAL_TEXT =
	'\\m(ghosts?|haunt\\w*|demon\\w*|possess\\w*|supernatural|paranormal|vampires?|zombies?|witch\\w*|cursed?|exorcis\\w*|undead|werewol\\w*|devil|satan\\w*)';
const VIOLENCE =
	'\\m(gore|violen\\w*|slasher|torture|massacre|brutal\\w*|splatter\\w*|serial killer|bloodbath|shootout|war crimes?|mass murder|mass shooting|genocide|execution|body horror)';

/** A crime story about a real case, by its tags and labels. Crime alone is a genre, and a true story alone is not a crime. */
export const trueCrime = (): SQL =>
	sql`(${hasGenre('Crime', 'crime')} and (${keyword('true (crime|story)|real (person|event)|biograph|memoir|docudrama')} or exists (select 1 from unnest(films.genres) g where g ~* 'biograph|docudrama')))`;

export interface Concept {
	id: string;
	label: string;
	/** Words in a request that name it (matched on lower-cased text). */
	phrases: RegExp;
	/** The film has evidence for it. */
	has: () => SQL;
	/** What the evidence is, in words, for the answer to quote. */
	basis: string;
}

export const CONCEPTS: Record<string, Concept> = {
	plot_twist: {
		id: 'plot_twist',
		label: 'plot twists',
		phrases:
			/\b(?:plot[- ]?twists?|twist(?:s| endings?)?|surprise endings?|shocking endings?|mind[- ]?blowing endings?|unexpected endings?|story flips|flips? (?:on its head|at the end|in the last)|big reveals?|rug[- ]?pull)\b/,
		// A TMDB tag, or the reviewed list (data/twists.csv): few films carry the tag.
		has: () =>
			sql`(${keyword('\\m(plot twists?|twist ending|twist reveal|surprise ending|twist)\\M')} or exists (select 1 from discover_list d where d.list = ${TWIST_LIST} and d.film_id = films.id))`,
		basis: 'known for a plot twist, by TMDB tags or Wikipedia'
	},
	psychological_thriller: {
		id: 'psychological_thriller',
		label: 'psychological thrillers',
		phrases: /\bpsychological(?:\s+(?:thrillers?|suspense|dramas?|horror))?\b/,
		// The genre's own tags count outright. Softer signals (paranoia, delusion, mental illness) count only for a
		// thriller with nothing supernatural or science-fiction about it, or A Quiet Place is a "psychological thriller".
		has: () =>
			sql`(${anyGenre([['Thriller', 'thriller']])} and (${keyword('\\m(psycholog\\w*|mind games?|unreliable narrator|mind control|gaslight\\w*|dissociat\\w*|multiple personalit\\w*)')} or (${keywords('\\m(paranoi\\w*|delusion\\w*|hallucinat\\w*|insanity|madness|mental (illness|breakdown|institution|hospital)|amnesia|obsession)', 2)} and not ${keyword(SUPERNATURAL)} and not ${anyGenre(
				[
					['Science Fiction', 'science fiction'],
					['Horror', 'horror'],
					['Fantasy', 'fantasy']
				]
			)})))`,
		basis:
			'a thriller tagged psychological, or tagged with several themes of paranoia, delusion or mental illness and nothing supernatural'
	},
	// A twist tag alone is a spoiler-shaped label, not a mind-bending film. This needs two different kinds of evidence (the way the
	// story is told, the nature of reality, identity, time, memory) in a genre that can carry them, and an audience that rated it.
	mind_bending: {
		id: 'mind_bending',
		label: 'mind-bending films',
		phrases:
			/\bmind[- ]?(?:bending|benders?|bogglin\w*|warp\w*)\b|\bhead[- ]?scratch\w*|\breality[- ]?bending\b|\btrippy\b|\bconfusing (?:plots?|timelines?)\b|\btwisty\b|\bmess(?:es|ing)? with (?:your|my|the) (?:head|mind|sense of reality|perception)\b|\b(?:can'?t|cannot) tell what'?s real\b|\bpuzzle[- ]?box\b|\bsense of reality\b/,
		has: () =>
			sql`(${mindKinds()} >= 2 and ${anyGenre([
				['Thriller', 'thriller'],
				['Mystery', 'mystery'],
				['Science Fiction', 'science fiction'],
				['Fantasy', 'fantasy'],
				['Drama', 'drama']
			])} and not ${anyGenre([
				['Family', 'family'],
				['Animation', 'animat'],
				['Comedy', 'comedy'],
				['Documentary', 'documentary']
			])} and not ${keyword('superhero')})`,
		basis:
			'tagged with more than one mind-bending theme on TMDB (such as an unreliable narrator, shifting reality, identity, time or memory)'
	},
	romcom: {
		id: 'romcom',
		label: 'romantic comedies',
		phrases: /\brom[- ]?coms?\b|\bromantic comed(?:y|ies)\b/,
		// Comedy and romance are the film's first genres (TMDB lists them by prominence), so a drama with a comic subplot is not one.
		has: () =>
			sql`${whenTmdb(
				() =>
					sql`(case when exists (select 1 from film_tmdb t where t.film_id = films.id and cardinality(t.genres) > 0) then (coalesce(${genreRank('Comedy')}, 9) <= 3 and coalesce(${genreRank('Romance')}, 9) <= 3 and (select t.genres[1] from film_tmdb t where t.film_id = films.id) in ('Comedy', 'Romance') and ${genreRank('Animation')} is null) else (${hasGenre('Comedy', 'comedy')} and ${hasGenre('Romance', 'romance')} and not ${hasGenre('Animation', 'animat')}) end)`,
				() =>
					sql`(${hasGenre('Comedy', 'comedy')} and ${hasGenre('Romance', 'romance')} and not ${hasGenre('Animation', 'animat')})`
			)}`,
		basis: 'comedy and romance are its main genres on TMDB'
	},
	comfort: {
		id: 'comfort',
		label: 'comfort movies',
		phrases:
			/\bcomfort(?:ing)?(?: (?:movies?|films?|watch(?:es)?))?\b|\bcozy\b|\bcosy\b|\bpick[- ]me[- ]up\b/,
		// A mood, so several kinds of evidence: a warm genre, an age rating a family could watch, no dark genre, a lot of people who
		// liked it, and either mood tags or a family/animated film.
		has: () =>
			sql`(${anyGenre([
				['Comedy', 'comedy'],
				['Family', 'family'],
				['Animation', 'animat'],
				['Romance', 'romance'],
				['Music', 'music'],
				['Adventure', 'adventure']
			])} and not ${anyGenre([
				['Horror', 'horror'],
				['Thriller', 'thriller'],
				['Crime', 'crime'],
				['War', 'war film'],
				['Mystery', 'mystery'],
				['Documentary', 'documentary']
			])} and ${gentle()} and ${wellRated(1500, 7)} and (${anyGenre([
				['Family', 'family'],
				['Animation', 'animat']
			])} or ${keyword('feel-?good|heartwarming|uplifting|wholesome|lighthearted|comforting|friendship|christmas|holiday|nostalgi\\w*|coming of age|road trip|dog|cat|found family')}))`,
		basis:
			'a warm genre rated PG-13 or below, well liked by thousands of viewers, with no thriller, horror, crime or war elements'
	},
	beyond_reality: {
		id: 'beyond_reality',
		label: 'films beyond reality',
		phrases: /^$/,
		has: () =>
			sql`(${anyGenre([
				['Science Fiction', 'science fiction'],
				['Fantasy', 'fantasy']
			])} and ${wellRated(2500, 7)})`,
		basis: 'science fiction or fantasy that thousands of viewers rated 7 or higher on TMDB'
	},
	time_travel: {
		id: 'time_travel',
		label: 'time travel',
		phrases: /\btime[- ]?(?:travel\w*|loops?|machines?)\b/,
		has: () =>
			sql`(${keyword('time (travel|loop|machine|paradox)|alternate timeline|time warp')} or exists (select 1 from unnest(films.genres) g where g ilike '%time travel%'))`,
		basis: 'tagged time travel or time loop on TMDB'
	},
	feel_good: {
		id: 'feel_good',
		label: 'feel-good films',
		phrases:
			/\bfeel[- ]?good\b|\bheart[- ]?warming\b|\buplifting\b|\bwholesome\b|\blight[- ]?hearted\b/,
		has: () =>
			sql`(${keyword('feel-?good|heartwarming|uplifting|wholesome|lighthearted|cheerful|optimis')} and ${anyGenre(
				[
					['Comedy', 'comedy'],
					['Family', 'family'],
					['Animation', 'animat'],
					['Romance', 'romance'],
					['Music', 'music'],
					['Drama', 'drama']
				]
			)} and not ${anyGenre([
				['Horror', 'horror'],
				['Thriller', 'thriller'],
				['Crime', 'crime'],
				['War', 'war film']
			])})`,
		basis:
			'tagged feel-good, heartwarming or uplifting, and not a thriller, horror, crime or war film'
	},
	non_supernatural_horror: {
		id: 'non_supernatural_horror',
		label: 'horror without supernatural elements',
		phrases: /^$/, // reached through the exclusion "no supernatural" on a horror request, not by its own words
		has: () =>
			// CASE keeps the cheap genre test ahead of the text searches, which are slow on every film.
			sql`(case when ${anyGenre([['Horror', 'horror']])} then (${described} and not ${anyGenre([
				['Fantasy', 'fantasy'],
				['Animation', 'animat'],
				['Family', 'family'],
				['Comedy', 'comedy'],
				['Science Fiction', 'science fiction']
			])} and not ${keyword(SUPERNATURAL + '|time (loop|travel)|immortal\\w*|magic\\w*|fantasy')} and not ${keyword(SUPERNATURAL)} and not exists (select 1 from film_tmdb t where t.film_id = films.id and t.overview ~* ${SUPERNATURAL_TEXT})) else false end)`,
		basis: 'horror with TMDB keywords and a plot summary that mention nothing supernatural'
	}
};

// ---- release windows and audience bars -------------------------------------------------------------------------------

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Release windows by the film's release date (films.release_date, text yyyy-mm-dd). `now` is a parameter for tests. */
export const RELEASE = {
	/** Out within the last six months. */
	new: (now = new Date()): SQL =>
		sql`films.release_date between ${iso(new Date(+now - 183 * DAY))} and ${iso(now)}`,
	/** Out within the last three years. */
	recent: (now = new Date()): SQL =>
		sql`films.release_date between ${iso(new Date(+now - 3 * 365 * DAY))} and ${iso(now)}`,
	/** Out within the last `years` years. */
	since: (years: number, now = new Date()): SQL =>
		sql`films.release_date between ${iso(new Date(+now - years * 365 * DAY))} and ${iso(now)}`,
	/** Not out yet. */
	upcoming: (now = new Date()): SQL => sql`films.release_date > ${iso(now)}`
};

/** A film enough people have rated to trust its score. */
export const wellRated = (minVotes = 1000, minScore = 7): SQL =>
	sql`${whenTmdb(
		() =>
			sql`exists (select 1 from film_tmdb t where t.film_id = films.id and t.vote_count >= ${voteFloor(minVotes)} and t.vote_average >= ${minScore})`,
		() => sql`false`
	)}`;

/**
 * "Less violent", by evidence: a US rating of PG-13 or below, and no violence-related TMDB keyword. An unrated film is
 * not a pass. Say exactly this, never "gentle" or "safe".
 */
export const MILDER_BASIS = 'rated PG-13 or below with no violence-related tags on TMDB';
export const milder = (): SQL =>
	sql`${whenTmdb(
		() =>
			sql`exists (select 1 from film_tmdb t where t.film_id = films.id and t.certification in (${GENTLE})) and not ${keyword(VIOLENCE)} and not ${anyGenre(
				[
					['Horror', 'horror'],
					['War', 'war film']
				]
			)}`,
		() => sql`false`
	)}`;
