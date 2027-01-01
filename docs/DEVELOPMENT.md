# Development

## Workflow

1. Branch from `main`.
2. Make the change with its test. Local work uses the Neon `dev` branch: it holds real accounts, so treat it as shared.
3. Run the checks for what you touched (below), then open a pull request. CI runs everything and Vercel builds a preview.
4. Merge to `main`. That deploys to production ([DEPLOYMENT.md](DEPLOYMENT.md)).

A pre-commit hook scans staged files for secrets; `pnpm install` sets it up.

## Checks

| Changed                        | Run                                                              |
| ------------------------------ | ---------------------------------------------------------------- |
| Anything                       | `pnpm check`, `pnpm lint`                                        |
| Server logic, queries, scripts | `pnpm exec vitest run tests/<area>`, then `pnpm test:unit --run` |
| Pages, components, headers     | `pnpm exec playwright test`                                      |
| Library, ratings, sign-in      | also the signed-in browser tests (below)                         |
| `vercel.json`, environment     | `pnpm build`, `pnpm check:bundle`                                |

- **Unit and integration tests** run on PGlite, an in-process Postgres with the real migrations. No network, no `.env`. The full run takes a few minutes; `--shard=1/2` and `--shard=2/2` in two terminals halve it.
- **Browser tests** build the app and serve it on port 4173 with placeholder values. Pages that need a database are stubbed or skipped. They need `DATABASE_URL`, `ORIGIN=http://localhost:4173` and `BETTER_AUTH_SECRET` set; copy the dummy values from `.github/workflows/ci.yml`. Stop `pnpm dev` first.
- **Signed-in browser tests** use the dev database and create and delete their own accounts:
  `E2E_DB=1 ORIGIN=http://localhost:4173 node --env-file=.env node_modules/@playwright/test/cli.js test library.e2e`
- Not covered by CI: a real Google sign-in, a real email, a live model reply and artwork from the providers. Check those by hand after a change that touches them.

## Database changes

1. Edit `src/lib/server/db/schema.ts`, then `pnpm db:generate`. Read the SQL.
2. Add to a table, do not reshape it: production runs the old code while the new one deploys.
3. `pnpm db:migrate` applies it to the database in `.env` (`dev`). Production is a separate step in [DEPLOYMENT.md](DEPLOYMENT.md).

Never edit a migration that has been applied, and do not use `drizzle-kit push`: it skips the migration history.

## Catalog jobs

Run by hand from a machine with the provider keys in `.env`, or by the workflow below for the development database. Nothing runs on a schedule. Each job is bounded, can be rerun, and records itself in `job_runs`. They write to the database in `.env`; production has its own data since the cutover, so a refresh must be run against each database that needs it.

| Command                                     | Does                                                                                      |
| ------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `pnpm ingest:wikidata --mode intl`          | Films by notability; also `ph`, `refresh`, `benchmark`                                    |
| `pnpm ingest:evidence`                      | Awards, ratings and adult classes behind the tiers                                        |
| `pnpm ingest:text`, `ingest:embeddings`     | Wikipedia leads; vectors for similarity (spends Workers AI neurons)                       |
| `pnpm ingest:canon`, `ingest:series-orders` | Reviewed files in `data/`                                                                 |
| `pnpm ingest:franchises --dry`              | Checks `data/franchise/*.json`; without `--dry` it loads them                             |
| `pnpm enrich:tmdb`                          | TMDB details and artwork references                                                       |
| `pnpm enrich:tmdb --refresh`                | The weekly part: missing, recent and upcoming, then the oldest                            |
| `pnpm enrich:discover`                      | Trending, new and upcoming lists, and films new to the catalog                            |
| `pnpm enrich:shows --max-new 100`           | TV shows: trending, upcoming, franchise shows and well-known ones                         |
| `pnpm enrich:collections`                   | TMDB collections                                                                          |
| `pnpm enrich:candidates`                    | Plans an expansion without writing; `--import` adds the approved                          |
| `pnpm enrich:trailers`                      | Finds and revalidates trailers within the YouTube budget; `--older-than N` rechecks early |
| `pnpm enrich:tiers --lead --dry-run`        | Shows what the tier rules would change; drop `--dry-run` to apply                         |
| `pnpm enrich:trakt`, `enrich:related`       | Trakt ids and images; related-film edges                                                  |
| `pnpm maintain:prune`                       | Deletes old per-visitor counters                                                          |
| `pnpm script scripts/<file>.ts`             | Any other script with `.env` loaded                                                       |

### Expanding the catalog

1. **Check the room.** Neon's free plan stops the project, production included, at 5 GB of transfer a month ([PROVIDERS.md](PROVIDERS.md)). Read `data_transfer_bytes` and `quota_reset_at` for the project before a large run.
2. **Plan.** `pnpm enrich:candidates --films 170 --shows 130` only reads. It takes a share from each list (franchise gaps, each streaming service, Korean, Philippine, anime and international titles, requested themes, recent releases), reads every pick in full, orders them by the points in [catalog-demand.md](research/catalog-demand.md) and writes to `reports/catalog/plan-<start>/`: `candidates.csv`, the same rows as `batch-NN.csv`, `left-out.csv`, `upcoming.csv` and `summary.md`. The options are at the top of the script: `--search` for a franchise no held film leads to, `--named` for a file of recommended titles, `--after` for an approved plan that is not imported yet. A plan of 3,000 titles takes about six minutes.
3. **Approve.** The owner deletes the rows they do not want.
4. **Import exactly that file**, as a batch, so it comes with its import report:

