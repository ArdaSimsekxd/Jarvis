import assert from "node:assert/strict";
import { test } from "node:test";
import { TAKIP_KEY, addFollowup, cmdTakip, loadTakip, sendFollowups, whenText } from "../src/takip.js";
import { AKLIMDA_KEY } from "../src/aklimda.js";
import { HISTORY_KEY, parsePlan, rememberOwn, toSteps } from "../src/brain.js";
import { handleMessage } from "../src/index.js";
import { trToMs } from "../src/logic.js";

const at = (d, hh, mm = 0) => trToMs(2026, 12, d, hh, mm);   // 05.12.2026 cumartesi

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init)), meta = new Map();
  return {
    values,
    async get(k) { return values.get(k) ?? null; },
    async put(k, v, o) { values.set(k, v); if (o?.metadata) meta.set(k, o.metadata); },
    async delete(k) { values.delete(k); meta.delete(k); },
    async list({ prefix }) {
      return { keys: [...meta.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name, metadata: meta.get(name) })), list_complete: true };
    },
  };
}
const state = async (kv) => loadTakip(kv);

test("takip: söylenen plan o günün akşamı sorulmak üzere kaydedilir", async () => {
  const kv = fakeKv();
  assert.equal(await addFollowup(kv, { question: "Hocaya mail atabildin mi?", day: "2026-12-06" }, at(5, 14)),
    "👁 <i>Takipteyim: yarın akşam soracağım.</i>");
  let s = await state(kv);
  assert.deepEqual(s.items, [{ id: 1, q: "Hocaya mail atabildin mi?", at: at(6, 19), said: at(5, 14) }]);
  // Aynı soru yinelenmez, günü güncellenir
  assert.match(await addFollowup(kv, { question: "hocaya mail atabildin mi?", day: "2026-12-09" }, at(5, 15)), /Çarşamba akşamı/);
  s = await state(kv);
  assert.equal(s.items.length, 1);
  assert.equal(s.items[0].at, at(9, 19));
  // Gün yoksa yarın; bugün söylenip akşama 4 saatten az kaldıysa ertesi akşam
  assert.match(await addFollowup(kv, { question: "Projeye başladın mı?", day: "" }, at(5, 10)), /yarın akşam/);
  assert.match(await addFollowup(kv, { question: "Ödeve başlayabildin mi?", day: "2026-12-05" }, at(5, 10)), /bu akşam/);
  assert.match(await addFollowup(kv, { question: "Kitabı iade ettin mi?", day: "2026-12-05" }, at(5, 17, 30)), /yarın akşam/);
  assert.equal(await addFollowup(kv, { question: "?", day: "" }, at(5, 10)), null);
  assert.equal(whenText(at(5, 19), at(5, 10)), "bu akşam");
  assert.equal(whenText(at(6, 1), at(5, 21)), "yarın akşam");   // gece yarısından sonra: ertesi akşamki turda
  // Kapalıyken kaydedilmez
  const off = fakeKv({ [TAKIP_KEY]: JSON.stringify({ off: true, items: [] }) });
  assert.equal(await addFollowup(off, { question: "Hocaya mail atabildin mi?", day: "" }, at(5, 10)), null);
});

function eveningCtx(now, kv, ok = true) {
  const sent = [];
  return { now, kv, sent, send: async (t) => { sent.push(t); return ok; } };
}

