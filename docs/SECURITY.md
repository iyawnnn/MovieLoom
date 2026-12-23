# MovieLoom v2: security

Working document for CP-12. Code: `src/lib/server/security.ts`, `src/hooks.server.ts`, `vite.config.ts` (`csp`), `vercel.json`. Tests: `tests/security/`, `tests/e2e/security.e2e.ts`.

## Threat model (summary)

| Asset                                                          | Threat                                       | Main control                                                                  |
| -------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------- |
| Accounts and library (name, email, avatar, ratings, watchlist) | Account takeover, cross-user access, CSRF    | OAuth only, verified-email linking, session from cookie, origin check, authz  |
| Provider secrets (Trakt, YouTube, Cloudflare, Neon, Blob)      | Leak via repo, bundle, logs                  | Server-only env, secret scanner in CI, client-bundle check, no `PUBLIC_` use  |
| Free-tier budgets (Workers AI, YouTube, Blob)                  | Abuse that exhausts or bills                 | Budgets, per-user and per-IP-hash limits, circuit breaker, no payment methods |
| Visitors' browsers                                             | XSS, clickjacking, third-party embeds        | CSP with nonces, `frame-ancestors 'none'`, AI output rendered as text         |
| Private beta                                                   | Crawling and indexing before launch approval | One `ROBOTS` switch in `src/lib/seo.ts` drives meta tags, robots.txt, sitemap |

## Controls

- **Headers on every response** (`handleSecurityHeaders`, outermost in `sequence()`, so auth and error responses get them too): `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`, and `Strict-Transport-Security` (1 year, includeSubDomains, no preload) on https only. `vercel.json` repeats the first three for static files that bypass the server hook.
- **CSP** (SvelteKit `kit.csp`, `mode: 'auto'`: nonces for dynamic pages, hashes for prerendered): `default-src 'self'`; `script-src 'self'` plus the nonce; `style-src 'self'` plus the nonce; `style-src-attr 'unsafe-inline'` (style attributes cannot carry a nonce; scripts stay strict); `img-src 'self' data:` plus the Blob origin from `BLOB_PUBLIC_URL` and `*.public.blob.vercel-storage.com`; `font-src 'self'`; `connect-src 'self'`; `frame-src https://www.youtube-nocookie.com`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`. `BLOB_PUBLIC_URL` is read when the config loads, so it must be set at build time.
- **CSRF:** SvelteKit's origin check on form-type POSTs stays on (`csrf` is not configured off). JSON endpoints require `content-type: application/json`, which a cross-site form cannot send, and Better Auth checks origins itself. `safeRedirectPath()` is available for any post-login `redirectTo`: it keeps same-site paths only.
- **Authorization:** `user_id` always comes from the session, never the request body. Account deletion needs the body `{"confirm":"DELETE"}`.
- **Injection:** Drizzle parameterised queries; AI output is validated against catalog ids and rendered as text.
- **Crawlers:** while `ROBOTS` is `noindex`, `/robots.txt` is `Disallow: /` and `/sitemap.xml` has no `<url>` entries.

## Secrets

Server-only env vars (`src/env.ts`, none public). Never committed: `.env*` ignored, `pnpm scan:secrets` in CI and a git hook, `pnpm check:bundle` fails if a secret reaches client code. YouTube and Trakt keys are used by GitHub Actions ingest only, not by the Vercel runtime. The lab `.env` is revoked at the end of CP-00.

## Rate limits and budgets

AI: global daily neuron budget with circuit breaker, 10 turns per user and 3 per IP hash per day (`docs/SAFEGUARDS.md` section 3). Auth endpoints: Better Auth's rate limiter. Ingest: YouTube, Trakt and Wikidata pacing and daily budgets as in `ARCHITECTURE.md` section 8. IPs are stored only as hashes.

## Not done

- No `Content-Security-Policy-Report-Only` or `report-uri` endpoint; violations are only visible in the browser console.
- No HSTS preload, no cross-origin embedder policy (it would break the YouTube embed).
- No general rate limit on the public read pages beyond Vercel's platform limits.
- No WAF or bot management (Hobby plan).
- No external penetration test. The checks in `tests/security` and the e2e test are not an audit.
- `style-src-attr 'unsafe-inline'` is allowed (needed for style attributes).
- The sitemap lists static pages only; film pages are not in it yet.
- `ROBOTS` also sets noindex on pages; robots.txt `Disallow` is advisory, not access control.

## Launch security checklist (owner, before L8)

- [ ] `BLOB_PUBLIC_URL` set in the Vercel build environment; images from the Blob store load with no CSP console error.
- [ ] Load the deployed site on https; check the response headers (including HSTS) and the browser console on `/`, a film page, `/ask`, `/library`, `/login`.
- [ ] A trailer plays (frame-src) and nothing contacts YouTube before the click.
- [ ] Sign in with Google and GitHub on the real origin; sign out; delete a test account.
- [ ] `pnpm scan:secrets` and `pnpm check:bundle` clean on the release commit; GitHub secret scanning and push protection on.
- [ ] No secret in Vercel Preview env that belongs to production.
- [ ] Flip `ROBOTS` in `src/lib/seo.ts` only with the owner's approval; confirm robots.txt and sitemap afterwards.
- [ ] Re-read the Cloudflare Workers AI data retention page; the privacy policy matches (L4).
- [ ] Review Google OAuth consent screen state (L6).
