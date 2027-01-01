import { leadClears } from './lead';

export type Tier = 'A' | 'B' | 'C';

export interface TierInput {
	id: string;
	/** Trakt/MTRCB-style certification, or null when unrated. */
	cert: string | null;
	/** Wikidata genre labels. */
	genres: string[];
	/** Count of awards and nominations on Wikidata. */
	awards: number;
	/** Wikidata distributor/producer ids (P750/P272); compared with TierContext.distributors, so both sides use the same kind of key. */
	distributors: string[];
	/**
	 * Reasons this film must never be A (adult classes, adult-industry awards or companies; see ingest/evidence.ts).
	 * Checked before canon, awards, ratings and distributors. Missing means none were seen, never that the film is safe.
	 */
	adultSignals?: string[];
	/**
	 * Loose labels that explicit films share with mainstream ones ("erotic thriller", "sex comedy", an X rating). They hide a film
	 * only while nothing shows it is widely known (isWidelyKnown).
	 */
	adultHints?: string[];
	/**
	 * Wikipedia language editions that cover the film (Wikidata sitelinks). Many editions mean a widely documented work.
	 * Like an award this says "not adult", never "for everyone": it cannot make a film visible by default.
	 */
	sitelinks?: number;
	/**
	 * TMDB audience size, when known. Like sitelinks and awards it says "widely seen, not adult", never "for everyone":
	 * adult signals are still checked first.
	 */
	tmdb?: { votes: number; popularity: number; unreleased?: boolean };
	/** A television show: fewer people rate shows on TMDB, so the same audience is a smaller number. */
	show?: boolean;
	/** Shown on a national free-to-air network, whose programmes are classified for general broadcast. */
	broadcast?: boolean;
	/** The film's Wikipedia lead, only when the caller opts in (enrich:tiers --lead). Never the sole reason for a film to be A by default. */
	lead?: string | null;
}

/** About the top 1,900 of all films on Wikidata (2026-12). A data-derived bar, not a list of titles. */
export const NOTABLE_SITELINKS = 40;
/** A film this many TMDB users rated, or this popular right now (new releases), is a recognisable mainstream film. */
export const NOTABLE_VOTES = 1000;
/** The same bar for a show: about the 2,700 best-known on TMDB (2026-12, docs/TV-SERIES.md). */
export const NOTABLE_SHOW_VOTES = 200;
export const NOTABLE_POPULARITY = 25;
/** Enough to outweigh a loose adult label. Explicit releases in the catalog reach 3 editions and 28 votes (2027-01). */
export const KNOWN_SITELINKS = 25;
export const KNOWN_VOTES = 200;
/** TMDB's popularity runs low before release (the whole upcoming slate peaks near 30), so an unreleased film needs less. */
export const NOTABLE_UNRELEASED_POPULARITY = 8;

// What the film IS, not what it is about. TMDB tags mainstream R-rated cinema with themes ("eroticism", "pornography", "porn
// industry", "torture porn": Taxi Driver, Boogie Nights, Hostel, Cruel Intentions), and those films are legitimate; a
// theme tag never makes a film adult. A tag that names an explicit category does ("softcore"). One that is also given to
// mainstream films about sex ("porn films" on a slasher set on a film shoot, "erotic movie" on Antichrist) is only a hint.
// TMDB's own adult flag and the Wikidata adult classes are checked separately.
// "hardcore punk" is a music scene, so hardcore counts only next to porn or sex.
const ADULT_KEYWORD =
	/\b(soft-?\s?core|hard-?\s?core\s+(?:porn\w*|sex)|hentai|pink film|pinku\w*|bomba|xxx)\b/i;
const HINT_KEYWORD =
	/\b(sexploitation|erotica|erotic\s+(?:movie|film)s?|adult\s+(?:film|movie)s?|porn(?:ographic)?\s+(?:film|movie)s?|x-rated)\b/i;
