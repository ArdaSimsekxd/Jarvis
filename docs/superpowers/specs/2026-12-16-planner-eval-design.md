# Planner eval: design

Date: 2026-12-16 · Status: draft, waiting for owner approval

## Intent and why

Jarvis turns a free-form Turkish Telegram message into actions. Regex rules
handle a few message types first. Everything else goes to the LLM planner:
`plannerPrompt` + `PLAN_SCHEMA` → `parsePlan` → leak guard and rescue rules
→ `toSteps` → `run`, all inside `converse()` in `worker/src/brain.js`.

Today nobody measures how often that chain picks the right action. ROADMAP
task 10 already notes that the live model's behaviour on incomplete messages
still needs testing. The owner wants two things:

1. Learn LLM evaluation hands-on: fixed cases, a scored run, and a
   before/after comparison.
2. Improve Jarvis by turning prompt and model changes from guesswork into
   measured changes.

Success: the owner edits the planner prompt, or switches `AI_MODEL`, then runs
one command and sees whether accuracy went up or down, and on which cases.

## Goals

- A case file: Turkish message, optional history and time, and the expected
  outcome.
- A runner that sends each case through the real `converse()` with the real
  Workers AI model and records what Jarvis would have done.
- A scorer that prints overall and per-category accuracy, a list of failures,
  and the median model latency.
- A comparison of two saved runs that shows which cases flipped.
- `--model` to try another Workers AI text model on the same cases.

## Non-goals

- Grading the wording of chat replies, i.e. no LLM-as-judge. Only the chosen
  actions are scored.
- Executing real commands. Canvas, mail, KV, Telegram and fitness are never
  touched.
- A second provider (Groq etc.). See Approaches.
- CI integration. The run spends the shared daily quota, so it stays manual.
- A web dashboard. The output is terminal output plus a JSON file.

## Anti-goals (failure even if it "works")

- Live Jarvis runs out of quota because of an eval run.
- A real personal message, or the API token, lands in the public repo or in
  console output.
- The eval tests a copy of the planner logic that drifts from production.

## Constraints

- **Quota:** Workers AI free plan, 10,000 neurons a day, shared with live
  Jarvis. Resets 00:00 UTC (03:00 Turkey). `kota.js` prices Llama 3.3 70B
  at [26668, 204805] neurons per million tokens (in, out). The planner prompt
  is about 14.5k characters, which comes to about 150 neurons per message
  (`MESSAGE_NEURONS`).
- **The repo is public** (CLAUDE.md). Real messages and results stay local
  and gitignored.
- **Dependencies:** Node built-ins only, matching `worker/` (no packages).
- **Determinism:** `plannerPrompt` embeds the current time. Each case runs at
  a fixed `now`, so the prompt is identical across runs and the cache works.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| A | **Workers AI only (picked)** | Measures exactly the model Jarvis runs. Limited to about 30 fresh cases per run. Cached answers make re-scoring free. |
| B | Workers AI + Groq free tier | Planned for fast prompt iteration. Dropped: Groq's free Llama 3.3 70B allows ~100k tokens/day. At ~5k tokens per case that is ~20 cases a day, fewer than Workers AI. Adds a second API and key for no gain. |
| C | Groq only | Spares Jarvis's quota, but measures a different deployment of the model, and the case budget is even smaller. |

The owner delegated the choice. A was picked once the Groq limit was checked.

## Design

### Files

```
worker/eval/
  README.md               how to run, in Turkish like the main README
  cases.example.jsonl     ~30 synthetic cases, committed
  cases.local.jsonl       real cases, gitignored (optional)
  run.js                  runner + scorer
  compare.js              diff two result files
  .cache/                 gitignored, one JSON file per model answer
  results/                gitignored, one JSON file per run
worker/test/eval.test.js  unit tests for matching and scoring, no network
```

`node --test` (Node 24) picks up `*.test.js` and similar names anywhere, not
only in `test/`. `eval/run.js` and `eval/compare.js` do not match that
pattern, so they stay out of the normal test run.

### Case format (one JSON object per line)

```json
{"id":"hatirlatma-01","cat":"hatirlatma","msg":"yarın 9'da ilaç içmeyi hatırlat","expect":{"run":[{"command":"hatirlat","args":"/09:00/"}]}}
{"id":"belirsiz-01","cat":"eksik-bilgi","msg":"bana hatırlat","expect":{"run":[],"say":true}}
{"id":"onay-01","cat":"onay","msg":"bilgisayarı kapat","expect":{"confirm":true}}
```

- `now` (optional): `"2026-11-14 11:10"` in Turkey time. Default is the
  same `NOW` as `test/brain.test.js`.
- `history` (optional): `[{ "u": "...", "a": "..." }]`, seeded into
  `HISTORY_KEY` in the fake KV. A missing `t` is set to `now` minus 5
  minutes, so `sinceLast` never adds the "new topic" note by accident.
