// Which films For You has already shown, so "refresh" can offer others. Kept in this tab only (sessionStorage) and tagged with the
// account, like the assistant chat; signing out clears it. It holds film ids, never sent anywhere but our own refresh request.
const KEY = 'ml-for-you-seen';
/** The server accepts this many; the oldest drop off first and may then come round again. */
const MAX = 240;

export function loadSeen(owner: string): string[] {
	try {
		const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as {
			owner?: string;
			ids?: unknown[];
		} | null;
		if (saved?.owner === owner && Array.isArray(saved.ids))
			return saved.ids.filter((x) => typeof x === 'string').slice(-MAX);
	} catch {
		/* unreadable or blocked: nothing remembered */
	}
	return [];
}

export function saveSeen(owner: string, ids: string[]) {
	try {
		sessionStorage.setItem(KEY, JSON.stringify({ owner, ids: ids.slice(-MAX) }));
	} catch {
		/* storage full or blocked: only this row is avoided next time */
	}
}

export function clearSeen() {
	try {
		sessionStorage.removeItem(KEY);
	} catch {
		/* blocked: nothing was kept */
	}
}

/** Oldest first, the row on screen last: the order the server relies on when it has to start over. */
export const withShown = (seen: string[], shown: string[]) =>
	[...seen.filter((id) => !shown.includes(id)), ...shown].slice(-MAX);
