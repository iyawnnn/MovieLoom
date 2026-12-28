// Domain schema. Better Auth tables live in auth.schema.ts (generated: pnpm auth:schema).
// Every film fact records where it came from in `src` (field -> source + date).
import { sql } from 'drizzle-orm';
import {
	boolean,
	check,
	date,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	pgView,
	primaryKey,
	real,
	serial,
	smallint,
	text,
	timestamp,
	uniqueIndex
} from 'drizzle-orm/pg-core';
import { user } from './auth.schema';

export * from './auth.schema';

export const tierEnum = pgEnum('tier', ['A', 'B', 'C']);
export const matchStatusEnum = pgEnum('match_status', ['verified', 'review', 'unmatched']);
export const creditRoleEnum = pgEnum('credit_role', ['director', 'cast', 'writer', 'producer']);
export const imageKindEnum = pgEnum('image_kind', ['poster', 'backdrop', 'card', 'logo']);
export const imageProviderEnum = pgEnum('image_provider', [
	'tmdb',
	'trakt',
	'commons',
	'generated'
]);
export const trailerStatusEnum = pgEnum('trailer_status', ['official', 'filmmaker', 'unverified']);
export const trailerOriginEnum = pgEnum('trailer_origin', ['trakt', 'wikidata', 'search', 'tmdb']);
export const channelClassEnum = pgEnum('channel_class', ['official', 'unverified', 'not_official']);
export const relatedSourceEnum = pgEnum('related_source', ['trakt', 'wikidata', 'tmdb']);
export const reviewDecisionEnum = pgEnum('review_decision', ['pending', 'accepted', 'rejected']);
/** A show is a television series or miniseries (docs/TV-SERIES.md). "Series" elsewhere in this schema means a film series. */
export const mediaKindEnum = pgEnum('media_kind', ['film', 'show']);
export const jobStatusEnum = pgEnum('job_status', ['running', 'succeeded', 'failed']);

const now = () => timestamp('updated_at', { withTimezone: true }).defaultNow().notNull();

/**
 * Every title, films and shows. Canonical key is the Wikidata QID. Curated films without one get `ml:<slug>` and match_status
 * 'unmatched'; a title only TMDB lists gets `T<movie id>` or `TV<show id>`.
 */
export const films = pgTable(
	'films',
	{
		id: text('id').primaryKey(),
		kind: mediaKindEnum('kind').notNull().default('film'),
		imdbId: text('imdb_id'),
		traktId: integer('trakt_id'),
		/** Set by enrich:tmdb from the film's IMDb id. Identity stays the Wikidata id; this only links the TMDB record. */
		tmdbId: integer('tmdb_id'),
		/** TMDB's number for a show. TMDB counts films and shows separately, so it must never share a column with tmdb_id. */
		tmdbTvId: integer('tmdb_tv_id'),
		titleOriginal: text('title_original').notNull(),
		titleEn: text('title_en'),
		titleTl: text('title_tl'),
		altTitles: text('alt_titles')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		/** unaccent + lower-cased concatenation of every title, maintained by ingest; backs the trigram search. */
		searchText: text('search_text').notNull().default(''),
		/** Normalised distinct titles (original, English, Tagalog, alternatives): exact-title lookups. Maintained by a trigger (migration 0005). */
		titleKeys: text('title_keys')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		year: integer('year'),
		/** A show's first air date. */
		releaseDate: date('release_date'),
		/** Minutes; the usual episode length for a show. */
		runtime: integer('runtime'),
		countries: text('countries')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		languages: text('languages')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		genres: text('genres')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		synopsis: text('synopsis'),
		tier: tierEnum('tier').notNull().default('B'),
		mature: boolean('mature').notNull().default(false),
		matchStatus: matchStatusEnum('match_status').notNull().default('unmatched'),
		src: jsonb('src')
			.notNull()
			.default(sql`'{}'::jsonb`),
		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
		updatedAt: now()
	},
	(t) => [
		uniqueIndex('films_imdb_id_uq').on(t.imdbId),
		uniqueIndex('films_trakt_id_uq').on(t.traktId),
		uniqueIndex('films_tmdb_id_uq').on(t.tmdbId),
		uniqueIndex('films_tmdb_tv_id_uq').on(t.tmdbTvId),
		check('films_tmdb_id_matches_kind', sql`${t.kind} = 'film' or ${t.tmdbId} is null`),
		index('films_search_trgm').using('gin', t.searchText.op('gin_trgm_ops')),
		index('films_title_keys_gin').using('gin', t.titleKeys),
		index('films_tier_year_idx').on(t.tier, t.year),
		index('films_kind_tier_idx').on(t.kind, t.tier)
	]
);

