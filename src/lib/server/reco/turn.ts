// What one chat message asks for beyond the film words: conversational instructions ("more", "again", "don't repeat"),
// evidence concepts ("plot twist", "psychological thriller"), how well-known to aim for, and when it was released.
// These are removed from the text before the film vocabulary is read, so "more" or "repeat" can never become a search word.
// Rules and vocabulary only; no film data.
import { CONCEPTS } from '../discover/concepts';
import { NEW_TOPIC } from './parse';

export type Release = 'new' | 'recent' | 'upcoming';

export interface Turn {
	/** The message with the instruction words and concept phrases taken out. */
	text: string;
	/** The viewer wants further films for the same request. */
	more: boolean;
	/** They said not to repeat films (already the default: shown films are never offered again). */
	noRepeat: boolean;
	count?: number;
	/** "Something I haven't watched yet": their own log decides, and nothing in the phrase is a search word. */
	unseen: boolean;
	concepts: string[];
	/** "Hidden gems", "underrated": aim away from the famous. Otherwise recognisable, well-regarded films come first. */
	obscure: boolean;
	/** "Highly rated", "critically acclaimed": a floor on audience score and size instead of a ranking preference. */
	acclaimed: boolean;
	release: Release | null;
}

const NUMBERS: Record<string, number> = {
	one: 1,
	two: 2,
	three: 3,
	four: 4,
	five: 5,
	six: 6,
	seven: 7,
	eight: 8,
	nine: 9,
	ten: 10
};
const COUNT =
	/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:more|other|another|additional|new|different)\b/i;
// "don't repeat", "no repeats", "without repeating", "no duplicates", "nothing I've already seen"
const NO_REPEAT =
	/\b(?:(?:do(?:n'?t| not)|never|stop|no need to)\s+(?:repeat|give me the same|show me the same|suggest the same|recommend the same)\w*(?:\s+(?:yourself|any|anything|films?|movies?|ones?|them|those|these|titles?|picks?))*|no\s+(?:repeats?|repeating|duplicates?|dupes?)|without\s+(?:repeating|duplicates?|repeats?)|not\s+the\s+same\s+(?:ones?|films?|movies?)(?:\s+again)?|(?:nothing|none)\s+(?:i(?:'ve| have)|we(?:'ve| have)|you(?:'ve| have))\s+(?:already\s+)?(?:seen|shown|given|said|mentioned))\b/;
const MORE_WORDS =
	/\b(?:keep going|more(?! of an?\b)|again|another|others|other\s+ones|additional|further|different\s+ones?|new\s+ones?|something\s+else|anything\s+else|what\s+else)\b/;

// Only the phrase itself: "haven't", "watched" and "yet" are not what to look for.
const NOUN = String.raw`(?:(?:something|anything|some|ones?|movies?|films?|shows?|series|titles?|stuff|pelikula|palabas)(?: (?:that|which|na|we|new))? )?`;
const UNSEEN = new RegExp(
	String.raw`\b(?:but |only |just )?${NOUN}(?:(?:i|we)(?:['’]ve| have)? ?(?:haven['’]?t|have not|never|not|didn['’]?t) (?:yet |already |actually )*(?:seen|watched?|see)|(?:not (?:yet )?(?:seen|watched)|unwatched|unseen)(?: by me)?|new to me|(?:hindi|di) (?:ko|namin) pa (?:na)?(?:pa)*(?:nood|nonood|kikita|kita))(?: (?:yet|before|already))?\b|\b(?:exclude|skip|leave out|hide|ignore|except|without|not)\b[^.!?,]*\b(?:i|we)(?:['’]ve| have)? (?:already )?(?:watched|seen)\b(?: (?:already|before))?`
);

const OBSCURE =
	/\b(?:hidden\s+gems?|obscure|under-?rated|under\s+the\s+radar|lesser[- ]known|little[- ]known|deep\s+cuts?|overlooked|forgotten|off\s+the\s+beaten\s+(?:path|track)|not\s+(?:very\s+)?(?:well[- ]known|popular|famous|mainstream))\b/;
