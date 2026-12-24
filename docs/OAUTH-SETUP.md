# Google sign-in: setup for the v2 private beta

MovieLoom signs in with Google only (no passwords). The Google button appears only when both its id and secret are set. You do the steps that need your accounts; the secrets never go in chat, Git or a file I read.

## The address that matters

The private beta runs at the stable branch alias of the `movieloom-v2` Vercel project:

`https://movieloom-v2-git-v2-iyawnnns-projects.vercel.app`

Call it `<BETA>`. Use this stable alias for OAuth and keep Vercel Authentication enabled. Before inviting testers, grant access to specific testers from Vercel's Share dialog and verify that the alias sends a signed-out visitor to Vercel Authentication. [Vercel's preview sharing guide](https://vercel.com/docs/deployments/sharing-deployments)

Callback address (Better Auth's fixed path): `<BETA>/api/auth/callback/google`

## Google (about 10 minutes)

1. Open Google Cloud Console, create a project named `MovieLoom` (or reuse one). No billing is needed and none should be enabled.
2. In Google Auth Platform, set up Branding with `MovieLoom (beta)` and your support and contact email. In Audience choose **External** and keep **Testing**. In Data Access use only `openid`, `email`, and `profile`. Google exempts this scope set from the test-user list requirement, so use Vercel Authentication to enforce invitations. [Google's audience settings](https://support.google.com/cloud/answer/15549945)
3. In Clients create a **Web application** named `MovieLoom beta`. The localhost entries are optional for local Google testing.
   - Authorized JavaScript origins: `<BETA>` and `http://localhost:4173`
   - Authorized redirect URIs: `<BETA>/api/auth/callback/google` and `http://localhost:4173/api/auth/callback/google`
4. Copy the Client ID and the Client secret.

## Current setup (2026-12-24)

The `MovieLoom beta` client lives in the Google Cloud project **Web Portfolio** (`gen-lang-client-0191157185`), not a dedicated project, because the account's project limit blocked creating one. Branding was unconfigured there. Google no longer shows an existing client secret, so a lost secret means adding a new one on the client page and disabling the old one.

## Giving the secrets to the app, safely

1. Open `C:\CodeProjects\MovieLoom\.env` (it is gitignored) and fill in the two lines: `GOOGLE_CLIENT_ID=` and `GOOGLE_CLIENT_SECRET=`. Do not paste them into chat.
2. Configure the two Vercel environment variables for the `movieloom-v2` **Preview** environment on the `v2` branch. Use sensitive variables where supported. Set Preview `ORIGIN` to `<BETA>` and redeploy the protected preview. If you prefer Codex to do this through the Vercel CLI, say “secrets are in .env” after saving the file.
3. Open the stable alias in a normal browser with Vercel access. Authorize Google in the browser yourself. Use a disposable identity for account deletion.

## What I will test after that

- Sign-in with Google in a real browser on `<BETA>`, sign-out, and sign-in again.
- A new account starts with an empty library; library actions persist across sessions.
- Account deletion removes the user's rows; the export contains them first.
- A denied consent screen and a cancelled flow show a clean message (no stack trace, no half-created account).

## Hygiene

- Treat the secrets as credentials: rotate them if they ever appear in a log, chat, screenshot or commit.
- Keep Google's app in Testing during the beta. Before public launch it moves to In production (still non-sensitive scopes only), and a separate Google OAuth client is created for the production domain.
- Revoke access any time: Google Account, Security, Third-party access.
