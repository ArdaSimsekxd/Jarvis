import assert from "node:assert/strict";
import { test } from "node:test";
import { deliverRound, relayInbox } from "../src/index.js";
import { parseSchedule, trToMs } from "../src/logic.js";
import { handlePanel } from "../src/panel.js";
import { PANEL_KEY } from "../src/panel.js";
import { PcHub } from "../src/pc.js";
import { TURLER, bagFor, plan } from "../src/teslim.js";
import { cmdTeslim, teslimSet } from "../src/teslim_komut.js";

// Bütün değerler uydurmadır (repo herkese açık). 22.12.2026 salı.
const at = (hh, mm = 0, d = 22) => trToMs(2026, 12, d, hh, mm);
const SCHEDULE = parseSchedule("Salı 10:00-10:45 XX101\nSalı 11:00-11:45 YY202");
const IN_LESSON = { sessiz: false, sabah: at(7), dersBitis: at(11, 45), muted: false };
const FREE = { sessiz: false, sabah: at(7), dersBitis: 0, muted: false };
const n = (t, tur, extra = {}) => ({ t, tur, ...extra });
const count = (r, tur, karar) => r.durum.sayac[Object.keys(r.durum.sayac).at(-1)]?.[tur]?.[karar] ?? 0;

test("teslim bağlamı: art arda dersler tek ders sayılır, derse gidilmeyip eve varılmışsa bekletilmez", () => {
  const bag = bagFor({ now: at(10, 20), schedule: SCHEDULE });
  assert.equal(bag.dersBitis, at(11, 45));
  assert.equal(bag.sessiz, false);
  assert.equal(bagFor({ now: at(10, 50), schedule: SCHEDULE }).dersBitis, 0);   // teneffüs
  assert.equal(bagFor({ now: at(10, 20), schedule: SCHEDULE, home: at(9, 50), school: at(8) }).dersBitis, 0);
  assert.equal(bagFor({ now: at(10, 20), schedule: SCHEDULE, home: at(7, 30), school: at(9, 40) }).dersBitis, at(11, 45));
  assert.equal(bagFor({ now: at(3), schedule: SCHEDULE }).sessiz, true);
  assert.equal(TURLER.hava.oncelik, "normal");   // sert havada gelir: özete girmez
});

test("derste: kritik hemen gider, normal ders bitince bırakılır, süresi geçen düşer", () => {
  let r = plan({ items: [n("⏰ İlaç", "hatirlatma"), n("📦 Kargo dağıtımda", "kargo"), n("🚶 Çık", "cikis")], bag: IN_LESSON, now: at(10, 20) });
  assert.deepEqual(r.gonder, ["⏰ İlaç", "🚶 Çık"]);
  assert.equal(r.kuyruk.length, 1);
  assert.equal(count(r, "kargo", "beklet"), 1);
  // Ders sürüyor: hâlâ bekler
  r = plan({ kuyruk: r.kuyruk, durum: r.durum, bag: IN_LESSON, now: at(11) });
  assert.deepEqual(r.gonder, []);
  // Ders bitti
  r = plan({ kuyruk: r.kuyruk, durum: r.durum, bag: FREE, now: at(11, 46) });
  assert.deepEqual(r.gonder, ["📦 Kargo dağıtımda"]);
  assert.deepEqual(r.kuyruk, []);
  // Ders bitince geçerliliği dolmuş olacak bildirim hiç beklemez, düşer (yoklama 120 dk, ders 4 saat sürse)
  const long = { ...IN_LESSON, dersBitis: at(14) };
  r = plan({ items: [n("🍽 Menü", "menu")], bag: long, now: at(10) });
  assert.deepEqual(r.kuyruk, []);
  assert.equal(count(r, "menu", "bayat"), 1);
  // Derste bekletme kapalıysa hemen
  r = plan({ items: [n("📦 Kargo", "kargo")], ayar: { derste: false }, bag: IN_LESSON, now: at(10, 20) });
  assert.deepEqual(r.gonder, ["📦 Kargo"]);
});

