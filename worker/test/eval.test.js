import assert from "node:assert/strict";
import { test } from "node:test";
import { AI_DOWN } from "../src/brain.js";
import { compareRuns, matchValue, modelTable, parseCases, scoreCase, summarize } from "../eval/lib.js";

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
  assert.equal(scoreCase({ say: "/saat/" }, ob([], false, ["saat kaçta hatırlatayım?"])), "pass");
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

// --- koşucu (runner.js): ağ yerine sahte fetch, geçici önbellek klasörü ---
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeModel, readConfig, runAll, runCase } from "../eval/runner.js";

const ACCOUNT = "hesap123abc", TOKEN = "gizli-anahtar-xyz";
const okBody = (response = { islemler: [], yorum: "", cevap: "Merhaba." }) => ({ success: true, result: { response } });

function stubFetch(answer) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const { status = 200, body } = typeof answer === "function" ? answer(calls.length) : answer;
    return new Response(JSON.stringify(body), { status });
  };
  return { fn, calls };
}

const model = (fetchFn, maxCalls = 30) => makeModel({ accountId: ACCOUNT, token: TOKEN, cacheDir: mkdtempSync(join(tmpdir(), "jeval-")), maxCalls, fetchFn });
const input = { messages: [{ role: "user", content: "selam" }], max_tokens: 10 };

