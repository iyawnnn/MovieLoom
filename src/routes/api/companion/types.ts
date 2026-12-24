// Wire shapes of POST /api/companion, shared by the handler and the /ask page. Plain data, no server imports.
import type { FilmSummary } from '#lib/types.ts';

export const MAX_COMPANION_PICKS = 5;

/** ai: model answered. fallback: AI was unavailable or declined this turn. off: AI disabled or not configured. */
export type CompanionMode = 'ai' | 'fallback' | 'off';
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
	/** Empty in fallback mode: the template has no reason to give. */
	reason: string;
}
export interface CompanionReply {
	reply: string;
	picks: CompanionPick[];
	notFound: boolean;
	mode: CompanionMode;
	why?: CompanionWhy;
	/** AI turns left today for this user or IP; absent when AI is off. */
	remaining?: number;
	/** Close matches held back by the Mature setting (a count; never named). Absent when none or when it is on. */
	hiddenMature?: number;
	/** 'library': picked from this viewer's own library. 'watched': general picks with their watched films left out. */
	personal?: 'library' | 'watched';
}
export interface HistoryTurn {
	role: 'user' | 'assistant';
	content: string;
}
