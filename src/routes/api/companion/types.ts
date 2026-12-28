// Wire shapes of POST /api/companion, shared by the handler and the /ask page. Plain data, no server imports.
import type { FilmSummary, MediaKind } from '#lib/types.ts';

export const MAX_COMPANION_PICKS = 8;
/** Films already shown that a request can name, so none comes back. Far more than a long conversation shows. */
export const MAX_SHOWN = 400;

/** ai: model answered. fallback: AI was unavailable or declined this turn. off: AI disabled or not configured. */
/** catalog: answered from the catalog by design ("more", a change of subject), so no AI turn was needed or spent. */
export type CompanionMode = 'ai' | 'fallback' | 'off' | 'catalog';
/** Why mode is not 'ai'. 'no_match' means nothing in the catalog fit, so no AI call was made. */
export type CompanionWhy =
	| 'disabled'
	| 'declined'
	| 'breaker'
	| 'user_limit'
	| 'ip_limit'
	| 'rate'
	| 'budget'
	| 'failed'
	| 'no_match';

export interface CompanionPick {
	film: FilmSummary;
	/** Why it was picked, only when that adds something the card does not already show (a matched tag, "Like X"). Often empty. */
	reason: string;
	/** Short spoiler-free overview and runtime in minutes, attached after the turn from the catalog. */
	overview?: string | null;
	runtime?: number | null;
}
export interface CompanionReply {
	reply: string;
	picks: CompanionPick[];
	notFound: boolean;
	mode: CompanionMode;
	why?: CompanionWhy;
	/** AI turns left today for this user or IP; absent when AI is off. */
	remaining?: number;
	/** 'library': picked from this viewer's own library. 'watched': general picks with their watched films left out. */
	personal?: 'library' | 'watched';
	/** What this turn understood the request to be. Send it back with the next message so a follow-up keeps it. */
	intent?: Record<string, unknown>;
	/** The request is for the kind that is not selected: the page offers to ask it again there. */
	switchTo?: MediaKind;
	/** More films fit than are shown: "Show more" fetches them without an AI turn. */
	hasMore?: boolean;
}
export interface HistoryTurn {
	role: 'user' | 'assistant';
	content: string;
}
