import { describe, expect, it } from 'vitest';
import {
	derivePicks,
	finalize,
	neurons,
	ungroundedTitles,
	validate,
	type Candidate
} from '../../src/lib/server/ai/companion';
import { askCompanion, MODEL } from '../../src/lib/server/ai/workers-ai';

// Placeholder films, not film data.
const c = (id: string, title: string, over: Partial<Candidate> = {}): Candidate => ({
	id,
	title,
	altTitles: [],
	year: 2000,
	genres: ['thriller film'],
	directors: [],
	...over
});
const cands = [
	c('Q1', 'Zork Thrill'),
	c('Q2', 'Plim Chase', { altTitles: ['The Chase of Plim'] }),
	c('Q3', 'Heat'),
	c('Q10', 'Wibble')
];

describe('derivePicks', () => {
	it('takes only candidates named in the prose, in order of appearance', () => {
		const reply = 'Try Plim Chase first, then Zork Thrill.';
		expect(derivePicks(reply, cands).map((p) => p.id)).toEqual(['Q2', 'Q1']);
	});

	it('matches an alternative title and an id, never a film outside the candidates', () => {
		expect(derivePicks('Watch The Chase of Plim, and Q1.', cands).map((p) => p.id)).toEqual([
			'Q2',
			'Q1'
		]);
		expect(derivePicks('Try Invented Film and Another Ghost.', cands)).toEqual([]);
	});

	it('does not read Q1 inside Q10', () => {
		expect(derivePicks('Look at Q10.', cands).map((p) => p.id)).toEqual(['Q10']);
	});

	it('needs a one-word title to appear with its own capitals', () => {
		expect(derivePicks('I felt the heat of summer.', cands)).toEqual([]);
		expect(derivePicks('Try Heat tonight.', cands).map((p) => p.id)).toEqual(['Q3']);
	});

	it('caps the list at a screenful, however many the prose names', () => {
		const many = Array.from({ length: 12 }, (_, i) => c(`Q${100 + i}`, `Film Number ${i}x`));
		const reply = many.map((f) => f.title).join(', ');
		expect(derivePicks(reply, many)).toHaveLength(6);
	});

	it('gives each pick an empty reason (the model supplied none)', () => {
		expect(derivePicks('Zork Thrill', cands)).toEqual([{ id: 'Q1', reason: '' }]);
	});
});

describe('finalize with a prose-only answer', () => {
	it('derives picks when the model listed films but returned none', () => {
		const out = finalize(
			{ reply: 'Try Zork Thrill and Plim Chase.', picks: [], not_found: false },
			'en',
			cands
		);
		expect(out.picks.map((p) => p.id)).toEqual(['Q1', 'Q2']);
		expect(out.reply).toBe('Try Zork Thrill and Plim Chase.');
	});

	it('keeps the model picks when it gave some, and leaves a not_found answer to the template', () => {
		const given = {
			reply: 'Try Zork Thrill.',
			picks: [{ id: 'Q1', reason: 'tense' }],
			not_found: false
		};
		expect(finalize(given, 'en', cands).picks).toEqual(given.picks);
		expect(
			finalize({ reply: 'Zork Thrill', picks: [], not_found: true }, 'en', cands).picks
		).toEqual([]);
	});

	it('turns a dangling "the following:" into a full stop when picks follow', () => {
		const out = finalize(
			{ reply: 'Narito ang mga pelikula: ', picks: [{ id: 'Q1', reason: 'x' }], not_found: false },
			'tl',
			cands
		);
		expect(out.reply).toBe('Narito ang mga pelikula.');
	});

	it('stays empty when the prose names no catalog film', () => {
		expect(
			finalize({ reply: 'Which genre do you prefer?', picks: [], not_found: false }, 'en', cands)
				.picks
		).toEqual([]);
	});
});

describe('ungroundedTitles (a film the model made up)', () => {
	it('flags a bold or quoted title that is not in the catalog', () => {
		expect(ungroundedTitles('Try **The Godfather** tonight.', cands, 'a thriller')).toEqual([
			'The Godfather'
		]);
		expect(ungroundedTitles('Try "Ghost Film" tonight.', cands, 'a thriller')).toEqual([
			'Ghost Film'
		]);
	});

	it('accepts catalog titles, with a year or director around them, and echoes of the user', () => {
		expect(
			ungroundedTitles('**Zork Thrill (2000)** and **Plim Chase, by Dir**', cands, 'x')
		).toEqual([]);
		expect(ungroundedTitles('You said "scary night".', cands, 'I want a scary night')).toEqual([]);
	});

	it('makes validate reject the answer, which triggers the retry', () => {
		const errs = validate(
			{ reply: 'Try **The Godfather**.', picks: [], not_found: false },
			'en',
			cands,
			'a thriller'
		);
		expect(errs.join()).toMatch(/titles not in CATALOG: The Godfather/);
	});
});

