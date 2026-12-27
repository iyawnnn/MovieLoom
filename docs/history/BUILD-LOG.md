# Build log (closed)

> **Historical record, 2026-12-23 to 2026-12-27.** How the current version was planned, built and released. It is not maintained and is not a source of instructions: its rules, statuses and links describe the time they were written, and many files it names are gone. For how things work now, start at the [README](../../README.md). `v2` was the working name and branch of this version; `v1` is the version it replaced.

## MovieLoom v2: PROGRESS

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

| CP  | Name                         | Status                                     |
| --- | ---------------------------- | ------------------------------------------ |
| 0   | Baseline                     | done                                       |
| 1   | Intelligent search           | done                                       |
| 2   | Recommendation engine        | done                                       |
| 3   | Catalog coverage, provenance | done                                       |
| 4   | Franchise and universes      | done                                       |
| 5   | Personalization              | done                                       |
| 6   | UI redesign                  | todo                                       |
| 7   | Architecture and cost audit  | done                                       |
| 8   | Independent evaluation       | local done, deployed-preview tests pending |
| 9   | Deploy and report            | todo                                       |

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

### CP5 personalization (2026-12-25)

- **What it uses.** Only the signed-in viewer's own rows: watched log, favorites, ratings, watchlist (the existing "For you" ranking in `library/for-you.ts`, 3 or more signals needed). The session user id is the only key; no request field names a user. Taste and watched data are applied in SQL on the server and never enter the model prompt: the model sees candidate films only (verified by a test that scans every outgoing request for the viewer's name, email, ratings and log). The reasons shown ("Because you rated ...") are attached after the model answers.
- **Behaviour.** (1) Recommendation paths (genre, era, origin, like-X, meaning-based) skip films the viewer has watched, unless they ask to see something again ("rewatch", "again", "ulit"); title, person and franchise lookups keep them. (2) A bare "recommend me something / what should I watch tonight" uses the library when it has enough signal and says "Chosen from your own library"; otherwise it says plainly it cannot personalise (signed out, or fewer than 3 signals), and offers widely documented films labelled as general picks, never as personal. (3) "What MCU movie should I watch next" picks the next unwatched film in the franchise order from the viewer's log (CP4), or says it starts from the beginning when signed out. (4) "Something Filipino like X" now parses the anchor with one descriptive word between the noun and "like". (5) The chat labels an answer: "Chosen from your own library" or "General picks, with films you have watched left out" (only when the viewer actually has watched films).
- **Checks.** `tests/companion/personal.test.ts` (7 tests): watched exclusion for one viewer and not another or anonymous; rewatch phrasing; library-based picks and labels; honest cold start in English; user isolation; no personal data in outgoing requests. Companion benchmark 63 runnable cases catalog-only: 61 (CP4) to **63 pass / 3 fail** (two cases added: Filipino like Saving Sally, bare recommend). 835 unit tests pass; `pnpm check` 0 errors.
- **Not done.** User-created collections do not exist in the product (the library has watchlist, favorites, ratings, watched), so none feed recommendations. Taste does not re-rank an explicit genre request, only the bare "recommend" path uses it. Personalised behaviour was verified with unit tests and catalog-only runs; a real signed-in session on the preview is part of CP8.

## CP6: UI redesign on the original identity (2026-12-25)

**What changed.** Tokens and look follow the `main` app: `#0a0a0a` canvas, charcoal surfaces, red `#ec1b1b` / `#b91c1c` accents, system sans, the original white-and-red wordmark (`static/LOGO.svg`) and favicon, no serif and no brown or gold (all `amber` classes renamed, fonts and grain removed). Home is a hero carousel (up to five films with backdrops, cross-fade, arrows, dots, Pause) over poster shelves with titles only. Franchise pages are poster-led timelines with phase headings and a collapsed "How these orders are built" panel; film pages put sources in a collapsed section; Ask copy is one line. `DESIGN.md` is rewritten with the contrast table (all text pairs at least 4.5:1, computed in `tests/ui/contrast.test.ts`).

**Independent review.** A read-only reviewer subagent read the source, `DESIGN.md` and two desktop screenshots of the deployed preview, with no build or browser. Real defects it found, all fixed:

- `white/N` classes (header and footer border, search field, inactive carousel dots) emitted no CSS because `app.css` resets the colour palette; replaced with `line`, `line-strong`, `surface`, `raised` and `ink` tokens.
- Hero genres printed raw Wikidata labels; now `genreLabel`. Hero had 128 px of dead space at the top; now 64 px.
- Carousel auto-rotation had no visible stop (WCAG 2.2.2); added a Pause/Resume button. Controls now wrap at 360 px (last dot was clipped).
- Header wrapped at 768 px (Sign in dropped to a second row, search truncated); the desktop nav and the bottom nav now switch at 1024 px, so tablets get one header row and the bottom nav.
- Franchise phase headings were `aria-hidden` and "Step N" used an `aria-label` on a bare span; now plain list text and `sr-only` text. `aria-busy` on the chat log could hide replies; removed.

