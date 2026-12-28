// What "Show more" and "Different picks" send. The assistant reads "more" as "the same request, without the films already
// shown" and answers it from the catalog, so neither costs an AI turn.
interface Asked {
	role: 'user' | 'assistant';
	text: string;
	/** Set when a button's words are shown instead of what was sent. */
	sent?: string;
	reply?: { intent?: Record<string, unknown> };
}

/** "Newer ones": means something only beside the answer before it, so saying it again would narrow the search twice. */
const RELATIVE =
	/\b(?:newer|older|earlier|later|shorter|longer|less|fewer|instead|these|those|them|it)\b/i;
const MAX = 480; // bytes; the server takes 500 with the ending

/**
 * The person's own last request with "more" on the end: a name, a franchise or "similar to X" is not in the carried intent
 * and would be forgotten by a bare "more". A relative refinement is all in the intent, unless it is about a film.
 */
export function followUp(turns: Asked[], more = 'more'): string {
	const asked = turns.findLast((t) => t.role === 'user' && !t.sent)?.text ?? '';
	const anchored = !!turns.findLast((t) => t.reply)?.reply?.intent?.anchor;
	if (!asked || (RELATIVE.test(asked) && !anchored)) return more;
	if (new TextEncoder().encode(asked).length > MAX) return more;
	return `${asked}, ${more}`;
}
