import assert from "node:assert/strict";
import { test } from "node:test";
import { readWorld } from "../src/dunya.js";
import { GOREV_KEY, checkTaskFollowup } from "../src/gorev.js";
import { partialAnswer, taskRequest } from "../src/gorev_dil.js";
import { handleMessage } from "../src/index.js";
import { PENDING_KEY, parseSchedule, trToMs } from "../src/logic.js";
import { aboutUser } from "../src/sohbet.js";

// Bütün değerler uydurmadır (repo herkese açık). 22.12.2026 salı 10:00
const at = (d, hh = 0, mm = 0) => trToMs(2026, 12, d, hh, mm);
const TASKS = { next: 3, items: [
  { id: 1, hedef: "EE452 projesi", son: "2026-12-24", bas: "2026-12-20", adimlar: [{ n: 1, metin: "Raporu yaz", dk: 60, gun: "2026-12-22" }, { n: 2, metin: "Sunum hazırla", gun: "2026-12-22" }] },
  { id: 2, hedef: "Burs başvurusu", son: "2026-12-30", bas: "2026-12-20", adimlar: [{ n: 1, metin: "Formu doldur" }, { n: 2, metin: "Raporu ekle" }] },
] };

function make({ now = at(22, 10), tasks = TASKS, rows = {}, ai = null } = {}) {
  const values = new Map(Object.entries({ "fit:state": { rules: [], site: { at: now, list: [] } }, [GOREV_KEY]: tasks, ...rows })
    .map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const kv = { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
  const ctx = {
    now, kv, schedule: parseSchedule("Salı 13:00-14:45 XX101 A1"), booked: {}, chatId: 1, sent: [], ai, homework: async () => [],
    reminders: { pending: async () => [], add: async () => {}, max: 100 },
    send: async (t) => { ctx.sent.push(t); return true; },
  };
  ctx.world = (opts) => readWorld(ctx, opts);
  return ctx;
}
const stored = (ctx) => JSON.parse(ctx.kv.values.get(GOREV_KEY)).items;
const say = (ctx, text) => handleMessage({ chat: { id: 1 }, text }, ctx);

test("cümleler: okuma, ekleme, adım, bitti, kaydırma, plan ve sil doğru komuta gider", async () => {
  const ctx = make();
  const cases = [
    ["Görevlerim ne durumda?", { args: "" }],
    ["EE452 projesinde ne kaldı?", { args: "1" }],
    ["yeni görev: Staj defteri, son gün 05.01", { args: "ekle Staj defteri | 2027-01-05" }],
    ["cumaya kadar Staj defteri diye görev ekle", { args: "ekle Staj defteri | 2026-12-25" }],
    ["EE452 projesine adım ekle: Kaynakça, 30 dakika, çarşamba", { args: "adim 1 Kaynakça | 30 | 2026-12-23" }],
    ["EE452 projesine adım ekle: Kaynakça", { args: "adim 1 Kaynakça" }],
    ["EE452 projesinde raporu bitirdim", { args: "tamam 1 1" }],
    ["1. görevin 2. adımını bitirdim", { args: "tamam 1 2" }],
    ["sunumu bitirdim", { args: "tamam 1 2" }],
    ["formunu hallettim", { args: "tamam 2 1" }],
    ["sunumu erteliyorum", { args: "kaydir 1 2" }],
    ["sunumu perşembeye al", { args: "kaydir 1 2 2026-12-24" }],
    ["1. görevin 1. adımını yarına kaydır", { args: "kaydir 1 1 2026-12-23" }],
    ["EE452 projesini planla", { args: "planla 1" }],
    ["burs başvurusu için plan çıkar", { args: "planla 2" }],
    ["EE452 görevini sil", { args: "sil 1" }],
  ];
  for (const [text, want] of cases) assert.deepEqual(await taskRequest(text, ctx), want, text);
});

test("anahtar kelimesiz cümle eşleşmezse ya da birden çok adaya uyarsa yutulmaz; soru ve olumsuz yazmaz", async () => {
  const ctx = make();
  for (const text of ["raporu bitirdim", "ödevi bitirdim", "ders bitti", "sunum bitti", "proje bitti", "raporu bitirdim mi?", "raporu bitirmedim",
    "yarını planla", "Staj defteri", "kitabı perşembeye al", "kitabı al", "1 ve 3 bitti", "EE452 projesini sil"]) {
    assert.equal(await taskRequest(text, ctx), null, text);
  }
  // Anahtar kelimeyle: hiçbir şey yazmaz, adayları ya da örneği söyler
  assert.match((await taskRequest("raporu adımını bitirdim", ctx)).reply, /^Hangi adım\?\n• EE452 projesi: Raporu yaz · <code>\/gorev tamam 1 1<\/code>\n• Burs başvurusu: Raporu ekle · <code>\/gorev tamam 2 2<\/code>$/);
  assert.match((await taskRequest("kitap adımını bitirdim", ctx)).reply, /bulamadım/);
  assert.match((await taskRequest("yeni görev: Staj defteri", ctx)).reply, /son günü yaz/);
  assert.equal(stored(ctx)[0].adimlar.some((a) => a.bitti), false);

  // Eşleşmeyen kısa cümle sohbete ve planlayıcıya gider (planlayıcı çağrılır, görev değişmez)
  const asked = [];
  const ai = make({ ai: { chat: async (m) => { asked.push(m); return { islemler: [], cevap: "Güzel, tebrikler." }; } } });
  await say(ai, "raporu bitirdim");
  assert.equal(asked.length >= 1, true);
  assert.equal(stored(ai)[0].adimlar.some((a) => a.bitti), false);
  // Tek adaya uyan cümle yapay zekâ çağırmadan işlenir
  const one = make({ ai: { chat: async () => { throw new Error("çağrılmamalı"); } } });
  await say(one, "sunumu bitirdim");
  assert.equal(stored(one)[0].adimlar[1].bitti, "2026-12-22");
  assert.match(one.sent.at(-1), /✅ 2\. Sunum hazırla/);
});

test("görev kapatma onay ister; evet yapay zekâsız kapatır; bekleyen onayı ezmez", async () => {
  const ctx = make();
  await say(ctx, "EE452 projesi bitti");
  assert.equal(ctx.sent.at(-1), "🏁 <b>EE452 projesi</b> görevini kapatayım mı? (2 adım işaretlenmeden kalır) (<b>evet</b> / <b>hayır</b>)");
  assert.deepEqual(JSON.parse(ctx.kv.values.get(PENDING_KEY)), { command: "gorev", args: "bitti 1" });
  assert.equal(stored(ctx)[0].bitti, undefined);
  await say(ctx, "evet");
  assert.equal(stored(ctx)[0].bitti, "2026-12-22");

  const busy = make({ rows: { [PENDING_KEY]: { odeme: { id: 1, ay: "2026-12" } } } });
  await say(busy, "burs görevini bitirdim");
  assert.match(busy.sent.at(-1), /kapatayım mı\? \(2 adım işaretlenmeden kalır\)\nKapatmak için: <code>\/gorev bitti 2<\/code>$/);
  assert.deepEqual(JSON.parse(busy.kv.values.get(PENDING_KEY)), { odeme: { id: 1, ay: "2026-12" } });
});

test("kaydırma günü: son günden sonrası reddedilir; ileri gün kayma sayılır, öne alma sayılmaz", async () => {
  const ctx = make();
  await say(ctx, "sunumu cumaya al");
  assert.match(ctx.sent.at(-1), /son günden \(Perşembe 24\.12\) sonra olamaz|son günden .* sonra olamaz/);
  await say(ctx, "sunumu perşembeye al");
  assert.deepEqual([stored(ctx)[0].adimlar[1].gun, stored(ctx)[0].adimlar[1].kayma], ["2026-12-24", 1]);
  await say(ctx, "sunumu yarına al");
  assert.deepEqual([stored(ctx)[0].adimlar[1].gun, stored(ctx)[0].adimlar[1].kayma], ["2026-12-23", 1]);
});

test("akşam sorusuna kısmi cevap: yalnız seçilen adımlar; yapay zekâsız da", async () => {
  assert.deepEqual(partialAnswer("1 ve 3 bitti", 3), { verb: "tamam", picks: [1, 3] });
  assert.deepEqual(partialAnswer("sadece 2'yi kaydir", 2), { verb: "kaydir", picks: [2] });
  assert.deepEqual(partialAnswer("ilkini bitirdim", 2), { verb: "tamam", picks: [1] });
  assert.equal(partialAnswer("4 bitti", 3), null);
  assert.equal(partialAnswer("raporu bitirdim", 3), null);

  const ctx = make({ now: at(22, 19, 22) });
  await checkTaskFollowup(ctx);
  await say(ctx, "2 bitti");
  assert.deepEqual(stored(ctx)[0].adimlar.map((a) => a.bitti ?? null), [null, "2026-12-22"]);
  assert.equal(ctx.kv.values.has(PENDING_KEY), false);

  const shift = make({ now: at(22, 19, 22) });
  await checkTaskFollowup(shift);
  await say(shift, "sadece 1'i kaydır");
  assert.deepEqual(stored(shift)[0].adimlar.map((a) => [a.gun, a.kayma ?? 0]), [["2026-12-23", 1], ["2026-12-22", 0]]);
});

test("kurtarma: planlayıcı sohbet seçse de görev okuma isteği listeyi gösterir; hedef cümlesi değil", async () => {
  const ctx = make({ ai: { chat: async () => ({ islemler: [], cevap: "Bilmiyorum." }) } });
  await say(ctx, "görevlerimde neler var");
  assert.match(ctx.sent.join("\n"), /🎯 <b>Görevler<\/b>/);
  const goal = make({ ai: { chat: async () => ({ islemler: [], cevap: "Hedefini sor." }) } });
  await say(goal, "haftalık hedef görevim neler");
  assert.doesNotMatch(goal.sent.join("\n"), /🎯 <b>Görevler<\/b>/);
});

test("sohbet bağlamı: en fazla 3 açık görev, son günü yakın olan önce; kayıt bozuksa satır yok", async () => {
  const many = { next: 6, items: [
    ...TASKS.items,
    { id: 3, hedef: "Staj", son: "2027-01-20", bas: "2026-12-20", adimlar: [] },
    { id: 4, hedef: "Kapandı", son: "2026-12-23", bas: "2026-12-20", adimlar: [], bitti: "2026-12-21" },
    { id: 5, hedef: "Kitap", son: "2026-12-23", bas: "2026-12-20", adimlar: [{ n: 1, metin: "Oku", bitti: "2026-12-21" }] },
  ] };
  const text = await aboutUser(make({ tasks: many }), "nasılsın");
  assert.match(text, /- Görevler: Kitap \(son 23\.12, 1 adımdan 1 bitti\); EE452 projesi \(son 24\.12, 2 adımdan 0 bitti\); Burs başvurusu \(son 30\.12, 2 adımdan 0 bitti\)/);
  assert.doesNotMatch(await aboutUser(make({ tasks: "{bozuk" }), "nasılsın"), /Görevler/);
});