**Not done, from the same review.** Franchise index has no posters; timeline posters are 48-56 px; touch captions on film cards are 3 lines in narrow cards; several inline links are under 44 px; chips on franchise pages use `aria-current` where `aria-pressed` fits better; a few copy blocks (footer credits, chat fallback notes) are still long.

**Checked in a browser.** Deployed preview at desktop width with real artwork (home, franchise list, Ask); local dev server at 360, 375, 768 and 1024 px for home, film, franchise, Ask, browse, search and sign-in, with placeholders instead of posters because the art proxy's per-client daily cap was spent. Phone-sized review of real posters was not done. e2e under CI settings: 40 passed, 7 skipped (signed-in flows need a database), 0 failed.

## CP7 architecture, security and cost audit (2026-12-25)

**Method.** An independent reviewer (a separate agent that had not written the code, read-only) audited auth, the JSON APIs, the art and avatar proxies, the AI path (prompt, budget, output validation), library isolation, SQL, redirects, XSS, SSRF, logging and headers. I verified each finding in the code before acting on it. It ran nothing, so cookie flags and live headers are unchecked by it.

**Sound as built (reviewer, then spot-checked by me):** every library, export, for-you and delete query is keyed by the session user id (the body never carries one); tier C films cannot be saved or served; values are bound parameters, the two raw array builds escape quotes and take fixed or database values; the only `{@html}` is JSON-LD with `<` escaped; `/art` accepts two Trakt hosts over https, canonical path only, 2 hops re-validated, 1 MB and 8 s caps; `/avatar` fetches only the user's stored Google URL with `redirect: 'error'`; open-redirect check rejects `//`, `/\` and control characters; logs carry error types only; model output can only name retrieved films (picks, years and quoted titles are re-checked on the server) and no name, email or id reaches Workers AI; CSP is `default-src 'self'` with `frame-ancestors 'none'`.

**Findings and what I did**

| #   | Severity   | Finding                                                                                                                                        | Outcome                                                                                                                                                                                                       |
| --- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | medium     | Retrieval for `/api/companion` and the four facet scans on `/browse` cost database time with no durable per-visitor cap (AI turns were capped) | Fixed in part: 300 asks per visitor per day (usage store, 429 after) and facets cached 10 minutes per instance. **Open:** `/search` and `/api/suggest` still rely on the CDN cache and a per-instance limiter |
| 2   | medium-low | `markWatched` inserted an unbounded row per call; export returns every row                                                                     | Fixed: 5,000 watch events per user, then HTTP 409. Test added                                                                                                                                                 |
| 3   | low        | `/api/library` and `DELETE /api/account` checked content type but not Origin                                                                   | Fixed: same Origin check as the companion API. e2e posts now send Origin                                                                                                                                      |
| 4   | low        | Account deletion left `lookup:user:`, `embed:user:` usage rows (and per-minute variants), contradicting the erasure promise                    | Fixed: deletes all four user-keyed scopes and their `@HH:mm` rows, not `user:AB` for `user:A`. Test added                                                                                                     |
| 5   | low        | Companion franchise answers list Mature films even when the viewer's Mature setting is off                                                     | **Accepted, by design:** a viewer who names a franchise gets its whole order, with a Mature badge; tier C never. Revisit if that choice is reversed                                                           |
| 6   | low        | CSP nonce is cached with public pages                                                                                                          | Open, no XSS sink found; would matter only if one appears                                                                                                                                                     |
| 7   | low        | Per-IP keys trust Vercel's `x-forwarded-for`                                                                                                   | Sound on Vercel. If another proxy is ever put in front, the key becomes spoofable                                                                                                                             |
| 8   | info       | Shared daily quotas (AI 5,000 neurons, 60 Wikidata lookups, 1,000 art fetches) can be spent by a few accounts or IPs                           | By design: the failure is graceful (templates, placeholders). Availability only                                                                                                                               |

Also found while running live: a model reply that ends "..., I recommend." with no object. `finalize` now drops that dangling last sentence (the cards carry the answer). Test added.

**Concurrency tests (PGlite, one upsert per increment, as on Neon).** 25 parallel increments lose none; 8 parallel anonymous reservations admit exactly the per-IP limit; 60 users reserving at once never exceed the per-minute cap or the neuron budget, and refused reservations give back what they took (counters equal accepted turns); 12 parallel library toggles leave one row, and no row for another user. Limit: PGlite serialises statements, so this proves the logic and the single-statement design, not Neon's connection-level behaviour.

**Measured usage and capacity (dev database, which the protected preview shares)**

