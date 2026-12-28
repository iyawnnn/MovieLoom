# Television research notes (2026-12-27)

Covers the shows added to `mcu`, `dc-films`, `lord-of-the-rings` and `x-men`, the re-check of `star-wars`, and the new files `arrowverse`, `game-of-thrones`, `the-walking-dead`, `breaking-bad` and `star-trek`. Where this note and the two older ones differ, this one is newer: DC shows, X-Men '97 and the Marvel Television series are no longer left out.

## Sources read

| Source                                                                                                                                                        | Publisher      | Supported                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| https://www.starwars.com/news/star-wars-movies-and-series-guide                                                                                               | Lucasfilm      | Both orders, all 28 titles. Unchanged since the last read; it places no single season                                                     |
| https://www.startrek.com/gallery/how-to-watch-every-star-trek-series-and-movie-in-the-right-order                                                             | CBS Studios    | Star Trek story order, Discovery split, Kelvin timeline, Short Treks. Published August 2020. The list is only in the page's embedded data |
| https://en.wikipedia.org/wiki/Marvel_Cinematic_Universe_timeline                                                                                              | Wikipedia      | Disney+ complete timeline, season by season, as of VisionQuest                                                                            |
| https://images.thedirect.com/media/photos/mcutimelineorder_vq.png                                                                                             | The Direct     | Picture of the Disney+ row, October 2026. Cross-check only: show level, no seasons                                                        |
| Wikipedia: MCU Phase Four, Five and Six; Marvel's Netflix, ABC and young adult series; Adventure into Fear; List of MCU television series (Marvel Television) | Wikipedia      | Season dates, phases, standing of the older series                                                                                        |
| Wikipedia: DC Universe (franchise), DC Extended Universe, The Penguin, Arrowverse                                                                             | Wikipedia      | DCU timeline, what carries over, Elseworlds, Arrowverse membership                                                                        |
| Wikipedia: The Rings of Power, X-Men '97, X-Men: The Animated Series                                                                                          | Wikipedia      | Separate continuities, dates                                                                                                              |
| Wikipedia: Game of Thrones, The Walking Dead and Breaking Bad franchise articles, Better Call Saul, El Camino                                                 | Wikipedia      | Membership, dates, settings                                                                                                               |
| Wikipedia: Star Trek, lists of Star Trek series and films, Section 31, Prodigy, Starfleet Academy                                                             | Wikipedia      | Dates, settings of titles newer than the official guide                                                                                   |
| https://www.wikidata.org (wbgetentities)                                                                                                                      | Wikidata (CC0) | Every tv QID, its type and start date, and the QIDs of the new film entries                                                               |

## Not reachable

- marvel.com's timeline article still answers 403. The Disney+ order is therefore read through Wikipedia, and MCU positions stay `reviewed`.
- No Warner Bros., DC Studios, HBO or AMC viewing order was found or read.

## Decisions

- **MCU.** `storyOrder` moved from Wikipedia's diagram to the Disney+ list in the same article, because only the list places every season. The films keep the same order among themselves. I Am Groot moved after Guardians of the Galaxy Vol. 2, Ironheart before Werewolf by Night, and Wonder Man after Thunderbolts*. Brand New Day and Doomsday are not on the Disney+ list; the diagram places them around VisionQuest.
- **MCU, outside the main timeline.** Six entries Disney+ does list now carry its relative order in their own continuity, including two films that had none (Deadpool & Wolverine, First Steps).
- **MCU, Marvel Television.** The ABC, Hulu and Freeform series sit in the existing `multiverse` continuity, with no story position. A third continuity would be more exact, but the franchise page divides a collection by continuity instead of by phase once there are three.
- **I Am Groot** is not split: Disney+ lists its two seasons next to each other.
- **DCU.** The timeline now has a source, so its films and shows have a `storyOrder`. Peacemaker season 1 is filed under the DCEU, season 2 under the DCU.
- **Lanterns** has no position: Wikipedia lists its 2016 and 2026 settings at opposite ends of the DCU timeline.
- **Star Trek.** `official` means StarTrek.com's own guide gives the place. It names Discovery season 3 only; seasons 4 and 5 are kept with it. Section 31 is a television film, stored as `film`.
- **The Walking Dead** has no story order: the shows overlap and the third-party guides found differ.

## Conflicts between sources

- The Punisher season 1: Wikipedia's table puts it after Spider-Man: Homecoming, the picture from The Direct before it. The table was used.
- First Steps: 1964 on Wikipedia's diagram, after Thunderbolts* on Disney+. Deadpool & Wolverine: 2024 on the diagram, after The Marvels on Disney+. Both stay `uncertain`.
- Creature Commandos, Clayface and Lanterns: viewing guides disagree on Clayface and Lanterns. Wikipedia's timeline was used.
- World Beyond: Wikidata gives 2020-04-12, Wikipedia 2020-10-04. Echo, I Am Groot and The Rings of Power differ by one to five days. Wikipedia's dates were used.

## Left out

- Upcoming shows (The People v. Gorilla Grodd, Mister Miracle and others) and future seasons. `upcoming` does not say whether a title is a film or a show, and the page counts it as a film.
- Superman & Lois, Constantine and the 1990 series of The Flash from the Arrowverse. Smallville, Gotham, Titans and other separate DC shows everywhere.
- Spider-Man television, the other 1990s Marvel animated series that share a world with X-Men, Star Wars titles the official guide does not list, Krypto Saves the Day! (not DCU canon), and talk shows, web shorts and documentaries.
