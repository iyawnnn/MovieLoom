# Permissions and the public launch gate

A working summary of provider terms, read between 2026-12-23 and 2026-12-27. **Not legal advice.** Running privately and being allowed to open the site to the public are separate questions, and the second is **not settled**.

## Open: TMDB

**TMDB has not given permission for this use.** The owner accepted that risk for a private, non-commercial site.

- The API terms allow free non-commercial use with attribution, but list use with a chatbot or language model as commercial, which needs a written agreement. MovieLoom's assistant is one, and it reads TMDB text and scores.
- The terms were read as a summary, because the page refuses direct download. The general Terms of Use they incorporate were not read. The owner should read both.
- What we do meanwhile: attribution and notice lead `/legal`, data is refreshed within 6 months, nothing trains a model, and `TMDB_ENABLED=false` removes it all ([PROVIDERS.md](PROVIDERS.md)).

## Open: Trakt

Development use is allowed: our own app and up to 16 invited people. **Production access has not been requested.** Trakt requires images to be cached and not loaded from its servers. We cache them at the CDN, and Trakt has not confirmed that this counts, nor who holds the rights to the images. If the answer is no: `delete from images where provider = 'trakt'`, then purge the `art` cache tag. 37 films have no other image.

## Settled or conditional

| Provider                  | Position                                                                                                                                            |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wikidata                  | CC0. Needs a contact User-Agent                                                                                                                     |
| Wikipedia                 | CC BY-SA 4.0. Source and licence are shown with the text                                                                                            |
| YouTube                   | Allowed under the API terms: the privacy policy names YouTube and links Google's; stored ids are revalidated within 30 days; no billing account     |
| Cloudflare Workers AI     | No ban on public use found. Prompts are not kept or used for training, according to its data page. A new agreement applies from 2027-01-15: read it |
| Mistral Small 3.1, BGE-M3 | Apache 2.0 and MIT. Credited on `/legal`                                                                                                            |
| Vercel Hobby              | Personal, non-commercial use only: no ads, donations or paid features                                                                               |
| Neon Free, GitHub, Resend | No restriction found that affects this use                                                                                                          |
| Google sign-in            | Works in Testing with basic scopes. Rules for publishing the consent screen are not yet checked                                                     |

## Launch gate

The owner opened the production domain on 2026-12-27 while the first two conditions were, and still are, unresolved. The TV release of 2026-12-28 adds about 520 shows whose text, ratings and artwork come from TMDB, under the same open condition. Neither is a permission from any provider. The rest of the launch (search engines, publishing Google sign-in) waits for all of these.

| Condition                                                              | State                                                             |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------- |
| TMDB agrees in writing, or the app runs without it                     | **Open**                                                          |
| Trakt grants production access, or the app launches without its images | **Open**                                                          |
| Google consent screen can be published for the audience                | **Open**, owner                                                   |
| Trailer channel list reviewed                                          | **Open**, owner                                                   |
| Privacy policy, terms and credits read by the owner                    | Published 2026-12-27; owner to read                               |
| Cloudflare agreement of 2027-01-15 read                                | **Open**                                                          |
| No adult titles in default discovery                                   | Met 2026-12-27: none in the 100 most popular, none in the catalog |
| The owner approves the public release                                  | Domain opened 2026-12-27; indexing and Google sign-in not given   |

Stop and ask if a provider refuses, a term turns out to be broken, or an adult title appears on a shelf.

## Questions to send (drafts, not sent)

The owner approves the text before anything is sent.

**TMDB**, from the owner's TMDB account. MovieLoom is a free, non-commercial film discovery site: no ads, no payments, no sale of data. An assistant recommends films from our own catalog using a language model.

1. Does showing TMDB metadata, artwork and ratings on catalog pages count as commercial use when the same site has this assistant?
2. The assistant retrieves films using TMDB keywords and scores, and passes a short overview and score to the model. Does that need a commercial agreement, and on what terms?
3. If so, would keeping TMDB data entirely out of prompts, embeddings and ranking be enough?
4. Is a stored copy refreshed within 150 days acceptable?
5. Is the attribution on our credits page enough?
6. Do the general Terms of Use add any restriction for this use?

**Trakt**, in the Q&A category of its GitHub Discussions (`trakt/trakt-api`). We store image addresses, not files. Our server fetches a poster once and serves it from our domain with a 30-day CDN cache, capped at 1,000 fetches a day.

1. Does a CDN edge cache satisfy "cached in your app or server", or must the files sit in storage we control?
2. What is the longest cache time you accept?
3. Who holds the rights to the images, and what attribution do you want beside them?
4. May Trakt images appear next to films an AI assistant chose from our catalog? No Trakt data reaches the model.
5. What do you need for production access?
