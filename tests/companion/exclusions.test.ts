// Exclusions are hard constraints: a film passes only on evidence, and silence in the catalog is not evidence.
import { afterAll, describe, expect, it } from 'vitest';
import { retrieveCandidates } from '../../src/lib/server/ai/retrieve';
import { filmText } from '../../src/lib/server/db/schema';
import { testDb } from '../helpers/db';
import { addFilm } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);

const lead = (filmId: string, text: string) =>
	db
		.insert(filmText)
		.values({ filmId, lead: text, pageTitle: filmId, pageUrl: `https://example.test/${filmId}` });
const horror = (id: string, extra: string[], text: string | null, year = 2000) =>
	addFilm(db, id, { titleOriginal: `Dread ${id}`, genres: ['horror film', ...extra], year }).then(
		() => (text ? lead(id, text) : undefined)
	);

await horror(
	'CLEAN',
	['slasher film'],
	'A 2001 slasher horror film about a masked killer at a summer camp.'
);
await horror('SHARK', [], 'A 2016 survival horror film about a surfer and a shark.', 2016);
await horror('LABEL', ['supernatural horror film'], 'A 1980 horror film set in a hotel.', 1980);
await horror(
	'TEXT',
	['psychological horror film'],
	'A 2006 horror film about a haunted house.',
	2006
);
await horror('NOLEAD', ['slasher film'], null, 1999);
await horror('NOEVIDENCE', [], 'A 2013 science fiction thriller set in orbit.', 2013);
await addFilm(db, 'GHOSTBUSTERS', {
	titleOriginal: 'Ghostbusters',
	genres: ['horror film', 'slasher film'],
	year: 1984
});
await lead('GHOSTBUSTERS', 'A 1984 comedy about a team of scientists.');

const ask = (text: string, o = {}) => retrieveCandidates(db, text, o);
const ids = (r: Awaited<ReturnType<typeof ask>>) => r.candidates.map((c) => c.id).sort();

describe('horror without ghosts, demons or supernatural elements', () => {
	const prompt = 'recommend horror movies without ghosts, demons, or supernatural elements';
	it('keeps only films the catalog can show are free of them', async () => {
		const r = await ask(prompt);
		expect(ids(r)).toEqual(['CLEAN', 'SHARK']);
	});
	it('leaves out a film with a supernatural label, a haunted lead, a ghost in the title, no lead, or no horror evidence', async () => {
		const r = new Set(ids(await ask(prompt)));
		for (const out of ['LABEL', 'TEXT', 'GHOSTBUSTERS', 'NOLEAD', 'NOEVIDENCE'])
			expect(r.has(out), out).toBe(false);
	});
	it('says plainly that few films could be verified', async () => {
		const r = await ask(prompt);
		expect(r.notes).toContainEqual(expect.objectContaining({ kind: 'few_verified', count: 2 }));
	});
	it('does not ask for supernatural films: the exclusion never becomes a theme', async () => {
		const r = await ask(prompt);
		expect(r.intent.themes ?? []).not.toContain('supernatural');
		expect(r.intent.excludeGenres).toContain('supernatural');
	});
});

describe('follow-ups carry the constraints and never repeat a film', () => {
	const first = 'horror movies without ghosts or supernatural elements';
	it('"more" returns the other matching films, with the exclusions intact', async () => {
		const r1 = await ask(first);
		const r2 = await ask('more', { intent: r1.intent, shown: ['CLEAN'] });
		expect(r2.intent.more).toBe(true);
		expect(ids(r2)).toEqual(['SHARK']);
	});
	it('a new topic does not inherit the exclusions', async () => {
		const r1 = await ask(first);
		const r2 = await ask('show me horror movies', { intent: r1.intent });
		expect(r2.intent.excludeGenres ?? []).toEqual([]);
		expect(ids(r2)).toContain('LABEL');
	});
	it('"something newer" is judged against what was shown', async () => {
		const r1 = await ask(first);
		const r2 = await ask('something newer', {
			intent: r1.intent,
			shown: ['CLEAN'],
			lastYears: [2001]
		});
		expect(ids(r2)).toEqual(['SHARK']);
	});
});
