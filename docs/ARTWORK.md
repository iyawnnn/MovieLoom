# Artwork: on-demand retrieval, CDN-cached (replaces the Blob store)

> **Update 2026-12-27: TMDB images now load straight from TMDB's CDN. The `/art` route below serves Trakt images and is the second source for TMDB ones.**
>
> - **Cause of the blank posters:** the per-visitor cap in `/art` (200 provider fetches a day). The usage counters show one visitor at exactly 200 on 12-24, 12-25 and 12-26, after which every uncached image was refused until the next UTC day. The 60-a-minute cap was hit as well. An earlier report that budgets were not the cause was wrong.
> - **Fix:** `imageUrl()` returns the stored `https://image.tmdb.org/t/p/<size>/...` address, which is how TMDB documents its images being used, so no cap or proxy of ours is involved. The caps are unchanged and still protect Trakt, which forbids hotlinking.
> - **Kinds:** `poster` (English, then wordless), `backdrop` (wordless), `card` (a still carrying the English title, used on landscape cards) and `logo` (title artwork for the hero). `pnpm enrich:tmdb --images` refreshes the references; it downloads no images.
> - **Sizes:** `src/lib/art.ts` offers the browser TMDB's widths through `srcset`; `Poster.svelte` loads cards as they near the viewport.
> - **When an image fails:** TMDB's CDN, then `/art`, then `/art` again after 5 seconds, then the film's poster over a blurred copy of itself (landscape cards), then the title card.
> - **Cast portraits** (`w185`, lazy) load from the same host; only their paths are stored (`film_tmdb.extras`).
> - **CSP:** `img-src` is `'self' data: https://image.tmdb.org`.
> - **Privacy:** visitors' browsers now contact TMDB's CDN, which sees their IP address (no Referer is sent). The privacy page says so.

Status 2026-12-24. Supersedes the Blob design in `ARCHITECTURE.md` (Images row) and CP-04's "download at ingest" step.

## Why it changed (incident audit)

The Vercel Blob store `movieloom-v2-art` was suspended (`limits-exceeded-suspended`, every URL answers 403) after the Trakt enrichment run.

- **Limit:** Blob on the Hobby plan includes **2,000 Advanced Operations** a month, and an upload (`put`) is one Advanced Operation. Exceeding it blocks the store for 30 days; nothing is billed. Source: Vercel "Blob pricing and limits" page, updated 2026-12-16.
- **Cause:** `scripts/enrich/trakt.ts` called `put()` once per image, for every eligible film, with `--limit` defaulting to `Infinity`, `concurrency: 4`, `allowOverwrite: true`, and no counter or ceiling anywhere. It stored **2,250 images** (1,344 posters and 906 backdrops, 148 MB), so the 2,001st upload crossed the cap. Nothing in the code or the tests knew the cap existed. The design assumed storage size (1 GB) was the limit and never looked at operations.
- **Not the cause:** no billing, no second store, no retries storm. Storage used was 15% of the allowance.
- **Same mistake elsewhere?** See the provider audit below: every other provider already had a hard budget, and the one provider without a per-run ceiling (the Trakt API script) now has one.

Not touched, as instructed: the Blob store and its 2,250 objects stay where they are, no store was created, nothing was deleted, billing stays off, no quota was worked around.

## Design

```
page HTML  ──►  <img src="/art/Q238211/poster">         same origin; no provider URL, no storage URL, ever
                     │
        Vercel CDN ──┤ HIT  → served from the edge; no function runs (the common case)
                     │ MISS → /art route (SvelteKit endpoint)
                     ▼
        1. shape: id and kind valid, no query string, canonical path only   (junk: 404, cached, no DB)
        2. DB:    images.source_url for a non-tier-C film                    (none: 404, cached)
        3. budget: per-client, per-day, per-minute upstream caps + breaker   (refused: 429 no-store / 404 for 60 s)
        4. fetch: https + allowlisted host, manual redirects, 8 s, 1 MB, image/* only, no cookies, no Referer
        5. reply: 200, Cache-Control s-maxage=30 days, browser max-age=7 days, Vercel-Cache-Tag art,art-<id>
```

