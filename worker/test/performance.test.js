import assert from "node:assert/strict";
import test from "node:test";
import worker, { aiTalk, sendDueReminders } from "../src/index.js";
import { askJson } from "../src/ai.js";

// Her örnekte yeni bir Worker isteği açılır. Telegram ve Canvas tamamen yerel taklitlerdir.
async function update(env, message) {
  const tasks = [];
  await worker.fetch(new Request("https://example.org/telegram", {
    method: "POST",
    headers: { "X-Telegram-Bot-Api-Secret-Token": "test" },
    body: JSON.stringify({ message: { chat: { id: 42 }, ...message } }),
  }), {
    WEBHOOK_SECRET: "test", TELEGRAM_CHAT_ID: "42", TELEGRAM_BOT_TOKEN: "test",
    KV: { get: async () => null, put: async () => {}, delete: async () => {} }, ...env,
  }, { waitUntil: p => tasks.push(p) });
  await Promise.all(tasks);
}

test("ödev ve notlar aynı istekte tek Canvas okuması paylaşır, sonraki mesaj yeniden okur", async t => {
  const paths = [];
  const courses = [1, 2, 3].map(id => ({ id, name: "Ders " + id }));
  t.mock.method(globalThis, "fetch", async url => {
    if (!url.startsWith("https://canvas.example/")) return Response.json({ ok: true });
    paths.push(url);
    return Response.json(url.includes("courses?") ? courses : []);
  });
  const env = {
    CANVAS_TOKEN: "test", CANVAS_BASE_URL: "https://canvas.example",
    AI: { run: async (_, input) => ({ response: input.response_format
      ? { islemler: [{ ad: "odevler" }, { ad: "notlar" }] } : "Tamam" }) },
  };
  await update(env, { text: "Ödevlerimi ve notlarımı göster" });
  assert.equal(paths.length, 4);
  assert.equal(new Set(paths).size, 4);
  await update(env, { text: "/notlar" });
  assert.equal(paths.length, 8);
});

test("ilerideki uzun hatırlatmaların değeri ve sonraki sayfa okunmaz", async () => {
  const now = Date.now(), gets = [], sent = [];
  const keys = Array.from({ length: 11 }, (_, i) => ({
    name: "rem:" + String(now + i * 60000).padStart(15, "0") + ":x", metadata: { inValue: true },
  }));
  let pages = 0;
  const kv = {
    list: async ({ cursor }) => {
      pages++;
      return cursor ? { keys: [], list_complete: true } : { keys, cursor: "more", list_complete: false };
    },
    get: async k => { gets.push(k); return "Ders"; }, delete: async () => {},
  };
  assert.equal(await sendDueReminders({ now, kv, send: async text => sent.push(text) }), 1);
  assert.equal(gets.length, 1);
  assert.equal(pages, 1);
  assert.match(sent[0], /Ders/);
});

test("günlük kota bittiyse sohbet yedek modeli çağırmaz", async () => {
  let calls = 0;
  const env = { CHAT_MODEL: "first", AI_MODEL: "second", AI: {
    run: async () => { calls++; throw new Error("3036: daily free allocation"); },
  } };
  await assert.rejects(aiTalk(env, []), /3036/);
  assert.equal(calls, 1);
});

test("JSON şema hatası tekrar denenir, kota hatası tekrar denenmez", async () => {
  let calls = 0;
  const ctx = { ai: { chat: async () => { calls++; throw new Error("3036"); } } };
  await assert.rejects(askJson(ctx, [], {}, 5), /3036/);
  assert.equal(calls, 1);
  ctx.ai.chat = async (_, opts) => { if (opts.schema) throw new Error("schema"); return "ok"; };
  assert.equal(await askJson(ctx, [], {}, 5), "ok");
});

test("JSON şema reddedilince yalnız hata türü loglanır, mesaj içeriği loglanmaz", async t => {
  const warn = t.mock.method(console, "warn", () => {});
  const ctx = { ai: { chat: async (_, opts) => { if (opts.schema) throw new Error("5021: gizli kullanıcı mesajı"); return "ok"; } } };
  await askJson(ctx, [{ role: "user", content: "gizli kullanıcı mesajı" }], {}, 5);
  ctx.ai.chat = async (_, opts) => (opts.schema ? "" : "ok");
  await askJson(ctx, [], {}, 5);
  ctx.ai.chat = async (_, opts) => { if (opts.schema) throw new Error("zaman aşımı"); return "ok"; };
  await askJson(ctx, [], {}, 5);
  const lines = warn.mock.calls.map(c => c.arguments.join(" "));
  assert.deepEqual(lines, [
    "JSON şeması kullanılamadı, şemasız soruldu: 5021",
    "JSON şeması kullanılamadı, şemasız soruldu: boş cevap",
    "JSON şeması kullanılamadı, şemasız soruldu: zaman aşımı",
  ]);
  assert.ok(lines.every(l => !l.includes("gizli")));
});

