import assert from "node:assert/strict";
import { test } from "node:test";
import { AI_DOWN } from "../src/brain.js";
import { compareRuns, matchValue, parseCases, scoreCase, summarize } from "../eval/lib.js";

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
