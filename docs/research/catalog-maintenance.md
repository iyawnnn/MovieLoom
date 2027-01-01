# Catalog maintenance: architecture and plan

**Status: approved 2026-12-29 and running on production since 2027-01-01 UTC. How it works now is in [DEVELOPMENT.md](../DEVELOPMENT.md#the-maintenance-workflow); this is the reasoning behind it.** It decides how the catalog stays current without someone running jobs by hand. What to add, and in what order, stays in [catalog-demand.md](catalog-demand.md).

## Recommendation

Keep the catalog local-first and run the existing jobs on a schedule. For missing titles, extend the Wikidata lookup the app already has. Do not call TMDB from the live site.

## The options

|                               | A. Local only | B. Local, scheduled, with the Wikidata lookup (recommended) | C. Local plus live TMDB                                                          |
| ----------------------------- | ------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Held titles                   | From Postgres | From Postgres                                               | From Postgres                                                                    |
| A missing title               | Not found     | Found by name in seconds, complete within a day             | Found with a poster at once                                                      |
| Missing titles found, of 63   | 0             | 49 today; 59 with the two changes below                     | All 63 (they were picked from TMDB)                                              |
| Extra wait                    | None          | Only when asked: about 0.4 s a call, stopped at 10 s        | About 0.2 s a call                                                               |
| Library, For You, similar     | Work          | Library at once; For You and similar after the nightly run  | Nothing works until the title is imported, so an importer is needed anyway       |
| Provider position             | No change     | Wikidata is CC0                                             | TMDB has not agreed to the use we already make, and this adds to it              |
| Secrets                       | No change     | Job keys in GitHub                                          | TMDB token on Vercel, which our rules forbid                                     |
| Works with `TMDB_ENABLED` off | Yes           | Yes                                                         | No                                                                               |
| New code to maintain          | None          | A workflow and small changes to existing jobs               | The same, plus a live client, cache, limits, and pages for titles we do not hold |

C gains 4 of 63 titles over B in this sample, and shows posters sooner. That does not pay for its costs. If TMDB agrees in writing, it can be added later without undoing B.

## Findings that shaped this

Catalog counts are from the development database, read on 2026-12-29.

**Already there.** Ask looks up a missing film on Wikidata and imports it (`ingest/ondemand.ts`): 60 a day for the site, 10 an account, 4 a visitor. It handles films only. The search page has no such offer. Such a title gets no poster, TMDB score or embedding until someone runs the jobs.

**Trailers have a deadline.** 1,827 titles show a trailer, all checked between 23 and 27 December. Trailers are hidden 30 days after their last check, so they start to disappear on **22 January** unless `enrich:trailers` runs.

**The trailer queue is about eight months, not four.** 3,778 held titles still need a search, and the approved roadmap would add 3,440. At 30 a day that is about 240 days. The earlier estimate left out the first group.

**TMDB's change feed is too broad to follow.** In one week it listed 3,400 of our 5,918 films as changed, mostly through edits we do not store. 202 of those are recent or upcoming. So a refresh that reads every recent and upcoming film, then the oldest records, reads the same films without it. The feed is not used, which saves about 550 requests a week.

**Neon transfer needs watching.** Production used 359 MB in its first 51 hours. Copying and checking the catalog is part of that, but at that rate production alone would use the whole 5 GB in a month. Development used 1.86 GB in six days.

**The jobs are not yet safe to leave alone:**

| Problem                                                                                                        | Effect                                                         |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| A server error from TMDB empties a stored list, and the run still counts as successful (confirmed with a test) | Trending, New Releases or Coming Soon goes blank for a week    |
| Related titles are deleted, then written again, in two steps                                                   | A run that stops between them leaves no TMDB recommendations   |
| The TMDB client never tries again                                                                              | One short outage ends a run                                    |
| `enrich:trailers` reads every shelf title each time, at least 8 MB                                             | Run daily, about 250 MB a month                                |
| Refreshing a film updates its TMDB record, not the title, date and length in `films`                           | 7 of 1,116 are already out of date; upcoming films suffer most |
| The show refresh takes the 200 most popular that are due                                                       | With 1,700 shows, the rest could pass TMDB's six-month limit   |
| `catalog:batch` has no time or transfer limit, and keeps its "before" picture in memory                        | A cancelled run leaves no report                               |

## The jobs

All of these exist.

| When                   | Job, with its limit                                                                                    | Covers                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Daily, production only | `enrich:trailers`, 30 searches                                                                         | Pending trailers, and checks that are due                                                                   |
| Daily, production only | `enrich:tmdb --limit 100`, `ingest:embeddings`                                                         | Finishes titles that viewers looked up                                                                      |
| Weekly                 | `enrich:discover --max-new 100`                                                                        | Theatrical, trending, upcoming, plus a new list for recent streaming films                                  |
| Weekly                 | `enrich:shows --max-new 50`                                                                            | Trending and upcoming shows, new seasons and episodes, plus new lists for recent streaming and Korean shows |
| Weekly                 | `enrich:collections --max-new 50`                                                                      | Franchise parts                                                                                             |
| Weekly                 | `enrich:tmdb --refresh`, 600 films                                                                     | Recent and upcoming films, then the oldest records                                                          |
| Weekly                 | `ingest:embeddings --max-neurons 500`                                                                  | Missing or outdated embeddings                                                                              |
| Weekly, last           | `ingest:franchises`                                                                                    | Links new titles to their franchises                                                                        |
| Monthly                | `ingest:wikidata --mode ph`, `ingest:evidence`, `ingest:text`, `enrich:tiers --lead`, `maintain:prune` | Filipino films, tier evidence, old counters                                                                 |

The approved roadmap stays separate: its batches are imported by hand from their files. The weekly lists take well-known new titles only, and never use `--wide`.

### Where they run

GitHub Actions, in one workflow. It is free for a public repository, and this use is within its terms. The alternatives are worse: Vercel's cron would need the TMDB token on Vercel, and a schedule on the owner's computer runs only when that is on.

Because the repository is **public**, so are its logs and run files. So:

- Keys are stored in two GitHub environments, `catalog-dev` and `catalog-production`, each with its own `DATABASE_URL`. Pull requests cannot read them.
- `catalog-production` accepts only the `main` branch. It has no required reviewer, because every scheduled run would then wait for a click.
- Reports hold TMDB data, so they are not uploaded. Each is stored in that database's `job_runs`, and `pnpm ops` downloads it. The public log shows counts only.

GitHub turns a public repository's schedule off after 60 days without activity. The monthly check below would catch that.

### Safeguards

| Risk                 | Safeguard                                                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two runs at once     | One run per database; a second waits                                                                                                                 |
| Rate limit or outage | Two more tries, waiting as long as the provider asks, up to 30 s. Then that job stops, what is stored stays, and the run is marked failed            |
| Interrupted run      | The batch stops itself after 40 minutes and still writes its report. Every job skips finished work, so the next run continues                        |
| Half-imported title  | The next run finds titles without a TMDB record and completes them                                                                                   |
| Neon transfer        | The batch counts its own bytes and starts no further job past 150 MB. It cannot see the app's use, so the project total is still checked by a person |
| Storage              | Refuses to start above 700 MB of the 1 GB                                                                                                            |
| Workers AI, YouTube  | The existing counters, unchanged. YouTube is counted per database, so only production searches                                                       |
| Duplicates           | Existing checks on TMDB, IMDb and Wikidata ids, which also set conflicts aside for review                                                            |
| Viewer data          | No job writes to accounts, libraries or history. A title's id never changes, and no job deletes a title                                              |
| A bad import         | Neon keeps 6 hours of history. One temporary backup branch before the first production run, removed once it is checked; none after that              |

**Monitoring:** GitHub emails the owner when a run fails. Each report lists every title added, updated, skipped and failed, and what the run used. Once a month, look at Neon's transfer and the date of the last run.

## What it costs a month

Estimates for production, except where marked. Development runs by hand, about 30 MB each time.

| Resource       | Use                                                                | Limit              |
| -------------- | ------------------------------------------------------------------ | ------------------ |
| Neon transfer  | About 160 MB: 30 MB a week, and 1 MB a day once trailers are fixed | 5 GB, all branches |
| Neon compute   | Under 5 hours                                                      | 100 hours          |
| Neon storage   | At most 12 MB, if every run reaches its limits                     | 1 GB; now 154 MB   |
| TMDB           | About 950 requests a week                                          | About 50 a second  |
| Workers AI     | Under 1,000 neurons                                                | 5,000 a day        |
| YouTube        | 30 searches a day                                                  | 30 a day           |
| GitHub Actions | About 4 hours                                                      | Free when public   |

## Coverage

**Korean and Chinese shows.** TMDB holds Korean age ratings that we never read. 256 of the 323 refused Korean shows are rated 15 or lower, and 90 of 150 refused Chinese ones. This is evidence about each title, so it is safer than trusting a broadcaster. Of the 21 recommended dramas we refused, it would admit 14; six are rated 19 and one has no rating. Use it only when there is no US or Philippine rating, and label it as Korean.

**Filipino films.** We read Philippine ratings for shows but not for films. 33 of the 143 refused films have a usable one, and so do 130 films now found only in search. Two cautions:

- 45 of the 143 are rated R-18, which our rule treats as adult.
- So are 17 films **now on our shelves**, among them _Zombadings 1_ and _Bliss_. Applying the rule would hide them. That is the owner's decision.

**Plot twists.** 16 of our 5,158 shelf films are tagged with a twist, and Wikipedia's opening paragraphs add about four. More titles or better ranking cannot fix that. The remedy is a reviewed file in `data/`, like the canon, with a source link for each film: about 100 films to begin with. Ask would use it to find titles and never say what the twist is.

**Missing titles.** Two changes to the lookup: search Wikidata for films only, which found 10 of the 13 film names it had missed, and accept shows, where 12 of 13 were found by name. Then offer "Look it up" on an empty search page, within the same daily limits.

## Plan

Each step is its own pull request and changes nothing live until the owner approves it.

1. **Make the jobs safe.** Fix the seven problems above, with tests for an outage, an interruption and a second run.
2. **Add the workflow, switched off.** Started by hand, for development only. No schedule, no production environment.
3. **From 1 January, 00:00 UTC (08:00 in Manila), on development:** check the allowance, import the 300-title pilot, and check each title for its tier, poster, cast, embedding, franchise and duplicates. Run the search and Ask benchmarks. Then run the workflow twice: the second run should add almost nothing.
4. **Production, on approval.** Take the temporary backup, run once, check, and remove the backup. Trailers need this, or one run by hand, before 22 January.
5. **Switch on the schedule, on approval,** after two clean production runs.
6. **Coverage:** the ratings, the lookup and the twist file, each on its own.

## Decided by the owner, 2026-12-29

1. The job keys may be stored in GitHub for authorized jobs, with separate credentials per environment, the least permissions and safeguards against leaks.
2. Verified Korean and Philippine age ratings count as evidence for the shelves ([TIERS.md](../TIERS.md)).
3. The shelf films rated R-18 are reviewed one by one, not removed ([the review](mtrcb-r18-review.md)).

## Not measured

- How long the jobs take from GitHub, whose machines may be far from Singapore.
- Why production's transfer was that high, and what it is in a normal week.
- Search and Ask response times with a larger catalog.
- Lookup success on real viewer requests: the 63 names come from the roadmap, all of which TMDB has.
