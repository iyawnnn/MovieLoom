# MovieLoom design

Direction: **cinematic, compact, still MovieLoom**. A black page, near-black surfaces, the white wordmark with its red "Loom", one red accent, warm-white secondary text, Manrope throughout. A hero carousel over many compact shelves of 16:9 landscape cards (small title and a meta line underneath), poster rows where a poster is the better object (verified viewing orders, awards, decades), franchise banners, and a quick view so nobody has to leave a page to understand a film. Qualities are taken from modern streaming catalogues; no asset, code or layout is copied. Source of truth for tokens is `src/app.css` (`@theme`); `/styleguide` renders every component with synthetic data. The identity reference is the `main` branch (`public/LOGO.svg`, the hero composition: "WHAT'S ON THE SCREEN?" rail with counter pills, big title, overview, cast avatars, Details and Browse, previous and next).

## Principles

1. **Artwork first, chrome quiet.** Posters and backdrops carry the colour. Surfaces are flat, borders are rare (a hairline under the header, none around cards), ambient colour comes only from the artwork.
2. **Compact.** Body 15px, section titles about 18px, page titles 24 to 28px, hero title up to 52px. Shelves sit 24px apart; there is no oversized heading and no decorative whitespace.
3. **Original title first.** `FilmSummary.title` is the original title; English is secondary text.
4. **One accent, red.** Primary buttons (`accent-deep` fill, white text), the current nav item (underline), hero counter. Text in red uses `accent-strong`. Gold is for ratings only.
5. **Status by shape and text.** Badges pair an icon with words; toggles use `aria-pressed`; selected links use `aria-current`; an uncertain franchise order has a dashed outline and the words "Order uncertain".
6. **Radius by role.** sm for badges, md for controls, cards and artwork, lg for panels, xl for the quick view sheet. Pills are not used; segmented controls and chips are rounded rectangles.
7. **Motion answers an action or is one orchestrated reveal.** 120 to 200 ms for hover and press, a 600 ms backdrop cross-fade in the hero, one entrance for the quick view (rise on desktop, slide up on phones). `prefers-reduced-motion` collapses all of it and stops the carousel.
8. **Light on JS.** Carousel, shelf scroll buttons, progressive shelf loading, quick view and library actions need JavaScript; every card is also a real link, search filters are plain links, and the first shelves are server-rendered.
9. **Less copy.** Provenance stays (sources, how orders are built) but sits behind a `<details>`.

## Tokens

| Token         | Hex     | Role                                                    |
| ------------- | ------- | ------------------------------------------------------- |
| canvas        | #000000 | page background                                         |
| surface       | #111114 | footer, inputs, panels, quick view                      |
| raised        | #17171a | hover, skeleton, poster ground, menus                   |
| line          | #26262b | decorative hairlines                                    |
| line-strong   | #767676 | edges that must be seen (dashed outlines; non-text 3:1) |
| ink           | #ffffff | primary text                                            |
| ink-soft      | #f3f0ea | warm secondary text, synopses                           |
| ink-muted     | #9c9ca3 | meta lines                                              |
| accent        | #e50914 | brand red (non-text: underline, progress, hover fill)   |
| accent-deep   | #c9020f | primary button fill, selection                          |
| accent-strong | #ff4d55 | red text and links                                      |
| accent-ink    | #ffffff | text on accent-deep                                     |
| gold          | #f5c518 | rating stars only                                       |
| danger        | #ff8a80 | error text (always with an icon and words)              |
| ok            | #9bd4a4 | success text (always with an icon and words)            |

Tailwind's default palette is removed (`--color-*: initial`), so only these tokens exist. Other tokens: radius sm .25rem, md .375rem, lg .625rem, xl 1rem; shadows `lift` (cards) and `pop` (menus, quick view); `--space-shelf` 1.5rem, `--space-section` 2.5rem, `--header-h` 3.5rem, `--page-gutter` clamp(1rem to 2.5rem), `--page-max` 100rem; `--duration-fast` 120ms, `--duration-base` 200ms, `--duration-slow` 600ms, `--ease-projector`; `--focus-ring` 2px solid ink with a 4px canvas gap; touch target `--touch` 44px.

### Contrast (WCAG 2.x ratio, enforced by `tests/ui/contrast.test.ts`, which reads the hex values from `app.css`)

