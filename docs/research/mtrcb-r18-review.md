# Shelf films the MTRCB rated R-18

Written 2026-12-29. **Owner's decision, 2026-12-29: keep all 17 for now; each is still to be reviewed individually.** Nothing has been changed, and the last column stays a recommendation for that review.

TMDB gives an MTRCB `R-18` for 17 films that are in tier A. The MTRCB uses R-18 for violence, crime and strong themes as well as for sex, so the rating alone does not say a film is adult content. Each one was read individually: TMDB overview, keywords and companies, and the Wikipedia introduction. The films themselves were not watched.

14 of the 17 are flagged mature without mainstream evidence, so they are already left out of lists and are found only by search and on their own pages. The three with a canon entry can appear in lists.

| Film                                         | Year | What it is                                                | Appears in lists | Recommendation |
| -------------------------------------------- | ---- | --------------------------------------------------------- | ---------------- | -------------- |
| Mananabas                                    | 2001 | Action, a secret police unit                              | no               | Keep           |
| Balweg                                       | 1987 | Biography of a rebel priest                               | no               | Keep           |
| Hinukay Ko Na Ang Libingan Mo                | 1991 | Action, from a comic                                      | no               | Keep           |
| Bukas, Babaha ng Dugo                        | 2001 | Action, a framed soldier                                  | no               | Keep           |
| Boy Negro                                    | 1988 | Biography of a criminal                                   | no               | Keep           |
| Bullet                                       | 1999 | Action, witnesses to a murder                             | no               | Keep           |
| Markadong Hudas                              | 1994 | Action, a hired killer                                    | no               | Keep           |
| Pula                                         | 2024 | Police drama by Brillante Mendoza, on Netflix             | no               | Keep           |
| Sa Aking Mga Kamay                           | 1996 | Serial-killer thriller, rated R-16 on its 2017 re-release | no               | Keep           |
| The Maggie de la Riva Story                  | 1994 | Drama of a real rape case and its trial                   | no               | Keep           |
| Zombadings 1: Patayin sa Shokot si Remington | 2011 | Horror comedy, canon entry                                | yes              | Keep           |
| Bliss                                        | 2017 | Psychological thriller by Jerrold Tarog, canon entry      | yes              | Keep           |
| Sabado Nights                                | 1995 | Comedy drama about three roommates                        | no               | Keep           |
| Mister Mo, Lover Ko                          | 1999 | Comedy about couples and sexual frustration               | no               | Keep           |
| Reroute                                      | 2022 | Vivamax thriller, two FAMAS awards                        | no               | Owner decides  |
| Death of a Girlfriend                        | 2021 | Vivamax murder mystery                                    | no               | Owner decides  |
| Scorpio Nights                               | 1985 | Erotic thriller by Peque Gallaga, a canon classic         | yes              | Owner decides  |

The last three are the only ones with a sign of being sold as adult drama: two were made for Vivamax, a service the catalog already treats as adult-led, and Wikipedia calls the third an erotic thriller. Leaving all three as they are is safe for two of them, because they stay out of lists. Scorpio Nights is already marked mature, but its canon entry is what lets it into lists: removing that entry from `data/canon.csv` would take it off the shelves, and an entry in `data/adult-ratings.json` would hide it.

To hide a film, add its id, rating and source link to `data/adult-ratings.json`, then run `pnpm enrich:tiers --lead`.
