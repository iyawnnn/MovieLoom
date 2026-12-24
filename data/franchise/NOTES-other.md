# Research notes: international and Filipino franchise files

Verified 2026-12-25. Files: star-wars, fast-and-furious, james-bond, harry-potter, lord-of-the-rings, dc-films, philippine-franchises (all in this folder).

## Method

- Wikidata API (`wbgetentities`, `wbsearchentities`) and the SPARQL endpoint, serial requests, descriptive User-Agent. Every QID in the files was re-read from the API and its label, year and (where an exact day exists) day were compared with the entry. Deprecated-rank release dates were ignored.
- `releaseDate` is the earliest non-deprecated, day-precision `P577` value on Wikidata for any country, or null. It can sit a few days before the main premiere (Rogue One, Hobbs & Shaw, Wizarding films). Where Wikidata held only a year, the date is null.
- Wikipedia pages were read through a summarising fetch tool, so exact dates from those summaries were used only where Wikidata agreed or where noted.
- Group `kind` values: `saga` (Skywalker Saga), `phase` (Bond actor eras), otherwise `franchise`. Continuity `canon` is documented per file in `orderNote`. These are not in the enum list in docs/FRANCHISE-DATA.md; the importer should accept them or map them.

## Sources

| File                  | URL                                                                                                                                                                                                                                                            | Publisher          | Supported                                                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| star-wars             | https://www.starwars.com/news/star-wars-movies-and-series-guide                                                                                                                                                                                                | Lucasfilm / Disney | Whole file: official chronological list (28 items), official release list, notes on Andor/Rebels, Resistance, Tales anthologies |
| star-wars             | https://www.disneyplus.com/explore/articles/star-wars-movies-in-order                                                                                                                                                                                          | Disney+            | Cross-check: nine Skywalker Saga films in story order                                                                           |
| all                   | https://www.wikidata.org/wiki/Special:EntityData (via API), series items Q462, Q22092344, Q1576873, Q2484680, Q26451486, Q216930, Q27922181, Q190214, Q74331, Q18281265, Q116545465, Q12859908, Q18914861, Q2158362, Q19891830, Q6751076, Q17051172, Q15136076 | Wikidata (CC0)     | QIDs, years, release dates, series membership                                                                                   |
| fast-and-furious      | https://en.wikipedia.org/wiki/Fast_%26_Furious                                                                                                                                                                                                                 | Wikipedia          | "Set before / continues from" statements for Tokyo Drift; F9 and Fast X gaps                                                    |
| fast-and-furious      | https://www.thewrap.com/creative-content/movies/fast-forever-release-date-universal-fast-and-furious-11/                                                                                                                                                       | TheWrap            | Fast Forever title, 17 Mar 2028, Universal                                                                                      |
| james-bond            | https://en.wikipedia.org/wiki/List_of_James_Bond_films                                                                                                                                                                                                         | Wikipedia          | Titles, actors, Eon vs non-Eon, reboot and Spectre/No Time to Die link                                                          |
| harry-potter          | https://en.wikipedia.org/wiki/Harry_Potter_(film_series), https://en.wikipedia.org/wiki/Fantastic_Beasts_(film_series)                                                                                                                                         | Wikipedia          | School-year story span; Fantastic Beasts as prequel set from 1926                                                               |
| lord-of-the-rings     | https://en.wikipedia.org/wiki/The_Hobbit_(film_series), .../The_Lord_of_the_Rings:_The_War_of_the_Rohirrim, .../The_Lord_of_the_Rings:_The_Hunt_for_Gollum                                                                                                     | Wikipedia          | Prequel relationships, ~60 years / ~200 years, Hunt for Gollum date and setting                                                 |
| dc-films              | https://en.wikipedia.org/wiki/DC_Universe_(franchise), .../Batman_in_film, .../The_Batman_Part_II, .../Superman_(franchise)                                                                                                                                    | Wikipedia          | DCU slate, DCEU as soft-rebooted, Elseworlds, Batman series as separate reboots                                                 |
| philippine-franchises | Wikipedia: Shake,_Rattle_%26_Roll_(film_series), Mano_Po, Enteng_Kabisote, Kimmy_Dora, A_Very_Special_Love, Feng_Shui_(2004_film), Mano_Po_2:_My_Home (search summary only), Darna, Pedro_Penduko                                                              | Wikipedia          | Film lists, numbering, sequel/prequel statements                                                                                |

