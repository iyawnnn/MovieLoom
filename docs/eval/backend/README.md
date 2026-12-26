# Backend intelligence round: blind evaluation (2026-12-26)

**Prompts:** 40 (`eval-prompts.json`), written by a subagent that saw no repository code, no earlier benchmark and none of my
development prompts. Topics: plot twists, psychological thrillers "like X", non-supernatural horror, less violent, 2000s rom-coms,
new rom-coms, new and upcoming releases, Filipino recommendations in English (one in Taglish), "more / don't repeat"
conversations (5, multi-turn), franchise discovery, taste-based, hidden gems, feel-good, time travel, top-rated. 54 turns in all.

**Systems (answers randomised X/Y per prompt; `blind-key.json` is the key):**

- `base`: the last pushed commit (222a223: TMDB on, old retrieval, old ranking, "Show mature films" off) run against today's data.
- `new`: this branch. Both run through the **catalog path only** (`scripts/eval/ask.ts`, TMDB on, no model turn: the shared free
  neuron allowance was exhausted by the model comparison, HTTP 429). Reply text, ratings and reasons were stripped from what the
  judges saw, so they judged only the films, from their own film knowledge, with no web access.

**Judges:** two independent subagents, same rubric (G good, O ok, B bad, V violates an explicit constraint, U cannot judge, left out
of scoring). Judge B was told to be strict. `node scripts/eval/score-blind.ts blind-key.json judge-A.json judge-B.json`.

| Judge | System | Films | GOOD+OK |  GOOD | Violations | Empty answers | Better-answer wins |
| ----- | ------ | ----: | ------: | ----: | ---------: | ------------: | -----------------: |
| A     | base   |   210 |   51.9% | 25.2% |       9.0% |             9 |                  2 |
| A     | new    |   260 |   82.3% | 52.3% |       5.4% |             2 |                 26 |
| B     | base   |   202 |   47.0% | 23.8% |       9.4% |             9 |                  2 |
| B     | new    |   242 |   79.8% | 51.2% |       5.0% |             2 |                 27 |

(Ties: 12 and 11 of 40.) The earlier TMDB round (36 different prompts, `../tmdb/README.md`) measured 65 to 66% GOOD+OK for the then
best system; this round's base system scores lower on a harder, differently-worded set, so compare base to new, not to that round.

## Against the targets

- **GOOD+OK ≥ 80%:** judge A 82.3%, judge B (strict) 79.8%. Met by one judge, missed by 0.2 points by the other. Honest summary:
  about 80%, not comfortably above it. Judges are models, not people; 40 prompts is a small sample.
- **No known explicit-exclusion violations: NOT met.** 5.0 to 5.4% of films were marked V. They come from two prompts the new
  system got wrong (an unparsed "rom coms of the 2000s, 2001-2009" and "hidden gems from the last decade" returning old classics)
  and "upcoming" lists that include a 2026 Christmas film that may already be out. No V was marked in the non-supernatural or less-violent
  prompts; the V marks are all wrong-era or wrong-genre, none is an explicit-content one (judges were not asked to hunt for adult
  content, so this is absence of reports, not proof).
- **After the run** I fixed what the judges exposed, in general parsing rules and not per prompt: "rom coms", year ranges
  ("2001-2009"), "the last decade / past N years", lower-case franchise names when the request is about watch order ("get into
  marvel"), "I loved X" and "X or Y" taste anchors, "other" no longer read as "more", "story flips" as a twist phrase. These are
  checked by unit tests and by re-running the same prompts by hand; **they are not re-measured on fresh prompts**, so the
  numbers above are the pre-fix numbers.

## What is still weak (seen in the answers)

- "Horror for someone who scares easily" returns scary classics: gentle-horror intent is not understood.
- Taste anchors with two films ("loved Parasite and Knives Out") use the first film only and the similarity is thin.
- Prompts with no recognisable topic words ("story flips in the last 20 mins") rely on phrase lists.
- The model turn was **not** evaluated (no neuron allowance). All numbers are the retrieval and ranking the viewer sees as the
  card list; the model only writes two sentences and picks among those films.
- Latency measured from a development machine over the public Neon endpoint: about 5 s per turn for the catalog path. Production
  runs next to the database; it was not measured.
