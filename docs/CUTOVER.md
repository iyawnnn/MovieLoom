# Production cutover plan

**Done 2026-12-27, with access still restricted.** `main` is at `20313fa`, `movieloom.iansebastian.dev` serves `movieloom-v2`, and production
uses the Neon branch `production` (its own password). Vercel Authentication stays on `all`, custom domain included, because the TMDB and
Trakt gates in `LICENSING.md` are open. Production shares the Google client "MovieLoom beta" and its consent screen is in Testing.

**To open it to the public**, once the gates are met and the owner says so: publish the Google consent screen, then set Vercel Authentication to
`all_except_custom_domains` (step 6). Local work and the preview stay on `dev`, which no longer shares data with production: apply new
migrations to `production` as well before releasing code that needs them.

Sections 1 to 3 are the plan as it was written before the cutover.

## 1. Where things are

|           | Now                                                                                                                                  | At cutover                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| Live site | Vercel `movie-loom`, `dpl_BxS82HXVELp2pxV1rN9Y7wuBqFRT`, commit `0b2247f` (tag `v1-final`)                                           | Kept, untouched                            |
| New site  | Vercel `movieloom-v2`, preview of branch `v2`, Vercel Authentication on every deployment                                             | Production from `main`                     |
| Database  | Neon `dev` holds all v2 data (17 of 17 migrations). Localhost and the preview both use it. `main` and `preview` are empty: no tables | New branch `production`, copied from `dev` |

The preview must be on `dev`: it shows the catalog, and no other branch has one. So testing on the preview changes the real accounts' data until production has its own branch.

`main` in Git is an ancestor of `v2`, so the merge is a fast-forward.

## 2. Production settings on `movieloom-v2`

| Variable                                                            | Production today           | Needed                                                                                                                                                                |
| ------------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                      | set, value not readable    | replace with the `production` branch                                                                                                                                  |
| `ORIGIN`                                                            | set, value not readable    | set to `https://movieloom.iansebastian.dev`                                                                                                                           |
| `BETTER_AUTH_SECRET`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `UA_CONTACT` | set                        | keep. `CF_API_TOKEN` was replaced on 2026-12-27 by `movieloom-workers-ai`: Workers AI only, this account only, no expiry; the same one is used locally and in preview |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                          | **missing**                | a separate production client                                                                                                                                          |
| `RESEND_API_KEY`, `EMAIL_FROM`                                      | **missing**                | without both, password accounts are off                                                                                                                               |
| `TMDB_ENABLED`                                                      | **missing**, so off        | `true` only once the TMDB gate is settled                                                                                                                             |
| AI limits, `AI_ENABLED`, `ART_ENABLED`                              | unset                      | defaults are right: 5,000 neurons, 10 and 3 turns a day                                                                                                               |
| `TRAKT_CLIENT_ID`, `YOUTUBE_API_KEY`, `BLOB_PUBLIC_URL`             | set, never read by the app | remove from Vercel                                                                                                                                                    |

## 3. Steps

1. **Recovery point.** Neon: branch `backup-pre-cutover` from `dev`. (Free keeps only 6 hours of history and one manual snapshot.)
2. **Database.** Neon: branch `production` from `dev`. It is a full copy, so nothing is exported, imported or overwritten, and `dev` is not
   touched. Reset its role password, because a branch inherits its parent's. Compare row counts with `dev`. On `production` only, empty
   `session`, `verification` and `rate_limit` (everyone signs in again).
3. **Settings.** Apply section 2 to Production only.
4. **Code.** Fast-forward `main` to `v2` and push. `vercel.json` makes `movie-loom` skip the build: confirm it has no new deployment.
5. **New project.** Set the production branch of `movieloom-v2` to `main`, deploy, and check the pages behind Vercel Authentication.
6. **Protection.** Change Vercel Authentication from `all` to `all_except_custom_domains`, or the public domain would ask for a Vercel login.
7. **Domain.** Move `movieloom.iansebastian.dev` from `movie-loom` to `movieloom-v2`. No DNS change is expected: the CNAME already points at
   Vercel. Expect a short gap.
8. **Verify live.** Pages, artwork, search, Google sign-in, registration and reset with a real inbox, library, Ask, mobile, runtime errors.
9. **Search engines.** `ROBOTS` in `src/lib/seo.ts` stays `noindex` until the owner decides to be listed.

## 4. Rollback

1. Move `movieloom.iansebastian.dev` back to `movie-loom`. Its deployment is still there and does not use the Neon database.
2. Only if needed: Vercel instant rollback on `movieloom-v2`, or point `DATABASE_URL` at `backup-pre-cutover`.

Do not delete `movie-loom`, its deployments or `v1-final`, and do not rotate the TMDB key while v1 may be needed: v1 uses it.
