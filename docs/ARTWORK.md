# Artwork

Postgres stores addresses, never image files.

| Source    | How it reaches the browser                                                                  |
| --------- | ------------------------------------------------------------------------------------------- |
| **TMDB**  | Straight from `image.tmdb.org`, as TMDB documents. No proxy or cap of ours is involved      |
| **Trakt** | Through our `/art/<film>/<kind>` route and the Vercel CDN, because Trakt forbids hotlinking |

- **Kinds:** `poster` (English, then wordless), `backdrop` (wordless), `card` (a still carrying the English title) and `logo` (title artwork). Cast portraits also come from TMDB; only their paths are stored.
- **Sizes:** `src/lib/art.ts` offers TMDB's widths through `srcset`. `Poster.svelte` loads cards as they near the viewport.
- **When an image fails:** TMDB, then `/art`, then `/art` again after 5 seconds, then the film's poster over a blurred copy of itself, then a card with the title.
- **CSP:** `img-src 'self' data: https://image.tmdb.org`. Visitors' browsers therefore contact TMDB, which sees their IP address but no Referer. The privacy page says so.
- **Avatars:** `/avatar` fetches the signed-in viewer's own Google picture on the server, from `lh*.googleusercontent.com` only.

## The `/art` route

```
/art/Q238211/poster ── Vercel CDN ── HIT: served from the edge, no function runs
                            │ MISS
                            ▼
   1. shape    known id and kind, no query string, canonical path only       else 404, cached
   2. lookup   images.source_url of a film that is not tier C                else 404, cached
   3. budget   per visitor, per minute, per day; breaker                     else 429 or 503, not cached
   4. fetch    allowlisted host, redirects rechecked, 8 s, 1 MB, images only
   5. reply    CDN 30 days, browser 7 days, cache tags `art` and `art-<id>`
```

| Guard            | Value                                                               | Code                                 |
| ---------------- | ------------------------------------------------------------------- | ------------------------------------ |
| Hosts            | `media.trakt.tv`, `walter-r2.trakt.tv`                              | `art/source.ts`, a CHECK in Postgres |
| Provider fetches | 1,000 a day, 60 a minute, 200 a day per visitor                     | `ART_LIMITS` in `art/serve.ts`       |
| Breaker          | 401, 403 or 429 stops fetching for the rest of the 15-minute window | `art/serve.ts`                       |
| Off switch       | `ART_ENABLED=false`                                                 | `src/env.ts`                         |
| Session lookup   | skipped, so nothing sets a cookie                                   | `hooks.server.ts`                    |

After changing a stored address, purge the tag `art-<film id>` in Vercel.

## Lessons kept

- **2026-12-24, Blob store suspended.** An enrichment run uploaded 2,250 images to Vercel Blob, whose free plan allows 2,000 uploads a month. Nothing had counted uploads. Images are no longer stored, and `tests/security/no-bulk-storage.test.ts` fails if an object-storage SDK appears. The old store `movieloom-v2-art` and `images.blob_key` are unused.
- **2026-12-24 to 27, blank posters.** TMDB images went through `/art`, so one visitor could use up the 200-a-day cap. They now load from TMDB directly.
- **CDN requests are the tight limit on Vercel Hobby.** The estimate before the redesign was about 500 cold visits a day. It has not been measured since.
