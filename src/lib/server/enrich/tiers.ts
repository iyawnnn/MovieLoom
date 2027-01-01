// Apply classifyFilm to every film from stored evidence: canon rows, Wikidata genres, the Trakt certification pointer
// (films.src.cert), Wikidata evidence and reviewed adult ratings (docs/TIERS.md). Curated tiers are kept unless an
// explicit reviewed adult rating requires a hold.
import { eq, inArray, sql } from 'drizzle-orm';
import * as s from '../db/schema';
import type { Db } from '../db/types';
import {
	adultHints,
	adultSignals,
	awardCount,
	deriveMainstream,
	readEvidence,
	type Evidence
} from '../ingest/evidence';
import {
	adultKeywords,
	canonCert,
	classifyFilm,
	hintGenres,
	hintKeywords,
	isAdult,
	isAdultCert,
	isAllowedCert,
	worstCert,
	type Tier,
	type TierInput
} from '../policy/tier';

type Src = {
	cert?: { value?: unknown };
	sitelinks?: { value?: unknown };
	tier?: { source?: string };
};

export type TierReport = {
	distribution: Record<Tier, number>;
	changed: number;
	skippedCurated: number;
	/** A downgrade from A to C needs an admin alert. */
	aToC: string[];
	/** Not an alert, but worth a look: a film lost A because a rating or evidence now conflicts. */
	aToB: string[];
	/** Films that gained A in this run (tier B to A). */
	bToA: string[];
	/** Tier C films the rules would now release: they stay C until a person clears them (curated tier). */
	heldC: string[];
};

// Same list as policy/tier.ts; only used to decide which films vouch for a company.
const ALLOWED = new Set(['G', 'PG', 'PG-13', 'R-13', 'R-16', 'SPG']);

/**
 * National free-to-air networks of the Philippines. What they air is classified by the MTRCB for general broadcast, and few of
 * their shows have a rating or many votes on TMDB, so this is the evidence that vouches for them (docs/TIERS.md).
 */
const BROADCAST = new Set(['ABS-CBN', 'GMA', 'GMA Network', 'TV5', 'A2Z', 'ALLTV', 'PTV', 'IBC']);
export const isBroadcast = (networks: string[], countries: string[]) =>
	countries.includes('Philippines') && networks.some((n) => BROADCAST.has(n));

/**
 * A streaming service known for adult drama. Its shows and films are often listed on TMDB with a mild rating that was not given for what
 * they are, so there a mild rating vouches for nothing. A restrictive or unknown one still counts: it can only hold a show back.
 */
const ADULT_LED = /^(?:vivamax|vmx)\b/i;
export const isAdultLed = (networkOrCompany: string) => ADULT_LED.test(networkOrCompany);
export const usableCert = (cert: string | null, networksAndCompanies: string[]) =>
	isAllowedCert(cert) && networksAndCompanies.some(isAdultLed) ? null : cert;

/** Ratings from both ends and at least four in all: a list of what ratings exist, not a rating. */
const isWholeScale = (ratings: string[]) =>
	new Set(ratings).size >= 4 && ratings.some(isAdultCert) && ratings.some(isAllowedCert);

/** What says explicit, and what only hints at it. From a service known for adult drama, every hint means what it says. */
export function adultEvidence(f: {
	services: string[];
	cert: string | null;
	genres: string[];
	keywords: string[];
	ev?: Evidence | null;
}): { adultSignals: string[]; adultHints: string[] } {
	const signals = [...(f.ev ? adultSignals(f.ev) : []), ...adultKeywords(f.keywords)];
	const hints = [
		...(f.ev ? adultHints(f.ev) : []),
		...hintKeywords(f.keywords),
		...hintGenres(f.genres)
	];
	if (!f.services.some(isAdultLed)) return { adultSignals: signals, adultHints: hints };
	return {
		adultSignals: [...signals, ...hints, ...(isAdultCert(f.cert) ? [`rating: ${f.cert}`] : [])],
		adultHints: []
	};
}

