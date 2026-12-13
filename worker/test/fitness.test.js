import assert from "node:assert/strict";
import { test } from "node:test";
import { handleMessage } from "../src/index.js";
import { STATE_KEY, dueSlots, fitnessBookings, loadState, parseFitness, runFitness, wantedSlots } from "../src/fitness.js";
import { trToMs } from "../src/logic.js";

// Cuma 13.11.2026 10:00 Türkiye saati
const NOW = trToMs(2026, 11, 13, 10, 0);
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

test("fitness komutu ayrıştırma", () => {
  assert.deepEqual(parseFitness("", NOW), { action: "list" });
  assert.deepEqual(parseFitness("salı 13:00-14:30", NOW), { action: "add", rule: { wd: 2, start: "13:00", end: "14:30" } });
  assert.deepEqual(parseFitness("Her ÇARŞAMBA 9.30 - 11", NOW), { action: "add", rule: { wd: 3, start: "09:30", end: "11:00" } });
  assert.deepEqual(parseFitness("cuma 16:00", NOW), { action: "add", rule: { wd: 5, start: "16:00", end: "17:30" } });   // bitiş yoksa 90 dk
  assert.deepEqual(parseFitness("27.11 13:00-14:30", NOW), { action: "add", rule: { date: "2026-11-27", start: "13:00", end: "14:30" } });
  assert.deepEqual(parseFitness("yarın 13", NOW), { action: "add", rule: { date: "2026-11-14", start: "13:00", end: "14:30" } });
  assert.deepEqual(parseFitness("bu cuma 13:00", NOW), { action: "add", rule: { date: "2026-11-13", start: "13:00", end: "14:30" } });
  assert.deepEqual(parseFitness("bu cuma 09:00", NOW), { action: "add", rule: { date: "2026-11-20", start: "09:00", end: "10:30" } });   // saat geçmiş: haftaya
  assert.deepEqual(parseFitness("sil 2", NOW), { action: "remove", n: 2 });
  assert.deepEqual(parseFitness("iptal 17.11", NOW), { action: "cancel", date: "2026-11-17" });
  assert.deepEqual(parseFitness("iptal salı", NOW), { action: "cancel", date: "2026-11-17" });
  assert.deepEqual(parseFitness("dene", NOW), { action: "retry" });
  assert.equal(parseFitness("bugün 09:00", NOW).error, "past");
  for (const bad of ["salı", "salı 25:00", "salı 14:00-13:00", "bilmem 13:00", "sil x", "iptal", "13:00"]) {
    assert.equal(parseFitness(bad, NOW).error, "format", bad);
  }
});

test("fitness: hangi randevular açık", () => {
  const rules = [{ wd: 2, start: "13:00", end: "14:30" }, { wd: 5, start: "09:00", end: "10:30" }, { date: "2026-12-10", start: "13:00", end: "14:30" }];
  // Bugün cuma 10:00: bugünkü 09:00 geçti; 27.11 09:00 tam 14 gün içinde kalıyor; 10.12 henüz açılmadı.
  assert.deepEqual(wantedSlots(rules, NOW).map((s) => s.key), [
    "2026-11-17 13:00-14:30", "2026-11-20 09:00-10:30", "2026-11-24 13:00-14:30", "2026-11-27 09:00-10:30",
  ]);
  // 14 gün sınırı saate göre: salı 13:00 randevusu iki hafta önce salı 13:00'te açılır.
  const tue = [{ wd: 2, start: "13:00", end: "14:30" }];
  assert.deepEqual(wantedSlots(tue, trToMs(2026, 11, 17, 12, 58)).map((s) => s.date), ["2026-11-17", "2026-11-24"]);
  assert.deepEqual(wantedSlots(tue, trToMs(2026, 11, 17, 13, 0)).map((s) => s.date), ["2026-11-24"]);
  assert.deepEqual(wantedSlots(tue, trToMs(2026, 11, 17, 13, 2)).map((s) => s.date), ["2026-11-24", "2026-12-01"]);

  const state = { rules: tue, slots: { "2026-11-17 13:00-14:30": { ref: "abc" }, "2026-11-24 13:00-14:30": { fails: 1, next: NOW + 30 * MIN } } };
  assert.deepEqual(dueSlots(state, NOW), []);
  assert.deepEqual(dueSlots(state, NOW + 31 * MIN).map((s) => s.date), ["2026-11-24"]);
  state.slots["2026-11-24 13:00-14:30"] = { skip: true };
  assert.deepEqual(dueSlots(state, NOW + 31 * MIN), []);
});

function fakeKv() {
  const values = new Map(), metadata = new Map();
  return {
    values, metadata,
    async put(key, value, opts) { values.set(key, value); metadata.set(key, opts?.metadata); },
    async get(key) { return values.get(key) ?? null; },
    async delete(key) { values.delete(key); metadata.delete(key); },
    async list({ prefix }) {
      const keys = [...values.keys()].filter(k => k.startsWith(prefix)).sort().map(name => ({ name, metadata: metadata.get(name) }));
      return { keys, list_complete: true };
    },
  };
}

