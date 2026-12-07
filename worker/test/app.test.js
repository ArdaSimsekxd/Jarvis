import assert from "node:assert/strict";
import { test } from "node:test";
import { b64url, encryptPayload, fromB64url, makeVapidKeys, trustedEndpoint, vapidHeader } from "../src/webpush.js";
import { PcHub } from "../src/pc.js";
import { readFileSync } from "node:fs";
import { PANEL_CLOSED, PANEL_KEY, SERVICE_WORKER, cmdBul, cmdPanel, handlePanel, panelClosed, plainText, reminderItems } from "../src/panel.js";
import worker, { appPusher } from "../src/index.js";

const enc = new TextEncoder();

async function hkdf(salt, ikm, info, n) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, n * 8));
}

// Telefonun yapacağı çözme (RFC 8291): şifrelemenin doğru olduğunu gösterir
async function decrypt(body, ua, auth) {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
  const asKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
  const info = new Uint8Array([...enc.encode("WebPush: info\0"), ...uaPublic, ...asPublic]);
  const ikm = await hkdf(auth, shared, info, 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, cipher));
  assert.equal(plain.at(-1), 2, "son kayıt işareti");
  return new TextDecoder().decode(plain.slice(0, -1));
}

async function fakeSubscription() {
  const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const p256dh = b64url(await crypto.subtle.exportKey("raw", ua.publicKey));
  return { ua, auth, sub: { endpoint: "https://web.push.apple.com/QWx4", keys: { p256dh, auth: b64url(auth) } } };
}

test("bildirim şifrelemesi telefonda çözülebilir", async () => {
  const { ua, auth, sub } = await fakeSubscription();
  const body = await encryptPayload(sub, JSON.stringify({ title: "⏰ Hatırlatma", body: "Kütüphane" }));
  assert.deepEqual([...body.slice(16, 20)], [0, 0, 16, 0]);
  assert.equal(body[20], 65);
  assert.deepEqual(JSON.parse(await decrypt(body, ua, auth)), { title: "⏰ Hatırlatma", body: "Kütüphane" });
});

test("VAPID imzası doğrulanır", async () => {
  const vapid = await makeVapidKeys();
  assert.equal(fromB64url(vapid.publicKey).length, 65);
  const header = await vapidHeader("https://web.push.apple.com/abc", vapid, "https://github.com/x/y", 1_800_000_000_000);
  const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header);
  assert.equal(k, vapid.publicKey);
  const [h, c, sig] = jwt.split(".");
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(c)));
  assert.deepEqual(claims, { aud: "https://web.push.apple.com", exp: 1_800_000_000 + 12 * 3600, sub: "https://github.com/x/y" });
  const pub = await crypto.subtle.importKey("raw", fromB64url(vapid.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, fromB64url(sig), enc.encode(`${h}.${c}`)));
  assert.ok(trustedEndpoint("https://web.push.apple.com/x"));
  assert.ok(trustedEndpoint("https://fcm.googleapis.com/fcm/send/x"));
  assert.equal(trustedEndpoint("https://evil.example/push.apple.com"), false);
  assert.equal(trustedEndpoint("http://web.push.apple.com/x"), false);
});

function fakeState() {
  const data = new Map(), sockets = [];
  return {
    data, sockets,
    storage: { async get(k) { return data.get(k); }, async put(k, v) { data.set(k, structuredClone(v)); }, async delete(k) { return data.delete(k); } },
    getWebSockets: (tag) => sockets.filter((ws) => !tag || ws.tags.includes(tag)),
    getTags: (ws) => ws.tags,
  };
}
const fakeWs = (tags) => ({ tags, sent: [], closed: null, send(m) { this.sent.push(m); }, close(c) { this.closed = c; } });
const call = async (hub, op, body = {}) => (await hub.fetch(new Request(`https://pc/internal/${op}`, { method: "POST", body: JSON.stringify(body) }))).json();

test("hub: uygulamaya haber verir, bilgisayarla karıştırmaz", async () => {
  const state = fakeState();
  const hub = new PcHub(state, {});
  const app = fakeWs(["app"]);
  state.sockets.push(app);
  await state.storage.put("token", "x");
  await state.storage.put("cache:data", { value: 1, exp: Date.now() + 1e6 });
  assert.deepEqual(await call(hub, "status"), { paired: true, online: false }, "telefon bağlantısı bilgisayar sayılmaz");
  await call(hub, "notify");
  assert.equal(state.data.has("cache:data"), false);
  assert.deepEqual(app.sent.map((m) => JSON.parse(m)), [{ tip: "yenile" }]);
  const pc = fakeWs(["pc"]);
  state.sockets.push(pc);
  await hub.webSocketClose(pc, 1006, "");
  assert.deepEqual(JSON.parse(app.sent.at(-1)), { tip: "pc", online: false });
});

