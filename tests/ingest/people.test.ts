import { afterAll, expect, it } from 'vitest';
import { people } from '../../src/lib/server/db/schema';
import { linkPeople } from '../../src/lib/server/ingest/people';
import { addPerson } from '../catalog/seed';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);

it('joins a TMDB person to the one Wikidata item that names it, and asks once', async () => {
	for (const id of ['T1', 'T2', 'T3', 'Q7']) await addPerson(db, id, id);
	const asked: string[] = [];
	const row = (q: string, t: string) => ({
		p: { value: `http://www.wikidata.org/entity/${q}` },
		t: { value: t }
	});
	const o = {
		userAgent: 'test',
		sleep: async () => {},
		now: () => Date.parse('2026-12-28'),
		limiter: { next: 0 },
		fetch: ((_: unknown, init: RequestInit) => {
			asked.push(new URLSearchParams(init.body as string).get('query')!);
			// T2 is claimed by two items.
			return Promise.resolve(
				Response.json({
					results: { bindings: [row('Q7', '1'), row('Q8', '2'), row('Q9', '2')] }
				})
			);
		}) as unknown as typeof fetch
	};
	expect(await linkPeople(db, o)).toEqual({ asked: 3, linked: 1 });
	expect(asked[0]).toContain('"1" "2" "3"');
	const same = Object.fromEntries(
		(await db.select().from(people)).map((p) => [
			p.id,
			(p.src as { sameAs?: { value: string | null } }).sameAs?.value
		])
	);
	expect(same).toEqual({ T1: 'Q7', T2: null, T3: null, Q7: undefined });
	expect(await linkPeople(db, o)).toEqual({ asked: 0, linked: 0 });
	expect(asked).toHaveLength(1);
});
