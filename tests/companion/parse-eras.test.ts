import { describe, expect, it } from 'vitest';
import { parseQuery } from '../../src/lib/server/reco/parse';

describe('parts of a decade', () => {
	it.each([
		['rom coms from the early 2000s', 1999, 2004],
		['best late 90s romantic comedies', 1995, 2000],
		['mid 90s thrillers', 1992, 1997],
		['comedies from the 90s', 1989, 2000]
	])('%s', (text, after, before) => {
		const q = parseQuery(text);
		expect([q.after, q.before]).toEqual([after, before]);
	});
});
