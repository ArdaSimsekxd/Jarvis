import test from "node:test";
import assert from "node:assert/strict";
import { cmdDevamsizlik, DEVAM_KEY, dayHours, devamRequest, devamWarnings, standing, weeklyHours } from "../src/devam.js";
import { handleMessage } from "../src/index.js";
import { cmdGunum } from "../src/gunum.js";
import { HELP, parseSchedule, trToMs } from "../src/logic.js";

// Uydurma program: XX101 pazartesi 3 saat + çarşamba 1 saat (haftada 4), YY202 çarşamba 2 saat.
// "Bugün" 2027-01-06 Çarşamba 09:00.
const schedule = parseSchedule([
  "Pazartesi 09:00-11:50 XX101 A1",
  "Çarşamba 13:00-13:50 XX101 A1",
  "Çarşamba 14:00-15:50 YY202 B2",
].join("\n"));
const NOW = trToMs(2027, 1, 6, 9, 0);

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}
const make = (kv = fakeKv()) => ({ now: NOW, kv, schedule });
const saved = (ctx) => JSON.parse(ctx.kv.values.get(DEVAM_KEY));

test("devamsızlık: saatler programdan, haftalık toplam ve hak", () => {
  assert.equal(dayHours(schedule, "XX101", 1), 3);
  assert.equal(dayHours(schedule, "xx 101", 3), 1);
  assert.equal(dayHours(schedule, "XX101", 2), 0);
  assert.equal(weeklyHours(schedule, "XX101"), 4);
  const s = standing({ courses: {} }, schedule, "XX101");
  assert.deepEqual([s.allowed, s.used, s.left, s.defaults], [16, 0, 16, true]);   // 4 × 14 × %30 = 16,8 → 16
});

test("devamsızlık: bugünkü ders programdaki süreyle kaydedilir, çift sayılmaz", async () => {
  const ctx = make();
  const text = await cmdDevamsizlik("XX101", ctx);
  assert.match(text, /XX101<\/b> 2027-01-06: 1 saat devamsızlık kaydedildi/);
  assert.match(text, /1\/16 saat · 15 saat kaldı/);
  assert.match(text, /Varsayılan: 14 hafta, %30/);
  assert.match(await cmdDevamsizlik("xx101", ctx), /zaten kayıtlı/);
  assert.deepEqual(saved(ctx).courses.XX101.days, [{ day: "2027-01-06", hours: 1 }]);
});

test("devamsızlık: elle saat, başka gün; programda olmayan gün ve fazla saat reddedilir", async () => {
  const ctx = make();
  assert.match(await cmdDevamsizlik("XX101 pazartesi 1", ctx), /2027-01-04: 1 saat/);   // geçen pazartesi
  assert.match(await cmdDevamsizlik("XX101 2027-01-04", ctx), /zaten kayıtlı/);
  assert.match(await cmdDevamsizlik("XX101 dun", ctx), /programda yok; kaydetmedim/);   // salı
  assert.match(await cmdDevamsizlik("XX101 4", ctx), /1 ile 1 arasında/);
  assert.match(await cmdDevamsizlik("XX101 yarin", ctx), /ileri bir tarih/);
  assert.match(await cmdDevamsizlik("ZZ999", ctx), /programında yok/);
  assert.deepEqual(saved(ctx).courses.XX101.days, [{ day: "2027-01-04", hours: 1 }]);
});

test("devamsızlık: sil, sınır ve dönem ayarı; varsayılan etiketi düşer", async () => {
  const ctx = make();
  await cmdDevamsizlik("XX101 pazartesi", ctx);
  await cmdDevamsizlik("XX101", ctx);
  assert.match(await cmdDevamsizlik("XX101 sil 2027-01-04", ctx), /2027-01-04 kaydı silindi \(3 saat\)/);
  assert.match(await cmdDevamsizlik("XX101 sil", ctx), /2027-01-06 kaydı silindi/);
  assert.match(await cmdDevamsizlik("XX101 sil", ctx), /kayıtlı devamsızlık yok/);
  assert.match(await cmdDevamsizlik("XX101 sinir 20", ctx), /sınırı %20: 11 saat hak/);
  assert.match(await cmdDevamsizlik("donem 12", ctx), /12 hafta/);
  assert.doesNotMatch(await cmdDevamsizlik("XX101", ctx), /Varsayılan/);
  assert.match(await cmdDevamsizlik("donem 99", ctx), /kaç hafta/);
});

