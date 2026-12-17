# Problem log and daily Claude repair: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jarvis records the planner failures it detects. A read-only endpoint
serves those records. A daily Claude Code cloud task turns them into
test-backed fix PRs.

**Architecture:** A new pure module `worker/src/sorunlar.js` owns the record
shape and the limits. `PcHub` stores the list in Durable Object storage (`sorun`
and `sorunlar` ops, the same pattern as `aiuse`). `converse()` reports problems
through a new optional `ctx.problem`. `GET /sorunlar` is guarded by a new
`SORUN_KEY` secret.

**Tech Stack:** Cloudflare Worker (plain ES modules, no npm deps), `node:test`,
bash deploy script, GitHub Actions, Claude Code `/schedule`.

**Spec:** `docs/superpowers/specs/2026-12-17-problem-log-design.md`

## Global Constraints

- Code comments, test names, commit messages and branch names are in Turkish
  (CLAUDE.md). Branch: `sorun-kaydi`. Never push to `main`.
- Before every commit, run `cd worker && node --test` and
  `python -m unittest discover tests`.
- Recording must never throw into `converse()` or delay a reply. Every call
  site goes through `noteProblem`, which catches.
- Limits: `msg` 300 chars, `reply` 500, `detail` 200. Keep the last 100
  entries and drop entries older than 30 days.
- Kinds: exactly `ai-down`, `ai-quota`, `rescued`, `stalled`, `leak`, `miss`.
- `console.*` must not log message text. The repo is public and logs carry
  no personal data.
- No KV writes for this feature, because of the 1,000 writes/day limit.

## Review Focus

1. A quota-exhausted day: every message hits `AI_DOWN`. Expect `ai-quota`
   entries, no exception, and the list still capped at 100 (Task 1 cap test
   plus the Task 2 quota test).
2. PcHub missing or throwing (eval runner, local dev): the reply must be
   unchanged (Task 2 test "kayıt hata verirse cevap değişmez").
3. `GET /sorunlar` with no `Authorization` header, a wrong key, or a key of a
   different length: 401, without crashing in the compare (Task 3).
4. `SORUN_KEY` unset in production: 404, so the endpoint does not exist
   (Task 3).
5. `since` missing or non-numeric: treated as 0 and returns everything
   (Task 3).

---

### Task 1: Record shape and PcHub storage

**Files:**
- Create: `worker/src/sorunlar.js`
- Modify: `worker/src/pc.js` (internal op chain, next to `aiuse`)
- Modify: `worker/src/index.js` (`context()`: add `problem`)
- Test: `worker/test/sorunlar.test.js` (new), `worker/test/pc.test.js`

**Interfaces:**
- Produces from `sorunlar.js`:
  - `PROBLEM_KINDS`, `PROBLEM_MAX = 100`, `PROBLEM_DAYS = 30`
  - `addProblem(list: Array, item: {kind, msg?, reply?, detail?}, now: number) → Array`.
    Pure. An unknown kind returns `list` unchanged. A stored entry is
    `{ at: now, kind, msg, reply, detail }` with the truncation limits
    applied; missing fields become `""`.
  - `problemsSince(list: Array, since: number) → Array`: the entries with
    `at > since`.
  - `noteProblem(ctx, item) → Promise<void>`. Does nothing if `ctx.problem`
    is missing. Otherwise it awaits `ctx.problem(item)`; on error it logs
    `console.error("sorun kaydedilemedi", err?.message)` and returns.
- Produces from `pc.js`:
  - op `sorun` with body `item` → `{ ok: true, count }`
  - op `sorunlar` with body `{ since }` → `{ items }`
  - storage key `"sorunlar"`
- Produces in `context()`: `problem: env.PC ? (item) => pcCall(env, "sorun", item) : null`

- [ ] **Step 1: Write the failing tests** in `test/sorunlar.test.js`:
  - `"sorun kaydı: sınırlar uygulanır"`: `addProblem([], {kind:"rescued", msg:"a".repeat(400), reply:"b".repeat(600), detail:"c".repeat(300)}, 5)` gives one entry with `at === 5` and lengths 300/500/200.
  - `"sorun kaydı: bilinmeyen tür yok sayılır"`: `addProblem([], {kind:"x"}, 1)` deep-equals `[]`.
  - `"sorun kaydı: en fazla 100 ve 30 gün"`: after 120 adds, `length === 100` and the oldest kept is the 21st. An entry with `at = now - 31 days` is dropped on the next add.
  - `"sorun kaydı: since sonrası döner"`: `problemsSince` with entries at 1, 2, 3 and `since = 2` returns only `at === 3`.
  - `"noteProblem: kayıt hata verirse sessiz kalır"`: `ctx.problem` rejects, `noteProblem` resolves `undefined`. Also with `ctx = {}`.
