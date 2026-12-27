# Deployment

## Environments

|              | Production                                           | Preview                              | Local                   |
| ------------ | ---------------------------------------------------- | ------------------------------------ | ----------------------- |
| Runs from    | `main`                                               | any other branch or pull request     | `pnpm dev`              |
| Address      | <https://movieloom.iansebastian.dev>                 | `movieloom-git-<branch>-…vercel.app` | <http://localhost:5173> |
| Neon branch  | `production`                                         | `dev`                                | `dev`                   |
| Who can open | Vercel Authentication on everything, domain included | the same                             | you                     |

**Do not relax Vercel Authentication** (`ssoProtection: all`) before the launch gate in [LICENSING.md](LICENSING.md) is met and the owner says so.

| Service    | Name                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------- |
| Vercel     | Project `movieloom`, functions in `sin1`                                                        |
| Vercel     | Project `movieloom-legacy`: version 1, kept for rollback at `movie-loom.vercel.app`             |
| Neon       | Branches `production`, `dev`, `backup-pre-cutover` (2026-12-27). `main` and `preview` are empty |
| Google     | OAuth client `MovieLoom` in the Google Cloud project Web Portfolio, consent screen in Testing   |
| Resend     | One sending-only API key, shared by production and preview                                      |
| Cloudflare | Token `movieloom-workers-ai`: Workers AI only, one account, no expiry                           |

`movieloom-legacy` is connected to this repository too. `ignoreCommand` in `vercel.json` skips its builds by project id, so a merge can never replace version 1. `pnpm check:vercel-ignore` tests that. Cancelled deployments in that project are expected.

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
| `TMDB_READ_TOKEN`                          | jobs      | **never**            | The TMDB token stays on the machine that runs the jobs               |
| `TRAKT_CLIENT_ID`, `YOUTUBE_API_KEY`       | jobs      | not needed           | Still set there from an earlier design; nothing reads them           |

Set a secret with `vercel env add NAME production` and type the value at the prompt, so it never lands in a file or shell history. A new value applies from the next deployment.

## Release

1. The pull request is green in CI and its preview looks right.
2. If it adds a migration, apply it to production **before** merging: run `pnpm db:migrate` with `DATABASE_URL` set to the `production` branch for that one command. Migrations are written so the running version keeps working.
3. Merge to `main`. Vercel deploys.
4. Check the deployment is Ready, open the home page, a film, search and Ask while signed in, and look for new runtime errors in Vercel.

## Rollback

| Problem                        | Do                                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| A bad release                  | Vercel, project `movieloom`, Instant Rollback to the previous deployment. Then revert the commit                                |
| Bad data                       | `backup-pre-cutover` holds the data of 2026-12-27; Neon's free plan keeps 6 hours of history. Take a branch before risky work   |
| Return to version 1            | Move the domain from `movieloom` to `movieloom-legacy`. Its deployment (tag `v1-final`) does not use this database              |
| AI, artwork or TMDB misbehaves | `pnpm ops stop ai` or `art` until 00:00 UTC without a deployment, or set `AI_ENABLED`, `ART_ENABLED`, `TMDB_ENABLED` to `false` |

Until version 1 is retired, do not delete `movieloom-legacy` or `v1-final`, and do not rotate the TMDB key: version 1 uses it.

## Opening to the public

Only when every gate in [LICENSING.md](LICENSING.md) is met and the owner approves:

1. Publish the Google consent screen (Audience, In production).
2. Set Vercel Authentication to `all_except_custom_domains`.
3. If the site should appear in search engines, change `ROBOTS` in `src/lib/seo.ts`.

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
