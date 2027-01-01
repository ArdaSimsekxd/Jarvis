// Okuma hatası kayıtları silmemeli, aynı anda gelen yazmalar birbirini ezmemeli, kapalı panel bildirimi yutmamalı.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AKLIMDA_KEY, addItem } from "../src/aklimda.js";
import { ANI_KEY, setCaption } from "../src/ani.js";
import { BUS_KEY, cmdOtobus } from "../src/bus.js";
import { CARGO_KEY, cmdKargo } from "../src/cargo.js";
import { DEVAM_KEY, cmdDevamsizlik } from "../src/devam.js";
import { STATE_KEY, cmdFitness, runFitness } from "../src/fitness.js";
import { addSpending, cmdButce, BUTCE_KEY, monthKey, removeSpending } from "../src/harcama.js";
import { panelSender, handleMessage } from "../src/index.js";
import { READ_FAIL, ReadFail } from "../src/logic.js";
import { MEMORY_KEY, addNote, makeNote, removeNote } from "../src/memory.js";
import { ODEME_KEY, cmdOdeme } from "../src/odeme.js";
import { MUTE_KEY, unmuteMail } from "../src/panel.js";
import { RESTORE_KEY, applyRestore } from "../src/yedek.js";
import { PcHub } from "../src/pc.js";
import { sirali } from "../src/pc_is_sira.js";
import { TAKIP_KEY, addFollowup, cmdTakip } from "../src/takip.js";

const NOW = Date.parse("2026-12-27T12:00:00Z");
function kvOf(seed = {}, broken = null) {
  const values = new Map(Object.entries(seed)), puts = [];
  return {
    values, puts,
    async get(k) { await new Promise((r) => setTimeout(r, 2)); if (k === broken) throw new Error("KV GET failed: 500"); return values.get(k) ?? null; },
    async put(k, v) { puts.push(k); values.set(k, v); }, async delete(k) { puts.push(k); values.delete(k); },
    async list() { return { keys: [], list_complete: true }; },
  };
}
const schedule = { 1: [{ code: "EE452", start: "09:00", end: "10:50" }] };
const month = monthKey(NOW);

const WRITERS = [
  ["hafıza ekle", MEMORY_KEY, (kv) => addNote(kv, makeNote({ text: "x" }, NOW))],
  ["hafıza sil", MEMORY_KEY, (kv) => removeNote(kv, 1)],
  ["aklımda", AKLIMDA_KEY, (kv) => addItem(kv, "süt", NOW, "a")],
  ["harcama ekle", month, (kv) => addSpending(kv, { kurus: 100, cat: "a", day: NOW })],
  ["harcama sil", month, (kv) => removeSpending(kv, NOW, 1)],
  ["bütçe", BUTCE_KEY, (kv) => cmdButce(["3000"], { kv, now: NOW })],
  ["ödeme", ODEME_KEY, (kv) => cmdOdeme("ekle net 300 5", { kv, now: NOW })],
  ["anı", ANI_KEY, (kv) => setCaption(kv, "2026-12-27", "x")],
  ["devamsızlık", DEVAM_KEY, (kv) => cmdDevamsizlik("EE452", { kv, now: NOW, schedule })],
  ["kargo", CARGO_KEY, (kv) => cmdKargo("aras 1234567890", { kv, now: NOW })],
  ["durak", BUS_KEY, (kv) => cmdOtobus("sil ev", { kv, now: NOW })],
  ["takip ekle", TAKIP_KEY, (kv) => addFollowup(kv, { question: "Hocaya mail attın mı?" }, NOW)],
  ["takip kapat", TAKIP_KEY, (kv) => cmdTakip("kapat", { kv, now: NOW })],
  ["fitness komutu", STATE_KEY, (kv) => cmdFitness("sil 1", { kv, now: NOW, booked: {} })],
  ["fitness zamanlayıcı", STATE_KEY, (kv) => runFitness({ kv, now: NOW, booked: {}, record() {} })],
  ["mail susturma", MUTE_KEY, (kv) => unmuteMail(kv, "from", "a")],
];
for (const [name, key, write] of WRITERS) {
  test(`okuma hatası kaydı ezmez: ${name}`, async () => {
    assert.ok(key, "anahtar dışa aktarılmış olmalı");
    const kv = kvOf({ [key]: "ESKİ" }, key);
    await assert.rejects(() => write(kv), ReadFail);
    assert.equal(kv.values.get(key), "ESKİ");
    assert.ok(!kv.puts.includes(key));
  });
}

test("okuma hatası kullanıcıya söylenir, sessiz kalınmaz", async () => {
  const sent = [], kv = kvOf({}, month);
  await handleMessage({ chat: { id: 1 }, text: "dün markete 320 TL harcadım" }, { chatId: 1, kv, now: NOW, send: async (t) => { sent.push(t); return true; } });
  assert.deepEqual(sent, [READ_FAIL]);
});

