# Architecture

One SvelteKit app on Vercel, one Postgres database on Neon, and a set of scripts that fill the catalog, started by hand. There is no queue, cron, cache server or separate API.

```
browser ── Vercel CDN ── SvelteKit (src/routes) ── src/lib/server ── Neon Postgres
   │                          │
   └── image.tmdb.org         ├── Cloudflare Workers AI   assistant text, query embeddings
                              ├── Wikidata                a film the assistant was asked for and lacks
                              ├── Trakt image CDN         through /art, cached
                              └── Google, Resend          sign-in, account email

your machine ── scripts/ ── Wikidata, Wikipedia, TMDB, Trakt, YouTube ── Neon Postgres
```

Page requests never call TMDB's, Trakt's or YouTube's API. Those run only in `scripts/`, and a test (`tests/enrich/tmdb.test.ts`) fails if a route imports the TMDB client.

## Where things are

| Path                              | Holds                                                                                                                      |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/routes`                      | Pages, and JSON endpoints under `api/`. They read the session, validate input, call `src/lib/server` and set cache headers |
| `src/lib/components`, `lib/ui`    | Shared components; icons and the image fallback                                                                            |
| `src/lib/*.ts`                    | Browser-safe helpers and the shared types (`types.ts`)                                                                     |
| `src/lib/server/catalog`          | Film queries: browse, search, home rows, film page. `common.ts` has `visible()` and the `FilmSummary` projection           |
| `src/lib/server/discover`         | Home categories and evidence concepts                                                                                      |
| `src/lib/server/reco`, `ai`       | Reading a request, retrieval and similarity; the model call, its budget and the checks on its answer                       |
| `src/lib/server/personal`         | Taste profile and For You                                                                                                  |
| `src/lib/server/library`          | Watchlist, favorites, ratings, watch history, export                                                                       |
| `src/lib/server/franchise`        | Sourced franchises and TMDB collections                                                                                    |
| `src/lib/server/policy`           | Tier rules: which films may be shown                                                                                       |
| `src/lib/server/ingest`, `enrich` | The logic behind the scripts, with `fetch`, `sleep` and the clock passed in so tests run offline                           |
| `src/lib/server/art`              | The `/art` image route                                                                                                     |
| `src/env.ts`                      | Every variable the app reads. All are private                                                                              |
| `scripts`                         | Thin entry points for ingest, enrichment, evaluation and checks                                                            |
| `data`                            | Reviewed inputs: canon, channels, series orders, franchises, benchmarks                                                    |
| `drizzle`                         | Migrations                                                                                                                 |
| `tests`                           | Vitest by area, Playwright in `tests/e2e`                                                                                  |

## Rules the code depends on

1. **No film facts in code.** Titles, ids and picks come from the database with a source. `tests/no-hardcoded-catalog.test.ts` enforces it for routes and components. `franchise/featured.ts` is the one list of identifiers.
2. **Tier C is never shown,** on any path. Use `visible()` for every list; a direct query on `films` must exclude tier C itself.
3. **`TMDB_ENABLED` hides everything TMDB.** Read TMDB columns through `whenTmdb()` (`providers.ts`), never directly.
4. **Films unless asked.** A TV show is a row in `films` with `kind = 'show'`. `visible()` and search return films only until the caller passes `kind: 'show'` or `'all'`; a direct query must say which it wants. Links go through `titleHref()` ([TV-SERIES.md](TV-SERIES.md)).
5. **`user_id` comes from the session,** never from the request.
6. **Spending is reserved before the call.** Anything that uses a provider's quota goes through a counter in `usage` first ([PROVIDERS.md](PROVIDERS.md)).
7. **Signed-in responses are `private, no-store`;** guest pages are cached by the CDN (`applyCache` in `seo.ts`).

## Database

Postgres 17 on Neon through `neon-http`: one statement per request and **no interactive transactions** (the `Db` type forbids them). Write a single statement, or make the steps safe to repeat. Extensions: `pg_trgm`, `unaccent`, `fuzzystrmatch`, `vector`.

| Group            | Tables                                                                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalog          | `films`, `people`, `credits`, `film_text`, `film_tmdb`, `film_embeddings`, `images`, `trailers`, `channels`, `related`, `discover_list`, `show_details`, `show_seasons` |
| Policy           | `film_evidence`, `canon`, `match_review`                                                                                                                                |
| Franchises       | `franchises` and its `franchise_*` tables, `collections`, `collection_members`, `series`, `series_members` (film series, not television)                                |
| Accounts         | `user`, `session`, `account`, `verification`, `rate_limit` (Better Auth; generated by `pnpm auth:schema`)                                                               |
| Viewer           | `library`, `watch_events`, `user_signal`, `user_interest`, `user_taste`                                                                                                 |
| Operations       | `usage` (budgets), `job_runs`                                                                                                                                           |
| Legacy, not used | `conversations`, `conversation_messages`, `images.blob_key`. Removing them needs the owner's approval ([PERSONALIZATION.md](PERSONALIZATION.md))                        |

- A film's id is its Wikidata id (`Q…`), or `T<tmdb id>` for a film and `TV<tmdb id>` for a show only TMDB lists (TMDB numbers the two separately), or `ml:<slug>` for a curated film with neither.
- Viewer tables cascade from `user`. `usage` rows for a user do not, so account deletion removes them explicitly.
- `search_text` and `title_keys` are maintained by ingest and a trigger; the search index depends on them.

## The assistant

`POST /api/companion` (`src/routes/api/companion/handle.ts`):

1. **Read** the request into constraints (`reco/turn.ts`, `parse.ts`, `exclusions.ts`): genres, era, people, "like X", things to avoid. `reco/medium.ts` reads films or shows, seasons, miniseries and episode counts; those are SQL conditions too, and last through follow-ups.
2. **Retrieve** candidates from the catalog in SQL (`ai/retrieve.ts`). `mode` (`film` or `show`, from the page) limits every query to that kind; a request that asks for the other gets `switchTo` and no search. A title to be "like" is read first (`reco/reference.ts`, either kind), and its words are cut out before anything else is parsed. Titles are then ranked by story (`catalog/semantic.ts`): embeddings, TMDB keywords and overview words, not genre alone. Without an embedding the keywords decide. "Like X" offers only titles among the 40 closest to X (`CLOSEST`), whatever limits come on top, so a narrow request gets few titles or none rather than unrelated ones. "Shorter", "longer" and "fewer episodes" are measured (`reco/length.ts`) against the title named, or else the titles last shown: running time for films; episodes, seasons and total hours for shows. They become SQL limits that last through follow-ups, and the reply says what was measured, or that no length is known. A number the viewer states ("maximum 2 seasons") wins over a measured one. People and characters (`reco/names.ts` reads them, `ai/entities.ts` checks them) are a condition on every one of these: "featuring X" and "with X" mean an appearance, "directed by X" the director or creator, "like X" the title. Evidence is `credits` plus the actor and character names in `film_tmdb.extras.cast`, never the model. Those lists hold at most 20 names per title and one part per actor in a show, so small roles are missing, and with TMDB off there are no characters. A one-word name that several characters share puts the best-known one first and says so. A franchise stays through follow-ups, and a genre, date or person asked for with it narrows its own titles. A described request is never filled up with titles that match only its genre. Exclusions are hard filters: a film with no evidence is dropped, not assumed fine. "No true crime" removes crime titles tagged as real cases (`trueCrime()`), not the crime genre.
3. **Look up** a named film or show the catalog lacks on Wikidata, within daily limits (`ingest/ondemand.ts`). An empty search offers the same lookup (`POST /api/lookup`), sharing those limits. A title is imported on its own only when exactly one film or show goes by the typed name; otherwise the search page offers the matches to pick from, and Ask imports nothing. A title found this way has Wikidata's facts only until the weekly jobs add a poster and embedding.
4. **Write.** If the budget allows, Mistral Small 3.1 24B keeps the candidates that fit, however few, and writes one sentence. It cannot name another film.
5. **Check.** The reply is rejected or repaired when it claims something the catalog does not support (`ai/claims.ts`), including a genre or theme that the picks do not show.
6. **Fall back.** Without budget, or with `AI_ENABLED=false`, the same films are returned with a template reply. Every journey works without AI.

Chats stay in the browser tab. Nothing typed is stored. How the model was chosen: [eval/MODELS.md](eval/MODELS.md).