test("takip: akşam 19:00'da zamanı gelenleri ve günlerdir bekleyen Aklımda işini bir kez sorar", async () => {
  const kv = fakeKv({
    [TAKIP_KEY]: JSON.stringify({ items: [
      { id: 1, q: "Hocaya mail atabildin mi?", at: at(5, 19), said: at(4, 13) },
      { id: 2, q: "Projeye başladın mı?", at: at(7, 19), said: at(5, 9) },
    ] }),
    [AKLIMDA_KEY]: JSON.stringify({ items: [
      { id: "a1", text: "Kitabı iade et", at: at(1, 12) },
      { id: "a2", text: "Süt al", at: at(5, 8) },
    ] }),
  });
  assert.equal(await sendFollowups(eveningCtx(at(5, 18, 58), kv)), null);   // saati gelmedi
  const remembered = [];
  const c = eveningCtx(at(5, 19, 2), kv);
  assert.deepEqual(await sendFollowups(c, async (t) => { remembered.push(t); }), { due: 1, stale: 1 });
  assert.equal(c.sent[0], [
    "👁 <b>Takip</b>",
    "• Hocaya mail atabildin mi? <i>(dün söylemiştin)</i>",
    "• Aklımda 4 gündür bekliyor: Kitabı iade et",
    "Hallettiysen yazman yeter (ör. \"hallettim\", \"kitabı iade ettim\"); Aklımda'dakileri listeden düşerim.",
  ].join("\n"));
  assert.deepEqual(remembered, [c.sent[0]]);
  let s = await state(kv);
  assert.deepEqual(s.items.map((x) => x.id), [2]);   // sorulan düştü
  assert.equal(s.nudged.a1, at(5, 19, 2));
  assert.equal(await sendFollowups(eveningCtx(at(5, 21), kv)), null);   // günde bir kez

  // Ertesi gün: aynı Aklımda işi yeniden sorulmaz, sorulacak bir şey yoksa mesaj yok
  const next = eveningCtx(at(6, 19, 2), kv);
  assert.equal(await sendFollowups(next), null);
  assert.equal(next.sent.length, 0);
  // Pazartesi: proje sorusu; Aklımda'dan çıkarılan işin kaydı temizlenir
  await kv.put(AKLIMDA_KEY, JSON.stringify({ items: [{ id: "a2", text: "Süt al", at: at(5, 8) }] }));
  const monday = eveningCtx(at(7, 20), kv);
  await sendFollowups(monday);
  assert.match(monday.sent[0], /^👁 <b>Takip<\/b>\n• Projeye başladın mı\? <i>\(Cumartesi söylemiştin\)<\/i>\nNasıl gittiğini yazarsan not ederim\.$/);
  s = await state(kv);
  assert.deepEqual(s.items, []);
  assert.deepEqual(s.nudged, {});
});

test("takip: mesaj gönderilemezse işaretlenmez, sonraki turda yeniden denenir", async () => {
  const kv = fakeKv({ [TAKIP_KEY]: JSON.stringify({ items: [{ id: 1, q: "Hocaya mail atabildin mi?", at: at(5, 19), said: at(5, 9) }] }) });
  assert.equal(await sendFollowups(eveningCtx(at(5, 19, 2), kv, false)), null);
  assert.equal((await state(kv)).items.length, 1);
  const retry = eveningCtx(at(5, 19, 4), kv);
  await sendFollowups(retry);
  assert.equal(retry.sent.length, 1);
});

test("takip: /takip listeler, siler, kapatır ve açar", async () => {
  const kv = fakeKv();
  assert.match(await cmdTakip("", { kv }), /takip ettiğim bir plan yok/);
  await addFollowup(kv, { question: "Hocaya mail atabildin mi?", day: "2026-12-06" }, at(5, 10));
  await addFollowup(kv, { question: "Projeye başladın mı?", day: "2026-12-08" }, at(5, 10));
  assert.equal(await cmdTakip("", { kv }), [
    "👁 <b>Takip ettiklerim</b>",
    "1. <b>Pazar 06.12</b> Hocaya mail atabildin mi?",
    "2. <b>Salı 08.12</b> Projeye başladın mı?",
    "",
    "Silmek için: <code>/takip sil 1</code> · Kapatmak için: <code>/takip kapat</code>",
  ].join("\n"));
  assert.match(await cmdTakip("sil 1", { kv }), /Artık sormayacağım: Hocaya mail/);
  assert.match(await cmdTakip("sil 5", { kv }), /1 ile 1 arasında/);
  assert.match(await cmdTakip("kapat", { kv }), /Takibi kapattım/);
  assert.equal((await state(kv)).off, true);
  assert.equal(await sendFollowups(eveningCtx(at(8, 19, 2), kv)), null);   // kapalıyken sormaz
  assert.match(await cmdTakip("", { kv }), /Takip kapalı/);
  assert.match(await cmdTakip("aç", { kv }), /Takip açık/);
  assert.equal((await state(kv)).off, false);
});

