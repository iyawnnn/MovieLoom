import { expect, it } from 'vitest';
import { followUp } from '../../src/lib/follow-up';

const user = (text: string, sent?: string) => ({ role: 'user' as const, text, sent });
const answer = (intent = {}) => ({ role: 'assistant' as const, text: 'ok', reply: { intent } });

it('asks for more of what the person last asked for, whatever buttons were pressed since', () => {
	expect(followUp([user('Jane Example movies'), answer()])).toBe('Jane Example movies, more');
	const later = [
		user('a'),
		answer(),
		user('horror'),
		answer(),
		user('Different picks', 'x'),
		answer()
	];
	expect(followUp(later, 'six more')).toBe('horror, six more');
});
it('does not repeat a relative refinement, unless it is about a film', () => {
	expect(followUp([user('horror'), answer(), user('newer ones'), answer()])).toBe('more');
	expect(followUp([user('like Heat but newer'), answer({ anchor: 'Heat' })])).toBe(
		'like Heat but newer, more'
	);
});
it('stays inside the size the server accepts', () => {
	expect(followUp([user('é'.repeat(245)), answer()])).toBe('more');
});
