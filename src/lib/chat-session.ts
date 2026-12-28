// The assistant conversation lives in the visitor's tab (sessionStorage): it survives navigation, a refresh and
// switching to another tab, and is gone when this tab closes. Nothing is sent anywhere to keep it. It is tagged with the account
// it belongs to, so signing out, or into another account, in the same tab never shows the previous person's chat.
const KEY = 'ml-ask-session';
const MAX_TURNS = 20;

export interface ChatSession<T> {
	/** Movies or TV Shows, as last chosen. Absent in a chat kept before the choice existed. */
	mode?: 'film' | 'show';
	/** Account id, or 'anon'. */
	owner: string;
	turns: T[];
	remaining?: number;
}

export function clearChatSession() {
	try {
		sessionStorage.removeItem(KEY);
	} catch {
		/* storage blocked: nothing was kept */
	}
}

export function loadChatSession<T>(owner: string): ChatSession<T> | null {
	try {
		const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as ChatSession<T> | null;
		if (!saved || saved.owner !== owner || !Array.isArray(saved.turns)) {
			if (saved) clearChatSession(); // someone else's chat, or a shape we do not know
			return null;
		}
		return { ...saved, turns: saved.turns.slice(-MAX_TURNS) };
	} catch {
		clearChatSession();
		return null;
	}
}

export function saveChatSession<T>(session: ChatSession<T>) {
	try {
		if (!session.turns.length) return clearChatSession();
		sessionStorage.setItem(
			KEY,
			JSON.stringify({ ...session, turns: session.turns.slice(-MAX_TURNS) })
		);
	} catch {
		// Storage full or blocked: the chat simply is not kept across a refresh.
	}
}

/** Called when the signed-in account changes (sign-out, or a different account): drop a chat that is not theirs. */
export function syncChatSession(owner: string) {
	try {
		const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { owner?: string } | null;
		if (saved && saved.owner !== owner) clearChatSession();
	} catch {
		clearChatSession();
	}
}