| Foreground    | on canvas | on surface | on raised | Need |
| ------------- | --------- | ---------- | --------- | ---- |
| ink           | 21.00     | 18.85      | 17.89     | 7    |
| ink-soft      | 18.46     | 16.57      | 15.73     | 7    |
| ink-muted     | 7.70      | 6.91       | 6.56      | 4.5  |
| accent-strong | 6.44      | 5.78       | 5.49      | 4.5  |
| gold          | 12.88     | 11.56      | 10.97     | 4.5  |
| danger        | 9.20      | 8.26       | 7.84      | 4.5  |
| ok            | 12.35     | 11.08      | 10.52     | 4.5  |
| line-strong   | 4.62      | 4.15       | 3.94      | 3    |

accent-ink on accent-deep 6.00; accent on canvas 4.38 (non-text, needs 3). Text over backdrops sits on the hero and card scrims (`.hero-scrim`, `.film-scrim`, `.card-scrim`, `.scrim-bottom`); tests do not cover those, check them against real artwork in a browser.

### Type

**Manrope**, self-hosted (`@fontsource-variable/manrope`, SIL OFL 1.1; the latin variable subset is declared in `app.css`, `font-display: swap`, served from the same origin so `font-src 'self'` covers it). Other scripts fall back to the system sans. Weights 400 and 500 for text, 700 for controls and card titles, 800 for headings. Scale: 2xs .6875rem, xs .75, sm .8125, base .9375 (body), lg 1.0625, xl 1.125 (shelf and section titles), 2xl 1.5 to 1.75 (page titles), 3xl 1.75 to 2.25, display 2 to 3.25rem (hero and film title only). Headings: line-height 1.15, tracking -0.015em, `text-wrap: balance`. No all-caps eyebrow labels (the hero's "WHAT'S ON THE SCREEN?" rail is the one deliberate exception, from the original).

## Components (`src/lib/components`, icons in `src/lib/ui`)

- **Button** (primary, secondary, ghost; md or lg; 44px minimum) and **IconButton** (translucent, `label` required).
- **Poster:** 2:3 (`kind="poster"`) or 16:9 (`kind="backdrop"`); a missing image becomes the title on a dark panel; `decorative` when a caption already names the film.
- **FilmCard:** image, then a one-line title and a meta line (year, two genres). `variant` landscape or poster. A plain click opens the quick view; the `<a href="/film/id">` stays for middle-click, modifier-click, crawlers and no-JS.
- **Shelf:** heading, optional "See all", scroll buttons from 640px, `variant` landscape (default) or poster. **MoreShelves** loads the rest of the home shelves from `/api/shelves` as the visitor scrolls (four at a time).
- **QuickView:** one native `<dialog>` mounted in the root layout, opened with `openQuickView(filmId, { reason })` from `src/lib/quickview.svelte.ts` (`quickViewClick` is the link helper). Data from `GET /api/film/[id]/quick`, the trailer only from `GET /api/film/[id]/trailer` after "Watch trailer". Desktop: centred panel with a backdrop header. Under 768px: bottom sheet (90dvh, safe-area padding). Focus is trapped, Escape and the close button return focus to the opener, scroll position is kept (the html element is locked with a scrollbar gutter, so nothing shifts). Signed-out visitors get an inline "Sign in" link.
- **HeroCarousel:** up to eight films that have a backdrop, in shelf order. Rail with counter, title, genres line, catalogue synopsis, Quick view and Watchlist, previous and next, cast initials from 1280px, Details and Browse. Rotates every 7 s unless reduced motion, Pause, hover or focus.
- **FranchiseCard:** 16:9 banner (universes get a larger one with a poster fan). **FranchiseTimeline:** poster wall with step numbers, watched marks, "Next up" ring, dashed outline and words for an uncertain order, quick view on poster click.
- **SearchBox:** grouped suggestions (Films, Franchises, People, Series) with poster thumbnails, keyboard navigation, debounce and request cancellation. The results page filters by decade and genre (counts from the whole match set), and sorts by best match, newest or oldest, all in SQL before the page is cut.
- Others: Badge, Rating (gold stars), WatchActions (pressed state is a filled white button with a filled icon), EmptyState, ErrorState, Skeleton (poster, landscape, line, block), SiteHeader (wordmark, nav with underline for the current page, search, sign-in; fixed bottom nav under 1024px), SiteFooter, AccountMenu.

## Accessibility rules

WCAG 2.2 AA. Skip link first, one `<main id="main" tabindex=-1>`, labelled landmarks. `:focus-visible` is a 3px light outline with a canvas gap so it reads on any image; forced-colors uses `Highlight`. Icons are `aria-hidden`; icon-only controls need a label. No information on hover only. Reduced motion handled globally in `app.css` and by the carousel. The quick view is a native modal dialog: the page behind is inert, the dialog is labelled by its title.

## Status of verification

See PROGRESS.md (CP6) for what was checked in a real browser and what was not.
