import assert from "node:assert/strict";
import { test } from "node:test";
import { b64url, encryptPayload, fromB64url, makeVapidKeys, trustedEndpoint, vapidHeader } from "../src/webpush.js";
import { PcHub } from "../src/pc.js";
import { readFileSync } from "node:fs";
import { PANEL_CLOSED, PANEL_KEY, SERVICE_WORKER, cmdBul, cmdPanel, handlePanel, loginCode, panelClosed, plainText, reminderItems } from "../src/panel.js";
import worker, { panelSender, appFeed, appPusher, relayInbox } from "../src/index.js";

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
    storage: { async transaction(fn) {return fn(this);}, async get(k) { return data.get(k); }, async put(k, v) { data.set(k, structuredClone(v)); }, async delete(k) { return data.delete(k); } },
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
  assert.deepEqual(await call(hub, "status"), { paired: true, online: false, phones: 0 }, "telefon bağlantısı bilgisayar sayılmaz");
  await call(hub, "notify");
  assert.equal(state.data.has("cache:data"), false);
  assert.deepEqual(app.sent.map((m) => JSON.parse(m)), [{ tip: "yenile" }]);
  const pc = fakeWs(["pc"]);
  state.sockets.push(pc);
  await hub.webSocketClose(pc, 1006, "");
  assert.deepEqual(JSON.parse(app.sent.at(-1)), { tip: "pc", online: false });
});

test("hub: ses programı (jarvis-ses) anahtarla bağlanır, panele haber verilir", async () => {
  const state = fakeState(), Old = { pair: globalThis.WebSocketPair, res: globalThis.Response };
  state.acceptWebSocket = (ws, tags) => { ws.tags = tags; state.sockets.push(ws); };
  globalThis.WebSocketPair = class { constructor() { this[0] = {}; this[1] = fakeWs([]); } };
  globalThis.Response = class extends Old.res { constructor(b, i) { super(b, i?.status === 101 ? {} : i); if (i?.status === 101) Object.defineProperty(this, "status", { value: 101 }); } };
  try {
    const hub = new PcHub(state, { KV: { get: async (k) => (k === "panel:key" ? "anahtar" : null) } });
    const live = async (q, key) => (await hub.fetch(new Request(`https://x/panel/live${q}`, { headers: { Upgrade: "websocket", ...(key ? { Authorization: `Bearer ${key}` } : {}) } }))).status;
    assert.equal(await live("?ses=1"), 401);
    assert.equal(await live("?ses=1", "yanlis"), 401);
    assert.equal(state.sockets.length, 0);
    assert.equal(await live("?k=anahtar"), 101);
    const [app] = state.sockets, last = () => JSON.parse(app.sent.at(-1));
    assert.deepEqual(last(), { tip: "ses", acik: false });
    assert.equal(await live("?ses=1", "anahtar"), 101);
    assert.deepEqual(last(), { tip: "ses", acik: true });
    const first = state.sockets[1];
    assert.equal(await live("?ses=1", "anahtar"), 101);
    assert.equal(first.closed, 4000, "tek ses programı");
    await hub.webSocketClose(first, 4000, "");
    assert.deepEqual(last(), { tip: "ses", acik: true }, "yenisi bağlıyken kapandı denmez");
    state.sockets.splice(1, 1);
    assert.equal((await call(hub, "status")).online, false, "ses programı bilgisayar ajanı sayılmaz");
    await hub.webSocketClose(state.sockets[1], 1000, "");
    state.sockets.splice(1);
    assert.deepEqual(last(), { tip: "ses", acik: false });
    // Yalnız telefondaki panel "tel" etiketi alır: masaüstündeki açık panel telefonu susturmasın
    assert.deepEqual(app.tags, ["app"]);
    await hub.fetch(new Request("https://x/panel/live?k=anahtar", { headers: { Upgrade: "websocket", "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X)" } }));
    assert.deepEqual(state.sockets.at(-1).tags, ["app", "tel"]);
  } finally { globalThis.WebSocketPair = Old.pair; globalThis.Response = Old.res; }
});