const ACCLAIMED =
	/\b(?:highly[- ]rated|top[- ]rated|best[- ]rated|critically[- ]acclaimed|acclaimed|award[- ]winning|well[- ]regarded|well[- ]reviewed|masterpieces?|all[- ]time\s+(?:best|greats?)|best\s+ever|best\s+of\s+all\s+time|greatest)\b/;
const UPCOMING =
	/\b(?:upcoming|coming\s+soon|not\s+(?:yet\s+)?(?:out|released)|future\s+releases?|unreleased|later\s+this\s+year|next\s+year|in\s+development|soon\s+to\s+be\s+released)\b/;
const NEW =
	/\b(?:new\s+releases?|newly\s+released|just\s+(?:released|came\s+out|out)|brand[- ]new|latest|now\s+playing|currently\s+playing|in\s+(?:the\s+)?theat(?:er|re)s?|this\s+year'?s?|came\s+out\s+(?:this|last)\s+(?:year|month))\b/;
// "newer" is deliberately absent: it means newer than the last answer, which the year filter already handles.
const RECENT =
	/\b(?:new|recent|recently|recently\s+released|modern|contemporary|nowadays|these\s+days|last\s+(?:few|couple\s+of)\s+years)\b/;

/**
 * A film title is capitalised ("Brand New Picture", "The Latest Hit"), so a capitalised word after the first one is never read
 * as an instruction ("I" is only a pronoun): it is masked in `probe`, which has the same length as the text, and only the probe is matched.
 */
const mask = (s: string) =>
	s.replace(/(?<=\S\s+)(?!I\b)\p{Lu}[\p{L}'’-]*/gu, (w) => '_'.repeat(w.length));

export function readTurn(raw: string): Turn {
	let text = raw;
	let probe = mask(raw).toLowerCase();
	/** Whether `re` matches the probe; every match is cut out of the text (and the probe) when `cut` is set. */
	const take = (re: RegExp, cut = true): boolean => {
		let out = '';
		let pout = '';
		let last = 0;
		let found = false;
		for (const m of probe.matchAll(new RegExp(re.source, 'g'))) {
			found = true;
			out += text.slice(last, m.index) + ' ';
			pout += probe.slice(last, m.index) + ' ';
			last = m.index + m[0].length;
		}
		if (found && cut) {
			text = out + text.slice(last);
			probe = pout + probe.slice(last);
		}
		return found;
	};
	const t: Turn = {
		text,
		more: false,
		noRepeat: false,
		unseen: false,
		concepts: [],
		obscure: false,
		acclaimed: false,
		release: null
	};
	const reset = NEW_TOPIC.test(raw);
	const count = COUNT.exec(probe);
	if (count) t.count = Math.min(Number(count[1]) || NUMBERS[count[1]] || 0, 8) || undefined;
	if (take(NO_REPEAT)) t.noRepeat = true;
	if (take(UNSEEN)) t.unseen = true;
	// "Let's talk about another movie" is a new topic, not a request for more: parseQuery reads it as it always has.
	if (!reset && take(MORE_WORDS)) {
		t.more = true;
		// "five more": the number said how many, it is not part of what to look for.
		if (t.count) take(/\b(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/);
	}
	for (const c of Object.values(CONCEPTS)) {
		if (c.phrases.source === '^$' || !take(c.phrases)) continue;
		t.concepts.push(c.id);
	}
	if (take(OBSCURE)) t.obscure = true;
	if (take(ACCLAIMED)) t.acclaimed = true;
	// Upcoming first (it would otherwise read as "new"), then the six-month window, then the three-year one.
	if (!reset) {
		if (take(UPCOMING)) t.release = 'upcoming';
		else if (take(NEW)) t.release = 'new';
		else if (take(RECENT)) t.release = 'recent';
	}
	t.text = text
		.replace(/\s+/g, ' ')
		.replace(/^[\s,.;:!?-]+|[\s,;:-]+$/g, '')
		.trim();
	return t;
}