// Sahte rezervasyon sitesi: resmi API'nin kullandığımız uçları.
function fakeSite({ password = "pw", reject = null, existing = [] } = {}) {
  const site = { calls: [], reservations: [...existing], logins: 0, signouts: 0, down: false, reject };
  const raw = (status, text) => ({ status, ok: status >= 200 && status < 300, text: async () => text });
  const json = (status, body) => raw(status, JSON.stringify(body));
  // Gerçek site, bu alanlar istekte yoksa HTTP 500 ve düz yazı döndürüyor.
  const REQUIRED = ["title", "description", "allowParticipation", "termsAccepted"];
  site.fetch = async (url, init) => {
    if (site.down) throw new Error("ağ yok");
    const path = url.replace("https://site.test/Web/Services/index.php/", "");
    const body = init.body ? JSON.parse(init.body) : null;
    site.calls.push(`${init.method} ${path.split("?")[0]}`);
    if (path === "Authentication/Authenticate") {
      site.logins += 1;
      return body.username === "ogrenci" && body.password === password
        ? json(200, { sessionToken: "tok", userId: 7, isAuthenticated: true })
        : json(200, { sessionToken: null, userId: null, isAuthenticated: false, message: "Login credentials rejected" });
    }
    if (path === "Authentication/SignOut") { site.signouts += 1; return raw(200, ""); }
    assert.equal(init.headers["X-Booked-SessionToken"], "tok");
    assert.equal(init.headers["X-Booked-UserId"], "7");
    if (init.method === "GET" && path === "Accessories/") return json(200, { accessories: [{ id: 4, name: "havlu" }, { id: 9, name: "Fitness Number" }] });
    if (init.method === "GET" && path.startsWith("Reservations/?")) {
      assert.match(path, /userId=7&resourceId=3&startDateTime=2026-\d\d-\d\dT[\d%A]+%2B0000&endDateTime=/);
      // Gerçek site gibi: yalnızca aralıktaki randevular; Jarvis'in aldıkları da elle alınanlar da listelenir
      const q = new URLSearchParams(path.split("?")[1]);
      const at = (text) => Date.parse(String(text).replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
      const list = site.reservations
        .map((r) => ({ referenceNumber: r.ref, startDate: r.startDate ?? r.startDateTime, endDate: r.endDate ?? r.endDateTime, userId: 7, resourceId: 3 }))
        .filter((r) => at(r.startDate) >= at(q.get("startDateTime")) && at(r.startDate) <= at(q.get("endDateTime")));
      return json(200, { reservations: list });
    }
    if (init.method === "POST" && path === "Reservations/") {
      if (site.crash || REQUIRED.some((k) => !(k in body))) return raw(500, "Exception was logged.");
      if (site.reject) return json(400, { errors: [site.reject], message: null });
      const ref = `ref${site.reservations.length + 1}`;
      site.reservations.push({ ref, ...body });
      return json(201, { referenceNumber: ref, isPendingApproval: false });
    }
    if (init.method === "DELETE" && path.startsWith("Reservations/")) {
      const ref = path.split("/")[1];
      site.reservations = site.reservations.filter((r) => r.ref !== ref);
      return json(200, { message: "The item was deleted" });
    }
    return json(404, null);
  };
  return site;
}

function fakeCtx(site, now = NOW) {
  const sent = [];
  return {
    now, chatId: "42", kv: fakeKv(), sent,
    send: async (t) => { sent.push(t); return true; },
    booked: { url: "https://site.test/Web/", username: "ogrenci", password: "pw", resourceId: 3, fetch: site.fetch },
  };
}
const msg = (text) => ({ chat: { id: 42 }, text });
const stateOf = (ctx) => JSON.parse(ctx.kv.values.get(STATE_KEY));

test("fitness uçtan uca: haftalık istek, açılınca alma, iptal, kaldırma", async () => {
  const site = fakeSite();
  const ctx = fakeCtx(site);

  await handleMessage(msg("/fitness"), ctx);
  assert.match(ctx.sent.pop(), /\/fitness salı 13:00-14:30/);   // istek ve randevu yokken kullanım anlatılır
  assert.equal(site.logins, 1, "liste istenince sitedeki randevulara bakılır");

  // Haftalık istek: açık olan iki salı hemen alınır.
  site.calls.length = 0;
  await handleMessage(msg("/fitness salı 13:00-14:30"), ctx);
  const reply = ctx.sent.pop();
  assert.match(reply, /Her <b>Salı 13:00–14:30<\/b> için randevu alacağım/);
  assert.match(reply, /✅ <b>Salı 17\.11 13:00–14:30<\/b> alındı/);
  assert.match(reply, /✅ <b>Salı 24\.11 13:00–14:30<\/b> alındı/);
  assert.deepEqual(site.calls, ["POST Authentication/Authenticate", "GET Reservations/", "GET Accessories/", "POST Reservations/", "POST Reservations/", "POST Authentication/SignOut"]);
  assert.deepEqual(site.reservations[0], {
    ref: "ref1", resourceId: 3, userId: 7, title: "", description: "",
    startDateTime: "2026-11-17T13:00:00+0300", endDateTime: "2026-11-17T14:30:00+0300",
    accessories: [{ accessoryId: 9, quantityRequested: 1 }],   // kişi sayısı: 1
    customAttributes: [], resources: [], participants: [], invitees: [], participatingGuests: [], invitedGuests: [],
    recurrenceRule: null, startReminder: null, endReminder: null, allowParticipation: false, retryParameters: [], termsAccepted: false,
  });

  // Zamanlayıcı: alınacak yeni bir şey yokken siteye hiç gitmez.
  site.calls.length = 0;
  await runFitness(ctx);
  assert.deepEqual(site.calls, []);
  assert.deepEqual(ctx.sent, []);

  // İki hafta sonraki salı aynı saatte açılır: zamanlayıcı alır ve haber verir.
  ctx.now = trToMs(2026, 11, 17, 13, 0);
  await runFitness(ctx);
  assert.deepEqual(site.calls, []);
  ctx.now = trToMs(2026, 11, 17, 13, 2);
  await runFitness(ctx);
  assert.equal(site.reservations.at(-1).startDateTime, "2026-12-01T13:00:00+0300");
  assert.match(ctx.sent.pop(), /✅ <b>Salı 01\.12 13:00–14:30<\/b> alındı/);
  assert.equal(stateOf(ctx).slots["2026-11-13 13:00-14:30"], undefined);

  // Liste
  await handleMessage(msg("/fitness"), ctx);
  const list = ctx.sent.pop();
  assert.match(list, /1\. Her Salı 13:00–14:30/);
  assert.match(list, /✅ Salı 24\.11 13:00–14:30\n✅ Salı 01\.12 13:00–14:30/);

  // Bir günü iptal: sitedeki randevu silinir ve o gün yeniden alınmaz.
  await handleMessage(msg("/fitness iptal 24.11"), ctx);
  assert.match(ctx.sent.pop(), /🚫 <b>Salı 24\.11 13:00–14:30<\/b> iptal edildi/);
  assert.equal(site.reservations.some((r) => r.startDateTime?.startsWith("2026-11-24")), false);
  site.calls.length = 0;
  ctx.now += 10 * MIN;
  await runFitness(ctx);
  assert.deepEqual(site.calls, []);

  // İsteği kaldır: artık yeni randevu alınmaz (site yalnızca okunur).
  await handleMessage(msg("/fitness sil 1"), ctx);
  assert.match(ctx.sent.pop(), /Kaldırıldı: Her <b>Salı 13:00–14:30<\/b>/);
  ctx.now += 7 * DAY;
  await runFitness(ctx);
  assert.deepEqual(site.calls, ["POST Authentication/Authenticate", "GET Reservations/", "POST Authentication/SignOut"]);
  assert.deepEqual(ctx.sent, []);
  await handleMessage(msg("/fitness sil 1"), ctx);
  assert.equal(ctx.sent.pop(), "Kaldırılacak istek yok.");
});

test("fitness: tek seferlik istek açılınca alınır, elle alınmış randevu yeniden alınmaz", async () => {
  const site = fakeSite({ existing: [{ ref: "elle", startDate: "2026-11-20T10:00:00+0000" }] });   // 20.11 13:00 Türkiye saati
  const ctx = fakeCtx(site);

  await handleMessage(msg("/fitness 20.11 13:00-14:30"), ctx);
  assert.match(ctx.sent.pop(), /✅ <b>Cuma 20\.11 13:00–14:30<\/b> zaten sende/);
  assert.equal(site.calls.includes("POST Reservations/"), false);

  await handleMessage(msg("/fitness 10.12 18:00"), ctx);
  assert.match(ctx.sent.pop(), /<b>Perşembe 10\.12 18:00–19:30<\/b> için randevu alacağım\.\nRandevular en fazla 2 hafta öncesinden açılıyor/);
  ctx.now = trToMs(2026, 11, 26, 18, 1);
  await runFitness(ctx);
  assert.match(ctx.sent.pop(), /✅ <b>Perşembe 10\.12 18:00–19:30<\/b> alındı/);

  // Günü geçince tek seferlik istek kendiliğinden kalkar.
  ctx.now = trToMs(2026, 12, 11, 9, 0);
  await runFitness(ctx);
  assert.deepEqual(stateOf(ctx).rules, []);
  assert.deepEqual(stateOf(ctx).slots, {});
});

test("fitness: site reddederse bir kez haber verir, aralıklarla yeniden dener", async () => {
  const site = fakeSite({ reject: "Kontenjan <dolu>" });
  const ctx = fakeCtx(site);
  ctx.kv.values.set(STATE_KEY, JSON.stringify({ rules: [{ wd: 2, start: "13:00", end: "14:30" }], slots: { "2026-11-24 13:00-14:30": { ref: "x" } } }));

  await runFitness(ctx);
  assert.equal(ctx.sent.length, 1);
  assert.match(ctx.sent[0], /⚠️ <b>Salı 17\.11 13:00–14:30<\/b> alınamadı\. Sitenin cevabı: Kontenjan &lt;dolu&gt;/);
  assert.equal(site.logins, 1);

  ctx.now += 10 * MIN;            // bekleme süresi dolmadan siteye gidilmez
  await runFitness(ctx);
  assert.equal(site.logins, 1);

  ctx.now += 25 * MIN;            // yarım saat sonra sessizce yeniden dener
  await runFitness(ctx);
  assert.equal(site.logins, 2);
  assert.equal(ctx.sent.length, 1);

  site.reject = null;             // yer açıldı: alır ve haber verir
  ctx.now += 31 * MIN;
  await runFitness(ctx);
  assert.match(ctx.sent[1], /✅ <b>Salı 17\.11 13:00–14:30<\/b> alındı/);

  // "/fitness dene" beklemeden yeniden dener (yeni bir hesapta: yukarıda alınan randevu orada yok)
  const site2 = fakeSite({ reject: "dolu" });
  const ctx2 = fakeCtx(site2);
  await handleMessage(msg("/fitness salı 13:00"), ctx2);
  assert.match(ctx2.sent.pop(), /alınamadı[\s\S]*aralıklarla yeniden deneyeceğim/);
  site2.reject = null;
  await handleMessage(msg("/fitness dene"), ctx2);
  assert.match(ctx2.sent.pop(), /✅ <b>Salı 17\.11 13:00–14:30<\/b> alındı/);
});

test("fitness: yanlış şifrede sık denemez; siteye ulaşılamazsa söyler; kurulmamışsa yönlendirir", async () => {
  const site = fakeSite({ password: "başka" });
  const ctx = fakeCtx(site);
  await handleMessage(msg("/fitness salı 13:00"), ctx);
  assert.match(ctx.sent.pop(), /Siteye giriş yapamadım/);
  assert.equal(site.logins, 1);
  ctx.now += 5 * 60 * MIN;        // 5 saat boyunca yeniden giriş denemesi yok (hesap kilitlenmesin)
  await runFitness(ctx);
  assert.equal(site.logins, 1);
  ctx.now += 61 * MIN;
  await runFitness(ctx);
  assert.equal(site.logins, 2);

  // Mevcut randevular okunamıyorsa çift randevu riskine girmez, hiç almaz.
  const blind = fakeSite();
  const realFetch = blind.fetch;
  blind.fetch = async (url, init) => (init.method === "GET" && url.includes("/Reservations/?") ? { status: 500, ok: false, text: async () => "" } : realFetch(url, init));
  const ctx4 = fakeCtx(blind);
  await handleMessage(msg("/fitness salı 13:00"), ctx4);
  assert.match(ctx4.sent.pop(), /Siteye ulaşamadım/);
  assert.equal(blind.calls.includes("POST Reservations/"), false);
  assert.equal(blind.signouts, 1);

  // Site kendi içinde hata verirse (JSON olmayan cevap) durum kodu ve kısa metin gösterilir.
  const broken = fakeSite();
  broken.crash = true;
  const ctx5 = fakeCtx(broken);
  await handleMessage(msg("/fitness salı 13:00"), ctx5);
  assert.match(ctx5.sent.pop(), /Sitenin cevabı: HTTP 500 \(Exception was logged\.\)/);

  const down = fakeSite();
  down.down = true;
  const ctx2 = fakeCtx(down);
  await handleMessage(msg("/fitness salı 13:00"), ctx2);
  assert.match(ctx2.sent.pop(), /Siteye ulaşamadım/);

  const ctx3 = { ...fakeCtx(fakeSite()), booked: null };
  await handleMessage(msg("/fitness salı 13:00"), ctx3);
  assert.match(ctx3.sent.pop(), /henüz kurulmamış/);
  assert.deepEqual(await runFitness(ctx3), []);
});

test("fitness: siteden elle alınan randevular listede ve Jarvis'in her yerinde görünür, iptal edilebilir", async () => {
  // Çarşamba 18.11 18:00-19:30 Türkiye saati, Jarvis'ten habersiz siteden alınmış
  const site = fakeSite({ existing: [{ ref: "elle1", startDate: "2026-11-18T15:00:00+0000", endDate: "2026-11-18T16:30:00+0000" }] });
  const ctx = fakeCtx(site);
  await handleMessage(msg("/fitness"), ctx);
  const list = ctx.sent.pop();
  assert.match(list, /^🏋️ <b>Fitness<\/b>\n\n<b>Önümüzdeki 2 hafta<\/b>\n✅ Çarşamba 18\.11 18:00–19:30 \(siteden aldın\)/);
  assert.match(list, /İptal için: <code>\/fitness iptal 17\.11<\/code>/);
  assert.equal(site.calls.includes("POST Reservations/"), false);

  // Kaydedilen liste sabah/okul kestirmesine, inisiyatife ve panele gider
  assert.deepEqual(fitnessBookings(await loadState(ctx.kv), NOW).map((b) => [b.date, b.start, b.end, b.manual]), [["2026-11-18", "18:00", "19:30", true]]);
  assert.deepEqual(fitnessBookings(await loadState(ctx.kv), NOW, 2), [], "önümüzdeki 2 günde yok");

  // Siteden bir randevu daha alınır: zamanlayıcı saatte bir okur, haber vermez
  site.reservations.push({ ref: "elle2", startDate: "2026-11-14T06:00:00+0000", endDate: "2026-11-14T07:00:00+0000" });   // cumartesi 09:00-10:00
  ctx.now = NOW + 30 * MIN;
  await runFitness(ctx);
  assert.equal(fitnessBookings(await loadState(ctx.kv), ctx.now).length, 1, "saat dolmadan yeniden okunmaz");
  ctx.now = NOW + 61 * MIN;
  await runFitness(ctx);
  assert.deepEqual(fitnessBookings(await loadState(ctx.kv), ctx.now, 2).map((b) => b.key), ["2026-11-14 09:00-10:00"]);
  assert.deepEqual(ctx.sent, []);

  // Elle alınan randevu Jarvis'ten de iptal edilir
  await handleMessage(msg("/fitness iptal 18.11"), ctx);
  assert.equal(ctx.sent.pop(), "🚫 <b>Çarşamba 18.11 18:00–19:30</b> iptal edildi (siteden almıştın)");
  assert.deepEqual(site.reservations.map((r) => r.ref), ["elle2"]);
  assert.deepEqual(fitnessBookings(await loadState(ctx.kv), ctx.now).map((b) => b.ref), ["elle2"]);
  await handleMessage(msg("/fitness iptal 19.11"), ctx);
  assert.match(ctx.sent.pop(), /O gün için bir fitness randevun ya da isteğin yok/);
});

test("fitness: Jarvis'in aldığı randevu siteden iptal edilirse fark eder, o günü yeniden almaz", async () => {
  const site = fakeSite();
  const ctx = fakeCtx(site);
  await handleMessage(msg("/fitness salı 13:00-14:30"), ctx);
  // Site okunmadan önce Jarvis'in kendi aldıkları gösterilir
  assert.deepEqual(fitnessBookings(await loadState(ctx.kv), NOW).map((b) => [b.date, b.manual]), [["2026-11-17", false], ["2026-11-24", false]]);
  site.reservations = site.reservations.filter((r) => !r.startDateTime.startsWith("2026-11-24"));   // siteden iptal edildi
  site.calls.length = 0;
  ctx.now = NOW + 61 * MIN;
  await runFitness(ctx);
  ctx.now += 61 * MIN;
  await runFitness(ctx);
  assert.equal(site.calls.includes("POST Reservations/"), false, "iptal edilen gün yeniden alınmaz");
  await handleMessage(msg("/fitness"), ctx);
  assert.match(ctx.sent.pop(), /✅ Salı 17\.11 13:00–14:30\n🚫 Salı 24\.11 13:00–14:30 \(sitede iptal edilmiş, yeniden almıyorum\)/);
});

test("fitness: site okunurken yanlış şifrede sık denemez", async () => {
  const site = fakeSite({ password: "başka" });
  const ctx = fakeCtx(site, NOW + MIN);
  await runFitness(ctx);   // istek yok ama sitedeki randevular okunmak istenir
  assert.equal(site.logins, 1);
  ctx.now += 2 * 60 * MIN;
  await runFitness(ctx);
  assert.equal(site.logins, 1, "6 saat beklenir (hesap kilitlenmesin)");
  ctx.now += 4 * 60 * MIN + MIN;
  await runFitness(ctx);
  assert.equal(site.logins, 2);
  assert.deepEqual(ctx.sent, []);
});

const spoken = "Salı ve Pazartesi günü bir ile iki buçuk arasına fitness randevusu al.";
const correction = "Salı günüde pazartesi ile aynı olacak şekilde. Şimdi al 2 randevuyuda";
function chatCtx(site) {
  const ctx = fakeCtx(site, trToMs(2026, 12, 12, 13, 36));
  ctx.ai = {
    chat: async () => ({ islemler: [], sohbet: "evet" }),
    talk: async () => "Fitness randevularınızı haftalık ayarladım efendim.",
  };
  return ctx;
}

test("konuşma: iki gün, aynı saat, tek sefer, site yanıtı ve tek oturum", async () => {
  const site = fakeSite(), ctx = chatCtx(site);
  await handleMessage(msg(spoken), ctx);
  assert.equal(site.logins, 0);
  assert.match(ctx.sent.pop(), /Pazartesi 14\.12 13:00–14:30[\s\S]*Salı 15\.12 13:00–14:30/);
  await handleMessage(msg(correction), ctx);
  assert.equal(site.logins, 1);
  assert.deepEqual(site.reservations.map(r => [r.startDateTime, r.endDateTime]), [
    ["2026-12-14T13:00:00+0300", "2026-12-14T14:30:00+0300"],
    ["2026-12-15T13:00:00+0300", "2026-12-15T14:30:00+0300"],
  ]);
  assert.equal(stateOf(ctx).rules.filter(r => r.date).length, 2);
  assert.equal(ctx.sent.pop().match(/✅/g).length, 2);
  await handleMessage(msg(spoken), ctx);
  await handleMessage(msg("evet"), ctx);
  assert.equal(site.reservations.length, 2);
  assert.match(ctx.sent.pop(), /zaten sende/);
});

test("fitness: olumsuz veya değiştirilmiş yanıt iki randevuyu onaylamaz", async () => {
  for (const answer of ["hayır", "evet ama sadece salı", "çarşamba olsun", "şimdi alma"]) {
    const site = fakeSite(), ctx = chatCtx(site);
    await handleMessage(msg(spoken), ctx);
    await handleMessage(msg(answer), ctx);
    assert.equal(site.logins, 0);
    assert.equal(ctx.kv.values.has(STATE_KEY), false);
  }
});

test("fitness: site reddini sohbet modeli başarıya çeviremez", async () => {
  const site = fakeSite({ reject: "Kontenjan dolu" }), ctx = chatCtx(site);
  await handleMessage(msg("Pazartesi ve salı 13:00-14:30 fitness randevusu al"), ctx);
  const text = ctx.sent.pop();
  assert.match(text, /alınamadı.*Kontenjan dolu/);
  assert.doesNotMatch(text, /ayarladım|✅/);
  assert.equal(site.reservations.length, 0);
});

test("fitness: yetenek sorusu işlem başlatmaz veya siteye erişimi uydurmaz", async () => {
  const site = fakeSite(), ctx = chatCtx(site);
  await handleMessage(msg("Direkt siteden fitness randevusu alamıyor musun?"), ctx);
  assert.match(ctx.sent.pop(), /rezervasyon sitesinden/);
  assert.equal(site.logins, 0);
});

test("fitness: iki günün sonucu ayrı bildirilir, haftalık tekrarı model ekleyemez", async () => {
  const site = fakeSite(), ctx = chatCtx(site);
  ctx.ai.chat = async () => ({ islemler: ["2026-12-14", "2026-12-15"].map(tarih =>
    ({ ad: "fitness_ekle", tarih, saat: "13:00", bitis: "14:30", haftalik: "evet" })) });
  ctx.booked.fetch = async (url, init) => {
    if (init.method === "POST" && url.endsWith("/Reservations/")) {
      site.reject = JSON.parse(init.body).startDateTime.startsWith("2026-12-15") ? "Dolu" : null;
    }
    return site.fetch(url, init);
  };
  await handleMessage(msg("Fitness için pazartesi ve salıya saat 13:00 randevu istiyorum."), ctx);
  const reply = ctx.sent.pop();
  assert.match(reply, /Pazartesi 14\.12.*alındı/);
  assert.match(reply, /Salı 15\.12.*alınamadı.*Dolu/);
  assert.doesNotMatch(reply, /ayarladım/);
  assert.equal(site.logins, 1);
  assert.equal(site.reservations.length, 1);
  assert.deepEqual(stateOf(ctx).rules.map(r => r.date), ["2026-12-14", "2026-12-15"]);
});

test("fitness: haftalık istek açıkça belirtilirse iki haftanın iki günü alınır", async () => {
  const site = fakeSite(), ctx = chatCtx(site);
  await handleMessage(msg("Her pazartesi ve salı 13:00-14:30 fitness randevusu al"), ctx);
  assert.equal(site.reservations.length, 4);
  assert.deepEqual(stateOf(ctx).rules.map(r => r.wd), [1, 2]);
});

test("fitness: yanlış şifre başarısızlık olarak iletilir ve aynı istekte giriş tekrarlanmaz", async () => {
  const site = fakeSite({ password: "değişti" }), ctx = chatCtx(site);
  const request = msg("Pazartesi ve salı 13:00-14:30 fitness randevusu al");
  await handleMessage(request, ctx);
  assert.match(ctx.sent.pop(), /Siteye giriş yapamadım/);
  await handleMessage(request, ctx);
  assert.match(ctx.sent.pop(), /Önceki deneme başarısız/);
  assert.equal(site.logins, 1);
});

test("fitness: başlangıcı aynı, süresi farklı seans istenen randevu sayılmaz", async () => {
  const site = fakeSite({ existing: [{ ref: "elle", startDate: "2026-11-17T13:00:00+0300", endDate: "2026-11-17T14:15:00+0300" }] });
  const ctx = fakeCtx(site);
  await handleMessage(msg("/fitness 17.11 13:00-14:30"), ctx);
  const reply = ctx.sent.pop();
  assert.match(reply, /çakışıyor.*13:00–14:15/);
  assert.doesNotMatch(reply, /✅|yeniden deneyeceğim/);
  assert.equal(site.calls.includes("POST Reservations/"), false);
  assert.equal(site.calls.includes("GET Accessories/"), false);
  assert.equal(stateOf(ctx).slots["2026-11-17 13:00-14:30"].ref, undefined);
  await handleMessage(msg("/fitness"), ctx);
  assert.match(ctx.sent.pop(), /çakışma/);
  site.reservations.length = 0;
  await handleMessage(msg("/fitness dene"), ctx);
  assert.match(ctx.sent.pop(), /alındı/);
});

test("fitness: erken başlayan seans çakışır, bitiş anında yenisi alınabilir", async () => {
  const site = fakeSite({ existing: [{ ref: "elle", startDate: "2026-11-17T12:00:00+0300", endDate: "2026-11-17T13:15:00+0300" }] });
  const ctx = fakeCtx(site);
  await handleMessage(msg("/fitness 17.11 13:00-14:30"), ctx);
  assert.match(ctx.sent.pop(), /çakışıyor/);
  await handleMessage(msg("/fitness 17.11 13:15-14:45"), ctx);
  assert.match(ctx.sent.pop(), /alındı/);
  assert.equal(site.reservations.length, 2);
});

test("fitness: aynı oturumda yeni alınan seansla çakışma ikinci kaydı engeller", async () => {
  const site = fakeSite(), ctx = fakeCtx(site);
  ctx.kv.values.set(STATE_KEY, JSON.stringify({ rules: [
    { date: "2026-11-17", start: "13:00", end: "14:30" },
    { date: "2026-11-17", start: "14:00", end: "15:30" },
  ], slots: {} }));
  await runFitness(ctx);
  assert.equal(site.reservations.length, 1);
  assert.match(ctx.sent[0], /çakışıyor/);
  ctx.now += 35 * MIN;
  await runFitness(ctx);
  assert.equal(site.reservations.length, 1);
});

test("fitness: geçersiz takvim günü başka güne taşınmaz", () => {
  assert.deepEqual(parseFitness("31.02.2027 13:00", NOW), { error: "format" });
  assert.deepEqual(parseFitness("iptal 31.11", NOW), { error: "format" });
});

function pairSite() {
  return fakeSite({ existing: [14, 15, 16].map(d => ({
    ref: "day" + d, startDate: "2026-12-" + d + "T10:00:00+0000", endDate: "2026-12-" + d + "T11:30:00+0000",
  })) });
}

test("fitness: iki gün tek onayla iptal edilir, üçüncü güne dokunulmaz", async () => {
  const site = pairSite(), ctx = chatCtx(site);
  await handleMessage(msg("Pazartesi ve salı günkü fitness randevularımı iptal et."), ctx);
  assert.match(ctx.sent.pop(), /Pazartesi 14\.12\.2026[\s\S]*Salı 15\.12\.2026/);
  assert.equal(site.logins, 0);
  await handleMessage(msg("evet"), ctx);
  assert.match(ctx.sent.pop(), /Pazartesi .*iptal edildi[\s\S]*Salı .*iptal edildi/);
  assert.deepEqual(site.reservations.map(r => r.ref), ["day16"]);
  assert.equal(site.logins, 1);
  assert.equal(site.signouts, 1);
});

test("fitness: salı olan randevu için sohbet modeli başarı uyduramaz", async () => {
  const site = pairSite(), ctx = chatCtx(site);
  ctx.ai.talk = async () => "Evet, iptal ettim.";
  await handleMessage(msg("salı olan fitness randevumu iptal et"), ctx);
  assert.match(ctx.sent.pop(), /Salı 15\.12\.2026.*iptal et/);
  await handleMessage(msg("İptal ettin mi?"), ctx);
  assert.match(ctx.sent.pop(), /onay|Onay/);
  assert.equal(site.logins, 0);
  await handleMessage(msg("evet"), ctx);
  assert.match(ctx.sent.pop(), /Salı .*iptal edildi/);
  await handleMessage(msg("iptal ettin mi?"), ctx);
  assert.match(ctx.sent.pop(), /Son fitness iptal işleminin sonucu[\s\S]*Salı .*iptal edildi/);
  ctx.now += 11 * MIN;
  await handleMessage(msg("iptal ettin mi?"), ctx);
  assert.doesNotMatch(ctx.sent.pop(), /iptal ettim|iptal edildi/);
  assert.deepEqual(site.reservations.map(r => r.ref), ["day14", "day16"]);
});

test("fitness: DELETE başarılı görünse bile kalan randevuya başarı denmez", async () => {
  const site = pairSite(), ctx = chatCtx(site);
  ctx.booked.fetch = (url, init) => init.method === "DELETE" && url.endsWith("day15")
    ? new Response("{}") : site.fetch(url, init);
  await handleMessage(msg("/fitness iptal 14.12 ve 15.12"), ctx);
  const out = ctx.sent.pop();
  assert.match(out, /Pazartesi .*iptal edildi/);
  assert.match(out, /Salı .*hâlâ/);
  assert.deepEqual(site.reservations.map(r => r.ref), ["day15", "day16"]);
});

test("fitness: geçersiz ikinci tarih veya sınırlı onay toplu iptal başlatmaz", async () => {
  const site = pairSite(), ctx = chatCtx(site);
  await handleMessage(msg("/fitness iptal 14.12 31.11"), ctx);
  await handleMessage(msg("Pazartesi ve salı fitness randevularımı iptal et"), ctx);
  await handleMessage(msg("evet ama sadece salı"), ctx);
  assert.equal(site.logins, 0);
});

test("fitness: ilk gün doğrulanamazsa ikinci gün yine işlenir, yinelenen gün bir kez silinir", async () => {
  const site = pairSite(), ctx = chatCtx(site);
  let lists = 0;
  ctx.booked.fetch = (url, init) => {
    if (init.method === "GET" && url.includes("Reservations/?") && ++lists === 2) throw Error("offline");
    return site.fetch(url, init);
  };
  await handleMessage(msg("/fitness iptal pazartesi salı salı"), ctx);
  const out = ctx.sent.pop();
  assert.match(out, /Pazartesi .*doğrulanamadı/);
  assert.match(out, /Salı .*iptal edildi/);
  assert.equal(lists, 4);
  assert.equal(site.signouts, 1);
});

test("fitness: ilk gün boş olsa da salı silinir, sonraki yeni saate randevu alınabilir", async () => {
  const site = pairSite(), ctx = chatCtx(site);
  site.reservations.shift();
  await handleMessage(msg("/fitness iptal 14.12, 15.12"), ctx);
  assert.match(ctx.sent.pop(), /Pazartesi .*yok[\s\S]*Salı .*iptal edildi/);
  await handleMessage(msg("/fitness 15.12 11:30-13:00"), ctx);
  assert.match(ctx.sent.pop(), /✅.*Salı 15.12 11:30–13:00/);
  assert.equal(site.reservations.some(r => r.ref === "day15"), false);
});

test("fitness: iki haftalık kuralın yalnız seçilen günleri iptal olur", async () => {
  const site = fakeSite(), ctx = chatCtx(site);
  await handleMessage(msg("Her pazartesi ve salı 13:00-14:30 fitness randevusu al"), ctx);
  await handleMessage(msg("/fitness iptal 14.12 15.12"), ctx);
  assert.equal(ctx.sent.pop().match(/iptal edildi/g).length, 2);
  ctx.now += 10 * MIN;
  await runFitness(ctx);
  assert.deepEqual(site.reservations.map(r => r.startDateTime.slice(0, 10)), ["2026-12-21", "2026-12-22"]);
  assert.equal(stateOf(ctx).rules.length, 2);
});

test("işlem geçmişi iki iptali ayrı kaydeder, hata filtresi yalnız salıyı gösterir", async () => {
  const site = pairSite(), ctx = chatCtx(site);
  ctx.booked.fetch = (url, init) => init.method === "DELETE" && url.endsWith("day15")
    ? new Response("{}") : site.fetch(url, init);
  await handleMessage(msg("/fitness iptal 14.12 15.12"), ctx);
  const requests = site.calls.length;
  await handleMessage(msg("/islemler"), ctx);
  const all = ctx.sent.pop();
  assert.match(all, /Fitness iptali \(Pazartesi 14\.12 13:00\)\n✅ Tamamlandı/);
  assert.match(all, /Fitness iptali \(Salı 15\.12 13:00\)\n❌ Başarısız/);
  await handleMessage(msg("Hangi işlemler başarısız oldu?"), ctx);
  const issues = ctx.sent.pop();
  assert.match(issues, /Salı 15\.12/);
  assert.doesNotMatch(issues, /Pazartesi|day15/);
  assert.equal(site.calls.length, requests);
});

test("fitness geçmişi onay bekleyen işlemi tamamlandı saymaz", async () => {
  const site = fakeSite(), ctx = chatCtx(site);
  ctx.booked.fetch = (url, init) => init.method === "POST" && url.endsWith("Reservations/")
    ? Response.json({ referenceNumber: "özeldir", isPendingApproval: true }) : site.fetch(url, init);
  await handleMessage(msg("/fitness 15.12 13:00-14:30"), ctx);
  await handleMessage(msg("/islemler son"), ctx);
  const out = ctx.sent.pop();
  assert.match(out, /Site onayı bekleniyor/);
  assert.doesNotMatch(out, /Tamamlandı|özeldir/);
});

test("otomatik fitness denemesi geçmişte görünür, boş tur kayıt oluşturmaz", async () => {
  const site = fakeSite(), ctx = chatCtx(site);
  ctx.kv.values.set(STATE_KEY, JSON.stringify({ rules: [{ date: "2026-12-15", start: "13:00", end: "14:30" }], slots: {} }));
  await runFitness(ctx);
  ctx.now += 2 * MIN;
  await runFitness(ctx);
  await handleMessage(msg("/islemler"), ctx);
  assert.equal(ctx.sent.pop().match(/Otomatik fitness denemesi/g).length, 1);
});

test("rezervasyon yanıtı kaybolduğunda kayıt doğrulanamadı olarak gösterilir", async () => {
  const site = fakeSite(), ctx = chatCtx(site);
  ctx.booked.fetch = async (url, init) => {
    const result = await site.fetch(url, init);
    if (init.method === "POST" && url.endsWith("Reservations/")) throw Error("offline");
    return result;
  };
  await handleMessage(msg("/fitness 15.12 13:00-14:30"), ctx);
  assert.equal(site.reservations.length, 1);
  await handleMessage(msg("/islemler hata"), ctx);
  assert.match(ctx.sent.pop(), /Salı 15\.12 13:00\)\n⚠️ Doğrulanamadı/);
  assert.equal(site.reservations.length, 1);
});