/** What only a show has. One row for every film of kind 'show'. TMDB data: same terms and switch as film_tmdb. */
export const showDetails = pgTable('show_details', {
	filmId: text('film_id')
		.primaryKey()
		.references(() => films.id, { onDelete: 'cascade' }),
	/** Aired and announced seasons, without specials. */
	seasons: integer('seasons').notNull().default(0),
	episodes: integer('episodes').notNull().default(0),
	lastAirDate: date('last_air_date'),
	/** TMDB calls it a miniseries. */
	mini: boolean('mini').notNull().default(false),
	/** The run is over (ended or canceled). */
	ended: boolean('ended').notNull().default(false),
	networks: text('networks')
		.array()
		.notNull()
		.default(sql`'{}'::text[]`),
	creators: text('creators')
		.array()
		.notNull()
		.default(sql`'{}'::text[]`)
});

export interface Episode {
	n: number;
	name: string | null;
	date: string | null;
	min: number | null;
}
/** Informational only: nothing records which episodes a viewer has seen. Specials (season 0) are not kept. */
export const showSeasons = pgTable(
	'show_seasons',
	{
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		number: integer('number').notNull(),
		name: text('name'),
		airDate: date('air_date'),
		episodeCount: integer('episode_count').notNull().default(0),
		/** A path on TMDB's image CDN. */
		posterPath: text('poster_path'),
		/** Null when the list is not kept (a very long serial). */
		episodes: jsonb('episodes').$type<Episode[]>()
	},
	(t) => [primaryKey({ columns: [t.filmId, t.number] })]
);

export const people = pgTable(
	'people',
	{
		id: text('id').primaryKey(),
		name: text('name').notNull(),
		searchText: text('search_text').notNull().default(''),
		src: jsonb('src')
			.notNull()
			.default(sql`'{}'::jsonb`)
	},
	(t) => [index('people_search_trgm').using('gin', t.searchText.op('gin_trgm_ops'))]
);

export const credits = pgTable(
	'credits',
	{
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		personId: text('person_id')
			.notNull()
			.references(() => people.id, { onDelete: 'cascade' }),
		role: creditRoleEnum('role').notNull(),
		billing: integer('billing')
	},
	(t) => [
		primaryKey({ columns: [t.filmId, t.personId, t.role] }),
		index('credits_person_idx').on(t.personId)
	]
);

export const series = pgTable('series', {
	id: text('id').primaryKey(),
	name: text('name').notNull()
});

/** `verified` rows have an ordinal and a source_url; unverified members are listed by year only. */
export const seriesMembers = pgTable(
	'series_members',
	{
		seriesId: text('series_id')
			.notNull()
			.references(() => series.id, { onDelete: 'cascade' }),
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		ordinal: integer('ordinal'),
		verified: boolean('verified').notNull().default(false),
		sourceUrl: text('source_url'),
		/** A separately sourced chronological story position, when the franchise has one. */
		storyOrdinal: integer('story_ordinal'),
		storySourceUrl: text('story_source_url')
	},
	(t) => [
		primaryKey({ columns: [t.seriesId, t.filmId] }),
		check(
			'series_verified_has_source',
			sql`NOT ${t.verified} OR (${t.ordinal} IS NOT NULL AND ${t.sourceUrl} IS NOT NULL)`
		),
		check(
			'series_story_order_has_source',
			sql`${t.storyOrdinal} IS NULL OR ${t.storySourceUrl} IS NOT NULL`
		)
	]
);

/**
 * Source-backed franchise and universe data, loaded from data/franchise/*.json (docs/FRANCHISE-DATA.md). Entries cover
 * films the catalog holds (film_id) and things it never holds (TV, specials, shorts, upcoming titles).
 */
export const franchises = pgTable('franchises', {
	slug: text('slug').primaryKey(),
	name: text('name').notNull(),
	kind: text('kind').notNull(),
	wikidata: text('wikidata'),
	description: text('description').notNull(),
	orderNote: text('order_note'),
	/** The newest `verified_on` among the entries: shown as "last verified". */
	verifiedOn: date('verified_on'),
	updatedAt: now()
});