test("JSON şemalı cevabın yalnız türü loglanır", async t => {
  const log = t.mock.method(console, "log", () => {});
  const ctx = { ai: { chat: async () => ({ islemler: [], cevap: "gizli" }) } };
  await askJson(ctx, [], {}, 5);
  ctx.ai.chat = async () => '{"islemler":[],"cevap":"gizli"}';
  await askJson(ctx, [], {}, 5);
  const lines = log.mock.calls.map(c => c.arguments.join(" "));
  assert.deepEqual(lines, ["JSON şemalı cevabın türü: object", "JSON şemalı cevabın türü: string"]);
});

test("fotoğrafta günlük kota bittiğinde yedek model çağrılmaz", async t => {
  let calls = 0;
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.includes("/getFile?")) return Response.json({ result: { file_path: "foto.jpg" } });
    if (url.endsWith("/sendMessage")) sent.push(JSON.parse(init.body).text);
    return new Response("test");
  });
  await update({ AI: { run: async () => { calls++; throw new Error("3036"); } } },
    { photo: [{ file_id: "abc", width: 80, height: 80 }], caption: "Bu nedir?" });
  assert.equal(calls, 1);
  assert.match(sent.join(" "), /Hafızaya kaydettim.*kotası dolduğu/s);
});

test("Canvas 503 sonrası ikinci denemenin sonucu aynı mesajdaki diğer komutla paylaşılır", async t => {
  let requests = 0;
  t.mock.method(globalThis, "fetch", async url => {
    if (!url.startsWith("https://canvas.example/")) return Response.json({ ok: true });
    return ++requests === 1 ? new Response("", { status: 503 }) : Response.json([]);
  });
  await update({
    CANVAS_TOKEN: "test", CANVAS_BASE_URL: "https://canvas.example",
    AI: { run: async (_, input) => ({ response: input.response_format
      ? { islemler: [{ ad: "odevler" }, { ad: "notlar" }] } : "Tamam" }) },
  }, { text: "Ödevlerimi ve notlarımı göster" });
  assert.equal(requests, 2);
});

test("hatırlatma taraması zamanı gelmiş sonraki sayfayı da işler", async () => {
  const now = Date.now(), sent = [];
  const kv = {
    list: async ({ cursor }) => ({
      keys: [{ name: "rem:" + (cursor ? now : now - 1) + ":x", metadata: { text: cursor ? "B" : "A" } }],
      cursor: "next", list_complete: Boolean(cursor),
    }),
    delete: async () => {},
  };
  assert.equal(await sendDueReminders({ now, kv, send: async text => sent.push(text) }), 2);
  assert.deepEqual(sent.map(s => s.slice(-1)), ["A", "B"]);
});

const canvasEnv = { CANVAS_TOKEN: "test", CANVAS_BASE_URL: "https://canvas.example" };

test("menüde geçici ağ hatası bir kez telafi edilir, Telegram gönderimi yinelenmez", async t => {
  let gets = 0;
  const messages = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.endsWith("/sendMessage")) {
      messages.push(JSON.parse(opts.body).text);
      return Response.json({ ok: true });
    }
    assert.equal(opts.method, "GET");
    if (++gets === 1) throw new TypeError("network");
    return Response.json({ days: { "2026-12-14": ["Çorba"] } });
  });
  await update({ MENU_URL: "https://menu.example/menu" }, { text: "/yemek 14.12.2026" });
  assert.equal(gets, 2);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /Çorba/);
});

test("Canvas erişim reddi, kota ve Retry-After için otomatik tekrar yapılmaz", async t => {
  let calls = 0;
  let status;
  t.mock.method(globalThis, "fetch", async url => {
    if (!url.startsWith("https://canvas.example/")) return Response.json({ ok: true });
    calls++;
    return new Response("", { status, headers: status === 503 ? { "Retry-After": "30" } : {} });
  });
  for (status of [401, 403, 404, 429, 503]) await update(canvasEnv, { text: "/odevler" });
  assert.equal(calls, 5);
});

test("eş zamanlı Canvas hataları tek ek istek paylaşır, ödev listesi tam sayılmaz", async t => {
  let calls = 0;
  const messages = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("/sendMessage")) {
      messages.push(JSON.parse(init.body).text);
      return Response.json({ ok: true });
    }
    if (url.includes("courses?")) return Response.json([{ id: 1 }, { id: 2 }, { id: 3 }]);
    calls++;
    return new Response("", { status: 502 });
  });
  await update(canvasEnv, { text: "/odevler" });
  assert.equal(calls, 4);
  assert.match(messages[0], /3 dersin ödev listesi okunamadı/);
  assert.doesNotMatch(messages[0], /✅ Bekleyen ödev yok/);
});