function moveSite(mode = "ok") {
  const site = pairSite(), ctx = chatCtx(site);
  const updates = [];
  ctx.booked.fetch = async (url, init) => {
    if (url.includes("/Resources/3/Availability?")) {
      if (mode === "noAvailability") return new Response("", { status: 404 });
      return Response.json({ resources: [[{ resource: { id: 3 }, available: true, availableUntil: "2026-12-15T14:30:00+0300" }]] });
    }
    if (!url.includes("/Reservations/day15")) return site.fetch(url, init);
    const item = site.reservations.find(r => r.ref === "day15");
    if (init.method === "GET") return Response.json({
      referenceNumber: item.ref, startDate: item.startDate, endDate: item.endDate,
      title: "başlık", description: "özel açıklama", owner: { userId: mode === "other" ? 8 : 7 },
      resourceId: 3, accessories: [{ id: 9, quantityReserved: 1 }], isRecurring: mode === "recurring",
    });
    updates.push({ url, method: init.method, body: JSON.parse(init.body) });
    if (mode === "reject") return new Response("", { status: 400 });
    if (mode !== "unchanged") {
      const body = updates.at(-1).body;
      item.startDate = body.startDateTime;
      item.endDate = body.endDateTime;
    }
    if (mode === "lost") throw Error("offline");
    return Response.json({ referenceNumber: item.ref, isPendingApproval: mode === "approval" });
  };
  return { ctx, site, updates };
}

