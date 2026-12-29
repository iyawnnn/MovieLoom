# Discovery, ratings, maturity and franchises

## Ratings

- Source is **TMDB only**, shown as "TMDB" with the vote count ("7.4 TMDB · 12K votes", screen-reader text "Rated 7.4 out of 10 on
  TMDB by 12,345 people"). Never labelled IMDb, never shown with fewer than 5 votes, never invented. `film_tmdb.vote_average` and
  `vote_count` hold what TMDB returned; a spot check of 40 random stored values against TMDB's live API: 40/40 within 0.3 points and
  25% of the vote count (`scripts/eval/verify-ratings.ts`).
- Where shown: film card, film page, assistant picks. Personal ratings are optional: the film page folds them into
  "Add your own rating (optional)"; stored ratings, the Library "Rated" tab and "For you" are unchanged.

## Ranking (`src/lib/server/catalog/quality.ts`)

Relevance first (the request's genres, concepts and dates are filters), then quality: a Bayesian weighted rating (score pulled toward
6.4 until a film has about 1,000 votes) blended with `ln(votes)`, so 9.4 from 12 votes does not beat 8.2 from 18,000. Without TMDB,
Wikipedia reach (sitelinks) stands in. Default is recognisable films; "hidden gems / underrated" flips to 100 to 6,000 votes, score at
least 7, modest sitelinks. "Highly rated" sets a floor (500 votes, 7.0).

## Genres

Wikidata genre labels are crowd-sourced and over-inclusive (a war drama carries "horror film"); once TMDB has described a film its
TMDB genres decide, labels answer only for films TMDB has no genres for.

**The Discover filter** offers 18 (`MAIN_GENRES` in `src/lib/genres.ts`), which are TMDB's film genres without TV Movie. Narrower labels (slice of life, wuxia) stay in the catalog, search and Ask, and an older link to one still works. TMDB's combined TV genres are split when a show is read: Action & Adventure is both; Sci-Fi & Fantasy and War & Politics are settled by the show's keywords.

## Evidence concepts (`src/lib/server/discover/concepts.ts`), shared by home rows and the assistant

plot twist (TMDB keyword), psychological thriller (TMDB Thriller plus psychological keywords, or several paranoia/delusion tags with
nothing supernatural), time travel, feel-good (not thriller/horror/crime/war), non-supernatural horror (TMDB Horror, at least 3
keywords, nothing supernatural in keywords or overview, not fantasy/animation/family/comedy/SF). "Less violent" is evidenced as
"rated PG-13 or below with no violence-related tags on TMDB"; with too few such films the answer says it could not verify. A model reply
or pick reason that claims "less violent", "no ghosts", a twist or a rating the catalog does not hold is rejected
(`src/lib/server/ai/claims.ts`).

## Home categories (`src/lib/server/discover/categories.ts`)

Research behind the set: `docs/research/discovery-research.md`. The home page has three scopes with one loader and one component: `/` (films and shows), `/movies` and `/tv`. The mixed page runs For You, Top 10 Movies, Trending Now, Top 10 TV Shows, then the rest; the two charts come from TMDB's two weekly lists and are never merged. A row belongs to one kind (`Category.kind`) or follows the page, and vote floors are 30% as high for a show (`voteFloor`). Four **core** rows always show: New Releases (last six months,
TMDB audience or buzz), Trending Now and Coming Soon (TMDB lists stored in `discover_list`), Top Rated (at least 2,500 votes and 7.5).
Eight **rotating** rows follow, four of them per visit: Mind-Bending Movies, Psychological Thrillers, Modern Rom-Coms (last ten years),
Rom-Com Throwbacks (1995 to 2009), Comfort Movies, Grounded Horror, Beyond Reality, Filipino Cinema (made only in the Philippines).
A signed-in viewer with a taste profile gets the rows closest to it first; everyone else gets a daily rotation (`homeOrder` in
`catalog/shelves.ts`, `chooseShelves` in `personal/model.ts`). A row appears only with at least its minimum number of films.
Genre, decade, award, canon and series shelves are off the home page (the franchise collections row stays). The first page
carries its row ids to `/api/shelves?order=...` so scrolling continues the same order. New and upcoming films enter through
`pnpm enrich:discover`, classified before they are stored. The signed-in **For You** row is described in `docs/PERSONALIZATION.md`.

Criteria are evidence, not title lists:

- `mind_bending`: two or more of five theme groups in TMDB keywords (how it is told, reality/simulation, identity, time, memory), a genre
  that can carry it (Thriller, Mystery, Science Fiction, Fantasy, Drama; not Comedy, Family, Animation, Documentary or superheroes),
  at least 1,000 votes and 6.8. A twist tag is one weak group, never enough alone. Ranked by theme fit (capped at 3 groups) plus quality.
- `romcom`: TMDB lists Comedy and Romance in its first three genres, one of them first, and not Animation (a drama with a comic
  subplot is out; Legally Blonde is tagged Comedy only on TMDB and is out too).
- `comfort`: a warm genre, PG-13 or below, none of thriller/horror/crime/war/mystery/documentary, 1,500 votes at 7 or higher, and
  family/animation or a mood keyword.