test("onay kuran soru, onay süresi kuyrukta dolacaksa beklemez; yetişecekse ders sonuna kadar bekler", () => {
  // yoklama: 2 saatlik onay, ders 11:45'te biter; 10:20'de sorulan soru 11:45'te 35 dk payla yetişir → bekler
  let r = plan({ items: [n("Derse girdin mi?", "yoklama", { onay: 2 * 3600 })], bag: IN_LESSON, now: at(10, 20) });
  assert.deepEqual(r.gonder, []);
  assert.equal(r.kuyruk[0].onay, 7200);
  // 1 saatlik onay ders bitimine yetişmez → hemen gider
  r = plan({ items: [n("Tarihi hatırlatayım mı?", "tarih", { onay: 3600 })], bag: IN_LESSON, now: at(10, 20) });
  assert.deepEqual(r.gonder, ["Tarihi hatırlatayım mı?"]);
  // Gece: 4 saatlik onaylı ödeme sorusu 03:00'te gelirse 07:00 bırakmasına yetişmez → hemen
  r = plan({ items: [n("Kirayı ödedin mi?", "odeme", { onay: 4 * 3600 })], bag: { ...FREE, sessiz: true }, now: at(3) });
  assert.deepEqual(r.gonder, ["Kirayı ödedin mi?"]);
});

test("gece: normal bildirim 07:00'ye bekler, kısa ömürlü olan düşer", () => {
  const night = { ...FREE, sessiz: true };
  let r = plan({ items: [n("❄️ Yarın kar", "hava"), n("Derse girdin mi?", "yoklama")], bag: night, now: at(1) });
  assert.deepEqual(r.gonder, []);
  assert.deepEqual(r.kuyruk.map((x) => x.tur), ["hava"]);
  assert.equal(count(r, "yoklama", "bayat"), 1);
  r = plan({ kuyruk: r.kuyruk, durum: r.durum, bag: FREE, now: at(7, 2) });
  assert.deepEqual(r.gonder, ["❄️ Yarın kar"]);
});

test("düşük öncelikliler özette birleşir: bir saat dolunca ya da başka bildirimle birlikte", () => {
  let r = plan({ items: [n("💡 Fırsat: yarışma", "firsat")], bag: FREE, now: at(12) });
  assert.deepEqual(r.gonder, []);
  r = plan({ items: [n("💧 Nemlendirici", "nem")], kuyruk: r.kuyruk, durum: r.durum, bag: FREE, now: at(12, 30) });
  assert.deepEqual(r.gonder, []);
  r = plan({ kuyruk: r.kuyruk, durum: r.durum, bag: FREE, now: at(13, 1) });
  assert.equal(r.gonder.length, 1);
  assert.match(r.gonder[0], /^Jarvis · 2 bildirim\n💡 Fırsat: yarışma\n💧 Nemlendirici$/);
  // Normal bir bildirimle aynı turda: tek düşük kendisi olarak gider
  r = plan({ items: [n("💡 Fırsat", "firsat")], bag: FREE, now: at(15) });
  r = plan({ items: [n("📦 Kargo", "kargo")], kuyruk: r.kuyruk, durum: r.durum, bag: FREE, now: at(15, 2) });
  assert.deepEqual(r.gonder, ["📦 Kargo", "💡 Fırsat"]);
});

test("panel açıkken: telefona yalnız kritik gider, bekleyenler boşalır", () => {
  let r = plan({ items: [n("📦 Kargo", "kargo")], bag: IN_LESSON, now: at(10, 20) });
  r = plan({ items: [n("⏰ Ders kitabı", "hatirlatma"), n("📧 Mail", "mail")], kuyruk: r.kuyruk, durum: r.durum, bag: IN_LESSON, gorunur: true, now: at(10, 30) });
  assert.deepEqual(r.gonder, ["⏰ Ders kitabı"]);
  assert.deepEqual(r.kuyruk, []);
  assert.equal(count(r, "kargo", "sustur"), 1);
  assert.equal(count(r, "mail", "sustur"), 1);
});

test("günlük bütçe ve tekrar: kritik muaf, ertesi gün sıfırlanır; bir turda en fazla 3 bildirim", () => {
  let r = plan({ items: [n("A", "kargo"), n("B", "mail"), n("C", "canvas"), n("⏰ D", "hatirlatma")], ayar: { butce: 2 }, bag: FREE, now: at(12) });
  assert.deepEqual(r.gonder, ["⏰ D", "A", "B"]);
  assert.equal(count(r, "canvas", "butce"), 1);
  r = plan({ items: [n("A", "kargo")], durum: r.durum, ayar: { butce: 5 }, bag: FREE, now: at(13) });
  assert.deepEqual(r.gonder, []);
  assert.equal(count(r, "kargo", "tekrar"), 1);
  r = plan({ items: [n("A", "kargo")], durum: r.durum, ayar: { butce: 2 }, bag: FREE, now: at(13, 0, 23) });
  assert.deepEqual(r.gonder, ["A"]);
  r = plan({ items: ["1", "2", "3", "4", "5"].map((t) => n(t, "hatirlatma")), bag: FREE, now: at(12) });
  assert.deepEqual(r.gonder, ["1", "2", "Jarvis · 3 bildirim\n3\n4\n5"]);
});

