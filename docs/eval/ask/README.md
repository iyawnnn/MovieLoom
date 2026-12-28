# Ask MovieLoom: modes and relevance, before and after (2026-12-28)

20 fresh requests and 3 reported ones ([data/bench/ask.json](../../../data/bench/ask.json)): both modes, English, Filipino and Taglish,
"like X" across media, moods, themes, exclusions, follow-ups, Show more, Different picks, and titles we do not hold. Development
catalog (6,203 films, 516 shows), same model before and after (`mistral-small-3.1-24b-instruct`), real AI turns.

|                                     |       Before |        After |
| ----------------------------------- | -----------: | -----------: |
| Titles shown                        |          151 |          126 |
| Clearly fits the request            |     41 (27%) |     67 (53%) |
| Acceptable                          |     37 (25%) |     44 (35%) |
| Does not fit                        |     73 (48%) |     15 (12%) |
| Wrong medium                        |            6 |            0 |
| Repeats inside a conversation       |            0 |            0 |
| Latency of an AI turn, median / p95 | 8.3 / 15.1 s | 5.2 / 15.5 s |
| Neurons per model call              |          ~70 |          ~75 |

Show more and Different picks made no model call in either run.

## Limits

- One judge, a model (the one that made the change), on film knowledge alone. Picks were pooled and sorted without a system label, but
  the judge had seen both outputs. Read the direction, not the decimals. "Like Whiplash" is
  left out of the counts because its baseline run is missing.
- Two "after" answers (M01, R1) are from a rerun: their first replies were rejected for claiming a twist nobody had checked. Such a
  sentence is now removed instead of asking the model again. That fix, the smaller candidate list (12, not 16) and the rule that
  leaves out unreleased titles came after the main run, so they were checked on those two requests, the catalog benchmark and unit
  tests, not on a full live run.
- The day's shared allowance of 10,000 neurons ran out during this work (6,451 counted in these runs, before and after together).
  The last catalog run therefore had neither the model nor embeddings: every request was still answered in the right medium, with
  visibly weaker picks for described requests.
- Weakest: endings and moods that no keyword records ("sad but hopeful"), "like X with more of Y", and small shelves. The catalog has
  no Nordic shows, so that request now says so instead of offering others.
- p95 did not improve: it is the provider's own time.
