# Metadata providers and recommendation-engine options

Working notes, not legal advice. Read 2026-12-26. `docs/LICENSING.md` keeps the launch-gate matrix; this file records the decisions made in the cinematic-redesign round and why.

## Decisions

| Source | Used for | Decision |
| --- | --- | --- |
| **Wikidata** (CC0) | Film identity, genres, countries, languages, cast and crew, series membership | Keep as the spine. Ingestion stays bounded and serial. Its labels are uneven (848 Filipino films have no genre label), so labels alone cannot prove a film is, or is not, something. |
| **Wikipedia** (CC BY-SA, lead paragraph only) | `film_text.lead` for 92% of non-C films | Keep. It is the only plot-level evidence the free sources give us. Used to verify exclusions ("no ghosts"), to read a genre the labels miss, and to show a short description with its source and licence. Attribution is kept on the page that shows the text. |
| **Trakt** | Related-film edges as a small ranking boost only | Unchanged. Licensing clarification is still pending (`docs/TRAKT-QUESTIONS.md`): no bulk enrichment, no Trakt text shown or sent to a model. |
| **TMDB** | Not used | **Not reintroduced.** Reviewed the public API terms (themoviedb.org/api-terms-of-use and the developer FAQ). Free use is for non-commercial projects with TMDB attribution and a not-endorsed notice. The terms separately list use with a chatbot, ad-supported sites and AI/ML use as commercial, which needs a written agreement. MovieLoom's recommendations are an AI chat, so the clause applies to us. Search-result summaries were used for this review; if TMDB is ever considered again, read the full terms and ask TMDB in writing first. |
| **Artwork** | Same-origin `/art` proxy with a per-IP daily cap, CDN cached | Unchanged. No bulk fetch, no Blob storage. Mature art is withheld unless the viewer opted in. |
| **YouTube** | Embedded trailers from an allowlisted channel list | Unchanged. The Quick View fetches a trailer only when "Watch trailer" is pressed, and never for tier C or hidden Mature films. |

The provider layer (`src/lib/server/ingest`, `catalog`, `art`) is untouched, so a source can still be swapped without changing the pages.

## Recommendation engine: options considered

The original failure ("horror without ghosts" returned Feng Shui, The Shining, Drag Me to Hell) came from treating a negative as a theme and from trusting model prose. Fixes are in `src/lib/server/reco/parse.ts` and `src/lib/server/ai/retrieve.ts`.

| Option | Verdict | Why |
| --- | --- | --- |
| Keep a model-only prompt and tweak it | Rejected | A model cannot be made to honour a negative reliably, and nothing checks its answer. |
| **Parse the request into constraints, retrieve from the catalog, verify, then let the model write only the reply** | **Adopted** | Exclusions are hard filters checked against labels, titles and the Wikipedia lead. A film with no evidence is dropped, not assumed clean. Every recommendation is a catalog film id, so none can be invented. |
| Bounded model-generated candidate lists | Not adopted | The model can name films, but we then have no way to confirm they satisfy an exclusion, and each one costs a turn. Kept as a possible future source of *candidates* only, verified by the same checks. |
| Semantic retrieval over lead embeddings | Already present for similar-film search (`embed.ts`, `query-embedder.ts`, budgeted). Not widened | Improves "feels like" matches but cannot prove an exclusion either. Kept inside its existing Workers AI budget. |
| Other free Workers AI models | Not switched | Llama 3.3 70B is only asked to write a short reply and choose among verified candidates, so a model change would not fix the failures found. Revisit if the free-tier neuron budget is the constraint. |

## Known limits (stated to the user, not hidden)

- A plot-level exclusion is only as good as the lead text. When fewer than a few films can be verified, the reply says so instead of padding.
- Films with no lead and no labels are never offered when an exclusion is active.
- A film the Mature setting hides is offered as a count ("2 more are hidden by your Mature setting"), never silently replaced by unrelated films.
