# Which films may be shown

Every film has a tier, decided by rules from stored evidence and never by hand in code. Rules: `src/lib/server/policy/tier.ts` and `lead.ts`. Evidence: `src/lib/server/ingest/evidence.ts`. Applied by `src/lib/server/enrich/tiers.ts`.

## 1. The tiers

| Tier | Meaning                                                        | Where it shows                               |
| ---- | -------------------------------------------------------------- | -------------------------------------------- |
| A    | Positive evidence that the film is not adult content           | Everywhere, subject to the mature rule below |
| B    | No evidence either way                                         | Search, its own page, and franchise pages    |
| C    | Explicit adult content, or a hint of it on a little-known film | Never, search included                       |

**Mature** is a flag on a film: "not adult" is not "for everyone". It is set when nothing vouches for the film's audience, such as a bare `R`, `NR` or no rating. A mature film appears in lists only when something shows it is mainstream (`MAINSTREAM` in `catalog/common.ts`): 25 or more Wikipedia editions, a canon entry, or a TMDB audience of 300 votes or popularity of 15. Otherwise it stays out of lists. There is no viewer setting and no badge.

The system fails closed. No evidence means B, never A, and adult signals are checked before anything that could promote a film.

## 2. Rules, in order (`classifyFilm`)

1. **Explicit adult content gives C**, and nothing outweighs it, canon included: a pornographic, softcore, hardcore or pink film label, an adult-industry award or company, an explicit TMDB keyword ("softcore"), TMDB's adult flag, or a reviewed adult rating.
   **A hint gives C only to a little-known film.** Hints are labels that mainstream films carry too: erotic film or thriller, sex comedy, sexploitation, an adult rating (NC-17, R-18, X, XXX), a TMDB keyword such as "erotic movie". Wikidata calls Deadpool an erotic film and Rebecca an erotic thriller, and Midnight Cowboy was rated X. A film with 25 Wikipedia editions or 200 TMDB votes is known well enough for the next rules to decide (`isWidelyKnown`); awards and popularity do not count here. On a service known for adult drama, a hint is explicit.