test("hub: uygulama giriş kodu bir kez kullanılır", async () => {
  const hub = new PcHub(fakeState(), {});
  const { code } = await call(hub, "lcode");
  assert.deepEqual(await call(hub, "lcheck", { code: "ZZZZ-ZZZZ" }), { ok: false });
  assert.deepEqual(await call(hub, "lcheck", { code: code.toLowerCase() }), { ok: true });
  assert.deepEqual(await call(hub, "lcheck", { code }), { ok: false, expired: true });
});

test("hub: bildirim abonelikleri ve gönderme", async () => {
  const state = fakeState();
  const hub = new PcHub(state, {});
  const { sub } = await fakeSubscription();
  assert.deepEqual(await call(hub, "pushsub", { sub: { ...sub, endpoint: "https://kotu.example/x" } }), { ok: false });
  assert.deepEqual(await call(hub, "pushsub", { sub }), { ok: true });
  const second = { ...sub, endpoint: "https://web.push.apple.com/eski" };
  await call(hub, "pushsub", { sub: second });
  const calls = [];
  hub.pushFetch = async (url, init) => { calls.push({ url, init }); return new Response("", { status: url.endsWith("eski") ? 410 : 201 }); };
  assert.deepEqual(await call(hub, "push", { title: "⏰ Hatırlatma", body: "Kütüphane" }), { sent: 1 });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init.headers["Content-Encoding"], "aes128gcm");
  assert.match(calls[0].init.headers.Authorization, /^vapid t=.+, k=.+$/);
  assert.deepEqual(state.data.get("subs").map((s) => s.endpoint), [sub.endpoint], "410 veren abonelik silinir");
  const { publicKey } = await call(hub, "vapid");
  assert.equal(publicKey, state.data.get("vapid").publicKey, "anahtar bir kez üretilir");
  await call(hub, "pushclear");
  assert.equal(state.data.has("subs"), false);
});

test("hub: panel kapalıyken hiçbir bildirim gitmez (kayıp modu ve telefonumu bul dahil)", async () => {
  const state = fakeState();
  const hub = new PcHub(state, { PANEL: "kapali" });
  const { sub } = await fakeSubscription();
  await state.storage.put("subs", [sub]);
  const calls = [];
  hub.pushFetch = async (url) => { calls.push(url); return new Response("", { status: 201 }); };
  assert.deepEqual(await call(hub, "push", { title: "⏰ Hatırlatma", body: "Kütüphane" }), { sent: 0 });
  assert.deepEqual(await hub.pushAll({ title: "🚨 Kayıp modu", body: "1. rapor" }), { sent: 0 }, "Telegram mesajı sessize alınmaz");
  assert.deepEqual(calls, []);
  assert.deepEqual(state.data.get("subs"), [sub], "abonelikler silinmez: panel açılınca bildirimler geri gelir");
});

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); } };
}
const req = (path, { method = "GET", key, body } = {}) => new Request(`https://jarvis.x.workers.dev${path}`, {
  method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
});