test("hub: giriş kodu her cihazda geçer, art arda 10 yanlışta giriş kilitlenir", async () => {
  const hub = new PcHub(fakeState(), {});
  const told = [];
  hub.tgFetch = async (url, init) => { told.push(JSON.parse(init.body).text); return new Response("{}"); };
  const expect = "ABCD-EFGH";
  assert.deepEqual(await call(hub, "lcheck", { code: "abcd efgh", expect }), { ok: true });
  assert.deepEqual(await call(hub, "lcheck", { code: expect, expect }), { ok: true }, "ikinci cihaz da aynı kodla girer");
  assert.deepEqual(await call(hub, "lcheck", { code: expect }), { ok: false }, "beklenen kod yoksa giriş olmaz");
  for (let i = 0; i < 8; i += 1) assert.deepEqual(await call(hub, "lcheck", { code: "ZZZZ-ZZZZ", expect }), { ok: false });
  assert.deepEqual(await call(hub, "lcheck", { code: "ZZZZ-ZZZZ", expect }), { ok: false, locked: true });
  assert.deepEqual(told,[]);
  assert.match((await call(hub,"notices")).items[0].t,/10 kez yanlış kod/);
  assert.deepEqual(await call(hub, "lcheck", { code: expect, expect }), { ok: false, locked: true }, "kilitliyken doğru kod da beklemeli");
  await call(hub, "lreset");
  assert.deepEqual(await call(hub, "lcheck", { code: expect, expect }), { ok: true }, "/panel yenile kilidi kaldırır");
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
    pc: { call: async (op, body) => { calls.push([op, body]); return op === "lcheck" ? { ok: body.code === body.expect } : { ok: true }; } },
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

  const code = await loginCode("anahtar");
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(await loginCode("anahtar"), code, "kod anahtar değişmedikçe aynı");
  assert.notEqual(await loginCode("yeni-anahtar"), code, "/panel yenile kodu da değiştirir");
  assert.equal((await handlePanel(req("/panel/login", { method: "POST", body: { code: "yanlis" } }), ctx, src)).status, 403);
  const login = await handlePanel(req("/panel/login", { method: "POST", body: { code } }), ctx, src);
  assert.deepEqual(await login.json(), { key: "anahtar" });
  assert.match(login.headers.get("Set-Cookie"), /^jarvis_giris=anahtar; Path=\/panel; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict$/, "giriş çerezde de saklanır");
  assert.equal((await handlePanel(req("/panel/login", { method: "POST", body: { code } }), { ...ctx, pc: { call: async () => ({ ok: false, locked: true }) } }, src)).status, 429);

  // Sayfanın hafızası silinse de çerezle giriş geri gelir; eski ya da başka çerezle gelmez
  const session = (cookie) => handlePanel(new Request("https://jarvis.x.workers.dev/panel/session", { headers: cookie ? { Cookie: cookie } : {} }), ctx, src);
  assert.deepEqual(await (await session("baska=1; jarvis_giris=anahtar")).json(), { key: "anahtar" });
  assert.equal((await session("jarvis_giris=eski-anahtar")).status, 401);
  assert.equal((await session("")).status, 401);

  assert.equal((await handlePanel(req("/panel/chat", { method: "POST", body: { text: "selam" } }), ctx, src)).status, 401);
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { text: "selam" } }), ctx, src)).json(), { replies: ["Cevap: <b>selam</b>"] });
  // 🚌 düğmesi: konum yalnızca o soru için gider; bozuk konum yok sayılır
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { location: { lat: 38.74, lon: 35.47 } } }), ctx, src)).json(), { replies: ["Konum: 38.74,35.47"] });
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { location: { lat: 38.74, lon: 35.47 }, only: "tram" } }), ctx, src)).json(), { replies: ["Konum: 38.74,35.47 tram"] });
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { location: { lat: 38.74, lon: 35.47 }, only: "<x>" } }), ctx, src)).json(), { replies: ["Konum: 38.74,35.47"] });
  assert.deepEqual(await (await handlePanel(req("/panel/chat", { method: "POST", key: "anahtar", body: { location: { lat: "x", lon: 999 } } }), ctx, src)).json(), { replies: [] });

  assert.equal((await handlePanel(req("/panel/push", { method: "POST", body: {} }), ctx, src)).status, 401);
  await handlePanel(req("/panel/push", { method: "POST", key: "anahtar", body: { sub: { endpoint: "https://web.push.apple.com/x" } } }), ctx, src);
  assert.deepEqual(calls.filter(([op]) => op.startsWith("push")).map(([op]) => op), ["pushsub"]);

  const msg = await cmdPanel("", { ...ctx, origin: "https://jarvis.x.workers.dev" });
  assert.match(msg, /Ana Ekrana Ekle/);
  assert.ok(msg.includes(`<code>${code}</code>`), "mesajda sabit giriş kodu");
  assert.ok((await cmdPanel("", { ...ctx, origin: "https://jarvis.x.workers.dev" })).includes(`<code>${code}</code>`), "yeniden /panel aynı kodu verir");
  const renewed = await cmdPanel("yenile", { ...ctx, origin: "https://jarvis.x.workers.dev" });
  assert.ok(!renewed.includes(`<code>${code}</code>`), "yenileyince kod değişir");
  assert.ok(renewed.includes(`<code>${await loginCode(ctx.kv.values.get(PANEL_KEY))}</code>`));
  assert.ok(calls.some(([op]) => op === "pushclear"), "yenilenince eski cihazların bildirimi kesilir");
  assert.ok(calls.some(([op]) => op === "lreset"), "yenilenince yanlış deneme kilidi kalkar");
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
  // Bildirim uygulamaya ulaşınca true: kanal yalnız Jarvis
  assert.equal(await push("⏰ <b>Hatırlatma</b>\nKütüphane"), true);
  assert.equal(await push("tek satır"), true);
  devices = 0;
  assert.equal(await push("3"), false, "uygulamaya ulaşılamadı: mesaj panelde kalır");
  assert.equal(await push("4"), false, "bir turda en fazla 3 bildirim; fazlası gruplanır");
  assert.deepEqual(ops.map(([, b]) => b), [
    { title: "⏰ Hatırlatma", body: "Kütüphane", metin: "⏰ <b>Hatırlatma</b>\nKütüphane" },
    { title: "Jarvis", body: "tek satır", metin: "tek satır" }, { title: "Jarvis", body: "3", metin: "3" },
  ]);
  assert.equal(await appPusher({})("x"), false, "uygulama kurulu değilse push gönderilmez");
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
    { key: "rem:c", at: now + 9000e3, text: "🎯 Proje: Rapor", ev: "gorev:1:2" },   // adım hatırlatması maildeki tarihten değil
  ], now);
  assert.deepEqual(items.map((r) => [r.key, r.auto]), [["rem:a", false], ["rem:b", true], ["rem:c", false]]);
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

  // Jarvis'in kendi mesajları uygulamaya bildirim olarak gitmez: Telegram yedeği yok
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

