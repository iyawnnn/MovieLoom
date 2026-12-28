// The people and characters a request names ("featuring Loki", "directed by ...", "X as Y"). Only the shape of the sentence is
// read here; ai/entities.ts decides from the stored credits which of the words are really a name. Pure: no film data lives here.
import { norm } from '../ingest/match';

export interface Named {
	/** The words as written, longest reading first: each is tried until the catalog knows one. */
	tries: string[];
	/** Who is asked for: 'any' may be an actor, a director or a character. */
	role: 'any' | 'cast' | 'director' | 'character';
	/** Written as a name. Lower-case words need stronger evidence ("with magic", "with death"). */
	proper: boolean;
	/** "Featuring" and "involving" ask for an appearance; "with" may be about anything; "about" usually is. */
	cue: 'strong' | 'plain' | 'about' | 'loose';
}
export interface NamedList {
	names: Named[];
	/** "X or Y": either will do. */
	any: boolean;
	/** Where the cue starts, to cut it out of the request. */
	start: number;
	cueEnd: number;
}

const CUES: [Named['role'], Named['cue'], string][] = [
	['director', 'strong', String.raw`(?:directed|created|made) by|(?:from )?directors?`],
	[
		'cast',
		'strong',
		String.raw`starring|stars|played by|(?:with|featuring) (?:the )?act(?:or|ress)`
	],
	[
		'any',
		'strong',
		String.raw`(?:featur|involv|includ)(?:ing|es?)|(?:where|in which)(?= [^,.;]{2,40} (?:appears?|shows? up|is in))`
	],
	['director', 'plain', String.raw`(?<!\b(?:inspired|written|based|played|narrated|produced) )by`],
	[
		'any',
		'plain',
		String.raw`(?<!\b(?:start|begin|done|finished|along|deals?|dealing|ok|okay|fine) )with|that ha(?:ve|s)|kasama si|ni|si`
	],
	['any', 'about', 'about']
];
const CUE = new RegExp(
	CUES.map(([, , re]) => String.raw`(?<![\p{L}\p{N}'-])(${re})(?=\s)`).join('|'),
	'giu'
);
/** Where a list of names ends. */
const STOP =
	/[;!?()\n"]|\.(?=\s|$)|(?<![\p{L}\p{N}'-])(?:but|that|who|whose|which|where|when|while|in|on|at|set|from|without|not|no|except|released|before|after|since|under|for|movies?|films?|shows?|series|tonight|please|pls|like|similar|appears?|is|are|was|about|with|by|directed|created|starring|featuring|involving|including|played|only|instead)(?![\p{L}\p{N}'-])/iu;
const JOIN = /\s*(?:,|&|\+|(?<![\p{L}\p{N}])(?:and|or|plus|at)(?![\p{L}\p{N}]))\s*/giu;
const LEAD =
	/^(?:(?:the|both|either|characters?|actors?|actress|directors?|superhero|villain|named|called)\s+)+/iu;
const LINK = /^(?:the|of|de|del|della|da|di|la|le|van|von|der|den|bin|al)$/iu;
const upper = (w: string) => /^\p{Lu}/u.test(w);

function readName(raw: string, role: Named['role'], cue: Named['cue']): Named | null {
	const said = raw.trim();
	// "With a twist", "featuring an old man": a kind of thing, never somebody.
	if (/^(?:an?|some|any|more|my|his|her|their|lots|many)\b/i.test(said)) return null;
	const words = said
		.replace(LEAD, '')
		.replace(/['’]s$/i, '')
		.split(/\s+/)
		.filter(Boolean);
	if (!words.length || words.length > 8) return null;
	const proper = upper(words[0]);
	// A name written with capitals ends where they do: "Loki causing trouble".
	let n = words.length;
	if (proper) {
		n = 1;
		for (let i = 1; i < words.length; i++) {
			if (upper(words[i]) || /^\d/.test(words[i])) n = i + 1;
			else if (!LINK.test(words[i])) break;
		}
	}
	const tries = [words.slice(0, n), words.slice(0, n - 1), words.slice(0, 2)]
		.filter((w, i) => w.length && w.length <= 5 && (i === 0 || (w.length >= 2 && w.length < n)))
		.map((w) => w.join(' '));
	return { tries: [...new Set(tries)].filter((t) => norm(t).length >= 2), role, proper, cue };
}

/** Every "with X and Y" in a request, in order. */
export function readNames(raw: string): NamedList[] {
	const text = raw.replace(/[‘’]/g, "'");
	const out: NamedList[] = [];
	for (const m of text.matchAll(CUE)) {
		const [role, cue] = CUES[m.slice(1).findIndex((g) => g !== undefined)];
		const cueEnd = m.index + m[0].length;
		const rest = text.slice(cueEnd);
		const said = rest.slice(0, STOP.exec(rest)?.index ?? rest.length);
		const names = said.split(JOIN).flatMap((part) => {
			// "An actor as a character": both must hold.
			const [who, as] = part.split(/\s+as\s+/i);
			return [readName(who, role, cue), as ? readName(as, 'character', 'strong') : null].filter(
				(x) => x !== null && x.tries.length > 0
			) as Named[];
		});
		if (names.length)
			out.push({
				names: names.slice(0, 4),
				any: /(?<![\p{L}])or(?![\p{L}])/iu.test(said),
				start: m.index,
				cueEnd
			});
	}
	return out.slice(0, 3);
}

const FILLER = new Set(
	'movie movies film films show shows series tv something anything good best great top some any all every other more a an the of and in on for with from ones watch see me i want please pls recommend suggest give find pelikula'.split(
		' '
	)
);
/** Names with no cue: "X movies", "X westerns". `alone` is the one word left when nothing else was said. */
export function looseNames(raw: string): Named[] {
	const out: Named[] = [];
	const add = (words: string[]) => {
		const name = readName(words.join(' '), 'any', 'loose');
		if (name?.tries.length) out.push(name);
	};
	for (const m of raw.matchAll(/\p{Lu}[\p{L}.'-]+(?:\s+\p{Lu}[\p{L}.'-]+){1,3}/gu))
		add(m[0].split(/\s+/).filter((w) => !FILLER.has(norm(w))));
	const words = raw.split(/\s+/).filter((w) => norm(w) && !FILLER.has(norm(w)));
	// A bare name is the whole message: title and person search already serve it.
	// "With a doctor" is a kind of person, whatever its cue was.
	const kindOf = /\b(?:with|featuring|about|involving)\s+an?\b/i.test(raw);
	if (!kindOf && words.length && words.length <= 4 && norm(words.join(' ')) !== norm(raw))
		add(words);
	return out.slice(0, 3);
}

const RANK =
	/^(?:the|young|younger|old|older|adult|teen|teenage|little|captain|capt|dr|doctor|professor|prof|lord|lady|sir|king|queen|prince|princess|mr|mrs|ms|miss|agent|general|commander|colonel|major|sergeant|sgt)\s+(?=\S)/;
export const plainName = (s: string) => norm(s).replace(RANK, '');
/** Footage of someone, or a scene that was cut, is not an appearance. */
const ABSENT = /archive footage|scenes? deleted|deleted scenes?/i;

/** The names one cast label holds: "Bruce Wayne / Batman (voice)" is Bruce Wayne and Batman. */
export function characterNames(label: string | null): string[] {
	if (!label || ABSENT.test(label)) return [];
	const inside = [...label.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]);
	return [...label.replace(/\([^)]*\)/g, ' ').split(/\s*\/\s*|,\s+/), ...inside]
		.map((s) => s.trim())
		.filter((s) => norm(s) && !/^(?:voice|uncredited|credit only|singing voice)$/i.test(s));
}
