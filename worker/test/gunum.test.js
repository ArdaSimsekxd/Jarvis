import test from "node:test";
import assert from "node:assert/strict";
import { cmdGunum, cmdSimdi, nowQuestion, studyWindow } from "../src/gunum.js";
import { worldReader } from "../src/dunya.js";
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

test("şimdi: çakışmada yeni iş vermez, devam eden dersi ve sporu gösterir", async () => {
  const text = await cmdSimdi("", { ...make(), now: at(14, 5) });
  assert.match(text, /çakışma[^]*Fitness[^]*EE&lt;1&gt;[^]*15:20/);
  assert.doesNotMatch(text, /💡/);
});

test("şimdi: kullanıcı süresi ve hazırlık paylarından en kısa olanını uygular", async () => {
  const ctx = { ...make(), now: at(12), kv: { get: async () => JSON.stringify({ site: { at: at(12), list: [] } }) } };
  ctx.reminders.pending = async () => [{ at: at(13, 58), text: "Ara" }];
  assert.match(await cmdSimdi("30", ctx), /12:00–12:30/);
  ctx.now = at(13, 25);
  assert.match(await cmdSimdi("", ctx), /13:58.*Ara[^]*13:25–13:50/);
  ctx.now = at(13, 45);
  assert.doesNotMatch(await cmdSimdi("30", ctx), /💡/);
  assert.match(await cmdSimdi("181", ctx), /1–180/);
});

test("şimdi: kısa zaman, yakın teslim, yıl geçişi ve Aklımda", async () => {
  const ctx = { ...make(), now: at(17), booked: null, kv: { get: async k => k === "aklimda" ? JSON.stringify({ items: [{ text: "Kitap <al>" }] }) : null } };
  ctx.homework = async () => [{ due: at(28), course: "Sonra", name: "Lab" }, { due: at(17, 20), course: "EE", name: "Rapor" }];
  const text = await cmdSimdi("", ctx);
  assert.match(text, /17:20.*EE Rapor[^]*17:00–17:15.*ilk adım/);
  assert.equal(text.match(/Rapor/g).length, 1);
  ctx.homework = async () => [];
  assert.match(await cmdSimdi("", ctx), /17:00–17:45.*Kitap &lt;al&gt;/);
  ctx.now = at(23, 54);
  assert.doesNotMatch(await cmdSimdi("30", ctx), /💡/);
});

test("şimdi: kaynağı eksik veya eski veriler boş zaman sayılmaz", async () => {
  const ctx = { ...make(), now: at(16) };
  assert.match(await cmdSimdi("", ctx), /Eksik kaynaklar · güncel fitness/);
  ctx.kv.get = async () => JSON.stringify({ site: { at: ctx.now, list: [{}] } });
  ctx.homeworkSnapshot = async () => ({ missing: 1, items: await ctx.homework() });
  const text = await cmdSimdi("", ctx);
  assert.match(text, /Rapor[^]*Canvas, güncel fitness/);
  assert.doesNotMatch(text, /💡/);
});

test("şimdi: açık sorular ve komut aynı yanıtı verir, model veya kayıt işlemi gerekmez", async () => {
  const sent = [], ctx = { ...make(), send: async t => sent.push(t), ai: { chat: assert.fail } };
  for (const text of ["/şimdi 30", "30 dakikam var, ne önerirsin?", "30 dk var şimdi ne yapayım?"]) {
    await handleMessage({ chat: { id: 4 }, text }, ctx);
  }
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent).size, 1);
  assert.equal(nowQuestion("Şu an ne yapmalıyım?"), "");
  assert.equal(nowQuestion("Şimdi ne yapayım?"), "");
  assert.equal(nowQuestion("Ne önerirsin?"), null);
  assert.equal(nowQuestion("Şimdi ne yapayım? Yarın fitness al"), null);
});

test("günüm: bugünkü, yarınki ve geciken düzenli ödeme görünür; ödenen görünmez", async () => {
  const ctx = make();
  const base = ctx.kv.get;
  const odeme = { next: 5, items: [
    { id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: 31, paid: [] },
    { id: 2, ad: "internet", kurus: 40000, kat: "fatura", gun: 1, paid: ["2026-12"] },
    { id: 3, ad: "telefon", kurus: 30000, kat: "fatura", gun: 10, paid: [] },
    { id: 4, ad: "spor", kurus: 50000, kat: "spor", gun: 20, paid: ["2026-12"] },
    { id: 5, ad: "dergi", kurus: 9000, kat: "dergi", gun: 5, paid: [], bas: "2026-12-20" },   // eklenmeden önceki gün gecikti sayılmaz
  ] };
  ctx.kv = { get: async (k) => (k === "odeme" ? JSON.stringify(odeme) : k.startsWith("harcama:") ? null : base(k)) };
  const text = await cmdGunum("", ctx);
  assert.match(text, /💳 telefon · 300 TL · gecikti\n💳 kira · 5\.000 TL · bugün\n💳 internet · 400 TL · yarın/);
  assert.doesNotMatch(text, /spor|dergi/);
  ctx.kv = { get: async (k) => (k === "odeme" ? "{bozuk" : base(k)) };
  assert.doesNotMatch(await cmdGunum("", ctx), /💳/, "bozuk kayıt Günüm'ü bozmaz");
});

test("günüm: dünya modelinden Canvas yedeği açık okunur; /simdi her anahtarı bir kez okur", async () => {
  const asked = [], reads = [];
  const ctx = make();
  const base = ctx.kv.get;
  ctx.kv = { get: async k => { reads.push(k); return base(k); } };
  const real = worldReader(ctx);
  ctx.world = (opts) => { asked.push(opts); return real(opts); };
  await cmdSimdi("", ctx);
  await cmdGunum("", ctx);
  assert.deepEqual(asked.map(o => [o.canvas, o.parca.includes("odev"), o.parca.includes("konum")]), [[true, true, false], [true, true, false]]);
  assert.deepEqual(reads.filter((k, i) => reads.indexOf(k) !== i), []);   // aynı ctx: ikinci çağrı yeniden okumaz
});

test("günüm: komuttan sonra dünya sıfırlanır, aynı ctx'teki sonraki okuma yazılanı görür", async () => {
  const sent = [], values = new Map();
  const ctx = { ...make(), send: async t => sent.push(t) };
  const base = ctx.kv.get;
  ctx.kv = { get: async k => (values.has(k) ? values.get(k) : k === "odeme" || k.startsWith("harcama:") ? null : base(k)) };
  ctx.world = worldReader(ctx);
  await handleMessage({ chat: { id: 4 }, text: "/gunum" }, ctx);
  values.set("odeme", JSON.stringify({ next: 2, items: [{ id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: 31, paid: [] }] }));   // araya giren yazma
  await handleMessage({ chat: { id: 4 }, text: "/gunum" }, ctx);
  assert.doesNotMatch(sent[0], /💳/);
  assert.match(sent[1], /💳 kira/);
});
