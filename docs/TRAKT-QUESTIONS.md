# Questions for Trakt (draft, not sent)

Nothing here has been posted anywhere. The owner decides whether and where to ask (Trakt API discussions on GitHub, or API support). Do not include personal details beyond the app name and public URL.

Context: MovieLoom is a small non-commercial film discovery site. It stores only Trakt image URLs (never the image files). Its server fetches an image on demand from `media.trakt.tv` / `walter-r2.trakt.tv`, and serves it from its own domain with a CDN cache header (30 days at the edge, 7 days in the browser). Browsers never contact Trakt. Fetches are capped at 1,000 a day, 60 a minute, 200 per visitor a day, and stop for 15 minutes on any 401, 403 or 429.

1. Your images guide says images must be "cached in your app or server and not loaded directly from our CDN". Does an HTTP edge cache in front of our server (the response is served from the CDN's cache for up to 30 days) satisfy that, or do you require the files to sit in storage we control?
2. Is the cache lifetime above acceptable, or what maximum age do you expect before we re-fetch?
3. Are the image files you serve licensed for display by third-party apps, and who is the rights holder (posters and backdrops come from the studios or from user uploads)? We would like to credit and link correctly.
4. Do we need to display a Trakt attribution next to each image, or is the site-wide attribution page enough?
5. Our film titles, years and credits come from Wikidata (CC0), not from Trakt. We use Trakt only for ids and images, and we never send Trakt data to an AI model. Is that use consistent with your API terms? Please confirm that using the Trakt id lookup plus images is not "bulk harvesting or catalog mirroring" at our scale (about 1,400 films).
6. For Production API access, what do you need from us?

Fallback if the answer to 1 or 3 is no: delete rows where `provider = 'trakt'` in `images` and purge the `art` cache tag; the site shows its typographic placeholders (no layout change).
