# MovieLoom design

Direction: **a dark room lit by the film on screen**. A charcoal page takes its colour from the current artwork (blurred, fixed behind everything), one framed hero carries the title artwork, and rows of large 16:9 stills follow, with a ranked poster row for the Top 10. White primary buttons, red only for the brand, progress and links, gold only for ratings, Manrope throughout.

## Principles

1. **Artwork first, chrome quiet.** Posters and stills carry the colour; `Ambient.svelte` spreads it. Few borders and boxes; panels are a translucent white over the ambient light.
2. **Compact.** Body 15px, card text 13 to 14px, row titles 18 to 22px, hero title up to 60px (or the title artwork).
3. **English title first.** `FilmSummary.title` is the English title; the original is secondary text.
4. **White acts, red marks.** Primary buttons are white with black text. Red is the logo, franchise progress and red text links. Gold is for ratings only.
5. **Status by shape and text.** Messages pair an icon with words; toggles use `aria-pressed`; selected links use `aria-current`; an uncertain franchise order has a dashed outline and the words "Order uncertain".
6. **Radius by role.** sm for small art, md for artwork, lg for panels, xl for the hero frame and dialogs. Buttons, nav items and filters are pills.
7. **Motion answers an action.** The exceptions are the hero cross-fade with its countdown bar and the ambient fade. `prefers-reduced-motion` stops all of them.
8. **Light on JS.** Carousel, shelf scroll buttons, progressive shelf loading and library actions need JavaScript; every card is also a real link, search filters are plain links, and the first shelves are server-rendered.
9. **Less copy.** Provenance stays (sources, how orders are built) but sits behind a `<details>`.

## Tokens

| Token         | Hex     | Role                                                    |
| ------------- | ------- | ------------------------------------------------------- |
| canvas        | #09090b | page background                                         |
| surface       | #131316 | footer, inputs, panels                                  |
| raised        | #1c1c20 | hover, skeleton, poster ground, menus                   |
| line          | #26262b | decorative hairlines                                    |
| line-strong   | #767676 | edges that must be seen (dashed outlines; non-text 3:1) |
| ink           | #ffffff | primary text                                            |
| ink-soft      | #f3f0ea | warm secondary text, synopses                           |
| ink-muted     | #aeaeb6 | meta lines                                              |
| accent        | #e50914 | brand red (non-text: underline, progress, hover fill)   |
| accent-deep   | #c9020f | selection, skip link                                    |
| accent-strong | #ff4d55 | red text and links                                      |
| accent-ink    | #ffffff | text on accent-deep                                     |
| gold          | #f5c518 | rating stars only                                       |
| danger        | #ff8a80 | error text (always with an icon and words)              |
| ok            | #9bd4a4 | success text (always with an icon and words)            |

Tailwind's default palette is removed (`--color-*: initial`), so only these tokens exist. Radius, spacing, header height, gutter and durations live in `src/app.css`. Beyond `--page-max` (116rem) the page gutter grows, so headings, rows and the hero share one left edge on any screen.

### Contrast (WCAG 2.x ratio, enforced by `tests/ui/contrast.test.ts`, which reads the hex values from `app.css`)

| Foreground    | on canvas | on surface | on raised | Need |
| ------------- | --------- | ---------- | --------- | ---- |
| ink           | 19.90     | 18.54      | 16.99     | 7    |
| ink-soft      | 17.49     | 16.30      | 14.93     | 7    |
| ink-muted     | 9.03      | 8.42       | 7.71      | 4.5  |
| accent-strong | 6.11      | 5.69       | 5.21      | 4.5  |
| gold          | 12.20     | 11.38      | 10.42     | 4.5  |
| danger        | 8.72      | 8.12       | 7.44      | 4.5  |
| ok            | 11.70     | 10.90      | 9.99      | 4.5  |
| line-strong   | 4.38      | 4.08       | 3.74      | 3    |