2. A canon entry gives A, with that entry's own `mature` flag.
3. A rating we do not recognise gives B, whatever else is true.
4. A when one of these holds: a usable award or nomination, coverage by at least 40 Wikipedia editions, or an allowed rating (G, PG, PG-13, R-13, R-16, SPG, for television TV-Y to TV-14, and Korea's ALL, 7, 12 and 15, stored as `KR-15`).
5. With `--lead`, A and mature when the Wikipedia lead describes an ordinary film (section 4).
6. Everything else is B.

**Which rating.** A film's US rating is used; without one, the Philippine (MTRCB) and then the Korean one (`filmCertification`). A show takes the stricter of the US and Philippine ratings, else the Korean one (`showCertification`). Korea's 18 and 19 are read like a bare `R`. TMDB's users type ratings in, so foreign values are read only when that board gives them. A film's MTRCB `R-18` on TMDB is left out: the board gives it for violence as well as sex, so it neither vouches for a film nor hides it, and each one is reviewed by a person ([the review](research/mtrcb-r18-review.md)).

For shows: `TV-MA` is read like a bare `R` (A when something else vouches for the show, and mature); 200 TMDB votes count as a known show where a film needs 1,000; and a Philippine show on a national free-to-air network is A, because its programmes are classified for broadcast (`isBroadcast`). A service known for adult drama (Vivamax, VMX) lends nothing: a mild rating on its shows and films is ignored, a restrictive one still counts (`usableCert`).

The most restrictive of the known ratings is used, so a conflict can only lower a film. A Wikidata rating list that holds both an adult and a mild rating (some films carry the whole scale) is ignored.

## 3. Evidence (`film_evidence`)

One row per film that was looked up. A film without a row has not been checked, which counts as no evidence. A malformed row promotes nothing.

| Column          | Wikidata                                                                                                                                                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `awards`        | P166 award received                                                                                                                                                                                                                                                                                                                        |
| `nominations`   | P1411 nominated for                                                                                                                                                                                                                                                                                                                        |
| `distributors`  | P750                                                                                                                                                                                                                                                                                                                                       |
| `producers`     | P272                                                                                                                                                                                                                                                                                                                                       |
| `ratings`       | P1657 content rating                                                                                                                                                                                                                                                                                                                       |
| `adult_classes` | P136 genre or P31 instance of, when that class is (a subclass of, `P279*`) one of: pornography Q291, pornographic film Q185529, erotic film Q599558, pink film Q1194365, hardcore Q1777448, softcore Q2000136, sex film Q2275499, sexploitation film Q2292320, erotic thriller Q2439025, sex comedy Q2991560, erotic drama film Q116456830 |

A film with no row has not been checked: it counts as having no evidence (not as safe). A row whose jsonb is malformed is rejected whole (`readEvidence` returns null): it promotes nothing.

**Adult labels.** An award, company or rating whose English label matches the adult-word pattern in `evidence.ts` (`ADULT_LABEL`: sex-, porn, erotic, xxx, AVN, XRCO, XBIZ, hardcore, softcore, adult film/video, Hot d'Or, FANY, pink film, bomba, NC-17, R-18, the brand Vivamax) is an adult signal (for a rating, a hint) and is not counted as an award. It is a fixed word list, not a list of films. An award without an English label cannot be checked and does not count.

Refresh with `pnpm ingest:evidence --stale-days 30`, then `pnpm enrich:tiers --lead`. A new adult signal moves a film to C and is reported as an alert. Leaving C is never automatic: the run lists the films the rules would now clear, a person reviews them, and `pnpm enrich:tiers --lead --release Q1,Q2` lets those out. `data/adult-ratings.json` holds reviewed adult ratings that Wikidata lacks.

## 4. The lead rule (`--lead`)

Most Filipino films in the catalog have no award, rating or genre on Wikidata, so without this rule they would stay in B. A tier B film moves to A, flagged mature, when its English Wikipedia lead:

- is at least 80 characters,
- calls it a film of an ordinary genre in the clause "is a ... film" (drama and romance alone do not count, because adult releases are described that way),
- contains no sexual wording anywhere.

Every other check still comes first. **Running `enrich:tiers` without `--lead` undoes this** and moves the films back to B.

Checked on 2026-12-26: a blind reviewer read 60 promoted films and found 59 ordinary, 1 mature classic and none adult. That bounds adult content in the promoted group at about 5%, with 95% confidence.

## 5. Production companies are not used

`deriveMainstream` can derive a set of trusted companies from our own data. It is off, because the result was not safe enough: it promoted films through Netflix, half of whose films carry a bare `R` or `NR`, while the studios that matter for Philippine cinema did not qualify. Companies with mixed catalogues cannot be told apart from their adult labels with the evidence Wikidata has.

## 6. Reviewed ratings

Six films moved into default discovery from published MTRCB classifications. [Never Not Love You (PG)](https://www.philstar.com/pang-masa/pang-movies/2018/04/02/1801955/marian-dingdong-binisita-ang-sikat-na-portuguese-fashion-designer) · [Miss Granny (PG)](https://www.philstar.com/pilipino-star-ngayon/showbiz/2018/08/25/1845631/granny-nag-victory-party-sinehan-nadadagdagan) · [Sid & Aya (PG)](https://www.philstar.com/pilipino-star-ngayon/showbiz/2018/05/30/1819997/anne-dingdong-pinanghinayangang-20-years-ang-pinalipas) · [The Boy Foretold by the Stars (G)](https://www.philstar.com/pilipino-star-ngayon/showbiz/2020/12/25/2066074/magikland-boy-dumaan-sa-mtrcb-ipapalabas-sa-mga-sinehan/) · [John Denver Trending (PG)](https://www.pep.ph/pepalerts/cabinet-files/john-denver-trending-director-kinuwestiyon-ang-alegasyon-ng-antique-mayor-a734-20190929) · [Cry No Fear (R-16)](https://www.philstar.com/pilipino-star-ngayon/showbiz/2018/06/19/1825787/pokwang-nagwala-sa-punang-binubuhay-ang-dyowang-amerikano)

The browser walkthrough surfaced Kinatay, which had a canon entry and no stored rating evidence. The Philippine premiere reporting cites an MTRCB R-18 classification. That evidence is in [the reviewed ratings data](../data/adult-ratings.json), and `pnpm enrich:tiers` applies the existing adult hold. The six additions and one hold bring the default pool to 125. Twenty-five of the 81 opt-in films are Philippine. Expanding the default pool further requires film-level evidence because awards and studio names do not establish audience suitability. [Philippine premiere and classification](https://www.pep.ph/news/local/4398/celebrities-grace-philippine-premiere-of-kinatay)

## 7. Known limits

- Measured on 2027-01-01: of 68 hidden titles in development, the hint rule cleared 48 mainstream ones and kept 20. The explicit ones had at most 3 Wikipedia editions and 28 TMDB votes. Pink Flamingos is cleared by the rule but stays in C after review, because it shows unsimulated sex.
- An adult film with an award and none of the signals above would be A. None has been seen.
- "International Submission to the Academy Awards" counts as an award, although it is a national selection.
- The sexual word list has not been measured on adult films, because their leads are never fetched.
- Wikidata points a handful of films at the wrong Wikipedia article ("Ang Sugo", "Pop Class"), and one catalog entry is a TV series (Buhawi Jack).

The measurements behind each step are in [history/BUILD-LOG.md](history/BUILD-LOG.md).