## Unverified or weakly sourced

- No studio page was retrievable for Fast & Furious, Bond (007.com loads its list with JavaScript), Harry Potter, Lord of the Rings or DC. Everything there is `reviewed` at best, never `official`. Only star-wars is `official`.
- Fast & Furious story order comes from Wikipedia statements, not from Universal. Hobbs & Shaw has no story position (no source). Other guides place Tokyo Drift as sixth in story order; this matches the Wikipedia statements, and a retroactive "fifth" counting seen in one guide was not adopted.
- Bond: no story order claimed; the series is not sourced as a single story.
- DC: the DCU slate is from Wikipedia only. Man of Tomorrow (9 Jul 2027) and The Batman: Part II (18 Feb 2028) are marked `upcoming` with their Wikipedia/Wikidata dates and could move. Superman Returns' relation to the Reeve films is not stated in any source I read.
- Lord of the Rings: The Hunt for Gollum (17 Dec 2027): date from Wikipedia; Wikidata also lists it.
- Philippine files: almost every release date is null (Wikidata has years only). Wikipedia is the only reference for franchise membership, so nothing is `official`.

## Conflicts between sources

- No Time to Die: Wikidata holds deprecated 2019/2020 planned dates; the first normal-rank date (2021-09-28) was used.
- Rogue One: an earlier read of the item gave 2016-12-10 (deprecated claim); the non-deprecated earliest, 2016-12-13, is in the file.
- Zack Snyder's Justice League: Wikipedia says it does not share DCEU continuity, and Wikidata does not list it in the DCEU series. Marked `uncertain`.
- Blue Beetle: Wikidata lists it in the DCEU; Wikipedia's DC Universe article says it stands apart. Marked `uncertain`.
- Shake, Rattle & Roll VI: Wikipedia says 1997; the Wikidata item Q7462581 says 1994. QID omitted; list order is unaffected.
- Mano Po 2: My Home: it is a 2003 film; Wikidata item Q28197102 ("Mano Po 2") is dated 2004-12-25. QID omitted.
- Enteng Kabisote 10 and the Abangers: Wikidata 2016-12-25 versus a Wikipedia read that said 30 Nov 2016. Marked `uncertain`.
- Okay Ka, Fairy Ko! Part 2 has a duplicate Wikidata item (Q123537685).

## QIDs not verified / left null

- Shake, Rattle & Roll VI (candidate Q7462581, date mismatch), Mano Po 2: My Home (candidate Q28197102, date mismatch).
- Shake, Rattle & Roll Extreme (Q123244802) and Evil Origins (Q136006859) exist with the right title and a year in the description but have no date statement.
- Superman 1978 (Q213053), and every other QID listed in the files, were read back from the API.

## Looked at and left out

- Fantastic Beasts films 4 and 5: Wikipedia says the series is "parked"; no title or date, so omitted.
- Harry Potter HBO TV series: no title or year found in the sources read; a Wikidata item exists (Q117662601) but was not verified.
- Bond: a 1954 TV Casino Royale (Q594402) sits in the Wikidata series but is not a theatrical Bond film and is omitted. No next-Bond film title or date was found, so none is listed.
- Fast & Furious TV and shorts (Spy Racers, Los Bandoleros etc.): not researched.
- Star Wars: Holiday Special, Ewok films, Legends material: not in the official canon guide, omitted. TV series are included because the official guide lists them.
- DC TV (Creature Commandos, Peacemaker, Lanterns) omitted; DCU "Dynamic Duo" animated film and untitled slate items have no confirmed date.
- Filipino rejects: **Darna** (Wikipedia lists about 15 separate film incarnations over decades with different leads; it does not call them a series, and Wikidata has no series item), **Pedro Penduko** (6 films across decades by different leads, described as separate adaptations; Wikidata items are not linked as a series), **Bio-Woman** (no Wikidata item or series found), **Ang Probinsyano** film tie-ins (nothing sourced), **Captain Barbell** (not researched beyond appearing in the Darna table). Feng Shui (2012, Q15905137) is a different film.