test("Canvas bildirimleri panele geçer: sohbete Jarvis'in satırı olarak yazılır, bildirim olur, aynısı iki kez gelmez", async () => {
  const NOW = Date.UTC(2026, 11, 8, 19, 31);
  const state = fakeState();
  const hub = new PcHub(state, {});
  const app = fakeWs(["app"]);
  state.sockets.push(app);
  let hubCalls = 0;
  const PC = { idFromName: (n) => n, get: () => ({ fetch: async (url, init) => { hubCalls += 1; return hub.fetch(new Request(url, init)); } }) };
  const grade = '📊 [EE452-S1] <b>Not girildi:</b> Midterm → 55/100\n<a href="https://canvas.example/courses/1/grades">Canvas\'ta aç</a>';
  const hw = "📝 [EE452-S1] <b>Yeni ödev:</b> Midterm\nTeslim: teslim tarihi yok";
  const kv = fakeKv({ "panel:inbox": JSON.stringify([{ at: NOW - 60000, t: hw }, { at: NOW - 59999, t: grade }]) });
  const pushed = [];
  const push = async (text) => { pushed.push(text); return true; };

  assert.equal(await relayInbox({ PC, KV: kv }, push, NOW), 2);
  assert.deepEqual(pushed, [hw, "📊 [EE452-S1] <b>Not girildi:</b> Midterm → 55/100"], "bildirimde bağlantı yok");
  const log = (await call(hub, "chatget")).log;
  assert.deepEqual(log.map((x) => [x.w, x.t]), [["bot", hw], ["bot", grade]], "sohbette bağlantısıyla durur");
  assert.deepEqual(JSON.parse(app.sent.at(-1)), { tip: "yenile" }, "açık panel hemen yenilenir");

  // 2 dakika sonra kuyruk aynı: bir şey geçmez; yeni gelen yalnızca kendisi geçer
  assert.equal(await relayInbox({ PC, KV: kv }, push, NOW + 120000), 0);
  assert.equal(pushed.length, 2);
  await kv.put("panel:inbox", JSON.stringify([{ at: NOW - 60000, t: hw }, { at: NOW - 59999, t: grade }, { at: NOW + 500000, t: "📢 Duyuru" }]));
  assert.equal(await relayInbox({ PC, KV: kv }, push, NOW + 600000), 1);
  assert.deepEqual(pushed.at(-1), "📢 Duyuru");

  // 15 dakikadan eski kuyruk, bozuk kuyruk PcHub'ı hiç çağırmaz
  const before = hubCalls;
  assert.equal(await relayInbox({ PC, KV: kv }, push, NOW + 3600000), 0);
  assert.equal(await relayInbox({ PC, KV: fakeKv({ "panel:inbox": "{bozuk" }) }, push, NOW), 0);
  assert.equal(await relayInbox({ KV: kv }, push, NOW + 600000), 0);
  assert.equal(hubCalls, before);
});

