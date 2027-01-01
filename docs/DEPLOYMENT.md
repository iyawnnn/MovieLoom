# Deployment

## Environments

|              | Production                           | Preview                              | Local                   |
| ------------ | ------------------------------------ | ------------------------------------ | ----------------------- |
| Runs from    | `main`                               | any other branch or pull request     | `pnpm dev`              |
| Address      | <https://movieloom.iansebastian.dev> | `movieloom-git-<branch>-…vercel.app` | <http://localhost:5173> |
| Neon branch  | `production`                         | `dev`                                | `dev`                   |
| Who can open | anyone, on the domain                | signed in to Vercel                  | you                     |

**Vercel Authentication** is `all_except_custom_domains`: the owner opened the production domain on 2026-12-27, and previews stay protected. Do not change it either way without asking. TMDB and Trakt have not given permission for this; see the launch gate in [LICENSING.md](LICENSING.md).

| Service    | Name                                                                                                                                                     |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel     | Project `movieloom`, functions in `sin1`                                                                                                                 |
| Neon       | Three branches: `production`, its parent `dev`, and `main`, the parent of `dev`. The app does not use `main`, but the other two descend from it: keep it |
| Google     | OAuth client `MovieLoom` in the Google Cloud project Web Portfolio, consent screen in Testing                                                            |
| Resend     | One sending-only API key, shared by production and preview                                                                                               |
| Cloudflare | Tokens `movieloom-workers-ai` (app) and `movieloom-catalog-dev` (catalog workflow): Workers AI only, one account, no expiry                              |

## Variables

`src/env.ts` declares what the app reads; `.env.example` lists everything. All are server-only: never prefix one with `PUBLIC_` or `VITE_`.

| Variable                                   | Needed by | Vercel               | Notes                                                                |
| ------------------------------------------ | --------- | -------------------- | -------------------------------------------------------------------- |
| `DATABASE_URL`                             | app, jobs | yes, per environment | Required                                                             |
| `ORIGIN`                                   | app       | yes, per environment | Required. The exact address; sign-in and emailed links use it        |
| `BETTER_AUTH_SECRET`                       | app       | yes                  | Required. Changing it signs everyone out                             |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | app       | yes                  | Without both there is no Google button                               |
| `RESEND_API_KEY`, `EMAIL_FROM`             | app       | yes                  | Without both password accounts are off, endpoints included           |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN`            | app, jobs | yes                  | Without them the assistant answers without a model                   |
| `UA_CONTACT`                               | app, jobs | yes                  | A public URL for Wikimedia's User-Agent rule, never a personal email |
| `TMDB_ENABLED`                             | app, jobs | yes                  | Only `true` shows TMDB data                                          |
| `AI_ENABLED`, `AI_*`, `ART_ENABLED`        | app       | optional             | Limits and switches; the defaults are the intended values            |
| `TMDB_READ_TOKEN`                          | jobs      | **never**            | For the jobs only: `.env` and the GitHub environment below           |
| `TRAKT_CLIENT_ID`, `YOUTUBE_API_KEY`       | jobs      | not needed           | Still set there from an earlier design; nothing reads them           |

Set a secret with `vercel env add NAME production` and type the value at the prompt, so it never lands in a file or shell history. A new value applies from the next deployment.

### Keys for the catalog workflow

`.github/workflows/catalog.yml` reads its keys from the GitHub environment `catalog-dev`, which only runs from `main` can use. Pull requests and forks cannot read them, only the step that runs the batch gets them, and the actions it uses are pinned to a commit.

| Secret                          | Reaches                                                                                                           |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                  | Neon branch `dev`, as the role `catalog_jobs`                                                                     |
| `TMDB_READ_TOKEN`               | TMDB, reading only                                                                                                |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN` | Workers AI, for embeddings. Use a token made for this workflow with only the Workers AI permission, not the app's |

