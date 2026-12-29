// Thin Cloudflare Workers AI client. accountId, token and fetch are injected so this never imports env.
import { verifiedLines, type Verified } from './claims';
import {
	buildMessages,
	clip,
	companionSchema,
	correctionMessage,
	emptyPicksMessage,
	fallback,
	boundCandidates,
	finalize,
	MAX_USER_BYTES,
	neurons,
	validate,
	withoutClaims,
	type Answer,
	type Candidate,
	type ChatMessage,
	type Match,
	type Usage
} from './companion';

// Chosen from a controlled comparison over identical candidates and prompts (docs/eval/MODELS.md): it answered with picks where
// the previous default (llama-3.3-70b) often said "not found", at a similar neuron cost.
export const MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';
const MAX_TOKENS = 350;
const TIMEOUT_MS = 12_000;

export interface CompanionResult {
	answer: Answer;
	usedAi: boolean;
	/** Neurons known to be spent (calls that reported usage). */
	spent: number;
	/** Requests whose cost is unknown (timeout, network error, no usage data): each is charged a worst case. */
	unknownAttempts: number;
	/** Provider quota or auth error: the caller must open the circuit breaker. */
	quotaExhausted: boolean;
}

interface CfBody {
	errors?: Array<{ code?: number; message?: string }>;
	result?: { response?: unknown; usage?: Usage };
}
interface Call {
	status: number;
	json: CfBody | null;
}

// Assumption: the daily-allocation error carries code 4006 and/or mentions the daily allocation or neurons.
function isQuotaError(c: Call): boolean {
	if ([401, 403, 429].includes(c.status)) return true;
	const errors: Array<{ code?: number; message?: string }> = Array.isArray(c.json?.errors)
		? c.json.errors
		: [];
	return errors.some(
		(e) => e.code === 4006 || /daily free allocation|neurons/i.test(e.message ?? '')
	);
}

export async function askCompanion(a: {
	accountId: string;
	token: string;
	fetch: typeof fetch;
	history: ChatMessage[];
	userText: string;
	candidates: Candidate[];
	timeoutMs?: number;
	/** Candidates were pre-filtered to fit the request: a model that still picks nothing is not trusted (see below). */
	structured?: boolean;
	/** What retrieval matched, so the template fallback claims no more than that. */
	match?: Match;
	avoid?: string[];
	/** What retrieval verified for this request: the only claims about violence, the supernatural or twists a reply may make. */
	verified?: Verified;
}): Promise<CompanionResult> {
	// Clamp once, here, so the prompt, the schema and the validation all see the same bounded input.
	const userText = clip(a.userText, MAX_USER_BYTES);
	const candidates = boundCandidates(a.candidates);
	const messages = buildMessages({
		history: a.history,
		userText,
		candidates,
		anchor: a.match?.kind === 'anchor' ? a.match.title : undefined,
		avoid: a.avoid,
		verified: a.verified ? verifiedLines(a.verified) : undefined
	});
	const response_format = {
		type: 'json_schema',
		json_schema: companionSchema(candidates.map((c) => c.id))
	};
	const url = `https://api.cloudflare.com/client/v4/accounts/${a.accountId}/ai/run/${MODEL}`;
	const before = a.history.flatMap((m) => (m.role === 'assistant' ? [m.content] : []));
	let spent = 0;
	let unknownAttempts = 0;
	const out = (answer: Answer, usedAi: boolean, quotaExhausted = false): CompanionResult => ({
		answer,
		usedAi,
		spent,
		unknownAttempts,
		quotaExhausted
	});

	for (let attempt = 0; attempt < 2; attempt++) {
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), a.timeoutMs ?? TIMEOUT_MS);
		let call: Call;
		try {
			const res = await a.fetch(url, {
				method: 'POST',
				headers: { Authorization: `Bearer ${a.token}`, 'Content-Type': 'application/json' },
				body: JSON.stringify({
					messages,
					max_tokens: MAX_TOKENS,
					temperature: 0.2,
					response_format
				}),
				signal: ctrl.signal
			});
			call = { status: res.status, json: (await res.json().catch(() => null)) as CfBody | null };
		} catch {
			// Timeout or network failure: a retry would only burn more of the 12 s budget, and the request
			// may still have been processed and billed, so the cost is unknown.
			unknownAttempts++;
			return out(fallback(candidates, a.match), false);
		} finally {
			clearTimeout(timer);
		}
		if (isQuotaError(call)) return out(fallback(candidates, a.match), false, true);

		const result = call.json?.result;
		const usage: Usage | undefined = result?.usage;
		const cost = neurons(MODEL, usage);
		if (cost === null) unknownAttempts++;
		else spent += cost;

		let raw: unknown = result?.response;
		if (typeof raw === 'string') {
			try {
				raw = JSON.parse(raw);
			} catch {
				raw = null;
			}
		}
		raw = withoutClaims(raw, candidates, userText, a.verified, a.match, before);
		const errs =
			call.status !== 200
				? [`HTTP ${call.status}`]
				: validate(raw, candidates, userText, a.verified);
		if (!errs.length) {
			const answer = finalize(raw as Answer, candidates, a.match);
			// A live eval showed the model answering not_found, or listing films only in cut-off prose, for requests whose
			// candidates already matched by genre. Those candidates are the better answer: serve them, labelled as no AI.
			if (a.structured && !answer.picks.length) {
				if (attempt === 0) {
					// One retry: the model sometimes gives up on a CATALOG that fits (seen live for Tagalog requests).
					messages.push(
						{ role: 'assistant', content: JSON.stringify(raw) },
						{ role: 'user', content: emptyPicksMessage() }
					);
					continue;
				}
				return out(fallback(candidates, a.match), false);
			}
			return out(answer, true);
		}

		messages.push(
			{ role: 'assistant', content: JSON.stringify(raw ?? {}) },
			{ role: 'user', content: correctionMessage(errs) }
		);
	}
	return out(fallback(candidates, a.match), false);
}