test("uygulama dosyaları, kodla giriş ve sohbet", async () => {
  const calls = [];
  const ctx = {
    kv: fakeKv({ [PANEL_KEY]: "anahtar" }),
    pc: { call: async (op, body) => { calls.push([op, body]); return op === "lcheck" ? { ok: body.code === "ABCD-EFGH" } : op === "lcode" ? { code: "WXYZ-2345" } : { ok: true }; } },
  };
  const src = { chat: async (text, loc, only) => [loc ? `Konum: ${loc.latitude},${loc.longitude}${only ? ` ${only}` : ""}` : `Cevap: <b>${text}</b>`] };

  const manifest = await (await handlePanel(req("/panel/manifest.webmanifest"), ctx, src)).json();
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/panel");
  const sw = await handlePanel(req("/panel/sw.js"), ctx, src);
  assert.equal(sw.headers.get("Service-Worker-Allowed"), "/panel");
  assert.equal(await sw.text(), SERVICE_WORKER);
  const icon = new Uint8Array(await (await handlePanel(req("/panel/icon-180.png"), ctx, src)).arrayBuffer());
  assert.deepEqual([...icon.slice(1, 4)], [80, 78, 71], "PNG");
  assert.equal((await handlePanel(req("/panel/"), ctx, src)).status, 200);

  assert.equal((await handlePanel(req("/panel/login", { method: "POST", body: { code: "yanlis" } }), ctx, src)).status, 403);
  assert.deepEqual(await (await handlePanel(req("/panel/login", { method: "POST", body: { code: "ABCD-EFGH" } }), ctx, src)).json(), { key: "anahtar" });

  assert.equal((await handlePanel(req("/panel/chat", { method: "POST", body: { text: "selam" } }), ctx, src)).status, 401);
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { text: "selam" } }), ctx, src)).json(), { replies: ["Cevap: <b>selam</b>"] });
  // 🚌 düğmesi: konum yalnızca o soru için gider; bozuk konum yok sayılır
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { location: { lat: 38.74, lon: 35.47 } } }), ctx, src)).json(), { replies: ["Konum: 38.74,35.47"] });
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { location: { lat: 38.74, lon: 35.47 }, only: "tram" } }), ctx, src)).json(), { replies: ["Konum: 38.74,35.47 tram"] });
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { location: { lat: 38.74, lon: 35.47 }, only: "<x>" } }), ctx, src)).json(), { replies: ["Konum: 38.74,35.47"] });
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { location: { lat: "x", lon: 999 } } }), ctx, src)).json(), { replies: [] });

  assert.equal((await handlePanel(req("/panel/push", { method: "POST", body: {} }), ctx, src)).status, 401);
  await handlePanel(req("/panel/push", { method: "POST", key: "anahtar", body: { sub: { endpoint: "https://web.push.apple.com/x" } } }), ctx, src);
  assert.deepEqual(calls.filter(([op]) => op.startsWith("push")).map(([op]) => op), ["pushsub", "push"]);

  const msg = await cmdPanel("", { ...ctx, origin: "https://jarvis.x.workers.dev" });
  assert.match(msg, /Ana Ekrana Ekle/);
  assert.match(msg, /<code>WXYZ-2345<\/code>/);
  await cmdPanel("yenile", { ...ctx, origin: "https://jarvis.x.workers.dev" });
  assert.ok(calls.some(([op]) => op === "pushclear"), "yenilenince eski cihazların bildirimi kesilir");
});

test("Jarvis'in kendiliğinden gönderdiği mesajlar bildirime çevrilir", async () => {
  assert.equal(plainText("⏰ <b>Hatırlatma</b>\nKütüphane &amp; kitap &lt;3"), "⏰ Hatırlatma\nKütüphane & kitap <3");
  const ops = [];
  let devices = 1;
  const env = { PC: { idFromName: (n) => n, get: () => ({ fetch: async (url, init) => {
    ops.push([new URL(url).pathname, JSON.parse(init.body)]);
    return new Response(JSON.stringify({ sent: devices }));
  } }) } };
  const push = appPusher(env);
  // Bildirim uygulamaya ulaşınca true: o zaman Telegram mesajı sessiz gider
  assert.equal(await push("⏰ <b>Hatırlatma</b>\nKütüphane"), true);
  assert.equal(await push("tek satır"), true);
  devices = 0;
  assert.equal(await push("3"), false, "uygulamaya ulaşılamadı: Telegram normal bildirir");
  assert.equal(await push("4"), false, "bir turda en fazla 3 bildirim; fazlası Telegram'dan");
  assert.deepEqual(ops.map(([, b]) => b), [
    { title: "⏰ Hatırlatma", body: "Kütüphane" }, { title: "Jarvis", body: "tek satır" }, { title: "Jarvis", body: "3" },
  ]);
  assert.equal(await appPusher({})("x"), false, "uygulama kurulu değilse Telegram bildirir");
});

