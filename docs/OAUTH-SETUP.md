# Google and GitHub sign-in: setup for the v2 private beta

MovieLoom signs in with Google and GitHub only (no passwords). A provider's button appears only when both its id and secret are set. You do the steps that need your accounts; the secrets never go in chat, Git or a file I read.

## The address that matters

The private beta runs at the stable branch alias of the `movieloom-v2` Vercel project:

`https://movieloom-v2-git-v2-iyawnnns-projects.vercel.app`

Call it `<BETA>`. Use this stable alias for OAuth and keep Vercel Authentication enabled. Before inviting testers, grant access to specific testers from Vercel's Share dialog and verify that the alias sends a signed-out visitor to Vercel Authentication. [Vercel's preview sharing guide](https://vercel.com/docs/deployments/sharing-deployments)

Callback addresses (Better Auth's fixed paths):

| Provider | Callback                          |
| -------- | --------------------------------- |
| Google   | `<BETA>/api/auth/callback/google` |
| GitHub   | `<BETA>/api/auth/callback/github` |

## Google (about 10 minutes)

1. Open Google Cloud Console, create a project named `MovieLoom` (or reuse one). No billing is needed and none should be enabled.
2. In Google Auth Platform, set up Branding with `MovieLoom (beta)` and your support and contact email. In Audience choose **External** and keep **Testing**. In Data Access use only `openid`, `email`, and `profile`. Google exempts this scope set from the test-user list requirement, so use Vercel Authentication to enforce invitations. [Google's audience settings](https://support.google.com/cloud/answer/15549945)
3. In Clients create a **Web application** named `MovieLoom beta`. The localhost entries are optional for local Google testing.
   - Authorized JavaScript origins: `<BETA>` and `http://localhost:4173`
   - Authorized redirect URIs: `<BETA>/api/auth/callback/google` and `http://localhost:4173/api/auth/callback/google`
4. Copy the Client ID and the Client secret.

## GitHub (about 5 minutes)

1. GitHub, Settings, Developer settings, OAuth Apps, New OAuth App.
2. Application name `MovieLoom (beta)`; Homepage URL `<BETA>`; Authorization callback URL `<BETA>/api/auth/callback/github`. Leave device flow off.
3. Register, then Generate a new client secret. Copy the Client ID and the secret while it is visible. [GitHub's OAuth app setup](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)

## Giving the secrets to the app, safely

1. Open `C:\CodeProjects\MovieLoom\.env` (it is gitignored) and fill in the four lines: `GOOGLE_CLIENT_ID=`, `GOOGLE_CLIENT_SECRET=`, `GITHUB_CLIENT_ID=`, `GITHUB_CLIENT_SECRET=`. Do not paste them into chat.
2. Configure the four Vercel environment variables for the `movieloom-v2` **Preview** environment on the `v2` branch. Use sensitive variables where supported. Set Preview `ORIGIN` to `<BETA>` and redeploy the protected preview. If you prefer Codex to do this through the Vercel CLI, say “secrets are in .env” after saving the file.
3. Open the stable alias in a normal browser with Vercel access. Authorize each provider in the browser yourself. Use a disposable identity for account deletion.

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