export const franchiseSources = pgTable(
	'franchise_sources',
	{
		franchiseSlug: text('franchise_slug')
			.notNull()
			.references(() => franchises.slug, { onDelete: 'cascade' }),
		id: text('id').notNull(),
		url: text('url').notNull(),
		publisher: text('publisher').notNull(),
		title: text('title').notNull(),
		accessed: date('accessed').notNull()
	},
	(t) => [primaryKey({ columns: [t.franchiseSlug, t.id] })]
);

export const franchiseGroups = pgTable(
	'franchise_groups',
	{
		franchiseSlug: text('franchise_slug')
			.notNull()
			.references(() => franchises.slug, { onDelete: 'cascade' }),
		key: text('key').notNull(),
		name: text('name').notNull(),
		kind: text('kind').notNull(),
		parent: text('parent'),
		source: text('source'),
		position: integer('position').notNull()
	},
	(t) => [primaryKey({ columns: [t.franchiseSlug, t.key] })]
);

export const franchiseContinuities = pgTable(
	'franchise_continuities',
	{
		franchiseSlug: text('franchise_slug')
			.notNull()
			.references(() => franchises.slug, { onDelete: 'cascade' }),
		key: text('key').notNull(),
		name: text('name').notNull(),
		explanation: text('explanation').notNull(),
		source: text('source'),
		canon: boolean('canon').notNull().default(true),
		position: integer('position').notNull()
	},
	(t) => [primaryKey({ columns: [t.franchiseSlug, t.key] })]
);

export const franchiseEntries = pgTable(
	'franchise_entries',
	{
		franchiseSlug: text('franchise_slug')
			.notNull()
			.references(() => franchises.slug, { onDelete: 'cascade' }),
		/** Position in the data file: the stable identity of an entry inside its franchise. */
		position: integer('position').notNull(),
		title: text('title').notNull(),
		year: integer('year'),
		type: text('type').notNull(),
		qid: text('qid'),
		/** Set only when the entry is a film the catalog holds. */
		filmId: text('film_id').references(() => films.id, { onDelete: 'set null' }),
		releaseDate: date('release_date'),
		grp: text('grp'),
		continuity: text('continuity'),
		releaseOrder: integer('release_order'),
		storyOrder: integer('story_order'),
		releaseSource: text('release_source'),
		storySource: text('story_source'),
		confidence: text('confidence').notNull(),
		note: text('note'),
		/** The seasons of a show this entry stands for, when a source places them apart. Null: the whole title. */
		seasons: integer('seasons').array(),
		verifiedOn: date('verified_on')
	},
	(t) => [
		primaryKey({ columns: [t.franchiseSlug, t.position] }),
		index('franchise_entries_film_idx').on(t.filmId),
		check(
			'franchise_story_has_source',
			sql`${t.storyOrder} IS NULL OR ${t.storySource} IS NOT NULL`
		),
		check(
			'franchise_confidence_known',
			sql`${t.confidence} IN ('official', 'reviewed', 'uncertain')`
		)
	]
);

export const franchiseLinks = pgTable(
	'franchise_links',
	{
		parentSlug: text('parent_slug')
			.notNull()
			.references(() => franchises.slug, { onDelete: 'cascade' }),
		childSlug: text('child_slug')
			.notNull()
			.references(() => franchises.slug, { onDelete: 'cascade' }),
		note: text('note')
	},
	(t) => [primaryKey({ columns: [t.parentSlug, t.childSlug] })]
);

/** `provider = 'trakt'` rows are purgeable as a set (Trakt policy: remove artwork if the integration ends). */
export const images = pgTable(
	'images',
	{
		id: serial('id').primaryKey(),
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		/** card: a 16:9 still with the English title on it. logo: the English title artwork, transparent. Both TMDB only. */
		kind: imageKindEnum('kind').notNull(),
		/** Legacy: the retired Blob copy. Nothing reads it; new rows leave it null (docs/ARTWORK.md). */
		blobKey: text('blob_key'),
		/** The provider's image URL. TMDB's go to the browser as they are (its documented CDN); any other is served through /art (docs/ARTWORK.md). */
		sourceUrl: text('source_url'),
		provider: imageProviderEnum('provider').notNull(),
		attribution: jsonb('attribution'),
		fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull()
	},
	(t) => [
		uniqueIndex('images_film_kind_provider_uq').on(t.filmId, t.kind, t.provider),
		index('images_provider_idx').on(t.provider)
	]
);

