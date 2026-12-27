import { worldReader } from "../src/dunya.js";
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

// ---- Ders sonu yoklaması ----
// Çarşamba 13:00-13:50 XX101 ve 14:00-15:50 YY202
import { ASKED_PREFIX, SCHOOL_DAY_KEY, checkYoklama } from "../src/devam.js";
import { PENDING_KEY } from "../src/logic.js";
const W = (hh, mm) => trToMs(2027, 1, 6, hh, mm);
function yoklamaCtx(now, init = { [DEVAM_KEY]: JSON.stringify({ yoklama: true, courses: {} }) }) {
  const kv = fakeKv(init), sent = [];
  return { kv, sent, ctx: { now, kv, schedule, chatId: 1, send: async (t) => { sent.push(t); return true; } } };
}

test("yoklama: varsayılan kapalı; açıkken ders bitiminden 15–45 dk sonra bir kez sorar", async () => {
  assert.equal((await checkYoklama(yoklamaCtx(W(14, 6), {}).ctx)).skipped, "kapalı");
  const { ctx, sent, kv } = yoklamaCtx(W(14, 6));
  assert.equal((await checkYoklama({ ...ctx, now: W(14, 2) })).skipped, "pencere yok", "15 dakika dolmadı");
  assert.deepEqual(await checkYoklama(ctx), { sent: "XX101" });
  assert.match(sent[0], /XX101<\/b> bitti\. Derse girdin mi\?/);
  assert.deepEqual(JSON.parse(kv.values.get(PENDING_KEY)), { yoklama: { code: "XX101", day: "2027-01-06" } });
  kv.values.delete(PENDING_KEY);
  assert.equal((await checkYoklama({ ...ctx, now: W(14, 8) })).skipped, "soruldu");
  assert.equal((await checkYoklama({ ...ctx, now: W(14, 42) })).skipped, "pencere yok", "45 dakika geçti");
  assert.equal((await checkYoklama({ ...ctx, now: W(14, 10) })).skipped, "otobüs taraması turu");
  assert.equal(sent.length, 1);
  assert.ok(kv.values.has(`${ASKED_PREFIX}2027-01-06:XX101`));
});

test("yoklama: okula o gün dersten önce varıldıysa, kayıt varsa ya da başka onay bekliyorsa sormaz", async () => {
  const school = yoklamaCtx(W(14, 6), { [DEVAM_KEY]: JSON.stringify({ yoklama: true, courses: {} }), [SCHOOL_DAY_KEY]: String(W(8, 30)) });
  assert.equal((await checkYoklama(school.ctx)).skipped, "okulda");
  const yesterday = yoklamaCtx(W(14, 6), { [DEVAM_KEY]: JSON.stringify({ yoklama: true, courses: {} }), [SCHOOL_DAY_KEY]: String(W(8, 30) - 86400000) });
  assert.deepEqual(await checkYoklama(yesterday.ctx), { sent: "XX101" }, "dünkü varış sayılmaz");
  const recorded = yoklamaCtx(W(14, 6), { [DEVAM_KEY]: JSON.stringify({ yoklama: true, courses: { XX101: { days: [{ day: "2027-01-06", hours: 1 }] } } }) });
  assert.equal((await checkYoklama(recorded.ctx)).skipped, "kayıtlı");
  const busy = yoklamaCtx(W(14, 6), { [DEVAM_KEY]: JSON.stringify({ yoklama: true, courses: {} }), [PENDING_KEY]: JSON.stringify({ command: "yedek", args: "onayla" }) });
  assert.equal((await checkYoklama(busy.ctx)).skipped, "başka onay bekliyor");
  assert.equal(JSON.parse(busy.kv.values.get(PENDING_KEY)).command, "yedek", "kullanıcının onayı ezilmez");
});