test("devamsızlık: sınıra yaklaşınca ve aşınca uyarır; özet en riskliyi üste koyar", async () => {
  const days = [["2026-12-07", 3], ["2026-12-14", 3], ["2026-12-21", 3], ["2026-12-28", 3]].map(([day, hours]) => ({ day, hours }));
  const ctx = make(fakeKv({ [DEVAM_KEY]: JSON.stringify({ courses: { XX101: { days } } }) }));
  const text = await cmdDevamsizlik("XX101", ctx);   // 12 + 1 = 13, kalan 3 < haftalık 4
  assert.match(text, /13\/16 saat · 3 saat kaldı\n⚠️ Bir hafta daha gelmezsen sınırı aşarsın/);
  const list = await cmdDevamsizlik("", ctx);
  assert.match(list, /🗓 <b>Devamsızlık<\/b>\n• <b>XX101<\/b>: 13\/16[^\n]*⚠️[^\n]*\n• <b>YY202<\/b>: 0\/8 saat · 8 saat kaldı\n/);
  await cmdDevamsizlik("XX101 pazartesi", ctx);   // bu kayıt zaten var mı? 2027-01-04 yok: +3 = 16
  await cmdDevamsizlik("XX101 sinir 20", ctx);    // 11 saat hak, 16 kullanıldı
  assert.match(await cmdDevamsizlik("", ctx), /sınır aşıldı ⛔ Sınır 5 saat aşıldı/);
});

test("devamsızlık: Günüm yalnız o gün dersi olan ve sınıra yakın dersi uyarır", async () => {
  const state = { courses: { XX101: { days: [{ day: "2026-12-07", hours: 13 }] }, YY202: { days: [{ day: "2026-12-09", hours: 1 }] } } };
  assert.deepEqual(devamWarnings(state, schedule, ["XX101", "YY202"]), ["⚠️ XX101 devamsızlık: 3 saat hakkın kaldı"]);
  const kv = fakeKv({ [DEVAM_KEY]: JSON.stringify(state) });
  const ctx = { ...make(kv), chatId: 1, canvas: true, homework: async () => [], reminders: { pending: async () => [] } };
  assert.match(await cmdGunum("", ctx), /⚠️ XX101 devamsızlık: 3 saat hakkın kaldı/);
  ctx.now = trToMs(2027, 1, 5, 9, 0);   // salı: XX101 dersi yok
  assert.doesNotMatch(await cmdGunum("", ctx), /devamsızlık/);
});

test("devamsızlık: program yoksa hesap yok; yardımda ve komut menüsünde", async () => {
  assert.match(await cmdDevamsizlik("", { now: NOW, kv: fakeKv(), schedule: {} }), /Ders programı girilmemiş/);
  assert.match(HELP, /\/devamsizlik — /);
});

test("devamsızlık: açık cümleler komuta çevrilir", () => {
  const cases = {
    "Devamsızlığım ne durumda?": "",
    "XX101 devamsızlığım ne durumda?": "",
    "kaç saat devamsızlık hakkım kaldı?": "",
    "bugün XX101'e girmedim": "xx101 bugun",
    "Dün XX101'e 2 saat girmedim.": "xx101 dun 2",
    "XX 101 dersine pazartesi girmedim": "xx101 pazartesi",
    "XX101'i kaçırdım": "xx101",
  };
  for (const [text, args] of Object.entries(cases)) assert.equal(devamRequest(text), args, text);
  for (const text of ["XX101'e girmedim mi?", "XX101'e girmedim mi", "XX101'e girdim", "okula girmedim", "treni kaçırdım", "devam edelim"]) {
    assert.equal(devamRequest(text), null, text);
  }
});

test("devamsızlık: derse özel soru kayıt yazmaz, olumsuz cümle yazar", async () => {
  const sent = [], ctx = { ...make(), chatId: 1, send: async (t) => sent.push(t), ai: { chat: assert.fail } };
  await handleMessage({ chat: { id: 1 }, text: "XX101 devamsızlığım ne durumda?" }, ctx);
  assert.equal(ctx.kv.values.get(DEVAM_KEY), undefined);
  assert.match(sent[0], /Devamsızlık/);
  await handleMessage({ chat: { id: 1 }, text: "bugün XX101'e girmedim" }, ctx);
  assert.deepEqual(saved(ctx).courses.XX101.days, [{ day: "2027-01-06", hours: 1 }]);
});

test("devamsızlık: dört haneli ders kodu cümleyle de kaydedilir", () => {
  assert.equal(devamRequest("MATH1010 dersine girmedim"), "math1010");
});