export const channels = pgTable('channels', {
	channelId: text('channel_id').primaryKey(),
	name: text('name').notNull(),
	kind: text('kind'),
	class: channelClassEnum('class').notNull().default('unverified'),
	evidence: text('evidence')
});

/** Only the video id, channel id, status and validation time are stored (YouTube policy: <= 30 days). */
export const trailers = pgTable(
	'trailers',
	{
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		videoId: text('video_id').notNull(),
		channelId: text('channel_id'),
		status: trailerStatusEnum('status').notNull().default('unverified'),
		validatedAt: timestamp('validated_at', { withTimezone: true }),
		origin: trailerOriginEnum('origin').notNull()
	},
	(t) => [primaryKey({ columns: [t.filmId, t.videoId] })]
);

export const canon = pgTable('canon', {
	filmId: text('film_id')
		.primaryKey()
		.references(() => films.id, { onDelete: 'cascade' }),
	reason: text('reason').notNull(),
	sourceUrl: text('source_url').notNull(),
	mature: boolean('mature').notNull().default(false),
	addedBy: text('added_by'),
	addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull()
});

/**
 * Tier evidence from Wikidata (docs/TIERS.md). One row per film that was looked up; each list holds `{id, label}`
 * pairs (QID + English label). A film with no row has not been checked, which never counts as evidence.
 */
export const filmEvidence = pgTable('film_evidence', {
	filmId: text('film_id')
		.primaryKey()
		.references(() => films.id, { onDelete: 'cascade' }),
	awards: jsonb('awards')
		.notNull()
		.default(sql`'[]'::jsonb`),
	nominations: jsonb('nominations')
		.notNull()
		.default(sql`'[]'::jsonb`),
	distributors: jsonb('distributors')
		.notNull()
		.default(sql`'[]'::jsonb`),
	producers: jsonb('producers')
		.notNull()
		.default(sql`'[]'::jsonb`),
	ratings: jsonb('ratings')
		.notNull()
		.default(sql`'[]'::jsonb`),
	/** Genre or instance-of classes that are (a subclass of) an adult class: erotic, pornographic, sexploitation ... */
	adultClasses: jsonb('adult_classes')
		.notNull()
		.default(sql`'[]'::jsonb`),
	fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull()
});

/**
 * A short description of the film from a licensed source, with its provenance. Wikipedia lead sections are CC BY-SA 4.0:
 * shown with attribution and a link, and used (as text and as embeddings) for similarity. Never Trakt text.
 */
export const filmText = pgTable('film_text', {
	filmId: text('film_id')
		.primaryKey()
		.references(() => films.id, { onDelete: 'cascade' }),
	lead: text('lead').notNull(),
	source: text('source').notNull().default('wikipedia'),
	lang: text('lang').notNull().default('en'),
	pageTitle: text('page_title').notNull(),
	pageUrl: text('page_url').notNull(),
	license: text('license').notNull().default('CC BY-SA 4.0'),
	fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull()
});

/**
 * TMDB's record for a film, kept as fetched (TMDB terms: refresh or delete within 150 days, see docs/PROVIDERS.md).
 * Read only while TMDB_ENABLED is true; with it off nothing here is shown, searched or sent to a model.
 */
export interface TmdbExtras {
	/** ISO date. */
	releaseDate: string | null;
	companies: string[];
	/** Billing order. `profile` is a path on TMDB's image CDN. */
	cast: { name: string; character: string | null; profile: string | null }[];
	/** The TMDB collection the film belongs to, null when it has none. Missing: fetched before collections were kept. */
	collectionId?: number | null;
}

export const filmTmdb = pgTable('film_tmdb', {
	filmId: text('film_id')
		.primaryKey()
		.references(() => films.id, { onDelete: 'cascade' }),
	tmdbId: integer('tmdb_id').notNull(),
	overview: text('overview'),
	tagline: text('tagline'),
	genres: text('genres')
		.array()
		.notNull()
		.default(sql`'{}'::text[]`),
	keywords: text('keywords')
		.array()
		.notNull()
		.default(sql`'{}'::text[]`),
	/** Top-billed names in billing order. */
	cast: text('cast')
		.array()
		.notNull()
		.default(sql`'{}'::text[]`),
	directors: text('directors')
		.array()
		.notNull()
		.default(sql`'{}'::text[]`),
	originalLanguage: text('original_language'),
	adult: boolean('adult').notNull().default(false),
	/** TMDB ids, in the order TMDB ranks them. Turned into `related` rows for films we also hold. */
	recommendations: integer('recommendations')
		.array()
		.notNull()
		.default(sql`'{}'::integer[]`),
	similar: integer('similar')
		.array()
		.notNull()
		.default(sql`'{}'::integer[]`),
	/** TMDB's own audience score (0-10), vote count and popularity. Always labelled "TMDB" where shown, never IMDb. */
	voteAverage: real('vote_average'),
	voteCount: integer('vote_count'),
	popularity: real('popularity'),
	/** US age rating from TMDB's release dates (G, PG, PG-13, R, NC-17), null when TMDB has none. */
	certification: text('certification'),
	/** Released, Post Production, In Production, Planned ... */
	status: text('status'),
	/** Film page details and the collection id (which feeds `collections`). Null until the record is next fetched. */
	extras: jsonb('extras').$type<TmdbExtras>(),
	fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull()
});

