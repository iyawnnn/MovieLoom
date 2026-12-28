# TV shows

How television sits beside films in the catalog: the evidence it is based on, the design, what "done" means, and how far the work has got. Franchise data is in [FRANCHISE-DATA.md](FRANCHISE-DATA.md), provider rules in [PROVIDERS.md](PROVIDERS.md).

"Series" in this codebase already means a film series (`series`, `series_members`, `/series/[id]`). Television is always called a **show**.

## Evidence (measured 2026-12-27, 66 TMDB requests)

| Question                      | Result                                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Shows on TMDB by vote floor   | 2,000 votes: 248. 1,000: 611. 500: 1,204. 200: 2,666. 100: 4,543                                                                         |
| Anime                         | 500 votes: 162. 200: 374                                                                                                                 |
| Korean                        | 200 votes: 139                                                                                                                           |
| Miniseries                    | 200 votes: 352                                                                                                                           |
| Philippines                   | 100 votes: 3. 20: 13. 5: 75. 1: 504. All: 1,906                                                                                          |
| Fields, international samples | Overview, poster, backdrop, English title card, logo, YouTube video, IMDb id, Wikidata id and keywords: 34 of 34. US rating: 33 of 34    |
| Fields, 12 Philippine shows   | Overview, poster, backdrop and IMDb 12. Wikidata and keywords 11. Trailer 5. Title card 4. Logo 2. US rating 1                           |
| Season and episode lists      | Complete for every sample. An episode kept as number, name, date and minutes is about 40 bytes. One Philippine serial has 2,013 episodes |
| Requests per show             | One for up to 12 seasons (`append_to_response`), one more per 20 seasons after that                                                      |
| Storage today (dev)           | 145 MB of tables for 6,229 films, about 23 KB a film with its embedding. The project's limit is 1,024 MB a branch                        |

What follows from it: TMDB is good enough for international television, anime, Korean drama and miniseries at 200 votes and up. Philippine television needs its own lower floor and will show fewer logos, cards and trailers. TMDB's TV genres are coarser than its film genres (no Horror, Romance or Thriller; "Sci-Fi & Fantasy" is one), so those are read from keywords.

## Design

**One catalog.** A show is a row in `films` with `kind = 'show'`. Library rows, watch events, taste signals, images, trailers, credits, related edges and franchise entries already point at `films.id`, so they work for shows without a second set of tables, and no existing row changes.

**Identity.** The id is the Wikidata id, as for films. A show TMDB does not link to Wikidata gets `TV<tmdb id>`; films use `T<tmdb id>`. TMDB numbers films and shows separately, so film 100 and show 100 both exist: a show's number goes in `films.tmdb_tv_id` and `films.tmdb_id` stays null. Every existing join on `tmdb_id` therefore stays film-only.

**Films by default.** `visible()` and search return films only unless the caller passes `kind: 'show'` or `kind: 'all'`. Code written before television cannot show a show by accident.

**What is new in the schema** (migration 0017, additions only):

| Where                       | What                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| `films.kind`                | `film` (default) or `show`                                                                                |
| `films.tmdb_tv_id`          | TMDB's show number, unique                                                                                |
| `show_details`              | One row a show: season and episode counts, first and last air date, networks, creators, miniseries or not |
| `show_seasons`              | One row a season with its episode list as compact JSON. Specials (season 0) are not kept                  |
| `library.watching`          | The viewer is watching this show                                                                          |
| `franchise_entries.seasons` | The seasons an entry covers, when a source places them separately                                         |
| `trailer_origin`            | A `tmdb` value                                                                                            |

`films.runtime` is a show's usual episode length, and `films.release_date` its first air date.

**Viewing state.** Set by hand for the whole show. There is no episode tracking.

| Action           | Watchlist | Watching | Watch history   | Favorite, rating |
| ---------------- | --------- | -------- | --------------- | ---------------- |
| Add to watchlist | on        | off      | kept            | kept             |
| Watching         | off       | on       | kept            | kept             |
| Watched          | off       | off      | one event added | kept             |
| Undo Watched     | restored  | restored | event removed   | kept             |

A show is in one of Watching and Watched. Starting a watched show again shows it as Watching; stopping puts it back in Watched. Films have no Watching state, and the API refuses one.

**Pages.** `/` is mixed, `/movies` films, `/tv` shows: one loader and one component with a scope. `/tv/[id]` reuses the film page's parts. `/browse` redirects to `/discover` with its query.