- Neon storage: **96 MB** for 5,630 films, 83,302 credits, 34,452 people, 5,599 embeddings (31 MB, the biggest table). About 17 KB per film all in. Neon's free allowance is, as I recall it, 0.5 GB per project: **verify in the Neon console**. If that holds, roughly 20,000 more films fit; I would plan on 10,000 to keep margin. Growth is bounded by the on-demand lookup cap (60 per day).
- Workers AI: model `llama-3.3-70b-instruct-fp8-fast` at 26,668 and 204,805 neurons per million input and output tokens. Each turn reserves 350 neurons (worst case under the byte caps); measured turns cost about 30 to 50 (live runs: 8 calls 283 neurons; 12 calls this checkpoint, see CP8). The app budget is 5,000 neurons a day, half of Cloudflare's published free 10,000 (verify). So **14 turns a day worst case, about 100 to 150 at the measured cost**; per user 10, per anonymous IP 3. That is enough for a private beta of a few dozen people asking a few times a day, not for public launch. Embedding calls have their own caps (`EMBED_LIMITS`).
- Vercel Hobby: I did not verify the current Hobby allowances (invocations, transfer, CPU), so none are quoted. App side: a cold page is 1 function call plus about 5 static files; posters come from `/art`, fetched upstream once then served from the CDN for a year, with 200 upstream fetches per visitor per day and 1,000 per day overall. Check the Vercel usage page after the beta week.
- Not measured: Neon compute-hours under real traffic; cold-start latency on the deployed preview (CP8/CP9).

**Limits to say out loud:** quotas are shared across all visitors, so a handful of accounts can exhaust AI, lookups or new artwork for a day (they degrade to templates and placeholders); rate limiting for `/search` and suggestions is only as good as the CDN cache and per-instance memory; the audit was static plus unit tests, with no live penetration test.

## CP8: independent evaluation (2026-12-25)

**What was run (all local, against the shared dev database; nothing on the deployed preview yet).**

| Evaluation                                                                            | Cases          | Result                                                                                                                                                     |
| ------------------------------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search bench (`scripts/eval/search-bench.ts`)                                         | 30             | Year 10/10, same-title 3/3, person 7/8, franchise 6/6 (5 top-1), natural-language 0/3. Misses: two Mature titles, one actress, three descriptive sentences |
| Companion bench, catalog only (`companion-bench.ts --semantic`)                       | 69 (3 skipped) | 63 pass, 3 fail. Fails are catalog data, not logic: Scary Movie 4 tagged horror, only 2 Filipino horror films, one romcom mis-dated                        |
| Companion bench with live Workers AI (`--ai --max-ai 12`)                             | 12 live turns  | Replies grounded, Tagalog and Taglish answered in kind, no invented titles. One defect found live ("..., I recommend." with no object) and fixed           |
| Blind QA, 30 new requests graded by an independent subagent that saw only the answers | 30             | **First run 10 good / 9 partial / 11 bad. After fixes, two further independent grades: 8/9/13 and 7/11/12**                                                |
| Playwright e2e on Chromium                                                            | 47             | 37 passed, 7 skipped, 3 failed locally. The 3 pass when run with CI's dummy database URL (two of them test a database outage, which a real `.env` hides)   |
| Unit and integration                                                                  | 847            | 844 pass, 3 skipped                                                                                                                                        |

**What the blind QA found and what was changed.** The grader changes between runs and is strict, so the three scores are one noisy measurement, not a trend. I do not claim an improvement in that number. Fixes made for the specific defects it named:

- A person named inside a sentence ("movies directed by Christopher Nolan", "something with Keanu Reeves", "Clint Eastwood westerns", "pelikula ni Nora Aunor") returned an empty answer wrapped in a sentence. Names only resolved when the whole message was the name. Now resolved against the catalog's own people table (two words or more, 0.9 alike), narrowed by any genre in the same sentence. Tests: `tests/companion/person.test.ts`.
- Requests whose distinctive word was dropped now say so: "I matched on genre, place and date only, so "paris" is not reflected in these picks." (English, Tagalog, Taglish). Before, the reply described only the surviving tags and looked like a match.
- A word that is a one-word genre label in the catalog itself ("boxing film", "western film") now filters, with no genre list in code. Labels with more words ("martial arts film", "short film") are excluded after the first attempt matched "martial law" to martial-arts films.
- Films wholly from the requested country rank before co-productions.

**Still wrong, said plainly.**

- Topical and plot requests ("courtroom drama", "set in Paris", "space exploration", "female detective", "like Arrival") are limited by the catalog: genre labels come from Wikidata and the only text per film is a one-line description. The system answers with the genre and says what it could not use. It cannot do better without richer text per film.
- "Like Spirited Away but not animated" returns weak fantasy and family films with "related to" wording. Similarity has few non-animated neighbours.
- Genre tags are unreliable ("drama" on The Dark Knight). Nothing here corrects Wikidata.
- Mature films are hidden by default, so for some requests the strongest answers sit behind the "Show mature films" note (Keanu Reeves, war films).
- Runtime ("under 90 minutes") works only when the parser reads it; "short" no longer reads as a genre.
- 13 of 30 natural requests were still graded bad by the harshest grader; I would describe the catalog-only answer quality as adequate for title, person, franchise, genre, country and era requests and weak for topical ones.

**Failure-mode coverage (existing automated tests, run in the 844).** AI disabled, kill switch, daily budget exhausted, circuit breaker on provider quota, provider error and timeout charged in full, usage store down, catalog unreachable, model inventing titles or returning invalid output, prompt-injection text, art breaker and per-IP limits, on-demand import cleanup after an interrupted import, missing images (placeholder component and e2e), database down on home, film, browse, series, search and the art route (e2e with a dummy database).