test("yoklama: hayır sorunun gününe yazar (gece yarısından sonra da), evet yazmaz, sorma kapatır; yapay zekâ olmadan", async () => {
  const ask = async (now) => { const y = yoklamaCtx(W(16, 16)); await checkYoklama(y.ctx); y.ctx.now = now; return y; };
  const late = await ask(W(23, 59) + 2 * 60000);   // ertesi gün 00:01
  await handleMessage({ chat: { id: 1 }, text: "Hayır" }, late.ctx);
  assert.deepEqual(saved(late.ctx).courses.YY202.days, [{ day: "2027-01-06", hours: 2 }]);
  assert.match(late.sent.at(-1), /YY202<\/b> 2027-01-06: 2 saat devamsızlık kaydedildi/);
  assert.equal(late.kv.values.has(PENDING_KEY), false);
  const yes = await ask(W(16, 30));
  await handleMessage({ chat: { id: 1 }, text: "girdim" }, yes.ctx);
  assert.equal(yes.sent.at(-1), "Tamam, devamsızlık yazmadım.");
  assert.deepEqual(saved(yes.ctx).courses, {});
  const stop = await ask(W(16, 30));
  await handleMessage({ chat: { id: 1 }, text: "sorma" }, stop.ctx);
  assert.equal(saved(stop.ctx).yoklama, false);
  assert.match(stop.sent.at(-1), /yoklaması kapalı/);
});

test("yoklama: cevap olmayan bir cümle bekleyen soruyu düşürür, sonraki 'hayır' kayıt açmaz", async () => {
  const { resolvePending } = await import("../src/beyin_onay.js");
  const y = yoklamaCtx(W(16, 16));
  await checkYoklama(y.ctx);
  const run = (c) => cmdDevamsizlik(c.args, y.ctx);
  assert.equal(await resolvePending("yarın hava nasıl", y.ctx, run), null);
  assert.equal(y.kv.values.has(PENDING_KEY), false);
  assert.equal(await resolvePending("hayır", y.ctx, run), null);
  assert.deepEqual(saved(y.ctx).courses, {});
});

test("yoklama: ayar komutu açar, kapatır ve durumu söyler", async () => {
  const c = make();
  assert.match(await cmdDevamsizlik("yoklama", c), /yoklaması kapalı/);
  assert.match(await cmdDevamsizlik("yoklama ac", c), /yoklaması açık/);
  assert.equal(saved(c).yoklama, true);
  assert.match(await cmdDevamsizlik("yoklama kapat", c), /kapalı/);
  assert.equal(saved(c).yoklama, false);
});

test("yoklama: kayıtlar dünya modelinden; okunamazsa sormaz, aynı turda paylaşılır", async () => {
  const { ctx, sent } = yoklamaCtx(W(14, 6));
  const base = ctx.kv.get.bind(ctx.kv);
  ctx.kv.get = async (k) => { if (k === DEVAM_KEY) throw new Error("kv"); return base(k); };
  assert.equal((await checkYoklama(ctx)).skipped, "devamsızlık okunamadı");
  assert.equal(sent.length, 0);
  const shared = yoklamaCtx(W(14, 6));
  const reads = [], b = shared.kv.get.bind(shared.kv);
  shared.kv.get = async (k) => { reads.push(k); return b(k); };
  shared.ctx.world = worldReader(shared.ctx);
  await shared.ctx.world({ parca: ["devam", "fitness"] });   // aynı turda başka bir kontrol devamsızlığı okumuş
  assert.deepEqual(await checkYoklama(shared.ctx), { sent: "XX101" });
  assert.equal(reads.filter((k) => k === DEVAM_KEY).length, 1);
});

