import assert from "node:assert/strict";
import { test } from "node:test";
import { deliverRound } from "../src/index.js";
import { parseSchedule, trToMs } from "../src/logic.js";
import { PcHub } from "../src/pc.js";
import { presenceOf, cmdVarlik } from "../src/varlik.js";

// Bütün değerler uydurmadır (repo herkese açık). 22.12.2026 salı.
const at = (hh, mm = 0) => trToMs(2026, 12, 22, hh, mm);
const SCHEDULE = parseSchedule("Salı 10:00-10:45 XX101\nSalı 11:00-11:45 YY202\nSalı 15:00-15:45 ZZ303");

function fakeState() {
  const data = new Map(), sockets = [];
  return {
    data, sockets,
    storage: { async transaction(fn) { return fn(this); }, async get(k) { return data.get(k); }, async put(k, v) { data.set(k, structuredClone(v)); }, async delete(k) { return data.delete(k); } },
    getWebSockets: (tag) => sockets.filter((ws) => !tag || ws.tags.includes(tag)),
    getTags: (ws) => ws.tags,
  };
}
const fakeApp = (att = null) => ({ tags: ["app"], att, send() {}, close() {}, serializeAttachment(v) { this.att = v; }, deserializeAttachment() { return this.att; } });
// Bilgisayar programı: answer(job) cevabı (null: cevap vermez). Gelen işler jobs'ta: yalnız iş adı ve argüman.
function fakePc(hub, answer) {
  return {
    tags: ["pc"], jobs: [],
    send(m) {
      const job = JSON.parse(m);
      this.jobs.push(job);
      const text = answer(job);
      if (text !== null) setTimeout(() => hub.webSocketMessage(this, JSON.stringify({ id: job.id, metin: text })), 1);
    },
    close() {},
  };
}
function hubEnv() {
  const state = fakeState(), hub = new PcHub(state, {}), pushes = [];
  hub.pushAll = async (data, opts) => { pushes.push({ ...data, ...opts }); return { sent: 1 }; };
  const PC = { idFromName: (x) => x, get: () => ({ fetch: (url, init) => hub.fetch(new Request(url, init)) }) };
  return { state, hub, pushes, PC };
}
const kvOf = () => ({ async get() { return null; }, async put() {} });

test("takılı kalan vis:1: son 75 sn'de ping ya da vis yoksa panel görünmüyor sayılır", async () => {
  const { state, hub } = hubEnv();
  const now = Date.now();
  const app = fakeApp({ vis: true, at: now - 80000 });
  state.sockets.push(app);
  assert.equal(hub.appVisible(now), false);
  state.getWebSocketAutoResponseTimestamp = () => new Date(now - 20000);   // sayfa ping atmaya devam ediyor
  assert.equal(hub.appVisible(now), true);
  state.getWebSocketAutoResponseTimestamp = () => null;
  await hub.webSocketMessage(app, "vis:1");
  assert.equal(hub.appVisible(), true);
  // Otomatik pong yokken ping görünürlüğü tazeler
  app.att.at = now - 70000;
  await hub.webSocketMessage(app, "ping");
  assert.ok(app.att.at >= now);
  await hub.webSocketMessage(app, "vis:0");
  assert.equal(hub.appVisible(), false);
});

test("PcHub'da teslim işi çökerse eski yol çalışır: bildirimler hemen gider", async () => {
  const pushes = [];
  const PC = {
    idFromName: (x) => x,
    get: () => ({
      fetch: async (url, init) => {
        if (url.endsWith("/teslim")) return Response.json({ error: "Jarvis'te bir hata oldu" }, { status: 500 });
        pushes.push(JSON.parse(init.body));
        return Response.json({ sent: 1 });
      },
    }),
  };
  await deliverRound({ PC, KV: kvOf() }, { now: at(13, 1), schedule: {}, kv: kvOf() }, [{ t: "📦 Kargo dağıtımda", tur: "kargo" }]);
  assert.deepEqual(pushes, [{ title: "Jarvis", body: "📦 Kargo dağıtımda", metin: "📦 Kargo dağıtımda" }]);
});

