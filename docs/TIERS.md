# Discovery tiers and the evidence behind them

Written 2026-12-24 (branch `v2`). Code: `src/lib/server/policy/tier.ts` (rules), `src/lib/server/ingest/evidence.ts` (Wikidata evidence), `src/lib/server/enrich/tiers.ts` (applies the rules), entry points `scripts/ingest/evidence.ts` and `pnpm enrich:tiers` (`--dry-run` available).

## 1. What the tiers mean

| Tier               | Meaning                                                                                                                                                                                                                                                                                | Where it shows                                        |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| A                  | We hold positive evidence that the film is not adult content                                                                                                                                                                                                                           | shelves, For you, similar, the AI companion           |
| B                  | Nothing we can vouch for, nothing against it either                                                                                                                                                                                                                                    | search and direct link only                           |
| C                  | An adult signal from any source                                                                                                                                                                                                                                                        | never shown, not even in search                       |
| mature (flag on A) | A is "not adult", not "for everyone": canon films the owner marks mature, and any non-canon film promoted without a recognised all-ages rating (a bare `R`, `NR`, or no rating at all). A real rating from any source (G, PG, PG-13, R-13, R-16, SPG) vouches; `NR` never outweighs it | hidden by default, shown only when the viewer opts in |

Fail closed: no evidence means B, never A. Adult is checked first, before canon, awards, ratings and companies.

## 2. Rules, in order (`classifyFilm`)

