import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EL_HELP, cmdEl, elRequest } from "../src/el.js";
import { handleMessage } from "../src/index.js";
import { HELP } from "../src/logic.js";
import { PcHub } from "../src/pc.js";

const pcOf = (reply) => { const calls = []; return { calls, pc: { call: async (op, body) => { calls.push([op, body]); return reply; } } }; };
const fakeKv = () => {
  const data = new Map();
  return { get: async (k) => data.get(k) ?? null, put: async (k, v) => void data.set(k, v), delete: async (k) => void data.delete(k), list: async () => ({ keys: [], list_complete: true }) };
};

test("/el satırı olduğu gibi bilgisayara gider", async () => {
  const { calls, pc } = pcOf({ paired: true, online: true, reply: "🦾 Bakıyorum <b>" });
  const sent = [];
  await handleMessage({ text: "/el takip https://a.example/Ürün?x=1 1500" }, { pc, kv: fakeKv(), now: Date.now(), send: async (t) => { sent.push(t); return true; } });
  assert.deepEqual(sent, ["🦾 Bakıyorum &lt;b&gt;"]);
  assert.deepEqual(calls, [["send", { is: "el", arg: "takip https://a.example/Ürün?x=1 1500" }]]);
});

test("/el: yardım, bağlı değil, kapalı, cevap yok, çok uzun", async () => {
  assert.equal(await cmdEl("", {}), EL_HELP);
  assert.match(await cmdEl("liste", {}), /yok/);
  assert.match(await cmdEl("liste", pcOf({ paired: false })), /\/pc bağla/);
  assert.match(await cmdEl("liste", pcOf({ paired: true, online: false })), /bağlı değil/);
  assert.match(await cmdEl("liste", pcOf({ paired: true, online: true, timeout: true })), /ilettim/);
  const long = pcOf({});
  assert.match(await cmdEl("x".repeat(1001), long), /uzun/);
  assert.equal(long.calls.length, 0);
});

test("/el form: satırlar alan olur, onay yalnız açık komutla gider", async () => {
  const { calls, pc } = pcOf({ paired: true, online: true, reply: "🦾" });
  const sent = [];
  const say = (text) => handleMessage({ text }, { pc, kv: fakeKv(), now: Date.now(), send: async (t) => { sent.push(t); return true; } });
  await say("/el form https://a.example/r\nAd Soyad: Deneme Kişi\n\n Saat: 17:00\ndüğme: Randevu Al");
  await say("/el onay 123456");
  await say("/el vazgec");
  const lines = () => calls.filter(([op]) => op === "send").map(([, body]) => body.arg);
  assert.deepEqual(lines(), ["form https://a.example/r | Ad Soyad: Deneme Kişi | Saat: 17:00 | düğme: Randevu Al", "onay 123456", "vazgec"]);
  for (const text of ["evet", "onay 123456", "123456", "onaylıyorum"]) assert.equal(elRequest(text), null, text);
  assert.equal(await cmdEl("form", {}), EL_HELP);
});

test("açık cümleler tanınır, belirsizler planlayıcıya kalır", () => {
  for (const [text, line] of [
    ["https://a.example/Urun 1500 TL altına düşünce haber ver", "takip https://a.example/Urun 1500"],
    ["Bu ürün 1.500 liranın altına inince bana haber ver https://a.example/u.", "takip https://a.example/u 1.500"],
    ["Kayseri'den İstanbul'a cuma otobüs bileti bul", "bilet kayseri istanbul cuma otobüs"],
    ["Kayseri'den İstanbul Anadolu yakasına cuma otobüs bileti bul", "bilet kayseri istanbul anadolu cuma otobüs"],
    ["kayseriden istanbula cuma otobüs bileti bul", "bilet kayseriden istanbula cuma otobüs"],
    ["kayseriden istanbul anadoluya cuma otobüs bileti bul", "bilet kayseriden istanbul anadolu cuma otobüs"],
    ["istanbul avrupadan kayseriye yarın otobüs bileti bul", "bilet istanbul avrupa kayseriye yarın otobüs"],
    ["yarın istanbul avrupa kayseri otobüs bileti ara", "bilet istanbul avrupa kayseri yarın otobüs"],
    ["yarın kayseri izmir uçak bileti ara", "bilet kayseri izmir yarın uçak"],
    ["Kayseri İstanbul 26.12 için en ucuz otobüs bileti bul!", "bilet kayseri istanbul 26.12 otobüs"],
  ]) assert.equal(elRequest(text), line, text);
  for (const text of ["otobüs bileti bul", "kayseri istanbul otobüs bileti bul", "https://a.example/u özetle", "https://a.example/u 1500", "https://a.example/u 1500 TL altına düşünce satın al",
    "yarın kayseri istanbul cuma otobüs bul", "yarın otobüs kaçta", "kulaklık 1500 altına düşünce haber ver", "", null]) assert.equal(elRequest(text), null, String(text));
});

