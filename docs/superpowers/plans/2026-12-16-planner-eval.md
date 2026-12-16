# Planner Eval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local command that sends fixed Turkish test messages through Jarvis's real planner and the real Workers AI model, scores the chosen actions, and compares runs.

**Architecture:** Pure scoring code in `worker/eval/lib.js`. A runner in `worker/eval/runner.js` drives `converse()` with a fake `ctx`. It calls the production `aiChat` with a fake `env.AI.run`, which goes to the Workers AI REST API through a disk cache and a call budget. Two thin CLIs (`run.js`, `compare.js`) do argv parsing and printing.

**Tech Stack:** Node 24 built-ins only (`node:test`, `node:crypto`, `node:fs`, global `fetch`). No packages.

**Spec:** `docs/superpowers/specs/2026-12-16-planner-eval-design.md`

## Global Constraints

- No npm dependencies (worker has none).
- Code comments, test names and commit messages in Turkish; commit subject form `Değerlendirme: ...` plus a body and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never print `CLOUDFLARE_API_TOKEN` or `CLOUDFLARE_ACCOUNT_ID`, not even inside error messages.
- Default budget `--max-calls 30` uncached model calls per run.
- Each case runs at a fixed `now`; default `trToMs(2026, 11, 14, 11, 10)` (same as `test/brain.test.js`).
- Gitignored: `worker/eval/.cache/`, `worker/eval/results/`, `worker/eval/cases.local.jsonl`.
- Before every commit: `cd worker && node --test` and `python -m unittest discover tests` (repo root) pass.
- No real Canvas, KV, Telegram or PC traffic from an eval run.

## Review Focus

1. **The model returns `response` as an object, not a string** (JSON mode). The runner must hand `result` to `aiChat` unchanged, as the binding does. Test in Task 2.
2. **The cache file is corrupt** after an interrupted run. Treat it as a miss and overwrite it, without crashing. Test in Task 2.
3. **A case line is malformed** (bad JSON, missing `id`/`msg`, duplicate `id`). Fail before any model call, naming the line number. Test in Task 1.
4. **Credentials are missing, or the API returns an error whose text could hold the account ID.** Exit with a clear message, and keep recorded errors free of secrets. Test in Task 2.
5. **Quota error (3036) mid-run.** Stop at once, mark the rest `skipped`, and still write the results file. Test in Task 2.

---

### Task 1: Scoring library

**Files:**
- Create: `worker/eval/lib.js`
- Test: `worker/test/eval.test.js`

**Interfaces:**
- Produces:
  - `parseCases(text: string, source: string) → Case[]`. `Case = { id, cat, msg, now?: string, history?: {u,a,t?}[], expect: { run?: Step[], confirm?: boolean, say?: true|string } }`. Throws `Error("<source>:<line>: <reason>")`. Blank lines are skipped.
  - `matchValue(pattern: string|string[], value: string|string[]) → boolean`. A string of the form `/body/flags` is a RegExp. Anything else is an exact match. Arrays match element by element and need equal length.
  - `scoreCase(expect, observed) → "pass"|"wrong"|"extra"|"missed"|"bad-confirm"|"error"`, where `observed = { steps: {command,args}[], pending: boolean, replies: string[] }`.
  - `summarize(results) → { total, ran, pass, skipped, byCat: {[cat]: {n, pass}}, byOutcome: {[o]: n}, medianMs: number|null, neurons: number }`. `results` is `{ id, cat, outcome, ms: number[], neurons }[]`, and `outcome` may also be `"skipped"`.
  - `compareRuns(oldRun, newRun) → { before, after, byCat: {[cat]: {before, after}}, fixed: string[], broken: string[] }`. Each run is `{ results }` and the rates are pass/ran.

`scoreCase` precedence (first rule that fires wins):
1. Any reply `=== AI_DOWN` (import from `../src/brain.js`) gives `error`.
2. `observed.pending !== Boolean(expect.confirm)` gives `bad-confirm`.
3. If `expect.run` is set: walk it in order, matching each expected step to the next unused observed step with an equal `command` and `matchValue(args)`. All matched with equal counts gives a pass for this rule. All matched with extra observed steps gives `extra`. `expect.run` is `[]` while steps ran gives `extra`. No expected step matched while some steps ran gives `wrong`. Anything else gives `missed`.
4. If `expect.say` is set: any observed step gives `extra`. If `say` is a regex string and no reply matches, the result is `wrong`.
5. Otherwise `pass`.

- [ ] **Step 1: Write the failing tests** in `worker/test/eval.test.js`:

