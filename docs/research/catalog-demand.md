# Catalog demand: what to add next, and what it costs

Purpose: decide which titles the catalog lacks, in what order to add them, and how far the free tiers allow it to grow. It extends [discovery-research.md](discovery-research.md), which covers what people ask for. Researched on 2026-12-29. Titles are in the plan files under `reports/catalog/`, which Git ignores because they hold TMDB data.

## Which sources may be used

| Source                         | Used | Why                                                                                                                                                       |
| ------------------------------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TMDB API                       | Yes  | Already the catalog's source, under the open condition in [LICENSING.md](../LICENSING.md). Votes, networks, studios, keywords, collections, release dates |
| JustWatch, Philippines         | Yes  | Only through TMDB's watch data, which JustWatch supplies. It has no Disney+, iQIYI, Hulu or Paramount+ for the Philippines                                |
| Wikipedia's lists of originals | Yes  | Read through its API with our contact User-Agent, to check whose original a title is. Nothing is copied into the catalog                                  |
| Netflix Top 10                 | No   | Netflix's terms forbid automated access and data gathering. Wikipedia's list of its most-watched titles stands in                                         |
| Reddit                         | No   | Its robots.txt refuses all automated reading. Articles that report on Reddit threads were read instead                                                    |
| IMDb                           | No   | Its free datasets may not be used to build a film database                                                                                                |
| AniList                        | No   | Its API terms forbid mass collection and competing list services                                                                                          |
| Letterboxd                     | No   | API by application only, and its robots.txt shuts out data scrapers. Its terms could not be read                                                          |
| MyDramaList                    | No   | Its terms could not be read, so nothing was taken from it                                                                                                 |
| Trakt                          | No   | Production access is unsettled, so its rankings are not used                                                                                              |

About 340 titles that people recommend by name were noted from articles and search results: Screen Rant, BuzzFeed, Collider and Dread Central on Reddit threads, and SlashFilm, Rotten Tomatoes, BFI, MovieWeb, StudioBinder, How-To Geek, TVLine, Time, GamesRadar and Netflix's own announcements. It is a sample, not a ranking.

## What is missing

- **Known films are mostly held.** Of the recommended titles, the catalog has 51 of 60 romances and 16 of 19 plot twist films. It has 15 of 49 Korean dramas and 2 of 15 hidden gems.
- **Recent Korean dramas are refused, not missing.** 21 of the 49 fail the shelf rule ([TIERS.md](../TIERS.md)): under 200 TMDB votes and no usable rating. The plan refuses 299 Korean dramas and 155 iQIYI shows for the same reason.
- **Philippine films cannot come from TMDB.** 143 were refused for lack of evidence. They need `ingest:wikidata --mode ph`, `ingest:evidence` and `enrich:tiers --lead`.
- **More titles do not improve plot twist requests.** TMDB tags 174 films in all with a plot twist or twist ending, 14 of them with 300 votes. We hold most of the films people name, but nothing marks them.
- **8,500 films is about the ceiling.** TMDB has 5,127 films with 1,000 votes. Past the first batches the plan adds films for their audience alone.

## The plan

The pilot of 300 titles is batch 1. The plan after it has 2,090 films and 1,050 shows, which would make 8,502 films and 1,701 shows. Points decide the order, and each title carries its reasons: audience 1 to 3, missing franchise part 3, recommended by name 3, most watched on Netflix 3, streaming original 2, Korean, Filipino or anime 2, other languages 1, requested themes 1 or 2, streaming in the Philippines 1, recent 1.

| Batch        | Titles | What it is                                                             | Advice                               |
| ------------ | ------ | ---------------------------------------------------------------------- | ------------------------------------ |
| 1, the pilot | 300    | Every franchise gap that qualifies, and a share of each service        | Import first, then measure           |
| 2 and 3      | 1,000  | 552 streaming originals, 98 Korean dramas, 165 anime, 665 with a theme | Import                               |
| 4            | 500    | Themed films, international and Korean shows                           | Import                               |
| 5 to 8       | 1,640  | Mostly films known only by their audience                              | Decide after the first four are live |

Plan again after each batch: a new film can reveal a franchise whose other parts are missing. Upcoming titles are listed in `upcoming.csv` but not offered, since without an audience they would only reach search. `enrich:discover` and `enrich:shows` bring them in weekly.

## What it costs

All 3,440 titles were imported into an in-memory Postgres, with random vectors in place of embeddings: no error, no identity conflict, every one in tier A.

| Resource      | Pilot and all batches                                                         | Limit                             |
| ------------- | ----------------------------------------------------------------------------- | --------------------------------- |
| Storage       | 45 MB measured (11 KB a film, 17 KB a show), up to 80 MB with working space   | 1 GB; a branch now holds 154 MB   |
| Neon transfer | About 30 MB a batch, 0.5 GB for all of them in development and production     | 5 GB a month                      |
| Neon compute  | Estimated under 1 hour a batch                                                | 100 hours a month                 |
| TMDB requests | One a title and one a new collection                                          | About 50 a second, no daily limit |
| Workers AI    | At most 1 neuron a title, 3,440 in all                                        | Our 5,000 a day                   |
| YouTube       | 30 searches a day: about four months until every new title has been looked up | Our 30 a day                      |
| Artwork       | Addresses only. A poster is fetched when someone opens it                     | 1,000 fetches a day               |

Transfer is an estimate: 3 KB a title as measured, the 10 MB the embedding job reads from the whole catalog each time, and two report snapshots. Not measured: search and Ask response times with half as many titles again. Run the search and Ask benchmarks after the pilot.

## Spoilers

Themes decide what Ask finds and are not shown. A keyword can appear as the reason for a pick, so the 9,722 keywords of these titles were read against the filter (`SPOILER` in `ai/retrieve.ts`). It let "hidden identity", "impostor" and "false memory" through, and now holds them back.
