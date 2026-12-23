# MovieLoom

A free movie discovery and watch companion with first-class Filipino cinema coverage. This is the v2 rebuild (SvelteKit, Neon Postgres, Wikidata + Trakt + YouTube + Workers AI, all on free tiers). The v1 React app lives on `main` and the `v1-final` tag.

**Status and plan:** [PROGRESS.md](PROGRESS.md). **Limits and safeguards:** [docs/SAFEGUARDS.md](docs/SAFEGUARDS.md). **Licensing:** [docs/LICENSING.md](docs/LICENSING.md).

## Develop

```sh
pnpm install
cp .env.example .env     # fill in values locally; never commit .env
pnpm dev
```

| Command                           | What it checks                                               |
| --------------------------------- | ------------------------------------------------------------ |
| `pnpm check` / `pnpm lint`        | types, formatting, lint                                      |
| `pnpm test:unit --run`            | unit tests, including the no-hardcoded-catalog guard         |
| `pnpm build && pnpm check:bundle` | production build, then no secret names in the browser bundle |
| `pnpm scan:secrets`               | key-shaped strings and stray `.env` files in tracked files   |
| `pnpm check:vercel-ignore`        | the old Vercel project can never build this branch           |
| `pnpm verify-keys`                | one cheap request per provider credential that is set        |

Secrets are server-only. Never prefix one with `PUBLIC_` or `VITE_`.