test("bugün rahatsız etme ve kapalı teslim", () => {
  let r = plan({ items: [n("⏰ İlaç", "hatirlatma"), n("📦 Kargo", "kargo")], bag: { ...FREE, muted: true }, now: at(12) });
  assert.deepEqual(r.gonder, ["⏰ İlaç"]);
  assert.equal(count(r, "kargo", "dusur"), 1);
  r = plan({ items: [n("💡 Fırsat", "firsat"), n("📦 Kargo", "kargo")], ayar: { acik: false }, bag: IN_LESSON, now: at(10, 20) });
  assert.deepEqual(r.gonder, ["💡 Fırsat", "📦 Kargo"]);
});

// ---------- PcHub ve zamanlayıcı ----------

function fakeState() {
  const data = new Map(), sockets = [];
  return {
    data, sockets,
    storage: { async transaction(fn) { return fn(this); }, async get(k) { return data.get(k); }, async put(k, v) { data.set(k, structuredClone(v)); }, async delete(k) { return data.delete(k); } },
    getWebSockets: (tag) => sockets.filter((ws) => !tag || ws.tags.includes(tag)),
    getTags: (ws) => ws.tags,
  };
}
const fakeApp = (tags = ["app", "tel"]) => ({ tags, sent: [], att: null, send(m) { this.sent.push(m); }, close() {}, serializeAttachment(v) { this.att = v; }, deserializeAttachment() { return this.att; } });
function hubEnv() {
  const state = fakeState(), hub = new PcHub(state, {}), pushes = [];
  hub.pushAll = async (data) => { pushes.push(data); return { sent: 1 }; };
  const PC = { idFromName: (x) => x, get: () => ({ fetch: (url, init) => hub.fetch(new Request(url, init)) }) };
  return { state, hub, pushes, PC };
}
const kvOf = (init = {}) => {
  const values = new Map(Object.entries(init)), reads = [];
  return { values, reads, async get(k) { reads.push(k); return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); } };
};

test("zamanlayıcı turu: derste bekletilen bildirim PcHub kuyruğunda durur, ders bitince telefona gider", async () => {
  const { state, pushes, PC } = hubEnv();
  const kv = kvOf();
  const c = { now: at(10, 21), schedule: SCHEDULE, kv };
  await deliverRound({ PC, KV: kv }, c, [{ t: "⏰ İlaç", tur: "hatirlatma" }, { t: "📦 <b>Kargo</b> dağıtımda", tur: "kargo" }]);
  assert.deepEqual(pushes.map((p) => p.title + "|" + p.body), ["Jarvis|⏰ İlaç"]);
  assert.equal(state.data.get("teslim:kuyruk").length, 1);
  assert.ok(kv.reads.includes("kestirme:son:ev"));   // derste konum okunur
  // Tarama dakikasında (mm % 10 === 0) yeni bildirim yoksa PcHub'a gidilmez
  assert.equal(await deliverRound({ PC, KV: kv }, { ...c, now: at(11, 50) }, []), null);
  const r = await deliverRound({ PC, KV: kv }, { ...c, now: at(11, 51) }, []);
  assert.equal(r.gonder, 1);
  assert.equal(pushes.at(-1).body, "📦 Kargo dağıtımda");
  // Ders dışında konum okunmaz
  kv.reads.length = 0;
  await deliverRound({ PC, KV: kv }, { ...c, now: at(13, 1) }, [{ t: "x", tur: "kargo" }]);
  assert.ok(!kv.reads.some((k) => k.startsWith("kestirme:")));
  // Gece yeni bildirim yoksa hiç çağrı yok
  assert.equal(await deliverRound({ PC, KV: kv }, { ...c, now: at(3, 1) }, []), null);
});