- [ ] **Step 2: Add a test in `test/pc.test.js`**, `"PcHub: sorun kaydı ve okuma"`. Call `internal(hub, "sorun", {kind:"miss", msg:"m"})` twice, then `internal(hub, "sorunlar", {since:0})`. Expect `items.length === 2` and kind `"miss"`.
- [ ] **Step 3: Run the tests and confirm they fail.** Run: `cd worker && node --test test/sorunlar.test.js test/pc.test.js`. Expected: FAIL (module not found, op unknown).
- [ ] **Step 4: Implement `sorunlar.js`, the two ops in `pc.js` and `context().problem` in `index.js`.** The ops use `addProblem(await storage.get("sorunlar") ?? [], body, Date.now())` and `storage.put`. Add a top-of-file Turkish comment in `sorunlar.js` that says why the list lives in PcHub and not KV.
- [ ] **Step 5: Run the tests and confirm they pass.** Run: `cd worker && node --test`. Expected: all pass.
- [ ] **Step 6: Commit.** Message: `Sorun kaydı: PcHub'da sorun listesi`.

### Task 2: Report problems from `converse()`

**Files:**
- Modify: `worker/src/brain.js`: `guardLeak` (~53); the `converse` catch (~982); rescue (~997); the stall retry block (~1001-1015); the `noteMiss` call (~978); import `isQuotaError` from `./ai.js` and `noteProblem` from `./sorunlar.js`
- Test: `worker/test/brain.test.js`

**Interfaces:**
- Consumes: `noteProblem(ctx, item)` from Task 1.
- Changes: `guardLeak(plan)` now returns the leaked name (`leak.name ?? "komut"`), or `null`. Its behaviour is otherwise unchanged.

Call sites. `msg` is always the user `message`:

| kind | condition | extra fields |
|---|---|---|
| `ai-quota` / `ai-down` | planner `askJson` throws; `isQuotaError(err)` picks the kind | `detail: err?.message` |
| `leak` | either `guardLeak` call returns a name | `detail: name`, `reply` = reply before clearing (capture it before the call) |
| `rescued` | `rescued` is set | `detail: rescued.ad` |
| `stalled` | after the retry, `!plan.actions.length && !plan.chat` | `reply: plan.reply` |
| `miss` | `noteMiss(...)` resolved `true` | `msg` = the previous turn's `u`, `reply` = its `a`, `detail` = the current message |

- [ ] **Step 1: Write the failing tests** in `brain.test.js`. Use `fakeCtx` plus a `problems` array collector (`ctx.problem = async (p) => problems.push(p)`). Tests:
  - `"sorun: planlayıcı işlem seçmezse rescued kaydedilir"`: planner answer with no actions for "yarın yemekte ne var". Expect one entry `{kind:"rescued", detail:"yemek"}`.
  - `"sorun: yapay zekâ hata verirse ai-down"`: the model throws `new Error("x")`. Expect kind `ai-down`.
  - `"sorun: kota hatası ai-quota olarak kaydedilir"`: the model throws an error that `isQuotaError` accepts (copy the shape from `test/kota.test.js`). Expect kind `ai-quota`.
  - `"sorun: cevapta işlem adı sızarsa leak"`: planner reply `"fitness_liste yazabilirsin"`. Expect kind `leak`, `detail` `"fitness_liste"`.
  - `"sorun: yeniden sorulduktan sonra hâlâ iş yoksa stalled"`: both answers promise ("kontrol ediyorum") with no actions. Expect kind `stalled`.
  - `"sorun: kayıt hata verirse cevap değişmez"`: `ctx.problem` rejects. Replies deep-equal the replies from the same case run without `ctx.problem`.
  - `"sorun: yanlış anladın miss olarak kaydedilir"`: history `[{u:"otobüs",a:"hava güzel"}]`, message "yanlış anladın". Expect `{kind:"miss", msg:"otobüs", reply:"hava güzel"}`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run: `cd worker && node --test test/brain.test.js --test-name-pattern="sorun"`. Expected: FAIL, `problems` empty.
- [ ] **Step 3: Implement the call sites from the table above.** Keep the existing `console.error` lines.
- [ ] **Step 4: Run the full worker suite.** Run: `cd worker && node --test`. Expected: all pass, including the eval tests (`test/eval.test.js`; the eval ctx has no `problem`).
- [ ] **Step 5: Commit.** Message: `Sorun kaydı: planlayıcının fark ettiği hatalar kaydedilsin`.

