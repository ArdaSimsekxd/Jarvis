# Problem log and daily Claude repair: design

Date: 2026-12-17 · Status: draft, waiting for owner approval · Size: small project

## Intent and why

Today Jarvis only learns about its own mistakes when the owner says
"yanlış anladın" in Telegram (`noteMiss` in `worker/src/hatalar.js`). The
planner already notices several failures by itself in `converse()`
(`worker/src/brain.js`), but it only writes them to Workers Logs with
`console.error`, where nobody looks.

The owner wants problems found and fixed without having to notice them, report
them or remember to ask. Claude should be the part that fixes them.

Success: Jarvis misreads a message. The next morning there is a pull request
that reproduces the problem in a test and fixes it. The owner's only job is to
review and merge it.

## Goals

1. Jarvis records the problems it detects, with the message that caused them.
2. A small, read-only, key-protected endpoint returns those records.
3. A daily Claude Code cloud task reads the records. For each fixable problem
   it writes a failing test, fixes the root cause, runs the test suite and
   opens one pull request.

## Non-goals

- Claude does not run inside Jarvis on every message. That would need the paid
  API.
- No Telegram digest and no `/sorunlar` command. The owner said they do not
  want to handle problems themselves.
- No export to `eval/cases.local.jsonl`, and no eval run in the cloud. Eval
  spends the shared 10,000-neuron daily quota. Unit tests (`node --test`) are
  free.

## Anti-goals

- Recording must never break or slow down a reply to the user.
- Real messages must never reach the public repo. The repo
  `ArdaSimsekxd/Jarvis` is public. Tests, commit messages and PR text use
  paraphrased messages only.
- Claude must never merge. Every change goes through the owner.

## Approaches considered

- **A. Jarvis records, Claude repairs in a scheduled cloud task (picked).**
  The owner's data stays private, and Claude works from the real message.
- **B. Read Workers Logs instead of adding recording.** Rejected. Logs hold no
  user message, so no test can be written from them, and free-plan retention
  is short.
- **C. Claude in GitHub Actions, triggered by issues.** Rejected. Issues on a
  public repo would expose the owner's messages.
- **D. Telegram digest for the owner.** Rejected by the owner. They want no
  manual step.

## Design

### Part 1: recording (worker)

New module `worker/src/sorunlar.js`:
`noteProblem(env, { kind, msg, reply, detail })`. It truncates `msg` to 300
characters and `reply` to 500. It calls PcHub with the new `sorun` op. All
errors are swallowed and logged. If `env.PC` is missing, it does nothing.

Problem kinds, each at the existing `console.error` site in `brain.js`:

| kind | where | meaning |
|---|---|---|
| `ai-down` | `converse` catch (~982) | model failed, not a quota error |
| `ai-quota` | same, `isQuotaError` | quota exhausted. Recorded so it can be counted, never "fixed" |
| `rescued` | ~997 | planner picked no action; a keyword rule did the job |
| `stalled` | ~1002 | planner promised without acting. Recorded only if the retry also produced no action |
| `leak` | `guardLeak` (~56) | command or action name leaked into the reply |
| `miss` | `noteMiss` in `hatalar.js` | owner said "yanlış anladın" (keeps its KV record too) |

PcHub (`worker/src/pc.js`) gets two internal ops, following `aiuse`:

- `sorun`: appends `{ at, kind, msg, reply, detail }`. It keeps the last 100
  entries and drops entries older than 30 days. Durable Object storage is used
  because KV's 1,000 writes/day free limit would not hold.
- `sorunlar`: returns entries with `at > since`.

### Part 2: endpoint

`GET /sorunlar?since=<ms>` with `Authorization: Bearer <SORUN_KEY>` returns
JSON. The endpoint is read-only.

- `SORUN_KEY` is a new GitHub secret, passed by `scripts/deploy_worker.sh` into
  `secret bulk`, like the existing optional secrets.
- If the secret is unset, the route answers 404 ("not set up").
- A wrong key returns 401. The key comparison is constant-time.
- The panel key is not reused, so a leaked cloud key cannot open the panel.

### Part 3: daily Claude task

A Claude Code scheduled cloud task (`/schedule`) runs daily at 04:30 Türkiye
time on the repo. The cloud environment holds the `JARVIS_URL` and `SORUN_KEY`
variables. Its instructions:

1. Fetch the last 24 hours. Skip `ai-quota`. If nothing is left, stop.
2. Group the entries by cause. For each cause that the code can fix:
   - Reproduce it in `worker/test/` with a paraphrased message.
   - Fix the root cause.
   - Run `cd worker && node --test`.
3. Open one PR on `claude/sorun-YYYY-MM-DD` describing each cause, using
   paraphrased messages only. Never merge. Leave causes it cannot fix as a
   short list in the PR, or open no PR if nothing is fixable.

## Left to the builder

- Exact call sites and field names, as long as recording stays fire-and-forget.
- Test layout, following `worker/test/*.test.js` conventions.
- The cloud task prompt wording, within the rules above.

## Owner actions needed

- Add the `SORUN_KEY` GitHub secret (any long random string). Claude can
  generate one.
- Confirm that the Claude GitHub app can access the Jarvis repo for cloud
  tasks.
