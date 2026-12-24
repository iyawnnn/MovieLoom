# MovieLoom v2: CP-00 safeguards

Written 2026-12-23 on branch `v2`. Source of truth for the product is the handoff in `C:\CodeProjects\MovieLoom-Lab` (SPEC, ARCHITECTURE, IMPLEMENTATION, `docs/01..03`). This file records what CP-00 verified and where it **corrects or tightens** the handoff. Where they differ, this file wins until the handoff is edited.

## 1. The old Vercel project must never deploy v2

**Risk.** The old project `movie-loom` (`prj_7lR9AQZ7OiHNgCqZVDGbZHMTs1if`, Vite preset, production branch `main`, domain `movieloom.iansebastian.dev`) is Git-connected to this repo (verified: its deployments carry `githubCommitRef: main` for `iyawnnn/MovieLoom`). Two moments could make it build SvelteKit code with the Vite preset:

1. Every push of `v2` (a preview build, harmless to production but noisy and wasteful).
2. **The cutover merge of `v2` into `main`**, which would be a _production_ build of the old project.

**Safeguard (in the repo, no change to the old project's settings).** `vercel.json` on `v2` sets `ignoreCommand`. Vercel runs it before building: exit 0 skips the build, exit 1 builds. The command skips unless `VERCEL_PROJECT_ID` is set **and** is not the old project's ID. So:

| Project building                       | Result                                                                                  |
| -------------------------------------- | --------------------------------------------------------------------------------------- |
| `movie-loom` (old)                     | skipped, on `v2` pushes and after the merge to `main` (the file arrives with the merge) |
| a project whose ID is unknown or unset | skipped (fails safe)                                                                    |
| `movieloom-v2` (new)                   | builds                                                                                  |

`scripts/check-vercel-ignore.mjs` asserts these cases (4/4 pass locally, run in CI from CP-01).

**Why this shape.** A skipped build never replaces the live deployment, never touches an alias or domain. (Whether skipped builds count toward Hobby deployment limits was not verified.) The old deployment `dpl_BxS82HXVELp2pxV1rN9Y7wuBqFRT` (built from `0b2247f`, tagged `v1-final`) stays serving. The old project's settings, env vars and deployments are unchanged, which keeps the CP-00 "diff before/after" trivially empty.

**Not yet verified (honest gap).** Whether Vercel exposes `VERCEL_PROJECT_ID` to the ignore step is not stated in the docs I could reach. The command fails safe if it does not (the old project skips, and so would `movieloom-v2`, which would be loud and harmless). **Verification step, needs approval to push:** the first `v2` push must show the old project's deployment as _Canceled / Ignored_ and `movieloom-v2` building. If `movieloom-v2` is skipped, tighten the command to match its project ID once it exists.

**Optional second layer (needs approval, not applied):** set the same command as the old project's Ignored Build Step in its dashboard, or disconnect its Git integration just before the cutover merge. The in-repo guard is enough for the stated risk; the second layer protects against someone removing `vercel.json`.

**Cutover order (CP-14), additional to the handoff:** (1) confirm `movie-loom` shows `v2` previews as Ignored; (2) merge; (3) confirm no new `movie-loom` production deployment appeared; (4) only then move the domain.

## 2. YouTube quotas, verified separately (2026-12-23)

Pages: `developers.google.com/youtube/v3/determine_quota_cost` and `/getting-started` (no "last updated" date on either; both agree).

| Bucket                                                     | Limit                | Cost per call     | Resets           |
| ---------------------------------------------------------- | -------------------- | ----------------- | ---------------- |
| `search.list` (its **own** bucket)                         | **100 calls/day**    | 1                 | midnight Pacific |
| `videos.insert` (own bucket)                               | 100 calls/day        | 1                 | midnight Pacific |
| Everything else, combined (`videos.list`, `channels.list`) | **10,000 units/day** | `videos.list` = 1 | midnight Pacific |

Quote: "The `search.list` and `videos.insert` methods have their own quota buckets. Each of these methods has a default daily limit of 100 per day. The quota cost is 1 per call."

**Corrections to the handoff.**

- ARCHITECTURE §4/§8 treat search as 100 units (`search capped at 30/day (3,000 units)`, ingest budget 8,000 units). That is the **old model**. Search does not draw from the 10,000 pool. The lab's "6,318 units for 63 searches" figure was an estimate under the old model; the real draw was about 63 of the search bucket and a handful of general units.
- Production limits, tracked as two counters (`usage.yt_units`, `usage.yt_searches`): **search ≤ 30/day** (30% of its bucket) and **general ≤ 3,000 units/day** (30% of 10,000). The job stops at either.
- Quota belongs to the Google Cloud **project**, so production gets a **dedicated project** (the lab key sits in the project "Web Portfolio", which other things may use). One project per app is normal. Do not create several projects to multiply quota (YouTube Developer Policies).
- The API is called by GitHub Actions ingest only. No request path and no user action can spend YouTube quota.
- Not stated on either page, so **still unverified**: whether billing must be enabled for an API key, and the 50-IDs-per-call limit (lab evidence: 241 IDs validated in 5 calls). Never add a billing account; if Google demands one, stop and ask.

## 3. Cloudflare Workers AI: shared quota and application limits

**Verified (pricing page dated 2026-12-14, limits page 2026-12-11).** "Our free allocation allows anyone to use a total of 10,000 Neurons per day at no charge." Resets 00:00 UTC. On Workers Free, exceeding it makes operations fail with an error; no billing. Text generation is 300 requests/min. `wrangler dev` inference also counts. The pages do not say "per account", so one pool per account is **an inference**, supported by the lab seeing foreign usage (I-19: 4.3k neurons from `gpt-oss-120b` and "Other" that no lab script produced).

**No bypassing.** The Cloudflare Self-Serve agreement §2.2.1 (c) forbids use "intended to circumvent Service-specific usage limits, quotas" and (e) forbids automation "to produce multiple accounts". So **MovieLoom will not open extra accounts to multiply the free allocation.** The handoff's "dedicated Cloudflare account" (I-19) is therefore replaced by: keep the one existing account, **stop every other use of it while MovieLoom is live**, and budget as if some of the pool were already gone. Opening a new account only for isolation is a decision for the owner, not for this plan.

**Application-level limits (env-configurable; defaults are intentionally lower than the handoff's 9,000 / 20 / 5):**

| Control                  | Default                                                                                                                                                                  | Why                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `AI_DAILY_NEURON_BUDGET` | **5,000** neurons/day (50%)                                                                                                                                              | The other 50% absorbs usage the app cannot see. About 150 turns at the measured 32.5 neurons/turn |
| Reservation              | reserve 350 neurons (the worst case at one token per byte under the input caps) before each call, reconcile with `usage` after                                           | Typical turn is about 50 and is refunded; the reserve only bounds calls in flight                 |
| Input caps               | user text 500 bytes; 4 history turns of 500 bytes (user/assistant strings only); 30 candidates, each field clipped, catalog <= 5,000 bytes (UTF-8 bytes, not characters) | Bounds the prompt, so one call cannot spend far past the reservation                              |
| Unknown cost             | a timeout, network error or missing `usage` is charged one full reservation per such request (`reconcile(t, {spent, unknownAttempts})`)                                  | The request may still have been billed                                                            |
| `AI_USER_TURNS_PER_DAY`  | 10                                                                                                                                                                       | Signed-in                                                                                         |
| `AI_IP_TURNS_PER_DAY`    | 3                                                                                                                                                                        | Anonymous, hashed IP                                                                              |
| Request rate             | at most 20 AI calls/min globally                                                                                                                                         | The provider allows 300/min                                                                       |
| Circuit breaker          | any provider quota or auth error (429 or the daily-allocation error) turns AI **off until 00:00 UTC** and serves the deterministic answer                                | The provider can exhaust the pool for reasons we cannot see                                       |
| `AI_ENABLED=false`       | kill switch                                                                                                                                                              | Every journey must work without AI                                                                |

Reset boundary is **00:00 UTC** for neurons (08:00 in the Philippines) and midnight **Pacific** for YouTube. Counters are keyed by UTC day for AI.

**Also:** the Self-Serve agreement says Cloudflare may end a Free service "in our sole discretion" (§2.6), so AI is never on a critical path. The agreement gets an updated version effective **2027-01-15**; re-read before launch.

## 4. Where each credential lives

| Secret                                         | Vercel `movieloom-v2`               | GitHub Actions              | Local `.env` |
| ---------------------------------------------- | ----------------------------------- | --------------------------- | ------------ |
| `DATABASE_URL` (per environment/branch)        | yes, scoped Production vs Preview   | ingest only                 | dev branch   |
| `BETTER_AUTH_SECRET`, OAuth client IDs/secrets | yes                                 | no                          | dev values   |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN`                | yes                                 | no (live AI eval is manual) | optional     |
| `TRAKT_CLIENT_ID`                              | no (request path never calls Trakt) | yes                         | yes          |
| `YOUTUBE_API_KEY`                              | **never**                           | yes                         | optional     |

Lab keys in `MovieLoom-Lab/.env` are not copied here. They are revoked at the end of CP-00 (the lab Cloudflare token expires 2027-01-22 regardless).

## 5. Source-backed data, no hardcoded recommendations

Standing rules for every checkpoint:

1. Every displayed film fact comes from a DB row with `src` provenance. No title, QID, year, shelf, "pick" or franchise list is typed into frontend code.
2. Shelves, "Tonight", similar and "For you" are queries over tiered catalog data. Franchise order comes from `series_members` rows only.
3. **Enforced by a test from CP-01** (`tests/no-hardcoded-catalog.test.ts`): it fails if any non-test source under `src/routes` or `src/lib/components` contains a Wikidata QID literal (`Q\d{3,}`), an `ml:` slug, or a film title from `data/benchmark-curated.csv`. Seeds and fixtures live only under `data/` and `tests/`.
4. The AI may only pick IDs from retrieved candidates (schema enum), and Trakt/YouTube data never enters a prompt.

## 6. On-demand film lookup from the companion (2026-12-24)

When a viewer names a film the catalog lacks, the companion may import it from Wikidata (CC0) for that request (`src/lib/server/ingest/ondemand.ts`).

- Source: the Wikidata search API and the query service only, the same permitted source as the bulk ingest, with the contact User-Agent (`UA_CONTACT`, a URL) and the shared pacing limiter. At most 5 candidate films are checked and 3 imported per lookup, inside a 7 second time box.
- Quota: 60 lookups a day for the whole site, 10 per signed-in user, 4 per anonymous visitor (hashed IP, as for AI turns). Counters live in the `usage` table (`lookup:site`, `lookup:user:<id>`, `lookup:ip:<hash>`). Over a limit the companion still answers from what the catalog holds and says so.
- A title Wikidata does not know is remembered for the day (`lookup_miss:<hash of the normalised text>`), so repeats and typo retries cost nothing.
- Imported films pass the same evidence and tier rules as bulk ones. An imported film with no rating is tier A mature or tier B, never shown on default shelves. Nothing the viewer typed is stored beyond the hash.
- Similar-film ranking is computed live from verified catalog fields (genres, director, cast, series, year); Trakt data adjusts the order only, and neither Trakt nor Wikidata text enters an AI prompt.
- Avatars: Google profile images are fetched by the server (`/avatar`) from `lh*.googleusercontent.com` only, with no redirects, a 5 second timeout, image types only and a 300 KB cap, so the page's `img-src 'self'` policy stays unchanged.