- `expect` keys, all optional:
  - `run`: the commands that should run, in order. `command` must match
    exactly. `args` is either an exact string or a `/regex/` string.
    `[]` means no command may run. When a step's `args` is an array
    (e.g. several fitness days), `args` in the case may be an array too,
    matched element by element.
  - `confirm: true`: Jarvis must ask for a "yes" instead of acting
    (`PENDING_KEY` set, no destructive command run).
  - `say`: Jarvis must answer with text only: no `run` call and no pending
    confirmation. `true` accepts any reply except `AI_DOWN`, including
    `NOT_UNDERSTOOD`. A `/regex/` string also requires the reply text to
    match it, e.g. `"/saat/"` for "saat kaçta hatırlatayım?".

### Outcome categories per case

- `pass`: everything in `expect` holds.
- `wrong`: a command ran, but a different one than expected.
- `extra`: all expected commands ran, plus unexpected ones.
- `missed`: an expected command never ran.
- `bad-confirm`: confirmation was expected but not asked, or asked but not expected.
- `error`: model error, timeout or unparseable plan (`AI_DOWN`).

### Runner flow (`node eval/run.js [--cases file] [--model id] [--max-calls 30]`)

1. Read `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` from the
   environment. Never print them.
2. For each case, build a fake `ctx` like `fakeCtx` in `test/brain.test.js`:
   in-memory KV, fixed `now`, fake `send`, `typing` and `record`, and a
   `reminders` stub. Every case shares one fixed seed: the test schedule,
   two reminders and `booked` set, so delete and fitness paths are
   reachable. `run`, the third argument to `converse(input, ctx, run)`,
   records each step and returns a short placeholder string instead of
   executing. `ctx.ai.talk` is left out, so the chat-reply calls
   (`chatAnswer`, `speakResults`) cost no quota. Only the planner is scored.
3. `ctx.ai.chat` sends the request through the **production request shaping**
   (`aiChat` in `src/index.js`: model, temperature, `response_format`), with
   `env.AI.run` replaced by a call to the Workers AI REST endpoint
   `POST /accounts/{id}/ai/run/{model}`. Export `aiChat` rather than copying
   it, so the eval cannot drift from production. `--model` sets
   `env.AI_MODEL`. The fake env has no `PC`, so `countUse` returns at once
   and nothing reaches the live quota counter or Telegram.
4. Cache: the key is a hash of model + messages + options. On a hit, there is
   no network call and no quota use. On a miss, call the API, then store the
   answer, its latency and the token usage.
5. Budget: count uncached calls. A case can make up to four calls:
   `askJson` falls back once without a schema, and the `stalls` retry calls
   `askJson` again. Stop starting new cases once
   `--max-calls` is reached; those cases are reported as `skipped`, not
   failed. `converse` catches model errors and returns `AI_DOWN`, so the
   REST wrapper itself records any error per case. That record marks the
   case `error`. On a quota error (`isQuotaError`), stop immediately.
6. Score each case, print a summary table (per category: n, pass %, failures),
   failure details (message, expected, got), median latency, and the estimated
   neurons spent (via `callNeurons`).
7. Write `results/<date>-<model>-<git short hash>.json`, holding the
   per-case outcomes and the summary.

### Compare (`node eval/compare.js old.json new.json`)

Prints the pass-rate change overall and per category, then lists the cases
that went fail→pass and pass→fail.

### Starter cases

About 30 synthetic cases spread across: food menu, classes, homework,
reminders (add/list/delete), fitness, bus, mail, web search, missing
information, confirmation of destructive actions, multi-action messages,
plain chat, and follow-ups that rely on history ("evet" after an offer).
Expected values come from today's code and README behaviour. Cases the
regex pre-rules catch are kept on purpose, because they cost no quota and
guard those rules too.

Real failures can be added to `cases.local.jsonl` by hand. `/hatalar`
already lists the messages the owner marked as misunderstood.

## Decided with the owner

- Build experiment 1 from the suggestion list: a planner eval.
- Approach and all technical choices delegated to Claude ("go with your
  recommendation").

## Claude's calls (correctable)

- Lives in `worker/eval/` inside the Jarvis repo, not a new repo, so it
  imports the real planner code.
- Workers AI only (see Approaches).
- Scores actions, not reply wording.
- Default budget: 30 uncached calls per run, about 4,500 neurons, under half the daily quota.
- No chat-model calls (`ctx.ai.talk` absent); one shared fixture seed for all cases.
- `say: true` passes on any text-only reply except `AI_DOWN`; stricter cases use a regex.
- Synthetic committed cases + gitignored local cases, because the repo is public.
- This design doc is in English. Following the repo's CLAUDE.md, code
  comments, test names, commits, the branch name (`planlayici-eval`) and the
  eval README are in Turkish.

## Left to the builder

- The exact `command`/`args` each starter case expects. Read them off
  `toSteps` and the command table, and verify each by a cached run.
- Workers AI REST response shape: `result.response`, plus `result.usage`
  when present. Map it to what `aiChat` expects from `env.AI.run`.