const moveText = "Salı günkü randevumu 11.30'a çek.";
test("taşıma onaydan sonra tek kaydı günceller, silme veya yeni kayıt yok", async () => {
  const { site, ctx, updates } = moveSite();
  await handleMessage(msg(moveText), ctx);
  assert.match(ctx.sent.pop(), /Salı 15\.12 13:00–14:30 → 11:30–13:00[\s\S]*açık görünüyor/);
  assert.equal(updates.length, 0);
  await handleMessage(msg("evet"), ctx);
  assert.match(ctx.sent.pop(), /✅.*Salı 15\.12 11:30–13:00/);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].method, "POST");
  assert.match(updates[0].url, /Reservations\/day15\?updateScope=this$/);
  assert.equal(updates[0].body.description, "özel açıklama");
  assert.deepEqual(updates[0].body.accessories, [{ accessoryId: 9, quantityRequested: 1 }]);
  assert.deepEqual(site.reservations.map(r => r.ref), ["day14", "day15", "day16"]);
  assert.equal(site.calls.some(c => c.startsWith("DELETE") || c === "POST Reservations/"), false);
  assert.equal(site.logins, site.signouts);
  assert.equal(stateOf(ctx).site.list.find(x => x.ref === "day15").startMs, trToMs(2026, 12, 15, 11, 30));
  await handleMessage(msg("/islemler son"), ctx);
  assert.match(ctx.sent.pop(), /saat değişikliği .*11:30[\s\S]*Tamamlandı/);
});

