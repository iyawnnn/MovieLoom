# MovieLoom design

Direction: **the original MovieLoom, kept**. Near-black page, charcoal surfaces, the white wordmark with its red "Loom", red accents, the system sans-serif, a hero carousel over shelves of posters. The redesign (CP6) removed the earlier brown and gold palette, the serif headings and the web fonts, and cut the explanatory copy. Source of truth for tokens is `src/app.css` (`@theme`); `/styleguide` renders every component with synthetic data. The reference for the identity is the `main` branch (`public/LOGO.svg`, `src/index.css`, `src/pages/HomePage.css`).

## Principles

1. **Poster first.** Posters and backdrops are the only large colour; chrome recedes. A page says what it is in a heading and gets out of the way.
2. **Original title first.** `FilmSummary.title` is the original title; English is secondary text.
3. **One accent, red.** Primary buttons (`accent-deep` fill, white text), the current nav item (underline), selected chips, the carousel position, the focus-independent highlights. Text in red uses `accent-strong` (6:1 on the page), because `#ec1b1b` alone is only 4.5:1 on black.
4. **Status by shape and text.** Badges pair an icon with words; toggles use `aria-pressed`; selected links use `aria-current`.
5. **Motion is small and optional.** 120 to 220 ms transitions, a 700 ms backdrop cross-fade; `prefers-reduced-motion` stops the carousel from rotating and collapses animation.
6. **Light on JS.** Carousel, shelf scroll buttons, rating and watch actions hold state; the rest is HTML and CSS. No web fonts are downloaded.
7. **Less copy.** Provenance stays (details, sources, "how these orders are built") but sits in a `<details>` or a screen-reader line instead of in front of the posters.

## Tokens

| Token         | Hex     | Role                                               |
| ------------- | ------- | -------------------------------------------------- |
| canvas        | #0a0a0a | page background                                    |
| surface       | #141414 | header controls, footer, inputs, cards             |
| raised        | #1f1f1f | hover, skeleton, poster ground                     |
| line          | #2e2e2e | decorative dividers                                |
| line-strong   | #767676 | borders of controls (non-text 3:1)                 |
| ink           | #f5f5f5 | body text                                          |
| ink-muted     | #a8a8a8 | secondary text                                     |
| accent        | #ec1b1b | brand red (non-text: carousel position, underline) |
| accent-deep   | #b91c1c | primary button fill, selected chip                 |
| accent-strong | #ff5a5a | red text, links, hover                             |
| accent-ink    | #ffffff | text on accent-deep                                |
| danger        | #ff8a80 | error text (always with an icon and words)         |
| ok            | #9bd4a4 | success text (always with an icon and words)       |

Tailwind's default palette is removed (`--color-*: initial`), so only these tokens exist.

### Contrast (WCAG 2.x ratio, enforced by `tests/ui/contrast.test.ts`, which reads the hex values from `app.css`)

| Foreground    | on canvas | on surface | on raised | Need |
| ------------- | --------- | ---------- | --------- | ---- |
| ink           | 18.16     | 16.90      | 15.12     | 4.5  |
| ink-muted     | 8.33      | 7.75       | 6.93      | 4.5  |
| accent-strong | 6.47      | 6.02       | 5.39      | 4.5  |
| danger        | 8.67      | 8.07       | 7.22      | 4.5  |
| ok            | 11.64     | 10.83      | 9.69      | 4.5  |
| line-strong   | 4.36      | 4.06       | 3.63      | 3    |

accent-ink on accent-deep 6.47; accent on canvas 4.47 (non-text, needs 3). Text over backdrops uses the `.hero-scrim` gradient in `HeroCarousel.svelte` and `.scrim-bottom`; check it against real artwork in a browser, tests do not cover it.

### Type

System stack only (`system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`), headings 700 to 800 weight. Fluid scale 360 to 1920px: xs .8125rem, sm .9375, base 1.0625, lg 1.19 to 1.375, xl 1.4 to 1.875, 2xl 1.75 to 2.75, 3xl 2.25 to 4.25, display 2.75 to 6.5rem. No font files, so no font licence to carry and nothing to download.

### Spacing, radius, motion

Tailwind 4px scale; `--page-gutter` clamp(1rem to 3rem); `--page-max` 96rem. Radius: sm .25rem, md .5rem (posters, cards), lg .875rem (panels), full for the search field, sign-in pill and chips. Motion: `--duration-fast` 120ms, `--duration-base` 220ms. Touch target 44px minimum for buttons, nav, inputs and carousel dots.

## Components (`src/lib/components`, icons in `src/lib/ui`)

- **SiteHeader:** wordmark image (`/LOGO.svg`, white with red "Loom"), nav (Browse, Franchises, Ask, Library) with a red underline on the current page, a flexible rounded search field, sign-in pill or account menu; fixed bottom nav under 768px.
- **HeroCarousel:** up to five films that have a backdrop (data-derived, in shelf order). Backdrop cross-fade, title, year and genres, Details and Browse buttons, previous/next buttons and position dots (44px targets). Rotates every 7 s unless the visitor prefers reduced motion or has the pointer or focus inside. `aria-roledescription="carousel"`.
- **Shelf:** title only (the reason a shelf exists is a screen-reader line); native scroll with snap; scroll buttons from 640px.
- **FilmCard / Poster:** poster-only tile, title on hover or focus (always visible on touch), Mature badge top right. A missing poster becomes a typographic card with the title.
- **FranchiseTimeline:** a numbered list, each entry with a small poster, title, year, type chip and a watched mark; phase headings in red rule; notes only when an entry has one. The "how these orders are built" text, continuities and sources sit in one `<details>`.
- **Sources (film page):** collapsed `<details>`.
- Others unchanged in behaviour: Badge, Button, IconButton, Rating (white stars), WatchActions, EmptyState, ErrorState, Skeleton, CompanionChat (user bubble in accent-deep, answers plain), AccountMenu.

## Accessibility rules

WCAG 2.2 AA. Skip link first, one `<main id="main" tabindex=-1>`, labelled landmarks. `:focus-visible` is a 3px light outline with a canvas gap so it reads on any image; forced-colors uses `Highlight`. Icons are `aria-hidden`; icon-only controls need a label. No information on hover only. Reduced motion handled globally in `app.css` and by the carousel.

## Status of verification

See PROGRESS.md (CP6) for what was checked in a real browser and what was not.
