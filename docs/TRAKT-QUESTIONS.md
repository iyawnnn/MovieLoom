# Questions for Trakt (draft, not posted)

Nothing here has been posted anywhere. The owner approves the text first.

## Channel

Trakt's API repository says questions go to GitHub Discussions (category **Q&A**) and bugs to Issues: `trakt/trakt-api`. Production API access and anything private go through the developer portal (developer.trakt.tv). A public Discussion is the right place for the caching and licensing questions, because the answer helps other developers and gives us something citable.

## Already answered in public (not official)

Discussion 522, "How to respect the API image policy?" (April 2025): a community member answered "implement a cache of some sort and not be hitting the actual image directly every time you want to display it outside of the first time, per client or whichever level of service you're using". This supports a shared server-side cache but is not a Trakt statement, and it does not cover edge caches, cache lifetime, rights or AI. We should ask the narrower questions below instead of repeating that one.

## Draft post (Q&A)

**Title:** Does a CDN edge cache satisfy the image caching rule? Rights holder, lifetime, and AI features

**Body:**

Hi, I am building a small non-commercial film discovery site (private beta, about 1,400 titles). We store only Trakt image URLs, not the image files. When a visitor needs a poster, our server fetches it once from `media.trakt.tv` or `walter-r2.trakt.tv` and serves it from our own domain with `Cache-Control: s-maxage=2592000` (30 days) so our CDN keeps it. Browsers never contact Trakt, and we cap our own fetches at 1,000 a day and stop for 15 minutes on any 401, 403 or 429. We have not applied for Production access yet.

1. The images guide says images must be "cached in your app or server and not loaded directly from our CDN". Does an HTTP edge cache in front of our server (the copy lives in the CDN's cache, not our own storage) satisfy that? Or do you need the files held in storage we control?
2. Is a 30-day cache acceptable, or what maximum age should we use before re-fetching?
3. Who holds the rights to the posters and backdrops, and what attribution do you want next to them? We currently credit Trakt on an attribution page.
4. Our film titles, years and credits come from Wikidata, not from Trakt. We use Trakt only for ids and images, and never send Trakt data to an AI model. The site has an AI film-recommendation chat that picks from our own catalog. Is showing Trakt posters next to those AI-chosen films consistent with the API terms?
5. For Production access, what do you need from us?

Thanks.

## If the answers are no

Delete rows where `provider = 'trakt'` in `images` and purge the `art` cache tag. The site falls back to its typographic placeholders with no layout change.