test("cümle yapay zekâya gitmeden bilgisayara iletilir", async () => {
  const { calls, pc } = pcOf({ paired: true, online: true, reply: "🦾 Bakıyorum" });
  const sent = [];
  await handleMessage({ text: "Kayseri'den İstanbul'a cuma otobüs bileti bul" }, { pc, kv: fakeKv(), now: Date.now(), send: async (t) => { sent.push(t); return true; }, ai: { chat: async () => { throw new Error("model çağrılmamalı"); } } });
  assert.deepEqual(calls.filter(([op]) => op === "send"), [["send", { is: "el", arg: "bilet kayseri istanbul cuma otobüs" }]]);
  assert.match(sent.join("\n"), /Bakıyorum/);
});

test("/pc/haber: anahtar ister, sayfa yazısını kaçışlar, Telegram almazsa 502", async () => {
  const data = new Map();
  const storage = { transaction(fn) { return fn(this); }, get: async (k) => data.get(k), put: async (k, v) => void data.set(k, v), delete: async (k) => data.delete(k), setAlarm: async () => {}, getAlarm: async () => null };
  const hub = new PcHub({ storage, getWebSockets: () => [], blockConcurrencyWhile: (f) => f() }, { TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42" });
  const post = (path, body, token) => hub.fetch(new Request(`https://j.example${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }));
  const { code } = await (await post("/internal/pair", {})).json();
  const calls = [], real = globalThis.fetch;
  let status = 200;
  globalThis.fetch = async (url, init) => { calls.push([String(url), JSON.parse(init.body)]); return new Response("{}", { status }); };
  try {
    const { token } = await (await post("/pc/pair", { code })).json();
    calls.length = 0;
    assert.equal((await post("/pc/haber", { metin: "x" }, "yanlis")).status, 401);
    assert.equal((await post("/pc/haber", { metin: " " }, token)).status, 400);
    assert.equal((await post("/pc/haber", { metin: { a: 1 } }, token)).status, 400);
    assert.equal(calls.length, 0);
    assert.equal((await post("/pc/haber", { metin: "🎯 <a href='x'>/pc kapat</a> & 5 TL" }, token)).status, 200);
    assert.equal(calls.length, 1);
    assert.match(calls[0][0], /sendMessage$/);
    assert.equal(calls[0][1].chat_id, "42");
    assert.match(calls[0][1].text, /&lt;a href=.*\/pc kapat&lt;\/a&gt; &amp; 5 TL/);
    assert.equal((await (await post("/internal/chatget", {})).json()).log.length, 1, "panel sohbetine de düşer");
    status = 500;
    assert.equal((await post("/pc/haber", { metin: "x" }, token)).status, 502);
  } finally { globalThis.fetch = real; }
});

test("/el yardımda, menüde ve README'de", () => {
  const root = new URL("../../", import.meta.url);
  const read = (p) => readFileSync(new URL(p, root), "utf8");
  assert.match(HELP, /\/el — /);
  assert.match(read("scripts/deploy_worker.sh"), /"command":"el"/);
  assert.match(read("README.md"), /\| `\/el takip/);
});
