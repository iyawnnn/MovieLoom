// What the companion answers when a request names a franchise stored in the franchise tables: films in release or sourced
// story order, "what next" for a signed-in viewer's watched log, and honest notes when the data cannot do what was asked.
// Pure of any franchise knowledge: names, orders and continuities all come from the loaded data.
import { asc } from 'drizzle-orm';
import {
	arrange,
	nextUnwatched,
	viewsOf,
	type TimelineEntry,
	type ViewOrder
} from '../../franchise';
import type { FilmSummary, MediaScope } from '../../types';
import type { CatalogOptions } from '../catalog/common';
import { franchiseContinuities, franchises } from '../db/schema';
import type { Db } from '../db/types';
import { parseQuery } from '../reco/parse';
import { ALIASES, franchiseTitle, PARTS } from './featured';
import { getFranchise } from './queries';

const norm = (s: string) =>
	s
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9 ]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
const NOISE = new Set([
	'the',
	'of',
	'a',
	'an',
	'and',
	'films',
	'film',
	'movies',
	'tv',
	'shows',
	'series',
	'franchise',
	'franchises',
	'saga'
]);
const core = (name: string) =>
	norm(name)
		.split(' ')
		.filter((w) => !NOISE.has(w));

/** Initials of the leading three-plus words: "Marvel Cinematic Universe" -> mcu. */
function acronyms(words: string[]): string[] {
	const out: string[] = [];
	for (let k = 3; k <= words.length; k++)
		out.push(
			words
				.slice(0, k)
				.map((w) => w[0])
				.join('')
		);
	return out;
}

let cache: {
	at: number;
	rows: { slug: string; name: string }[];
	conts: { slug: string; key: string; name: string }[];
} | null = null;
async function loaded(db: Db) {
	if (!cache || Date.now() - cache.at > 10 * 60_000)
		cache = {
			at: Date.now(),
			rows: await db
				.select({ slug: franchises.slug, name: franchises.name })
				.from(franchises)
				.orderBy(asc(franchises.name)),
			conts: await db
				.select({
					slug: franchiseContinuities.franchiseSlug,
					key: franchiseContinuities.key,
					name: franchiseContinuities.name
				})
				.from(franchiseContinuities)
		};
	return cache;
}
/** Test hook: the franchise list is cached per process. */
export const resetFranchiseCache = () => (cache = null);

/**
 * The stored franchise a request names: its words appear in the text, or it is the name's initials. A file that holds
 * several separate franchises ("A Very Special Love" inside the Filipino franchises) is found by a continuity's name,
 * and `continuity` then limits the answer to it (or to a group, for a name in PARTS). Longest match wins.
 */
export async function namedFranchise(db: Db, text: string, query = '') {
	const t = ` ${core(text).join(' ')} `;
	const tokens = new Set(norm(text).split(' '));
	const lone = core(query);
	const first = lone.length === 1 && lone[0].length >= 5 ? lone[0] : null;
	// A capitalised word ("What Marvel movie ...") names a franchise by its first word, when only one franchise starts with it.
	// Not when the request is already about a genre, country or origin ("Filipino horror"): that word is a description.
	const f = parseQuery(text);
	const descriptive = f.origin || f.countries?.length || f.genres.length;
	// "get into marvel, what order": a lower-case name counts when the request is about watching order or where to start.
	const orderish =
		/\b(?:order|where (?:do i|to) (?:start|begin)|get into|marathon|binge|chronolog\w*|timeline)\b/i.test(
			text
		);
	const proper = new Set(
		descriptive
			? []
			: (text.match(orderish ? /\b[\p{L}\p{N}]{6,}/gu : /\b[A-Z][\p{L}\p{N}]{5,}/gu) ?? []).map(
					(w) => norm(w)
				)
	);
	const { rows, conts } = await loaded(db);
	const starts = (w: string) => rows.filter((r) => core(r.name)[0] === w).length;
	let best: { slug: string; name: string; continuity: string | null; score: number } | null = null;
	const take = (slug: string, name: string, continuity: string | null, score: number) => {
		if (score && (!best || score > best.score)) best = { slug, name, continuity, score };
	};
	for (const f of rows) {
		const words = core(f.name);
		const phrase = words.join(' ');
		take(
			f.slug,
			f.name,
			null,
			phrase.length >= 4 && !(descriptive && words.length < 2) && t.includes(` ${phrase} `)
				? phrase.length
				: acronyms(words).some((a) => a.length >= 3 && tokens.has(a))
					? 3
					: (first && words[0] === first) ||
						  (words[0] && proper.has(words[0]) && starts(words[0]) === 1)
						? 1
						: 0
		);
	}
	for (const f of rows)
		for (const alias of ALIASES[f.slug] ?? []) {
			const phrase = core(alias).join(' ');
			// A short one counts only as written ("DC movies"): "set in Washington DC" is a place.
			const said =
				phrase.length >= 4
					? t.includes(` ${phrase} `)
					: ` ${norm(text)} `.includes(` ${norm(alias)} `);
			if (said) take(f.slug, f.name, null, phrase.length);
		}
	for (const p of PARTS) {
		const f = rows.find((r) => r.slug === p.slug);
		const phrase = core(p.name).join(' ');
		if (f && t.includes(` ${phrase} `)) take(p.slug, f.name, p.group, phrase.length);
	}
	for (const c of conts) {
		const phrase = core(c.name).join(' ');
		const f = rows.find((r) => r.slug === c.slug);
		if (f && phrase.length >= 6 && t.includes(` ${phrase} `))
			take(c.slug, f.name, c.key, phrase.length);
	}
	return best as { slug: string; name: string; continuity: string | null } | null;
}