/** `dryRun` computes and reports every move without writing any. */
export async function assignTiers(
	db: Db,
	o: {
		now: () => Date;
		dryRun?: boolean;
		companies?: boolean;
		reviewedAdultRatings?: ReadonlyMap<string, string>;
		/** Classify only these films (a film just imported on demand). Everything else is left exactly as it is. */
		only?: string[];
		/** Let a neutral unrated film into the opt-in Mature pool when its Wikipedia lead clears it (docs/TIERS.md section 4). */
		useLead?: boolean;
		/** Tier C films a person has reviewed: they may leave C now if the rules clear them. */
		release?: ReadonlySet<string>;
	}
): Promise<TierReport> {
	const canon = new Map(
		(await db.select({ id: s.canon.filmId, mature: s.canon.mature }).from(s.canon)).map((c) => [
			c.id,
			{ mature: c.mature }
		])
	);
	const rows = await db
		.select({
			id: s.films.id,
			kind: s.films.kind,
			networks: s.showDetails.networks,
			countries: s.films.countries,
			genres: s.films.genres,
			src: s.films.src,
			tier: s.films.tier,
			mature: s.films.mature,
			evidence: s.filmEvidence,
			lead: s.filmText.lead,
			releaseDate: s.films.releaseDate,
			tmdbAdult: s.filmTmdb.adult,
			tmdbVotes: s.filmTmdb.voteCount,
			tmdbPopularity: s.filmTmdb.popularity,
			tmdbCert: s.filmTmdb.certification,
			tmdbKeywords: s.filmTmdb.keywords,
			tmdbExtras: s.filmTmdb.extras
		})
		.from(s.films)
		.leftJoin(s.filmEvidence, eq(s.filmEvidence.filmId, s.films.id))
		.leftJoin(s.filmText, eq(s.filmText.filmId, s.films.id))
		.leftJoin(s.filmTmdb, eq(s.filmTmdb.filmId, s.films.id))
		.leftJoin(s.showDetails, eq(s.showDetails.filmId, s.films.id))
		.where(o.only ? inArray(s.films.id, o.only) : undefined);
	const report: TierReport = {
		distribution: { A: 0, B: 0, C: 0 },
		changed: 0,
		skippedCurated: 0,
		aToC: [],
		aToB: [],
		bToA: [],
		heldC: []
	};
	// Inputs first: mainstream companies are derived from the whole catalog before any film is classified.
	const inputs = new Map<string, { input: TierInput; companies: string[] }>();
	const forCompanies: Parameters<typeof deriveMainstream>[0] = [];
	for (const f of rows) {
		const value = (f.src as Src).cert?.value;
		const ev = f.evidence ? readEvidence(f.evidence) : null; // garbage evidence is treated as none
		// Some films carry a whole rating scale on Wikidata, from G to X: that says nothing about the film.
		if (ev && isWholeScale(ev.ratings.map((r) => r.label))) ev.ratings = [];
		const services = [...(f.networks ?? []), ...(f.tmdbExtras?.companies ?? [])];
		const cert = usableCert(
			worstCert([
				typeof value === 'string' ? value : null,
				f.tmdbCert,
				...(ev?.ratings.map((r) => r.label) ?? [])
			]),
			services
		);
		const adult = adultEvidence({
			services,
			cert,
			genres: f.genres,
			keywords: f.tmdbKeywords ?? [],
			ev
		});
		// TMDB's own adult flag counts even while TMDB is switched off: it can only make a film more restricted.
		if (f.tmdbAdult) adult.adultSignals.push('tmdb: flagged adult');
		const reviewed = o.reviewedAdultRatings?.get(f.id);
		if (reviewed) adult.adultSignals.push(reviewed);
		const input: TierInput = {
			id: f.id,
			cert,
			genres: f.genres,
			awards: ev ? awardCount(ev) : 0,
			sitelinks:
				typeof (f.src as Src).sitelinks?.value === 'number'
					? ((f.src as Src).sitelinks!.value as number)
					: undefined,
			distributors: [],
			...adult,
			show: f.kind === 'show',
			broadcast: isBroadcast(f.networks ?? [], f.countries),
			...(f.tmdbVotes != null || f.tmdbPopularity != null
				? {
						tmdb: {
							votes: f.tmdbVotes ?? 0,
							popularity: f.tmdbPopularity ?? 0,
							unreleased: !!f.releaseDate && f.releaseDate > o.now().toISOString().slice(0, 10)
						}
					}
				: {}),
			...(o.useLead ? { lead: f.lead } : {})
		};
		const companies = ev ? [...ev.distributors, ...ev.producers] : [];
		const c = canonCert(cert);
		inputs.set(f.id, { input, companies: companies.map((x) => x.id) });
		forCompanies.push({
			vouched: canon.has(f.id) || input.awards > 0 || (c !== null && ALLOWED.has(c)),
			adult: isAdult(input),
			companies
		});
	}
	// Off by default: no data-derived company set was safe enough to promote on its own (docs/TIERS.md section 5).
	const mainstream = o.companies ? deriveMainstream(forCompanies) : new Set<string>();
	const moves = new Map<string, { ids: string[]; tier: Tier; mature: boolean }>();
	for (const f of rows) {
		if ((f.src as Src).tier?.source === 'curated' && !o.reviewedAdultRatings?.has(f.id)) {
			report.skippedCurated++;
			report.distribution[f.tier]++;
			continue;
		}
		const { input, companies } = inputs.get(f.id)!;
		let next = classifyFilm(
			{ ...input, distributors: companies },
			{ canon, distributors: mainstream }
		);
		// Fail closed: leaving C is never automatic (the evidence that put a film there may be missing from a later refresh).
		if (f.tier === 'C' && next.tier !== 'C' && !o.release?.has(f.id)) {
			report.heldC.push(f.id);
			next = { tier: 'C', mature: false };
		}
		report.distribution[next.tier]++;
		if (next.tier === f.tier && next.mature === f.mature) continue;
		report.changed++;
		if (f.tier === 'A' && next.tier === 'C') report.aToC.push(f.id);
		if (f.tier === 'A' && next.tier === 'B') report.aToB.push(f.id);
		if (f.tier === 'B' && next.tier === 'A') report.bToA.push(f.id);
		const k = `${next.tier}${next.mature}`;
		moves.set(k, moves.get(k) ?? { ids: [], tier: next.tier, mature: next.mature });
		moves.get(k)!.ids.push(f.id);
	}
	const mark = JSON.stringify({ tier: { source: 'rule', at: o.now().toISOString() } });
	for (const m of o.dryRun ? [] : moves.values())
		for (let i = 0; i < m.ids.length; i += 500)
			await db
				.update(s.films)
				.set({ tier: m.tier, mature: m.mature, src: sql`${s.films.src} || ${mark}::jsonb` })
				.where(inArray(s.films.id, m.ids.slice(i, i + 500)));
	return report;
}
