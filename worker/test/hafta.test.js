import test from "node:test";
import assert from "node:assert/strict";
import worker, { PcHub, handleMessage } from "../src/index.js";
import { trToMs } from "../src/logic.js";
import { PANEL_KEY } from "../src/panel.js";
import { weekRequest } from "../src/hafta.js";

function setup() {
  const db = new Map(), sent = [];
  const put = (day, key, value) => db.set("study:" + key + ":" + day, JSON.stringify(value));
  const ctx = {
    chatId: 42, now: trToMs(2027, 1, 3, 23, 59), send: async t => sent.push(t),
    kv: { get: async k => db.get(k) ?? null, put: async (k,v) => db.set(k,v) },
    pc: { call: async () => ({ item: null }) },
    ai: { chat: assert.fail }, canvas: assert.fail,
  };
  const ask = async text => {
    await handleMessage({ chat: { id: 42 }, text }, ctx);
    return sent.at(-1);
  };
  return { ctx, db, ask, put };
}

test("hafta yıl sınırını aşar, yanıt verilmeyen plan ve kalan oturumlar ayrı sayılır", async () => {
  const { put, ask, ctx } = setup();
  put("2026-12-27", "plan", ["7:8"]);
  put("2026-12-28", "plan", ["7:1","7:2","7:3"]);
  put("2026-12-28", "review", ["7:1","7:2"]);
  put("2026-12-28", "answer", { done: ["7:1"], left: ["7:2"] });
  put("2027-01-02", "review", ["7:2"]);
  put("2027-01-02", "answer", { done: ["7:2"], left: [] });
  put("2027-01-03", "plan", ["7:4"]);
  const text = await ask("Jarvis, haftayı değerlendirelim.");
  assert.match(text, /28.12.2026 – 03.01.2027/);
  assert.match(text, /Tamamlanan · 2\nSonraya kalan · 1\nDurumu bilinmeyen · 2/);
  assert.equal(text.match(/💡/g).length, 1);
  assert.equal(await ask("/hafta"), text);
  ctx.now += 60000;
  assert.doesNotMatch(await ask("Bu hafta nasıl geçti?"), /Tamamlanan/);
  assert.equal(weekRequest("bu hafta beni ne bekliyor?"), false);
});

test("geçersiz beyan, eksik kaynak ve hedef günleri doğrulanmadan sayılmaz", async () => {
  const { put, ask, ctx } = setup();
  put("2026-12-29", "review", ["7:1"]);
  put("2026-12-29", "answer", { done:["7:2"], left:[] });
  put("2026-12-30", "plan", ["bozuk"]);
  ctx.pc.call = async () => ({ item: { title: "A&B", step: "<Oku>", days:["2027-01-02","2027-01-02","2027-01-04"] } });
  const text = await ask("/hafta");
  assert.match(text, /Tamamlanan · 0[^]*bilinmeyen · 1/);
  assert.match(text, /1 günün çalışma kayıtlarına ulaşamadım/);
  assert.match(text, /A&amp;B · &lt;Oku&gt;\nTamamlandı · 02.01.2027\n/);
  ctx.kv.get = async () => { throw Error(); };
  ctx.pc = null;
  assert.doesNotMatch(await ask("/hafta"), /💡|Tamamlanan/);
});

test("panelde sabah hedef seçimi, öğlen kayıt, akşam gün ve hafta özeti", async t => {
  const { ctx, put, db } = setup();
  let now = trToMs(2026, 12, 31, 8);
  t.mock.method(Date, "now", () => now);
  const store = new Map();
  const storage = { delete: async k => store.delete(k), get: async k => store.get(k), put: async (k,v) => store.set(k,v), transaction: fn => fn(storage) };
  const hub = new PcHub({ storage, getWebSockets: () => [] }, {});
  const env = { KV: ctx.kv, TELEGRAM_CHAT_ID: "42", PC: { idFromName: x => x, get: () => ({
    fetch: (url, opts) => hub.fetch(new Request(url, opts)),
  }) } };
  db.set(PANEL_KEY, "test");
  const chat = async text => {
    const res = await worker.fetch(new Request("https://j.example/panel/chat", {
      method: "POST", headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }), env, { waitUntil() {} });
    assert.equal(res.status, 200);
    return (await res.json()).replies.join("\n");
  };
  assert.match(await chat("/hedef günlük Kitap | 10 sayfa"), /10 sayfa/);
  now += 5 * 3600000;
  await chat("/hedef bitti");
  await chat("/devam kaydet Raporu düzenle");
  now += 8 * 3600000;
  put("2026-12-31", "review", ["7:1"]);
  assert.match(await chat("/calisma hepsi"), /1\/1/);
  assert.match(await chat("Günü kapat"), /Çalışmayı bitirdin[^]*Bugün tamamladın[^]*Raporu düzenle/);
  assert.match(await chat("/hafta"), /Tamamlanan · 1[^]*Tamamlandı · 31.12.2026/);
});

test("akşam yanıtı haftayı kapsayacak süreyle saklanır", async () => {
  const { put, ctx, ask } = setup();
  put("2027-01-03", "review", ["1:1"]);
  let ttl;
  ctx.kv.put = async (key, value, options) => { if (key.startsWith("study:answer:")) ttl = options.expirationTtl; };
  await ask("/calisma hepsi");
  assert.equal(ttl, 8 * 86400);
});
