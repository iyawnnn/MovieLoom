// The companion turn as a plain function: the route is a thin wrapper, so tests inject the DB, the store and fetch.
import { error } from '@sveltejs/kit';
import { askCompanion } from '#lib/server/ai/workers-ai.ts';
import {
	boundCandidates,
	byteLength,
	decline,
	fallback,
	freshStart,
	isAdultRequest,
	PICKS_DEFAULT,
	MAX_HISTORY,
	MAX_HISTORY_BYTES,
	MAX_USER_BYTES,
	type Answer
} from '#lib/server/ai/companion.ts';
import { createBudget, type BudgetLimits, type UsageStore } from '#lib/server/ai/budget.ts';
import { retrieveCandidates } from '#lib/server/ai/retrieve.ts';
import type { QueryEmbedder } from '#lib/server/catalog/semantic.ts';
import { createQueryEmbedder } from '#lib/server/ai/query-embedder.ts';
import { renderNotes } from '#lib/server/ai/notes.ts';
import { newTopicOnly, sanitizeFilter, type Filter } from '#lib/server/reco/parse.ts';
import type { LookupResult } from '#lib/server/ingest/ondemand.ts';
import type { Db } from '#lib/server/db/types.ts';
import { visitorKey } from '#lib/server/ratelimit.ts';
import { BadRequest } from '#lib/server/library/api.ts';
import { getPickDetails, type PickDetail } from '#lib/server/catalog/pick-detail.ts';
import type { MediaKind } from '#lib/types.ts';
import type { CompanionPick, CompanionReply, CompanionWhy, HistoryTurn } from './types';
import { MAX_COMPANION_PICKS, MAX_SHOWN } from './types';

export interface CompanionEnv {
	db: Db;
	store: UsageStore;
	limits: BudgetLimits;
	/** Without both, AI is treated as off and every answer comes from the catalog. */
	accountId?: string;
	token?: string;
	/** Server secret for hashing client IPs; raw IPs are never stored. */
	ipSecret: string;
	fetch: typeof fetch;
	/** Replaces the Workers AI query embedder (tests and the benchmark). */
	semantic?: QueryEmbedder;
	now?: () => Date;
	/** Imports a film the catalog lacks, within its own daily limits. Absent: only what the catalog holds is used. */
	lookup?: (title: string, who: { userId?: string; ipHash: string }) => Promise<LookupResult>;
}

/** SvelteKit's CSRF check only covers form content types, so a JSON endpoint checks Origin and type itself. */
export function assertSameOriginJson(headers: Headers, origin: string): void {
	if (headers.get('origin') !== origin) error(403, 'Cross-origin request refused');
	if (!headers.get('content-type')?.startsWith('application/json')) error(415, 'JSON only');
}

/** Strict: unknown keys, wrong types and over-long text are rejected, not clipped. Caps match the AI input caps. */
export function parseCompanionBody(body: unknown): {
	message: string;
	history: HistoryTurn[];
	lastYears?: number[];
	shown?: string[];
	intent: Partial<Filter>;
	mode?: MediaKind;
} {
	if (typeof body !== 'object' || body === null || Array.isArray(body))
		throw new BadRequest('body');
	const b = body as Record<string, unknown>;
	const keys = ['message', 'history', 'lastYears', 'shown', 'intent', 'mode'];
	if (Object.keys(b).some((k) => !keys.includes(k))) throw new BadRequest('keys');
	const { mode } = b;
	if (mode !== undefined && mode !== 'film' && mode !== 'show') throw new BadRequest('mode');
	if (typeof b.message !== 'string') throw new BadRequest('message');
	const message = b.message.trim();
	if (!message || byteLength(message) > MAX_USER_BYTES) throw new BadRequest('message');
	const raw = b.history ?? [];
	if (!Array.isArray(raw) || raw.length > MAX_HISTORY) throw new BadRequest('history');
	const history = raw.map((t): HistoryTurn => {
		const o = t as Record<string, unknown> | null;
		if (
			typeof o !== 'object' ||
			o === null ||
			Object.keys(o).some((k) => k !== 'role' && k !== 'content') ||
			(o.role !== 'user' && o.role !== 'assistant') ||
			typeof o.content !== 'string' ||
			!o.content ||
			byteLength(o.content) > MAX_HISTORY_BYTES
		)
			throw new BadRequest('history');
		return { role: o.role, content: o.content };
	});
	const { lastYears, shown } = b;
	if (
		shown !== undefined &&
		(!Array.isArray(shown) ||
			shown.length > MAX_SHOWN ||
			shown.some((id) => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,24}$/.test(id)))
	)
		throw new BadRequest('shown');
	const intent = sanitizeFilter(b.intent);
	if (lastYears === undefined)
		return { message, history, shown: shown as string[] | undefined, intent, mode };
	if (
		!Array.isArray(lastYears) ||
		lastYears.length > MAX_COMPANION_PICKS ||
		lastYears.some((year) => !Number.isInteger(year) || year < 1000 || year > 9999)
	)
		throw new BadRequest('lastYears');
	return { message, history, lastYears, shown: shown as string[] | undefined, intent, mode };
}