```js
test("değerlendirme: vaka dosyası satır numarasıyla hata verir", () => {
  assert.throws(() => parseCases('{"id":"a","cat":"x","msg":"m","expect":{}}\n{bozuk', "c.jsonl"), /c\.jsonl:2:/);
  assert.throws(() => parseCases('{"cat":"x","msg":"m","expect":{}}', "c.jsonl"), /c\.jsonl:1: .*id/);
  const dup = '{"id":"a","cat":"x","msg":"m","expect":{}}\n{"id":"a","cat":"x","msg":"n","expect":{}}';
  assert.throws(() => parseCases(dup, "c.jsonl"), /c\.jsonl:2: .*a/);
  assert.equal(parseCases('\n{"id":"a","cat":"x","msg":"m","expect":{}}\n', "c").length, 1);
});

test("değerlendirme: regex, tam eşleşme ve dizi argümanlar", () => {
  assert.equal(matchValue("/09:00/", "15.11.2026 09:00 ilaç"), true);
  assert.equal(matchValue("/ILAÇ/i", "ilaç"), true);
  assert.equal(matchValue("15.11.2026", "15.11.2026"), true);
  assert.equal(matchValue("15.11", "15.11.2026"), false);
  assert.equal(matchValue(["/pzt/", "x"], ["pzt 9", "x"]), true);
  assert.equal(matchValue(["x"], ["x", "y"]), false);
});

test("değerlendirme: puanlama sırası", () => {
  const ob = (steps = [], pending = false, replies = ["tamam"]) => ({ steps, pending, replies });
  const s = (command, args = "") => ({ command, args });
  assert.equal(scoreCase({ run: [s("yemek")] }, ob([], false, [AI_DOWN])), "error");
  assert.equal(scoreCase({ confirm: true }, ob()), "bad-confirm");
  assert.equal(scoreCase({ run: [] }, ob([], true)), "bad-confirm");
  assert.equal(scoreCase({ run: [s("yemek", "/11/")] }, ob([s("yemek", "16.11.2026")])), "pass");
  assert.equal(scoreCase({ run: [s("yemek")] }, ob([s("yemek"), s("dersler")])), "extra");
  assert.equal(scoreCase({ run: [] }, ob([s("yemek")])), "extra");
  assert.equal(scoreCase({ run: [s("yemek")] }, ob([s("dersler")])), "wrong");
  assert.equal(scoreCase({ run: [s("yemek"), s("dersler")] }, ob([s("yemek")])), "missed");
  assert.equal(scoreCase({ say: true }, ob([s("yemek")])), "extra");
  assert.equal(scoreCase({ say: "/saat/" }, ob([], false, ["Hangi gün?"])), "wrong");
  assert.equal(scoreCase({ say: "/saat/" }, ob([], false, ["Saat kaçta?"])), "pass");
});

test("değerlendirme: özet ve iki çalıştırmanın karşılaştırması", () => {
  const r = (id, cat, outcome, ms = [100]) => ({ id, cat, outcome, ms, neurons: 150 });
  const a = { results: [r("1", "yemek", "pass"), r("2", "yemek", "wrong", [300]), r("3", "onay", "skipped", [])] };
  const sum = summarize(a.results);
  assert.deepEqual([sum.total, sum.ran, sum.pass, sum.skipped, sum.medianMs], [3, 2, 1, 1, 200]);
  assert.deepEqual(sum.byCat.yemek, { n: 2, pass: 1 });
  const b = { results: [r("1", "yemek", "missed"), r("2", "yemek", "pass"), r("3", "onay", "pass")] };
  const cmp = compareRuns(a, b);
  assert.deepEqual([cmp.fixed, cmp.broken], [["2", "3"], ["1"]]);
});
```

- [ ] **Step 2: Run, expect FAIL** (module not found): `cd worker && node --test test/eval.test.js`
- [ ] **Step 3: Implement `worker/eval/lib.js`** with the five exports above. The median is taken over all `ms` values of ran cases, and is `null` when there are none.
- [ ] **Step 4: Run, expect PASS:** `node --test test/eval.test.js`, then `node --test`
- [ ] **Step 5: Commit** `Değerlendirme: vaka okuma ve puanlama`

---

### Task 2: Runner (fake ctx, REST, cache, budget)

**Files:**
- Modify: `worker/src/index.js:217`. Export `aiChat` (`async function aiChat` becomes `export async function aiChat`). `main.js` re-exports only `default`/`PcHub`, so `wrangler dev` is unaffected.
- Create: `worker/eval/runner.js`
- Test: `worker/test/eval.test.js` (append)