describe('neurons never returns NaN', () => {
	it.each([
		[{ prompt_tokens: 'x', completion_tokens: 3 }],
		[{ prompt_tokens: 10 }],
		[{ prompt_tokens: -1, completion_tokens: 3 }],
		[{ prompt_tokens: Infinity, completion_tokens: 3 }],
		[null]
	])('%j is unknown, not a number', (u) => {
		expect(neurons(MODEL, u as never)).toBeNull();
	});
});

describe('askCompanion with a prose-only model answer', () => {
	const ok = (response: unknown, usage: unknown = { prompt_tokens: 900, completion_tokens: 120 }) =>
		new Response(JSON.stringify({ success: true, result: { response, usage } }), { status: 200 });
	const run = (res: Response[]) => {
		let i = 0;
		const f = (() => Promise.resolve(res[i++])) as unknown as typeof fetch;
		return askCompanion({
			accountId: 'a',
			token: 't',
			fetch: f,
			history: [],
			userText: 'a thriller',
			candidates: cands
		});
	};

	it('derives picks from the titles in the reply and still counts as an AI answer', async () => {
		const r = await run([
			ok({ reply: 'Try Zork Thrill, then Plim Chase.', picks: [], not_found: false })
		]);
		expect(r.usedAi).toBe(true);
		expect(r.answer.picks.map((p) => p.id)).toEqual(['Q1', 'Q2']);
	});

	it('retries once when the reply names a film outside the catalog, then serves the template', async () => {
		const bad = ok({ reply: 'Try **The Godfather**.', picks: [], not_found: false });
		const r = await run([
			bad,
			ok({ reply: 'Try **The Godfather**.', picks: [], not_found: false })
		]);
		expect(r.usedAi).toBe(false);
		expect(r.answer.picks.every((p) => ['Q1', 'Q2', 'Q3', 'Q10'].includes(p.id))).toBe(true);
		expect(r.answer.reply).not.toMatch(/Godfather/);
	});

	it('charges the worst case, not NaN, when usage is garbage', async () => {
		const r = await run([
			ok({ reply: 'Try Zork Thrill.', picks: [], not_found: false }, { prompt_tokens: 'many' })
		]);
		expect(Number.isNaN(r.spent)).toBe(false);
		expect(r.unknownAttempts).toBe(1);
	});
});

describe('askCompanion with pre-filtered (structured) candidates', () => {
	const respond = (response: unknown) => {
		const f = (() =>
			Promise.resolve(
				new Response(
					JSON.stringify({
						success: true,
						result: { response, usage: { prompt_tokens: 900, completion_tokens: 50 } }
					})
				)
			)) as unknown as typeof fetch;
		return (structured: boolean) =>
			askCompanion({
				accountId: 'a',
				token: 't',
				fetch: f,
				history: [],
				userText: 'a thriller',
				candidates: cands,
				structured
			});
	};

	it('serves the candidates, not the model, when it picks nothing', async () => {
		const run = respond({ reply: 'None.', picks: [], not_found: true });
		const r = await run(true);
		expect(r.usedAi).toBe(false);
		expect(r.answer.picks.map((p) => p.id)).toEqual(['Q1', 'Q2', 'Q3', 'Q10']);
		expect(r.spent).toBeGreaterThan(0); // the call was still paid for and is still counted
		const u = await run(false);
		expect(u).toMatchObject({ usedAi: true, answer: { not_found: true, picks: [] } });
	});

	it('asks once more when the model gives up, and uses the second answer when it picks', async () => {
		const answers = [
			{ reply: 'Nothing.', picks: [], not_found: true },
			{ reply: 'Try these.', picks: [{ id: 'Q2', reason: 'fits' }], not_found: false }
		];
		const bodies: string[] = [];
		const f = ((_u: unknown, init?: RequestInit) => {
			bodies.push(typeof init?.body === 'string' ? init.body : '');
			const response = answers[Math.min(bodies.length - 1, 1)];
			return Promise.resolve(
				new Response(
					JSON.stringify({
						success: true,
						result: { response, usage: { prompt_tokens: 900, completion_tokens: 50 } }
					})
				)
			);
		}) as unknown as typeof fetch;
		const r = await askCompanion({
			accountId: 'a',
			token: 't',
			fetch: f,
			history: [],
			userText: 'a thriller',
			candidates: cands,
			structured: true
		});
		expect(bodies).toHaveLength(2);
		expect(bodies[1]).toContain('already fits');
		expect(r).toMatchObject({ usedAi: true, answer: { picks: [{ id: 'Q2' }] } });
	});
});