accent-ink on accent-deep 6.00; accent on canvas 4.15 (non-text, needs 3). Text over backdrops sits on the hero and card scrims (`.hero-scrim`, `.film-scrim`, `.card-scrim`, `.scrim-bottom`); tests do not cover those, check them against real artwork in a browser.

### Type

**Manrope**, self-hosted (`@fontsource-variable/manrope`, SIL OFL 1.1; the latin variable subset is declared in `app.css`, `font-display: swap`, served from the same origin so `font-src 'self'` covers it). Other scripts fall back to the system sans. Weights 400 and 500 for text, 700 for controls and card titles, 800 for headings. Scale: 2xs .6875rem, xs .75, sm .8125, base .9375 (body), lg 1.0625, xl 1.125 (shelf and section titles), 2xl 1.5 to 1.75 (page titles), 3xl 1.75 to 2.25, display 2 to 3.25rem (hero and film title only). Headings: line-height 1.15, tracking -0.015em, `text-wrap: balance`. No all-caps eyebrow labels (the hero's "WHAT'S ON THE SCREEN?" rail is the one deliberate exception, from the original).

## Components (`src/lib/components`, icons in `src/lib/ui`)

- **Button** (primary, secondary, ghost; md or lg; 44px minimum) and **IconButton** (translucent, `label` required).
- **Poster:** 2:3 (`kind="poster"`) or 16:9 (`kind="backdrop"`); a missing image becomes the title on a dark panel; `decorative` when a caption already names the film.
- **QuickActions:** Watchlist, Watched and Favorite, nothing else, over the bottom right of a card's picture for signed-in viewers; rating and Watching stay on the title page. Beside the card's link, never inside it. With a mouse all three appear on hover or focus; on touch and narrow screens one button (44px target, smaller disc) opens them in `QuickSheet`, one for the whole site. Both read `quickActions()` in `library-state.svelte.ts`; cards share one request for the viewer's library, made the first time a card is reached. Off (`actions={false}`) where the card has its own buttons: Library and Ask picks.
- **FilmCard:** image, then a one-line title and a meta line (TMDB score, year, genre). `variant` landscape or poster. A plain link to the film page. Back returns to the same place: `MoreShelves` keeps its loaded rows and `Rail` its sideways position for the tab.
- **Rail:** heading and sideways scroller. With `href` the heading is the link: "See all" and a chevron fade in beside it on hover or focus, and touch screens always show the chevron. The arrows sit in the page gutter, outside the cards: mouse only, shown while the row is hovered or holds focus, and only in a direction that has more. Touch swipes, no scrollbar. The scroller must stay `relative` (hidden labels in the cards would otherwise widen the page) and `overflow-y-hidden`. **Shelf** fills one with films: landscape (default), poster or ranked. **MoreShelves** loads the rest of the home rows from `/api/shelves` on scroll.
- **HeroCarousel:** up to six films in one rounded frame: title artwork (or type), rating, year, genres, two lines of overview, Watch trailer (only with a verified trailer; opens the film page with `#trailer`, which starts it), View details, watchlist. Thumbnails double as the countdown; pause button, and hover or focus holds it. **Ambient** takes the current still.
- **Top 10:** the first ten of TMDB's weekly trending list that are in our catalog, one chart for films and one for shows. MovieLoom has no viewing statistics and shows none. The numerals are SVG (`RankNumeral`), sized from the poster, which stands on the number's right edge, so the pair reads as one card.
- **FranchiseCard:** `landscape` (16:9 still with the name on it: universes, home row) or `poster` (2:3 with two sheets behind it: the collections grid). Progress shows once the viewer has started. `/franchises` opens with its search and no visible heading (the h1 is for assistive tech, as in the Library), then the first universe, then the other universes, then collections by audience, 24 at a time, with search.
- **Collection page (`/franchises/[slug]`):** `FranchiseHero` is a shorter `FilmHero` (shared `.hero-still`): the first still that loads of the collection's own, then its best-known films'; progress and Next up sit on it. The page opens on movies; "Complete timeline" shows only where the source lists series or shorts, "Story" only where a sourced story order differs from release order. `sectionsOf` (`src/lib/franchise.ts`) gives the tabs: groups, or continuities when there are three or more. A long collection whose parts follow one another (phases) opens one at a time, at the next film; the rest open as one list in release order. **FranchiseTimeline:** films as `FilmCard` with number, watched mark and "Next up"; titles we do not hold are short rows, and the complete timeline is all rows. Unreleased films have a date instead of a number and are never counted or suggested. **PartPicker** shows them as one row of pills, red for the open one with its years; on a phone the row swipes; wider, what does not fit is measured (`fitPills`) into a More menu, and the open part always stays in the row. **OrderSources** ("Viewing order & sources") is an information icon beside the Order label, or beside the list heading when there is no Order switch. It opens a dialog with what each order rests on, uncertain entries, continuities, notes and sources.
- **Search (`/search`):** the only place to search; the header icon and `/` go there. Results follow the typing: a 220 ms pause replaces the URL, `+page.ts` cancels the previous request and asks `GET /api/search` (our database only, publicly cached), so Back restores the search. Empty, it shows recent searches (this browser only, tagged by account like the chat, saved on Enter or on opening a result) and the Trending Now films. Results and trending share one poster grid, five across on a desktop; the best match takes two places; franchises and people are listed apart from films. Order (best match, newest, top rated) and genre/decade filters run in SQL before the page is cut. A credited name links to `?q=<name>&person=<id>`, which lists that person's titles only.
- **Film and show page (`TitlePage`):** Back (history when the last page was ours, else `/discover`) sits top left; `FilmHero` puts the still edge to edge behind the header with `TitleArt` (shared with the carousel), then `CastRail`, trailer cards (the film's own still: YouTube is contacted only on play), the film's collection with watched progress, and similar films. A fact without a source is left out, never guessed.
- **Ask (`/ask`):** reached from the header icon (`ask`: a speech bubble with a glint of light), not the text nav. Empty, it is one question, the Movies / TV Shows choice, the composer and one centred row of five suggestions over `loom.svg` (the row scrolls sideways where it does not fit). The choice starts on Movies, is kept for the tab and changes the placeholder and the suggestions; there is no "both". Once a conversation starts it becomes a Dropdown at the left of the input bar: film or television icon, the kind, a chevron. A question asked after changing it is headed "Switched to TV Shows", an answer's own buttons stay with the kind it was asked in, and a request for the other kind gets one button that asks it again there. A request heads its answer the way a title heads a shelf: request, one or two sentences, then a `Rail` of `FilmCard` posters with a short overview, save and watched. "Show more" extends that row and "Different picks" adds a new one; both resend the request with "more" (`src/lib/follow-up.ts`), which the catalog answers without an AI turn. "Refine picks" goes to the composer, which is docked on a solid bar with its own room at the end of the page: nothing fades, and the last cards and buttons scroll clear of it.
- **`.toggle`** (`app.css`): every on/off control. Off is glass, on is solid white. Used by WatchActions, Rating, the taste buttons, Ask picks and Library. `Icon filled` never fills an open stroke such as the check: it gets bolder instead.
- **SeasonList:** on a show, the episodes of one season, chosen in a Dropdown. Information only: nothing to tick.
- **Dropdown:** the one menu for choosing from a list (Discover, Library, seasons). A pill that reads its label, or label and choice once one is made; a dark panel with a check beside the choice, in one to three columns by length, with a find box past 24 choices. On a phone it is a bottom sheet. Arrows, Home, End and first letters move, Escape closes and returns focus. Options can be grouped (years in decades): a group opens beside the list, or under its row in the sheet. The panel hangs from its pill, stays inside the page margin and opens upward when there is no room below. `look="label"` keeps the label on the pill where the page lists the choices itself; `look="row"` is a line of a sheet.
- **Sheet:** the one titled dialog (filters, More, viewing order): from the bottom on a phone, centred from 768px.
- **ScopeTabs:** All, Movies, TV Shows; `all={false}` where a page shows one kind (Discover). On phones they sit on the home pages, because the bottom bar has no room for Movies and TV Shows.
- **Navigation:** desktop links are 44px tall with a 36px pill drawn inside. Below 1024px the bottom bar has Home, Discover, Franchises, Library and More. More holds the footer's links (`src/lib/site-links.ts`) and the footer itself is not shown. Anything held to the bottom of the window stands on `--nav-h`, which includes the safe area.
- **Discover (`/discover`):** one row from 768px: kind, filters, Pick one for me, sort. The five filters are pills from 1280px and a Filters sheet below that. On a phone it is two full rows. Filters in use are listed under it, each removable, with Reset filters last. The first title of a page is the `FeatureCard`; the other 24 follow as landscape cards.
- **404:** `MissingScene`, an inline drawing, with Back to home and Discover. Other errors keep ErrorState.
- **Rating:** the viewer's own score. One glass pill ("Rate this", or a white star and "8/10") that opens ten white stars in a popover over the page (under the pill, above it when there is no room), so nothing moves; a click saves, the arrow keys choose and Enter saves, Remove clears. `compact` is a small translucent dark pill for the corner of artwork (Library, Rated). Gold stays reserved for the audience score.
- **Toast (`UndoToast`):** a compact `raised` panel with a green check, the confirmation, an optional quieter second line, a plain text action and a dismiss cross. 400 to 440px wide by its text, the full width between the gutters on a phone. Bottom centre on every screen, above the phone navigation and its safe area; below `lg` Back to top steps aside for it. An error is the same panel with an alert sign, announced at once. Undo only where there is something to take back. Ten seconds, held by hover or focus. One at a time, shown by `Toaster` in the layout: call the functions in `library-state.svelte.ts`, not the component.
- **SiteFooter:** compact and centred. A small drive-in at dusk (inline SVG: far hills, pines, a screen, one car) that fades out at both ends, with `Wordmark` alone in the open sky between the pines and the screen, just above the horizon. Below it About, Sources & Credits, Privacy, Terms and the copyright, nothing else. The wordmark is the name in wide capitals like a title card, with the two o's of Loom as the logo's red reels; it already carries the logo, so the camera is not repeated beside it. Links brighten on hover and focus. Provider logos and notices live on `/legal`. The links stay clear of **BackToTop**, a floating button that appears from halfway down.
- Sign-in pages (`src/routes/(auth)`): their own frame, without the site header or footer. From 1024px the left side is `static/loom.svg`, original artwork of film woven on a loom; phones never download it. Field (label, error, show-password), SubmitButton (the one red button), GoogleButton (Google's dark colours and mark), Notice, CheckEmail. Field and Notice are reused on Account.
- **`.chip-row`** (`app.css`): rows of pills, chips or tabs. One line that swipes on a phone, wrapping from 640px; `centerCurrent` keeps the chosen one in view. Short switches (Release/Story, Sort) stay whole. Library sections are a tab bar with a red underline on a phone, with the count and order below, and a segmented control from 640px.
- **Pagination:** Previous, "Page 2 of 4" and Next as links, 25 films a page on the `card-grid` (five across from 1024px). Discover and every Library section use it; Library keeps its section, order and page in the address.
- Others: WatchedMark, EmptyState, ErrorState, Skeleton (poster, landscape, line, block), SiteHeader (logo from `favicon.svg`, nav, link to search, sign-in; fixed bottom nav under 1024px), AccountMenu.

## Accessibility rules

WCAG 2.2 AA. Skip link first, one `<main id="main" tabindex=-1>`, labelled landmarks. `:focus-visible` is a 3px light outline with a canvas gap so it reads on any image; forced-colors uses `Highlight`. Icons are `aria-hidden`; icon-only controls need a label. No information on hover only. Reduced motion handled globally in `app.css` and by the carousel.