**Interfaces:**
- Consumes: `parseCases`, `scoreCase` (Task 1); `converse`, `HISTORY_KEY`, `MODEL` from `../src/brain.js`; `aiChat` from `../src/index.js`; `PENDING_KEY`, `trToMs` from `../src/logic.js`; `callNeurons`, `isQuotaError` from `../src/kota.js`.
- Produces:
  - `readConfig(env = process.env) → { accountId, token }`. Throws `Error("CLOUDFLARE_ACCOUNT_ID ve CLOUDFLARE_API_TOKEN ortam değişkenlerini ayarla (bkz. eval/README.md)")` when either one is missing.
  - `makeModel({ accountId, token, cacheDir, maxCalls, fetchFn = fetch }) → { run(model, input) → Promise<result>, calls: number, neurons: number, stopped: boolean, take(): { ms: number[], errors: string[], neurons } }`
  - `runCase(c: Case, model, { modelId = MODEL }) → Promise<{ id, cat, outcome, observed, replies, ms, errors, neurons }>`
  - `runAll(cases, model, { modelId }) → Promise<result[]>`. A case is `skipped` when `model.calls >= maxCalls` or `model.stopped` before it starts.

Behaviour of `makeModel().run`:
- The key is `sha256(model + "\n" + JSON.stringify(input))`, stored in `<cacheDir>/<key>.json` as `{ result, ms }`. On a hit, return `result` without fetching. When the file is unreadable or the JSON is invalid, treat it as a miss.
- On a miss, `POST https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}` with `Authorization: Bearer ${token}` and the JSON body `input`. On success, return `body.result` unchanged, cache it, add `ms` and `callNeurons(model, input, result)`, and increment `calls`.
- On a non-OK response, throw `Error("HTTP <status>: <errors[0].message or 'bilinmeyen hata'>")` and add it to `errors`. A thrown error must never contain `accountId` or `token`. On `isQuotaError`, set `stopped = true`. The error is rethrown in every case: `askJson` still treats a quota error as final.

`runCase`:
- `env = { AI: { run: model.run }, AI_MODEL: modelId }`, with no `PC` and no `KV`, so `countUse` is a no-op.
- `ctx` mirrors `fakeCtx` in `test/brain.test.js`: `now` (parsed from `c.now` as `YYYY-MM-DD HH:MM` with `trToMs`, else the default); `chatId: "42"`; an in-memory `kv` (copy `fakeKv`); `send`, `typing`, `record` no-ops; `id: () => "id" + n++`; the test schedule `{1: [{start:"09:00", end:"10:50", code:"EE452", room:"B201", note:""}]}`; `fetchMenu` as in the test; `booked: true`; `reminders: async () => SEED_REMINDERS` (two reminders, `{at, text}` with "İlaç iç" tomorrow 09:00 and "Hocaya mail at" in two days at 14:00); `ai: { chat: (m, o) => aiChat(env, m, o) }` and no `talk`.
- Before `converse`, write `c.history` to `HISTORY_KEY`. Any entry without `t` gets `now - 5 * 60000`.
- `run = async (step) => { steps.push({ command: step.command, args: step.args ?? "" }); return "tamam"; }`. Call `converse(c.msg, ctx, run)`, then read `observed.pending = (await kv.get(PENDING_KEY)) !== null`.

- [ ] **Step 1: Write the failing tests.** Each uses a `fetchFn` stub that records calls, plus a temp `cacheDir` from `fs.mkdtempSync(os.tmpdir() + "/jeval-")`:
  - `"değerlendirme: önbellekteki cevap için istek atılmaz"`: two `run` calls with the same input give exactly one fetch, and `calls === 1`.
  - `"değerlendirme: bozuk önbellek dosyası yeniden istenir"`: write `"{yarım"` to the key's file. `run` fetches and overwrites it.
  - `"değerlendirme: nesne olarak gelen cevap aynen aktarılır"`: the stub returns `{ success: true, result: { response: { islemler: [{ ad: "yemek" }], cevap: "" } } }`. `runCase({ id:"y", cat:"yemek", msg:"yarın yemekte ne var", expect:{ run:[{ command:"yemek", args:"/15.11.2026/" }] } }, …)` gives `outcome === "pass"`. Check the plan field names (`islemler`, `ad`, `tarih`, `cevap`) against `PLAN_SCHEMA` and fill in `tarih: "2026-11-15"`.
  - `"değerlendirme: kota hatasında durur, kalanlar atlanır"`: the stub answers 429 with `errors: [{ message: "3036: daily free allocation" }]`. `runAll` on three cases gives the first `error` and the other two `skipped`.
  - `"değerlendirme: hata metninde hesap kimliği ve anahtar yok"`: the stub answers 500 with an error message that contains the URL. Recorded `errors` contain neither `accountId` nor `token`. Strip the URL and keep only `HTTP 500`.
  - `"değerlendirme: eksik ayar açık mesajla durur"`: `readConfig({})` throws `/CLOUDFLARE_ACCOUNT_ID/`.
  - `"değerlendirme: bütçe dolunca yeni vaka başlamaz"`: `maxCalls: 1`, and every case misses the cache. The second case is `skipped`.