test("değerlendirme: önbellekteki cevap için istek atılmaz", async () => {
  const f = stubFetch({ body: okBody() });
  const m = model(f.fn);
  const a = await m.run("@cf/x", input);
  const b = await m.run("@cf/x", input);
  assert.deepEqual(a, b);
  assert.equal(f.calls.length, 1);
  assert.equal(m.calls, 1);
  assert.match(f.calls[0].url, /accounts\/hesap123abc\/ai\/run\/@cf\/x$/);
  assert.equal(f.calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
});

test("değerlendirme: bozuk önbellek dosyası yeniden istenir", async () => {
  const f = stubFetch({ body: okBody() });
  const dir = mkdtempSync(join(tmpdir(), "jeval-"));
  const m1 = makeModel({ accountId: ACCOUNT, token: TOKEN, cacheDir: dir, maxCalls: 30, fetchFn: f.fn });
  await m1.run("@cf/x", input);
  const [file] = readdirSync(dir);
  writeFileSync(join(dir, file), "{yarım");
  const m2 = makeModel({ accountId: ACCOUNT, token: TOKEN, cacheDir: dir, maxCalls: 30, fetchFn: f.fn });
  await m2.run("@cf/x", input);
  assert.equal(f.calls.length, 2);
  assert.doesNotThrow(() => JSON.parse(readFileSync(join(dir, file), "utf8")));
});

test("değerlendirme: nesne olarak gelen cevap aynen aktarılır", async () => {
  const f = stubFetch({ body: okBody({ islemler: [{ ad: "yemek", tarih: "2026-11-15" }], yorum: "", cevap: "" }) });
  const c = { id: "y", cat: "yemek", msg: "yarın yemekte ne var", expect: { run: [{ command: "yemek", args: "/15.11.2026/" }] } };
  const r = await runCase(c, model(f.fn));
  assert.equal(r.outcome, "pass", JSON.stringify(r));
});

test("değerlendirme: kota hatasında durur, kalanlar atlanır", async () => {
  const f = stubFetch({ status: 429, body: { success: false, errors: [{ message: "3036: daily free allocation exceeded" }] } });
  const cases = ["a", "b", "c"].map((id) => ({ id, cat: "x", msg: "yarın yemekte ne var", expect: { run: [{ command: "yemek" }] } }));
  const m = model(f.fn);
  const rs = await runAll(cases, m);
  assert.deepEqual(rs.map((r) => r.outcome), ["error", "skipped", "skipped"]);
  assert.equal(m.stopped, true);
});

test("değerlendirme: hata metninde hesap kimliği ve anahtar yok", async () => {
  const url = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/@cf/x token=${TOKEN}`;
  const f = stubFetch({ status: 500, body: { success: false, errors: [{ message: `bağlantı koptu ${url}` }] } });
  const r = await runCase({ id: "e", cat: "x", msg: "yarın yemekte ne var", expect: { run: [] } }, model(f.fn));
  assert.equal(r.outcome, "error");
  assert.ok(r.errors.length);
  for (const e of r.errors) {
    assert.match(e, /^HTTP 500/);
    assert.ok(!e.includes(ACCOUNT) && !e.includes(TOKEN), e);
  }
});

test("değerlendirme: eksik ayar açık mesajla durur", () => {
  assert.throws(() => readConfig({}), /CLOUDFLARE_ACCOUNT_ID/);
  assert.deepEqual(readConfig({ CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_API_TOKEN: "t" }), { accountId: "a", token: "t" });
});

test("değerlendirme: bütçe dolunca yeni vaka başlamaz", async () => {
  const f = stubFetch(() => ({ body: okBody() }));
  const cases = ["a", "b"].map((id) => ({ id, cat: "x", msg: `selam ${id}`, expect: { say: true } }));
  const rs = await runAll(cases, model(f.fn, 1));
  assert.equal(rs[1].outcome, "skipped");
});

test("değerlendirme: örnek vakalar geçerli ve kategoriler dolu", () => {
  const cases = parseCases(readFileSync(new URL("../eval/cases.example.jsonl", import.meta.url), "utf8"), "cases.example.jsonl");
  assert.ok(cases.length >= 28, `${cases.length} vaka`);
  const cats = new Set(cases.map((c) => c.cat));
  for (const cat of ["yemek", "dersler", "odevler", "hatirlatma", "fitness", "otobus", "mail", "internet", "eksik-bilgi", "onay", "coklu", "sohbet", "takip"]) {
    assert.ok(cats.has(cat), `${cat} kategorisi boş`);
  }
  assert.ok(cases.some((c) => c.cat === "onay" && c.expect.confirm === true));
  assert.ok(cases.some((c) => c.history?.length));
});

test("değerlendirme: yavaş istek zaman aşımında iptal edilir, sonraki vakaya sızmaz", async () => {
  const calls = [];
  const fetchFn = (url, init) => new Promise((resolve, reject) => {
    calls.push(init);
    init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    setTimeout(() => resolve(new Response(JSON.stringify(okBody()))), 200);
  });
  const m = makeModel({ accountId: ACCOUNT, token: TOKEN, cacheDir: mkdtempSync(join(tmpdir(), "jeval-")), maxCalls: 30, fetchFn, timeoutMs: 20 });
  await assert.rejects(m.run("@cf/x", input), /zaman aşımı/);
  assert.ok(calls[0].signal, "istek iptal sinyali taşımalı");
  assert.equal(m.calls, 0);
});

test("değerlendirme: bütçe bitse de önbellekteki vaka çalışır", async () => {
  const f = stubFetch(() => ({ body: okBody() }));
  const dir = mkdtempSync(join(tmpdir(), "jeval-"));
  const c = { id: "b", cat: "x", msg: "selam b", expect: { say: true } };
  await runCase(c, makeModel({ accountId: ACCOUNT, token: TOKEN, cacheDir: dir, maxCalls: 30, fetchFn: f.fn }));
  const before = f.calls.length;
  const [r] = await runAll([c], makeModel({ accountId: ACCOUNT, token: TOKEN, cacheDir: dir, maxCalls: 0, fetchFn: f.fn }));
  assert.equal(r.outcome, "pass", JSON.stringify(r));
  assert.equal(f.calls.length, before);
});

test("değerlendirme: 3036 kodu metinde olmasa da kota hatası sayılır", async () => {
  const f = stubFetch({ status: 429, body: { success: false, errors: [{ code: 3036, message: "limit reached" }] } });
  const m = model(f.fn);
  await assert.rejects(m.run("@cf/x", input), /3036/);
  assert.equal(m.stopped, true);
});

test("değerlendirme: önbellekteki cevap ilk gecikmeyi ve maliyeti taşır, bütçeyi harcamaz", async () => {
  const f = stubFetch({ body: okBody() });
  const dir = mkdtempSync(join(tmpdir(), "jeval-"));
  const m1 = makeModel({ accountId: ACCOUNT, token: TOKEN, cacheDir: dir, maxCalls: 30, fetchFn: f.fn });
  await m1.run("@cf/x", input);
  const first = m1.take();
  const m2 = makeModel({ accountId: ACCOUNT, token: TOKEN, cacheDir: dir, maxCalls: 0, fetchFn: f.fn });
  await m2.run("@cf/x", input);
  const again = m2.take();
  assert.deepEqual(again.ms, first.ms);
  assert.equal(again.neurons, first.neurons);
  assert.ok(again.neurons > 0);
  assert.deepEqual([m2.calls, m2.neurons, f.calls.length], [0, 0, 1]);
});

test("değerlendirme: model tablosu her modelin en yeni çalıştırmasını başarıya göre sıralar", () => {
  const r = (outcome) => ({ id: outcome, cat: "x", outcome, ms: [100], neurons: 40 });
  const t = modelTable([
    { model: "@cf/a", at: "2026-12-16", results: [r("pass"), r("pass")] },
    { model: "@cf/a", at: "2026-12-17", results: [r("pass"), r("extra")] },
    { model: "@cf/b", at: "2026-12-17", results: [r("pass"), r("pass")] },
  ]).split("\n");
  assert.equal(t.length, 4);
  assert.match(t[2], /^\| b \| %100 \(2\/2\) /);
  assert.match(t[3], /^\| a \| %50 \(1\/2\) \| 0 \| 0 \| 1 \| 0 \| 0 \| 100 \| 40 \|$/);
});
