# Workers AI model comparison (2026-12-26)

Question: is `llama-3.3-70b-instruct-fp8-fast` (the previous default) the best free Workers AI model for the companion turn?

Method (`scripts/eval/model-compare.ts`): 10 prompts, each retrieved **once** (TMDB on), so every model gets the **identical candidate
list and identical messages** (system prompt, CATALOG with TMDB score and votes, VERIFIED line). One call per model per prompt, no
retry, `temperature 0.2`, `max_tokens 350`, the same `json_schema`. Each answer is scored by the app's own validator (JSON shape,
grounded titles and years, unverified claims about violence/supernatural/twists, invented ratings or another rating site).
Neurons are computed from the usage each response reports and Cloudflare's price table (dateModified 2026-12-23).

| Model                      | Calls | Valid | Avg picks / answer | Picks from retrieval's top 6 |    Avg latency | Neurons / call |
| -------------------------- | ----: | ----: | -----------------: | ---------------------------: | -------------: | -------------: |
| llama-3.3-70b-instruct-fp8 |     7 |   7/7 |                1.7 |                          0.7 |          2.8 s |           62.5 |
| llama-4-scout-17b-16e      |     7 |   7/7 |                4.7 |                          2.6 |         11.3 s |           55.0 |
| **mistral-small-3.1-24b**  |     6 |   5/6 |                5.8 |                          3.8 |          3.7 s |           75.5 |
| gemma-4-26b-a4b-it         |     7 |   0/7 |                  0 |                            0 |          7.9 s |           26.7 |
| gpt-oss-20b                |     6 |   0/6 |                  0 |                            0 |          2.3 s |           43.5 |
| glm-4.7-flash              |     6 |   0/6 |                  0 |                            0 | 30 s (timeout) |            n/a |

What the numbers say, and what they do not:

- **Llama 3.3 70B** produced well-formed JSON but answered "Not found" with no picks for 3 of 7 prompts (plot twist, "like" a
  named film, horror without the supernatural) and wrote prose instead of picks for a fourth, although the candidates fit. The app
  then tops the list up from retrieval, so the viewer still sees films, but the model contributed nothing on those turns.
- **Mistral Small 3.1 24B** picked 5 to 6 films nearly every time, replies of about two sentences, cost per call 21% above llama
  and well inside the reservation. Its one rejected answer was the validator working: it said a film "has a twist" when the request
  never verified twists.
- **Llama 4 Scout** is as valid and a little cheaper, but 11 s average latency sits against the 12 s request timeout.
- **gemma-4, gpt-oss-20b, glm-4.7-flash**: no usable answer in this harness. gemma and gpt-oss returned something the shared
  parser read as an invalid JSON shape (they may answer in another response layout, not tested further), glm timed out at 30 s.
  This is "not usable as wired today", not a verdict on those models.
- **Run cut short**: from the 8th prompt on every call returned HTTP 429 (the shared daily allowance of 10,000 neurons was
  exhausted, 1,724 neurons were spent by this run). Prompts 8 to 10 were not compared. No further calls were made that day.
- Only a **quality proxy** is measured (validity, picks produced, agreement with the retrieval ranking). No judge read these
  replies for fit, so "Mistral is better" means "more complete and valid on the same inputs", not "wiser".
- n is 6 or 7 per model; treat differences as indications.

Decision: default changed to `@cf/mistralai/mistral-small-3.1-24b-instruct` (`MODEL` in `src/lib/server/ai/workers-ai.ts`), priced in
`NEURONS`. To go back, change that constant; the other two priced models are in the table for the same reason. Re-run the comparison
on a day with free allowance, with more prompts, before relying on it.
