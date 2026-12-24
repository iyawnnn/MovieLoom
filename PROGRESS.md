# MovieLoom v2: PROGRESS

**Resume protocol.** Read this file first, then continue from the first checkpoint whose status is not `done`. Ingest jobs resume from `job_runs.cursor`. Update this file in the same commit as the work.

- Branch: `v2` (never merge to `main` before CP-14). Tag `v1-final` = `0b2247f` = the live v1 deployment `dpl_BxS82HXVELp2pxV1rN9Y7wuBqFRT`.
- Source of truth (read-only, outside this repo): `C:\CodeProjects\MovieLoom-Lab\` `SPEC.md`, `ARCHITECTURE.md`, `IMPLEMENTATION.md`, `docs/01-provider-terms.md`, `docs/03-feasibility-report.md`, and the lab scripts/data to port (`scripts/*.mjs`, `data/*`). Corrections to the handoff live in `docs/SAFEGUARDS.md` and win over it.
- Licensing: `docs/LICENSING.md` (development permission vs public launch permission, launch gate L1 to L8).
- Lab `.env` holds the lab's keys. Never read it into logs or commit it. It is revoked at the end of CP-00.

## Stop and ask the owner before

Creating or upgrading any account or plan; anything that could cost money; adding a payment method; pushing to GitHub (a push can start Vercel builds); production deploys, DNS or domain changes; merging to `main`; deleting data; any provider term that looks violated; any unresolved licensing blocker; a material change to SPEC; a result that misses an acceptance threshold by design. **The public release needs explicit owner approval after L1 to L8 (docs/LICENSING.md).**

## Checkpoints

| CP  | Name                          | Status                        | Notes                                                                                                                                                           |
| --- | ----------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 00  | Accounts and repo setup       | **done**                      | Neon, Vercel, Blob, keys done. Google OAuth client created 2026-12-24 (GitHub dropped: Google only)                                                             |
| 01  | Scaffold                      | **done**                      | CI green on `af032a7`; protected preview builds on push                                                                                                         |
| 02  | Schema and migrations         | **done**                      | Applied to Neon `dev` only; `preview` and `main` branches not migrated                                                                                          |
| 03  | Wikidata ingest               | **done (local runs)**         | Live: 199/207 benchmark identities, 0 x 429, resume proven. Scheduled Action needs `main`                                                                       |
| 04  | Trakt enrichment and images   | **done; art redesigned**      | 1,367 Trakt ids; artwork is now on-demand and CDN-cached from references in Postgres (`docs/ARTWORK.md`), no Blob                                               |
| 05  | Trailers                      | **done, partial**             | 49 of 121 tier A have a validated trailer; YouTube search quota hit (429), rerun after reset                                                                    |
| 06  | Discovery policy and canon    | **done**                      | A 206 / B 1,437 / C 12. Default-visible A 125, mature opt-in A 81. See `docs/TIERS.md`.                                                                         |
| 07  | Catalog UI                    | **done**                      | Home, browse, search, film, series, design system; axe clean at 360 and 1280 px                                                                                 |
| 08  | Auth and library              | **done**                      | Library e2e 7/7 on dev DB; real Google round trip verified on localhost 2026-12-24 (see Google OAuth below)                                                     |
| 09  | Similar and personalization   | **done**                      | 19,635 related edges; For you shelf on home for signed-in users (reasons, tier A only, 3+ signals, no filler); e2e 7/7; ranking quality on real data unmeasured |
| 10  | AI companion                  | **done, thin catalog**        | Taglish and genre retrieval fixed, prose-only picks grounded, deterministic fallback; live 8 calls; quota error shape unverified; tier A only (121 films)       |
| 11  | Franchise viewing order       | **done**                      | Two cited release orders and one cited story order imported on dev and checked in desktop and mobile browsers.                                                  |
| 12  | Legal, attribution, hardening | **done, pre-launch**          | CSP, headers, legal pages, noindex switch; launch gate L1 to L8 still open                                                                                      |
| 13  | Private beta                  | **owner walkthrough pending** | OAuth setup and real consent flows, Vercel dashboard usage baseline, Trakt reply, real-device check and invitation approval.                                    |
| 14  | Cutover                       | todo                          | needs owner approval                                                                                                                                            |

## CP-00 detail

### Done locally (2026-12-23)

- Branch `v2` and annotated tag `v1-final` created locally on `0b2247f`. **Not pushed.**
- Confirmed with the Vercel API (read-only): the old project's latest production deployment is `dpl_BxS82HXVELp2pxV1rN9Y7wuBqFRT`, built from `main` at `0b2247f` ("Add Favicon"), which equals local `main` HEAD and `origin/main`. So `v1-final` is exact.
- **Safeguard 1, old project cannot deploy v2:** `vercel.json` `ignoreCommand` + `scripts/check-vercel-ignore.mjs` (4/4 pass). Details and the one unverified assumption: `docs/SAFEGUARDS.md` section 1.
- **Safeguard 2, YouTube quotas verified separately:** search.list has its own 100/day bucket at 1 per call; everything else 10,000 units/day. The handoff's "search = 100 units" is outdated. Limits set to search 30/day and general 3,000 units/day. `docs/SAFEGUARDS.md` section 2.
- **Safeguard 3, shared Workers AI usage:** no extra accounts (Cloudflare agreement 2.2.1 c, e). App budget 5,000 neurons/day with a circuit breaker, per-user 10, per-IP 3. `docs/SAFEGUARDS.md` section 3.
- **Safeguard 4, licensing split:** `docs/LICENSING.md`. Trakt privacy policy now read (silent on API apps and AI).
- **Safeguard 5, no hardcoded catalog data:** rule recorded; enforced by a test from CP-01 (`docs/SAFEGUARDS.md` section 5).
- `.env.example` (names only), `.gitignore` covers `.env.*`, `scripts/verify-keys.mjs` ported (exit 0 with no keys set; only the public Wikimedia call runs).

### Push and verification (2026-12-24, owner approved the push)

- Before pushing: remote is the public `iyawnnn/MovieLoom` (default branch `main`); only the project `movie-loom` is linked to it (Vercel `list_projects` by repo URL); its production deployments all come from `main`. `scan-secrets --range origin/main..HEAD`: 6 commits, 59 file versions, clean. Literal check of the 5 lab `.env` values against all patches: the 4 credentials are absent; the only match is `UA_CONTACT`, which is the public GitHub profile URL.
- Pushed exactly `v2` and `v1-final`. Remote `main` is still `0b2247f`.
- **CI** (run 51377978089 on `fced2db`): every step green (install, secret scan, vercel-ignore, check, lint, unit, build, bundle check, Playwright).
- **Old project ignores v2:** Vercel recorded the `v2` build `dpl_ENabqRPor26EW7baQtQMhCtvirgs` as `CANCELED` (preview, no target); no new production deployment. **Guard confirmed in practice.**
- **Live domain still v1:** `movieloom.iansebastian.dev` returns HTTP 200, HTML byte-identical to the pre-push capture, same bundle `index-Bp1wGOtz.js`; `movie-loom.vercel.app` 200.
- Scanner follow-ups from automated review: `--range` mode added; then fixed so merge commits are diffed per parent (`-m`), with a regression test (`tests/scan-secrets-range.test.ts`) that fails without the fix.

### Waiting on the owner (each is an external step)

1. **Push** `v2` and `v1-final` to `origin`. This is the first real test of safeguard 1: the old project must show the `v2` build as Ignored.
2. **Create Vercel project `movieloom-v2`** (Hobby, production branch `v2`, region `sin1` if Hobby allows), linked to `iyawnnn/MovieLoom`.
3. **Create Neon project `movieloom`** (Free, ap-southeast-1) with branches `main`, `preview`, `dev`.
4. **Vercel Blob store** on `movieloom-v2`.
5. **Google and GitHub OAuth apps.**
6. **Trakt app** (Development). Production access is requested at CP-13, not now.
7. **YouTube key** in a **new dedicated Google Cloud project**, restricted to YouTube Data API v3, no billing.
8. **Cloudflare:** a Workers AI-only token on the existing account (no new account), or the owner decides otherwise.
9. **GitHub Actions secrets.**
10. Optional: the same ignore command as the old project's dashboard Ignored Build Step.

Credentials go into Vercel/GitHub/`.env` by the owner; they never pass through chat. Accept when `node --env-file=.env scripts/verify-keys.mjs` passes and no payment method exists on any account.

## CP-01 detail

### Done locally (2026-12-23), evidence

- `sv@1.12.1` scaffold (minimal, TypeScript) + add-ons prettier, eslint, vitest (unit), playwright, tailwindcss, sveltekit-adapter (vercel), drizzle (postgresql + neon-http), better-auth. The old React app was removed on `v2` only (it stays on `main`, `v1-final`).
- `pnpm check`: 1363 files, 0 errors, 0 warnings. `pnpm lint`: clean. `pnpm test:unit --run`: 3/3 (no-hardcoded-catalog guard over `data/benchmark-curated.csv`, 197 titles). `pnpm build`: ok with the Vercel adapter. `pnpm check:bundle`: 14 client files, 12 secret names, none present. `pnpm scan:secrets`: pass plus self-test. `pnpm check:vercel-ignore`: 4/4. Playwright smoke on the production preview: 1/1.
- Pre-commit hook (`.githooks/pre-commit`, enabled by `prepare` through `scripts/setup-hooks.mjs`) runs the secret scan on staged files. Verified: a staged fake key makes the hook exit 1 and the commit is refused. (An earlier `;`-chained `prepare` silently did not enable it under pnpm on Windows; fixed.)
- `.github/workflows/ci.yml` written (not yet run: it needs a push).

### Still open for CP-01 acceptance

- CI green on GitHub and the `movieloom-v2` preview rendering the placeholder: need the push and the Vercel project (CP-00 approvals 1 and 2).

## CP-03 and CP-06 live evidence (2026-12-24, Neon `dev` branch)

Commands (all with `node --env-file=.env`, dev branch only): `pnpm ingest:wikidata --mode benchmark`, `pnpm ingest:wikidata --mode ph [--batch N] [--max-batches N]`, `pnpm ingest:canon`; counts and identity check: `node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/ingest/report.ts`.

- **Benchmark:** `data/benchmark-qids.csv` is the lab's verified identity set (207 rows, 199 distinct QIDs; 8 PH rows have no QID in the lab data: PH-038 PH-039 PH-045 PH-052 PH-074 PH-086 PH-088 PH-089). 199 films ingested in 5 batches (about 15 s, all HTTP 200). Identity check: 199 of 207 equal (stored film has the lab's QID, the lab's IMDb id, and a release year within 1 of the curated year); the 8 are the rows the lab itself left unresolved. Title also equal for 193; the other 6 films are labelled in English on Wikidata where the curated list has the Tagalog title. This check is weak by construction (we ingest the lab's QIDs), so it proves the stored data agrees with the lab, not that matching is independent. A re-run after success adds no rows.
- **PH discovery:** PH films (P31 Q11424, P495 Q928) with an IMDb id or an English Wikipedia article, oldest-modified first, capped at 1,500 films (31 batches). Dev DB after both jobs: films 1654, people 2594, credits 4690, series 25, series_members 42, canon 78, match_review 0, job_runs 2. Duplicate film ids 0, duplicate credits 0.
- **Rate limit:** every WDQS response counted by the entry point: no 429 in any run; peak 5 requests in any 60 s window (limit 150). Not counted: the failed attempts below were 500/502.
- **Forced stop and resume:** `--max-batches 2` left the job `running` with a cursor; a later run resumed from it (batches 2 then 20 then 31 on one job_runs row; one row per job). A benchmark crash/restart is also covered by an existing offline test.
- **Bugs the first live SPARQL run exposed (each has a test):** (1) the incremental page sub-select was evaluated after the detail unions and WDQS timed out at 60 s (HTTP 500); fixed with `hint:Query hint:optimizer "None"` inside the sub-select (~14 to 20 s per 50 films); (2) 502/504 gateway errors were fatal, now retried with back-off; (3) errors hid the server message, now a 160 character excerpt; (4) a page still too heavy for WDQS (HTTP 500) is retried at half size. Added: optional `linked` filter on the incremental query.
- **Wall time:** benchmark about 15 s; PH about 12 min in total over several runs, including the failed attempts.
- **Canon (CP-06):** `data/canon.csv` holds 78 rows: the lab's PH benchmark films that have an English Wikipedia article, `source_url` = that article. Mature flag: 1 (the article's lead calls it an erotic thriller). The importer (`src/lib/server/policy/canon.ts`) rejects rows without an https wikipedia/wikidata source, a QID, a reason or a true/false mature flag, and skips films not in the DB; all 78 imported, 0 rejected. **Not imported (no Wikipedia article, so no verifiable source):** 13 PH benchmark films matched by the lab: PH-008, PH-023, PH-024, PH-044, PH-090, PH-091, PH-092, PH-093, PH-094, PH-096, PH-098, PH-099, PH-100; plus the 9 unresolved PH rows above. So "benchmark PH tier A = 100% with canon" is not met by canon alone for these; they need other tier evidence or an owner-provided source.
- **Caveats:** the `reason` text only records the curation list and that the article exists, it is not an award citation. `classifyFilm` sends adult-genre films to C before canon, so a mature canon film with an adult Wikidata genre would still be C. Awards and distributors are not stored (src only). Weekly sweep and Action wiring still not built.

## Artwork redesign evidence (2026-12-24, commits 32dfc55, 26a9618, daa24d2)

Full write-up: [docs/ARTWORK.md](docs/ARTWORK.md). Summary of what was run:

- Migration `0002_art_source_url` applied to Neon `dev` only: 2,250 of 2,250 image rows have `source_url` (back-filled, host CHECK present), 2,250 legacy `blob_key` values kept. No provider request was made to switch.
- Local, real provider: one poster 106,384 bytes of WebP; junk, query, alias, unknown and tier C requests all 404 with 0 provider calls.
- Browser (Playwright, production build, 390 and 1280 px): 0 requests to any other host, 0 broken images; mobile home asked for 31 posters (was 71 before deferring off-screen shelf cards); three visits to `/browse` cost 24, 0, 0 provider fetches.
- Preview deployment (`daa24d2`, behind Vercel Authentication, fetched with `vercel curl`): home HTML has 0 Trakt hosts, 0 Blob hosts, 174 `/art` paths, CSP `img-src 'self' data:`. Same poster four times: MISS, HIT, HIT, HIT, one provider fetch. 20 different posters twice: 20 MISS then 20 HIT, `art-up` counter +20 (not +40).
- Counters after all testing: `art-up` 180 provider fetches in total (local and preview), `art-fail` 0, no breaker opened.
- CI: the first two pushes of this work failed `prettier --check` on `docs/SECURITY.md` (my edit was not formatted); fixed in `daa24d2`, CI green.
- Two automated security reviews of the route found real issues, both fixed with tests: encoded path aliases (second cache key and provider fetch for one image) and per-client refusals that were cached and shareable; plus IPv6 /64 client keys and pruning of old per-client rows.
- Not measured: HIT ratio under real traffic, Vercel's own CDN Requests counter (no API in this session), Trakt's reaction to server-side fetches over time.

## CP-13 product walkthrough (2026-12-24)

- **Discovery on Neon `dev`** grew from 120 to 125 default films, 94 of them Philippine, in a catalog of 1,655. There are 81 additional opt-in A films, 1,437 B films available through search or links, and 12 held C films. Six reviewed MTRCB ratings qualified existing films. The walkthrough surfaced an R-18 title, which the existing policy now holds in C. Its film and poster routes returned 404 on the protected preview. [Rating evidence and policy](docs/TIERS.md#6-cp-13-rating-review)
- **Similar films** now reserve catalog edges for default-visible matches before the per-film cap fills. On the same 125 films, the median visible matches rose from 3 to 8 and the number with no match fell from 11 to 10. The rebuild upserted scores and edges using stored facts, with no provider queries. The remaining gap includes sparse genre and credit data.
- **Franchises** on `dev` have nine sourced order positions. Kimmy Dora release years are 2009, 2012, 2013. The story starts with the 2013 prequel, then moves to the 2009 and 2012 films. A Very Special Love releases are 2008, 2009, 2013. The missing 2013 catalog film was ingested with one Wikidata request. Both series were opened through header search and the steps and source links checked on desktop and mobile viewports. [Spring Films' prequel announcement](https://www.youtube.com/watch?v=62YIyJP0E_E) · [Contemporary prequel coverage](https://philnews.ph/2013/12/23/kimmy-dora-ang-kiyemeng-prequel-review-trailer-video/) · [A Very Special Love release and sequel dates](https://play.google.com/store/movies/details/A_Very_Special_Love?hl=en&id=B8C51F5691657D42MV)
- **Artwork and trailers** on the default pool total 125 poster references, 123 backdrop references, and 47 fresh official trailer records, plus two filmmaker uploads. On the Vercel-authenticated preview, A Very Special Love rendered its 600 × 867 poster and 1,280 × 719 backdrop at 1,280 px and 390 px. The first visit fetched twice and the second hit the CDN twice. The privacy-enhanced player requested YouTube only after Play. The actual player identified ABS-CBN Star Cinema in the browser walkthrough. No YouTube Data API calls were needed.
- **Library and account** ran against real catalog data in a local browser with a temporary signed session. The new library was empty. A watchlist item persisted across browser contexts, moving it to Watched cleared the watchlist item, and three preference signals produced 12 For you picks. JSON export, sign-out, confirmed deletion, and the session redirect worked. OAuth account creation and verified-email linking are still pending.
- **Companion and search** worked at 1,280 px and 390 px. The walkthrough caught previous filters overriding a newly named film, a newer follow-up repeating the same years, and the sticky header covering the top of a reply. After fixes the browser found Saving Sally's related matches and returned 1997, 2003, and 2008 after picks from 1994–95. The Taglish horror prompt also worked in live AI mode. Later turns hit the anonymous cap and used catalog fallback. Search now includes matching series alongside films.
- **Protected preview** was built by Vercel from the committed source at `c049295`. A signed-out request redirects to Vercel Authentication. With Vercel access, both viewport widths showed the two franchise pages with the expected orders and source links, real art, and the OAuth setup message. The Windows prebuilt upload failed on a Vercel function path before the cloud build succeeded. The existing `v2` alias is still the callback address for OAuth. [CP-13 preview](https://movieloom-v2-npvbdyf11-iyawnnns-projects.vercel.app)
- **Remaining gate** requires the owner-created Google and GitHub clients, actual provider sign-ins and linking, the Vercel Hobby usage baseline, a real-device check, and approval for invitations. Trakt sent an automatic holiday acknowledgment to the existing email. Its substantive reply is pending. Browser viewport emulation covered mobile layout. [OAuth setup](docs/OAUTH-SETUP.md)

## Round 4: beta readiness (2026-12-24, commits c1f09ed to b38b895)

- Tier B: bounded Wikidata evidence ingest (23 requests, 0 failures) for existing films; 81 B films promoted on awards, 0 A to C, same 11 tier C films. None of the 81 has an all-ages rating, so all are hidden by default: opt-in pool 121 to 202, default pool unchanged at 120. Distributors are not used (cannot separate mainstream from adult arms). 82 hidden films listed for owner review in `docs/TIER-REVIEW.md` (a canon row with `mature=false` shows one by default).
- Two automated security reviews of the evidence code found real gaps, all fixed with tests: size caps could drop adult signals; a refresh could erase them; a relabelled entry could lose its adult label; adult ratings (X, NC-17, R-18) were not one shared predicate; a malformed SPARQL answer read as "no results"; tier C is now held until a person clears it.
- Authenticated browser QA on a production build with the real dev DB and signed test sessions (chromium, spot checks in firefox/webkit; 390 and 1280 px): For you, library (export, isolation, forged userId, account deletion), trailers (no YouTube request before play, nocookie, CSP clean), series labelling, search/browse, 404, axe 0 violations on home, library, account, ask, film, browse. 9 bugs fixed (tier C could be saved via a crafted POST; companion crashed on a wrong-shape reply; poster placeholder clipping; mobile reply off-screen; others in the commit message). Tests: 668 unit (lab-parity included, 0 skipped), e2e 40 passed with 7 DB-gated skips, DB-gated library e2e 7/7 against dev.
- Companion honesty (b1df497): "similar to X" now draws on X's related edges (live: "similar to Saving Sally" returned three related romantic comedies in AI mode, 3 provider calls in this check, about 55 neurons); fallback wording says what was matched (filter, title, anchor) or that no close match exists; adult requests are declined with no retrieval or AI call; echoed replies are rejected; genre labels read as Drama, not "drama film". The live check of the two Taglish prompts hit the eval user's own daily turn limit, so it exercised the fallback ("na tugma sa horror": Feng Shui, Sukob, Kinatay); the model's Taglish wording under the new prompt is not re-verified. Workers AI today: 582.7 of 5,000 app neurons.
- Not verified: poster and backdrop rendering and CDN HIT on real data (the local client's daily fetch cap was exhausted by earlier measurement; counters reset 00:00 UTC), real Google/GitHub sign-in, a verified franchise order on real data (all 3 real series are unverified; the verified path was seen on a synthetic series), screen readers, real-device Safari.
- Usage facts: Vercel Hobby exposes no usage through CLI or API (billing data unavailable, metrics need Pro), so the team's shared CDN, transfer and invocation counters must be read in the dashboard. Neon limits are per project; MovieLoom is 18 MB plus 368 kB evidence. Workers AI at 527 of 5,000 app neurons today (10,000 account allowance shared with the lab).
- Neon `preview` and `main` branches are not migrated (migrations 0002 and 0003 are on `dev` only); the Vercel previews point at `dev`.

## Round 3: cost audit, remaining features, QA (2026-12-24, commits bec5683, 1fec88b, 4932b70)

Cost and reliability

- Added `pnpm ops report` (today's counters against budgets), `pnpm ops stop|resume art|ai` (emergency stop until 00:00 UTC, no redeploy; cached images keep serving), and `scripts/enrich/verify-budgets.ts`. The last ran 9 concurrency checks against real Neon from 4 simulated instances (bursts of 25 to 80): daily, per-minute and per-client artwork caps and the AI per-address and neuron budgets were never exceeded, refusals roll back, one image requested 40 times made 4 provider fetches. All 9 PASS.
- Fonts were revalidated on every view (`max-age=0`); now `immutable` for a year via `vercel.json`.
- Cold pages cost 23 to 28 static requests (1 document, 19 to 24 JS chunks, CSS, fonts) on top of images. `bundleStrategy: 'single'` makes it 5 (one 249 KB raw JS file, about 75 KB brotli). Vercel Hobby counts each as a CDN request, so this roughly halves the per-session cost. Measured locally with Playwright; e2e still 37 passed, 7 skipped.
- Shared pools: Neon Free limits are per project (100 CU-hours, 1 GB; MovieLoom uses 18 MB). Vercel Hobby CDN requests, data transfer and function invocations are shared by all 11 projects on the team; the billing API returned nothing, so no baseline for the other projects is known. Workers AI 10,000 neurons per day is shared with the lab; the app budget is 5,000.

Measured (frontend worker, caching-proxy harness, Hobby-like brotli; 40 real Trakt fetches, 34 stand-in images of the same kind)

- Cold load, 1280 px: home 50 requests / 1.7 MB, browse 43 / 1.6 MB, film 33 / 0.6 MB, search 40 / 1.2 MB, series 23 / 0.15 MB (before the bundle change). Poster average 72 KB. At 360 px: browse 33 / 0.7 MB, search 30 / 0.4 MB.
- LCP under 1.6 Mbps, 4x CPU: 2.1 to 3.8 s (backdrop or first poster). CLS at most 0.012.
- 30 image-failure scenarios (all aborted, half, 404, 429, 3 s hang): 0 broken images, 0 horizontal scroll, 0 failed navigations, CLS at most 0.0105.
- a11y e2e in chromium, firefox and webkit: 71 passed, 1 skipped (Safari does not Tab to links). AccountMenu rebuilt as a disclosure: 14 keyboard checks in chromium and firefox (webkit not run).

AI live check (8 of 8 calls, 283 of 5,000 neurons): Taglish horror finds the 4 tier A horror films; Taglish drama returned 5 of 5 grounded picks; in the first run the model returned not_found or no picks for 5 of 6 prompts with candidates, now covered by the deterministic fallback.

Not verified: real Google/GitHub sign-in; screen readers and real-device Safari; Vercel's CDN Requests counter; second-page cold cost; second-run prompt hit rate; prompt-injection behaviour at the model; Lighthouse.

Open for the owner: Trakt questions (`docs/TRAKT-QUESTIONS.md`, drafted, not sent); OAuth client ids; tier B for the companion and For you (product and licensing call).

## CP-04/05/06 live evidence (2026-12-24, Neon `dev` branch)

Commands: `pnpm enrich:trakt` (CP-04, needs the OIDC env file below), `pnpm enrich:trailers` (CP-05), `pnpm enrich:tiers` (CP-06), `pnpm enrich:report` (counts and benchmark tier check). Code: `src/lib/server/enrich/**`, entry points `scripts/enrich/**`, allowlist `data/channels.csv` (53 rows from the lab's checked list: 36 official, 8 unverified, 9 not official). Each run writes a `job_runs` row. Offline tests: `tests/enrich/**` (62 tests: fake fetch for 429, 5xx, malformed JSON, wrong-film record, missing and non-image artwork, upload failure, rate-limit and quota stops).

**Blob upload without a static token (works).** `vercel link` in a throwaway folder outside the repo, then `vercel env pull .env.pulled` there gives `BLOB_STORE_ID` and a `VERCEL_OIDC_TOKEN` (about 12 h). Run with `node --env-file=.env --env-file=<that file> node_modules/tsx/dist/cli.mjs scripts/enrich/trakt.ts`; `@vercel/blob` `put` picks the OIDC pair up by itself. No read-write token was created. **Set `BLOB_PUBLIC_URL=https://bpx8cxuadnu6ozls.public.blob.vercel-storage.com`** (public host) locally and in Vercel; a poster is then `BLOB_PUBLIC_URL/art/<filmId>/poster.webp` (checked: HTTP 200, image/webp). Images are stored as received (Trakt serves webp, `medium` size, about 60 KB each): `sharp` is not installed and was not added. Blob use: 2,250 objects, about 141 MB.

**CP-04 Trakt (full run, 1,626 eligible films with an IMDb id, concurrency 4 over one shared 650 ms pacer).** 1,361 attached in the full run (+6 in a smoke run) = **1,367 films with `trakt_id`**; not on Trakt (404 or empty): 265. **Posters 1,344 films, backdrops 906** (by `images` rows: 2,250). 23 films have a Trakt id but no poster URL on Trakt. Trakt requests 100% HTTP 200: no 429, no 5xx, no download failure, 0 upload failures. Peak 148 requests in a minute counts Trakt API plus CDN image downloads together; the API alone is paced at about 92/min (limit 500 per 5 min). Identity: every attach required the Trakt record's IMDb id to equal ours (`decide()` in `match.ts`); 0 disagreements occurred live, so `match_review` has 0 Trakt rows; the wrong-film path is covered by unit tests only. Trakt supplies ids, artwork, a trailer video id and a certification pointer (`films.src.cert`, used only for tiering); no Trakt text is stored or used for synopsis or AI. Wall time roughly 50 minutes.

**CP-05 trailers (YouTube).** Candidates: the 121 tier A films, canon and benchmark first. Result: **47 official, 2 filmmaker, 49 of 121 tier A films have a shown trailer** (benchmark PH tier A: 40 of 78); 542 films carry an unverified pointer that is never shown. Cost today: **28 general units** (limit 3,000) and **25 search calls** (limit 30; two were refused by YouTube with HTTP 429). The provider search bucket (100 per day) appears to be used up already on the shared key by the lab's earlier run on the same Pacific day, so 72 tier A films still have no trailer; rerun `pnpm enrich:trailers` after midnight Pacific, the ledger (`usage` scope `youtube`, Pacific day) keeps reruns inside the caps. A 429 on search stops searching only; validation continues.

**CP-06 tiers (`classifyFilm` over stored evidence).** Distribution: **A 121, B 1,522, C 11** of 1,654 (A: 78 canon plus 43 on a clean Trakt rating; C: 11 films whose Wikidata genre is erotic). Benchmark PH (92 with a QID in the DB): **78 A (all canon, all with a poster, 40 with a trailer)**, 14 B (no canon row; the lab matched 13 of them without an English Wikipedia article), 0 C; the mature canon film is A with `mature = true` (1 mature film in the catalog); **0 adult-genre films in A**; 0 A to C moves; a second run changed 0 rows. Benchmark INTL: 30 A, 77 B.

**Rule gaps (no titles hardcoded to hide them).** (1) Awards and distributors are not stored (Wikidata ingest keeps flags only), so they count as none: a non-canon film can reach A only through a recognised Trakt rating. (2) Trakt ratings are mostly bare `R` or `NR` (45 and 34 films), which `classifyFilm` deliberately treats as no evidence, so most mainstream international films stay in B. (3) Only 128 films carry any certification. Unblocking both needs Wikidata awards and distributor columns in the ingest, or owner canon rows. (4) `segmentMatch` drops lone digits, so a trailer titled "<Film> 2" matches "<Film>"; left as is (not in this scope). (5) Films without a Trakt id (265) and the 23 posterless ones are retried by every `enrich:trakt` run, costing about one Trakt call each.

## Local build log (2026-12-24)

Commits on `v2` after the push: `c2d6fd0` schema and migrations, `0b05910` ported logic, `9084661` hardening, `6d46c45` companion.
Full suite at that point: 12 files, 149 passed, 2 opt-in lab tests skipped. `pnpm check` 0 errors, `pnpm lint` clean.

- Two commits were reviewed by the automated security check; four medium findings were fixed with regression tests: empty normalized titles
  matching each other, an ID agreement hiding a conflicting second ID, certification spellings (`R18`, `NC 17`) bypassing the adult filter,
  and unrecognised ratings being promoted to tier A by awards or a distributor (now fail closed to B).
- Deviations from the lab's `decide()`: title and year alone now go to review (FR-C3); an undated candidate never auto-accepts.
- Unverified: Workers AI's exact daily-allocation error shape. The client treats HTTP 401/403/429, code 4006, or a message matching
  "daily free allocation|neurons" as quota exhaustion. Confirm against a real error before launch.

## Infrastructure created (2026-12-24, owner approved the consolidated request)

All free tier, no billing, no payment method added. No secrets are recorded here; values live in the gitignored `.env` and in Vercel (sensitive).

| Resource                       | Details                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Neon project `movieloom`       | Free, org "Ian", region aws-ap-southeast-1, Postgres 17. Branches: `main` (default), `dev` (local work, migrations applied: 19 tables, pg_trgm and unaccent), `preview` (used by Vercel). Other Neon projects on the account were not touched.                                                                                                   |
| Vercel project `movieloom-v2`  | Hobby, team iyawnnns-projects, linked to the repo, framework SvelteKit, Node 24, functions in sin1, Vercel Authentication on **all** deployments (nothing is public). Production branch is still `main`, but an ignored-build command skips every branch except `v2`, so `v2` pushes build as protected previews and `main` is never built here. |
| Vercel Blob `movieloom-v2-art` | **Retired, not used.** Suspended after 2,250 uploads (Hobby cap 2,000 advanced operations). Left as it is: not deleted, no second store, no upgrade. `@vercel/blob` is removed from the app and a test forbids it.                                                                                                                               |
| Provider keys                  | Reused from MovieLoom-Lab: Trakt client id, YouTube key, Cloudflare account id and token. `verify-keys` passes for Wikimedia, Trakt, YouTube, Cloudflare token (active) and the Workers AI model list. The Cloudflare token is the lab's, not a Workers AI-only token: narrow it when convenient.                                                |

### Blockers that need the owner (independent work continues)

- **Blob store suspended (2026-12-24): resolved by design, owner decision left.** Cause and the replacement are in `docs/ARTWORK.md` (audit, bounds, measured CDN hits). The suspended store and its 2,250 objects were not touched; you may delete them in the Vercel dashboard once you are happy with the new route, or leave them until the 30-day pause ends. Nothing in the app depends on them.

1. **Google OAuth client** and 2. **GitHub OAuth app**: neither has a creation API. Create them in their consoles with the callback `<origin>/api/auth/callback/google` and `.../github`, for the origins `http://localhost:5173` and the protected preview alias. Until then sign-in is exercised with a mocked provider only.
2. **Trakt Production access** (CP-13) and the Trakt app's own redirect settings are not needed for read-only catalog use.
3. Vercel `movieloom-v2` previews are behind Vercel Authentication; viewing one needs the owner's login (or a bypass link they generate).

## Known follow-ups carried forward

- **GitHub Actions scheduling (CP-04, CP-09):** `schedule` and `workflow_dispatch` only run for a workflow file on the **default branch** (`main`), and
  scheduled runs use the latest commit on it. The ingest workflow therefore cannot run from `v2` until cutover (owner approval) or until the default
  branch is changed. Until then ingest runs from a developer machine against the Neon dev branch. Also: a public repo's schedules are disabled after 60 days
  without repository activity.
- **CP-03 open items:** the SPARQL text has never run against WDQS (assumed binding shape: film, imdb, titleOriginal, labelEn/Tl, alt, desc, date, runtime, country/language/genre labels, director, cast, series, award, distributor, modified); the 207-film benchmark acceptance run, the PH discovery query and the Action wiring are not built; awards and distributors are only in `src` (no columns); only data errors (SQLSTATE 22 and 23) quarantine a record to `match_review` (id and code); other errors rethrow and the cursor stays; contested `imdb_id` goes to neither film and is queued for review,, review records stay authoritative (pending or rejected withholds; accepted lets only its film_id take the id); a stored id is never cleared when upstream drops it, and no reviewer action exists yet to decide a contest; an incremental page boundary can skip films sharing one `dateModified` (weekly full sweep catches up); `search_text` is rebuilt from incoming titles only; concurrent runs of one job are not guarded.
- **CP-09 open items:** cast, decade and country affinity (FR-L3) and tier B opt-in are not implemented; Trakt related ids must be mapped to film ids by the caller.
- Account deletion (CP-08) must delete `usage` rows with `scope = 'user:<id>'` explicitly; they are not foreign keys.

- CP-08: `src/lib/server/auth.ts` has `emailAndPassword` disabled; add Google and GitHub providers. The scaffold's `task` demo table was removed from the schema.
- The build prints a warning about the optional module `@opentelemetry/api` from Better Auth. The app builds and runs; revisit only if it breaks at runtime on Vercel.

## Decision log

| Date       | Decision                                                                                               | Why                                                                                                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-23 | Old project is guarded from inside the repo, not by editing it                                         | Keeps the old project's settings unchanged; the guard travels with the cutover merge                                                                                                            |
| 2026-12-23 | YouTube budgets: search 30/day, general 3,000 units/day, dedicated GCP project                         | Verified quota model; quota is per project                                                                                                                                                      |
| 2026-12-23 | AI budget 5,000 neurons/day, user 10, IP 3, circuit breaker; no extra Cloudflare accounts              | Shared pool, provider terms. Lower than the handoff's 9,000/20/5 on the owner's instruction for conservative limits                                                                             |
| 2026-12-23 | Stack follows `sv` current stable: **SvelteKit 3**, Vite 8, TypeScript 6 (handoff said SvelteKit 2)    | The handoff's requirement was "official `sv` add-ons"; they now emit SvelteKit 3, which satisfies the handoff's ">= 2.20" Better Auth need. Same framework, not a stack change                  |
| 2026-12-23 | Secrets use `$app/env/private` declared in `src/env.ts` (SvelteKit 3), not `$env/static/private`       | Same guarantee: server-only, cannot be imported in browser code. Required vars are enforced at start, not at build                                                                              |
| 2026-12-23 | pnpm pinned (`packageManager`), Node >= 22.12                                                          | Reproducible installs on CI and Vercel                                                                                                                                                          |
| 2026-12-23 | Secret scan is a small in-repo script, not gitleaks                                                    | No extra binary; covers common key shapes and stray `.env` files. Swap if false negatives matter                                                                                                |
| 2026-12-24 | Integration tests run on PGlite (in-process Postgres with pg_trgm and unaccent), not a Neon dev branch | Keeps tests free and offline; same migrations. Re-run against Neon when the dev branch exists                                                                                                   |
| 2026-12-24 | Shared `Db` type forbids `db.transaction`                                                              | neon-http has no interactive transactions; code uses single statements so it runs on both drivers                                                                                               |
| 2026-12-24 | Unrecognised certifications fail closed to tier B                                                      | Automated review: awards or a distributor must not promote a rating we cannot read. Owner canon still wins                                                                                      |
| 2026-12-24 | AI reservation raised from 60 to 350 neurons; unknown-cost calls charged a full reservation            | Automated review: 60 is the typical turn, not the worst case. A typical turn is refunded after the call, so steady-state spend is unchanged; owner limits (5,000/day, 10/3 turns) are untouched |

## Google OAuth (2026-12-24)

GitHub sign-in was removed; Google is the only provider.

- Client `MovieLoom beta` (Web application) lives in the Google Cloud project **Web Portfolio** (`gen-lang-client-0191157185`), because the account hit its project limit. Consent screen `MovieLoom (beta)`, External, Testing, scopes `openid`, `email`, `profile` only. Origins and callbacks: the Vercel beta alias and `http://localhost:4173`.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are in the local `.env` and in Vercel Preview (branch `v2`, sensitive). The first secret was exposed in a tool log; it was disabled, then deleted. Only the replacement (ends `L1ch`) exists and is enabled.
- Localhost (`:4173`) with a real Google account: sign-in, account creation, session persistence, sign-out, sign-in again (same account, library intact), export, delete (400 on a wrong confirmation, then user, account and session rows gone), bogus-state callback shows the clean sign-in error.
- **Deployed protected preview** (`movieloom-v2-git-v2-iyawnnns-projects.vercel.app`, commit `c35ed0f`): signed-out requests get a 302 to Vercel SSO; the old `movie-loom` project's `v2` build was Canceled by the ignore guard; production domain unchanged (200). Google's authorize URL carried `redirect_uri` equal to the beta alias plus `/api/auth/callback/google`, so Preview `ORIGIN` equals the beta address and the registered callback matches exactly (no `redirect_uri_mismatch`). Sign-in, session, watchlist/favorite/rating writes (200), library read after navigation, sign-out (session null, `/library` redirects, API 401) all pass. Test rows were cleared; the account remains.
- Google's account screen shows the raw `*.vercel.app` host instead of "MovieLoom (beta)" on that alias (the app name is not shown for a `vercel.app` redirect domain). Cosmetic for the beta.
- CI on `c35ed0f` failed at `pnpm lint`: a Prettier issue in `privacy/+page.svelte` (mine), then 8 ESLint errors and a stale migration count (5, test expected 4) from the unpushed franchise commits. All fixed in the next commit.
- Not verified: a true consent cancel with a valid state; second-account linking.

## Discovery and recommendation rework (2026-12-25, uncommitted until the owner approves a push)

Trigger: the beta answered "movies like Shutter Island" with no films. Root causes found on the dev database: 1,655 films (about 1,546 Philippine, about 108 international from a fixed benchmark list), no international discovery or on-demand path, only 125 films default-visible, the companion ignored the mature opt-in, anchor titles had to be an exact substring of the whole sentence, the vocabulary had no typo tolerance, and `romance` missed "romantic comedy film". The Google avatar was blocked by `img-src 'self' data:`.

- **Coverage**: `ingest:wikidata -- --mode intl --min-links 30` loaded 4,055 widely documented films (a count of Wikipedia editions, no title list; adult-labelled films dropped as read), `--mode refresh` backfilled `sitelinks`, then `ingest:evidence` and `enrich:tiers`. Catalog: 5,629 films; tier A default-visible 1,295 (was 125), A mature opt-in 1,925, B 2,380, C 29. Most newly visible films rest on a Wikidata MPAA rating of G, PG or PG-13. Bulk Trakt enrichment is **paused** while the owner's Trakt policy clarification is pending: one 1,000-film run (about 800 attached) was made before that instruction, a second batch was stopped, and nothing further runs until the owner clears it. Companion lookups never call Trakt.
- **Notability** (`docs/TIERS.md` 6a): 40 or more editions gives tier A with `mature = true`; adult and unrecognised ratings still win. `R` (bare) stays opt-in by existing policy: that policy was not changed.
- **On-demand lookup** (`src/lib/server/ingest/ondemand.ts`, `docs/SAFEGUARDS.md` section 6): Wikidata search (English, Tagalog, fuzzy), 60 per day for the site, 10 per user, 4 per anonymous visitor, day-long miss memory, every call bounded by a time box and one retry. Needs `UA_CONTACT` (optional env var, a URL) in Vercel for the contact User-Agent; falls back to the site origin.
- **Similarity** (`reco/similar.ts`): live, from verified genre labels (weighted by rarity, multi-word labels counted once), director, cast, franchise and year; Trakt `related` edges give a small boost only. No title or recommendation is stored in code.
- **Language** (`reco/cues.ts`, `reco/parse.ts`): English, Tagalog and Taglish cue phrases, one-letter-slip tolerance for cues, vocabulary and titles, quoted titles, clauses after the title.
- **Companion**: honours the mature cookie, says how many close matches it hid (without naming them) and shows a "Show mature films (N more)" button under the reply that sets the same cookie without sign-in and asks again, says when it added a film or corrected a title, shows reasons built from catalog labels instead of model prose, and asks the model once more when it gives up on a fitting catalog.
- **Avatar**: `/avatar` serves the signed-in user's Google picture from the server (allowlisted host, no redirects, 300 KB cap); the CSP is unchanged.
- **Evaluation**: `scripts/ingest/eval-recs.ts` (inputs only, no recommendations). Run: `node --env-file=.env node_modules/tsx/dist/cli.mjs scripts/ingest/eval-recs.ts [--no-ai] [--mature] [--lookup] [--q "text"]`.
- **Known limits**: Wikidata genre lists are long and uneven (a film can carry "horror" for a thriller); 852 films, mostly Philippine stubs, have no genre and only appear in title searches; ratings (`R`) keep many acclaimed adult-audience films behind the mature opt-in; a title added on demand has no poster until Trakt enrichment is allowed again.

### Deployed verification (2026-12-25, commits f38e451 and 7e244db, protected preview)

- CI green on both (lint, unit, build, bundle check, Playwright). Preview deployments READY; production domain and `main` untouched.
- Shutter Island request (anonymous, real model): five picks with reasons such as "Like Shutter Island: suspense, psychological drama, psychological horror" and "17 more close matches are marked Mature and hidden". The in-page "Show mature films (17 more)" button set the cookie and re-asked, which returned the R-rated neighbours (a different set, no model call left for the IP). Cookie reset afterwards.
- Interstellar (Tagalog), Inception with two typos, romantic comedy, Marvel MCU, Filipino horror: catalog results as expected; after the anonymous AI limit (3 turns per IP) the catalog fallback answered with the same retrieval.
- Dynamic lookup: "movies like Coherence" imported the film from Wikidata during the request and said so; "Moonlite Kingdm" was read as the right title and said so.
- Franchises: the MCU series page lists 38 films by release year and states that no source confirms a numbered viewing order. Numbered orders exist only for series with an imported, sourced order.
- Signed in as the owner on the preview: the header shows the Google picture (`/avatar?v=...`, 200 image/jpeg, loaded 96 px); a wrong or missing version returns 404. Signed out afterwards.
- Signed-in AI path: Taglish romantic comedy and an English psychological-thriller request both answered with the model, with catalog-derived reasons.
- Not verified: Trakt posters for the 3,000 or so imported films that lack them (enrichment paused); a Windows-side Playwright run (CI covers it).

## Product improvement run (2026-12-25 onward): resume here

Scope: owner's "comprehensive product improvement" brief (search, recommendation engine, catalog, franchise system, personalization, redesign, audit, evaluation). Branch `v2` only. Checkpoints below are CP0 to CP9 of that brief, not the original build CPs. Resume from the first row not marked done.

| CP  | Name                         | Status |
| --- | ---------------------------- | ------ |
| 0   | Baseline                     | done   |
| 1   | Intelligent search           | done   |
| 2   | Recommendation engine        | done   |
| 3   | Catalog coverage, provenance | done   |
| 4   | Franchise and universes      | done   |
| 5   | Personalization              | todo   |
| 6   | UI redesign                  | todo   |
| 7   | Architecture and cost audit  | todo   |
| 8   | Independent evaluation       | todo   |
| 9   | Deploy and report            | todo   |

### CP0 baseline (2026-12-25, commit of this section)

Benchmarks (inputs and property checks only, no recommendations stored): `data/bench/search.json` (66 queries), `data/bench/companion.json` (66 cases, 63 runnable without a library). Runners: `scripts/eval/search-bench.ts`, `scripts/eval/companion-bench.ts`. Raw baseline outputs: `data/bench/results/*-baseline.json`.

- **Search, default viewer** (Mature setting off): of 66 queries whose film is in the catalog, 41 found in the top 10, 29 ranked first. With Mature on: 59 found, 46 first. The 18 extra finds are exact titles of films flagged Mature (Parasite, Shutter Island, Memento, Pan's Labyrinth, Oldboy, Scarface 1983, Halloween 1978 ...): **a viewer who types a film's exact title cannot find it unless they first found and switched on a setting.** Other gaps: alternative-language titles (2 of 6 found by default, 5 of 6 with Mature), person search never ranks the person's own films first (0 of 8 first), natural-language queries (0 to 1 of 3), and a nonsense query returned fuzzy hits (`The Last Pelikula of Mars Colony`). Latency p50 105 ms, p95 245 ms (one Neon HTTP round trip each). No autocomplete exists; search never offers a bounded lookup for a film that is not in the catalog.
- **Companion, catalog only (no AI)**: 40 of 63 cases pass their property checks, 23 fail. Failures group into: constraints ignored ("recent", "under 100 minutes", "without supernatural elements", "Korean", "Japanese animated" return films that violate them), franchise answers capped at 3 films and no story order, follow-ups that repeat earlier picks or are not newer, "something like that but newer" not honoured, vague moods ("slow burn atmospheric", "good for a date") returning 0 to 2 films, no cold-start explanation for "my favorites". p50 234 ms, p95 1.2 s. Property checks do not judge taste; a separate blinded QA pass does that in CP8.
- **Catalog** (Neon dev, shared by the preview): 5,630 films (31 tier C hidden), 1,547 Philippine, 852 with no genre, 317 with no year; synopsis is only Wikidata's one-line description ("2019 film directed by ..."), which carries almost no theme or tone; 4,849 films have a poster reference (86%), only 49 have a validated trailer; 5,091 films have a director and 4,679 cast; 316 series with 1,084 members, only 6 verified order positions and 3 story positions. pgvector is available on the Neon project but not installed; database is 51 MB.
- **Deployed preview timings** (authenticated Chrome, cache bypass): document 56 to 150 ms; home HTML 233 KB (many poster tags), browse 67 KB, search 12 KB, series list 111 KB; browse cold load 2.0 s with 41 resources.
- **Identity baseline** (from `main`): logo `public/LOGO.svg` (white wordmark, red `#c60505` on "Loom"), page background `#0a0a0a`, system sans, red accents `#ec1b1b`, poster carousel home. v2 currently uses a warm brown and amber palette with Fraunces serif headings.

### CP1 intelligent search (2026-12-25)

- **What changed.** `catalog/search.ts` rewritten around `films.title_keys` (normalised original/English/Tagalog/alternative titles plus article-stripped variants, kept by trigger, GIN-indexed; migrations 0005, 0006 `fuzzystrmatch`). Ranking: exact > prefix > all-words-start > contains > title inside a sentence > typo (edit distance, also while still typing) > person; year in the query separates same-title films; popularity (Wikipedia editions) breaks ties. People (director/cast) and series are matched too. Pagination via limit/offset.
- **Autocomplete.** `/api/suggest` is text-only (no artwork, no provider call), cacheable, per-IP limited; `SearchBox` is a keyboard/ARIA combobox with 160 ms debounce, request cancellation and a small cache (`suggest-client.ts`).
- **On-demand lookup.** The search page offers "Look it up" when there is no strong title match: POST `/api/lookup`, same-origin JSON, the existing resolver caps (site 60/day, user 10/day, visitor 4/day, day-long miss memory). Nothing runs while typing.
- **Policy.** Search shows Mature films (marked); tier C never. Recommendations still hide Mature unless opted in (`hideMature` option). See docs/TIERS.md section 7.
- **Results** (data/bench/results/search-cp1.json, companion-cp1.json): search found@10 41 to 60 of 66, top1 29 to 56; exact 14/14, typo 10/10, year 10/10, same-title 3/3; p50 161 ms, p95 224 ms. Companion benchmark unchanged at 40 pass / 23 fail (CP2 targets those). 803 unit tests pass.
- **Known misses (not fixed here).** Romanised original title "Shichinin no samurai" is absent from the data; "Christopher Nolan" and "Anne Curtis" fail because director/cast credits are missing (CP3 repair); 3 natural-language queries ("movie where ... dreams within dreams") need the CP2 semantic path.
- **Franchise research** (workers, uncommitted until CP4 review): `data/franchise/*.json` and NOTES-*.md. No Marvel entry is `official` (Marvel.com blocked); Star Wars is official; treat the rest as reviewed-at-best until compared in a browser.

### CP2 recommendation engine (2026-12-25)

- **Semantic data.** `film_text` holds the English Wikipedia lead (CC BY-SA 4.0, page title + URL stored for attribution) for 4,875 of 5,599 visible films; 396 requests, all HTTP 200, serial with a 250 ms pause (`scripts/ingest/film-text.ts`, resumable). `film_embeddings` (pgvector `vector(1024)`, BGE-M3) holds all 5,599, built from title, year, country, genres, director and the lead (`scripts/ingest/film-embed.ts`, `ai/embed.ts`); one-time cost about 1,480 neurons (estimated, the API reports no usage; charged to the shared daily counter). Exact scan, no index: 5.6k rows.
- **Does semantic help?** Yes, measured. 30 descriptive requests (`data/bench/semantic.json`), top 5 per strategy, judged blind by an independent reviewer from each film's own Wikipedia lead (`semantic-eval.ts`, results `semantic-judged.json`, `semantic-key.json`): label retrieval 0.51/2 mean relevance and nothing at all for 13 of 30 requests, 4 fully relevant picks; semantic 0.74/2 with 32 fully relevant; hybrid (similarity plus a small notability nudge) 0.77/2 with 34. Hybrid adopted. Per request cost: one embedding call, charged 2 neurons (real cost is under 0.1), cached in memory, rate limited 20/min per visitor, off when the breaker is open or the daily budget is spent.
- **Pipeline** (`ai/retrieve.ts`): anchor (like X, including "like that" after a previous title) > named franchise > genre/era/country/runtime/exclusion filters > title/person search > described-by-meaning (only when the text names nothing, similarity at least 0.5, inside the same constraints and Mature gate) > loose fallback. New parsed constraints (`reco/parse.ts`): recency, runtime caps ("under 100 minutes", "shorter"), nationality, negations ("without supernatural elements"), "newer/older" relative to what was shown. The chat client now sends the ids already shown (`shown`, at most 30, strict id shape) so nothing repeats. Franchise answers list up to 5 films (was 3). Replies remain validated against catalog ids; with AI off or the embedder failing, behaviour degrades to labels only.
- **Results** (companion benchmark, 63 runnable cases, catalog only, no LLM): baseline 40 pass, CP1 40, now **55 pass / 9 fail**. Remaining failures: franchise order and next-unwatched (CP4), personalization honesty (CP5), Memento (only 2 close films survive the Mature gate), Filipino horror (2), two romcom/horror label mismatches. Korean cases split in two: the default viewer is told how many Mature matches are hidden; the Mature-on case returns picks (the catalog holds only 18 Korean films, a coverage gap for CP3).
- **Known limits.** No diversification across sequels yet; semantic path is skipped when the request contains a capitalised name (to avoid inventing matches for unknown films); lowercase unknown titles can reach it and get "closest to what you described" results.

### CP3 catalog coverage and provenance (2026-12-25)

- **Coverage audit.** Every film Wikidata lists with 30 or more Wikipedia editions (4,108) is already in the catalog except 55, and a bounded import of those 55 (`scripts/ingest/repair.ts top-up`, 22 requests, all 200) stored none: they are adult-labelled or set aside by the existing ingest rules, so nothing was forced in. Coverage beyond that bar comes from the on-demand lookup (site 60/day, user 10/day, visitor 4/day, day-long miss memory, tier rules identical to the batch ingest). Per country the catalog is bounded by Wikipedia notability: 18 South Korean films, 91 Japanese, 61 Indian; asking for one that is missing offers the lookup instead of guessing.
- **Defect fixed in the on-demand importer.** `importFilms` saved evidence for every id it fetched, including a record `upsertFilms` set aside, which raised a foreign-key error and failed the whole batch (found by the top-up). It now evidences, tiers and returns only films that were really stored.
- **Director credits.** 534 visible films had no director credit; SPARQL `wdt:P57` misses some (Nolan's films among them). `repair.ts directors` reads the entity claims instead (12 requests), adding 36 credits and 8 people; Wikidata now keeps many names under the `mul` label language, so labels are requested with `languagefallback=1`. "Christopher Nolan" now resolves (search found@10 60 to 61 of 66). The remaining 498 have no P57 claim at all.
- **Provenance.** Unchanged and already field-level: every film carries `src.<field> = {source, at}` (Wikidata date per field, Trakt for certification, rules for tier), shown on the film page as sources; `film_text` stores page title, URL and licence for attribution. Placeholders exist for missing artwork (typographic poster); no ratings or artwork are required for a film to be listed.
- **Not done / limits.** No bulk Trakt enrichment was run (policy clarification pending). No new upcoming-film data was added (only sourced entries enter via the franchise importer, CP4).

### CP4 franchises and universes (2026-12-25)

- **Data, not code.** `data/franchise/*.json` (14 files: MCU, Avengers, Spider-Man, X-Men, Fantastic Four, Deadpool, Guardians, Star Wars, Fast and Furious, James Bond, Harry Potter, Lord of the Rings, DC, Filipino franchises) are validated and loaded by `scripts/franchise/import.ts` (`--dry` validates only) into migration 0007 tables: `franchises`, `franchise_sources`, `franchise_groups`, `franchise_continuities`, `franchise_entries`, `franchise_links`. Nothing about membership or order is in frontend or server code (the no-hardcoded-catalog guard still passes).
- **Rules enforced by the loader** (`src/lib/server/franchise/import.ts`): every source, group and continuity reference must resolve; a story order without a source is dropped and the entry marked uncertain; repeated story positions are dropped; non-https sources are rejected; film entries link to catalog films by Wikidata id, else by exact title key and year, never fuzzily. Entries for TV, specials, shorts and upcoming titles live only in `franchise_entries` and never become catalog films. Reloading replaces a franchise, so an interrupted run is repaired by running it again.
- **Verification of the data.** All 285 entries that carry a Wikidata id were re-checked against Wikidata (label and release or start year): 280 agree exactly, 5 differ only by punctuation or numerals ("XI" vs "11"). 14 files load with 0 validation problems. Provenance is per file: sources with read dates, per-entry `confidence` (official, reviewed, uncertain) and `verifiedOn`, shown as "Last verified" and a Sources list on each page.
- **What is and is not sourced.** Star Wars order is `official` (starwars.com viewing guide). No Marvel entry is `official`: Marvel.com and Disney+ block automated reading, so MCU story order follows Wikipedia's timeline article (built from the official timeline book and Disney+), and is marked `reviewed`. Placements the article calls disputed (Wakanda Forever, Werewolf by Night) are `uncertain` and say so on the page. Other continuities of Spider-Man, X-Men, Fantastic Four, DC and Bond are kept apart and given no merged story order. Nothing was added for titles with no source (Secret Wars, Phase 7 and so on).
- **Pages.** `/franchises` (list) and `/franchises/[slug]`: release order (derived from dates), sourced story order (only where a source gave one; unplaced entries are listed after, unnumbered), movies only, per-continuity story views, phase headings, continuity explanations, related franchises, sources, last verified. Controls are plain links, so they work without JavaScript. Signed-in viewers see "N of M watched" and "Next up"; anonymous viewers are told they can sign in. Mature films are listed with a Mature badge (the viewer named the franchise, as with search); tier C is never listed.
- **Companion.** A request that names a loaded franchise (words, initials such as "MCU", a capitalised first word such as "Marvel", or a continuity name such as "A Very Special Love") is answered from the data: release order by default, sourced story order when asked ("chronological"), up to 12 films with the position as the reason. If no sourced story order exists it says so and gives release order. "What ... should I watch next" reads the signed-in viewer's watched log and picks the next unwatched film (the log is read server-side and never sent to the model); anonymous viewers are told the answer starts from the beginning. A request that is a description ("Filipino horror") never matches a franchise by a single descriptive word.
- **Results.** Companion benchmark (63 runnable cases, catalog only, no LLM): CP2 55 pass, now **61 pass / 3 fail** (genre label mismatches Scary Movie 4, Alone/Together, and one Filipino horror case with only 2 films); the franchise cases (MCU release and chronological, X-Men, Fantastic Four, Spider-Man, Deadpool, Guardians, Avengers, Bond, A Very Special Love, next-unwatched cold start) all pass. 13 new unit tests (validator, ordering, loader, queries, companion, links).
- **Defects fixed on the way.** `importFilms` saved evidence for ids that `upsertFilms` set aside (foreign-key error that failed the batch) and could leave a film unclassified; it now evidences and returns only stored films and, if classification fails, removes the films it added unless a viewer has saved or watched them (a lost concurrent import is re-imported by the next lookup). Residual risk: if that cleanup delete itself fails, the film stays at the default tier B, searchable but never on shelves, until classified. Animated feature films were typed `animated` by the research workers; features are now `film` and animated series `tv`, so "movies only" is correct.
- **Gaps.** Marvel story order is not `official`. 14 film entries are not in the catalog (Deadpool 2016, The Fantastic Four 1994 (never released), The Lord of the Rings 1978 and War of the Rohirrim, Spider-Verse x2, Clone Wars 2008, five Shake Rattle and Roll and Mano Po entries, Okay Ka Fairy Ko Part 2): the page lists them as "Not in the catalog." Deadpool (2016) is withheld on purpose: Wikidata labels it with an "erotic film" genre, and the existing adult-label rule never stores such a film (Deadpool 2 and Deadpool and Wolverine are present). Upcoming titles are included only where a source gave a title and date. The UI is functional and will be restyled in CP6.
