import { expect, it } from 'vitest';
import { SPOILER } from '../../src/lib/server/ai/retrieve';

it('keeps a keyword that gives a story away off the reason for a pick, and lets the subject through', () => {
	for (const k of [
		'twist ending',
		'hidden identity',
		'identity swap',
		'impostor',
		'double cross',
		'betrayal by friend',
		'false memory',
		'hallucination',
		'human clone',
		'faked death',
		'villain arrested'
	])
		expect(SPOILER.test(k), k).toBe(true);
	for (const k of [
		'survival',
		'time loop',
		'found family',
		'small town',
		'grief',
		'heist',
		'cyclone',
		'fake dating',
		'vending machine'
	])
		expect(SPOILER.test(k), k).toBe(false);
});
