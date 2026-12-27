# Adding TV series later

An assessment, not a plan in progress. Nothing here is built, and nothing should be built "ready for TV" before the feature is wanted.

**Verdict:** practical, as an addition beside films rather than a rewrite. Search, artwork, sign-in, budgets, caching and the interface components carry over. The work is in identity, episode progress, and the queries that assume every title is a film.

## What carries over

- `Poster`, the shelves, browse grids and `FilmSummary` need a title, year, image and rating. A series has all four.
- `/art`, budgets, provider switches, sessions, headers and deployment know nothing about films beyond an id format.
- Franchise files already accept `type: "tv"` entries. They show as entries with no page to link to.

## What is specific to films

| Where                                             | Assumption                                                                           | Consequence                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `films` and 16 foreign keys to it                 | Every title is a film with one release date and one runtime                          | Series need a kind, and seasons and episodes need tables of their own                                    |
| Film ids                                          | `T<tmdb id>` for titles only TMDB lists                                              | **TMDB numbers films and series separately, so ids would collide.** `films.tmdb_id` has the same problem |
| `watch_events`, `library`                         | A title is watched or not                                                            | No way to record an episode or "up to season 2"                                                          |
| `enrich/tmdb.ts`, `tmdb-discover.ts`              | Movie endpoints and movie fields (`title`, `release_date`, US release certification) | TV uses other endpoints, field names, genre ids and content ratings                                      |
| `ingest/wikidata.ts`, `notable.ts`, `ondemand.ts` | Wikidata class `Q11424` (film)                                                       | Series need their own class and properties                                                               |
| `policy/tier.ts`                                  | Evidence thresholds measured on films                                                | Must be measured again for series                                                                        |
| `ai/retrieve.ts`, prompts, `reco`                 | Candidates are films; runtime and year mean a film's                                 | "Something short" or "from the 90s" needs a definition for series                                        |
| `/film/[id]`, structured data, copy               | Film wording and `schema.org/Movie`                                                  | A route and page of its own                                                                              |
| `series`, `series_members`, `/series`             | **"Series" means a film series such as a trilogy**                                   | Name television tables and routes `shows` to avoid a costly confusion                                    |

## A practical path

Each step can ship alone, and films keep working throughout.

1. **Decide the scope and the permissions.** TMDB's terms question ([LICENSING.md](LICENSING.md)) covers TV data too. TV also adds rows: check the Neon storage limit first.
2. **Schema, additive only.** Add `kind` (`film` by default, or `show`) to `films`, and make `tmdb_id` unique per kind. Give shows TMDB lists alone a different id prefix from `T`. Add `seasons` and `episodes` that reference the title. Keep the table name `films`: renaming it touches every query for no gain to a viewer.
3. **Guard the film queries first.** Put `kind = 'film'` in `visible()`, then check each query that reads `films` without it. Do this before the first show is imported, or shows will leak into film shelves, search and the assistant.
4. **Import.** Add TV endpoints beside the movie ones in the TMDB client, with their own job, ceiling and tests. Start with a small, notable set.
5. **Browse and a show page.** Add `/show/[id]` and a TV section, and opt search in explicitly.
6. **Progress.** Add an `episode_watches` table keyed by user and episode. Leave `watch_events` for films. A show's state is derived from its episodes.
7. **Recommendations and the assistant last,** measured with their own evaluation set. Films and shows should not share a ranking until that shows it helps.

The larger risks are step 3 and the extra provider volume, not the interface.