`catalog_jobs` can work on the catalog and cannot read accounts, sessions, libraries, history or conversations, or delete a film (`scripts/enrich/job-role.sql`). It also reads the `usage` counters, which hold account ids. To create it, replace its password, or open a table a migration added, run this with the owner's `DATABASE_URL`; it prints no secret:

```sh
node --env-file=.env --import tsx scripts/enrich/job-role.ts --host <host of DATABASE_URL> --environment catalog-dev
```

To stop the workflow from reaching the database, delete the environment's `DATABASE_URL`, or run `alter role catalog_jobs nologin`.

The schedule uses a second environment, `catalog-production`, also for `main` only: the same secrets for the `production` branch, with its own database role password and Workers AI token, plus `YOUTUBE_API_KEY`. It has every secret except `CF_API_TOKEN` (2027-01-02), which the owner creates in Cloudflare with only the Workers AI permission. It has no required reviewer, which would make every scheduled run wait for a click. Setting the repository variable `CATALOG_SCHEDULE` to `on` starts the schedule and needs the owner; deleting the variable stops it.

## Release

1. The pull request is green in CI and its preview looks right.
2. If it adds a migration, apply it to production **before** merging: run `pnpm db:migrate` with `DATABASE_URL` set to the `production` branch for that one command. Migrations are written so the running version keeps working.
3. Merge to `main`. Vercel deploys.
4. Check the deployment is Ready, open the home page, a film, search and Ask while signed in, and look for new runtime errors in Vercel.

## Rollback

| Problem                        | Do                                                                                                                                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A bad release                  | Vercel, project `movieloom`, Instant Rollback to the previous deployment. Then revert the commit                                                                                          |
| Bad data                       | Neon's free plan keeps 6 hours of history: restore `production` to a time within it. For anything older, only a backup branch helps, and none is kept at the moment (see Backup branches) |
| AI, artwork or TMDB misbehaves | `pnpm ops stop ai` or `art` until 00:00 UTC without a deployment, or set `AI_ENABLED`, `ART_ENABLED`, `TMDB_ENABLED` to `false`                                                           |

## Backup branches

Before a release that migrates or rewrites production data, or a production import, branch `production` as `backup-pre-<change>`. It is temporary. Remove it once all of these hold:

1. The release has passed step 4 above, and its data has been checked in production.
2. Nobody would go back to the older data: a rollback would use the previous deployment, not the backup.
3. The backup is not the only copy of anything still needed.

The owner confirms each removal by branch name. Never remove `production`, `dev` or `main`.

## Still closed

The domain is reachable, but these wait for the gate in [LICENSING.md](LICENSING.md) and the owner:

1. Publish the Google consent screen (Audience, In production).
2. If the site should appear in search engines, change `ROBOTS` in `src/lib/seo.ts`.

## Google sign-in

The client must list, for each address that signs in, the origin and `<origin>/api/auth/callback/google`. Registered: the production domain, `http://localhost:4173`, and the preview address in the Preview `ORIGIN`.

- **Previews:** sign-in works only on the address that Preview `ORIGIN` holds, because `ORIGIN` is one fixed value. Other previews show the site signed out.
- Scopes are `openid`, `email` and `profile` only. No billing account is needed; do not add one.
- Google never shows a secret twice. If it is lost, add a new one, update Vercel and `.env`, then disable the old one.

## Email

Password accounts need working email, to confirm an address and to recover a password.

- `EMAIL_FROM` must use a domain verified in Resend (SPF, DKIM and the bounce MX record, plus a DMARC record). A `resend.dev` sender reaches only the Resend account's owner, so the app ignores it in production.
- Leave click and open tracking **off**: tracking rewrites links, and these links are secrets.
- Resend's free plan allows 100 emails a day and 3,000 a month. The app stops itself at 90 a day.
- An email that does not arrive: look at Resend's Emails list. The server logs only a status; `mail not sent 403` means the sender may not write to that address.
