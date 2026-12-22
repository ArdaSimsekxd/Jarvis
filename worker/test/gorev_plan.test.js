import assert from "node:assert/strict";
import { test } from "node:test";
import { freeDays } from "../src/dunya.js";
import { GOREV_KEY, ONERI_PREFIX, PLAN_COUNT_PREFIX, checkPlan, cmdGorev } from "../src/gorev.js";
import { handleMessage } from "../src/index.js";
import { DAILY_NEURONS, quotaDay } from "../src/kota.js";
import { PENDING_KEY, parseSchedule, trToMs } from "../src/logic.js";
import { buildBackup, parseBackup } from "../src/yedek.js";

// Bütün değerler uydurmadır (repo herkese açık). 22.12.2026 salı 10:00
const at = (d, hh = 0, mm = 0) => trToMs(2026, 12, d, hh, mm);
const NOW = at(22, 10);
const SCHEDULE = parseSchedule("Salı 13:00-14:45 XX101 A1\nÇarşamba 09:00-12:00 YY202 B2");
const WORLD = {
  bos: [],
  kaynak: {
    reminders: [{ at: at(24, 15), text: "x" }],
    notes: [{ id: 9, kind: "tarih", title: "GİZLİ NOT başlığı", day: "2026-12-30" }],
    fitness: [],
    fitState: { rules: [{ wd: 4, start: "18:00", end: "19:30" }] },   // her perşembe
    odev: { items: [{ course: "EE452", name: "Lab 3", due: at(28, 23, 59) }] },
  },
};

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
}
const hm = (ms) => new Date(ms + 3 * 3600000).toISOString().slice(11, 16);
const blocks = (g) => g.bloklar.map((b) => `${hm(b.at)}-${hm(b.end)}`);

test("boş günler: ders, haftalık fitness kuralı ve hatırlatma 15 dk arayla dolu; bugün şimdiden başlar", () => {
  const days = freeDays(WORLD, SCHEDULE, NOW, "2026-12-24");
  assert.deepEqual(days.map((g) => [g.gun, blocks(g), g.dk]), [
    ["2026-12-22", ["10:00-12:45", "15:00-22:00"], 585],
    ["2026-12-23", ["08:00-08:45", "12:15-22:00"], 630],
    ["2026-12-24", ["08:00-14:45", "15:20-17:45", "19:45-22:00"], 685],   // site listesinde olmayan fitness kuraldan sayılır
  ]);
  assert.equal(freeDays(WORLD, SCHEDULE, NOW, "2027-03-01").length, 14, "en fazla 14 gün");
  assert.equal(freeDays(WORLD, SCHEDULE, NOW, "2026-12-22").length, 1, "son gün bugünse yalnız bugün");
  assert.equal(freeDays({ ...WORLD, bos: null }, SCHEDULE, NOW, "2026-12-24"), null, "zamanlı kaynak eksik: bilinmiyor");
});

const TASK = { id: 1, hedef: "EE452 projesi", son: "2026-12-24", adimlar: [{ n: 1, metin: "Literatür tara" }] };
const DAYS = freeDays(WORLD, SCHEDULE, NOW, "2026-12-24");

test("plan doğrulaması: kopya, bağlantı, komut, geçmiş ve son günden sonrası atılır; son gün dahildir", () => {
  const raw = `Plan şöyle: ${JSON.stringify({ adimlar: [
    { metin: "literatür  tara", dk: 60, gun: "2026-12-22" },
    { metin: "Kaynakları oku", dk: 62, gun: "2026-12-22" },
    { metin: "Bkz https://ornek.test", dk: 30, gun: "2026-12-23" },
    { metin: "/hatirlat kur", dk: 30, gun: "2026-12-23" },
    { metin: "Raporu yaz", dk: 600, gun: "2026-12-24" },
    { metin: "Sunum hazırla", dk: 90, gun: "2026-12-25" },
    { metin: "Geç kalmış adım", dk: 30, gun: "2026-12-21" },
  ] })}`;
  assert.deepEqual(checkPlan(raw, TASK, DAYS, NOW), {
    adimlar: [{ metin: "Kaynakları oku", dk: 60, gun: "2026-12-22" }, { metin: "Raporu yaz", dk: 240, gun: "2026-12-24" }], sigmadi: 0,
  });
  // Aynı güne (son gün bugün) plan çıkarılabilir
  const today = freeDays(WORLD, SCHEDULE, NOW, "2026-12-22");
  assert.deepEqual(checkPlan({ adimlar: [{ metin: "Bitir", dk: 45, gun: "2026-12-22" }] }, { ...TASK, son: "2026-12-22" }, today, NOW).adimlar,
    [{ metin: "Bitir", dk: 45, gun: "2026-12-22" }]);
  for (const bad of [null, "", "{bozuk", { adimlar: "x" }, { adimlar: [{ metin: "A", dk: "çok", gun: "2026-12-22" }] }]) {
    assert.deepEqual(checkPlan(bad, TASK, DAYS, NOW).adimlar, [], JSON.stringify(bad));
  }
});