- [ ] **Step 2: Run, expect FAIL:** `node --test test/eval.test.js`
- [ ] **Step 3: Export `aiChat`; implement `worker/eval/runner.js`** as specified above.
- [ ] **Step 4: Run, expect PASS:** `node --test test/eval.test.js`, then the full `node --test`
- [ ] **Step 5: Commit** `Değerlendirme: gerçek planlayıcıyı sahte ctx ile çalıştıran koşucu`

---

### Task 3: CLIs, starter cases, README, gitignore

**Files:**
- Create: `worker/eval/run.js`, `worker/eval/compare.js`, `worker/eval/cases.example.jsonl`, `worker/eval/README.md`
- Modify: `.gitignore` (repo root): add the three gitignored paths from Global Constraints.
- Test: `worker/test/eval.test.js` (append)

**Interfaces:**
- Consumes: everything from Tasks 1–2.
- `node eval/run.js [--cases <file>] [--model <id>] [--max-calls <n>]`: by default it reads `eval/cases.example.jsonl`, plus `eval/cases.local.jsonl` when that file exists. It prints:
  - one line per case: `✓`/`✗`/`–`, the id, and the outcome;
  - a per-category table (n, pass %);
  - the failures with message, expected and got;
  - the median latency;
  - the uncached calls and estimated neurons;
  - the line `kalan kota tahmini: <10000 - neurons> neuron (Jarvis'in bugünkü kullanımı hariç)`.
- It writes `eval/results/<YYYY-MM-DD>-<model slug>-<git short hash>.json` = `{ at, model, commit, summary, results }`, also when the run stopped on quota. It exits with 1 on a config or case error.
- `node eval/compare.js <old.json> <new.json>` prints overall and per-category pass rates before→after, then the `düzelenler` and `bozulanlar` ids.

- [ ] **Step 1: Write the failing test** `"değerlendirme: örnek vakalar geçerli ve kategoriler dolu"`: `parseCases(readFileSync("eval/cases.example.jsonl"))` returns ≥ 28 cases, ids are unique, and every category in `["yemek","dersler","odevler","hatirlatma","fitness","otobus","mail","internet","eksik-bilgi","onay","coklu","sohbet","takip"]` has ≥ 1 case. At least one `onay` case expects `confirm: true`, and at least one case has `history`.
- [ ] **Step 2: Run, expect FAIL** (file missing).
- [ ] **Step 3: Write `cases.example.jsonl`.** Use synthetic messages only, with no real names, courses or addresses beyond the test fixture `EE452`. Take each expected `command`/`args` from `toSteps` and `runCommand`, and use regex args for dates (`dayArg` gives `DD.MM.YYYY`). Include:
  - two regex pre-rule cases (fitness booking, `1 ve 2 numaralı hatırlatmayı sil`), which cost no quota;
  - "bilgisayarı kapat" with `confirm: true`;
  - an "evet" after an offer, using `history`.
- [ ] **Step 4: Write `run.js`, `compare.js` and `README.md`.** The README is in Turkish and short:
  - Create the token: Cloudflare dashboard > My Profile > API Tokens > Create Token > **Workers AI** template, account = Jarvis's account.
  - Find the account ID on the Workers & Pages overview page.
  - PowerShell: `$env:CLOUDFLARE_ACCOUNT_ID="..."; $env:CLOUDFLARE_API_TOKEN="..."`, then `cd worker; node eval/run.js`.
  - The run shares the daily quota with Jarvis. On the free plan nothing is billed; the quota renews at 03:00.
  - Add real messages to `cases.local.jsonl`. `/hatalar` lists the messages Jarvis got wrong.
  - Workflow: run, change the prompt, run again, then `node eval/compare.js`.
- [ ] **Step 5: Run, expect PASS:** `node --test` (worker), `python -m unittest discover tests` (root). Then dry-check that the CLI fails cleanly without credentials: `node eval/run.js` prints the `readConfig` message and exits 1.
- [ ] **Step 6: Commit** `Değerlendirme: komut satırı, örnek vakalar ve kullanım notu`

---

### Task 4: First live run (needs the owner's token)

- [ ] **Step 1:** The owner sets both environment variables in their own terminal. They are never typed into the chat.
- [ ] **Step 2:** Run `node eval/run.js --max-calls 30`. Expect the summary plus a results file. Record the actual neurons per uncached call against `MESSAGE_NEURONS` (150).
- [ ] **Step 3:** For each failure, decide whether the expectation is wrong (fix the case) or the planner is wrong (keep the case as a found bug and list it for the owner). Re-run. Cached cases cost nothing.
- [ ] **Step 4:** Commit the case fixes as `Değerlendirme: örnek vakaların beklentileri canlı çalıştırmayla düzeltildi`. Then ask the owner before pushing and opening a PR.
