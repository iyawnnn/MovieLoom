# MovieLoom design

Direction: **Projection room**. The film is the interface. A warm-black canvas lets posters and backdrops carry the colour; original Filipino titles are set first, in a display serif, like a festival programme. Source of truth for tokens is `src/app.css` (`@theme`); `/styleguide` renders every component with synthetic data.

## Principles (each with its reason)

1. **Image-led.** Posters and backdrops are the only large colour. Why: the catalog is the product, chrome should recede.
2. **Original title first.** `FilmSummary.title` is the original title; English is secondary text. Why: SPEC requires it, and it respects Filipino cinema.
3. **One accent, amber.** Used for the wordmark, primary action, current nav item, focus ring, selected state. Why: a projector bulb is the single warm light in a dark room; a second accent would dilute it.
4. **Status by shape and text.** Badges pair an icon shape with words; toggles use `aria-pressed` plus a filled/outline icon. Why: WCAG 1.4.1, colour-blind users.
5. **Motion is small and optional.** 120 to 220 ms transitions, no parallax, no animation library; `prefers-reduced-motion` collapses all animation and transition durations and turns smooth scrolling off. Why: SPEC accessibility and the JS budget.
6. **Light on JS.** Only Shelf (scroll buttons) and Rating/WatchActions (callbacks) hold state; everything else is HTML and CSS. Why: performance budget in ARCHITECTURE section 7.
7. **Grain and projection light sparingly.** `.grain` (static SVG noise, 7% overlay) on generated poster placeholders; `.projector-light` (amber radial glow) for the hero only. Never animated. Why: atmosphere without cost or distraction.

## Tokens

### Colour

| Token        | Hex     | Role                                                |
| ------------ | ------- | --------------------------------------------------- |
| canvas       | #14110d | page background (warm black, not #000)              |
| surface      | #1c1813 | header, footer, inputs, cards                       |
| raised       | #26211a | hover, skeletons, poster ground                     |
| line         | #3d362b | decorative dividers                                 |
| line-strong  | #857a68 | borders of controls (non-text 3:1)                  |
| ink          | #f3ebdc | body text (parchment, not pure white)               |
| ink-muted    | #b8ac98 | secondary text                                      |
| amber        | #f0a43a | accent, primary button fill                         |
| amber-strong | #ffc064 | accent text, focus ring, hover                      |
| amber-ink    | #1b1204 | text on amber                                       |
| danger       | #ff9884 | error text and icon (always with an icon and words) |
| ok           | #9bd4a4 | success text (always with an icon and words)        |

Tailwind's default palette is removed (`--color-*: initial`) so only these tokens exist.

#### Contrast results (WCAG 2.x ratio, enforced by `tests/ui/contrast.test.ts`, which reads the hex values from `app.css`)

| Foreground            | on canvas | on surface | on raised | Need                         |
| --------------------- | --------- | ---------- | --------- | ---------------------------- |
| ink                   | 15.89     | 14.90      | 13.48     | 4.5 (test asks 7)            |
| ink-muted             | 8.42      | 7.90       | 7.14      | 4.5                          |
| amber                 | 9.03      | 8.47       | 7.66      | 4.5                          |
| amber-strong          | 11.63     | 10.91      | 9.87      | 4.5 and 3 for the focus ring |
| danger                | 9.03      | 8.47       | 7.66      | 4.5                          |
| ok                    | 11.07     | 10.38      | 9.39      | 4.5                          |
| line-strong (borders) | 4.46      | 4.19       | 3.79      | 3 (non-text)                 |

amber-ink on amber 8.88, on amber-strong 11.43. All pairs pass. Text laid over backdrops or posters sits on `.scrim-bottom` (canvas fading in), which tests do not cover: verify per page once real backdrops exist.

### Type

- **Display:** Fraunces (variable, SIL OFL 1.1), titles, headings, wordmark. Strong diacritics (Ñ, accents) and a high-contrast serif that feels printed. `opsz 144` on `.title-display`.
- **UI/body:** Hanken Grotesk (variable, SIL OFL 1.1), neutral and legible at small sizes.
- Self-hosted in `static/fonts/` (woff2, latin and latin-ext only, from the official `@fontsource-variable` builds of the upstream OFL fonts; licence texts `OFL-Fraunces.txt`, `OFL-HankenGrotesk.txt` sit beside them). `font-display: swap`; no third-party CDN, so no tracking and CSP stays `default-src 'self'`. ~124 KB total, only the subset a page needs is fetched (unicode-range).
- Fluid scale (360 to 1920px): xs .8125rem, sm .9375, base 1.0625, lg 1.19 to 1.375, xl 1.4 to 1.875, 2xl 1.75 to 2.75, 3xl 2.25 to 4.25, display 2.75 to 6.5rem. Why fluid: one set of tokens from phone to 4K without breakpoint juggling. Body line-height 1.55; headings 1.08, `text-wrap: balance`.