/** TMDB keywords that name an explicit adult film category (not a mature theme and not an R rating). */
export const adultKeywords = (keywords: readonly string[]): string[] =>
	keywords.filter((k) => ADULT_KEYWORD.test(k)).map((k) => `tmdb keyword: ${k}`);
/** TMDB keywords that are a hint only (TierInput.adultHints). */
export const hintKeywords = (keywords: readonly string[]): string[] =>
	keywords.filter((k) => HINT_KEYWORD.test(k)).map((k) => `tmdb keyword: ${k}`);

export interface TierContext {
	/** Curated canon keyed by film id; `mature` canon is A but hidden from default shelves. */
	canon: ReadonlyMap<string, { mature: boolean }>;
	/** Mainstream distributor ids, derived from data (deriveMainstream) rather than hardcoded. */
	distributors: ReadonlySet<string>;
}

// A bare 'R' or 'NR' is deliberately absent: it is not evidence of a non-adult rating.
const ALLOWED_CERT = new Set(
	'G PG PG-13 R-13 R-16 SPG TV-Y TV-Y7 TV-Y7-FV TV-G TV-PG TV-14 KR-ALL KR-7 KR-12 KR-15'.split(' ')
);
const ADULT_CERT = new Set(['NC-17', 'R-18', 'X', 'XXX']);
// Bare ratings and "unrated" spellings: not evidence either way.
// TV-MA is television's R: for adults, which says nothing about whether it is explicit. Korea's 18 (films) and 19 (television)
// are the same.
const BARE_CERT = new Set([
	'R',
	'TV-MA',
	'KR-18',
	'KR-19',
	'NR',
	'NA',
	'N/A',
	'UNRATED',
	'NOT-RATED'
]);

/** True for NC-17, R-18, X and XXX (after spelling is unified). */
export const isAdultCert = (cert: string | null | undefined): boolean => {
	const c = canonCert(cert);
	return c !== null && ADULT_CERT.has(c);
};

/** A recognised rating that says a title is not explicit. */
export const isAllowedCert = (cert: string | null | undefined): boolean => {
	const c = canonCert(cert);
	return c !== null && ALLOWED_CERT.has(c);
};

/** A Korean rating as TMDB gives it ("15", "ALL"), under a name that says whose it is. Null for anything else. */
export function koreanCert(raw: string | null | undefined): string | null {
	const c = raw?.trim().toUpperCase() ?? '';
	// "Not for under-18s" and "restricted screening", with or without the space.
	if (/^(청소년\s*관람불가|제한\s*상영가)$/.test(c)) return 'KR-18';
	return /^(ALL|7|12|15|18|19)$/.test(c) ? `KR-${c}` : null;
}

/** True when nobody has rated the title: no value, or "NR" and its spellings. */
export const isUnrated = (cert: string | null | undefined): boolean =>
	/^(NR|NA|N\/A|UNRATED|NOT-RATED)?$/.test(canonCert(cert) ?? '');

/** Trim, upper-case and unify spellings: "r18", "R 18" and "R-18" are one rating. */
export function canonCert(cert: string | null | undefined): string | null {
	if (typeof cert !== 'string') return null;
	const c = cert
		.trim()
		.toUpperCase()
		.replace(/[\s_]+/g, '-')
		.replace(/^(R|NC|PG)-?(\d{1,2})$/, '$1-$2');
	return c || null;
}

const ADULT_GENRE = /pornograph|softcore|hardcore|bomba|pink film/i;
const HINT_GENRE = /erotic|sexploitation/i;
/** Genre labels that are a hint only (TierInput.adultHints). */
export const hintGenres = (genres: readonly string[]): string[] =>
	genres.filter((g) => HINT_GENRE.test(g)).map((g) => `genre: ${g}`);

/**
 * The most restrictive of several ratings (Trakt, Wikidata): adult, unrecognised, a bare R, allowed. "NR" and its
 * spellings say "no rating", not "restricted", so they never outweigh a real rating from another source.
 */