/**
 * Ordered TMDB lists (trending, now playing, upcoming, popular) as last fetched. A category is evidence (a list TMDB
 * publishes), never a list of titles in the code. Films outside our catalog are imported first by the discovery job.
 */
export const discoverList = pgTable(
	'discover_list',
	{
		list: text('list').notNull(),
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		rank: integer('rank').notNull(),
		fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull()
	},
	(t) => [primaryKey({ columns: [t.list, t.filmId] })]
);

/**
 * TMDB movie collections (John Wick, Toy Story ...), found through the films we hold and kept current by enrich:collections.
 * Keyed by TMDB's own id. The sourced files in `franchises` are separate and win wherever both cover the same films.
 * Same terms as film_tmdb: read only while TMDB is on, refreshed well inside 150 days.
 */
export const collections = pgTable('collections', {
	id: integer('id').primaryKey(),
	name: text('name').notNull(),
	overview: text('overview'),
	/** Paths on TMDB's image CDN. */
	posterPath: text('poster_path'),
	backdropPath: text('backdrop_path'),
	fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull()
});

/** Every film TMDB lists in a collection, held or not: a member is ours when `films.tmdb_id` matches. Never adult films. */
export const collectionMembers = pgTable(
	'collection_members',
	{
		collectionId: integer('collection_id')
			.notNull()
			.references(() => collections.id, { onDelete: 'cascade' }),
		tmdbId: integer('tmdb_id').notNull(),
		title: text('title').notNull(),
		releaseDate: date('release_date'),
		/** What decides whether a member we do not hold is worth importing. */
		votes: integer('votes').notNull().default(0),
		popularity: real('popularity').notNull().default(0)
	},
	(t) => [
		primaryKey({ columns: [t.collectionId, t.tmdbId] }),
		index('collection_members_tmdb_idx').on(t.tmdbId)
	]
);

/** Read-only view (migration 0010): the Wikipedia lead and TMDB's text as separate rows. Use via ai/about.ts. */
export const filmAbout = pgView('film_about', {
	filmId: text('film_id').notNull(),
	lead: text('lead')
}).existing();

export const related = pgTable(
	'related',
	{
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		relatedId: text('related_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		source: relatedSourceEnum('source').notNull(),
		score: real('score').notNull().default(0)
	},
	(t) => [
		primaryKey({ columns: [t.filmId, t.relatedId, t.source] }),
		check('related_not_self', sql`${t.filmId} <> ${t.relatedId}`)
	]
);

export const matchReview = pgTable('match_review', {
	id: serial('id').primaryKey(),
	candidate: jsonb('candidate').notNull(),
	signals: jsonb('signals')
		.notNull()
		.default(sql`'{}'::jsonb`),
	filmId: text('film_id').references(() => films.id, { onDelete: 'set null' }),
	decision: reviewDecisionEnum('decision').notNull().default('pending'),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
	decidedAt: timestamp('decided_at', { withTimezone: true })
});

/** One row per user and film (watchlist, favorite, rating). Deleting the user deletes the rows. */
export const library = pgTable(
	'library',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		watchlist: boolean('watchlist').notNull().default(false),
		favorite: boolean('favorite').notNull().default(false),
		/** Shows only: the viewer is watching it now. Set by hand for the whole show. */
		watching: boolean('watching').notNull().default(false),
		rating: smallint('rating'),
		updatedAt: now()
	},
	(t) => [
		primaryKey({ columns: [t.userId, t.filmId] }),
		check('library_rating_range', sql`${t.rating} IS NULL OR ${t.rating} BETWEEN 1 AND 10`),
		index('library_film_idx').on(t.filmId)
	]
);