**Ask.** The parser reads the medium from the request (`movies`, `shows`, `K-drama`, `teleserye`, `anime series`, `miniseries`). It is a rule in SQL before any model sees a title, and it carries into follow-ups. A request that names no medium may return both.

**Not built:** episode tracking, episode pages, streaming availability, a second search index.

## Acceptance

1. Migration 0017 only adds. Every film, account, rating, library row and watch event is unchanged by it.
2. With shows in the catalog, every film list, chart, search and answer that asks for films returns none (tested with a film and a show that share a TMDB number).
3. The development catalog is bounded (at most 600 shows), can be rerun, and never duplicates a show.
4. `/`, `/movies` and `/tv` share their code. The mixed home reads: For You, Top 10 movies, Trending now, Top 10 TV shows.
5. `/browse` links keep working with their filters. Discover shows 25 titles a page.
6. The four state changes above are tested, with Undo.
7. A franchise watched total counts a show once, however many of its seasons are placed.
8. The offline evaluation finds no answer of the wrong medium, and film results are not worse than before.
9. No budget is raised, no live AI turn is spent, no production data or setting changes.

## Result (dev, 2026-12-27)

| Measure                       | Result                                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog                       | 520 shows beside 6,229 films: 88 miniseries. All 11 shows from Vivamax or VMX are kept out of the lists (9 in tier B, 2 in C)                               |
| Database                      | 151 MB, from 145. Seasons and episodes take 2.1 MB. All 516 listed shows have embeddings (2026-12-28)                                                       |
| TMDB                          | 684 requests in two runs, no errors, at most 95 a minute                                                                                                    |
| YouTube                       | 36 units, no searches. 253 official trailers after 43 channels were verified (2026-12-28); 111 more are on channels without a second source and stay hidden |
| Workers AI                    | None                                                                                                                                                        |
| Slowest query of a page       | Discover 77 ms, home 91 ms, search 81 ms, show page under 1 ms (database time)                                                                              |
| Ask, television set (69)      | 68 pass, no answer of the wrong medium. Median 0.36 s, 95th percentile 1.8 s, catalog only                                                                  |
| Ask, film set (66 run)        | 55 pass before and after. Requests that say "movie" get the same films; ones that name no medium may now include shows                                      |
| Search (66 titles in catalog) | 60 found and 57 first, before and after                                                                                                                     |

The one miss: "a docuseries about crime" ranks crime dramas above documentaries, because genres are matched as any-of.

The television set was written with the parser and used to correct it, so its score shows that the rules hold, not how unseen requests will do.

**Live model check (2026-12-28).** 28 requests written apart from the other sets (`data/bench/live.json`): films, shows, both, ambiguous titles, English, Filipino and Taglish. 26 pass. The two that fail answer "no match", which is what the catalog holds (no show tagged with a plot twist; nothing newer than the newest title just shown). About 240 neurons in all. The checks cover kind, genre, country, years and repeats, not taste: "a moving film about a father and his son" passed with Ice Age among its picks. Nothing in it argues for another model.

## Known limits

- A description works by meaning: 16 new requests gave 6 empty and 5 wrong-kind answers before the embeddings; after them, all 16 get shows, one of them a single thin match. "Plot twist" finds no show, because TMDB tags none with it.
- "On the watchlist" and "Watching" are one or the other. There is no "dropped" state.
- Philippine shows have fewer trailers, logos and ratings than international ones.
- With `TMDB_ENABLED` off, shows lose their artwork, overview and rating and most drop out of the lists.

## Going to production

Approved by the owner on 2026-12-28. The order avoids both an empty TV section and shows listed as films by the old code:

1. Take a Neon branch of production (`backup-pre-tv`), then apply migration 0017. It only adds; the old code runs on it.
2. Stage dev's reviewed catalog rows that differ (shows, embeddings, trailers, franchises, people) in a side schema of production, and try the switch with a rollback. Accounts, libraries, history, usage counters and job records are never copied.
3. Merge and deploy.
4. Apply the staged rows in one transaction, which cancels itself if any account or library row differs. No provider request or AI budget is spent.

Later refreshes run the jobs against production as usual: `pnpm enrich:shows`, then `pnpm enrich:trailers --kind show --max-searches 0` and `pnpm ingest:embeddings`.