### Spacing, radius, elevation, motion

- Spacing: Tailwind's 4px scale; page gutter `--page-gutter` clamp(1rem to 3rem); content max `--page-max` 96rem.
- Radius: sm .25rem, md .5rem (posters, buttons), lg .875rem (panels). Posters are only slightly rounded, like prints.
- Elevation: `shadow-lift` (posters, soft dark drop), `shadow-glow` (amber, reserved for a featured item). No borders-plus-shadows stacking.
- Motion: `--duration-fast` 120ms, `--duration-base` 220ms, `--ease-projector` cubic-bezier(.22,.8,.2,1). Card lift of 4px on hover or focus, caption fade, skeleton pulse (opacity only).
- Touch target: `--touch` 2.75rem (44px) for every button, link in nav/footer, input.

## Components (`src/lib/components`, icons in `src/lib/ui`)

SiteHeader (wordmark, GET `/search?q=` form, Browse/Series/Library, account snippet slot; fixed bottom nav under 768px for thumb reach), SiteFooter (required attribution, Trakt notice, /about, /legal), Poster, FilmCard, Shelf, Badge (mature, tier, official-trailer, not-rated), Button (primary/secondary/ghost, renders `<a>` with `href`), IconButton (label required), Skeleton, EmptyState, ErrorState (`role=alert`), Rating, WatchActions. `ui/Icon.svelte` is a tiny inline stroke icon set (no icon library).

- **Poster:** always 2:3, `width=342 height=513` plus `aspect-ratio` reserve the space (no layout shift). `alt` is "Title (year) poster". Lazy and `decoding=async` by default; the LCP poster passes `priority` for eager and `fetchpriority=high`. `srcset`/`sizes` props are ready for the Blob thumbs. Optional `lqip` data URI shows blurred until `onload` (blur-up); the catalog does not yet supply one, so it is unused for now. With `posterUrl` null it renders a generated typographic card (title and year in the display face over a grained gradient) with `role=img` and a label saying no poster is available.
- **Backdrops (for pages to apply):** 16:9, `width/height` set, scrim over the lower third, text only on the scrim; LCP backdrop eager with `fetchpriority=high`, decorative so `alt=""`.
- **FilmCard:** poster-only tile; on hover-capable devices the title appears on hover or keyboard focus, on touch it is always visible (no hover-only information). Mature badge always visible.
- **Shelf:** `<section aria-labelledby>` with an h2 and the data-derived reason; native `overflow-x` list with `scroll-snap`, so keyboard users Tab through cards and the scroll follows focus; prev/next buttons (hidden under 640px where swiping is natural) honour reduced motion. Empty shelf renders nothing.
- **Rating:** 1 to 10 as five stars with half steps, `role=img` and "Rated N out of 10"; empty reads "Not yet rated". With `onchange` a native range slider (keyboard, touch and screen reader support for free).
- **WatchActions:** three `aria-pressed` toggles with text labels; the page supplies the callbacks and `pending`.

## Accessibility rules

- WCAG 2.2 AA. Skip link first in the document, a single `<main id="main" tabindex=-1>`, landmarks labelled (two `nav`s have distinct labels).
- Focus: `:focus-visible` is an amber-strong 3px outline with a canvas gap so it reads on any image; never removed. Forced-colors mode uses `Highlight`.
- Every icon is `aria-hidden`; icon-only controls require a label. Forms have labels (search is `sr-only` label plus placeholder).
- Never convey state by colour alone; never information on hover only.
- Reduced motion: global rule in `app.css`.

## Status of verification

Checked: token contrast (unit test), component markup via server rendering (`tests/ui/components.test.ts`), 360/1280/1920px render of `/styleguide` with no horizontal overflow, no console errors, fonts loaded, all targets at least 44px (Chromium via Playwright). Not checked: screen-reader announcement, real posters/backdrops under scrims, forced-colors rendering, Safari/Firefox.
