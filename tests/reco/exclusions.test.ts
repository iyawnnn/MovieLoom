import { describe, expect, it } from 'vitest';
import { parseQuery } from '../../src/lib/server/reco/parse';

const ASK = 'recommend horror movies without ghosts, demons, or supernatural elements';

describe('explicit exclusions are hard constraints, never positive ones', () => {
	it('reads a list of exclusions after "without"', () => {
		const f = parseQuery(ASK);
		expect(f.genres).toEqual(['horror']);
		expect(f.excludeGenres).toContain('supernatural');
		// the bug: "supernatural" was read as something the viewer wants
		expect(f.themes ?? []).not.toContain('supernatural');
	});
	it('does not turn an excluded word into a wanted genre', () => {
		const f = parseQuery('thrillers but no horror, no gore');
		expect(f.genres).toEqual(['thriller']);
		expect(f.excludeGenres).toContain('horror');
	});
	it('a follow-up keeps earlier exclusions, a new topic drops them', () => {
		const first = parseQuery(ASK);
		expect(parseQuery('something shorter', first).excludeGenres).toContain('supernatural');
		expect(parseQuery('actually show me comedies', first).excludeGenres ?? []).toEqual([]);
	});
});
