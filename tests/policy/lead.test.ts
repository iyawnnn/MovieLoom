import { describe, expect, it } from 'vitest';
import { leadClears, readLead } from '../../src/lib/server/policy/lead';
import { classifyFilm } from '../../src/lib/server/policy/tier';

const horror =
	'Dagim (lit. "Fog") is a 2010 Filipino horror film directed by Joaquin Pedro Valdes, starring Marc Abaya and Martin del Rosario.';

describe('leadClears', () => {
	it('clears an ordinary genre film with nothing sexual in it', () => {
		expect(leadClears(horror)).toBe(true);
		expect(
			leadClears(
				'Bulong is a 2011 Filipino comedy horror film directed by Chito S. Roño from an original story concept.'
			)
		).toBe(true);
	});
	it('does not clear pure drama or romance: those are how low-detail adult titles are described', () => {
		expect(
			leadClears(
				'Some Title is a 2021 Philippine drama film directed by A. Person and starring B. Actor and C. Actress.'
			)
		).toBe(false);
		expect(
			leadClears(
				'Some Title is a 2021 Philippine romance film directed by A. Person and starring B. Actor and C. Actress.'
			)
		).toBe(false);
	});
	it('holds anything with sexual wording, anywhere in the lead', () => {
		for (const w of [
			'erotic thriller',
			'sex comedy',
			'softcore',
			'pornographic',
			'sexy',
			'nudity',
			'Vivamax'
		])
			expect(
				leadClears(
					`X is a 2015 ${w} film directed by A. Person and starring B. Actor and C. Actress in Manila.`
				)
			).toBe(false);
		expect(leadClears(`${horror} It was released by Vivamax.`)).toBe(false);
		expect(leadClears(`${horror} The film contains graphic nudity.`)).toBe(false);
	});
	it('holds the wider spellings: sexual, soft-core, x-rated, bold films, adult entertainment', () => {
		for (const w of [
			'sexual content',
			'soft-core',
			'x-rated',
			'bold film',
			'adult entertainment',
			'naked',
			'sex'
		])
			expect(leadClears(`${horror} The film features ${w}.`)).toBe(false);
	});
	it('reads the genre from the description only, never from the plot', () => {
		expect(
			leadClears(
				'Some Title is a 2021 Philippine drama film directed by A. Person. In it a man hunts a killer in a horror house, a thriller chase.'
			)
		).toBe(false);
	});
	it('does not mistake names and studios for adult words (Bomback, Bombay, Bold Films)', () => {
		expect(
			readLead(
				'Unstoppable is a 2010 American action thriller film written by Mark Bomback, produced by Bold Films and set in Bombay.'
			).sexual
		).toBe(false);
		expect(
			leadClears(
				'Unstoppable is a 2010 American action thriller film written by Mark Bomback, produced by Bold Films and set in Bombay.'
			)
		).toBe(true);
	});
	it('takes the genre from the description, not the title', () => {
		expect(
			leadClears(
				'Family Plot is a 2021 Philippine drama film directed by A. Person and starring B. Actor and C. Actress.'
			)
		).toBe(false);
	});
	it('needs a usable lead: missing, empty and stub text clear nothing', () => {
		for (const l of [null, undefined, '', 'A horror film.', 42 as unknown as string])
			expect(leadClears(l)).toBe(false);
	});
});

describe('classifyFilm with a lead', () => {
	const base = { id: 'Q1', cert: null, genres: [], awards: 0, distributors: [] };
	const ctx = { canon: new Map(), distributors: new Set<string>() };
	it('puts a cleared unrated film in the Mature opt-in pool, never the default pool', () => {
		expect(classifyFilm({ ...base, lead: horror }, ctx)).toEqual({ tier: 'A', mature: true });
	});
	it('does nothing without a lead', () => {
		expect(classifyFilm(base, ctx)).toEqual({ tier: 'B', mature: false });
	});
	it('an adult signal or label still wins', () => {
		expect(
			classifyFilm({ ...base, lead: horror, adultSignals: ['class: erotic film'] }, ctx).tier
		).toBe('C');
		expect(
			classifyFilm({ ...base, lead: horror, genres: ['softcore pornography'] }, ctx).tier
		).toBe('C');
		expect(classifyFilm({ ...base, lead: horror, cert: 'R-18' }, ctx).tier).toBe('C');
	});
	it('a bare R rating is promoted the same way awards and notability already promote it (documented in TIERS.md section 8)', () => {
		expect(classifyFilm({ ...base, lead: horror, cert: 'R' }, ctx)).toEqual({
			tier: 'A',
			mature: true
		});
	});
	it('an unrecognised rating stays B', () => {
		expect(classifyFilm({ ...base, lead: horror, cert: 'Z-99' }, ctx)).toEqual({
			tier: 'B',
			mature: false
		});
	});
});
