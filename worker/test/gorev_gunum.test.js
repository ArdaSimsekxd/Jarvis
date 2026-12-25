import assert from "node:assert/strict";
import { test } from "node:test";
import { readWorld } from "../src/dunya.js";
import { GOREV_KEY, cmdGorev, daySteps, placeSteps } from "../src/gorev.js";
import { cmdGunum, cmdSimdi } from "../src/gunum.js";
import { handleMessage } from "../src/index.js";
import { PENDING_KEY, parseSchedule, trToMs } from "../src/logic.js";
import { RESTORE_KEY, applyRestore, buildBackup, parseBackup } from "../src/yedek.js";

// Bütün değerler uydurmadır (repo herkese açık). 22.12.2026 salı 10:00
const at = (d, hh = 0, mm = 0) => trToMs(2026, 12, d, hh, mm);
const NOW = at(22, 10);
const SCHEDULE = parseSchedule("Salı 13:00-14:45 XX101 A1");
// 1: son gün perşembe, adımlar bugün (60 dk), dün (ertelenmiş) ve yarın; 2: son gün yarın, günsüz adım; 3: son gün uzak, günsüz
const TASKS = { next: 4, items: [
  { id: 1, hedef: "EE452 projesi", son: "2026-12-24", bas: "2026-12-20", adimlar: [{ n: 1, metin: "Raporu yaz", dk: 60, gun: "2026-12-22" }, { n: 2, metin: "Kaynakları oku", gun: "2026-12-21" }, { n: 3, metin: "Sunum", gun: "2026-12-23" }] },
  { id: 2, hedef: "Burs başvurusu", son: "2026-12-23", bas: "2026-12-20", adimlar: [{ n: 1, metin: "Formu doldur" }] },
  { id: 3, hedef: "Staj", son: "2027-01-20", bas: "2026-12-20", adimlar: [{ n: 1, metin: "CV" }] },
] };

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const reads = [];
  return { values, reads, async get(k) { reads.push(k); return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
}
function make({ now = NOW, tasks = TASKS, homework = [], reminders = [], rows = {} } = {}) {
  const kv = fakeKv({ "fit:state": { rules: [], site: { at: now, list: [] } }, ...(tasks ? { [GOREV_KEY]: tasks } : {}), ...rows });
  const ctx = {
    now, kv, schedule: SCHEDULE, booked: {}, canvas: true, chatId: 1, sent: [], added: [],
    homework: async () => homework,
    reminders: { pending: async () => [...reminders, ...ctx.added], add: async (at, text) => { ctx.added.push({ at, text }); }, max: 100 },
    send: async (t) => { ctx.sent.push(t); return true; },
  };
  return ctx;
}
const stored = (ctx) => JSON.parse(ctx.kv.values.get(GOREV_KEY));

test("görev adımları: o günün, ertelenen ve son günü yaklaşan günsüz adım; sırayla yerleşim, ayrılmış aralık atlanır", () => {
  const today = daySteps(TASKS.items, "2026-12-22", "2026-12-22").map((x) => [x.task.id, x.step.n, Boolean(x.late)]);
  assert.deepEqual(today, [[2, 1, false], [1, 1, false], [1, 2, true]]);
  assert.deepEqual(daySteps(TASKS.items, "2026-12-23", "2026-12-22").map((x) => [x.task.id, x.step.n]), [[2, 1], [1, 3]], "yarın: ertelenen yok, yalnız o günün ve son günü yaklaşanın adımı");
  assert.deepEqual(daySteps([{ ...TASKS.items[0], bitti: "2026-12-22" }], "2026-12-22", "2026-12-22"), [], "kapalı görev yok");
  const items = daySteps(TASKS.items, "2026-12-22", "2026-12-22");
  const placed = placeSteps(items, [{ at: at(22, 10), end: at(22, 12, 45) }, { at: at(22, 15), end: at(22, 16) }], [{ at: at(22, 10), end: at(22, 10, 45) }]);
  assert.deepEqual(placed.map((p) => p.at && [p.at, p.end]), [[at(22, 10, 45), at(22, 11, 30)], [at(22, 11, 30), at(22, 12, 30)], [at(22, 15), at(22, 15, 45)]]);
  assert.equal(placeSteps(items, [{ at: at(22, 10), end: at(22, 10, 50) }])[1].at, null, "sığmayan saatsiz");
});

test("Günüm: görev adımları çalışma önerisiyle çakışmadan yerleşir; en fazla 3 satır; ilk adım için hatırlatma teklifi", async () => {
  const ctx = make();
  const text = await cmdGunum("", ctx);
  assert.match(text, /💡 10:00–10:45 boş/);
  assert.match(text, new RegExp([
    "🎯 <b>Görev adımları</b>",
    "🎯 10:45–11:30 · Burs başvurusu: Formu doldur · <code>/gorev tamam 2 1</code>",
    "🎯 11:30–12:30 · EE452 projesi: Raporu yaz · <code>/gorev tamam 1 1</code>",
    "🎯 15:00–15:45 · EE452 projesi: Kaynakları oku \\(ertelendi\\) · <code>/gorev tamam 1 2</code>",
    "⏰ «Burs başvurusu: Formu doldur» · 10:45 için hatırlatayım mı\\? \\(<b>evet</b> / <b>hayır</b> / <b>hep izin ver</b>\\)$",
  ].join("\n")));
  assert.deepEqual(JSON.parse(ctx.kv.values.get(PENDING_KEY)), { command: "gorev", args: "hatirlat 2 1 10:45" });

  // "evet" (yapay zekâ olmadan da) hatırlatmayı kurar ve adıma yazar; aynı adım için yeniden sorulmaz
  await handleMessage({ chat: { id: 1 }, text: "evet" }, ctx);
  assert.match(ctx.sent.at(-1), /✅ Tamam, <b>bugün 10:45<\/b> için hatırlatacağım:\n🎯 Burs başvurusu: Formu doldur/);
  assert.deepEqual(ctx.added, [{ at: at(22, 10, 45), text: "🎯 Burs başvurusu: Formu doldur" }]);
  assert.equal(stored(ctx).items[1].adimlar[0].hat, at(22, 10, 45));
  assert.doesNotMatch(await cmdGunum("", ctx), /hatırlatayım mı/);
  assert.equal(ctx.kv.values.has(PENDING_KEY), false);
});

test("Günüm: bekleyen onay ezilmez; yarın ve yakın adım için teklif yok; hayır kurmaz", async () => {
  const busy = make({ rows: { [PENDING_KEY]: JSON.stringify({ command: "yedek", args: "onayla" }) } });
  assert.doesNotMatch(await cmdGunum("", busy), /hatırlatayım mı/);
  assert.equal(JSON.parse(busy.kv.values.get(PENDING_KEY)).command, "yedek");

  const tomorrow = make();
  const t = await cmdGunum("yarın", tomorrow);
  assert.match(t, /🎯 <b>Görev adımları<\/b>\n🎯 \d\d:\d\d–\d\d:\d\d · Burs başvurusu: Formu doldur[^\n]*\n🎯 \d\d:\d\d–\d\d:\d\d · EE452 projesi: Sunum/);
  assert.doesNotMatch(t, /ertelendi|hatırlatayım mı/);
  assert.equal(tomorrow.kv.values.has(PENDING_KEY), false);

  // Adım 10 dakikadan yakınsa sorulmaz (Canvas yok: çalışma önerisi yok, adım hemen şimdiye yerleşir)
  const soon = make({ now: at(22, 10, 2), tasks: { next: 2, items: [{ ...TASKS.items[0], adimlar: [{ n: 1, metin: "Kısa iş", dk: 15, gun: "2026-12-22" }] }] } });
  soon.canvas = false;
  const s = await cmdGunum("", soon);
  assert.match(s, /🎯 10:05–10:20 · EE452 projesi: Kısa iş/);
  assert.doesNotMatch(s, /hatırlatayım mı/);

  const no = make();
  await cmdGunum("", no);
  await handleMessage({ chat: { id: 1 }, text: "hayır" }, no);
  assert.deepEqual(no.added, []);
  assert.equal(stored(no).items[1].adimlar[0].hat, undefined);
});

test("Günüm: görev kaydı okunamazsa blok yok, eksik söylenir; boş vakit bilinmiyorsa adımlar saatsiz ve teklif yok", async () => {
  const broken = make({ tasks: null, rows: { [GOREV_KEY]: "{bozuk" } });
  const b = await cmdGunum("", broken);
  assert.match(b, /Eksik kaynaklar · görevler/);
  assert.doesNotMatch(b, /Görev adımları/);
  assert.match(b, /💡 10:00–10:45/, "çalışma önerisi engellenmez");

  const unknown = make();
  unknown.reminders.pending = async () => { throw new Error("kv"); };
  const u = await cmdGunum("", unknown);
  assert.match(u, /🎯 Burs başvurusu: Formu doldur · <code>\/gorev tamam 2 1<\/code>/);
  assert.doesNotMatch(u, /hatırlatayım mı/);

  const none = make({ tasks: null });
  assert.doesNotMatch(await cmdGunum("", none), /Görev adımları|Eksik kaynaklar/);
});

test("/simdi: görev adımı son günü teslimden önceyse önce gelir; teslim önceyse teslim; sınav her zaman önce; süre adıma göre", async () => {
  const late = [{ due: at(28, 23, 59), course: "EE", name: "Ödev" }];
  const t = await cmdSimdi("", make({ homework: late }));
  assert.match(t, /💡 <b>10:00–10:45<\/b> arası 🎯 Burs başvurusu: Formu doldur\nBitirince <code>\/gorev tamam 2 1<\/code> yaz\./);
  const soon = [{ due: at(22, 18), course: "EE", name: "Lab" }];
  assert.match(await cmdSimdi("", make({ homework: soon })), /En yakın teslim bugün 18:00 · EE Lab/);
  const exam = { notes: [{ id: 7, kind: "tarih", title: "XX101 vize", day: "2026-12-23", time: "10:00" }] };
  assert.match(await cmdSimdi("", make({ rows: { "mem:notes": exam } })), /bu sınava çalışabilirsin/);
  const short = make({ tasks: { next: 2, items: [{ ...TASKS.items[1], adimlar: [{ n: 1, metin: "Formu doldur", dk: 20 }] }] } });
  assert.match(await cmdSimdi("", short), /💡 <b>10:00–10:20<\/b> arası 🎯 Burs/);
});

test("/gorev hatirlat: saat ister, geçmişi reddeder, kopya kurmaz, gün kabul eder, biten adıma kurmaz", async () => {
  const ctx = make();
  assert.match(await cmdGorev("hatirlat 1 1", ctx), /Saat yaz: <code>\/gorev hatirlat 1 1 16:00<\/code>/);
  assert.match(await cmdGorev("hatirlat 1 1 09:00", ctx), /Bu saat geçti/);
  assert.match(await cmdGorev("hatirlat 1 1 25:00", ctx), /Saat yaz/);
  assert.match(await cmdGorev("hatirlat 1 9 16:00", ctx), /Hangi adım/);
  assert.match(await cmdGorev("hatirlat 1 1 16:00", ctx), /✅ Tamam, <b>bugün 16:00<\/b>/);
  assert.match(await cmdGorev("hatırlat 1 1 16:00", ctx), /zaten kurulu/);
  assert.equal(ctx.added.length, 1);
  assert.match(await cmdGorev("hatirlat 1 3 yarın 9:30", ctx), /<b>yarın 09:30<\/b>/);
  assert.equal(ctx.added[1].at, at(23, 9, 30));
  await cmdGorev("tamam 1 1", ctx);
  assert.match(await cmdGorev("hatirlat 1 1 17:00", ctx), /bitmiş/);
  assert.equal(stored(ctx).items[0].adimlar[2].hat, at(23, 9, 30));
});

test("yedek: adımın hat alanı doğrulanır ve geri yüklemede korunur", async () => {
  const ctx = make();
  await cmdGorev("hatirlat 1 1 16:00", ctx);
  const backup = await buildBackup(ctx.kv, NOW, async () => []);
  const parsed = parseBackup(JSON.stringify(backup));
  assert.ok(parsed.data);
  const target = { ...make({ tasks: null }), reminders: async () => [], saveReminder: async () => {}, maxReminders: 100 };
  await target.kv.put(RESTORE_KEY, JSON.stringify(parsed.data));
  assert.match(await applyRestore(target), /Yedek geri yüklendi/);
  assert.equal(stored(target).items[0].adimlar[0].hat, at(22, 16));
  for (const bad of ["16:00", -5, 1.5]) {
    const copy = structuredClone(backup);
    copy.veriler.gorevler.items[0].adimlar[0].hat = bad;
    assert.match(parseBackup(JSON.stringify(copy)).error, /Görevler/, String(bad));
  }
});

test("dünya: görev parçası yalnız istenince okunur; bozuk kayıt eksik sayılır", async () => {
  const ctx = make();
  await readWorld(ctx, { parca: ["devam"] });
  assert.ok(!ctx.kv.reads.includes(GOREV_KEY));
  const w = await readWorld(ctx, { parca: ["gorev"] });
  assert.deepEqual(w.kaynak.gorevler.map((x) => x.id), [1, 2, 3]);
  assert.deepEqual((await readWorld(make({ tasks: null, rows: { [GOREV_KEY]: '{"x":1}' } }), { parca: ["gorev"] })).eksik, ["görevler"]);
  assert.deepEqual((await readWorld(make({ tasks: null }), { parca: ["gorev"] })).eksik, [], "kayıt yoksa eksik değil");
});
