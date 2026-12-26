import { beforeEach, describe, expect, it } from 'vitest';
import {
	clearChatSession,
	loadChatSession,
	saveChatSession,
	syncChatSession
} from '../../src/lib/chat-session';

// sessionStorage as a tab has it: private to the tab, gone when the tab closes (here: when this object is replaced).
class TabStorage {
	m = new Map<string, string>();
	getItem = (k: string) => this.m.get(k) ?? null;
	setItem = (k: string, v: string) => void this.m.set(k, v);
	removeItem = (k: string) => void this.m.delete(k);
}
beforeEach(() => {
	(globalThis as unknown as { sessionStorage: TabStorage }).sessionStorage = new TabStorage();
});

const turns = (n: number) =>
	Array.from({ length: n }, (_, i) => ({ role: 'user' as const, text: `m${i}` }));

describe('assistant chat session (this tab only)', () => {
	it('comes back after navigation or a refresh, with the turns left', () => {
		saveChatSession({ owner: 'u1', turns: turns(3), remaining: 4 });
		const back = loadChatSession<{ text: string }>('u1');
		expect(back?.turns.map((t) => t.text)).toEqual(['m0', 'm1', 'm2']);
		expect(back?.remaining).toBe(4);
	});

	it('is gone when the tab closes (a new tab starts with nothing)', () => {
		saveChatSession({ owner: 'u1', turns: turns(2) });
		(globalThis as unknown as { sessionStorage: TabStorage }).sessionStorage = new TabStorage();
		expect(loadChatSession('u1')).toBeNull();
	});

	it('is never shown to another account or to a signed-out visitor, and is dropped then', () => {
		saveChatSession({ owner: 'u1', turns: turns(2) });
		expect(loadChatSession('u2')).toBeNull();
		expect(loadChatSession('u1')).toBeNull(); // dropped, not just hidden
		saveChatSession({ owner: 'u1', turns: turns(2) });
		syncChatSession('anon'); // signed out in this tab
		expect(loadChatSession('u1')).toBeNull();
	});

	it('keeps it while the same account stays signed in', () => {
		saveChatSession({ owner: 'u1', turns: turns(2) });
		syncChatSession('u1');
		expect(loadChatSession('u1')?.turns).toHaveLength(2);
	});

	it('New chat clears it; only the latest 20 turns are kept; garbage is ignored', () => {
		saveChatSession({ owner: 'u1', turns: turns(30) });
		expect(loadChatSession('u1')?.turns).toHaveLength(20);
		clearChatSession();
		expect(loadChatSession('u1')).toBeNull();
		sessionStorage.setItem('ml-ask-session', '{not json');
		expect(loadChatSession('u1')).toBeNull();
	});
});