- **Postgres holds references, not bytes.** `images.source_url` (migration `0002_art_source_url.sql`) is the provider's image URL. A CHECK constraint (`images_source_url_host_chk`) only allows `https://media.trakt.tv/…` and `https://walter-r2.trakt.tv/…`, so a bad value cannot even be stored. The 2,250 existing rows were back-filled from the URL already kept in `attribution`: **zero Trakt requests and zero downloads were needed to switch.** `blob_key` is now nullable and nothing reads it (legacy; delete the column when the Blob store is retired).
- **Dynamic:** posters and backdrops follow whatever `source_url` currently says. Re-running `pnpm enrich:trakt` updates references only. After changing a reference, purge the edge copy with the tag `art-<film id>` (or `art` for all) using Vercel's cache invalidation.
- **No bulk step exists any more.** There is no job that fetches many images. An image is fetched only because a visitor asked for it, once per 30 days per edge region at most.

### Bounds and where they live

| Guard                                                                 | Value                                                                                                                                                             | Code                                  |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Allowed hosts (exact match, https, no port, no credentials, no query) | `media.trakt.tv`, `walter-r2.trakt.tv`                                                                                                                            | `art/source.ts`, DB CHECK             |
| Redirects                                                             | followed by hand, max 2, every hop re-validated                                                                                                                   | `art/fetch.ts`                        |
| Time, size, type                                                      | 8 s, 1 MB (largest stored: 425 KB), webp/jpeg/png, 2 KB minimum                                                                                                   | `art/fetch.ts`                        |
| Request shape                                                         | id regex, kind poster/backdrop, **no query string**, **canonical path only** (an alias like `/art/%511/poster` is one more cache key and one more provider fetch) | `art/serve.ts`                        |
| Provider fetches per UTC day                                          | 1,000                                                                                                                                                             | `ART_LIMITS.dailyUpstream`            |
| Provider fetches per minute                                           | 60                                                                                                                                                                | `perMinuteUpstream`                   |
| Provider fetches per client per day                                   | 200, keyed on a hash of the IPv4 address or IPv6 /64                                                                                                              | `perIpDailyUpstream`, `art/client.ts` |
| Invocations per client per minute (per instance, best effort)         | 300                                                                                                                                                               | `perIpPerMinute`                      |
| Breaker                                                               | provider answers 401/403/429 → no provider calls until the end of the 15-minute window                                                                            | `breakerMinutes`                      |
| Concurrent misses for one image                                       | one provider fetch, shared                                                                                                                                        | `inflight` map                        |
| Kill switch                                                           | `ART_ENABLED=false`                                                                                                                                               | `src/env.ts`                          |
| Tier C                                                                | never served                                                                                                                                                      | `art/lookup.ts`                       |
| Auth, sessions, cookies                                               | not run on `/art/*` (a session lookup is a DB read per image; a cookie would stop the CDN caching)                                                                | `hooks.server.ts`                     |
| Per-client refusals                                                   | uncached `429`, never shared with other callers                                                                                                                   | `art/serve.ts`                        |
| Counters                                                              | `usage` table: `art-up`, `art-fail`, `art-rate@…`, `art-ip:<hash>`, `art-breaker@…`; old per-client rows pruned by `pnpm maintain:prune`                          | `usage-prune.ts`                      |

Placeholders: a film with no stored reference gets no `<img>`; a 404/429/network failure fires the image `error` event and `Poster`/`FilmHero` show the typographic card. Posters in sideways shelves past the fifth card are requested only when scrolled within 300 px (IntersectionObserver); grid and hero images use native `loading="lazy"` / `fetchpriority`.

## Trakt compliance

The Trakt images guide says: _"All images are required to be cached in your app or server and not loaded directly from our CDN. Hotlinking images is not allowed and will be blocked."_ The API Use Policy says images "must be cached", forbids "bulk harvesting, or mirroring Trakt data to build a reusable copy of its catalog", and says caching "does not permit … continuing to use Trakt-sourced catalog metadata and artwork after your integration ends."

