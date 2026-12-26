# MovieLoom v2: licensing, development permission vs public launch permission

Read on 2026-12-23. This is a working summary of provider terms, **not legal advice**. Evidence detail lives in the Lab's `docs/01-provider-terms.md` (PT) and `docs/03-feasibility-report.md` (FR).

**Two separate questions per provider.**

- **Development permission:** may we build, test and show the app to a few invited testers (no public launch) using this provider?
- **Public launch permission:** may we serve it to the general public?

Nothing here authorizes a public release. Only the owner's explicit approval does (see launch gate, section 3).

## 1. Matrix

| Provider                                          | Development permission                                                                                                                           | Public launch permission                                                                                                                                                                                                                                   | Status                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Wikidata** (CC0 data)                           | **Granted.** Needs a contact User-Agent. Serial requests, honour `Retry-After`                                                                   | **Granted.** CC0, courtesy credit only                                                                                                                                                                                                                     | Clear                                                                        |
| **Wikimedia Commons** (files)                     | **Granted** per file licence                                                                                                                     | **Granted per file**: author, licence name and link shown for every image. PD needs no credit                                                                                                                                                              | Clear (per-file check in CP-04)                                              |
| **Trakt**                                         | **Granted.** Own Development app, you plus up to 16 invited users. Free for non-commercial and commercial. No approval needed for permitted uses | **Open: Production access not yet requested.** Needs app link, privacy policy URL, the "uses Trakt but is not endorsed or certified by Trakt" page, expected users. Read-only apps get read-only Production access                                         | **Launch blocker L1**                                                        |
| **YouTube Data API + embedded player**            | **Granted** under the API ToS with default quota                                                                                                 | **Granted conditionally:** our privacy policy must say we use YouTube API Services and link Google's privacy policy; link the YouTube ToS; follow the player rules; revalidate stored IDs within 30 days; no billing account                               | Conditions owned by CP-12                                                    |
| **Cloudflare Workers AI** (Free plan)             | **Granted** on Workers Free (10,000 neurons/day, errors not charges)                                                                             | **No explicit public-use prohibition found**; general Self-Serve terms apply. Cloudflare may end a Free service at its discretion. Prompt/output retention **not found**: do not claim "no retention" in our policy until read on the Workers AI data page | Launch condition L4                                                          |
| **Llama 3.3 model licence**                       | Granted                                                                                                                                          | Granted with "Built with Llama" and the Llama AUP                                                                                                                                                                                                          | CP-12                                                                        |
| **Vercel Hobby**                                  | Granted (personal, non-commercial)                                                                                                               | Granted **only while** the site has no ads, no donations, no paid features                                                                                                                                                                                 | Standing constraint                                                          |
| **Neon Free**, **GitHub (public repo + Actions)** | Granted                                                                                                                                          | Granted                                                                                                                                                                                                                                                    | Clear                                                                        |
| **Google OAuth**                                  | Granted for the owner and testers                                                                                                                | Consent-screen verification rules for basic scopes (openid, email, profile) are **not yet checked**; read Google's current rules at CP-00                                                                                                                  | Launch condition L6                                                          |
| **TMDB**                                          | Used on the v2 preview since 2026-12-26 (owner accepted the risk; TMDB has not given permission)                                                 | Text, genres, keywords, artwork references and recommendations; also read by the film assistant (its AI clause is the unresolved concern, FR I-12). Attribution in footer and /legal. Refresh within 150 days; switch off with TMDB_ENABLED=false          | Its AI clause is why (FR I-12). v1 keeps its key until 30 days after cutover |

## 2. What the latest reading changed

- **Trakt privacy policy (read today at `app.trakt.tv/privacy`, last updated 2026-10-27):** it says Trakt does not sell personal data and does not use automated decision-making. It does **not** mention third-party API apps or AI. `trakt.tv/privacy` returned 403. Nothing found conflicts with a read-only, no-login use. The earlier "privacy policy unread" gap is closed; the owner should still read it before Production access is requested (handoff CP-13).
- **Trakt images:** upstream provenance is still not stated ("API access does not grant ownership of images"). Accepted as a documented risk with a mitigation: the `purge-trakt` job and Commons/title-card fallback (CP-04). Asking Trakt in writing is recommended, not blocking. Since 2026-12-24 images are not stored at all: the server fetches on demand and the CDN caches (`docs/ARTWORK.md`). Open question for Trakt: does a CDN edge cache count as "cached in your app or server"? The purge is now `DELETE FROM images WHERE provider = 'trakt'` plus purging the `art` cache tag.
- **Trakt data in AI prompts:** never. Only Wikidata (CC0) rows reach the model, so the "supplying data to other services" question does not arise.
- **Cloudflare:** the agreement bars opening extra accounts to multiply free quota (see `docs/SAFEGUARDS.md` section 3).

## 3. Launch gate (all must be true, plus the owner's explicit approval)

| ID  | Condition                                                                                                                                           | Status            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| L1  | Trakt Production (read-only) access granted. Owner has read Trakt's terms and privacy policy                                                        | Open, not started |
| L2  | MovieLoom privacy policy and terms published (covers OAuth data, AI processing by Cloudflare, YouTube API Services statement + Google privacy link) | Open, CP-12       |
| L3  | Attribution page complete: Wikidata, Commons per file, Trakt notice, YouTube ToS link, "Built with Llama"                                           | Open, CP-12       |
| L4  | Cloudflare Workers AI data retention read and the privacy policy matches; Self-Serve agreement update (effective 2027-01-15) re-read                | Open              |
| L5  | Trailer-channel allowlist reviewed by the owner (SPEC D2)                                                                                           | Open, owner       |
| L6  | Google OAuth consent-screen state checked; works for the intended audience                                                                          | Open, CP-00/CP-13 |
| L7  | Discovery policy and canon verified (0 adult titles in a 100-item default-shelf spot check)                                                         | Open, CP-06       |
| L8  | Owner explicitly approves the public release                                                                                                        | Not given         |

Until L1 to L8 are met the app stays on the `movieloom-v2` Vercel URL with invited testers (development permission only). The domain does not move.

## 4. No-go triggers

Trakt refuses Production access or forbids caching artwork; AI pass rate below 95% on the ported eval; any default shelf shows an adult title; a provider term turns out to be violated. Stop and ask.

## Update 2026-12-26: displayed ratings

The app now displays TMDB audience scores and vote counts, with the source named. This widens what is shown from TMDB; it
does not change the open question: TMDB has not given permission (see TMDB-QUESTIONS.md), the owner accepted the risk for a personal,
non-commercial project, and the app must not be launched publicly until that is resolved. Switch-off: `TMDB_ENABLED=false`.