/** Watched is a log: rewatches are separate rows. `watched_on` is optional. */
export const watchEvents = pgTable(
	'watch_events',
	{
		id: serial('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		watchedOn: date('watched_on'),
		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
	},
	(t) => [index('watch_events_user_idx').on(t.userId, t.filmId)]
);

/**
 * What MovieLoom has learned about a viewer's taste, kept as small derived signals: a film and what was done with it, never
 * the text of a search or a chat. Library rows and watch events are signals too (read in place). Isolated by `user_id`;
 * cleared by "Reset my recommendations" (docs/PERSONALIZATION.md).
 */
export const userSignal = pgTable(
	'user_signal',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		filmId: text('film_id')
			.notNull()
			.references(() => films.id, { onDelete: 'cascade' }),
		/** like and dislike are explicit; view (opened a film) and search (a search that found it) are casual. */
		kind: text('kind').notNull(),
		count: integer('count').notNull().default(1),
		updatedAt: now()
	},
	(t) => [
		primaryKey({ columns: [t.userId, t.filmId, t.kind] }),
		check('user_signal_kind', sql`${t.kind} in ('like', 'dislike', 'view', 'search')`)
	]
);
/** A theme the viewer asked the assistant for ("genre:thriller", "concept:mind_bending"): a score that decays, not a transcript. */
export const userInterest = pgTable(
	'user_interest',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		facet: text('facet').notNull(),
		score: real('score').notNull().default(0),
		updatedAt: now()
	},
	(t) => [primaryKey({ columns: [t.userId, t.facet] })]
);
/** Signals older than `reset_at` are ignored when recommending. The library itself is never touched by a reset. */
export const userTaste = pgTable('user_taste', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	resetAt: timestamp('reset_at', { withTimezone: true }).notNull()
});

/**
 * Budget counters (docs/PROVIDERS.md). scope is 'global', 'user:<id>' or 'ip:<hash>'; day is the UTC day.
 * Not a foreign key because IP scopes have no user. Account deletion must also delete 'user:<id>' rows.
 */
export const usage = pgTable(
	'usage',
	{
		scope: text('scope').notNull(),
		day: date('day').notNull(),
		aiTurns: integer('ai_turns').notNull().default(0),
		aiNeurons: integer('ai_neurons').notNull().default(0),
		ytUnits: integer('yt_units').notNull().default(0),
		ytSearches: integer('yt_searches').notNull().default(0)
	},
	(t) => [primaryKey({ columns: [t.scope, t.day] })]
);

export const jobRuns = pgTable(
	'job_runs',
	{
		id: serial('id').primaryKey(),
		job: text('job').notNull(),
		cursor: jsonb('cursor'),
		status: jobStatusEnum('status').notNull().default('running'),
		startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
		finishedAt: timestamp('finished_at', { withTimezone: true }),
		stats: jsonb('stats')
	},
	(t) => [index('job_runs_job_started_idx').on(t.job, t.startedAt)]
);

// ---- Legacy: assistant chats saved before 2026-12-27. Chats now live in the visitor's tab; nothing writes here (docs/PERSONALIZATION.md).
/**
 * One saved chat. `state` holds what the next turn needs and nothing else: the resolved intent and the film ids already
 * shown. Every read and write is keyed by `user_id`, so another account's id is simply not found.
 */
export const conversations = pgTable(
	'conversations',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		title: text('title').notNull().default('New chat'),
		state: jsonb('state')
			.notNull()
			.default(sql`'{}'::jsonb`),
		messageCount: integer('message_count').notNull().default(0),
		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
	},
	(t) => [index('conversations_user_updated_idx').on(t.userId, t.updatedAt)]
);

/** Picks are stored as film ids with their reason, never as film data: art and Mature rules are applied when read. */
export const conversationMessages = pgTable(
	'conversation_messages',
	{
		id: serial('id').primaryKey(),
		conversationId: text('conversation_id')
			.notNull()
			.references(() => conversations.id, { onDelete: 'cascade' }),
		role: text('role').notNull(),
		content: text('content').notNull(),
		picks: jsonb('picks')
			.notNull()
			.default(sql`'[]'::jsonb`),
		meta: jsonb('meta')
			.notNull()
			.default(sql`'{}'::jsonb`),
		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
	},
	(t) => [
		index('conversation_messages_conv_idx').on(t.conversationId, t.id),
		check('conversation_messages_role', sql`${t.role} in ('user', 'assistant')`)
	]
);