- **No hotlinking:** no page, script, CSS or JSON contains a Trakt URL. The CSP `img-src` is `'self' data:`, so a browser could not load one if a bug put it there. Only our server contacts the Trakt CDN, with no cookies or Referer.
- **Cached:** each image is held by the CDN for up to 30 days and by the browser for 7, so repeat views never reach Trakt.
- **No bulk copy:** nothing is stored beyond the URL; fetching is driven by visitors and capped at 1,000 a day.
- **Purge on exit:** `DELETE FROM images WHERE provider = 'trakt'` makes `/art` answer 404 immediately for uncached images; purge the `art` cache tag to drop the edge copies.
- **Residual risk, owner decision (unchanged from `LICENSING.md` L-items):** the guide says "cached in your app or server". A CDN edge cache that Vercel may evict and refill is a cache, but Trakt has not said in writing that it counts, and provenance and re-serve rights of the images remain unanswered (provider-terms open question 2). Ask in the Trakt GitHub discussions before launch; if the answer is no, the fallback is to stop showing Trakt art (placeholders already work) and use Wikimedia Commons or generated cards.

## Free-tier arithmetic (Vercel Hobby, 2026-12-24 docs)

Hobby allotments: Fast Data Transfer 100 GB, Fast Origin Transfer 10 GB, CDN Requests 1,000,000, Function Invocations 1,000,000, Active CPU 4 h, Image Transformations 5,000 (not used). Exceeding one pauses the feature for 30 days, so these are the real ceilings.

| Resource                          | Cost of this design                                                                                              | Capacity                                                                                              |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Function invocations (art misses) | ≤ 1,000 a day by the cap; at most ~2,250 distinct images × refills                                               | ≤ 30,000 a month at the cap, 3% of 1 M                                                                |
| Fast Origin Transfer              | one 65 KB image per miss; a full refill of all 2,250 is ~148 MB                                                  | 1.5% of 10 GB                                                                                         |
| Fast Data Transfer                | measured 2.2 MB for a cold mobile home view (31 posters), 1.75 MB for a browse page (24), 0.5 MB for a film page | about 20,000 cold sessions a month (≈5 MB each); returning visitors are cheaper (7-day browser cache) |
| **CDN Requests (the tight one)**  | every image view counts, hit or not: ~61 per cold session (31 + 24 + 6) plus pages                               | **about 15,000 cold sessions a month, ~500 a day**                                                    |

