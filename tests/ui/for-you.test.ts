import { beforeEach, expect, it } from 'vitest';
import { clearSeen, loadSeen, saveSeen, withShown } from '../../src/lib/for-you';

const m = new Map<string, string>();
beforeEach(() => {
	m.clear();
	(globalThis as unknown as { sessionStorage: unknown }).sessionStorage = {
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => void m.set(k, v),
		removeItem: (k: string) => void m.delete(k)
	};
});

it('remembers shown films for one account only, until sign-out', () => {
	saveSeen('a', ['Q1', 'Q2']);
	expect(loadSeen('a')).toEqual(['Q1', 'Q2']);
	expect(loadSeen('b')).toEqual([]);
	clearSeen();
	expect(loadSeen('a')).toEqual([]);
	m.set('ml-for-you-seen', '{oops');
	expect(loadSeen('a')).toEqual([]);
});
it('puts the row on screen last, once, and never sends more than the server takes', () => {
	expect(withShown(['Q1', 'Q2', 'Q3'], ['Q2', 'Q4'])).toEqual(['Q1', 'Q3', 'Q2', 'Q4']);
	const many = Array.from({ length: 300 }, (_, i) => `Q${i}`);
	expect(withShown(many, ['X'])).toHaveLength(240);
	expect(withShown(many, ['X']).at(-1)).toBe('X');
});
