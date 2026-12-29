# Providers, quotas and budgets

Everything runs on free tiers with no billing account attached. A limit is enforced by our code before the provider's own limit is reached. Whether each provider allows this use is a separate question: [LICENSING.md](LICENSING.md).

## Roles

| Source                   | Used for                                                                          | Called from                    | Not used for                                |
| ------------------------ | --------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------- |
| **Wikidata** (CC0)       | Identity, genres, countries, cast and crew, awards, series                        | Jobs; the assistant's lookup   |                                             |
| **Wikipedia** (CC BY-SA) | The lead paragraph, shown with source and licence                                 | Jobs                           |                                             |
| **TMDB**                 | English titles, overviews, ratings, keywords, artwork, collections, current lists | Jobs. Browsers load its images | Anything while `TMDB_ENABLED` is not `true` |
| **Trakt**                | Second source of images; related-film edges as a small ranking signal             | Jobs; `/art` for images        | Displayed text, or anything sent to a model |
| **YouTube**              | Embedded trailers from reviewed channels (`data/channels.csv`)                    | Jobs; the player on click      | Anything sent to a model                    |
| **Workers AI**           | The assistant's two sentences; embeddings (BGE-M3)                                | App; jobs                      | Facts                                       |
| **Resend**, **Google**   | Account email; sign-in                                                            | App                            |                                             |

TMDB ratings are always labelled TMDB, shown with their vote count and only from 5 votes. They are never called IMDb.

## Limits

| Provider         | Free allowance                                                                                                                         | Ours                                                                                            | Where                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------- |
| Workers AI       | 10,000 neurons a day, reset 00:00 UTC                                                                                                  | **5,000** a day                                                                                 | `ai/budget.ts`                     |
| Assistant turns  |                                                                                                                                        | 10 a day per account, 3 per visitor, 20 a minute in all; 300 asks a day per visitor of any kind | `ai/budget.ts`, `api/companion`    |
| Query embeddings | the same neurons                                                                                                                       | 1,000 a day; 40 per account, 15 per visitor                                                     | `ai/query-embedder.ts`             |
| Wikidata lookups | polite use                                                                                                                             | 60 a day; 10 per account, 4 per visitor; 150 requests a minute                                  | `ingest/ondemand.ts`               |
| Trakt images     | no hotlinking                                                                                                                          | 1,000 fetches a day, 60 a minute, 200 per visitor a day                                         | `art/serve.ts`                     |
| Trakt API        | 500 requests in 5 minutes                                                                                                              | 300 films a run, at most 1,000                                                                  | `enrich/trakt-run.ts`              |
| YouTube          | 100 searches and 10,000 units a day, Pacific time                                                                                      | **30** searches, **3,000** units                                                                | `enrich/ledger.ts`                 |
| Resend           | 100 emails a day, 3,000 a month                                                                                                        | 60 a day, plus 30 kept for recovery; 3 an hour per address                                      | `mail.ts`                          |
| TMDB             | about 50 requests a second                                                                                                             | One request every 50 to 250 ms, jobs only                                                       | `enrich/tmdb.ts`                   |
| Neon             | 100 compute hours, 5 GB transfer a month and 1 GB storage per project; over the transfer limit it answers 402 until the 1st, 00:00 UTC | `maintain:prune`; check before an import                                                        | [DEVELOPMENT.md](DEVELOPMENT.md)   |
| Vercel Hobby     | 1,000,000 CDN requests, 100 GB transfer a month                                                                                        | CDN caching of guest pages and images                                                           | `seo.ts`, [ARTWORK.md](ARTWORK.md) |
| Vercel Blob      | 2,000 uploads a month                                                                                                                  | **Not used.** A bulk upload suspended the store; a test blocks object-storage SDKs              | `tests/security/no-bulk-storage`   |

`pnpm ops report` prints today's use. Counters live in `usage`, keyed by UTC day (YouTube by Pacific day), with visitors as hashes only.

### How the AI budget holds

- Each call reserves 350 neurons, the worst case under the input caps, and is corrected to the real cost afterwards. A typical turn costs 50 to 75. A timeout or a reply without usage is charged in full.
- Any quota or authorisation error from Cloudflare switches AI off until 00:00 UTC, and the catalog answers alone.
- The other half of the free allowance is left for use the app cannot see. Do not raise the budget, reset the counters, or open a second account: Cloudflare's agreement forbids multiplying the allowance.

## Rules when changing a provider

1. Add the counter and its test before the first real call, and give every job a per-run ceiling.
2. Never add a payment method. If a provider asks for one, stop and ask the owner.
3. Keep keys on the server. Trakt, YouTube and TMDB tokens are for jobs only.
4. Never send a name, email, account id, Trakt data or YouTube data to a model.

## Switching TMDB off

Set `TMDB_ENABLED=false` and redeploy: its text, images, ratings and collections disappear at once, and Wikidata, Wikipedia and Trakt answer instead. To remove the data too, for example if permission is refused:

```sql
delete from film_tmdb;
delete from images where provider = 'tmdb';
delete from related where source = 'tmdb';
delete from discover_list;
delete from collection_members;
delete from collections;
```

Then run `pnpm ingest:embeddings` with the switch off, because the embeddings include TMDB text. TMDB data must be refreshed within 6 months; `enrich:tmdb` refetches at 120 days.