test("takip: planlayıcının takip alanı okunur; komutlar adımlara çevrilir", () => {
  assert.deepEqual(parsePlan({ islemler: [], cevap: "Kolay gelsin.", takip_soru: " Hocaya mail atabildin mi? ", takip_tarih: "2026-12-06" }).followup,
    { question: "Hocaya mail atabildin mi?", day: "2026-12-06" });
  assert.equal("followup" in parsePlan({ islemler: [], cevap: "" , takip_soru: "" }), false);
  assert.deepEqual(toSteps([{ ad: "takip", metin: "Sil 2" }, { ad: "takip", metin: "kapat" }, { ad: "takip", metin: "ne var" }], at(5, 10))
    .map((s) => [s.command, s.args]), [["takip", "sil 2"], ["takip", "kapat"], ["takip", ""]]);
});

// answers: yapay zekânın sırayla vereceği cevaplar
function chatCtx(answers, now = at(5, 14)) {
  const sent = [];
  return {
    now, chatId: "42", kv: fakeKv(), sent, schedule: {}, id: () => "id1",
    send: async (t) => { sent.push(t); return true; },
    ai: { chat: async () => answers.shift() },
  };
}

test("takip: \"yarın hocaya mail atacağım\" denince cevabın altında takip notu çıkar", async () => {
  const ctx = chatCtx([{ islemler: [], cevap: "Kolay gelsin.", sohbet: "", takip_soru: "Hocaya mail atabildin mi?", takip_tarih: "2026-12-06" }]);
  await handleMessage({ chat: { id: 42 }, text: "yarın hocaya mail atacağım" }, ctx);
  assert.deepEqual(ctx.sent, ["Kolay gelsin.", "👁 <i>Takipteyim: yarın akşam soracağım.</i>"]);
  assert.equal((await state(ctx.kv)).items[0].q, "Hocaya mail atabildin mi?");
  assert.deepEqual(JSON.parse(ctx.kv.values.get(HISTORY_KEY)), [{ u: "yarın hocaya mail atacağım", a: "Kolay gelsin.", t: ctx.now }]);   // not geçmişe girmez

  // Hatırlatma istendiyse ayrıca takip edilmez
  const ctx2 = chatCtx([{ islemler: [{ ad: "hatirlatma_ekle", tarih: "2026-12-06", saat: "10:00", metin: "hocaya mail" }], cevap: "", takip_soru: "Hocaya mail atabildin mi?" }]);
  await handleMessage({ chat: { id: 42 }, text: "yarın 10'da hocaya mail atacağım, hatırlat" }, ctx2);
  assert.equal(ctx2.sent.length, 1);
  assert.match(ctx2.sent[0], /Tamam/);
  assert.equal(ctx2.kv.values.has(TAKIP_KEY), false);
});

test("takip: Jarvis'in kendiliğinden yazdığı sohbet geçmişine girer", async () => {
  const kv = fakeKv({ [HISTORY_KEY]: JSON.stringify([{ u: "selam", a: "Merhaba" }]) });
  await rememberOwn({ kv }, "👁 <b>Takip</b>\n• Hocaya mail atabildin mi?");
  assert.deepEqual(JSON.parse(kv.values.get(HISTORY_KEY)), [
    { u: "selam", a: "Merhaba" },
    { u: "(Jarvis kendiliğinden yazdı)", a: "👁 Takip\n• Hocaya mail atabildin mi?" },
  ]);
});