That is plenty for the private beta and not for a public launch. The levers if traffic grows, in order of effect: fewer posters per shelf view (lower `DEFER_FROM` or drop the sideways rows' off-screen cards), smaller image variants (Trakt serves `thumb`/`medium` sizes; the stored URL is `medium`), longer browser cache. All are code changes, none needs billing.

## Provider audit: guards against the same mistake

| Provider               | Hard limit                          | Guard before this change                                           | Guard now                                                                                                                                |
| ---------------------- | ----------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel Blob            | 2,000 advanced ops / month          | **none**                                                           | removed; `tests/security/no-bulk-storage.test.ts` fails the build if an object-storage SDK appears in `src`, `scripts` or `package.json` |
| Trakt API              | 500 GET / 5 min                     | 650 ms pacing, stop on 429                                         | plus per-run default 300, ceiling 1,000 (`RUN_DEFAULT`, `RUN_CEILING`, tested)                                                           |
| Trakt image CDN        | not published; "hotlinking blocked" | n/a (was bulk download)                                            | 1,000 / day, 60 / min, 200 / client / day, breaker on 401/403/429                                                                        |
| YouTube Data API       | 10,000 units / day                  | DB ledger, ≤ 3,000 units and ≤ 30 searches per Pacific day, atomic | unchanged                                                                                                                                |
| Cloudflare Workers AI  | 10,000 neurons / day                | budget 5,000 / day, per-user and per-IP caps, breaker, kill switch | unchanged                                                                                                                                |
| Wikidata Query Service | polite use                          | limiter ≤ 150 / min, retry/backoff                                 | unchanged                                                                                                                                |
| Neon                   | storage and compute hours           | 18 MB used                                                         | `maintain:prune` keeps the usage table small                                                                                             |
| Vercel CDN / functions | table above                         | not modelled                                                       | modelled, with measured numbers                                                                                                          |

## Verification (what was measured, not assumed)

- **Local, real data and the real provider** (production build, `vite preview`, Neon dev branch): `/art/Q238211/poster` returned 106,384 bytes of `RIFF…WEBP`, with the cache headers above. Junk requests (`?x=1`, `logo`, `..%2Fetc`, unknown film, tier C film) were all 404 with no provider call. Browser run at 390 px and 1280 px: no request to any host other than the app itself, no broken images, 0 non-200 once the per-minute cap was sized for a cold home page (the first sizing, 20 a minute, refused most of a cold page and was raised to 60).
- **Lazy loading:** the mobile home page asked for 31 posters instead of 71 once the sideways shelves were deferred.
- **Repeat visits:** three visits to `/browse` in one browser profile caused 24, 0 and 0 provider fetches (browser cache, `max-age=604800`).
- **CDN on a real deployment** (`movieloom-v2` preview, behind Vercel Authentication, requested with `vercel curl`): the same poster four times gave `x-vercel-cache: MISS`, `HIT`, `HIT`, `HIT` (`Age` 0, 3, 7, 10) and **one** provider fetch: the `art-up` counter in Postgres moved 159 → 160.
- **Tests:** `tests/art/*` (source allowlist, bounded fetch and redirects, budgets, breaker, aliases, per-client caps, shared in-flight fetch, DB-down), enrichment now reference-only, CSP, migration, e2e for the route.

## Failure investigation, 2026-12-27 (Atonement, 3 Idiots, Amélie)

Read-only audit of the dev database and the live provider URLs, then one fix. Distinguishing the possible causes:

| Cause                        | Finding                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing provider data        | **Not the cause for these three.** Each has TMDB and Trakt poster and backdrop rows. Across tier A (4,856 films): 69 have no poster at all (58 with no TMDB id, 49 of those already marked as TMDB misses, 9 with no IMDb id), 267 have no backdrop. Those show the typographic placeholder by design.                                                      |
| Wrong path                   | None: the stored URLs return 200 `image/jpeg` with long cache lifetimes.                                                                                                                                                                                                                                                                                    |
| Stale cache / negative cache | None: the `images` table holds no negative entries; failures are never written there.                                                                                                                                                                                                                                                                       |
| Provider errors or breaker   | No `art-fail`, `art-breaker` or `art-off` counters on any recent day.                                                                                                                                                                                                                                                                                       |
| Exhausted daily budget       | No: 315 provider fetches today of 1,000, 319 yesterday, 543 at the 12-24 peak.                                                                                                                                                                                                                                                                              |
| **Per-minute cap**           | **Yes, intermittently.** `art-rate` (60 fetches a minute across all visitors) was reached in 2 of 13 active minutes. A cold home page asks for dozens of posters at once, the overflow got `404` with `s-maxage=60`, so the CDN cached the placeholder for a minute. This is inferred from counters and code, not observed in a browser.                    |
| Language                     | The enrichment requests details with `language=en-US` and stores one `poster_path`; the images endpoint and `include_image_language` are not used, and poster language is not stored. So a foreign-language poster for a foreign film can be what TMDB calls primary, and a better English or textless poster is never selected. How often is not measured. |

Fix shipped: the per-minute refusal is now `503` with `Cache-Control: no-store` and `Retry-After: 5` (never cached), and
`Poster.svelte` asks again after 4 s and 12 s before settling for the placeholder. The daily cap, per-minute cap, per-client caps,
breaker and the "browser only talks to us" rule are unchanged; no quota was raised and no object storage was reintroduced.

Not done, needs a decision or an enrichment run:

1. **Language-aware poster selection**: fetch `append_to_response=images&include_image_language=en,null` once per film (a token run, about one request per film) and store the best English-or-textless `file_path`. Needs the owner to approve the run.
2. **Hotlinking `image.tmdb.org` from the browser** would remove the proxy and the per-minute cap, and cut Fast Data Transfer. It breaks "the browser only talks to us", sends visitors' IPs to TMDB, and sits inside the unresolved TMDB licensing question. Not done.
3. The 69 posterless films keep the placeholder.