test("taşıma sırasında eski tarih, belirsiz gün ve koşullu onay işlem başlatmaz", async () => {
  for (const reply of ["hayır", "evet ama 12:00", "iptal", "süre", "değişti"]) {
    const { ctx, site, updates } = moveSite();
    await handleMessage(msg("/fitness taşı salı 11:30"), ctx);
    if (reply === "süre") ctx.now += 11 * MIN;
    if (reply === "değişti") site.reservations[1].startDate = "2026-12-15T10:30:00+0000";
    await handleMessage(msg(["süre", "değişti"].includes(reply) ? "evet" : reply), ctx);
    assert.equal(updates.length, 0);
  }
  for (const input of ["/fitness taşı 31.11 11:30", "/fitness taşı salı 25:00", "Pazartesi ve salı fitness randevumu 13.00'a çek"]) {
    const { ctx, updates } = moveSite();
    await handleMessage(msg(input), ctx);
    assert.match(ctx.sent.pop(), /değiştirmedim/);
    assert.equal(updates.length, 0);
  }
});

test("taşıma reddi, sahte başarı, kayıp cevap ve bekleyen onay birbirinden ayrılır", async () => {
  for (const [mode, expected] of [["reject", /Saat değişmedi/], ["unchanged", /Saat değişmedi/], ["lost", /doğrulayamadım/], ["approval", /onayı bekleniyor/]]) {
    const { site, ctx, updates } = moveSite(mode);
    await handleMessage(msg("Salı fitness randevumu 11:30'a taşı"), ctx);
    await handleMessage(msg("evet"), ctx);
    assert.match(ctx.sent.pop(), expected);
    assert.equal(updates.length, 1);
    assert.equal(site.calls.some(c => c.startsWith("DELETE") || c === "POST Reservations/"), false);
  }
});