test("Jarvis'in kendiliğinden gönderdikleri panelin sohbetine düşer ve açık panel yenilenir; panel kapalıysa dokunulmaz", async () => {
  const state = fakeState();
  const hub = new PcHub(state, {});
  const app = fakeWs(["app"]);
  state.sockets.push(app);
  let hubCalls = 0;
  const PC = { idFromName: (n) => n, get: () => ({ fetch: async (url, init) => { hubCalls += 1; return hub.fetch(new Request(url, init)); } }) };
  await appFeed({ PC }, ["⏰ <b>Hatırlatma</b>\nKütüphane", "📅 Mailde tarih buldum"]);
  assert.deepEqual((await call(hub, "chatget")).log.map((x) => [x.w, x.t]), [["bot", "⏰ <b>Hatırlatma</b>\nKütüphane"], ["bot", "📅 Mailde tarih buldum"]]);
  assert.deepEqual(JSON.parse(app.sent.at(-1)), { tip: "yenile" });
  const before = hubCalls;
  await appFeed({ PC }, []);
  await appFeed({ PC, PANEL: "kapali" }, ["x"]);
  await appFeed({}, ["x"]);
  assert.equal(hubCalls, before, "bir şey yoksa ya da panel kapalıysa çağrılmaz");
});

test("yalnız Jarvis: telefon izni yokken kayıt korunur, panel kaydı yoksa hatırlatma bekler", async()=>{
  const hub=new PcHub(fakeState(),{});
  const PC={idFromName:n=>n,get:()=>({fetch:(url,init)=>hub.fetch(new Request(url,init))})};
  const env={PC,KV:fakeKv({[PANEL_KEY]:"key"})};
  const send=panelSender(env);
  assert.equal(await send("☀️ Günaydın"),true);
  assert.equal(await panelSender({})("hatırlatma"),false);
  assert.equal(await panelSender({PC},async()=>{throw Error("ağ");})("⏰ Teslim"),true);
  const read=key=>handlePanel(req("/panel/notices",{key}),{kv:env.KV,pc:{call:(op,body)=>call(hub,op,body)}},{});
  assert.equal((await read("wrong")).status,401);
  const notices=(await (await read("key")).json()).items;
  assert.deepEqual(notices.map(x=>x.t),["☀️ Günaydın","⏰ Teslim"]);
  assert.deepEqual(notices,(await call(hub,"chatget")).log);
  await call(hub,"chatclear");
  assert.deepEqual((await call(hub,"notices")).items,[]);
});

