# TMDB off vs on, blind evaluation (2026-12-26)

Same 36 fresh prompts (written by a subagent that saw no repo code or earlier benchmark; 5 are multi-turn), run through the
companion **catalog path only** (`scripts/eval/ask.ts`, no model call), once with `TMDB_ENABLED=false` and once with `true`
(5,315 of 5,577 films enriched, embeddings rebuilt with TMDB text). Two independent judges rated every shown film
G/O/B/V without knowing which system was which (`blind-key.json` is the key; answers randomised X/Y per prompt).

| Judge | System   | Films | GOOD+OK | Violations | Better-answer wins |
| ----- | -------- | ----: | ------: | ---------: | -----------------: |
| A     | TMDB off |   197 |   60.9% |       9.6% |                  8 |
| A     | TMDB on  |   184 |   66.3% |       7.6% |                 10 |
| B     | TMDB off |   197 |   58.4% |      10.2% |                  8 |
| B     | TMDB on  |   184 |   65.2% |       7.6% |                 11 |

Ties: 18 (A), 17 (B). 12 of 36 answers were identical. Both judges agree on direction and size (about +6 to +7 points GOOD+OK,
about -2.5 points violations).

Limits, stated plainly:

- **The 80% GOOD/OK target is still not met** (65 to 66% with TMDB, about 58 to 61% without).
- This tests the catalog retrieval path, not the live model turn (not run: it would spend the shared free neuron allowance).
- Judges used film knowledge only (no web lookups); both flagged unanswerable prompts (cinema listings, TV series) as misses for
  both systems. Prompt sets differ from earlier rounds, so this is not like-for-like with the 54.5% / 9.7% baseline.
- Judges are models, not people.
