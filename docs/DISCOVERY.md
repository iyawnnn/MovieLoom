# Discovery, ratings, maturity and franchises

## Ratings

- Source is **TMDB only**, shown as "TMDB" with the vote count ("7.4 TMDB · 12K votes", screen-reader text "Rated 7.4 out of 10 on
  TMDB by 12,345 people"). Never labelled IMDb, never shown with fewer than 5 votes, never invented. `film_tmdb.vote_average` and
  `vote_count` hold what TMDB returned; a spot check of 40 random stored values against TMDB's live API: 40/40 within 0.3 points and
  25% of the vote count (`scripts/eval/verify-ratings.ts`).
- Where shown: film card, Quick View, film page, assistant picks. Personal ratings are optional: the film page folds them into
  "Add your own rating (optional)"; stored ratings, the Library "Rated" tab and "For you" are unchanged.

## Ranking (`src/lib/server/catalog/quality.ts`)

Relevance first (the request's genres, concepts and dates are filters), then quality: a Bayesian weighted rating (score pulled toward
6.4 until a film has about 1,000 votes) blended with `ln(votes)`, so 9.4 from 12 votes does not beat 8.2 from 18,000. Without TMDB,
Wikipedia reach (sitelinks) stands in. Default is recognisable films; "hidden gems / underrated" flips to 100 to 6,000 votes, score at
least 7, modest sitelinks. "Highly rated" sets a floor (500 votes, 7.0).

## Genres

Wikidata genre labels are crowd-sourced and over-inclusive (a war drama carries "horror film"); once TMDB has described a film its
TMDB genres decide, labels answer only for films TMDB has no genres for.

## Evidence concepts (`src/lib/server/discover/concepts.ts`), shared by home rows and the assistant

plot twist (TMDB keyword), psychological thriller (TMDB Thriller plus psychological keywords, or several paranoia/delusion tags with
nothing supernatural), time travel, feel-good (not thriller/horror/crime/war), non-supernatural horror (TMDB Horror, at least 3
keywords, nothing supernatural in keywords or overview, not fantasy/animation/family/comedy/SF). "Less violent" is evidenced as
"rated PG-13 or below with no violence-related tags on TMDB"; with too few such films the answer says it could not verify. A model reply
or pick reason that claims "less violent", "no ghosts", a twist or a rating the catalog does not hold is rejected
(`src/lib/server/ai/claims.ts`).

## Home categories (`src/lib/server/discover/categories.ts`)

New releases (6 months), trending and upcoming (TMDB lists stored in `discover_list`), top rated (at least 2,500 votes and 7.5),
plot twists, psychological thrillers, recent rom-coms (3 years), rom-coms 2000 to 2009 (no animation), horror without the
supernatural, sci-fi with time travel, feel-good, Filipino cinema (made only in the Philippines). A row appears only with at least its
minimum number of films. Personalised recommendations are the signed-in "For you" row. New and upcoming films enter through
`pnpm enrich:discover` (TMDB trending, now playing, upcoming window, popular), classified before they are stored.

## Maturity

The "Show mature films" toggle and cookie are gone. A film rated mature shows with a Mature badge when something vouches for it as
mainstream (canon list, Wikipedia reach, TMDB audience size); otherwise it stays out. Adult content is tier C and never shown: TMDB's
adult flag, Wikidata adult classes, or an explicit-category tag (softcore, adult film, hentai, X-rated ...). Themes such as eroticism or
a porn-industry setting no longer count, which had wrongly hidden mainstream R-rated films.

## Franchises

`src/lib/server/franchise/featured.ts` lists featured identifiers only: 13 franchise-file slugs (MCU, Star Wars, Harry Potter, Middle-earth,
Spider-Man, X-Men, Fantastic Four, Avengers, Bond, DC, Guardians, Deadpool, Fast & Furious) and 13 Wikidata series ids (Jurassic Park,
Mission: Impossible, Pirates, Matrix, Indiana Jones, Back to the Future, Terminator, Hunger Games, Planet of the Apes, Alien, John Wick,
Star Trek, Transformers); members and order come from the data files or Wikidata. Filipino franchise groups stay in the database,
their pages and the assistant, and are not promoted. Verified release, story and timeline orders and watched progress are untouched.

## English first

The assistant answers in English whatever the viewer writes; Filipino films are searched and recommended in English. No language
selection, no Taglish templates. A safeguard for explicit-content requests in Filipino remains.