test("eski seansın süresi korunur, haftalık program yalnız bu hafta atlanır", async () => {
  const { ctx, site, updates } = moveSite("noAvailability");
  delete ctx.ai;
  site.reservations[1].endDate = "2026-12-15T11:00:00+0000";
  ctx.kv.values.set(STATE_KEY, JSON.stringify({ rules: [{ wd: 2, start: "13:00", end: "14:00" }], slots: { "2026-12-15 13:00-14:00": { ref: "day15" } } }));
  await handleMessage(msg("/fitness taşı 15.12 11:30"), ctx);
  assert.match(ctx.sent.pop(), /11:30–12:30[\s\S]*Kontenjanı önceden doğrulayamadım/);
  await handleMessage(msg("evet"), ctx);
  assert.equal(updates[0].body.endDateTime, "2026-12-15T12:30:00+0300");
  assert.deepEqual(dueSlots(stateOf(ctx), ctx.now).map(s => s.date), ["2026-12-22"]);
});

test("başkasına ait, seri veya birden fazla kayıtta taşıma yapılmaz", async () => {
  for (const mode of ["other", "recurring", "multiple"]) {
    const { ctx, site, updates } = moveSite(mode);
    if (mode === "multiple") site.reservations.push({ ...site.reservations[1], ref: "başka" });
    await handleMessage(msg(moveText), ctx);
    assert.doesNotMatch(ctx.sent.pop(), /Onaylıyorsan/);
    assert.equal(updates.length, 0);
  }
});

