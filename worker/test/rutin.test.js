import assert from "node:assert/strict";
import { test } from "node:test";
import { handleMessage } from "../src/index.js";
import { PENDING_KEY } from "../src/logic.js";
import { RUTIN_KEY, routineDefinition, stepError, validRoutines } from "../src/rutin.js";
import { buildBackup, parseBackup } from "../src/yedek.js";

const fakeKv = () => { const data = new Map(); return { data, get: async (k) => data.get(k) ?? null, put: async (k, v) => void data.set(k, v), delete: async (k) => void data.delete(k), list: async () => ({ keys: [], list_complete: true }) }; };
function make(extra = {}) {
  const jobs = [], sent = [], kv = fakeKv();
  const ctx = { chatId: 1, now: Date.UTC(2026, 11, 26, 9), kv, send: async (t) => { sent.push(t); return true; }, pc: { call: async (op, b) => { if (op === "send") jobs.push(`${b.is} ${b.arg}`.trim()); return { paired: true, online: true, reply: `${b?.is} tamam` }; } }, ...extra };
  return { jobs, sent, kv, say: (text) => handleMessage({ chat: { id: 1 }, text }, ctx) };
}

test("rutin: kur, adıyla çalıştır, güncelle, sil", async () => {
  const m = make();
  await m.say("/rutin film zamanı = /pc aç netflix ; /pc ses 40");
  assert.match(m.sent.at(-1), /Kaydettim/);
  await m.say("Jarvis, Film zamanı!");
  assert.deepEqual(m.jobs, ["ac netflix", "ses 40"]);
  assert.match(m.sent.at(-1), /film zamanı[^]*ac tamam[^]*ses tamam/);
  await m.say("/rutin Film Zamanı = /pc kilitle");
  assert.equal(JSON.parse(m.kv.data.get(RUTIN_KEY)).items.length, 1);
  await m.say("/rutin sil film zamanı");
  assert.deepEqual(JSON.parse(m.kv.data.get(RUTIN_KEY)).items, []);
});

test("rutin: sorulmadan çalışmaması gereken komut giremez", () => {
  for (const s of ["/pc kapat", "/pc yeniden", "/pc kamera", "/pc kayıp", "/pc ayır", "/sil 1", "/hafiza sil 3", "/fitness iptal salı", "/harcama 50 yemek", "/devamsizlik EE1", "/el onay 123456", "/pilot x: y", "/gmail taslak 1 x",
    "/aklimda sil 1", "/cikis durak 1", "/rutin film", "/yedek", "selam"]) assert.notEqual(stepError(s), "", s);
  for (const s of ["/pc ses 40", "/pc aç spotify", "/gunum", "/hava", "/otobus 7548 292", "/odak 25", "/gmail"]) assert.equal(stepError(s), "", s);
});

test("rutin: bozuk kayıt ezilmez, bilinmeyen mesaj normal yoldan gider", async () => {
  const m = make();
  m.kv.data.set(RUTIN_KEY, "{bozuk");
  await m.say("/rutin film zamanı = /pc ses 40");
  assert.match(m.sent.at(-1), /okuyamadım/);
  assert.equal(m.kv.data.get(RUTIN_KEY), "{bozuk");
  await m.say("film zamanı");
  assert.match(m.sent.at(-1), /yardim/);
});

test("rutin: cümleyle kurulur, ancak evetten sonra kaydedilir; kapatma reddedilir", async () => {
  const plan = (...metin) => JSON.stringify({ islemler: metin.map((t) => ({ ad: "bilgisayar", metin: t })), cevap: "" });
  let answer = plan("aç netflix", "ses 40");
  const m = make({ ai: { chat: async () => answer, talk: async () => "" } });
  await m.say("film zamanı deyince netflixi aç, sesi 40 yap");
  assert.match(m.sent.at(-1), /kaydedeyim mi[^]*\/pc aç netflix[^]*\/pc ses 40/);
  assert.equal(m.kv.data.has(RUTIN_KEY), false);
  assert.deepEqual(m.jobs, [], "kurarken hiçbir adım çalışmaz");
  await m.say("evet");
  assert.deepEqual(JSON.parse(m.kv.data.get(RUTIN_KEY)).items, [{ ad: "film zamanı", adimlar: ["/pc aç netflix", "/pc ses 40"] }]);
  answer = plan("kapat");
  await m.say("iyi geceler deyince bilgisayarı kapat");
  assert.equal(m.kv.data.has(PENDING_KEY), false);
  assert.equal(routineDefinition("Ahmet gelince haber ver"), null);
});

test("rutin: yedeğe girer, bozuk yedek reddedilir", async () => {
  const kv = fakeKv(), v = { items: [{ ad: "film zamanı", adimlar: ["/pc ses 40"] }] };
  await kv.put(RUTIN_KEY, JSON.stringify(v));
  const b = await buildBackup(kv, Date.now());
  assert.deepEqual(b.veriler.rutinler, v);
  assert.ok(parseBackup(JSON.stringify(b)).data);
  b.veriler.rutinler.items[0].adimlar = ["/pc kapat"];
  assert.ok(parseBackup(JSON.stringify(b)).error, "yedekle tehlikeli adım sokulamaz");
  assert.equal(validRoutines({ items: [{ ad: "sil hepsi", adimlar: ["/gunum"] }] }), false);
});
