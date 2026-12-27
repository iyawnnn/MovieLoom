// Recent searches live in this browser only (localStorage) and are never sent anywhere. Like the assistant chat they are tagged
// with the account they belong to, so the next person on a shared computer never sees them.
const KEY = 'ml-recent-searches';
const MAX = 8;

const save = (owner: string, items: string[]) => {
	try {
		if (items.length) localStorage.setItem(KEY, JSON.stringify({ owner, items }));
		else localStorage.removeItem(KEY);
	} catch {
		/* storage full or blocked: nothing is kept */
	}
	return items;
};

export const clearRecent = () => save('', []);

/** Newest first. Someone else's list, or a shape we do not know, is dropped. */
export function loadRecent(owner: string): string[] {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as {
			owner?: string;
			items?: unknown[];
		} | null;
		if (!saved) return [];
		if (saved.owner === owner && Array.isArray(saved.items))
			return saved.items.filter((x) => typeof x === 'string').slice(0, MAX);
	} catch {
		/* unreadable: dropped below */
	}
	return clearRecent();
}

const without = (items: string[], q: string) =>
	items.filter((x) => x.toLowerCase() !== q.toLowerCase());

export const addRecent = (owner: string, q: string) =>
	save(owner, [q, ...without(loadRecent(owner), q)].slice(0, MAX));

export const removeRecent = (owner: string, q: string) =>
	save(owner, without(loadRecent(owner), q));
