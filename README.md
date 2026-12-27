# MovieLoom

A free movie and TV discovery site and watch companion with first-class Filipino cinema coverage: browse and search a sourced catalog, follow franchises in order, keep a library, and ask an assistant that only recommends films the catalog holds.

SvelteKit 3 and Svelte 5 on Vercel, Neon Postgres with Drizzle, Better Auth, Cloudflare Workers AI. Everything runs on free tiers.

**Status:** production is <https://movieloom.iansebastian.dev>, open by the owner's decision; previews need a Vercel login. The TMDB and Trakt permissions in [docs/LICENSING.md](docs/LICENSING.md) are not settled.

## Develop

Needs Node 22.12 or later and pnpm.

```sh
pnpm install
cp .env.example .env     # fill in values locally; never commit .env
pnpm dev                 # http://localhost:5173
```

| Command                           | What it does                                               |
| --------------------------------- | ---------------------------------------------------------- |
| `pnpm check`, `pnpm lint`         | types; formatting and lint                                 |
| `pnpm test:unit --run`            | unit and integration tests (in-process Postgres, no setup) |
| `pnpm exec playwright test`       | browser tests against a production build                   |
| `pnpm build && pnpm check:bundle` | production build, then no secret names in browser code     |
| `pnpm scan:secrets`               | key-shaped strings and stray `.env` files                  |
| `pnpm db:generate`, `db:migrate`  | write a migration; apply migrations to `DATABASE_URL`      |
| `pnpm ingest:*`, `pnpm enrich:*`  | catalog jobs, run by hand                                  |
| `pnpm ops report`                 | today's use of each free-tier budget                       |

`main` is the production branch: merging to it deploys.

## Documentation

| Topic                                                          | Source of truth                                      |
| -------------------------------------------------------------- | ---------------------------------------------------- |
| Structure, data flow, database, assistant                      | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)         |
| Daily work, testing, catalog jobs                              | [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)           |
| Environments, variables, release, migrations, rollback, set-up | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)             |
| Accounts, headers, limits, threat model                        | [docs/SECURITY.md](docs/SECURITY.md)                 |
| Each provider's role, quota and budget                         | [docs/PROVIDERS.md](docs/PROVIDERS.md)               |
| Permissions and the public launch gate                         | [docs/LICENSING.md](docs/LICENSING.md)               |
| Images                                                         | [docs/ARTWORK.md](docs/ARTWORK.md)                   |
| Ranking, categories, search, maturity                          | [docs/DISCOVERY.md](docs/DISCOVERY.md)               |
| For You and what is learned                                    | [docs/PERSONALIZATION.md](docs/PERSONALIZATION.md)   |
| Which films may be shown                                       | [docs/TIERS.md](docs/TIERS.md)                       |
| Franchises and collections                                     | [docs/FRANCHISE-DATA.md](docs/FRANCHISE-DATA.md)     |
| Interface rules and components                                 | [DESIGN.md](DESIGN.md)                               |
| TV shows: evidence, design, what is left                       | [docs/TV-SERIES.md](docs/TV-SERIES.md)               |
| Evaluations and the build log                                  | [docs/eval](docs/eval), [docs/history](docs/history) |

Working with a coding agent: [AGENTS.md](AGENTS.md).
