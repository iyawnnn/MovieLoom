# Written questions for TMDB (draft, not sent)

Send from the owner's TMDB account. Do not enable `TMDB_ENABLED` until the answers are in writing and recorded in `docs/PROVIDERS.md`.

MovieLoom is a free, non-commercial film discovery site for a small private beta: no ads, no payments, no sale of data. Its recommendations come from a chat companion that runs a language model on other sources (Wikidata, Wikipedia).

1. Does showing TMDB metadata, credits, artwork and search on catalog pages count as commercial use when the same site also has an LLM chat companion?
2. If the catalog is allowed, may TMDB data stay entirely outside the model, its prompts, embeddings, retrieval and ranking, and is that separation enough?
3. Would TMDB keywords or recommendations in the chat companion's retrieval, which a model then summarises, need a commercial agreement? What are its terms?
4. Is a server-side cache of up to 150 days, refreshed or deleted afterwards, acceptable? Is a CDN edge cache of artwork acceptable?
5. Is the attribution on a legal page plus the film page enough, with the logo less prominent than ours?
6. Please confirm the general Terms of Use (themoviedb.org/terms-of-use) add no restriction beyond the API terms for this use.
