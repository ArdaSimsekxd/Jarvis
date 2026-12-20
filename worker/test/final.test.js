import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { WEIGHT_PREFIX, cmdFinal, finalRequest, findCourse, groupPercent, isFinalName, needed, parseWeights, resolveParts } from "../src/final.js";
import { HELP } from "../src/logic.js";

// Bütün dersler, gruplar ve puanlar uydurmadır.
const sub = (score) => ({ score });
const asg = (points, score, extra = {}) => ({ points_possible: points, submission: score === undefined ? null : sub(score), ...extra });
const WEIGHTED = { id: 1, course_code: "XX101", name: "Deneme Dersi", apply_assignment_group_weights: true };
const PLAIN = { id: 2, course_code: "YY202", name: "Ağırlıksız Ders", apply_assignment_group_weights: false };
const GROUPS = [
  { name: "Vize", group_weight: 30, assignments: [asg(100, 60)] },
  { name: "Ödevler", group_weight: 20, assignments: [asg(10, 8), asg(10, 10), asg(0, 5), asg(10, 0, { submission: { score: 0, excused: true } })] },
  { name: "Final", group_weight: 50, assignments: [asg(100)] },
  { name: "Bütünleme", group_weight: 0, assignments: [asg(100)] },
];

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}

// groups: ders kimliği -> grup listesi. reads: Canvas'a giden istekler
function fakeCtx({ courses = [WEIGHTED, PLAIN], groups = { 1: GROUPS, 2: GROUPS }, kv = fakeKv(), cache = true } = {}) {
  const store = new Map();
  const ctx = {
    kv, reads: [],
    canvas: async (path) => {
      ctx.reads.push(path);
      if (path.startsWith("courses?")) return courses;
      const id = Number(/^courses\/(\d+)\/assignment_groups/.exec(path)?.[1]);
      return groups[id] ?? [];
    },
    cache: cache ? { get: async (k) => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); } } : null,
  };
  return ctx;
}

test("final: grup yüzdesi yalnız notu girilmiş, mazeretsiz, puanlı ödevlerden", () => {
  assert.equal(groupPercent(GROUPS[1]), 90);
  assert.equal(groupPercent(GROUPS[2]), null);
});

test("final: bütünleme final sayılmaz", () => {
  assert.ok(isFinalName("Final Sınavı"));
  assert.ok(!isFinalName("Final Bütünleme"));
  assert.ok(!isFinalName("Vize"));
});

test("final: Canvas ağırlıklarıyla gereken puan", () => {
  const r = resolveParts(WEIGHTED, GROUPS, null);
  assert.equal(r.source, "Canvas");
  // vize 60*0.3=18, ödev 90*0.2=18 -> 70 için final (70-36)/0.5 = 68
  assert.equal(needed(r.parts, 70), 68);
});

test("final: Canvas'ta ağırlık yoksa ya da toplam 100 değilse hesap yapılmaz", () => {
  assert.match(resolveParts(PLAIN, GROUPS, null).stop, /kullanılabilir ağırlık yok.*\n.*Vize, Ödevler, Final/s);
  const half = GROUPS.map((g) => ({ ...g, group_weight: g.group_weight / 2 }));
  assert.match(resolveParts(WEIGHTED, half, null).stop, /toplam 50/);
});

test("final: final grubu yoksa ya da iki tane varsa tahmin edilmez", () => {
  const none = [{ name: "Vize", group_weight: 50, assignments: [asg(100, 50)] }, { name: "Proje", group_weight: 50, assignments: [] }];
  assert.match(resolveParts(WEIGHTED, none, null).stop, /bulamadım/);
  const two = [{ name: "Vize", group_weight: 40, assignments: [asg(100, 50)] }, { name: "Final 1", group_weight: 30, assignments: [] }, { name: "Final 2", group_weight: 30, assignments: [] }];
  assert.match(resolveParts(WEIGHTED, two, null).stop, /tek başına seçemedim/);
});

test("final: final dışında notu girilmemiş grup varsa hesap yapılmaz", () => {
  const g = [{ name: "Vize 1", group_weight: 25, assignments: [asg(100, 50)] }, { name: "Vize 2", group_weight: 25, assignments: [asg(100)] }, { name: "Final", group_weight: 50, assignments: [] }];
  assert.match(resolveParts(WEIGHTED, g, null).stop, /notu henüz girilmemiş: Vize 2/);
});

test("final: elle girilen ağırlıklar Canvas'ın önüne geçer, ad eşleşmesi belirsizse durur", () => {
  const r = resolveParts(PLAIN, GROUPS, { vize: 40, odev: 10, final: 50 });
  assert.equal(r.source, "elle");
  assert.equal(needed(r.parts, 70), (70 * 100 - 40 * 60 - 10 * 90) / 50);
  assert.match(resolveParts(PLAIN, GROUPS, { lab: 50, final: 50 }).stop, /"lab" adında bir not grubu/);
  const dup = [{ name: "Vize A", assignments: [asg(100, 50)] }, { name: "Vize B", assignments: [asg(100, 50)] }, { name: "Final", assignments: [] }];
  assert.match(resolveParts(PLAIN, dup, { vize: 50, final: 50 }).stop, /birden çok grupla/);
});

test("final: ağırlık girişi toplam 100 ve tek final ister", () => {
  assert.deepEqual(parseWeights(["vize", "30", "ödev", "20", "final", "50"]).weights, { vize: 30, odev: 20, final: 50 });
  assert.match(parseWeights(["vize", "30", "final", "50"]).error, /toplam 100/);
  assert.match(parseWeights(["vize", "50", "odev", "50"]).error, /final/);
  assert.match(parseWeights(["vize", "otuz"]).error, /çiftleri/);
});