const STORY =
	/\b(?:chronolog\w*|story order|in[- ]universe|timeline order|by timeline|story timeline)\b/;
const NEXT =
	/\b(?:next|watch next|where (?:do|should) i (?:start|continue)|what(?:'s| is) next|should i watch)\b/;
export const wantsStoryOrder = (text: string) => STORY.test(text.toLowerCase());
export const wantsNext = (text: string) => NEXT.test(text.toLowerCase());

export type FranchiseNote =
	{ kind: 'franchise_no_story' } | { kind: 'franchise_signin' } | { kind: 'franchise_done' };

export interface FranchisePicks {
	slug: string;
	name: string;
	order: ViewOrder;
	films: { film: FilmSummary; reason: string }[];
	notes: FranchiseNote[];
}

const MAX_PICKS = 12;

/** Films of the named franchise in the order asked for. `watched` is the signed-in viewer's log for these films. */
export async function franchisePicks(
	db: Db,
	slug: string,
	text: string,
	o: CatalogOptions,
	who: { userId?: string },
	only: string | null = null,
	/** Films already shown: "more" reads the list this much further. */
	further = 0,
	/** What was asked for. Nothing said: the films, or the shows where there are none. */
	kind?: MediaScope
): Promise<FranchisePicks | null> {
	const f = await getFranchise(db, slug, o, who.userId);
	if (!f) return null;
	if (only) f.entries = f.entries.filter((e) => e.continuity === only || e.group === only);
	const name =
		[...f.continuities, ...f.groups].find((c) => c.key === only)?.name ?? franchiseTitle(f);
	const notes: FranchiseNote[] = [];
	const hasStory = f.entries.some((e) => e.storyOrder !== null);
	let order: ViewOrder = 'release';
	let continuity: string | null = null;
	if (wantsStoryOrder(text)) {
		if (hasStory) {
			order = 'story';
			const t = ` ${norm(text)} `;
			const conts = f.continuities.filter((c) =>
				f.entries.some((e) => e.continuity === c.key && e.storyOrder !== null)
			);
			continuity =
				conts.find((c) => core(c.name).length && t.includes(` ${core(c.name).join(' ')} `))?.key ??
				conts[0]?.key ??
				null;
		} else notes.push({ kind: 'franchise_no_story' });
	}
	const [narrowest] = viewsOf(f.entries);
	const view = arrange(f.entries, {
		order,
		show: kind === 'show' || kind === 'all' ? 'titles' : kind === 'film' ? 'movies' : narrowest,
		continuity
	});
	// One place per title: a show whose seasons are placed apart is recommended once.
	const once = new Set<string>();
	const pool = view.items.filter(
		(e) =>
			e.film &&
			(kind !== 'show' || e.film.kind === 'show') &&
			!once.has(e.film.id) &&
			once.add(e.film.id)
	);
	let items: TimelineEntry[] = pool;
	const label = order === 'story' ? 'story order' : 'release order';
	const reasonOf = (e: TimelineEntry, i: number) =>
		`${order === 'story' && e.storyOrder !== null ? `Story position ${e.storyOrder}` : `#${i + 1}`} in ${label}${e.confidence === 'uncertain' ? ' (placement uncertain)' : ''}`;

	if (wantsNext(text)) {
		if (!who.userId) notes.push({ kind: 'franchise_signin' });
		else {
			const next = nextUnwatched(items);
			if (!next) notes.push({ kind: 'franchise_done' });
			else {
				const at = items.indexOf(next);
				items = items.slice(at);
				const done = pool.filter((e) => e.watched).length;
				return {
					slug: f.slug,
					name,
					order,
					notes,
					films: items.slice(0, MAX_PICKS + further).map((e, i) => ({
						film: e.film!,
						reason:
							i === 0
								? `Next unwatched in ${label}; you have watched ${done} of ${pool.length}`
								: `Then, #${at + i + 1} in ${label}`
					}))
				};
			}
		}
	}
	return {
		slug: f.slug,
		name,
		order,
		notes,
		films: items
			.slice(0, MAX_PICKS + further)
			.map((e, i) => ({ film: e.film!, reason: reasonOf(e, i) }))
	};
}
