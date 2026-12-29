import { expect, it } from 'vitest';
import { notableFilmsQuery } from '../../src/lib/server/ingest/notable';

it('asks for animated films as well as films, once each', () => {
	const q = notableFilmsQuery(40);
	expect(q).toContain('VALUES ?class { wd:Q11424 wd:Q202866 }');
	expect(q).toContain('SELECT DISTINCT ?film');
	expect(q).toContain('?links >= 40');
	expect(() => notableFilmsQuery(0)).toThrow();
});
