# Marvel franchise research notes (2026-12-25)

Files: `mcu.json`, `avengers.json`, `spider-man.json`, `x-men.json`, `fantastic-four.json`, `deadpool.json`, `guardians-of-the-galaxy.json`.

## Headline limitation

**No entry is marked `official`.** Marvel.com's timeline pages (https://www.marvel.com/articles/movies/mcu-timeline-order-disney-plus and the older "marvel-cinematic-universe-timeline-disney-plus" page) returned HTTP 403 to automated fetches, the Disney+ page redirected (HTTP 307) to a client-rendered page, and a Disney Food Blog guide returned 403. I did not work around the blocks. A Wayback Machine copy of the Marvel.com page was also not read (the fetch was refused by the session's permission check). So the studio's own list was never read directly; all story order is `reviewed` at best (Wikipedia's timeline article, which says it is built from the official timeline book and the Disney+ timeline). To upgrade story order to `official`, someone with browser access should compare `storyOrder` in `mcu.json` against the Marvel.com Disney+ timeline page.

## Sources actually read

| Source                                                                                                                                                                                  | Publisher       | Supported                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| https://en.wikipedia.org/wiki/Marvel_Cinematic_Universe_timeline (wikitext of the Timeline diagram + text)                                                                              | Wikipedia       | MCU story order, Disney+ placements of Loki / What If...? / Werewolf by Night, Sacred Timeline vs outside, Iron Man era conflict |
| https://en.wikipedia.org/wiki/List_of_Marvel_Cinematic_Universe_films                                                                                                                   | Wikipedia       | 39 released films, US release dates, Phase and Saga membership, Spider-Man films owned/distributed by Sony                       |
| https://en.wikipedia.org/wiki/Outline_of_the_Marvel_Cinematic_Universe                                                                                                                  | Wikipedia       | Series, specials, Marvel One-Shots, premiere dates, phase of each series                                                         |
| https://en.wikipedia.org/wiki/Spider-Man_in_film                                                                                                                                        | Wikipedia       | Spider-Man continuities, Beyond the Spider-Verse                                                                                 |
| https://en.wikipedia.org/wiki/Sony%27s_Spider-Man_Universe                                                                                                                              | Wikipedia       | SSU membership and its loose link to other continuities                                                                          |
| https://en.wikipedia.org/wiki/X-Men_(film_series)                                                                                                                                       | Wikipedia       | Fox film list/dates, Timeline section (original vs revised timeline, Logan, Deadpool, New Mutants)                               |
| https://en.wikipedia.org/wiki/Fantastic_Four_in_film                                                                                                                                    | Wikipedia       | Five Fantastic Four films, unreleased 1990s film, Fox vs MCU                                                                     |
| https://www.wikidata.org (wbgetentities, wbsearchentities, SPARQL)                                                                                                                      | Wikimedia (CC0) | All QIDs, US release dates, item types                                                                                           |
| Web search summaries (not fetched pages): trade press on Avengers: Doomsday (opened 2026-12-18), Spider-Man: Brand New Day (2026-07-31), Secret Wars date, Beyond the Spider-Verse date | various         | Confirmed that Doomsday and Brand New Day are released; context for omitted/provisional entries                                  |

## What could not be verified

