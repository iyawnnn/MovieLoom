# Metadata providers and recommendation-engine options

Working notes, not legal advice. Read 2026-12-26. `docs/LICENSING.md` keeps the launch-gate matrix; this file records the decisions made in the cinematic-redesign round and why.

## Decisions

| Source                                        | Used for                                                                      | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Wikidata** (CC0)                            | Film identity, genres, countries, languages, cast and crew, series membership | Keep as the spine. Ingestion stays bounded and serial. Its labels are uneven (848 Filipino films have no genre label), so labels alone cannot prove a film is, or is not, something.                                                                                                                                                                                                                                                                                                                                                                  |
| **Wikipedia** (CC BY-SA, lead paragraph only) | `film_text.lead` for 92% of non-C films                                       | Keep. It is the only plot-level evidence the free sources give us. Used to verify exclusions ("no ghosts"), to read a genre the labels miss, and to show a short description with its source and licence. Attribution is kept on the page that shows the text.                                                                                                                                                                                                                                                                                        |
| **Trakt**                                     | Related-film edges as a small ranking boost only                              | Unchanged. Licensing clarification is still pending (`docs/TRAKT-QUESTIONS.md`): no bulk enrichment, no Trakt text shown or sent to a model.                                                                                                                                                                                                                                                                                                                                                                                                          |
| **TMDB**                                      | Not used                                                                      | **Not reintroduced.** Reviewed the public API terms (themoviedb.org/api-terms-of-use and the developer FAQ). Free use is for non-commercial projects with TMDB attribution and a not-endorsed notice. The terms separately list use with a chatbot, ad-supported sites and AI/ML use as commercial, which needs a written agreement. MovieLoom's recommendations are an AI chat, so the clause applies to us. Search-result summaries were used for this review; if TMDB is ever considered again, read the full terms and ask TMDB in writing first. |
| **Artwork**                                   | Same-origin `/art` proxy with a per-IP daily cap, CDN cached                  | Unchanged. No bulk fetch, no Blob storage. Mature art is withheld unless the viewer opted in.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **YouTube**                                   | Embedded trailers from an allowlisted channel list                            | Unchanged. The Quick View fetches a trailer only when "Watch trailer" is pressed, and never for tier C or hidden Mature films.                                                                                                                                                                                                                                                                                                                                                                                                                        |

The provider layer (`src/lib/server/ingest`, `catalog`, `art`) is untouched, so a source can still be swapped without changing the pages.

## Recommendation engine: options considered

The original failure ("horror without ghosts" returned Feng Shui, The Shining, Drag Me to Hell) came from treating a negative as a theme and from trusting model prose. Fixes are in `src/lib/server/reco/parse.ts` and `src/lib/server/ai/retrieve.ts`.

| Option                                                                                                             | Verdict                                                                                          | Why                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep a model-only prompt and tweak it                                                                              | Rejected                                                                                         | A model cannot be made to honour a negative reliably, and nothing checks its answer.                                                                                                                          |
| **Parse the request into constraints, retrieve from the catalog, verify, then let the model write only the reply** | **Adopted**                                                                                      | Exclusions are hard filters checked against labels, titles and the Wikipedia lead. A film with no evidence is dropped, not assumed clean. Every recommendation is a catalog film id, so none can be invented. |
| Bounded model-generated candidate lists                                                                            | Not adopted                                                                                      | The model can name films, but we then have no way to confirm they satisfy an exclusion, and each one costs a turn. Kept as a possible future source of _candidates_ only, verified by the same checks.        |
| Semantic retrieval over lead embeddings                                                                            | Already present for similar-film search (`embed.ts`, `query-embedder.ts`, budgeted). Not widened | Improves "feels like" matches but cannot prove an exclusion either. Kept inside its existing Workers AI budget.                                                                                               |
| Other free Workers AI models                                                                                       | Not switched                                                                                     | Llama 3.3 70B is only asked to write a short reply and choose among verified candidates, so a model change would not fix the failures found. Revisit if the free-tier neuron budget is the constraint.        |

## Known limits (stated to the user, not hidden)

- A plot-level exclusion is only as good as the lead text. When fewer than a few films can be verified, the reply says so instead of padding.
- Films with no lead and no labels are never offered when an exclusion is active.
- A film the Mature setting hides is offered as a count ("2 more are hidden by your Mature setting"), never silently replaced by unrelated films.

> **Update 2026-12-26:** the owner accepted the licensing risk and TMDB is now switched on for the `v2` preview (`TMDB_ENABLED=true`). TMDB has not given permission; the findings below remain accurate. To switch off: set `TMDB_ENABLED=false` (hides TMDB text, artwork, related edges and AI evidence at once), then rerun `scripts/ingest/film-embed.ts` to rebuild embeddings without TMDB text. To delete the data: `delete from film_tmdb; delete from images where provider='tmdb'; delete from related where source='tmdb'; delete from collection_members; delete from collections;`. TMDB content must not be kept more than 6 months without refresh.