**Not done yet:** browser tests on the deployed preview with real Google sign-in (needs the push in CP9); a tablet-width visual review and real-poster screenshots for CP6 (the art proxy's per-client daily cap was used up by this run's own bench and browsing, so local pages show placeholders until 00:00 UTC).

## CP9: deployed verification (2026-12-25, commit 48f91de)

- **CI** green on `48f91de` (scan:secrets, check:vercel-ignore, check, lint, unit, build, bundle, Playwright). The first push (`5b61887`) failed only on Prettier for two generated eval files; fixed in `48f91de`.
- **Protected preview** `movieloom-v2-git-v2-iyawnnns-projects.vercel.app`: deployment for `48f91de` is READY and aliased; still behind Vercel Authentication. Only `v2` was pushed; `main` is still `0b2247f` (same as `origin/main`).
- **Old project `movie-loom`:** its two builds for these pushes (`5b61887`, `48f91de`) show state CANCELED, so the ignore command works. No production deployment was created in either project (all `target: null`).
- **Real Google sign-in on the preview**, owner's Chrome: account chooser, redirect to `/api/auth/callback/google`, signed in (avatar in the header, `/library` opens), library actions (watchlist, watched, rating all 200, and they show on `/library`; then undone), live AI turn, sign-out (header back to "Sign in", `/library` redirects). Same-origin Origin header accepted on the library POST.
- **Live AI on the preview:** a Tagalog request "Yung parang Inception pero mas madaling maintindihan" answered in Tagalog with five heist/thriller films in 9.6 s (cold); "recommend me something" with a nearly empty library says plainly that these are general picks, not personal. "movies directed by Christopher Nolan" returns the three Nolan films and says five more are Mature and hidden.
- **Timings from the browser on the preview** (3 requests each, Vercel edge cache): home 85-149 ms (233 KB uncompressed HTML), film 54-126, browse 50-104, search 52-184, suggest 50-171; first request of a page is a MISS, the rest HITs. Nothing was load-tested; these are single-user numbers from one machine.
- **Real artwork:** the home hero and shelves show real images on the preview. Some films (for example the Harry Potter list) have no stored image yet and show the title placeholder; images come from Trakt enrichment, which is held for the licensing question.

**Not verified:** mobile and tablet layouts on the deployed preview (Chrome would not shrink below 1552 px, and the built-in browser has no Vercel sign-in). Mobile (375) and 1024 px were reviewed locally with placeholders only because the art proxy's per-client daily cap was spent.

## UI/UX redesign round (2026-12-25, commits 6c8ef48, 7fe1e81)

Goal: the original MovieLoom look and feel is the source of truth; new features should look like they belong to it.