- Marvel.com / Disney+ timeline (see above). Consequently the exact Disney+ order, including where the Netflix series, Black Widow, Wakanda Forever, Shang-Chi, and Far From Home sit today, is taken from Wikipedia's reading of it.
- Wikipedia's timeline text says the official book places Iron Man in early 2008 and Iron Man 2/Hulk/Thor in early 2010, while the same article's diagram lists Iron Man under 2010. I recorded only the order, not in-universe years. The diagram order was used for `storyOrder`.
- Multi-season series (Daredevil, Jessica Jones, Luke Cage, Iron Fist, Punisher, Loki, What If...?, Daredevil: Born Again, I Am Groot, Your Friendly Neighborhood Spider-Man) are one entry each at the first-season slot; later-season slots are only in `note` where I read them.
- `Deadpool & Wolverine`, `The Fantastic Four: First Steps`, `What If...?`, `Your Friendly Neighborhood Spider-Man`, `Marvel Zombies` are marked `multiverse` with no `storyOrder`: the timeline article marks them as outside the Sacred Timeline, and I did not read a source giving them a slot in the main watch order (Disney+ may well have one).
- `Werewolf by Night` and `Black Panther: Wakanda Forever` story slots are soft (marked `uncertain`).
- `Spider-Man: Across the Spider-Verse`: Wikidata's US date is 2023-06-01 (preview day); I recorded 2023-06-02 and flagged `uncertain`. Please recheck.
- `The Fantastic Four` (unreleased): year is 1992 in the intro of the source article and 1994 in its section title and in Wikidata; recorded as 1994, `uncertain`, `releaseDate: null`.
- `Spider-Man: Beyond the Spider-Verse`: reported 2027-06-18 (Wikidata, Wikipedia, trade reports), but the date has moved several times. Provisional; `uncertain`.
- Wikidata TV items carry start time (P580) rather than publication date; year matched for all checked. `Wonder Man` (Q114779504) has start years 2025 and 2026; the premiere used is 2026-01-27 (Wikipedia).
- Release dates are US theatrical dates from Wikipedia/Wikidata; I did not check the studios' own press pages.

## Conflicts between sources

- Disney+ initial order (Oct 2020) vs. later changes: Black Panther and Black Widow, Shang-Chi, Thor: Love and Thunder, and Far From Home placements were adjusted over time (per the Wikipedia article). The file follows the current diagram, not the 2020 list.
- Wakanda Forever: diagram puts it after Moon Knight; a producer quoted in the same article calls it roughly concurrent with Love and Thunder and Quantumania. Recorded diagram order, `uncertain`.
- `Deadpool & Wolverine` is placed in the 2024 row of the diagram but flagged as outside the Sacred Timeline; the text says it follows Loki season 2.
- X-Men: Wikipedia's Timeline section lists the original timeline in a loose order (Origins, First Class, X-Men, X2, The Last Stand, The Wolverine, Days of Future Past) while the settings jump around, so no original-timeline `storyOrder` is given. Logan: cast and director disagree on its timeline. Deadpool 2 cameos hint at the revised timeline; kept `unplaced`.
- Days of Future Past is filed under `original-timeline` because the source ends that timeline with it; the note says it starts the revised one.

## Deliberately omitted

- `Avengers: Secret Wars` (2027-12-17) and Phase Seven items (X-Men, Ghost Rider, Black Panther III): only Wikipedia and trade press were read; no Marvel/Disney page was read. Not listed as `upcoming`. (Trade press reports Secret Wars still dated 2027-12-17 as of late 2026.)
- ABC series (Agents of S.H.I.E.L.D., Agent Carter series, Inhumans), Hulu/Freeform series, Team Thor shorts, X-Men '97, Marvel Studios: Assembled: not on the Wikipedia-described Disney+ timeline.
- Raimi/Webb-era TV films and animated TV series for Spider-Man; Spider-Noir (series).
- `Once Upon a Deadpool` (re-edit) and cameo appearances in other MCU films.

## QIDs

All 121 entry QIDs were fetched from the Wikidata API and the label matched the title; the item's release/start year matched the entry year except as listed above (earlier announcement dates on a few items, e.g. The Avengers, Far From Home, Multiverse of Madness, Love and Thunder, were ignored because the first-release date and the item description both match). No QID was guessed. QIDs you may want to re-check: none unresolved; unverifiable QIDs: none. Franchise-level QIDs used: Q642878 (MCU), Q20021634 (Avengers), Q29226413 (Guardians), Q29559108 (Deadpool), Q2006869 (X-Men), Q3745432 (Fantastic Four in film), Q2307877 (Spider-Man in film); the labels match but they were taken from search/pageprops, so treat them as lower-stakes.

## Links

`mcu.json` links `avengers` and `guardians-of-the-galaxy` as children. `spider-man`, `x-men`, `fantastic-four`, `deadpool` overlap with the MCU through individual entries only (each MCU entry there says "see mcu.json"). `x-men.json` links `deadpool`.