test("eşzamanlı sabah, Canvas, mail ve gecikmiş akşam kuyrukları kayıpsız ve tek sefer okunur",async()=>{
  const NOW=Date.now();
  const hub=new PcHub(fakeState(),{});
  const PC={idFromName:n=>n,get:()=>({fetch:(url,init)=>hub.fetch(new Request(url,init))})};
  const KV=fakeKv();
  for(const source of ["canvas","morning","mail","menu"]){
    await KV.put("panel:inbox:"+source,JSON.stringify([{at:NOW,t:source}]));
  }
  const seen=[],push=async t=>seen.push(t);
  assert.equal(await relayInbox({PC,KV},push,NOW),4);
  await KV.put("panel:inbox:evening",JSON.stringify([{at:NOW-3600000,t:"evening"}]));
  assert.equal(await relayInbox({PC,KV},push,NOW),1);
  assert.equal(await relayInbox({PC,KV},push,NOW),0);
  assert.deepEqual(seen.sort(),["canvas","evening","mail","menu","morning"]);
  assert.equal((await call(hub,"notices")).items.length,5);
});

test("gerçek zamanlayıcı hatırlatmayı ve yeni notu Jarvis'e kaydeder, Telegram'a istek yapmaz",async()=>{
  const now=Date.UTC(2026,11,13,8,47);
  const state=fakeState(), hub=new PcHub(state,{}), calls=[];
  const PC={idFromName:n=>n,get:()=>({fetch:(url,init)=>hub.fetch(new Request(url,init))})};
  const due="rem:"+String(now-1000).padStart(15,"0")+":test";
  const KV=fakeKv({[due]:"1","panel:inbox:canvas":JSON.stringify([{at:now-500,t:"📊 Not girildi · 55/100"}])});
  KV.list=async ({prefix})=>({keys:KV.values.has(due) && due.startsWith(prefix) ? [{name:due,metadata:{text:"Başvuru"}}]:[],list_complete:true});
  KV.delete=async k=>KV.values.delete(k);
  const old=globalThis.fetch;
  globalThis.fetch=async url=>{calls.push(String(url));return new Response("",{status:503});};
  try {
    const jobs=[];
    await worker.scheduled({scheduledTime:now},{PC,KV,TELEGRAM_BOT_TOKEN:"test",TELEGRAM_CHAT_ID:"42"},{waitUntil:p=>jobs.push(p)});
    await Promise.all(jobs);
    const entries=(await call(hub,"notices")).items.map(x=>x.t);
    assert.ok(entries.some(t=>t.includes("55/100")));
    assert.ok(entries.some(t=>t.includes("Başvuru")));
    assert.equal(KV.values.has(due),false);
    assert.ok(!calls.some(url=>url.includes("api.telegram.org")));
  } finally { globalThis.fetch=old; }
});