test("panel: ortak sohbet geçmişi ve hatırlatma silme", async () => {
  const ctx = { kv: fakeKv({ [PANEL_KEY]: "anahtar" }) };
  const dropped = [];
  let log = [{ w: "me", t: "selam" }, { w: "bot", t: "Merhaba" }];
  const src = {
    chat: async () => [],
    chatLog: async () => log,
    chatClear: async () => { log = []; },
    dropReminder: async (k) => { if (!/^rem:\d{15}:\w+$/.test(k)) return false; dropped.push(k); return true; },
  };
  assert.equal((await handlePanel(req("/panel/chat"), ctx, src)).status, 401);
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { key: "anahtar" }), ctx, src)).json(), { log: [{ w: "me", t: "selam" }, { w: "bot", t: "Merhaba" }] });
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "DELETE", key: "anahtar" }), ctx, src)).json(), { log: [] });
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { key: "anahtar" }), ctx, { chat: src.chat })).json(), { log: null }, "depo yoksa eski davranış");

  assert.equal((await handlePanel(req("/panel/reminder", { method: "DELETE", body: { key: "rem:000001700000000:ab" } }), ctx, src)).status, 401);
  assert.equal((await handlePanel(req("/panel/reminder", { method: "DELETE", key: "anahtar", body: { key: "rem:000001700000000:ab" } }), ctx, src)).status, 200);
  assert.equal((await handlePanel(req("/panel/reminder", { method: "DELETE", key: "anahtar", body: { key: "panel:key" } }), ctx, src)).status, 400);
  assert.deepEqual(dropped, ["rem:000001700000000:ab"]);

  const now = 1_800_000_000_000;
  const items = reminderItems([
    { key: "rem:b", at: now + 7200e3, text: "Staj başvurusu", ev: "n1" },
    { key: "rem:a", at: now + 3600e3, text: "Hocaya mail at", ev: null },
    { key: "rem:old", at: now - 3600e3, text: "geçmiş" },
  ], now);
  assert.deepEqual(items.map((r) => [r.key, r.auto]), [["rem:a", false], ["rem:b", true]]);
});

test("panel kapalıyken: sayfa yerine not, veri ve bildirim yok, /panel ve /bul söyler", async () => {
  const kv = fakeKv({ [PANEL_KEY]: "anahtar" });
  const ops = [];
  const PC = { idFromName: (n) => n, get: () => ({ fetch: async (url) => {
    ops.push(new URL(url).pathname);
    return new Response(JSON.stringify({ sent: 1 }));
  } }) };
  const env = { PANEL: "kapali", KV: kv, PC };
  const call = (path, opts) => worker.fetch(req(path, opts), env, { waitUntil() {} });

  const page = await call("/panel");
  assert.equal(page.status, 503);
  assert.match(await page.text(), /şimdilik kapalı/);
  // Açık kalmış sayfa farklı sürüm görür, kendini yeniler ve notu açar (yeniden denemez)
  assert.deepEqual(await (await call("/panel/api", { key: "anahtar" })).json(), { v: "kapali" });
  for (const [path, method] of [["/panel/live?k=anahtar"], ["/panel/login", "POST"], ["/panel/chat", "POST"], ["/panel/sw.js"], ["/panel/push", "POST"]]) {
    assert.equal((await call(path, { method, key: "anahtar", body: method ? { text: "x", code: "1" } : undefined })).status, 503, path);
  }
  assert.deepEqual(ops, [], "panel kapalıyken bilgisayar/uygulama merkezine (PcHub) hiç gidilmez");

  // Jarvis'in kendi mesajları uygulamaya bildirim olarak gitmez: Telegram normal sesle bildirir
  assert.equal(await appPusher(env)("⏰ <b>Hatırlatma</b>\nKütüphane"), false);
  assert.deepEqual(ops, []);

  assert.equal(await cmdPanel("", { panelOff: true, kv, origin: "https://jarvis.x.workers.dev" }), PANEL_CLOSED);
  let rang = false;
  assert.match(await cmdBul("", { panelOff: true, pc: { call: async () => { rang = true; return {}; } } }), /şimdilik kapalı/);
  assert.equal(rang, false, "telefon çaldırılmaz");

  // Satır silinince panel eskisi gibi açılır
  const open = await worker.fetch(req("/panel"), { KV: kv, PC }, { waitUntil() {} });
  assert.equal(open.status, 200);
  assert.doesNotMatch(await open.text(), /şimdilik kapalı/);
});

test("wrangler.toml'daki PANEL satırı yalnızca \"kapali\" olabilir (yazım hatası paneli sessizce açık bırakmasın)", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const line = /^PANEL\s*=\s*"([^"]*)"/m.exec(toml);
  if (line) assert.equal(panelClosed({ PANEL: line[1] }), true, `PANEL = "${line[1]}"`);
});