1. **Adult signal gives C**: an adult rating (NC-17, R-18, X, XXX), an adult genre label, or any `adultSignals` entry from the evidence table. Beats canon.
2. Canon gives A (with the canon row's own `mature` flag).
3. A rating we do not recognise gives B, whatever else is true.
4. Otherwise A when one of: at least one usable award or nomination; **notability** (covered by at least `NOTABLE_SITELINKS` = 40 Wikipedia language editions, from `films.src.sitelinks`, a measured fact and not a title list); an allowed rating (G, PG, PG-13, R-13, R-16, SPG); a company from the derived mainstream set (off, see section 5). A company alone never promotes a film rated bare `R` or `NR`.
5. Everything else is B.

The rating used is the most restrictive of the Trakt pointer (`films.src.cert`, policy evidence only, never text) and the Wikidata ratings (`worstCert`): adult, then unrecognised, then `R`, then other bare ratings, then allowed. A conflict can therefore only lower a film, never raise it.

## 3. Evidence stored (`film_evidence`, migration `0003_film_evidence`)

One row per film that was looked up (QID films only; no new films are ever added). Each list holds at most 40 `{id, label}` pairs (Wikidata QID and English label), plus `fetched_at`. About 370 kB for 1,654 films.

| Column          | Wikidata                                                                                                                                                                                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `awards`        | P166 award received                                                                                                                                                                                                                                                                                                                        |
| `nominations`   | P1411 nominated for                                                                                                                                                                                                                                                                                                                        |
| `distributors`  | P750                                                                                                                                                                                                                                                                                                                                       |
| `producers`     | P272                                                                                                                                                                                                                                                                                                                                       |
| `ratings`       | P1657 content rating                                                                                                                                                                                                                                                                                                                       |
| `adult_classes` | P136 genre or P31 instance of, when that class is (a subclass of, `P279*`) one of: pornography Q291, pornographic film Q185529, erotic film Q599558, pink film Q1194365, hardcore Q1777448, softcore Q2000136, sex film Q2275499, sexploitation film Q2292320, erotic thriller Q2439025, sex comedy Q2991560, erotic drama film Q116456830 |

A film with no row has not been checked: it counts as having no evidence (not as safe). A row whose jsonb is malformed is rejected whole (`readEvidence` returns null): it promotes nothing.

**Adult labels.** An award, company or rating whose English label matches the adult-word pattern in `evidence.ts` (`ADULT_LABEL`: sex-, porn, erotic, xxx, AVN, XRCO, XBIZ, hardcore, softcore, adult film/video, Hot d'Or, FANY, pink film, bomba, NC-17, R-18, the brand Vivamax) is an adult signal and is not counted as an award. The pattern is deliberately broad: a false positive only keeps a film in B or C. It is a fixed word list, not a list of films. An award without an English label cannot be checked and does not count.

**Refreshing.** `scripts/ingest/evidence.ts` (add the `ingest:evidence` script line to package.json, same form as `ingest:canon`) looks up films that have no row yet; `--stale-days N` refreshes older rows. Serial, contact User-Agent (`UA_CONTACT`), the shared 150/min limiter, batches of at most 100 QIDs in one `VALUES` list, a hard `--max-queries` ceiling per run, a halved retry when WDQS answers HTTP 500. Each run writes a `job_runs` row (`ingest:evidence`). Wikidata data is CC0.

## 4. What it changed on the dev database (2026-12-24)

|                                       | Before | After           |
| ------------------------------------- | ------ | --------------- |
| Tier A                                | 121    | 202             |
| Tier B                                | 1,522  | 1,441           |
| Tier C                                | 11     | 11 (same films) |
| A and visible by default (not mature) | 120    | 120             |
| A and hidden by default (mature)      | 1      | 82              |

81 films moved B to A, all on awards or nominations (none on a company or a rating). None has an all-ages rating, so all 81 are A but hidden by default (opt-in): the default pool did not grow, the opt-in pool did (121 to 202). `docs/TIER-REVIEW.md` lists the 82 hidden films for owner review; adding a canon row with `mature = false` is the way to show one by default. 0 films moved A to C, 0 A to B. Benchmark PH: 78 to 80 in A; INTL: 30 to 86.

Why the rest of B stays B (1,441, of which 1,419 are Philippine): they are mostly stubs. 839 of the 1,522 had no genre, 313 had no year, Wikidata holds no award for them, and only 60 films have a Wikidata rating. This is genuine absence of evidence, not a data gap we can close with more queries.

## 5. Companies are not used (decision for the owner)

`deriveMainstream` derives a clean company set from our own data: a company qualifies when at least 4 of its films are vouched by something else (canon, an award, an allowed rating), at least half of all its films in the catalog are vouched, none of its films shows an adult signal, and its label is readable. The input contains no company evidence, so it cannot feed itself. It is wired behind `assignTiers(db, { companies: true })` and is **off** because the result is not safe enough:

- At the safe thresholds it admits about 16 companies (international studios and Netflix) and promotes about 10 more films, some only through Netflix. Half of Netflix's films in the catalog are bare `R`/`NR`.
- The companies that would matter for Philippine cinema do not qualify, correctly: Star Cinema (35 of 218 vouched), GMA Pictures (5 of 38), Regal (2 of 103), VIVA Films (5 of 69), ABS-CBN (1 of 32). Lowering the share to admit Star Cinema (about 0.15) also admits others and adds about 160 films, chosen by where the line falls, not by evidence. Studios with mixed catalogues (VIVA, Regal) cannot be separated from their adult arms with the signals Wikidata gives us.
- The lab's own list left VIVA out for the same reason. No studio name is hardcoded here.

An explicit film rating is stronger evidence than a studio name. The canon importer accepts Philippine Entertainment Portal and Philstar for specific MTRCB ratings that already qualify under the policy.

## 6. CP-13 rating review

Six films moved into default discovery from published MTRCB classifications. [Never Not Love You (PG)](https://www.philstar.com/pang-masa/pang-movies/2018/04/02/1801955/marian-dingdong-binisita-ang-sikat-na-portuguese-fashion-designer) · [Miss Granny (PG)](https://www.philstar.com/pilipino-star-ngayon/showbiz/2018/08/25/1845631/granny-nag-victory-party-sinehan-nadadagdagan) · [Sid & Aya (PG)](https://www.philstar.com/pilipino-star-ngayon/showbiz/2018/05/30/1819997/anne-dingdong-pinanghinayangang-20-years-ang-pinalipas) · [The Boy Foretold by the Stars (G)](https://www.philstar.com/pilipino-star-ngayon/showbiz/2020/12/25/2066074/magikland-boy-dumaan-sa-mtrcb-ipapalabas-sa-mga-sinehan/) · [John Denver Trending (PG)](https://www.pep.ph/pepalerts/cabinet-files/john-denver-trending-director-kinuwestiyon-ang-alegasyon-ng-antique-mayor-a734-20190929) · [Cry No Fear (R-16)](https://www.philstar.com/pilipino-star-ngayon/showbiz/2018/06/19/1825787/pokwang-nagwala-sa-punang-binubuhay-ang-dyowang-amerikano)

The browser walkthrough surfaced Kinatay, which had a canon entry and no stored rating evidence. The Philippine premiere reporting cites an MTRCB R-18 classification. That evidence is in [the reviewed ratings data](../data/adult-ratings.json), and `pnpm enrich:tiers` applies the existing adult hold. The six additions and one hold bring the default pool to 125. Twenty-five of the 81 opt-in films are Philippine. Expanding the default pool further requires film-level evidence because awards and studio names do not establish audience suitability. [Philippine premiere and classification](https://www.pep.ph/news/local/4398/celebrities-grace-philippine-premiere-of-kinatay)

## 6a. Notability and the bulk international load (2026-12-24)

The catalog held about 1,650 films, almost all Philippine, plus a fixed benchmark list, so ordinary requests ("movies like a famous thriller") found nothing. Two additions:

- `pnpm ingest:wikidata -- --mode intl --min-links 30` loads every film covered by at least 30 Wikipedia editions (about 4,100), most documented first. No title list exists anywhere; the bar is a count. Films whose own genre label is adult are dropped as they are read (`skipAdultGenres`) and every film still goes through `ingest:evidence` and `enrich:tiers` before it can be shown.
- `--mode refresh` backfills `sitelinks` on rows loaded before the field existed.

A film with 40 or more editions is **A with `mature = true`** unless an allowed rating or canon row already clears it: widely documented is evidence of notability, not of suitability for all ages. It is recommendable to viewers who turned on "Show mature films" and never reaches the default shelves on notability alone. Adult signals and unrecognised ratings still win over it (rules 1 and 3). The companion tells a viewer how many close matches it hid and how to include them.

## 7. Known limits

- An adult film with no Wikidata genre, rating or award label and no award is simply B, never A. A film that wins an award and is adult but carries none of the signals above would be A. Not seen in the data, but not impossible; the hand review in the PR notes lists what to look at.
- `NR` (unrated) films promoted by an award are flagged mature (hidden by default), because nothing vouches that they suit every viewer.
- "International Submission to the Academy Awards" counts as an award (65 films carry it, 14 of the 81 promotions rest only on it). It is a national selection, not a win.
- Evidence is a snapshot. Re-run `ingest:evidence --stale-days 30` then `pnpm enrich:tiers`; a new adult signal moves a film to C and is reported as an A to C alert.

## 7. Search shows Mature films (2026-12-25)

Search is explicit intent: a viewer who types a film's title, a person or a franchise wants that film. Before this change a Mature film could not be found by its exact title unless the viewer had first found and switched on the Mature setting (the baseline benchmark found Parasite, Shutter Island, Memento and 15 other exact titles unreachable). Search now returns Mature films, marked with the Mature badge. Tier C (adult) is still never returned, by search or by any other route. Shelves, browse, "for you" and recommendations are unchanged: Mature films appear there only after the viewer opts in.

## 8. Lead-reviewed unrated films join the Mature opt-in pool (2026-12-26)

**Why B was empty for the companion.** Tier B is "no evidence either way", and B reaches search and direct links only. 2,149 films sat there, 1,415 of them Philippine, almost all with an evidence row (they were checked) but no award, rating or genre label. 75 of 77 Filipino horror films were in B, so a viewer asking the companion for Filipino horror, with Mature switched on, still got almost none.

**Rule (`policy/lead.ts`, `classifyFilm`, `pnpm enrich:tiers --lead`).** A tier B film whose English Wikipedia lead (a) is at least 80 characters, (b) calls it a film of an ordinary genre in the clause after "is a ..." (horror, thriller, comedy, action, fantasy, animation, documentary, crime, war, musical, adventure, mystery, western, biography, science fiction, sports) and (c) contains no sexual wording anywhere (erotic, sex comedy, softcore, nudity, sensual, seduc-, Vivamax and similar) becomes **tier A with `mature = true`**: shown only to a viewer who switched on Mature, never on default shelves. Everything that already protected a film still applies first: an adult label, adult signal or adult rating gives C; an unrecognised rating stays B. Pure "drama" and "romance" do not clear, because low-detail adult releases are described exactly that way. Without `--lead` nothing changes; running `enrich:tiers` without it again moves these films back to B.

**Bare R.** A film with only a bare `R` or `NR` rating is treated like an unrated one: awards and notability already do the same, and an R-rated film is what the opt-in pool is for. An unrecognised rating stays B. The sexual word list was widened after the security review (sexual, sex, soft-core, x-rated, adult entertainment, bold film, naked; hyphens are read as spaces) and the genre is read only from the noun phrase of the description ("is a ... film"), so a genre word in plot text cannot clear a film.

**What it cannot do.** The lead of an adult film is never fetched (tier C films have no `film_text` row), so the recall of the sexual word list on adult films is unmeasured: the lead can add a film to the opt-in pool only after every other check passed, and can never clear a film that has a signal against it. Films without a lead (419 in B) are not promoted.

**Validation (dev catalog, 2026-12-26).** Dry run: 1,229 of 2,149 B films qualify (642 Philippine, 587 other), 0 moves to C, 0 demotions. A blind reviewer (own knowledge plus two web checks, who had not seen the rule) classified a random sample of 60 promoted films (45 Philippine, 15 other, drawn to over-sample the risky slice) and 20 held-back films: promoted 59 ordinary, 1 mature classic (T-Bird at Ako), **0 adult, 0 unsure**; held-back 16 ordinary, 3 legitimately mature, 1 unsure. Rule-of-three upper bound for adult content in the promoted pool: about 5% (point estimate 1 to 2%). The held-back group shows the rule is cautious, not loose.

**Open issues found by the review (data, not policy).** One promoted entry is a TV series (Buhawi Jack) and two entries carry the wrong Wikipedia article (the "Ang Sugo" film has the Felix Manalo article; "Pop Class" has an article about a person). Wikidata sitelink matching puts the wrong lead on a handful of films; a lead check against the title would catch them.
