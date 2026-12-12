import test from "node:test";
import assert from "node:assert/strict";
import { cmdGunum, studyWindow } from "../src/gunum.js";
import { handleMessage } from "../src/index.js";
import { trToMs } from "../src/logic.js";

const at = (h, m = 0) => trToMs(2026, 12, 31, h, m);
function make() {
  return {
    now: at(13, 5), chatId: 4, canvas: true, booked: {},
    schedule: { 4: [{ code: "EE<1>", start: "14:00", end: "15:00", room: "A" }] },
    kv: { get: async () => JSON.stringify({ site: { at: at(13), list: [
      { ref: "r", startMs: at(13), endMs: at(14, 30) },
    ] } }) },
    homework: async () => [{ due: at(18), course: "EE", name: "Rapor" }],
    reminders: { pending: async () => [{ at: at(15, 20), text: "Arama" }, { at: at(24), text: "Yılbaşı" }] },
  };
}

test("günüm: devam eden randevu, çakışma ve ilk uygun 45 dakika", async () => {
  const text = await cmdGunum("", make());
  assert.match(text, /13:00–14:30.*Fitness.*sürüyor[^]*14:00–15:00.*EE&lt;1&gt;.*Çakışma[^]*15:20.*Arama[^]*18:00.*Teslim/);
  assert.match(text, /15:25–16:10.*Rapor/);
  assert.doesNotMatch(text, /Yılbaşı/);
});

test("günüm: gece yarısı ve yıl geçişi, komut ve cümle aynı sonucu verir", async () => {
  const sent = [], ctx = { ...make(), send: async t => sent.push(t) };
  for (const text of ["/günüm yarın", "Yarın beni ne bekliyor?"]) await handleMessage({ chat: { id: 4 }, text }, ctx);
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  assert.match(sent[0], /01.01.2027[^]*00:00.*Yılbaşı/);
  assert.doesNotMatch(sent[0], /Rapor|Fitness/);
});

test("günüm: eksik kaynaklar bildirilir ve boş zaman varsayılmaz", async () => {
  const ctx = make();
  ctx.homework = async () => { throw new Error("ağ"); };
  ctx.kv.get = async () => null;
  const text = await cmdGunum("bugün", ctx);
  assert.match(text, /Arama/);
  assert.match(text, /Eksik kaynaklar.*Canvas.*fitness/);
  assert.doesNotMatch(text, /💡/);
});

test("günüm: iç içe aralıklar, tam 45 dakika, erken teslim ve uzun gün", async () => {
  const busy = [{ at: at(9), end: at(12) }, { at: at(10), end: at(11) }];
  assert.equal(studyWindow(busy, at(9), at(12, 45)), at(12));
  assert.equal(studyWindow(busy, at(9), at(12, 44)), null);
  const ctx = make();
  ctx.reminders.pending = async () => Array.from({ length: 100 }, () => ({ at: at(16), text: "<".repeat(90) }));
  const text = await cmdGunum("", ctx);
  assert.ok(text.length < 4000);
  assert.match(text, /kayıt daha/);
});

test("eksik ders listesi bilinen teslimleri saklamaz ve boş zaman önermez", async () => {
  const ctx = make();
  ctx.homeworkSnapshot = async () => ({ items: await ctx.homework(), missing: 1 });
  const text = await cmdGunum("", ctx);
  assert.match(text, /Rapor/);
  assert.match(text, /Eksik kaynaklar · Canvas/);
  assert.doesNotMatch(text, /💡/);
});