```sh
pnpm catalog:batch "enrich:candidates --import reports/catalog/plan-<start>/batch-02.csv" "ingest:embeddings --max-neurons 500" ingest:franchises ingest:evidence "enrich:tiers --lead"
```

The batch ends with a vacuum of `films` and `people`: without it, name search slows down after a large import. The last two jobs matter: TMDB does not say which films are adult as well as Wikidata does, so a new title is only checked once its evidence is read. Planning again afterwards gives the next titles. A film without enough evidence for the shelves is listed in `left-out.csv`, not imported ([TIERS.md](TIERS.md)). That is most Philippine films: bring those in with `ingest:wikidata --mode ph`, `ingest:evidence` and `enrich:tiers --lead`, which look up the evidence TMDB does not have.

`catalog:batch` runs any import jobs in order, stops at the first that fails, and writes `report.csv` (every new, updated and removed title, franchises, missing and skipped entries, counts and consumption) and `summary.md` to `reports/catalog/<start>/`. It also stores both in `job_runs`, and `pnpm ops import-report [run]` downloads them again. The folder is ignored by Git because it holds TMDB data.

Its limits: it ends the running job after `--minutes` (40) and starts no other, starts no job once `--db-mb` (150) were read from the database, does not start on a database above 700 MB, and refuses to run beside another batch on the same database. Every job can be interrupted: the next run continues it. A batch exits with an error when a job failed, a provider was down, or a limit cut it short, and still reports what was written.

Put `ingest:franchises` last, or new titles are not linked to their franchises. A job run on its own writes no report. The report covers the database in `.env`, including anything the app wrote there meanwhile. `ingest:wikidata` names the films it leaves out by id only.

**Keep `--lead`** when applying tiers: a run without it moves lead-reviewed films back out of the catalog ([TIERS.md](TIERS.md)).

5. **Check it:** `pnpm enrich:candidates --check <the same file>` lists the approved titles that are missing, off the shelves, look like a duplicate, or lack a poster, cast, embedding or collection. It only reads. Then compare the free benchmarks below with a run from before the import.

### The maintenance workflow

`.github/workflows/catalog.yml` runs the jobs as one batch on GitHub. It has to be on `main` before GitHub offers it. Started by hand (Actions, `catalog`, Run workflow) it works on the **development database**, unless `production` is chosen.

| Choice    | Jobs, in order                                                                                                                                                                          |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `daily`   | Completes films viewers looked up (100 at most) and their embeddings; trailers, only where there is a YouTube key                                                                       |
| `weekly`  | New films (100 at most) and shows (50), collections and their missing parts (50), adult evidence and tiers for what came in, refresh of 600 films, embeddings (500 neurons), franchises |
| `monthly` | Notable Filipino films and their evidence, Wikipedia leads, tiers, the plot-twist list, old counters                                                                                    |

The same three are on a schedule for **production**, switched on with the owner's approval on 2027-01-01 UTC: a scheduled run is skipped unless the repository variable `CATALOG_SCHEDULE` is `on`, so `gh variable delete CATALOG_SCHEDULE` stops it. GitHub also turns a public repository's schedule off after 60 days without activity.

| Job     | Starts (UTC)   | Philippine time    |
| ------- | -------------- | ------------------ |
| Daily   | 19:23          | 03:23 the next day |
| Weekly  | Sunday, 17:23  | Monday, 01:23      |
| Monthly | the 1st, 15:23 | the 1st, 23:23     |

GitHub may start them late. The weekly run adds up to about 200 titles without asking. Batches from a plan file are still imported by hand and need the owner's approval.

Looking after it:

- **A failed run** is red under Actions, `catalog`. Read its report with `pnpm ops import-report` and the `DATABASE_URL` of `production`, fix the cause and run the same choice by hand with `production`. Finished work is skipped.
- **Once a month**, run `pnpm ops report` on production, and look at the month's Neon transfer and the Vercel usage in their consoles: the jobs cannot see those totals. If one is close to its limit, switch the schedule off.
- **Trailers** are removed when YouTube says a video is gone, private, not embeddable or not available in the Philippines. A batch of newly imported shows can lose many at its first check.

Checked by 2027-01-01 UTC: all three ran clean on production as `catalog_jobs` from the owner's computer, and daily also from GitHub. Not yet seen: weekly and monthly from GitHub on production, and a GitHub run that had anything to embed with the production Cloudflare token.

The log is public and shows counts only. Read a report with `pnpm ops import-report`. The development database has no YouTube key, because the allowance is counted per database and a second one searching would spend it twice. Keys are described in [DEPLOYMENT.md](DEPLOYMENT.md), the reasons in [the plan](research/catalog-maintenance.md).

What goes stale without them:

| Job                                 | How often                                         | Otherwise                                                              |
| ----------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------- |
| `enrich:discover`, `enrich:shows`   | weekly                                            | Trending, New Releases and Coming Soon age                             |
| `enrich:trailers`                   | daily                                             | Trailers disappear: only those validated in the last 30 days are shown |
| `enrich:tmdb`, `enrich:collections` | every 4 months, or `enrich:tmdb --refresh` weekly | TMDB data must not be kept past 6 months                               |
| `maintain:prune`                    | monthly                                           | The `usage` table grows                                                |

## Evaluation

`scripts/eval` measures search and recommendations; it is not part of CI. `search-bench.ts`, `companion-bench.ts` (films; `--file data/bench/tv.json --intent` for television and mixed requests) and `benchmark.ts` are free and read-only, as is `e2e.ts data/bench/ask.json out.json --catalog`. Anything with `--ai`, `EVAL_AI=1`, `e2e.ts` without `--catalog` or `model-compare.ts` spends the shared daily neurons. Results and their limits are in [eval](eval); raw output is ignored by Git.