test("bildirim testi yalnız isteği yapan tarayıcıyı sınar, eski cihazdan başarı saymaz",async()=>{
  const state=fakeState(), hub=new PcHub(state,{}), targets=[];
  const {sub}=await fakeSubscription();
  const other={...sub,endpoint:"https://web.push.apple.com/phone"};
  const ctx={kv:fakeKv({[PANEL_KEY]:"p"}),pc:{call:(op,body)=>call(hub,op,body)}};
  await call(hub,"pushsub",{sub:other});
  let status=201;
  hub.pushFetch=async url=>{targets.push(url);return new Response("",{status:url===other.endpoint?201:status});};
  const run=async()=> (await handlePanel(req("/panel/push",{method:"POST",key:"p",body:{sub}}),ctx,{})).json();
  assert.equal((await run()).sent,true);
  status=503;
  assert.deepEqual(await run(),{ok:true,sent:false,status:503});
  assert.equal(state.data.get("subs").length,2);
  status=410;
  assert.deepEqual(await run(),{ok:true,sent:false,expired:true,status:410});
  assert.deepEqual(targets,Array(3).fill(sub.endpoint));
  assert.deepEqual(state.data.get("subs"),[other]);
});

test("canlı yedek abonelik olmadan yalnız paneli uyarır, sessiz mesaj ve telefon araması ayrıdır",async()=>{
  const state=fakeState(), hub=new PcHub(state,{}), app=fakeWs(["app"]), pc=fakeWs(["pc"]);
  state.getTags=ws=>ws.tags;
  state.sockets.push(app,pc);
  await hub.webSocketMessage(app,"notice-test");
  await hub.webSocketMessage(pc,"notice-test");
  assert.deepEqual(app.sent,["notice-ready"]);
  app.sent.length=0;
  const PC={idFromName:n=>n,get:()=>({fetch:(url,init)=>hub.fetch(new Request(url,init))})};
  const send=panelSender({PC});
  await send("Sessiz kayıt",{silent:true});
  await send("Yeni not\nEE4005 · 55");
  await hub.pushAll({bul:true,title:"Telefon"});
  const alerts=app.sent.map(x=>JSON.parse(x)).filter(m=>m.tip==="live-notice");
  assert.equal(alerts.length,1);
  assert.equal(alerts[0].title,"Yeni not");
  assert.equal(alerts[0].body,"EE4005 · 55");
  assert.ok(alerts[0].id);
  assert.deepEqual(pc.sent,[]);
});