test("plan doğrulaması: dolu günün adımı sonraki boş güne kayar, yer yoksa atılır; 12 adım sınırı", () => {
  const small = [{ gun: "2026-12-22", dk: 60 }, { gun: "2026-12-23", dk: 120 }];
  const raw = { adimlar: [
    { metin: "A", dk: 60, gun: "2026-12-22" }, { metin: "B", dk: 60, gun: "2026-12-22" }, { metin: "C", dk: 120, gun: "2026-12-22" },
  ] };
  assert.deepEqual(checkPlan(raw, { ...TASK, adimlar: [] }, small, NOW), {
    adimlar: [{ metin: "A", dk: 60, gun: "2026-12-22" }, { metin: "B", dk: 60, gun: "2026-12-23" }], sigmadi: 1,
  });
  const full = { ...TASK, adimlar: Array.from({ length: 11 }, (_, i) => ({ n: i + 1, metin: `Adım ${i}` })) };
  assert.equal(checkPlan(raw, full, DAYS, NOW).adimlar.length, 1);
});

// Plan isteği: sahte yapay zekâ ve dünya
function planCtx({ kv = fakeKv(), ai = true, quota = null, world = WORLD, reply = null } = {}) {
  const ctx = {
    now: NOW, kv, schedule: SCHEDULE, chatId: 1, sent: [], prompts: [],
    send: async (t) => { ctx.sent.push(t); return true; },
    world: async () => world,
    quota: quota ? async () => quota : null,
    ai: ai ? { chat: async (messages, options) => {
      ctx.prompts.push({ messages, options });
      return reply ?? { adimlar: [{ metin: "Kaynakları oku", dk: 60, gun: "2026-12-23" }, { metin: "Raporu yaz", dk: 120, gun: "2026-12-24" }] };
    } } : null,
  };
  return ctx;
}
const steps = (kv) => JSON.parse(kv.values.get(GOREV_KEY)).items[0].adimlar;
async function withTask(ctx) {
  await cmdGorev("ekle EE452 projesi | perşembe", ctx);
  await cmdGorev("adim 1 Literatür tara", ctx);
}

test("plan isteği: öneri gösterilir, modele mail ya da not içeriği gitmez; evet (yapay zekâsız da) kaydeder", async () => {
  const ctx = planCtx();
  assert.match(await cmdGorev("ekle EE452 projesi | perşembe", ctx), /Plan önereyim mi\? <code>\/gorev planla 1<\/code>/);
  await cmdGorev("adim 1 Literatür tara", ctx);
  const reply = await cmdGorev("planla 1", ctx);
  assert.equal(reply, [
    "🗂 <b>EE452 projesi</b> için plan önerim (son gün 24.12, toplam 180 dk):",
    "1. Kaynakları oku · 60 dk · yarın",
    "2. Raporu yaz · 120 dk · Perşembe 24.12",
    "Kaydedeyim mi? <b>evet</b> / <b>hayır</b> (ya da <code>/gorev planla 1 onayla</code>)",
  ].join("\n"));
  const prompt = JSON.stringify(ctx.prompts[0].messages);
  assert.match(prompt, /EE452 projesi/);
  assert.match(prompt, /Literatür tara/);
  assert.match(prompt, /EE452 Lab 3/, "görevle eşleşen önbellekteki ödev");
  assert.match(prompt, /2026-12-24 \(Perşembe\): 08:00-14:45, 15:20-17:45, 19:45-22:00/);
  assert.doesNotMatch(prompt, /GİZLİ NOT/);
  assert.ok(ctx.prompts[0].options.schema);
  assert.deepEqual(JSON.parse(ctx.kv.values.get(PENDING_KEY)), { gorev: { id: 1 } });
  assert.equal(steps(ctx.kv).length, 1, "onaysız kaydedilmez");

  const offline = { ...ctx, ai: null, sent: [] };
  offline.send = async (t) => { offline.sent.push(t); return true; };
  await handleMessage({ chat: { id: 1 }, text: "Evet." }, offline);
  assert.match(offline.sent.at(-1), /^✅ 2 adım kaydedildi\./);
  assert.deepEqual(steps(ctx.kv).map((a) => [a.n, a.metin, a.dk, a.gun]),
    [[1, "Literatür tara", undefined, undefined], [2, "Kaynakları oku", 60, "2026-12-23"], [3, "Raporu yaz", 120, "2026-12-24"]]);
  assert.match(await cmdGorev("1", ctx), /▫️ 3\. Raporu yaz · 120 dk · Perşembe 24\.12/);
  assert.equal(ctx.kv.values.has(ONERI_PREFIX + 1), false);
});