test("telefonda panel görünür olunca bekleyenler boşalır, gizlenince telefona yeniden bildirim gider", async () => {
  const { state, hub, pushes, PC } = hubEnv();
  const app = fakeApp();
  state.sockets.push(app);
  const kv = kvOf();
  const c = { now: at(10, 21), schedule: SCHEDULE, kv };
  await deliverRound({ PC, KV: kv }, c, [{ t: "📦 Kargo", tur: "kargo" }]);
  assert.equal(state.data.get("teslim:kuyruk").length, 1);
  await hub.webSocketMessage(app, "vis:1");
  assert.deepEqual(state.data.get("teslim:kuyruk"), []);
  await deliverRound({ PC, KV: kv }, { ...c, now: at(13, 1) }, [{ t: "📧 Mail", tur: "mail" }]);
  assert.equal(pushes.length, 0);
  await hub.webSocketMessage(app, "vis:0");
  await deliverRound({ PC, KV: kv }, { ...c, now: at(13, 3) }, [{ t: "📧 Mail 2", tur: "mail" }]);
  assert.equal(pushes.length, 1);
  // Bilgisayar bağlantısı görünürlük bildiremez
  const pc = { ...fakeApp(), tags: ["pc"] };
  await hub.webSocketMessage(pc, "vis:1");
  assert.equal(pc.att, null);
});

test("masaüstünde açık duran panel telefonu susturmaz, bekleyenleri de silmez", async () => {
  const { state, hub, pushes, PC } = hubEnv();
  const app = fakeApp(["app"]);
  state.sockets.push(app);
  const kv = kvOf(), c = { now: at(10, 21), schedule: SCHEDULE, kv };
  await deliverRound({ PC, KV: kv }, c, [{ t: "📦 Kargo", tur: "kargo" }]);
  await hub.webSocketMessage(app, "vis:1");
  assert.equal(state.data.get("teslim:kuyruk").length, 1);
  await deliverRound({ PC, KV: kv }, { ...c, now: at(13, 1) }, [{ t: "📧 Mail", tur: "mail" }]);
  assert.equal(pushes.length, 2);
});

test("zamanlayıcıdan gelen kutu bildirimleri kaynağıyla türlenir", async () => {
  const { PC } = hubEnv();
  const kv = kvOf({ "panel:inbox:menu": JSON.stringify([{ at: at(12) - 1000, t: "🍽 Menü" }]), "panel:inbox:canvas": JSON.stringify([{ at: at(12) - 900, t: "📊 Not" }]) });
  const got = [];
  await relayInbox({ PC, KV: kv }, async (t, o) => { got.push(o.tur + ":" + t); }, at(12));
  assert.deepEqual(got.sort(), ["canvas:📊 Not", "menu:🍽 Menü"]);
});

test("/teslim komutu ve panel ayarı aynı PcHub ayarını değiştirir; geçersiz değer yazılmaz", async () => {
  const { hub } = hubEnv();
  const ctx = { now: at(12), kv: kvOf({ [PANEL_KEY]: "anahtar" }), pc: { call: (op, body) => hub.internal(op, body) } };
  assert.deepEqual(teslimSet("derste kapat"), { derste: false });
  assert.deepEqual(teslimSet("sınır 10"), { butce: 10 });
  assert.equal(teslimSet("sinir 99"), null);
  assert.equal(teslimSet("sinir -1"), null);
  assert.match(await cmdTeslim("", ctx), /Derste bekletme: açık\nGünlük sınır: 15/);
  assert.match(await cmdTeslim("derste kapat", ctx), /^Tamam\.[\s\S]*Derste bekletme: kapalı/);
  assert.match(await cmdTeslim("saçma", ctx), /teslim derste ac\|kapat/);
  assert.match(await cmdTeslim("", { ...ctx, pc: null }), /kurulu değil/);
  const req = (method, body) => new Request("https://j.x/panel/teslim", { method, headers: { Authorization: "Bearer anahtar", "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  let res = await handlePanel(req("POST", { butce: 5 }), ctx, {});
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).ayar, { acik: true, derste: false, butce: 5 });
  res = await handlePanel(req("POST", { butce: 500 }), ctx, {});
  assert.equal(res.status, 400);
  res = await handlePanel(req("POST", { derste: "evet" }), ctx, {});
  assert.equal(res.status, 400);
  res = await handlePanel(req("GET"), ctx, {});
  assert.equal((await res.json()).ayar.butce, 5);
  res = await handlePanel(new Request("https://j.x/panel/teslim", { headers: { Authorization: "Bearer yanlis" } }), ctx, {});
  assert.equal(res.status, 401);
  assert.match(await cmdTeslim("", ctx), /Günlük sınır: 5/);
});
