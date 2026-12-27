// Which collections the home page and /franchises feature: identifiers only. Which films belong to a collection, and in what
// order, comes from the franchise data files (verified viewing orders) or from Wikidata series; nothing about members is listed here.
// Other loaded franchises (for example the Filipino groups) stay in the database and on their own pages and in the assistant,
// they are just not promoted.

/**
 * The large cards of /franchises and the start of the home row: the best known, in order; the first is the opening banner. Chosen
 * by how many people have rated the films (docs/FRANCHISE-DATA.md has the figures), leaving out what mostly sits inside another
 * one (Spider-Man, Avengers). A number is a TMDB collection. Nine: the banner, two wide cards and two rows of three.
 */
export const PROMINENT: (string | number)[] = [
	'mcu',
	'star-wars',
	'harry-potter',
	'dc-films',
	'lord-of-the-rings',
	'x-men',
	'fast-and-furious',
	'james-bond',
	328 // Jurassic Park
];

/** Slugs of `data/franchise/*.json` that are listed at all. */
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
	'fast-and-furious',
	'star-trek',
	'arrowverse',
	'game-of-thrones',
	'the-walking-dead',
	'breaking-bad'
];

/** Wikidata series ids for major franchises that have no franchise data file: Jurassic Park, Mission: Impossible, Pirates of the Caribbean, The Matrix, Indiana Jones, Back to the Future, Terminator, The Hunger Games, Planet of the Apes, Alien, John Wick, Transformers. */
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
	'Q2073466'
];

/** Headings for files whose full name is written to be exact (the assistant matches on it) rather than to be read on a card. */
const TITLES: Record<string, string> = {
	mcu: 'Marvel Cinematic Universe (MCU)',
	'harry-potter': 'Harry Potter',
	'lord-of-the-rings': 'The Lord of the Rings',
	'x-men': 'X-Men',
	'dc-films': 'DC Movies and TV',
	'spider-man': 'Spider-Man',
	'fantastic-four': 'Fantastic Four',
	'james-bond': 'James Bond',
	'fast-and-furious': 'Fast & Furious',
	avengers: 'Avengers',
	deadpool: 'Deadpool'
};
export const franchiseTitle = (f: { slug: string; name: string }) => TITLES[f.slug] ?? f.name;

/** Descriptions for headings that name only part of what the page holds. */
const ABOUT: Record<string, string> = {
	'harry-potter':
		'Every film of the Wizarding World: the eight Harry Potter films and the three Fantastic Beasts films, which are set decades earlier in the same world.',
	'lord-of-the-rings':
		'Every Middle-earth film, not only the trilogy: The Lord of the Rings, The Hobbit trilogy set before it, the later animated prequel, an announced new film, and a separate animated film from 1978. The series The Rings of Power is listed apart: it tells its own version of the age before them.'
};
export const franchiseAbout = (f: { slug: string; description: string }) =>
	ABOUT[f.slug] ?? f.description;

/** The film whose still stands for a franchise on its card and page, where the most widely seen one is a poor picture of the whole (a dark, empty frame). */
export const LEAD_FILM: Record<string, string> = { 'dc-films': 'Q20501835' }; // Justice League

/** Other names for the whole franchise, for search and the assistant. The full stored name is always searched too. */
export const ALIASES: Record<string, string[]> = {
	'harry-potter': ['Wizarding World'],
	'lord-of-the-rings': ['Middle-earth', 'LOTR'],
	'dc-films': ['DC movies', 'DC films']
};

/** A name for one group of a franchise: the assistant answers with that group only. */
export const PARTS = [
	{ name: 'Fantastic Beasts', slug: 'harry-potter', group: 'fantastic-beasts-films' }
];