- **Hero restored** from `main` (`HomePage.jsx` + CSS): full-bleed backdrop under the 60% scrim, "WHAT'S ON / THE SCREEN?" rail with round N / total counter, large title, overview (the catalog's own one-line synopsis, clipped to 240 characters), wide arrow buttons, "Actors (N)" row (top four billed, initials, since people have no stored photos), Details and Browse (the original "Showing", scrolls to the shelves). Kept the fixes the original lacked: Pause control (WCAG 2.2.2), hover/focus pause, reduced motion, crossfade only for neighbouring slides, a drawn fallback when a backdrop fails. Data: `getHeroDetails` (`src/lib/server/catalog/hero.ts`), up to 8 slides, details failing never fails the home page.
- **Franchises:** index = banner cards (universe has its own treatment and a larger card; franchises are uniform), artwork comes from member films through the same art proxy (`franchiseArt`: first member with a backdrop, first four posters; tier C and Mature films never, because the index is shared and cannot know the viewer's setting - found by the automated security review and fixed in `7fe1e81` with a test). Detail = banner header, segmented controls (Release order / Story order, Complete timeline / Movies only, continuity tabs with the sourced explanation as a callout), poster wall grouped by phase with step numbers, watched check, "Next up" ring, progress bar, entries the catalog lacks as dashed placeholders, sources and method inside a collapsed section.
- **Ask:** starter prompts, docked composer that grows with the text, skeleton while looking, recommendation cards with poster, year, reason and Details / Save / Mark watched (same `/api/library` calls as the film page; signed-out visitors are sent to sign in), Start over. Companion API and grounding untouched.
- **Search:** suggestions grouped Films / Franchises / People / Series with poster thumbnails (never for Mature films: the suggest answer is cached and shared), keyboard navigation kept, "Searching..." and "no quick matches" states; results page shows collections and people first and has decade and genre filters that apply to the current page only (said on screen). Ranking, typo tolerance, pagination, caching and rate limits unchanged.
- **Independent design review** (read-only subagent, source plus screenshots) found 12 issues; all but four small ones fixed in `5c7eab0`: Mature artwork on the publicly cached franchise and search pages (titles still listed, art withheld unless the viewer opted in, tested), hero footer overflow at 640-1070 px (cast row now from 1280 px) and phone clipping, invisible active suggestion, stale suggestions on Enter, unnamed repeated card actions, view toggles scrolling to top and losing focus, progress counted per view, composer under the phone nav safe area, `/ask` 320 px overflow seen on CI. **Left as is:** Pause still reads Pause when reduced motion already stops rotation; the composer's 500-character box versus 500-byte server cap; search filters apply per page (stated on screen); mobile anchor offset is a flat 7.5rem.
- **Verification:** unit tests 847 pass (new: hero details, franchise art and name search, Mature art withheld, suggest shape); Playwright 40 pass, 7 skipped (as before); `pnpm check`, eslint, Prettier, scan:secrets, bundle check clean. Desktop with real artwork reviewed on the protected preview; phone and tablet reviewed locally on the dev server.
- **Not verified:** phone and tablet widths with real artwork (local art cap was spent again by this run; the preview refuses framing, so Chrome cannot show a narrow viewport there); signed-in views of the new franchise progress and Ask actions on the preview; axe on the home and franchise pages (the CI axe test needs a database for them).

## Cinematic redesign, AI intelligence and quality round (2026-12-26)

Branch `v2` only. `main` and the production domain are untouched. Nothing merged, no domain change.

| Checkpoint            | Status                                                  | Notes                                                                                                                                                                                                                                                        |
| --------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 AI intelligence     | **done, quality target not met**                        | Exclusions are hard constraints verified against labels, titles and the Wikipedia lead; unknown is not a pass. See "Measured quality" below.                                                                                                                 |
| 2 Follow-ups          | done                                                    | "More" (no AI turn, no repeats), counts, "Show more", surprise me, change of subject, carried constraints, concise replies.                                                                                                                                  |
| 3 Saved conversations | **code done; needs migration 0008 on each Neon branch** | `drizzle/0008_conversations.sql`. Tested on PGlite (owner isolation, cascade, export, account deletion, limits). Not applied to any hosted DB: the routes answer 503 and the page falls back to a temporary chat until it is.                                |
| 4 Quick View          | done                                                    | `QuickView.svelte`, `openQuickView(id, {reason})`, opens from cards, hero, Ask picks, franchise timeline. Trailer fetched only on press; tier C and hidden Mature never.                                                                                     |
| 5 Design system       | done                                                    | Black canvas, Manrope (`@fontsource-variable/manrope`, only new dependency), compact scale, tokens in `src/app.css`, `DESIGN.md`, `/styleguide`.                                                                                                             |
| 6 Frontend redesign   | done, art not reviewed                                  | Home with progressive shelves, franchise banners and collapsible MCU phases, search filters in SQL before pagination, film About from the lead, Ask compact cards. Real artwork could not be reviewed: `/art` answered 429 (daily per-IP cap, not bypassed). |
| 7 Providers           | done                                                    | `docs/PROVIDERS.md`. TMDB not reintroduced (its terms treat chatbot and AI use as commercial).                                                                                                                                                               |
| 8 Evaluation          | done, honest                                            | `docs/eval/benchmark-*.json`, three independent reviews.                                                                                                                                                                                                     |
| 9 Ship                | see the CP9 section of the final report                 |                                                                                                                                                                                                                                                              |

### Measured quality (retrieval only, no model re-rank)

- **Own benchmark** (`scripts/eval/benchmark.ts`, 53 deterministic cases against facts in the catalog): original code `16ea368` 26/53 (49%); now 53/53. **This is not an independent measure**: the cases were written and tuned alongside the fixes.
- **Independent reviewers** (read-only subagents judging every returned film from its Wikipedia lead): round 1 (24 prompts) 76.7% of films good/OK, 16/24 prompts at 70%+; round 2, new prompts: 57.9%, 11/24; round 3, new prompts: 58.2%, 8/24. Fixes after each round were verified only on that round's prompts, so the honest estimate on unseen requests is **about 58%, below the 80% target**.
- Main remaining causes found: topic and mood words the vocabulary does not know (now required, relaxed with a note when too few films fit; only checked in-sample), person credits missing from the catalog (Meryl Streep has none), label noise from Wikidata (wrong countries, "neo-noir" for modern films), tier B films never recommended (75 of 77 Filipino horror films are tier B), and "less violent" or "female lead" being unverifiable from the data.

### Resume

1. `git log --oneline` on `v2`; run the CI-equivalent suite (see the final commit message and CI).
2. Open owner decisions: apply migration 0008 to the Neon `dev` and `preview` branches; whether the Ask may recommend tier B films labelled as unrated; Trakt Production access (L1); the launch gate L1 to L8 in `docs/LICENSING.md`.
3. Next engineering step for quality: a verified-evidence index (lead embeddings plus keyword checks) so topic, mood and setting words are checked per film rather than by word match, then re-run an independent review on fresh prompts.

## Quality round 2: persistence, Mature pool, retrieval architecture (2026-12-26)

**Done and verified**

- Migration 0008 applied to Neon `dev` only (target checked first; the `preview` branch is empty and unused, the deployed preview reads `dev`). Saved chats: `tests/e2e/conversations.e2e.ts` (local-only, `E2E_DB=1`, signed test sessions, NOT a real Google sign-in) passes 5/5: create, auto-save, restore after refresh, switch, rename, delete, other accounts get 404, cascade on account delete.
- Tier B: unrated films whose Wikipedia lead clears them join the Mature opt-in pool (`enrich:tiers --lead`, see docs/TIERS.md section 8). Blind audit of 60 promoted films: 0 adult. Reversible.
- Retrieval: whole-name exclusions ("Hugh Grant") checked against credits and leads; "nothing longer than N minutes", "before/after YEAR" read as limits; the viewer's description (`Filter.query`) is carried through follow-ups and ranks films by meaning inside the structured filter; the model now sees a lead excerpt (`about`) per candidate; a topic word that no lead mentions no longer empties the answer when semantic ranking is available.
- Browser (local build, built-in browser): home, typo search ("godfahter" finds The Godfather), Quick View (synopsis + attribution, runtime, cast, trailer, sign-in prompt) work. 940 unit tests, 45 Playwright (incl. a11y) pass.

**Measured quality (independent reviewers, rubric fixed, real model replies)**

- Baseline (48 held-out prompts, 63 turns, before this round): 68% of films GOOD/OK, 14% VIOLATION, 30/63 turns PASS.
- Fresh blind set (30 prompts, run on commit bd7a971 before the topic-word fix; 37 turns judged, 5 turns lost to the call cap): 54.5% GOOD/OK, 9.7% VIOLATION (17/176), 11/37 turns PASS, 18 misleading replies. **The 80% target is NOT met and violations are not zero.**
- The two sets differ in difficulty, so the numbers are not a like-for-like trend. The topic-word fix and everything after it has not been re-measured: the free Workers AI daily allowance (10k neurons) was spent.

**Not done / blockers**

- 80% target and zero explicit-exclusion violations: not reached. Main causes seen: the 70B model ignores constraints it cannot verify and still claims they hold; franchise/studio/"no cursing"-type exclusions have no data to check against; only 14 South Korean films are in tier A (catalog coverage, not ranking).
- Free models were not compared (no neuron budget left). Next: run the same blind set with `--model` gemma-4-26b-a4b / gpt-oss-20b, add a deterministic post-check that drops picks whose lead contradicts a stated limit, and stop the reply claiming unverifiable constraints.
- Real Google sign-in: not verified (Chrome extension not connected, `ego-browser` not installed).
- Real artwork and 7Movies visual fidelity: not verified. The local art proxy answers 429 (per-IP daily cap); not bypassed. Deployed preview is protected.
- Franchise pages, responsive layouts, Quick View keyboard paths on the deployed preview: not re-checked this round.

## TMDB as primary provider (started 2026-12-26)

**Owner decision (2026-12-26):** the owner accepts the licensing risk of TMDB for this personal, non-commercial project and does not want written permission treated as a development blocker. **TMDB has NOT granted permission.** TMDB's API terms (read second-hand) list chatbot, LLM and AI/ML use as commercial and barred without a written agreement. This is a known, accepted, unresolved risk, recorded in `docs/PROVIDERS.md`; it is not a reason to stop work, and nothing may claim TMDB approved. `TMDB_ENABLED=false` removes every TMDB-derived image and text from pages and AI answers (switch back at any time). The v1 token is in the gitignored `.env`; the runtime needs only `TMDB_ENABLED` (image URLs need no token), the token is for ingest only. Never put the token on Vercel.

Checkpoints (resume at the first one not `done`; commit each to `v2` only; Neon `dev` only):

| T   | Work                                                                                                                        | Status                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| T1  | Migration 0009: `films.tmdb_id`, `film_tmdb`, `tmdb` in `image_provider` (sorts first) and `related_source`, art host check | done                                    |
| T2  | `TMDB_ENABLED` flag (`src/lib/server/providers.ts`), art host, image order, lookup, attribution on pages                    | done                                    |
| T3  | `enrich:tmdb` job: find by IMDb id, details, artwork rows, related edges; resumable, paced                                  | done                                    |
| T4  | Run it on dev (about 5,577 films, 2 calls each); count and spot check                                                       | done (5,315 of 5,577)                   |
| T5  | Display: description, credits, keywords, similar on film page and Quick View                                                | done                                    |
| T6  | AI: TMDB text, genres and keywords as evidence (exclusions, genre, topic), embeddings, excerpts; simplify                   | done (eval below)                       |
| T7  | Independent AI evaluation, browser check with real artwork, CI, push, protected preview                                     | eval and browser done; push and CI next |

## TMDB groundwork (2026-12-26)

Disabled TMDB client (`src/lib/server/enrich/tmdb.ts`, `tests/enrich/tmdb.test.ts`): `byImdb` and `details`, gated by `TMDB_ENABLED=true` plus `TMDB_READ_TOKEN`, imported by nothing (a test enforces it). The owner's existing token is in the gitignored `.env` with `TMDB_ENABLED=false`; it validated live (HTTP 200, one lookup and one details call). Licensing findings, permitted scope and enable requirements are in `docs/PROVIDERS.md`; the draft written question to TMDB is `docs/TMDB-QUESTIONS.md` (not sent). **Blocker:** TMDB treats chatbot and LLM use as commercial, so nothing is enabled, migrated, stored or wired to the AI path. No push, deploy or database change.

### TMDB results (2026-12-26)

- **Ingest on dev:** 5,315 of 5,577 eligible films enriched (262 not found on TMDB), 10,088 TMDB image references, 75,769 `tmdb` related edges, 0 adult-flagged. Films with no genre at all fell from 852 to 264. Requests: about 10,600, all HTTP 200, peak 178 a minute.
- **Adult flag:** TMDB's adult flag fails closed: no TMDB artwork, film set Mature, review queued (deduped by reason), and `assignTiers` treats it as an adult signal (tier C), so reruns cannot undo it.
- **Evaluation (docs/eval/tmdb/README.md):** 36 fresh prompts written blind, catalog path only, TMDB off vs on, two independent blind judges. GOOD+OK 60.9% / 58.4% off vs 66.3% / 65.2% on; violations 9.6% / 10.2% off vs 7.6% / 7.6% on. **The 80% target is still not met.** The live model turn was not evaluated (free neuron allowance), and the prompt set differs from earlier rounds.
- **Browser (Chromium, built app on the dev database, TMDB on):** film pages and home show real posters and backdrops through `/art/...` (36 of 36 requests 200 at 1280 px), no browser request to image.tmdb.org, no console errors, no sideways scroll at 360 px; About shows the tagline, overview, keyword chips and "From TMDB". Done with a one-off Playwright script because `ego-browser` is not installed (installing it needs a Windows permission prompt only the owner can answer).
- **Checks:** 975 unit tests pass (3 skipped), 45 Playwright specs pass (CI settings), `pnpm check` 0 errors, build and client-bundle secret check pass.
- **Preview:** `TMDB_ENABLED=true` is set on Vercel Preview for branch `v2` only (no token on Vercel). Production and `main` untouched.
- **Still open:** TMDB has not given permission (questions are drafted in docs/TMDB-QUESTIONS.md, not sent); the general Terms of Use were never read; the official logo file is not in the repo; TMDB text must be refreshed or removed within 150 days of fetch (`enrich:tmdb` refreshes after 120).

### TMDB build notes (2026-12-26)

- **Switch:** `TMDB_ENABLED` (src/env.ts, default false) -> `src/lib/server/providers.ts`. `whenTmdb()` builds SQL lazily so image order, art lookup, `related` edges and the AI evidence all follow the flag at query time. Off = as before TMDB.
- **Data:** `film_tmdb` (text, genres, keywords, cast, directors, recommendation ids), `films.tmdb_id`, `images.provider='tmdb'` (sorts before trakt, so it wins while on), `related.source='tmdb'`. View `film_about` (migration 0010) unions the Wikipedia lead with TMDB text; `ai/about.ts` picks it while on.
- **Job:** `pnpm enrich:tmdb [--limit N]` (resumable, 150 ms gap, stops after 5 errors in a row, refreshes after 120 days). `--related` rebuilds the TMDB edges. Records are matched on IMDb id and only attached when TMDB's own `imdb_id` agrees.
- **Runtime has no token.** Only the ingest job reads `TMDB_READ_TOKEN`; a test fails if request-path code imports the client.
- **Embeddings:** `scripts/ingest/film-embed.ts` adds TMDB text only when `TMDB_ENABLED=true`; rerun it after turning TMDB off to rebuild without it.
- **Attribution:** footer, legal page and the About/Quick View source lines (text only: the official TMDB logo file is not in the repo, the owner should add it from TMDB's logo page).

## Backend intelligence and discovery overhaul (2026-12-26)

Evidence: `docs/DISCOVERY.md` (design), `docs/eval/backend/README.md` (blind evaluation), `docs/eval/MODELS.md` (model comparison).

- **Data:** migration 0011 (TMDB score, votes, popularity, certification, status; `discover_list`). 5,315 films backfilled, 4,522 with a
  displayable score. `pnpm enrich:discover` imports trending, now playing, upcoming (release window) and popular films, classified
  before storing. Tiers on dev: A 4,856, B 933, C 39.
- **Assistant:** `readTurn` takes instructions ("more", "five more", "don't repeat"), concepts, hidden-gem, "highly rated" and
  release windows out of the search words; ranking is relevance then a vote-aware weighted rating; TMDB genres outrank noisy labels;
  per-pick reasons are built from evidence (never model prose); a claims validator rejects unverified violence, supernatural, twist
  and rating claims; English only.
- **Ratings** shown as "TMDB" with votes on cards, Quick View, film page and picks; personal rating prompt folded away.
- **Maturity toggle removed**; adult content stays tier C (narrowed to explicit-category tags).
- **Franchises:** featured identifiers only (`franchise/featured.ts`), Jurassic Park and 12 more from Wikidata series; Filipino groups
  not promoted.
- **Model:** default changed to `mistral-small-3.1-24b` after a controlled comparison (run cut short by the daily allowance).
- **Blind evaluation (40 fresh prompts, 2 judges, catalog path):** GOOD+OK 82.3% / 79.8% (base 51.9% / 47.0%); violations 5.4% / 5.0%
  (base 9.0% / 9.4%). Target of 80% met by one judge and missed by 0.2 points by the strict one; the no-violation target is NOT met.
- **Open:** TMDB permission still not granted (docs/TMDB-QUESTIONS.md), so no public launch; model turn not evaluated; gentle-horror and
  two-film taste requests are weak.

## Personalized discovery and recommendation refinement (2026-12-27)

Branch `v2`. Details: `docs/PERSONALIZATION.md`, `docs/DISCOVERY.md`, `docs/ARTWORK.md` (failure investigation),
`docs/research/discovery-research.md`, `docs/eval/personalized/README.md`.

- English-first display titles (`FilmSummary.title` is English; original is secondary and searchable); Mature badge removed everywhere
  (classification and adult safeguards unchanged); recommendation cards show year, runtime, genres, rating with source, a spoiler-free
  overview, and a reason only when it adds something.
- Home: four core rows plus four rotating from eight, led by the viewer's profile; new evidence concepts (mind-bending, rom-com,
  comfort, beyond reality) with no title lists.
- For You: content-based profile from library, like/dislike, views, searches and assistant themes, with decay, diversity and cold
  start, reset on the Account page. Migration `0012_personalization` applied to the dev branch.
- Assistant chats are session-only (tab `sessionStorage`); old `conversations` tables are kept, read only for export, and need
  your approval to drop (`docs/PERSONALIZATION.md`).
- Artwork: per-minute refusal is uncached `503` + poster retries; language-aware poster selection and hotlinking are decisions left to the owner.
- Blind evaluation (43 fresh prompts, two judges, catalog path): small gain over the last commit (+2 to +3 points GOOD+OK), more
  violations from era phrases (fixed after judging, not re-judged). Live AI turn not measured: the AI breaker has been open since the
  earlier 429. TMDB licensing is still unresolved; nothing is public.

## Cinematic frontend redesign (2026-12-27)

Branch `v2`. Details: `DESIGN.md`, `docs/ARTWORK.md` (update at the top).

- New look on every page: ambient colour from the artwork, framed hero with title artwork and thumbnails, large landscape rows, Top 10
  from TMDB's weekly list, compact nav with a search overlay, restyled franchises, Ask, search, quick view, film and library pages.
- **Blank posters, cause and fix:** one visitor used up the `/art` cap of 200 fetches a day on three days running. The previous entry's
  report that budgets were not the cause was wrong. TMDB images now load from TMDB's CDN; `/art` serves Trakt and is the fallback.
- Migration `0013_artwork_kinds` applied to the dev branch. `enrich:tmdb --images` ran over 5,445 films: 3,987 title stills, 4,186 logos.
- Trailers: 37 studio and distributor channels added to `data/channels.csv` with evidence; 47 to about 1,250 official trailers.
- Checked by types, lint, unit, e2e and axe on pages that need no database. **Not reviewed by eye in a browser** (owner reviews the preview).

## UI refinement: shelves, live search, film page (2026-12-27)

Branch `v2`. Details: `DESIGN.md`.

- **Shelves.** Cause of the cropped Top 10 posters and sideways page: hidden labels escaped the unpositioned scroller, and typeset
  numerals overflowed it vertically. Fixed in `Rail`; numerals are now SVG. Arrows appear on hover or focus, only where there is more.
- **Search** is one live page. The header overlay, `SearchBox`, `suggest-client` and `/api/suggest` are gone; `/api/search` replaces them.
- **Film page** rebuilt: full-width still, title artwork, cast with portraits and roles, trailer cards, collection with progress.
- Migration `0014_film_page_extras` applied to the dev branch only. `enrich:tmdb --backfill` refreshed 5,478 of 5,478 films, no errors.
- Browse, franchise pages, Ask, Library, Account, sign-in and the information pages got lighter touches.
- Looked at in Chromium on the dev database, signed out only. Signed-in Library, Account and watched progress were not seen by eye.

## Polish and the collection system (2026-12-27)

Branch `v2`. Details: `DESIGN.md`, `docs/FRANCHISE-DATA.md` (Collections from TMDB).

- **Collections.** Migration `0015_collections` applied to the dev branch only. 5,502 film records refreshed for their collection id, 703
  collections synced, 400 missing films imported (they have no embeddings yet: run `scripts/ingest/film-embed.ts` when the AI budget
  allows). 480 collections rank on `/franchises` beside six sourced universes.
- **Malformed check:** `Icon filled` filled the open check path into a wedge. Open strokes are never filled now, with a test.
- Quick View, footer, Top 10 cards, personal rating and `/franchises` redesigned; `favicon.svg` is the header logo.
- Looked at in Chromium on the dev database at 1440 and 390 px, signed out; the signed-in Quick View with a stand-in account state.

## Email and password accounts, new sign-in pages (2026-12-27)

- Better Auth 1.7.31 kept, with Google. Added registration, confirmation, recovery, change password and explicit linking. Rules in `docs/SECURITY.md`.
- Migration `0016_password_accounts` (one new table, `rate_limit`) applied to the Neon `dev` branch only. **Any other branch needs it before this code runs there**: without the table every `/api/auth` call fails, Google included.
- **Owner step:** Resend key and sender, `docs/EMAIL-SETUP.md`. Until then the site offers Google only.

## Production readiness audit (2026-12-27)

Plan, settings and rollback: `docs/CUTOVER.md`. Cut over the same day behind Vercel Authentication. Open: TMDB and Trakt permission, then public access.