### Task 3: `GET /sorunlar` endpoint and the secret

**Files:**
- Modify: `worker/src/sorunlar.js` (add `serveProblems`)
- Modify: `worker/src/index.js` `fetch` (route before the panel routes)
- Modify: `scripts/deploy_worker.sh` (`--arg SORUN_KEY "${SORUN_KEY:-}"` in the `jq` list)
- Modify: `.github/workflows/deploy-worker.yml` env: `SORUN_KEY: ${{ secrets.SORUN_KEY }}` with an "isteğe bağlı" comment
- Modify: `README.md` (one bullet in the Yapı/security part: what is recorded, who can read it, 30 days / 100 entries); `CLAUDE.md` (one sentence in the brain section about `ctx.problem` and `/sorunlar`)
- Test: `worker/test/sorunlar.test.js`

**Interfaces:**
- Produces: `serveProblems(request: Request, env, read: (since:number) => Promise<{items}>) → Promise<Response>`.
  - Returns 404 if `!env.SORUN_KEY || !env.PC`.
  - Returns 405 if the method is not GET.
  - Returns 401 unless `Authorization` equals `Bearer <SORUN_KEY>`.
  - Otherwise returns 200 JSON `{ items }`, with `since = Number(url.searchParams.get("since")) || 0`.
- Key compare: SHA-256 both strings with `crypto.subtle.digest`, then XOR-compare the bytes. This gives the same length and constant time, and works in both Node and Workers.
- Route in `index.js`: `if (url.pathname === "/sorunlar") return serveProblems(request, env, (since) => pcCall(env, "sorunlar", { since }));`

- [ ] **Step 1: Write the failing tests:**
  - `"/sorunlar: anahtar yoksa 404"`
  - `"/sorunlar: yanlış, eksik ya da farklı uzunlukta anahtar 401"` (three requests)
  - `"/sorunlar: POST 405"`
  - `"/sorunlar: doğru anahtarla liste döner"`: `read` receives `since === 7`
  - `"/sorunlar: since sayı değilse 0"`
- [ ] **Step 2: Run the tests and confirm they fail.** Run: `cd worker && node --test test/sorunlar.test.js`. Expected: FAIL, `serveProblems` not exported.
- [ ] **Step 3: Implement `serveProblems`, the route, the deploy wiring and the docs.**
- [ ] **Step 4: Run both suites.** Run: `cd worker && node --test`, then `python -m unittest discover tests`. Expected: all pass. Some repo test may check that the deploy script secrets and the workflow env match; if so, it must pass too.
- [ ] **Step 5: Commit.** Message: `Sorun kaydı: /sorunlar okuma adresi ve SORUN_KEY`.
- [ ] **Step 6: Push and open a PR.** Push `sorun-kaydi` and open the PR with `gh pr create`. The body summarises Tasks 1-3 and links the spec. Do not merge; the owner merges.

### Task 4: Go live and schedule the daily Claude task (after the owner merges)

Operations only, no repo code.

- [ ] **Step 1: Generate the key.** Generate a 48-char random key locally (`node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"`). Have the owner add it as a GitHub secret with `gh secret set SORUN_KEY` (piped from stdin, never printed to chat). Then re-run the deploy workflow (`gh workflow run deploy-worker.yml` if it has `workflow_dispatch`; otherwise the next worker merge deploys it).
- [ ] **Step 2: Verify the endpoint.** `curl -s -o /dev/null -w "%{http_code}" <JARVIS_URL>/sorunlar` gives `401`. With the key it gives `200` and `{"items":[...]}`. Get the URL from the Telegram webhook (`getWebhookInfo`) or the Cloudflare dashboard.
- [ ] **Step 3: Create the scheduled task with the `schedule` skill.** Daily at 01:30 UTC (04:30 TR) on repo `ArdaSimsekxd/Jarvis`, with env `JARVIS_URL` and `SORUN_KEY`. The task prompt must state each rule from spec Part 3:
  - fetch the last 24 h
  - skip `ai-quota`
  - stop silently if nothing is left
  - group the entries by cause
  - for each fixable cause: write a failing test in `worker/test/` using a paraphrased message, fix the root cause, run `cd worker && node --test` and `python -m unittest discover tests`
  - open one PR on `claude/sorun-YYYY-MM-DD` using paraphrased messages only
  - never merge, never deploy, never print message text in logs
  - follow `CLAUDE.md`
- [ ] **Step 4: Trigger one run by hand.** Confirm it either stops ("no problems") or opens a PR. Report the result to the owner.