export function worstCert(certs: Array<string | null | undefined>): string | null {
	const rank = (c: string) =>
		ADULT_CERT.has(c)
			? 4
			: ALLOWED_CERT.has(c)
				? 0
				: c === 'R' || c === 'TV-MA' || c === 'KR-18' || c === 'KR-19'
					? 2
					: BARE_CERT.has(c)
						? -1
						: 3;
	const list = certs.map(canonCert).filter((c): c is string => c !== null);
	return list.sort((a, b) => rank(b) - rank(a))[0] ?? null;
}

type AdultInput = Pick<TierInput, 'cert' | 'genres'> & Partial<TierInput>;

/** Many people have seen or written about it. Popularity and awards are left out: an explicit release can have either. */
const isWidelyKnown = (film: AdultInput) =>
	(film.sitelinks ?? 0) >= KNOWN_SITELINKS || (film.tmdb?.votes ?? 0) >= KNOWN_VOTES;

/**
 * True when what we know says explicit adult content. An explicit signal is enough by itself. A loose label or an adult rating
 * is not: Midnight Cowboy was rated X and Wikidata calls Rebecca an erotic thriller, so those hide only a little-known film.
 */
export function isAdult(film: AdultInput): boolean {
	if (film.adultSignals?.length || film.genres.some((g) => ADULT_GENRE.test(g))) return true;
	const hinted =
		isAdultCert(film.cert) ||
		hintGenres(film.genres).length > 0 ||
		(film.adultHints?.length ?? 0) > 0;
	return hinted && !isWidelyKnown(film);
}

/**
 * Discovery tier (docs/TIERS.md). Adult is checked first, so it beats
 * canon, awards, ratings and distributors alike.
 */
export function classifyFilm(film: TierInput, ctx: TierContext): { tier: Tier; mature: boolean } {
	const cert = canonCert(film.cert);
	if (isAdult(film)) return { tier: 'C', mature: false };
	const canon = ctx.canon.get(film.id);
	const mature = (canon?.mature ?? false) || isAdultCert(cert);
	if (canon) return { tier: 'A', mature };
	// Fail closed: a rating we do not recognise cannot be promoted by an award or a distributor.
	if (cert !== null && !ALLOWED_CERT.has(cert) && !BARE_CERT.has(cert) && !isAdultCert(cert))
		return { tier: 'B', mature: false };
	if (
		film.awards > 0 ||
		(film.sitelinks ?? 0) >= NOTABLE_SITELINKS ||
		(film.tmdb?.votes ?? 0) >= (film.show ? NOTABLE_SHOW_VOTES : NOTABLE_VOTES) ||
		film.broadcast ||
		(film.tmdb?.popularity ?? 0) >=
			(film.tmdb?.unreleased ? NOTABLE_UNRELEASED_POPULARITY : NOTABLE_POPULARITY) ||
		(cert !== null && ALLOWED_CERT.has(cert)) ||
		// A company alone never promotes a film the rating calls mature (bare R/NR).
		(!(cert !== null && (BARE_CERT.has(cert) || isAdultCert(cert))) &&
			film.distributors.some((d) => ctx.distributors.has(d)))
	) {
		// Evidence says "not adult", not "for everyone": unless a recognised all-ages rating vouches for it, a film that
		// got in without canon (an award, a bare R/NR, no rating at all) is hidden from default shelves.
		return { tier: 'A', mature: cert === null ? !film.broadcast : !ALLOWED_CERT.has(cert) };
	}
	// Opt-in (docs/TIERS.md section 4): an unrated film whose own lead describes an ordinary genre film with nothing
	// sexual in it joins the Mature opt-in pool. Unrecognised ratings returned above; adult signals returned first.
	if (leadClears(film.lead)) return { tier: 'A', mature: true };
	return { tier: 'B', mature: false };
}
