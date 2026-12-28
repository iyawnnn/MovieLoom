# Working on MovieLoom

A free film discovery site and watch companion. SvelteKit 3, Svelte 5 (runes), TypeScript, Vercel Hobby, Neon Postgres with Drizzle, Better Auth, Cloudflare Workers AI. Production is live, public on its domain and holds real accounts; previews sit behind Vercel Authentication.

Read the document for the area before changing it. The index is in [README.md](README.md).

## How to work

- Read the existing code first and follow it. Search for a helper before writing one.
- Make the smallest correct change. No abstraction, option or dependency for a need that does not exist yet.
- Fix a bug where it starts, and check every caller of what you change.
- Match checks to the change ([docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)). Report what you ran, what failed and what you did not check.
- Update the document that owns a fact when the fact changes. Do not repeat it elsewhere.

## Commands

```sh
pnpm dev                             # http://localhost:5173, uses the Neon dev branch
pnpm check && pnpm lint              # types, formatting, lint
pnpm exec vitest run tests/<area>    # focused tests; pnpm test:unit --run for all
pnpm exec playwright test            # browser tests; stop pnpm dev first
pnpm build && pnpm check:bundle      # after changing env, hooks or dependencies
```

## Conventions

- Import shared code as `#lib/path.ts` in routes and components. Files under `src/lib/server` import each other by relative path so scripts and tests can run them.
- Svelte 5 runes only. Use the components in `src/lib/components` and the tokens in `src/app.css`; rules are in [DESIGN.md](DESIGN.md), examples at `/styleguide`.
- Endpoints validate input strictly and reject unknown shapes. Library code takes `db`, `fetch` and the clock as arguments.
- Comments explain why, in one line where possible. Interface copy is plain English in sentence case.
- LF line endings and Prettier. Tests live in `tests/`, by area.

## Boundaries

The full list is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Most often broken:

- No film titles or ids in routes or components. Facts come from the database with a source.
- Every film list goes through `visible()`; TMDB columns through `whenTmdb()`.
- `neon-http` has no interactive transactions.
- Provider clients for TMDB, Trakt and YouTube run in `scripts/` only.

## Security

- Never print, log, commit or paste a secret, and never read `.env` out loud: load it with `--env-file`. Report variable names only.
- No `PUBLIC_` or `VITE_` variables. `TMDB_READ_TOKEN` never goes to Vercel.
- `user_id` comes from the session. Signed-in responses are never cached.
- Nothing about a viewer, and no Trakt or YouTube data, goes to a model.

Details: [docs/SECURITY.md](docs/SECURITY.md).

## Data, providers and deployment

- Merging to `main` deploys to production. Work on a branch and open a pull request.
- Migrations only add. Apply them to production before the code that needs them, and never edit one that has run.
- The free tiers are a hard limit. Do not raise an AI, email, artwork or YouTube budget, reset a counter or add a payment method.
- **TMDB and Trakt permissions are not settled.** Never describe them as granted.

Ask the owner before:

- changing Vercel Authentication or publishing the Google consent screen;
- deleting user data, a table, a Neon branch, a deployment, a store or a service;
- rotating or revoking a key, or changing production variables;
- running anything that spends real AI turns or bulk provider quota.

Procedures: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/PROVIDERS.md](docs/PROVIDERS.md), [docs/LICENSING.md](docs/LICENSING.md).