const ipHash = visitorKey;

export async function handleCompanion(
	env: CompanionEnv,
	req: { body: unknown; ip: string; userId?: string }
): Promise<CompanionReply> {
	const reply = await answerTurn(env, req);
	if (!reply.picks.length) return reply;
	// The overview and runtime come from the catalog, never from the model; a failed lookup leaves the card without them.
	const detail: Record<string, PickDetail> = await getPickDetails(
		env.db,
		reply.picks.map((p) => p.film.id)
	).catch(() => ({}));
	for (const p of reply.picks) {
		p.overview = detail[p.film.id]?.overview ?? null;
		p.runtime = detail[p.film.id]?.runtime ?? null;
	}
	return reply;
}

async function answerTurn(
	env: CompanionEnv,
	req: { body: unknown; ip: string; userId?: string }
): Promise<CompanionReply> {
	const {
		message,
		history,
		lastYears,
		shown,
		intent: carried,
		mode: medium
	} = parseCompanionBody(req.body);
	const now = env.now ?? (() => new Date());
	const previousText = [...history].reverse().find((h) => h.role === 'user')?.content;
	// Explicit or adult requests are not served: no retrieval, no AI call, no films.
	if (isAdultRequest(message))
		return {
			reply: decline().reply,
			picks: [],
			notFound: true,
			mode: 'fallback',
			why: 'declined'
		};
	const who = { userId: req.userId, ipHash: ipHash(req.ip, env.ipSecret) };
	// "Let's discuss a different movie": clear what the conversation was about and ask what comes next. No search, no AI.
	if (newTopicOnly(message))
		return {
			reply: freshStart().reply,
			picks: [],
			notFound: false,
			mode: 'catalog',
			intent: {}
		};
	let retrieved: Awaited<ReturnType<typeof retrieveCandidates>> | null = null;
	try {
		retrieved = await retrieveCandidates(env.db, message, {
			previousText,
			lastYears,
			shown,
			intent: carried,
			mode: medium,
			seed: `${shown?.length ?? 0}:${now().toISOString().slice(0, 13)}`,
			semantic:
				env.semantic ??
				createQueryEmbedder({
					accountId: env.accountId,
					token: env.token,
					fetch: env.fetch,
					store: env.store,
					limits: env.limits,
					whoScope: who.userId ? `user:${who.userId}` : `ip:${who.ipHash}`,
					now: env.now
				}),
			lookup: env.lookup ? (title) => env.lookup!(title, who) : undefined,
			userId: who.userId
		});
	} catch {
		// Catalog unreachable: say so, honestly, without an AI call (there is nothing to ground it on).
	}
	const candidates = retrieved?.candidates ?? [];
	const films = retrieved?.films ?? new Map<string, CompanionPick['film']>();
	const structured = retrieved?.structured ?? false;
	const match = retrieved?.match;
	// The request describes a story or a title to be like: a weak match is worse than a shorter list.
	const particular = !!(retrieved?.intent.query || match?.kind === 'anchor');

	const intent = retrieved?.intent;
	// How many cards: what was asked for ("five more"), else a screenful; "more" is a smaller step.
	const want = Math.min(
		Math.max(intent?.count ?? (intent?.more ? 5 : PICKS_DEFAULT), 1),
		MAX_COMPANION_PICKS
	);
	const ruledOut = [...(intent?.excludeGenres ?? []), ...(intent?.excludeTerms ?? [])];

	const finish = (
		answer: Answer,
		mode: CompanionReply['mode'],
		why?: CompanionWhy,
		remaining?: number
	): CompanionReply => {
		const seen = new Set<string>();
		const picks: CompanionPick[] = [];
		for (const p of answer.picks) {
			const film = films.get(p.id); // only retrieved films can be shown
			if (film && !seen.has(p.id)) {
				seen.add(p.id);
				const reason =
					retrieved?.reasons.get(p.id) ?? (typeof p.reason === 'string' ? p.reason : '');
				picks.push({ film, reason });
			}
		}
		// What the model read and left out does not fit; "Show more" must not bring it back.
		const chosen = new Set(seen);
		if (intent && mode === 'ai' && particular)
			intent.skip = boundCandidates(candidates).flatMap((c) => (chosen.has(c.id) ? [] : [c.id]));
		// Every candidate of a genre or era search already fits, so a model that named fewer than a screenful is topped up
		// from the same ranked list, never from outside it.
		if (structured && !particular && picks.length && !answer.not_found)
			for (const c of candidates) {
				if (picks.length >= want) break;
				const film = films.get(c.id);
				if (film && !seen.has(c.id)) {
					seen.add(c.id);
					picks.push({ film, reason: retrieved?.reasons.get(c.id) ?? '' });
				}
			}
		picks.splice(want);
		// "These picks may not reflect it" has nothing to be about once there are no more films.
		const notes = retrieved && (picks.length || !intent?.more) ? renderNotes(retrieved.notes) : '';
		return {
			reply: notes ? `${answer.reply} ${notes}` : answer.reply,
			picks,
			notFound: answer.not_found || !picks.length,
			mode,
			...(retrieved?.personal ? { personal: retrieved.personal } : {}),
			// The resolved request travels back to the client so the next turn starts from it, not from re-reading the chat.
			...(intent ? { intent: sanitizeFilter(intent) } : {}),
			...(match?.kind === 'other_mode' ? { switchTo: match.to } : {}),
			...(candidates.length - (mode === 'ai' ? (intent?.skip?.length ?? 0) : 0) > picks.length &&
			picks.length &&
			match?.kind !== 'loose'
				? { hasMore: true }
				: {}),
			...(why ? { why } : {}),
			...(remaining === undefined ? {} : { remaining })
		};
	};
	const templated = () => fallback(candidates, match, { count: want });

	if (!retrieved) return finish(templated(), 'fallback', 'failed');
	// "More", "five more": the same request again, minus what was shown. The catalog answers; no AI turn is spent. A request
	// that matched nothing in particular has no more of the same to give.
	if (intent?.more && (structured || shown?.length))
		return finish(
			fallback(match?.kind === 'loose' ? [] : candidates, match, { count: want, more: true }),
			'catalog'
		);
	if (!candidates.length) return finish(templated(), 'fallback', 'no_match');
	if (!env.accountId || !env.token || !env.limits.enabled)
		return finish(templated(), 'off', 'disabled');

	const budget = createBudget(env.store, env.limits, now);
	const day = now().toISOString().slice(0, 10);
	const turnScope = who.userId ? `user:${who.userId}` : `ip:${who.ipHash}`;
	const turnMax = who.userId ? env.limits.userTurnsPerDay : env.limits.ipTurnsPerDay;
	const remaining = async () => Math.max(0, turnMax - (await env.store.get(turnScope, day)));

	let r;
	try {
		r = await budget.reserve(who);
	} catch {
		return finish(templated(), 'fallback', 'failed'); // usage store unreachable: serve without AI
	}
	if (!r.ok) {
		const left = r.reason === 'user_limit' || r.reason === 'ip_limit' ? 0 : await remaining();
		return finish(templated(), r.reason === 'disabled' ? 'off' : 'fallback', r.reason, left);
	}

	const result = await askCompanion({
		accountId: env.accountId,
		token: env.token,
		fetch: env.fetch,
		history,
		userText: message,
		candidates,
		structured,
		match,
		avoid: ruledOut,
		verified: retrieved?.verified
	}).catch(() => null);
	// Settle the books first: a cost we cannot see is charged in full, and a quota error stops AI for the day.
	await budget
		.reconcile(r.ticket, result ?? { spent: 0, unknownAttempts: 1 })
		.catch(() => undefined);
	if (result?.quotaExhausted) await budget.tripBreaker().catch(() => undefined);

	const left = await remaining().catch(() => undefined);
	if (result?.usedAi) return finish(result.answer, 'ai', undefined, left);
	return finish(
		result?.answer ?? templated(),
		'fallback',
		result?.quotaExhausted ? 'breaker' : 'failed',
		left
	);
}