test("bildirim bölümü: not, ödev, mail kendi bölümünü açar; yeni not Canvas önbelleğini düşürür", async () => {
  const { noticeSection, noticeUrl } = await import("../src/logic.js");
  assert.equal(noticeSection("📊 [EE452] <b>Not girildi:</b> Lab → 85"), "s-notlar");
  assert.equal(noticeSection("📝 Yeni ödev"), "s-odev");
  assert.equal(noticeSection("📧 Okul maili"), "s-mail");
  assert.equal(noticeSection("📢 Duyuru"), "", "eşleşmeyen bildirim merkezini açar");
  assert.equal(noticeUrl("📊 Not"), "/panel?bildirim=1&bolum=s-notlar");
  assert.equal(noticeUrl("📢 Duyuru"), "/panel?bildirim=1");

  const state = fakeState(), hub = new PcHub(state, {});
  await state.storage.put("cache:canvas", { value: 1, exp: Date.now() + 1e6 });
  await call(hub, "feed", { texts: ["📢 Duyuru"] });
  assert.equal(state.data.has("cache:canvas"), true, "duyuru Canvas önbelleğine dokunmaz");
  await call(hub, "feed", { texts: ["📊 Not girildi"] });
  assert.equal(state.data.has("cache:canvas"), false, "yeni not kutuya hemen düşer");
  assert.deepEqual(state.data.get("notices").map((x) => x.s ?? ""), ["", "s-notlar"]);
  assert.match(SERVICE_WORKER, /url\.indexOf\("\/panel\?bildirim=1"\) === 0\) list\[i\]\.postMessage\(\{ tip: "bildirim", bolum:/, "açık panel de bölüme gider");
});

test("bildirim hiçbir telefona ulaşmazsa Telegram'dan gider; yalnız bilgisayar tarayıcısı yetmez", async () => {
  const state = fakeState(), hub = new PcHub(state, { TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42" }), tg = [], hedef = [];
  const { sub } = await fakeSubscription();
  const pc = { ...sub, endpoint: "https://fcm.googleapis.com/pc" }, tel = { ...sub, endpoint: "https://web.push.apple.com/tel" };
  let durum = 201, red = false;
  hub.pushFetch = async (url) => { hedef.push(url); return new Response("", { status: url === tel.endpoint ? durum : 201 }); };
  hub.tgFetch = async (url, init) => { tg.push(JSON.parse(init.body).text); return new Response("{}", { status: red && tg.length === 1 ? 400 : 200 }); };
  const metin = "📊 <b>Not girildi</b>\nXX101 &lt;55&gt;", m = { title: "📊 Not girildi", body: "XX101 <55>", metin };
  await call(hub, "pushsub", { sub: pc });
  assert.deepEqual(await call(hub, "push", m), { sent: 1, telegram: true });
  assert.deepEqual(tg, [metin]);
  // Telefon kayıtlı: Telegram susar; yalnizTel bilgisayar tarayıcısını atlar
  await call(hub, "pushsub", { sub: tel });
  assert.equal((await call(hub, "status")).phones, 1);
  hedef.length = 0;
  assert.deepEqual(await call(hub, "push", { ...m, yalnizTel: true }), { sent: 1 });
  assert.deepEqual(hedef, [tel.endpoint]);
  assert.equal(tg.length, 1);
  // Bildirim servisi geçici hata verdi: kayıt durur, bu bildirim Telegram'dan gider
  durum = 503;
  assert.equal((await call(hub, "push", m)).telegram, true);
  assert.equal(state.data.get("subs").length, 2);
  // Kayıt ölmüş: silinir (bilgisayarınki kalır). Biçimi bozuk metin düz yazıyla yeniden denenir
  durum = 410; red = true; tg.length = 0;
  assert.deepEqual(await call(hub, "push", { ...m, yalnizTel: true }), { sent: 0, telegram: true });
  assert.deepEqual(state.data.get("subs"), [pc]);
  assert.deepEqual(tg, [metin, "📊 Not girildi\nXX101 &lt;55&gt;"]);
  // Telefonu arama Telegram'a düşmez
  tg.length = 0;
  await hub.pushAll({ bul: true, title: "Telefon" });
  assert.deepEqual(tg, []);
});

test("kayıtlı telefon yoksa öğlen haftada bir kez Telegram'dan uyarır", async () => {
  const { checkPushDevices, NO_DEVICE_KEY } = await import("../src/durum.js");
  const { trToMs } = await import("../src/logic.js");
  const noon = trToMs(2026, 12, 13, 12, 0), sent = [];
  let phones = 0;
  const ctx = { now: noon, kv: fakeKv(), send: async (t) => { sent.push(t); return true; }, pc: { call: async () => ({ paired: true, phones }) } };
  await checkPushDevices(ctx);
  await checkPushDevices({ ...ctx, now: noon + 60e3 });
  assert.equal(sent.length, 1, "bir kez");
  assert.match(sent[0], /Telefonun .* kayıtlı değil/);
  await checkPushDevices({ ...ctx, now: noon + 24 * 3600e3 });
  assert.equal(sent.length, 1, "ertesi gün yinelenmez");
  assert.equal(await ctx.kv.get(NO_DEVICE_KEY), "2026-12-13");
  phones = 1;
  await checkPushDevices({ ...ctx, kv: fakeKv() });
  await checkPushDevices({ ...ctx, kv: fakeKv(), now: noon + 3600e3 });
  await checkPushDevices({ ...ctx, kv: fakeKv(), panelOff: true });
  phones = 0;
  await checkPushDevices({ ...ctx, kv: fakeKv(), pc: { call: async () => null } });
  assert.equal(sent.length, 1, "telefon varsa, başka saatte, panel kapalıyken ya da durum okunamazsa susar");
});