test("aynı anda gelen yazmalar PcHub'da sıraya girer", async () => {
  const kv = kvOf(), hub = new PcHub({ storage: {} }, { KV: kv });
  const ctx = { kv, now: NOW, siraCall: async (body) => JSON.parse(JSON.stringify(await hub.internal("sira", body))) };
  await Promise.all(["süt", "ekmek", "çay"].map((t) => sirali(ctx, "aklimdaEkle", t)));
  await Promise.all([100, 200, 300].map((kurus) => sirali(ctx, "harcamaEkle", { kurus, cat: "a", day: NOW })));
  assert.equal(JSON.parse(kv.values.get(AKLIMDA_KEY)).items.length, 3);
  assert.deepEqual(JSON.parse(kv.values.get(month)).items.map((x) => x.id), [1, 2, 3]);
  // Hata hem çağırana ReadFail olarak döner hem sıradakini durdurmaz
  const bad = kvOf({}, AKLIMDA_KEY); hub.env.KV = bad; hub.siraYazilan = new Map();
  await assert.rejects(() => sirali(ctx, "aklimdaEkle", "x"), ReadFail);
  hub.env.KV = kv;
  assert.equal((await sirali(ctx, "aklimdaEkle", "y")).item.text, "y");
});

test("panel kapalıyken otomatik bildirim Telegram'a gider", async (t) => {
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url) => { urls.push(String(url)); return Response.json({ ok: true }); });
  assert.equal(await panelSender({ PANEL: "kapali", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1", PC: {} })("⏰ Hatırlatma"), true);
  assert.match(urls[0], /sendMessage$/);
});

test("biçimi bozuk bütçe kaydının üstüne yazılmaz", async () => {
  for (const bad of ['{"aylik":500000,"kat":"bozuk"}', '{"aylik":"500000"}', "[]"]) {
    const kv = kvOf({ [BUTCE_KEY]: bad });
    await assert.rejects(() => cmdButce(["yemek", "2000"], { kv, now: NOW }), ReadFail);
    assert.equal(kv.values.get(BUTCE_KEY), bad);
  }
});

test("dünkü devamsızlık silinirken bugünkü kayda dokunulmaz", async () => {
  const days = [{ day: "2026-12-26", hours: 2 }, { day: "2026-12-27", hours: 2 }], kv = kvOf({ [DEVAM_KEY]: JSON.stringify({ courses: { EE452: { days } } }) });
  await cmdDevamsizlik("ee452 sil dun", { kv, now: NOW, schedule });
  assert.deepEqual(JSON.parse(kv.values.get(DEVAM_KEY)).courses.EE452.days, [days[1]]);
});

test("KV yeni yazılanı geç gösterse de art arda iki kayıt kaybolmaz", async () => {
  const kv = kvOf(); const hub = new PcHub({ storage: {} }, { KV: { ...kv, get: async () => null } });   // hep eski (boş) hâli gösterir
  const ctx = { kv, now: NOW, siraCall: (body) => hub.internal("sira", body) };
  await sirali(ctx, "harcamaEkle", { kurus: 8000, cat: "kahve", day: NOW });
  await sirali(ctx, "harcamaEkle", { kurus: 2500, cat: "simit", day: NOW });
  assert.equal(JSON.parse(kv.values.get(month)).items.length, 2);
});

test("yedek geri yüklenirken ve hemen sonra eklenen harcama ne kaybolur ne eskiyi geri getirir", async () => {
  const old = JSON.stringify({ next: 2, items: [{ id: 1, day: "2026-12-01", kurus: 100, cat: "eski" }] });
  const saved = { next: 2, items: [{ id: 1, day: "2026-12-02", kurus: 900, cat: "yedek" }] };
  const kv = kvOf({ [month]: old, [RESTORE_KEY]: JSON.stringify({ veriler: { harcama: { [month.split(":")[1]]: saved } } }) });
  const hub = new PcHub({ storage: {} }, { KV: { ...kv, get: async (k) => (k === month ? old : null) } });   // KV hep eski kaydı gösterir
  const ctx = { kv, now: NOW, siraCall: (body) => hub.internal("sira", body) };
  const before = sirali(ctx, "harcamaEkle", { kurus: 500, cat: "once", day: NOW });   // geri yükleme sırasında süren iş
  await Promise.all([before, applyRestore(ctx)]);
  await sirali(ctx, "harcamaEkle", { kurus: 700, cat: "sonra", day: NOW });
  assert.deepEqual(JSON.parse(kv.values.get(month)).items.map((x) => x.cat), ["yedek", "sonra"]);
});

test("yarıda kalan geri yükleme söylenir ve aynı yedek yeniden onaylanabilir", async () => {
  const m = new Map(), kv = { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, String(v)), delete: async (k) => void m.delete(k) };
  const saved = [];
  let n = 0;
  const ctx = {
    kv, now: Date.now(), maxReminders: 20, reminders: async () => saved, saveReminder: async (at, text) => void saved.push({ at, text }),
    siraCall: async ({ arg }) => { if (++n === 2) throw new Error("bağlantı düştü"); await kv.put(...arg); return { sonuc: null }; },
  };
  const ay = { next: 1, items: [] };
  m.set(RESTORE_KEY, JSON.stringify({ veriler: { harcama: { "2026-10": ay, "2026-11": ay, "2026-12": ay } } }));
  assert.match(await applyRestore(ctx), /yarıda kaldı.*\/yedek onayla/s);
  assert.match(await applyRestore(ctx), /✅ Yedek geri yüklendi: 3 kayıt/);
  assert.deepEqual([...m.keys()].sort(), ["harcama:2026-10", "harcama:2026-11", "harcama:2026-12"]);
});
