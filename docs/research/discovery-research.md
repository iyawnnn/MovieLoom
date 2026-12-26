# Discovery research: what people ask for, and how streaming services lay it out

Purpose: choose home categories, rank by relevance, and write an evaluation set that looks like real requests.
These sources are references that informed decisions. Nothing was scraped or reproduced; no list of titles was copied.
Searches were run in standard mode on 2026-12-26. What could not be checked at the source is marked.

## Sources read

- Reddit request threads (via mirrors; the sites' own rules were not checked at the source): r/MovieSuggestions, r/movies, r/horror, r/romcom-style threads.
- Netflix help pages and Tudum posts on how the home page is personalised and what "Top 10" means.
- Max "Watch Party Online" style lists, TechRadar, SlashFilm, StudioBinder, Time, GamesRadar, Pajiba, PureWow, WhatCulture, WatchMojo (editorial "best of" lists).
- Not verified (could not be read): Apple TV, JustWatch, Letterboxd, Rotten Tomatoes, Vulture, Time Out, Esquire, BFI.

## What the requests look like

1. Requests combine constraints ("a slow-burn thriller, nothing supernatural, under two hours"). Exclusions ("no gore", "not a remake") are hard filters, never ranking hints.
2. "Mind-bending" is not "has a twist". People who ask for it mean reality, memory, identity or time being unreliable. A twist ending is a weaker signal: plenty of conventional thrillers have one.
3. Romantic-comedy lists are organised by era. Throwbacks run roughly 1995 to 2009; "modern" is roughly the last decade. Comedy and romance are both the core genres: a drama with a funny scene is not a rom-com.
4. "Comfort" is a mood, not a genre: warm, low-stakes, rewatchable, high audience score, and excluding horror, war and crime.
5. "Grounded" or "realistic" horror is asked for by name: horror without ghosts, demons or curses.
6. People ask for recognisable, well-regarded films first; "hidden gems" is an explicit second request.
7. Language and country are explicit preferences ("Korean thrillers", "Filipino movies"), not defaults.

## How streaming services lay out the home page

- Rows are personalised per viewer; recent activity counts more than old activity. Optional signup picks seed new accounts; a brand-new account sees a generic order.
- Recurring rows: new releases, a Top 10 / trending row, and a top-rated row. Keep Trending and Top Rated distinct in meaning. Coming Soon is secondary.
- A viewer sees roughly five to seven rows above the fold, not every row at once. Labels are mood-style ("Comfort Movies"), not technical.
- Users resist opaque "AI curation". Show a reason only when it tells them something.

## Decisions taken from this

| Finding                        | Decision in MovieLoom                                                                                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Few rows, mood labels          | Four core rows (New Releases, Trending Now, Top Rated, Coming Soon) plus four rotating rows chosen from eight.                                                  |
| Personalised, recent-weighted  | The rotating rows are led by the viewer's own taste profile; everyone else gets a daily rotation.                                                               |
| Twist is not mind-bending      | `mind_bending` needs two kinds of theme evidence (telling, reality, identity, time, memory) in a genre that can carry it, 1,000+ votes and 6.8+ average.        |
| Rom-com core genres, era split | `romcom` needs Comedy and Romance in TMDB's top three genres, one of them first, and no animation. Throwbacks 1995 to 2009, Modern the last ten years.          |
| Comfort is a mood              | `comfort` needs a warm genre, PG-13 or below, no thriller/horror/crime/war/mystery, 1,500+ votes at 7 or higher, and either family/animation or a mood keyword. |
| Recognisable first             | Ranking blends weighted rating with audience size; hidden gems are a separate score used only when asked.                                                       |
| Language is explicit           | English-language films get a small lift in general requests; a named language or country removes it. Nothing is excluded.                                       |

## Prompt shapes for the evaluation set

Combined constraints; era plus genre; mood words; exclusions; "like X but"; language or country; "hidden gems"; "something recent"; "more" and "something different"; vague ("recommend something"); and Taglish. The blind evaluation uses prompts written independently of the repository (see `docs/eval/personalized/README.md`).