test("bildirim telefona her zaman gider; masa başındayken Windows bildirimi de çıkar", async () => {
  const run = async (answer) => {
    const { state, hub, pushes, PC } = hubEnv();
    const pc = fakePc(hub, answer);
    state.sockets.push(pc);
    const r = await deliverRound({ PC, KV: kvOf() }, { now: at(13, 1), schedule: SCHEDULE, kv: kvOf() }, [{ t: "⏰ <b>İlaç</b>\nSaat 13:00", tur: "hatirlatma" }]);
    return { r, pushes, jobs: pc.jobs };
  };
  let x = await run((j) => (j.is === "bosta" ? "42" : "ok"));
  assert.equal(x.r.masada, 1);
  assert.equal(x.pushes.length, 1);
  assert.equal(x.pushes[0].yalnizTel, true, "Windows bildirimi çıktı: tarayıcıya ikinci kez gitmez");
  assert.deepEqual(x.jobs.map((j) => j.is), ["bosta", "bildir"]);
  assert.deepEqual(JSON.parse(x.jobs[1].arg), { title: "⏰ İlaç", body: "Saat 13:00" });
  // Bildirim gösterilemedi (Windows bildirimleri kapalı): telefona
  x = await run((j) => (j.is === "bosta" ? "42" : "gosterilemedi"));
  assert.equal(x.pushes.length, 1);
  assert.equal(x.pushes[0].yalnizTel, false);
  // Eski ajan "bosta"yı bilmez: bildir hiç gönderilmez
  x = await run(() => "Bu işi bilmiyorum. Programın yeni sürümü gerekebilir");
  assert.deepEqual(x.jobs.map((j) => j.is), ["bosta"]);
  assert.equal(x.pushes.length, 1);
  // Bilgisayar 10 dakikadır boşta
  x = await run((j) => (j.is === "bosta" ? "600" : "ok"));
  assert.deepEqual(x.jobs.map((j) => j.is), ["bosta"]);
  assert.equal(x.pushes.length, 1);
  // Ajan hiç cevap vermez (bağlantı donmuş)
  x = await run(() => null);
  assert.equal(x.pushes.length, 1);
  // Bilgisayara giden işlerde yalnız süre sorusu ve bildirim metni var
  for (const j of x.jobs) assert.deepEqual(Object.keys(j).sort(), ["arg", "id", "is"]);
});

test("varlık durumu: masada, derste, yolda, dışarıda, evde, uyuyor", () => {
  const p = (now, extra = {}) => presenceOf({ now, schedule: SCHEDULE, ...extra }).durum;
  assert.equal(p(at(10, 20), { idle: 30 }), "masada");   // derste bile olsa bilgisayar kullanılıyor
  assert.equal(p(at(10, 20)), "derste");
  assert.equal(p(at(10, 20), { idle: 900 }), "derste");
  assert.equal(p(at(3), { idle: 4000 }), "uyuyor");
  assert.equal(p(at(14, 40)), "yolda");
  assert.equal(p(at(14, 40), { school: at(14, 30), home: at(8) }), "disarida");
  assert.equal(p(at(13), { school: at(9, 50), home: 0 }), "disarida");
  assert.equal(p(at(13), { home: at(12, 30), school: at(9) }), "evde");
  assert.equal(p(at(13)), "bilinmiyor");
  // Ders sırasında eve vardıysa derste sayılmaz
  assert.equal(p(at(10, 20), { home: at(9, 55), school: at(8) }), "evde");
});

test("/varlik: durum ve bilgisayar bilgisi; eski ajan söylenir", async () => {
  const ctx = (pc) => ({ now: at(13), schedule: SCHEDULE, kv: kvOf(), pc: pc && { call: async () => pc } });
  assert.match(await cmdVarlik("", ctx({ online: true, idle: 20 })), /💻 Masada[\s\S]*Windows bildirimi/);
  assert.match(await cmdVarlik("", ctx({ online: true, idle: null })), /eski[\s\S]*\/pc bağla/);
  assert.match(await cmdVarlik("", ctx({ online: false, idle: null })), /bağlı değil/);
  assert.match(await cmdVarlik("", ctx(null)), /kurulu değil/);
});