test("devamsızlık notu: hesapta kullanılan hafta ve sınır yazılır, yalnız varsayılandan gelen işaretlenir; kısmi ayarlar ve çok ders", async () => {
  const { parseSchedule } = await import("../src/logic.js");
  const schedule = parseSchedule("Salı 09:00-10:45 EE201\nPerşembe 13:00-13:45 EE201\nPazartesi 10:00-11:45 MATH101");
  const values = new Map();
  const kv = { get: async (k) => values.get(k) ?? null, put: async (k, v) => values.set(k, v) };
  const c = { kv, now: trToMs(2026, 12, 22, 12), schedule };
  const hint = "(izlencene göre değiştir: <code>/devamsizlik donem 14</code>, <code>/devamsizlik XX101 sinir 20</code>)";
  const note = async () => (await cmdDevamsizlik("", c)).split("\n").find((l) => l.startsWith("<i>")) ?? null;
  const hak = async () => (await cmdDevamsizlik("", c)).split("\n").filter((l) => l.startsWith("• ")).join(" | ");

  // Hiç ayar yok: eski not aynen
  assert.equal(await note(), `<i>Varsayılan: 14 hafta, %30 ${hint}</i>`);
  // Yalnız hafta: 4 hafta senin, %30 varsayılan; hak 4 haftayla (EE201 3×4×%30 = 3, MATH101 2×4×%30 = 2)
  await cmdDevamsizlik("donem 4", c);
  assert.equal(await note(), `<i>Hesap: dönem 4 hafta, sınır %30 (varsayılan) ${hint}</i>`);
  assert.equal(await hak(), "• <b>MATH101</b>: 0/2 saat · 2 saat kaldı | • <b>EE201</b>: 0/3 saat · 3 saat kaldı");
  // Bir dersin sınırı ayarlı: diğeri varsayılan
  await cmdDevamsizlik("EE201 sinir 50", c);
  assert.equal(await note(), `<i>Hesap: dönem 4 hafta, sınır %30 (varsayılan); EE201 %50 ${hint}</i>`);
  assert.equal(await hak(), "• <b>MATH101</b>: 0/2 saat · 2 saat kaldı | • <b>EE201</b>: 0/6 saat · 6 saat kaldı");
  // Kayıt yanıtı yalnız o dersin değerini anar: EE201'in sınırı ayarlı, hafta ayarlı -> not yok
  const ee = await cmdDevamsizlik("EE201", c);
  assert.match(ee, /2\/6 saat · 4 saat kaldı/);
  assert.doesNotMatch(ee, /<i>/);
  const math = await cmdDevamsizlik("MATH101 2026-12-21", c);
  assert.match(math, /<i>Hesap: dönem 4 hafta, sınır %30 \(varsayılan\) /);
  // Bütün sınırlar ayarlı, hafta varsayılan
  values.set("devam", JSON.stringify({ courses: { EE201: { limit: 20, days: [] }, MATH101: { limit: 25, days: [] } } }));
  assert.equal(await note(), `<i>Hesap: dönem 14 hafta (varsayılan), sınır MATH101 %25, EE201 %20 ${hint}</i>`);
  assert.equal(await hak(), "• <b>MATH101</b>: 0/7 saat · 7 saat kaldı | • <b>EE201</b>: 0/8 saat · 8 saat kaldı");
  assert.match(await cmdDevamsizlik("EE201", c), /<i>Hesap: dönem 14 hafta \(varsayılan\), sınır EE201 %20 /);
  // Hepsi ayarlı: not yok
  values.set("devam", JSON.stringify({ weeks: 10, courses: { EE201: { limit: 20, days: [] }, MATH101: { limit: 25, days: [] } } }));
  assert.equal(await note(), null);
  assert.match(await cmdDevamsizlik("", c), /\n\nKaydet: /);
});

test("devamsızlık: günlük yazım", async () => {
  const { devamRequest } = await import("../src/devam.js");
  const cases = { "devamsizliklarim ne durumda kac saat hakkim kaldi": "", "CS301 devamsizligim ne durumda girmedigim cok mu": "",
    "dun EE204 dersine 2 saat girmedim yaz": "ee204 dun 2", "dun yazdigim EE204 devamsizligini sil girmistim aslinda": "ee204 sil dun", "EE204 devamsızlığımı sil": "ee204 sil", "EE204 dersine girmedim yazma": null };
  for (const [text, args] of Object.entries(cases)) assert.equal(devamRequest(text), args, text);
});
