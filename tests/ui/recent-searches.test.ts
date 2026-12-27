import { beforeEach, describe, expect, it } from 'vitest';
import { addRecent, clearRecent, loadRecent, removeRecent } from '../../src/lib/recent-searches';

const m = new Map<string, string>();
beforeEach(() => {
	m.clear();
	(globalThis as unknown as { localStorage: unknown }).localStorage = {
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => void m.set(k, v),
		removeItem: (k: string) => void m.delete(k)
	};
});

describe('recent searches (this browser only)', () => {
	it('keeps the newest eight, once each whatever the case', () => {
		for (let i = 0; i < 10; i++) addRecent('u1', `film ${i}`);
		expect(addRecent('u1', 'FILM 5')).toEqual(
			['FILM 5', 'film 9', 'film 8', 'film 7', 'film 6', 'film 4', 'film 3', 'film 2'] // eight
		);
		expect(removeRecent('u1', 'film 9')).not.toContain('film 9');
		clearRecent();
		expect(loadRecent('u1')).toEqual([]);
	});
	it('is never shown to another account or a signed-out visitor, and is dropped then', () => {
		addRecent('u1', 'dune');
		expect(loadRecent('anon')).toEqual([]);
		expect(loadRecent('u1')).toEqual([]);
	});
	it('survives broken or blocked storage', () => {
		m.set('ml-recent-searches', '{oops');
		expect(loadRecent('u1')).toEqual([]);
		(globalThis as unknown as { localStorage: unknown }).localStorage = undefined;
		expect(addRecent('u1', 'dune')).toEqual(['dune']);
	});
});