test("ayrı bitiş saati uygulanır, ikinci evet aynı isteği tekrarlamaz", async () => {
  const { ctx, updates } = moveSite();
  await handleMessage(msg("/fitness taşı 15.12 10:15-11:15"), ctx);
  assert.match(ctx.sent.pop(), /10:15–11:15/);
  await handleMessage(msg("evet"), ctx);
  assert.equal(updates[0].body.endDateTime, "2026-12-15T11:15:00+0300");
  await handleMessage(msg("evet"), ctx);
  assert.equal(updates.length, 1);
});

test("yerel fitness durumu okunamazsa siteye yazılmaz", async () => {
  const { ctx, updates } = moveSite();
  await handleMessage(msg(moveText), ctx);
  ctx.kv.values.set(STATE_KEY, "bozuk");
  await handleMessage(msg("evet"), ctx);
  assert.match(ctx.sent.pop(), /Güncelleme göndermedim/);
  assert.equal(updates.length, 0);
  assert.equal(ctx.kv.values.get(STATE_KEY), "bozuk");
});

function adviceCtx() {
  const site = pairSite(), ctx = chatCtx(site);
  const checks = [];
  ctx.schedule = { 1: [{ start: "14:00", end: "15:00", code: "EE4005" }] };
  ctx.reminders = { pending: async () => [] };
  ctx.booked.fetch = async (url, init) => {
    if (!url.includes("/Resources/3/Availability?")) return site.fetch(url, init);
    checks.push(new URL(url).searchParams.get("dateTime"));
    return Response.json({ resources: [[{ resource: { id: 3 }, available: true, availableUntil: "2026-12-14T22:00:00+0300" }]] });
  };
  return { site, ctx, checks };
}

test("ders çakışması aynı oturumda iki seçenek sunar ve aynı seansı tekrar bildirmez", async () => {
  const { site, ctx, checks } = adviceCtx();
  const before = structuredClone(site.reservations);
  await runFitness(ctx);
  assert.equal(site.logins, 1);
  assert.equal(site.signouts, 1);
  assert.equal(ctx.sent.length, 1);
  const out = ctx.sent[0];
  assert.match(out, /Pazartesi 14\.12 13:00–14:30/);
  assert.match(out, /14:00–15:00 · EE4005/);
  assert.match(out, /11:30–13:00 · salon takviminde açık/);
  assert.match(out, /15:15–16:45/);
  assert.match(out, /\/fitness taşı 14\.12\.2026 11:30/);
  assert.equal(checks.length, 2);
  assert.equal(ctx.kv.values.has("ai:pending"), false);
  ctx.now += 60 * MIN;
  await runFitness(ctx);
  assert.equal(checks.length, 2);
  assert.equal(ctx.sent.length, 1);
  assert.deepEqual(site.reservations, before);
  assert.equal(site.calls.some(c => c.startsWith("DELETE") || c.startsWith("POST Reservations")), false);
});

test("hatırlatma ve diğer ders hesaba katılır, uygunluk belirsizse açık denmez", async () => {
  const { ctx, site } = adviceCtx();
  ctx.booked.fetch = site.fetch;
  ctx.reminders.pending = async () => [{ at: trToMs(2026, 12, 14, 12, 30), text: "özel not" }];
  ctx.schedule[1].push({ start: "16:00", end: "17:00", code: "EE420" });
  await handleMessage(msg("/fitness öneri"), ctx);
  const out = ctx.sent.pop();
  assert.match(out, /11:00–12:30/);
  assert.match(out, /17:15–18:45/);
  assert.match(out, /uygunluğu doğrulanamadı/);
  assert.doesNotMatch(out, /özel not|takviminde açık/);
  assert.equal(ctx.kv.values.has("fit:advice"), false);
});

test("sessiz saatler, kapalı inisiyatif ve uç uca seans otomatik öneri üretmez", async () => {
  for (const mode of ["gece", "kapalı", "bitiş", "uzak"]) {
    const { ctx, checks } = adviceCtx();
    if (mode === "gece") ctx.now = trToMs(2026, 12, 13, 2, 4);
    if (mode === "kapalı") ctx.kv.values.set("inisiyatif", JSON.stringify({ off: true }));
    if (mode === "bitiş") ctx.schedule[1][0].start = "14:30";
    if (mode === "uzak") ctx.now -= DAY;
    await runFitness(ctx);
    assert.deepEqual(ctx.sent, [], mode);
    assert.equal(checks.length, 0);
    if (mode === "kapalı") {
      await handleMessage(msg("/fitness öneri"), ctx);
      assert.match(ctx.sent[0], /EE4005/);
    }
  }
});

test("reddedilen bildirim sonraki başarılı eşitlemede tekrar denenir, eski liste uyarı üretmez", async () => {
  const { ctx, site } = adviceCtx();
  const send = ctx.send;
  ctx.send = async () => false;
  await runFitness(ctx);
  assert.equal(ctx.kv.values.has("fit:advice"), false);
  ctx.send = send;
  site.down = true;
  ctx.now += 60 * MIN;
  await runFitness(ctx);
  assert.equal(ctx.sent.length, 0);
  site.down = false;
  ctx.now += 60 * MIN;
  await runFitness(ctx);
  assert.equal(ctx.sent.length, 1);
  assert.match(ctx.sent[0], /EE4005/);
});

test("dolu saat önerilmez, aynı gündeki birden fazla randevuya taşıma komutu verilmez", async () => {
  const { ctx, site } = adviceCtx();
  ctx.booked.fetch = async (url, init) => url.includes("/Availability?")
    ? Response.json({ resources: [{ resource: { id: 3 }, available: false }] }) : site.fetch(url, init);
  await handleMessage(msg("/fitness öneri"), ctx);
  assert.match(ctx.sent.pop(), /alternatif bulamadım/);
  site.reservations.push({ ...site.reservations[0], ref: "second" });
  await handleMessage(msg("/fitness öneri"), ctx);
  const text = ctx.sent.pop();
  assert.match(text, /birden fazla/);
  assert.doesNotMatch(text, /fitness taşı/);
});

test("doğal dilde öneri sorgusu modeli çağırmaz, saat önerisi onayı kendisi vermez", async () => {
  const { site, ctx } = adviceCtx();
  ctx.ai.chat = async () => assert.fail("Sorgu modele gitmemeli");
  await handleMessage(msg("Fitness randevum dersimle çakışıyor mu?"), ctx);
  const reply = ctx.sent.pop();
  assert.match(reply, /EE4005/);
  assert.equal(ctx.kv.values.has("ai:pending"), false);
  assert.equal(site.calls.some(c => c.startsWith("DELETE") || c.startsWith("POST Reservations")), false);
});