- `beyond_reality`: science fiction or fantasy with 2,500 votes at 7 or higher.

Measured on the dev catalog (2026-12-27): Mind-Bending leads with 12 Monkeys, Mulholland Drive, The Butterfly Effect, Memento,
Eternal Sunshine, The Usual Suspects, Donnie Darko; Rom-Com Throwbacks has 114 films, led by 10 Things I Hate About You,
(500) Days of Summer, Amélie, The Proposal, Notting Hill, Love Actually; How to Lose a Guy in 10 Days is 19th, Hitch 21st, 13 Going on 30
17th (it was missing from the assistant earlier because "rom coms" was not parsed, then outranked by acclaimed art-house films).

### "See all" (`/discover?category=<id>`)

A home row and its full list share one definition (`categoryWhere`, `categoryOrder`), so the page continues the row in the same order, 25 films at a time; filters and another sort work on top. The link appears only when the category holds more films than the row. An unknown id is a 404. A new category needs no page of its own.

### Watched films

For a signed-in viewer For You, the genre and theme rows with their category pages, Discover, and More like this on a film or show page leave out titles in their watch history (`hideWatchedBy`), in SQL before the order, the limit and the count, so the next eligible titles fill the row and page numbers stay right. The charts (`core`: Trending, which also gives the hero and the Top 10, New Releases, Top Rated and Coming Soon) never do. Search, collections, franchises and the Library keep them. `watched=1` (Include watched, offered to signed-in viewers wherever Discover leaves titles out) brings them back with a check on each. A card marked during a visit stays where it is until the next load, so the page does not move under the pointer. Marking or unmarking a film reruns the loads that depend on `WATCHED`. Signed-in pages are `private, no-store`; every page varies on `Cookie`, so a stored guest page is never served to a signed-in viewer.

## Discover sorts (`src/lib/server/catalog/browse.ts`)

Popular (default): 60% the quality score above, 40% TMDB popularity on a log scale. New Releases: release date, latest first, unreleased films last. Top Rated: the weighted rating, with films under 100 votes after all others. Upcoming: only films not out yet, soonest first. Oldest first and Title A to Z remain. All but Upcoming reach the whole catalog. For shows alone there is also Most seasons. `type=movies` or `type=tv` limits the list, 25 titles a page; genres are offered most used first. `/browse` redirects here with its query.

## Discover filters

All live in the address: `type=tv`, `genre`, `year`, `rating`, `language`, `length`, `watched`, `sort`, `page`. An option is offered only when a visible title has it.

- **Year:** `year=2014`, `year=2010s` or `year=before-1970` (every earlier year). Years come from the catalog, at most ten minutes old. `decade=1990` from older links still works.
- **Language** is TMDB's original language, except that a Philippine film TMDB files under English while our own record says Filipino or Tagalog counts as Filipino.
- **Length** is running time for films and seasons for shows.
- **Country** is no longer offered. An older link still filters and shows that it does.
- **Pick one for me** (`/api/pick`) draws a random released title from the same filters, never one the signed-in viewer has watched (unless Include watched is on) or one of this tab's last 20 picks unless nothing else is left. One database query: no AI, no provider.

## English-first display

`FilmSummary.title` is the English title (`coalesce(title_en, title_original)`); `titleOriginal` is the original only when it differs,
shown as secondary text and kept in the search text. No title is ever translated by us. Amélie and 3 Idiots showed their original
titles because the summary query selected `title_original` as the headline; they both have an English title and now show it. Only 22
foreign-language tier A/B films lack an English title; those keep their original. In general requests (no language or country named)
films originally in English get a small ranking lift (`englishBoost`); naming a language or country removes it, and nothing is excluded.

## Maturity

The "Show mature films" toggle and cookie are gone. A film rated mature shows (no badge any more; the age rating is on its page) when something vouches for it as
mainstream (canon list, Wikipedia reach, TMDB audience size); otherwise it stays out. Adult content is tier C and never shown: TMDB's
adult flag, Wikidata adult classes, or an explicit-category tag (softcore, adult film, hentai, X-rated ...). Themes such as eroticism or
a porn-industry setting no longer count, which had wrongly hidden mainstream R-rated films.

## Franchises

`src/lib/server/franchise/featured.ts` lists featured identifiers only: 13 franchise-file slugs (MCU, Star Wars, Harry Potter, The Lord of the Rings,
Spider-Man, X-Men, Fantastic Four, Avengers, Bond, DC, Guardians, Deadpool, Fast & Furious) and 13 Wikidata series ids (Jurassic Park,
Mission: Impossible, Pirates, Matrix, Indiana Jones, Back to the Future, Terminator, Hunger Games, Planet of the Apes, Alien, John Wick,
Star Trek, Transformers); members and order come from the data files or Wikidata. The same file holds the display names, aliases (Wizarding World, Middle-earth, LOTR) and two
descriptions; the stored names, slugs and records are not changed. Filipino franchise groups stay in the database,
their pages and the assistant, and are not promoted. Verified release, story and timeline orders and watched progress are untouched.

## Answer language

The assistant answers in English whatever the viewer writes; Filipino films are searched and recommended in English. No language
selection, no Taglish templates. A safeguard for explicit-content requests in Filipino remains.
