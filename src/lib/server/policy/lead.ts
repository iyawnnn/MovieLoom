// What a film's own Wikipedia lead says about it (docs/TIERS.md section 8). Used only to let an unrated, neutral film
// (tier B) into the opt-in Mature pool. It can hold a film back, never clear one on its own: the lead of an adult film is
// not stored (tier C films are never fetched), so the recall of these words on adult films is unmeasured.

// Sexual-content words that keep a film in B. Word boundaries matter: "Bomback", "Bombay" and the studio "Bold Films"
// are not adult. These also appear in legitimate mature cinema ("sex comedy"), which is why they hold, not condemn.
const SEXUAL =
	/\b(?:erotic\w*|soft ?core|hard ?core|sexual\w*|sex\b|x rated|porn\w*|sexploitation|bomba\b|pink film|vivamax|sexy|adult (?:film|movie|drama|video|content|entertainment)|bold (?:film|movie|drama|thriller|star|actress|scene)s?|titillat\w*|nudity|nude|naked|sensual\w*|steamy|seduc\w*|lovemaking|prostitut\w*|incest\w*|rape\w*|fetish\w*)/i;

// Genres whose label does not also serve as a euphemism for adult releases. Pure "drama" and "romance" are left out on
// purpose: low-detail adult titles are described exactly that way.
const SAFE_GENRE =
	/\b(?:horror|thriller|comedy|action|fantasy|animated|animation|documentary|crime|war|musical|adventure|mystery|western|biograph\w*|science fiction|sci-fi|slasher|supernatural|superhero|disaster|heist|spy|martial arts|sports?)\b/i;

export interface LeadReading {
	/** Sexual-content wording anywhere in the lead. */
	sexual: boolean;
	/** The opening sentence names a genre from the safe list. */
	safeGenre: boolean;
	/** The lead is long enough to be a description and not a stub fragment. */
	usable: boolean;
}

/** Reads the lead text; never throws on odd input. */
export function readLead(lead: string | null | undefined): LeadReading {
	// Hyphens read as spaces ("soft-core", "x-rated"), so a spelling change cannot slip past the word list.
	const text =
		typeof lead === 'string' ? lead.normalize('NFKC').replace(/[-\u2010-\u2015]/g, ' ') : '';
	// The noun phrase of the description: "X is a 2010 Filipino horror film". A genre word later in the text (plot, cast notes)
	// never counts, and a word in the title ("Family Plot") sits before "is a".
	const phrase =
		/\b(?:is|was) (?:an?|the)\b([^.]{0,100}?)\b(?:film|movie|anthology)\b/i.exec(text)?.[1] ?? '';
	return {
		// The studio Bold Films (Whiplash, Nightcrawler) is a name, not the Philippine "bold film" label.
		sexual: SEXUAL.test(text.replace(/\bBold Films\b/g, ' ')),
		safeGenre: SAFE_GENRE.test(phrase),
		usable: text.length >= 80
	};
}

/** True when the lead gives positive, non-sexual evidence of an ordinary genre film. */
export function leadClears(lead: string | null | undefined): boolean {
	const r = readLead(lead);
	return r.usable && r.safeGenre && !r.sexual;
}
