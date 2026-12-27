// Which collections the home page and /franchises feature: identifiers only. Which films belong to a collection, and in what
// order, comes from the franchise data files (verified viewing orders) or from Wikidata series; nothing about members is listed here.
// Other loaded franchises (for example the Filipino groups) stay in the database and on their own pages and in the assistant,
// they are just not promoted.

/** Slugs of `data/franchise/*.json`, in the order shown. */
export const FEATURED_FRANCHISES = [
	'mcu',
	'star-wars',
	'harry-potter',
	'lord-of-the-rings',
	'spider-man',
	'x-men',
	'fantastic-four',
	'avengers',
	'james-bond',
	'dc-films',
	'guardians-of-the-galaxy',
	'deadpool',
	'fast-and-furious'
];

/** Wikidata series ids for major franchises that have no franchise data file: Jurassic Park, Mission: Impossible, Pirates of the Caribbean, The Matrix, Indiana Jones, Back to the Future, Terminator, The Hunger Games, Planet of the Apes, Alien, John Wick, Star Trek, Transformers. */
export const FEATURED_SERIES = [
	'Q17862144',
	'Q1356213',
	'Q194318',
	'Q1210827',
	'Q98018448',
	'Q91558',
	'Q98063049',
	'Q11885031',
	'Q731663',
	'Q1990792',
	'Q106544377',
	'Q1102217',
	'Q2073466'
];

/** Headings for files whose full name is written to be exact (the assistant matches on it) rather than to be read on a card. */
const TITLES: Record<string, string> = {
	'harry-potter': 'Wizarding World',
	'lord-of-the-rings': 'Middle-earth',
	'x-men': 'X-Men',
	'dc-films': 'DC films',
	'spider-man': 'Spider-Man',
	'fantastic-four': 'Fantastic Four',
	'james-bond': 'James Bond',
	'fast-and-furious': 'Fast & Furious',
	avengers: 'Avengers',
	deadpool: 'Deadpool'
};
export const franchiseTitle = (f: { slug: string; name: string }) => TITLES[f.slug] ?? f.name;
