// Thin Cloudflare Workers AI client. accountId, token and fetch are injected so this never imports env.
import {
	buildMessages,
	companionSchema,
	correctionMessage,
	detectLang,
	fallback,
	finalize,
	neurons,
	validate,
	type Answer,
	type Candidate,
	type ChatMessage,
	type Usage
} from './companion';

export const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const MAX_TOKENS = 350;
const TIMEOUT_MS = 12_000;

export interface CompanionResult {
	answer: Answer;
	usedAi: boolean;
	/** Neurons actually spent; null when a call succeeded without usage data (caller keeps its reservation). */
	neurons: number | null;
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
}): Promise<CompanionResult> {
	const lang = detectLang(a.userText);
	const messages = buildMessages({
		history: a.history,
		userText: a.userText,
		candidates: a.candidates,
		lang
	});
	const response_format = {
		type: 'json_schema',
		json_schema: companionSchema(a.candidates.map((c) => c.id))
	};
	const url = `https://api.cloudflare.com/client/v4/accounts/${a.accountId}/ai/run/${MODEL}`;
	let spent = 0;
	let unknownUsage = false;
	const out = (answer: Answer, usedAi: boolean, quotaExhausted = false): CompanionResult => ({
		answer,
		usedAi,
		neurons: unknownUsage && spent === 0 ? null : spent,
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
			// Timeout or network failure: a retry would only burn more of the 12 s budget.
			return out(fallback(lang, a.candidates), false);
		} finally {
			clearTimeout(timer);
		}
		if (isQuotaError(call)) return out(fallback(lang, a.candidates), false, true);

		const result = call.json?.result;
		const usage: Usage | undefined = result?.usage;
		const cost = neurons(MODEL, usage);
		if (cost === null) unknownUsage = true;
		else spent += cost;

		let raw: unknown = result?.response;
		if (typeof raw === 'string') {
			try {
				raw = JSON.parse(raw);
			} catch {
				raw = null;
			}
		}
		const errs =
			call.status !== 200 ? [`HTTP ${call.status}`] : validate(raw, lang, a.candidates, a.userText);
		if (!errs.length) return out(finalize(raw as Answer, lang, a.candidates), true);

		messages.push(
			{ role: 'assistant', content: JSON.stringify(raw ?? {}) },
			{ role: 'user', content: correctionMessage(errs, lang) }
		);
	}
	return out(fallback(lang, a.candidates), false);
}