## TMDB: disabled adapter, licensing findings and scope (2026-12-26)

An identity and detail client exists but is **off and wired to nothing**: `src/lib/server/enrich/tmdb.ts` (`byImdb`, `details` with credits, keywords and recommendations in one call). `loadTmdb` returns `null` unless `TMDB_ENABLED=true` and `TMDB_READ_TOKEN` are both set, and a test fails if any page, route, hook or script imports it. The owner's existing read token is in the gitignored local `.env` with `TMDB_ENABLED=false`. Validated 2026-12-26: `/3/authentication` returned 200 and a live lookup, verify and details round trip worked (59 cast, 18 keywords, 20 recommendations for one film). No v3 key is stored: the adapter does not use it.

**The token is not secret in practice.** It is the v1 key, which v1's shipped bundle exposes. Keep it server-side, never log it, and rotate it 30 days after cutover as already planned; do not make v2 depend on it more than this.

### Terms read (api-terms-of-use, last updated 20 Oct 2023)

Read through a fetch that summarised the page (direct download is blocked with HTTP 403), not as verbatim text. The linked general Terms of Use (themoviedb.org/terms-of-use), which section 1.B incorporates, were **not** read. Owner: read both primary pages before relying on this.

- 1.A reserves the right to use TMDB data to train ML or AI applications. 1.C bars use "in or for training an ML or AI based application".
- 1.C bars caching any TMDB data for longer than 6 months, and bars derivatives. `TMDB_MAX_CACHE_DAYS` is 150.
- 2 says the licence permits no commercial use, and lists use on a chatbot or LLM-based system, charging for an app that integrates TMDB, and training or validating AI systems as commercial, needing a separate written agreement. TMDB decides what counts and may monitor.
- 3 requires the TMDB logo (less prominent than ours) and the notice that the product uses TMDB but is not endorsed, certified or approved by it.
- 1.D: on termination, delete all TMDB content, cached copies included.

### Permitted scope (what this means for MovieLoom)

- MovieLoom's companion is an LLM chat, which section 2 names. Whether the plain catalog pages of the same product count is TMDB's call, so **nothing is enabled and no TMDB data is stored** until TMDB answers in writing (`docs/TMDB-QUESTIONS.md`, drafted, not sent).
- **Never, even after an agreement that allows the catalog:** TMDB text, keywords, credits or recommendations in a prompt, an embedding, the companion's retrieval or ranking, or any evaluation set, unless that agreement says so in terms. That keeps the AI path on Wikidata and Wikipedia as now.
- If the answer allows catalog display only: show metadata, credits, artwork and search from TMDB with the attribution above, refresh or delete within 150 days, and keep it out of everything in the previous bullet.

### Could TMDB simplify the AI recommendations?

On the merits, yes: keywords such as "ghost" would verify exclusions directly, and its recommendations would help similar-film ranking. That is the barred use above, so this stays an option to raise with TMDB, not a build. Nothing in `reco/` or `ai/` changed.

### Before it could be switched on

1. TMDB's written answer (the blocker), and the owner's decision on the attribution UI on the legal and film pages.
2. **Schema:** `films` has `trakt_id` only. A `tmdb_id` column, a `fetched_at` per TMDB-derived row (to enforce the 150 days), and `tmdb` in `image_provider` need a migration on Neon `dev` first. Not written.
3. **Artwork:** `ART_HOSTS` (`src/lib/server/art/source.ts`) allows only the Trakt hosts, so TMDB images need `image.tmdb.org` there. The route stays a same-origin proxy and CSP `img-src` stays `self`. Not added.
4. **Matching:** `/find` returns no IMDb id, so `verifyTmdbMovie` reaches `review` at best on title and year, as for Trakt.
5. **Budget:** about 250 ms between calls, no retry loop, no bulk run until the agreement exists. Existing identities, libraries, conversations, auth and franchise data are untouched: TMDB would only add rows keyed to the existing film id.

## Ratings and discovery (2026-12-26)

TMDB is the only rating source: `vote_average` and `vote_count` (shown as "TMDB", at least 5 votes), the US certification, popularity
and release status feed ranking, the age badge and the home categories. No IMDb score is stored or shown. TMDB discover lists
(`trending`, `now_playing`, `upcoming`, `popular`) are stored in `discover_list` by `pnpm enrich:discover`; turning `TMDB_ENABLED` off
hides every TMDB-derived rating, category and genre decision, and the labels and Wikipedia reach answer instead.