test("plan isteği: hayır öneriyi siler; başka onay ezilmez, komutla kaydedilir; arada değişen görev ve süresi dolan öneri kaydedilmez", async () => {
  const no = planCtx();
  await withTask(no);
  await cmdGorev("planla 1", no);
  await handleMessage({ chat: { id: 1 }, text: "hayır" }, { ...no, ai: null });
  assert.match(no.sent.at(-1), /planı kaydetmedim/);
  assert.equal(no.kv.values.has(ONERI_PREFIX + 1), false);
  assert.equal(steps(no.kv).length, 1);

  const busy = planCtx({ kv: fakeKv({ [PENDING_KEY]: JSON.stringify({ command: "yedek", args: "onayla" }) }) });
  await withTask(busy);
  assert.match(await cmdGorev("planla 1", busy), /Kaydetmek için: <code>\/gorev planla 1 onayla<\/code>$/);
  assert.equal(JSON.parse(busy.kv.values.get(PENDING_KEY)).command, "yedek", "bekleyen onay ezilmedi");
  assert.match(await cmdGorev("planla 1 onayla", busy), /2 adım kaydedildi/);
  assert.equal(JSON.parse(busy.kv.values.get(PENDING_KEY)).command, "yedek");

  const changed = planCtx();
  await withTask(changed);
  await cmdGorev("planla 1", changed);
  await cmdGorev("adim 1 Elle eklenen", changed);
  assert.match(await cmdGorev("planla 1 onayla", changed), /öneriden sonra değişti/);
  assert.equal(steps(changed.kv).length, 2);

  const expired = planCtx();
  await withTask(expired);
  await cmdGorev("planla 1", expired);
  expired.kv.values.delete(ONERI_PREFIX + 1);
  assert.match(await cmdGorev("planla 1 onayla", expired), /süresi doldu/);
});

test("plan isteği: yapay zekâ yok, kota, günlük sınır (yalnız model çağrısı sayılır), bilinmeyen boş vakit, kapalı görev", async () => {
  const off = planCtx({ ai: false });
  await withTask(off);
  assert.match(await cmdGorev("planla 1", off), /yapay zekâ kurulu değil\. Adımları elle/);

  const low = planCtx({ quota: { day: quotaDay(NOW), n: DAILY_NEURONS * 0.75 } });
  await withTask(low);
  assert.match(await cmdGorev("planla 1", low), /kotası azaldı/);
  assert.equal(low.prompts.length, 0);

  const unknown = planCtx({ world: { ...WORLD, bos: null } });
  await withTask(unknown);
  assert.match(await cmdGorev("planla 1", unknown), /hesaplayamadım/);
  assert.equal(unknown.kv.values.has(PLAN_COUNT_PREFIX + "2026-12-22"), false, "model çağrılmadı, sayılmaz");

  const many = planCtx({ reply: "anlamsız" });
  await withTask(many);
  for (let i = 0; i < 3; i += 1) assert.match(await cmdGorev("planla 1", many), /Plan çıkaramadım\./);
  assert.match(await cmdGorev("planla 1", many), /Bugün 3 plan istedin/);
  assert.equal(many.prompts.length, 3);
  assert.equal(many.kv.values.has(ONERI_PREFIX + 1), false, "geçersiz plan saklanmaz");

  const fail = planCtx();
  fail.ai.chat = async () => { throw new Error("yok"); };
  await withTask(fail);
  assert.match(await cmdGorev("planla 1", fail), /yapay zekâ cevap vermedi/);

  const closed = planCtx();
  await withTask(closed);
  await cmdGorev("bitti 1", closed);
  assert.match(await cmdGorev("planla 1", closed), /kapandı/);
  assert.equal(closed.prompts.length, 0);
});

test("adım günü: elle verilir, son gün dahil, sonrası reddedilir; yedeğe girer", async () => {
  const ctx = planCtx();
  await cmdGorev("ekle EE452 projesi | perşembe", ctx);
  assert.match(await cmdGorev("adim 1 Raporu yaz | 60 | 25.12", ctx), /son günden \(24\.12\) sonra olamaz/);
  assert.match(await cmdGorev("adim 1 Raporu yaz | | dün", ctx), /anlayamadım ya da geçmişte/);
  assert.equal(await cmdGorev("adim 1 Raporu yaz | | perşembe", ctx), "➕ #1 <b>EE452 projesi</b>\n▫️ 1. Raporu yaz · Perşembe 24.12");
  assert.equal(await cmdGorev("adim 1 Teslim et | 30 | bugün", ctx), "➕ #1 <b>EE452 projesi</b>\n▫️ 2. Teslim et · 30 dk · bugün");
  const backup = await buildBackup(ctx.kv, NOW, async () => []);
  assert.ok(parseBackup(JSON.stringify(backup)).data);
  backup.veriler.gorevler.items[0].adimlar[0].gun = "perşembe";
  assert.match(parseBackup(JSON.stringify(backup)).error, /Görevler/);
});
