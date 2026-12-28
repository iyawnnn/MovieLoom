# Personalization, For You, and session-only assistant chats

## What is learned, and from what

A small content-based profile, computed from signals the account already has plus a few new ones. No model is trained, no paid
ML, no live AI call: `getForYouShelf` (`src/lib/server/personal/recommend.ts`) runs on SQL and the film embeddings already stored.

| Signal                          | Source                                           | Weight (base)         | Half-life |
| ------------------------------- | ------------------------------------------------ | --------------------- | --------- |
| Favorite                        | library                                          | +5                    | 365 days  |
| Rating 1 to 10                  | library                                          | ((v − 5.5) / 4.5) × 4 | 365 days  |
| "More like this" / "Not for me" | `user_signal` kind like / dislike                | +4 / −5               | 270 days  |
| Watchlist                       | library                                          | +2                    | 120 days  |
| Watching a show                 | library                                          | +2                    | 120 days  |
| Watched                         | watch events                                     | +1.5                  | 180 days  |
| Opened a film page              | `user_signal` kind view                          | 0.4 × log2(1 + count) | 21 days   |
| Found a film by searching       | `user_signal` kind search                        | 0.4 × log2(1 + count) | 21 days   |
| Theme asked of the assistant    | `user_interest` (genre / concept / origin names) | up to 6, × 0.8        | 30 days   |

Explicit signals outweigh casual ones. Until a viewer has at least 3 explicit signals the row is **popular and well rated**, said
to be so; it is never presented as personal.

## How a row is built

One profile covers films and shows; the row on `/` picks from both, on `/movies` and `/tv` from one.

1. Positive anchors (strongest signals) give a centroid of their embeddings (`avg(embedding)` in SQL; skipped without pgvector).
2. Candidates are the nearest films to that centroid plus the top-quality films, with a quality floor when TMDB data is on.
3. Score = 0.35 content match (genre, decade, language, director facets, cosine against the profile) + 0.30 semantic similarity +
   0.35 weighted rating and audience size − 0.4 × rejected-likeness.
4. Diversity: maximal-marginal-relevance (λ 0.35) plus explore slots for well-rated films outside the viewer's top three genres,
   so the row does not collapse into one genre.
5. Left out: anything watched, anything already in the library (favorite, rated, watchlist), anything the viewer reacted to.
   Watched films stay reachable by search, film pages, the library and franchise orders.

Reasons shown are evidence only: "Popular and well rated", "More from {director}", "Because you like {genre}", "Something
different: well rated, outside your usual picks".

The home page's rotating rows are ordered by the same profile (`chooseShelves`): the top half by interest, the rest rotated by day.

### Refreshing the row

The refresh button asks `POST /api/for-you` for another selection: the same model and signals, minus the films already shown in this tab (up to 240 ids in `sessionStorage`, tagged by account, cleared on sign-out). It only reads, makes no AI call and is limited to 10 a minute per account. When fewer than a full row of suitable films is left it starts over, without the row on screen, and says so.

## Privacy and control

- Per account: every statement is keyed by `user_id`; tests check that two accounts never see each other's signals.
- Stored: film id + signal kind + a count, and theme names. Never chat text, never queries.
- **Reset** (Account page, "Reset my recommendations"): deletes `user_signal` and `user_interest` rows and stamps
  `user_taste.reset_at`, after which older library signals are ignored for taste. The library and watched films are untouched and
  watched films remain excluded.
- Account export includes `signals` and `interests`; account deletion removes them (foreign keys cascade).

## Assistant chats live in the browser tab

- A conversation is kept in `sessionStorage` (`src/lib/chat-session.ts`, key `ml-ask-session`): it survives navigation, refresh,
  a film page and switching to another browser tab, and is gone when the tab closes.
- It is tagged with a one-way tag of the account (`chatOwner` from the root layout; never the account id). Signing out or into
  another account drops it (`syncChatSession` in the layout and `clearChatSession` on sign-out). "New chat" clears it.
- The server keeps nothing: `/api/companion` takes history, shown films and intent from the request, as the signed-out path
  always did. An old client's `conversationId` is ignored. Per-day ask counters (numbers only) remain for abuse limits.
- For personalization the server derives theme names from the reply's parsed intent (`personal/interests.ts`) and stores only those.

## Stored conversations from before this change: cleanup needs your approval

Nothing was deleted or dropped. The tables `conversations` and `conversation_messages` still exist and still hold chats saved
before this change; nothing writes to them any more, no page reads them, and the account export still includes them
(`companion/legacy-chats.ts`); account deletion still removes an account's rows.

To remove them for good, after approval, in a new migration:

```sql
-- Review first: select count(*) from conversations; select count(*) from conversation_messages;
DROP TABLE conversation_messages;
DROP TABLE conversations;
```

then delete `legacy-chats.ts`, the export lines in `library/index.ts`, and the two tables from `schema.ts`. A softer option is
to delete rows only: `DELETE FROM conversations;` (messages cascade).
