# Franchise and universe data

Franchise knowledge is **data with sources**, not code. One JSON file per top-level universe or franchise lives in `data/franchise/<slug>.json`; `pnpm ingest:franchises` validates it and loads it into Postgres. Nothing about a franchise (membership, order, continuity) is written into frontend or server code.

## Rules

1. Every order position, membership and continuity claim names a `source` (an id from the file's `sources` list). No source, no claim: leave the field `null` and set `confidence` to `uncertain`.
2. Prefer, in this order: the studio or rights holder (marvel.com, disneyplus.com, starwars.com, 007.com, wbd/harrypotter sites), Wikidata (CC0), then a reliable reference (Wikipedia list articles, for facts only: titles, dates, order). Never copy prose: `description` and `note` are written in our own words, short, spoiler-free.
3. `release` order comes from verified release dates (Wikidata or the studio). `story` order (chronological in-universe) is only filled when a source states it. Different continuities that cannot be merged into one line get their own `continuity` key.
4. Do not call something part of a universe because it shares a character. Spider-Man films from other studios' continuities are separate continuities. Mark membership in the universe's canon honestly (`canon`).
5. Upcoming entries need a source that states a title and a date or year; otherwise omit them. Use `type: "upcoming"`.
6. Dates: `accessed` and `verifiedOn` are the day you read the source.

## Shape

```json
{
	"slug": "mcu",
	"name": "Marvel Cinematic Universe",
	"kind": "universe",
	"wikidata": "Q642878",
	"description": "One or two plain sentences.",
	"sources": [
		{
			"id": "s1",
			"url": "https://...",
			"publisher": "Marvel",
			"title": "page title",
			"accessed": "2026-12-25"
		}
	],
	"groups": [
		{
			"key": "phase-1",
			"name": "Phase One",
			"kind": "phase",
			"parent": "infinity-saga",
			"source": "s1"
		},
		{
			"key": "infinity-saga",
			"name": "The Infinity Saga",
			"kind": "saga",
			"parent": null,
			"source": "s1"
		}
	],
	"continuities": [
		{
			"key": "main",
			"name": "Main MCU timeline",
			"explanation": "Our words.",
			"source": "s1",
			"canon": true
		}
	],
	"entries": [
		{
			"title": "Iron Man",
			"year": 2008,
			"type": "film",
			"qid": "Q...",
			"releaseDate": "2008-05-02",
			"group": "phase-1",
			"continuity": "main",
			"releaseOrder": 1,
			"storyOrder": 3,
			"releaseSource": "s1",
			"storySource": "s2",
			"confidence": "official",
			"note": "Optional short, spoiler-free viewing note.",
			"verifiedOn": "2026-12-25"
		}
	],
	"links": [{ "child": "avengers", "note": "The Avengers films are part of this universe." }]
}
```

- `type`: `film` (any feature film, animated or not), `tv` (a series, animated or not), `special`, `short`, `upcoming`. "Movies only" keeps `film` entries, "Movies and TV" adds `tv`, "Complete timeline" is everything; a view that would change nothing is not offered.
- `seasons`: for a `tv` entry whose seasons a source places apart, the season numbers this entry covers. Several entries may name one show; it counts once in every total.
- `qid`: the Wikidata item of the film or series when you verified it with the Wikidata API; otherwise `null`. Do not guess a QID.
- `confidence`: `official` (the studio or rights holder states it), `reviewed` (a reliable reference and cross-check), `uncertain` (stated unclearly or disputed; say why in `note`).
- `storyOrder` is a number within a `continuity` (restarts per continuity). `releaseOrder` restarts per file or per group as the source states; say which in a top-level `orderNote`.
- Several files may list the same film (Spider-Man films appear in `spider-man` and, for MCU ones, in `mcu`). Each file is self-contained.
- `links` lets one file declare that another file's franchise is a child collection of it (Avengers inside the MCU). Overlap is allowed.

## Importer behaviour

`tv` entries are matched to catalog shows by `qid`, `film` entries to catalog films by `qid`, else by normalised title and year. Unmatched film entries are listed in an import report; a bounded on-demand import may fetch them from Wikidata (never from Trakt). `special`, `short` and `upcoming` entries, and shows the catalog lacks, stay as rows without a page. Last-verified dates are shown to users.

## Collections from TMDB

The files above cover what needs sources: universes, continuities, story order. Ordinary series come from TMDB's collections and need no file.

- **Discovery.** Each film record names its collection (`belongs_to_collection`, kept as `film_tmdb.extras.collectionId`). `syncCollections` (`src/lib/server/enrich/collections-run.ts`) fetches the collections our films name and nothing else, so TMDB is never copied as a whole.
- **Refresh.** After 45 days, or 7 while a part is new or upcoming. Members are replaced as a set; a collection TMDB removed is removed here. Missing parts with an audience are imported as films, up to a limit per run. It stops on a 429.
- **When.** After `pnpm enrich:tmdb` and `pnpm enrich:discover`, or alone: `pnpm enrich:collections [--max N] [--max-new N] [--search "name"]`. `--search` adds collections found by name. There is no scheduled job: these are run by hand, and the site itself never calls TMDB.
- **Identity.** The key is TMDB's id, also at the end of the address (`/franchises/<name>-<id>`), so a rename breaks no link and two series with one name stay apart.
- **Files win.** A collection whose films all sit in a file is part of that file: hidden if it is the same thing, shown under "Collections inside ..." if it is a part. Reboots stay separate because TMDB keeps them separate; nothing merges continuities.
- **Ranking** (`loadHub`): mostly the votes of the member films, a little current popularity. Files of kind `universe` come first in the order of `featured.ts`. A collection needs two films we may show. Filipino franchises are found by search and are not promoted.
- **Order.** Release order only, from TMDB's dates. An undated future part is left out. No story order: TMDB gives none.
- **Safeguards.** Adult parts are dropped and tier C films never count or show. With `TMDB_ENABLED` off, all of it disappears and the Wikidata series stand in.