test("otomatik alınan seansın önerisi aynı site oturumunu kullanır", async () => {
  const { ctx, site } = adviceCtx();
  site.reservations = [];
  ctx.kv.values.set(STATE_KEY, JSON.stringify({ rules: [{ date: "2026-12-14", start: "13:00", end: "14:30" }], slots: {} }));
  await runFitness(ctx);
  assert.equal(site.logins, 1);
  assert.equal(site.signouts, 1);
  assert.equal(site.reservations.length, 1);
  assert.match(ctx.sent[0], /alındı/);
  assert.match(ctx.sent[1], /EE4005/);
});

test("öneri bugün geçmiş saatleri atlar ve gerçek seans süresini kullanır", async () => {
  const { ctx, site } = adviceCtx();
  ctx.now = trToMs(2026, 12, 14, 12, 44);
  site.reservations[0].endDate = "2026-12-14T11:15:00+0000";
  await runFitness(ctx);
  const out = ctx.sent[0];
  assert.match(out, /15:15–16:30/);
  assert.doesNotMatch(out, /11:45–13:00/);
});

test("öneri ayarına ulaşılamazsa eşitleme başarılı kalır ve mesaj gönderilmez", async () => {
  const { ctx } = adviceCtx();
  const get = ctx.kv.get;
  ctx.kv.get = async k => {
    if (k === "inisiyatif") throw Error("offline");
    return get(k);
  };
  await runFitness(ctx);
  assert.equal(stateOf(ctx).site.at, ctx.now);
  assert.equal(stateOf(ctx).syncNext, ctx.now + 60 * MIN);
  assert.deepEqual(ctx.sent, []);
});

test("önerideki tarihli komut sadece önizleme açar, hayır yanıtı kaydı korur", async () => {
  const { ctx, site, updates } = moveSite();
  ctx.schedule = { 2: [{ start: "14:00", end: "15:00", code: "EE4005" }] };
  await handleMessage(msg("/fitness öneri"), ctx);
  const command = /<code>(\/fitness taşı [^<]+)<\/code>/.exec(ctx.sent.pop())[1];
  assert.equal(command, "/fitness taşı 15.12.2026 11:30");
  await handleMessage(msg(command), ctx);
  assert.match(ctx.sent.pop(), /Salı 15\.12 13:00–14:30 → 11:30–13:00/);
  await handleMessage(msg("hayır"), ctx);
  assert.equal(updates.length, 0);
  assert.equal(site.reservations[1].startDate, "2026-12-15T10:00:00+0000");
});

import { pickerIntent, pickerState } from "../src/fitness_picker.js";
import { handlePanel, PANEL_KEY } from "../src/panel.js";

function cardClient(ctx) {
  const storage = fakeKv();
  storage.transaction = fn => fn(storage);
  ctx.pc = { call: (op, body) => {
    assert.equal(op, "fitnessPicker");
    return pickerState(storage, body);
  } };
  ctx.kv.values.set(PANEL_KEY, "card-key");
  return async (body = { action: "open" }, key = "card-key") => {
    const res = await handlePanel(new Request("https://jarvis.test/panel/fitness", {
      method: "POST", headers: {Authorization:"Bearer "+key}, body: JSON.stringify(body),
    }), ctx, {});
    if (key !== "card-key") assert.equal(res.status,401);
    return res.json();
  };
}
const sessions = [14,15,16,17].map(d => ({date:"2026-12-"+d,time:"11:30"}));

test("kart: doğal komutlar seçim bekler, saatli ve haftalık komutlar normal akışta kalır", async () => {
  const site = fakeSite(), ctx = chatCtx(site);
  ctx.panelChat = true;
  for (const text of ["Fitness randevusu alacağım.", "Salı günkü randevumu değiştirmek istiyorum", "Salı günkü randevumu iptal etmek istiyorum"]) await handleMessage(msg(text),ctx);
  assert.deepEqual(ctx.sent,["🏋️ Fitness · Randevu al","🏋️ Fitness · Saati değiştir · Salı","🏋️ Fitness · İptal et · Salı"]);
  assert.equal(site.calls.length,0);
  assert.equal(pickerIntent("Her salı fitness randevusu al"),null);
  assert.equal(pickerIntent("Salı 13:00 fitness al"),null);
  assert.equal(pickerIntent("Salı ve pazartesi fitness randevularımı iptal et").day,-1);
  await handleMessage(msg("Salı günkü randevumu iptal et"),{...ctx,panelChat:false,telegram:true,origin:"https://jarvis.test"});
  assert.match(ctx.sent.at(-1),/panel\?fitness=cancel&amp;day=2"/);
});

for (const count of [1,2,3]) test("kart: yalnız seçilen "+count+" seansı bir kez alır",async()=>{
  const site=fakeSite(), post=cardClient(chatCtx(site));
  await post(undefined,"wrong");
  assert.equal(site.calls.length,0);
  const card=await post();
  assert.equal(site.reservations.length,0);
  const body={action:"confirm",token:card.token,mode:"book",picks:sessions.slice(0,count)};
  const result=await post(body);
  assert.equal(result.lines?.length,count,JSON.stringify(result));
  assert.ok(result.lines.every(t=>t.includes("11:30–13:00 · Sitede doğrulandı.")));
  assert.ok((await post(body)).error);
  assert.equal(site.reservations.length,count);
  assert.equal(site.logins,site.signouts);
});

test("kart: salı ve pazartesi iptalinde çarşamba korunur ve üç sınırı sitedeki kaydı da sayar",async()=>{
  const site=pairSite(), post=cardClient(chatCtx(site));
  const card=await post();
  assert.equal(card.bookings.length,3);
  assert.ok(!JSON.stringify(card).includes("day15"));
  const result=await post({action:"confirm",token:card.token,mode:"cancel",picks:[{index:1},{index:0}]});
  assert.deepEqual(result.lines,["Salı 15.12 13:00–14:30 · İptal edildi.","Pazartesi 14.12 13:00–14:30 · İptal edildi."]);
  assert.deepEqual(site.reservations.map(r=>r.ref),["day16"]);
  for (const picks of [[],sessions,[sessions[0],sessions[0]],[sessions[2]],[sessions[0],sessions[1],sessions[3]]]) {
    assert.ok((await post({action:"confirm",token:(await post()).token,mode:"book",picks})).error);
  }
  assert.equal(site.reservations.length,1);
});

test("kart: salı saati yerinde güncellenir",async()=>{
  const {ctx,site,updates}=moveSite(),post=cardClient(ctx);
  const result=await post({action:"confirm",token:(await post()).token,mode:"move",picks:[{index:1,...sessions[1]}]});
  assert.match(result.lines[0],/güncellendi.*Salı.*11:30–13:00/);
  assert.equal(updates.length,1);
  assert.equal(site.reservations.length,3);
});

test("kart: eski seçim veya sitede değişen kayıt silinemez",async()=>{
  const site=pairSite(),post=cardClient(chatCtx(site));
  const stale=await post(),latest=await post();
  const cancel=token=>post({action:"confirm",token,mode:"cancel",picks:[{index:1}]});
  assert.ok((await cancel(stale.token)).error);
  site.reservations[1].ref="changed";
  assert.ok((await cancel(latest.token)).error);
  assert.ok(!site.calls.some(c=>c.startsWith("DELETE")));
});

test("kart: ikinci istek reddedilse bile üçüncü denenir",async()=>{
  const site=fakeSite(),ctx=chatCtx(site);
  ctx.booked.fetch=(url,init)=>{
    site.reject=init.body?.includes("2026-12-15")?"dolu":null;
    return site.fetch(url,init);
  };
  const post=cardClient(ctx);
  const result=await post({action:"confirm",token:(await post()).token,mode:"book",picks:sessions.slice(0,3)});
  assert.deepEqual(result.lines.map(t=>t.split(" · ")[1]),["Sitede doğrulandı.","Site kabul etmedi.","Sitede doğrulandı."]);
});
