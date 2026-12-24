# Google and GitHub sign-in: setup for the v2 private beta

MovieLoom signs in with Google and GitHub only (no passwords). A provider's button appears only when both its id and secret are set. You do the steps that need your accounts; the secrets never go in chat, Git or a file I read.

## The address that matters

The private beta runs at the stable branch alias of the `movieloom-v2` Vercel project:

`https://movieloom-v2-git-v2-iyawnnns-projects.vercel.app`

Call it `<BETA>`. It is behind Vercel Authentication (only you can open it). Every deployment of the `v2` branch is reachable at this alias, so one set of OAuth redirect addresses is enough. Do not use the per-deployment addresses; they change on every push and OAuth would reject them.

Callback addresses (Better Auth's fixed paths):

| Provider | Callback                          |
| -------- | --------------------------------- |
| Google   | `<BETA>/api/auth/callback/google` |
| GitHub   | `<BETA>/api/auth/callback/github` |

## Google (about 10 minutes)

1. Open Google Cloud Console, create a project named `MovieLoom` (or reuse one). No billing is needed and none should be enabled.
2. APIs and Services, then OAuth consent screen (Google Auth Platform):
   - User type **External**, app name `MovieLoom (beta)`, your email as support and developer contact.
   - Scopes: only `openid`, `email`, `profile` (these are non-sensitive and need no Google verification).
   - Publishing status **Testing**; under Test users add the Google accounts that will try the beta (you, and any testers; the limit is 100).
3. Credentials, Create credentials, OAuth client ID, type **Web application**, name `MovieLoom beta`:
   - Authorized JavaScript origins: `<BETA>` and `http://localhost:4173`
   - Authorized redirect URIs: `<BETA>/api/auth/callback/google` and `http://localhost:4173/api/auth/callback/google`
4. Copy the Client ID and the Client secret.

## GitHub (about 5 minutes)

GitHub OAuth apps allow exactly one callback address, so this app is for the beta alias.

1. GitHub, Settings, Developer settings, OAuth Apps, New OAuth App.
2. Application name `MovieLoom (beta)`; Homepage URL `<BETA>`; Authorization callback URL `<BETA>/api/auth/callback/github`. Leave device flow off.
3. Register, then Generate a new client secret. Copy the Client ID and the secret (the secret is shown once).

## Giving the secrets to the app, safely

1. Open `C:\CodeProjects\MovieLoom\.env` (it is gitignored) and fill in the four lines: `GOOGLE_CLIENT_ID=`, `GOOGLE_CLIENT_SECRET=`, `GITHUB_CLIENT_ID=`, `GITHUB_CLIENT_SECRET=`. Do not paste them into chat.
2. Tell me "secrets are in .env". I will push them to the Vercel Preview scope as sensitive variables through standard input (values never printed), set `ORIGIN` for Preview to `<BETA>`, check key presence by name only, and redeploy.
3. For local testing the same `.env` works when run with `ORIGIN=http://localhost:4173`; GitHub's single callback means local GitHub sign-in needs its own second OAuth app, which I suggest skipping.

## What I will test after that

- Sign-in with Google and with GitHub in a real browser on `<BETA>`, sign-out, and sign-in again.
- A new account starts with an empty library; library actions persist across sessions.
- Same email at the second provider links to the same account only when the provider reports the email as verified (the configured behaviour).
- Account deletion removes the user's rows; the export contains them first.
- A denied consent screen and a cancelled flow show a clean message (no stack trace, no half-created account).

## Hygiene

- Treat the secrets as credentials: rotate them if they ever appear in a log, chat, screenshot or commit.
- Keep Google's app in Testing during the beta. Before public launch it moves to In production (still non-sensitive scopes only), and a separate GitHub OAuth app is created for the production domain.
- Revoke access any time: Google Account, Security, Third-party access; GitHub, Settings, Applications.