test("final: ders kodu ya da adıyla bulunur, belirsizse liste döner", () => {
  const list = [WEIGHTED, PLAIN, { id: 3, course_code: "XX1012", name: "Başka" }];
  assert.equal(findCourse(list, "yy202").course.id, 2);
  assert.equal(findCourse(list, "ağırlıksız").course.id, 2);
  assert.equal(findCourse(list, "XX101").course.id, 1);
  assert.equal(findCourse(list, "xx").many.length, 2);
  assert.deepEqual(findCourse(list, "zz"), {});
});

test("final komutu: tablo, hedef, 100'ü aşan ve 0'ın altına düşen puan", async () => {
  const table = await cmdFinal("XX101", fakeCtx());
  assert.match(table, /70 ortalama: finalden en az <b>68<\/b>/);
  assert.match(table, /90 ortalama: finalden 100 alsan bile yetmiyor/);
  assert.match(table, /en fazla 86 olur/);
  assert.match(table, /Ağırlıklar \(Canvas\): Vize %30 → 60, Ödevler %20 → 90, Final %50/);
  assert.doesNotMatch(await cmdFinal("XX101 hedef 70", fakeCtx()), /50 ortalama/);
  const easy = { 1: [{ name: "Vize", group_weight: 60, assignments: [asg(100, 100)] }, { name: "Final", group_weight: 40, assignments: [] }] };
  assert.match(await cmdFinal("XX101 hedef 50", fakeCtx({ groups: easy })), /finale girmen yeter/);
  assert.match(await cmdFinal("XX101 hedef 200", fakeCtx()), /1-100 arası/);
});

test("final komutu: final notu girilmişse gereken puan yerine dönem ortalaması", async () => {
  const done = GROUPS.map((g) => (g.name === "Final" ? { ...g, assignments: [asg(100, 80)] } : g));
  const text = await cmdFinal("XX101", fakeCtx({ groups: { 1: done } }));
  assert.match(text, /Final notun girilmiş \(80\)\. Ağırlıklı dönem ortalaman: <b>76<\/b>/);
  assert.doesNotMatch(text, /finalden en az/);
});

test("final komutu: ağırlıksız derste uydurmaz; elle girince hesaplar, silince yine durur", async () => {
  const ctx = fakeCtx();
  assert.match(await cmdFinal("YY202", ctx), /kullanılabilir ağırlık yok/);
  assert.match(await cmdFinal("YY202 agirlik vize 30 odev 20 final 50", ctx), /70 ortalama: finalden en az <b>68<\/b>.*Ağırlıklar \(elle\)/s);
  assert.ok(ctx.kv.values.has(`${WEIGHT_PREFIX}2`));
  assert.match(await cmdFinal("YY202 agirlik vize 30", ctx), /okuyamadım: toplam 100/);
  assert.match(await cmdFinal("YY202 agirlik sil", ctx), /silindi/);
  assert.match(await cmdFinal("YY202", ctx), /kullanılabilir ağırlık yok/);
});

test("final komutu: sorgu başına en fazla 2 Canvas isteği; grup listesi önbellekten gelir", async () => {
  const ctx = fakeCtx();
  await cmdFinal("XX101", ctx);
  assert.equal(ctx.reads.length, 2);
  ctx.reads.length = 0;
  await cmdFinal("XX101 hedef 60", ctx);
  assert.deepEqual(ctx.reads.map((p) => p.split("?")[0]), ["courses"], "grup listesi ctx.cache'ten");
});

test("final komutu: ders bulunamaz ya da belirsizse ve Canvas yoksa açıkça söyler", async () => {
  assert.match(await cmdFinal("ZZ999", fakeCtx()), /aktif ders bulamadım.*XX101/s);
  assert.match(await cmdFinal("", fakeCtx()), /Aktif dersler.*XX101.*YY202/s);
  assert.match(await cmdFinal("XX101", { kv: fakeKv(), canvas: null }), /Canvas bağlantısı/);
  const broken = fakeCtx();
  broken.canvas = async () => { throw new Error("canvas 500"); };
  assert.match(await cmdFinal("XX101", broken), /ulaşamadım/);
});

test("final: komut menüde, yardımda ve README'de", () => {
  const root = new URL("../../", import.meta.url);
  assert.match(HELP, /\/final EE101 — /);
  const menu = /setMyCommands" -H "Content-Type: application\/json" -d '([^']*)'/.exec(readFileSync(new URL("scripts/deploy_worker.sh", root), "utf8"));
  assert.ok(JSON.parse(menu[1]).commands.some((c) => c.command === "final"));
  assert.match(readFileSync(new URL("README.md", root), "utf8"), /\| `\/final EE101` \|/);
});

test("final: açık cümleler komuta çevrilir", () => {
  const cases = {
    "XX101 finalinden kaç almalıyım?": "xx101",
    "70 ortalama için XX101 finalinde kaç almam lazım?": "xx101 hedef 70",
    "XX101'in finalinden kaç almalıyım, 65 ortalama için": "xx101 hedef 65",
    "Devre Teorisi dersinin finalinden kaç almam gerekiyor": "devre teorisi",
    "finalden kaç almalıyım?": "",
  };
  for (const [text, args] of Object.entries(cases)) assert.equal(finalRequest(text), args, text);
  for (const text of ["final ne zaman?", "vize ve finalden kaç almalıyım", "finalden kaç aldım", "bu dönem finalden kaç almalıyım"]) {
    assert.equal(finalRequest(text), null, text);
  }
});
