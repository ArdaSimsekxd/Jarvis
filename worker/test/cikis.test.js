import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { CIKIS_KEY, SENT_PREFIX, checkCikis, cikisRequest, cmdCikis, onCampus, plan, todayEvents } from "../src/cikis.js";
import { BUS_KEY } from "../src/bus.js";
import { LAST_PREFIX } from "../src/kestirme.js";
import { HELP, trParts, trToMs } from "../src/logic.js";

// Bütün değerler uydurmadır: gerçek durak ya da süre yazılmaz (repo herkese açık).
const at = (hh, mm) => trToMs(2026, 12, 21, hh, mm);   // 21 Aralık 2026 Pazartesi
const WD = trParts(at(9, 0)).wd;
const SCHEDULE = { [WD]: [{ code: "XX101", start: "09:15", end: "11:00" }, { code: "XX202", start: "13:15", end: "15:00" }] };
const CFG = { durak: "9999", hatlar: ["T1", "T2"], yurume: 5, yol: 15, pay: 5 };

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}

// arrivals: durağa gelişler [kod, dakika]; fetched: kaç kez istek atıldığı
function fakeCtx({ now, cfg = CFG, kv = null, arrivals = [], schedule = SCHEDULE } = {}) {
  const store = kv ?? fakeKv(cfg ? { [CIKIS_KEY]: JSON.stringify(cfg) } : {});
  const ctx = {
    now, kv: store, schedule, sent: [], fetched: 0,
    send: async (text) => { ctx.sent.push(text); return true; },
    webFetch: async () => {
      ctx.fetched++;
      return new Response(JSON.stringify(arrivals.map(([code, min]) => ({ line: { code, name: code, type: "bus" }, timeToStop: min }))), { headers: { "Content-Type": "application/json" } });
    },
  };
  return ctx;
}

test("çıkış: yetişen en geç otobüsü seçer, çıkış anını yürüme süresiyle hesaplar", () => {
  const now = at(8, 30);
  const event = { label: "XX101", startMs: at(9, 15), endMs: at(11, 0) };
  // hedef 09:10'da kampüste: 08:55'te binmek gerek. T1 08:50 (uyar), T1 08:58 (geç), T9 başka hat
  const p = plan(CFG, event, [{ code: "T1", min: 20, type: "bus" }, { code: "T1", min: 28, type: "bus" }, { code: "T9", min: 22, type: "bus" }], now);
  assert.equal(p.bus.min, 20);
  assert.equal(p.leaveMs, at(8, 45));
  assert.equal(p.arriveMs, at(9, 5));
});

test("çıkış: yürüyerek yetişilemeyecek kadar yakın otobüs sayılmaz; uygun otobüs yoksa en geç çıkış söylenir", () => {
  const event = { label: "XX101", startMs: at(9, 15), endMs: at(11, 0) };
  const p = plan(CFG, event, [{ code: "T1", min: 3, type: "bus" }], at(8, 30));
  assert.equal(p.bus, null);
  assert.equal(p.latestLeaveMs, at(8, 50));
});

test("çıkış: ardışık derste ikinci ders için evden çık uyarısı gitmez", () => {
  const events = todayEvents(SCHEDULE, [], at(12, 30));
  assert.ok(onCampus(events, at(12, 30)), "ilk ders 11:00'de bitti, 13:15 dersi için kampüstesin");
  assert.ok(!onCampus(todayEvents(SCHEDULE, [], at(8, 30)), at(8, 30)), "günün ilk dersinden önce evdesin");
  assert.ok(!onCampus(events, at(14, 30) + 4 * 3600 * 1000), "3 saatten uzun ara: eve dönmüş sayılır");
});

test("çıkış: fitness randevusu da etkinlik sayılır, dersle sıralanır", () => {
  const fit = [{ startMs: at(7, 0), endMs: at(8, 0) }, { startMs: at(9, 0) + 86400000, endMs: at(10, 0) + 86400000 }];
  assert.deepEqual(todayEvents(SCHEDULE, fit, at(6, 0)).map((e) => e.label), ["fitness", "XX101", "XX202"]);
});

test("çıkış (cron): vakti gelince bir kez uyarır, ikinci turda yine göndermez", async () => {
  const ctx = fakeCtx({ now: at(8, 41), arrivals: [["T1", 9]] });
  assert.deepEqual(await checkCikis(ctx), { sent: true });
  assert.match(ctx.sent[0], /08:45'de çık.*T1 numaraya 08:50'de bin.*09:05'de kampüstesin \(09:15 XX101\)/);
  assert.ok(ctx.kv.values.has(`${SENT_PREFIX}${at(9, 15)}`));
  ctx.now = at(8, 43);
  assert.equal((await checkCikis(ctx)).skipped, "gönderildi");
  assert.equal(ctx.sent.length, 1);
});

test("çıkış (cron): pencere dışında, sessiz saatte ve otobüs taraması turunda hiç istek atmaz", async () => {
  for (const [now, why] of [[at(7, 1), "erken"], [at(8, 40), "otobüs taraması turu"], [at(2, 1), "sessiz saat"]]) {
    const ctx = fakeCtx({ now, arrivals: [["T1", 9]] });
    assert.equal((await checkCikis(ctx)).skipped, why);
    assert.equal(ctx.fetched, 0, why);
  }
});

test("çıkış (cron): ardışık ders, okula varma ve kapalı ayar uyarıyı durdurur; eve dönünce yine uyarır", async () => {
  const later = { arrivals: [["T1", 14]], now: at(12, 31) };   // 13:15 dersi: 12:40'ta çık
  const campus = fakeCtx(later);
  assert.equal((await checkCikis(campus)).skipped, "kampüste");
  assert.equal(campus.fetched, 0);

  const home = fakeCtx(later);
  await home.kv.put(`${LAST_PREFIX}ev`, String(at(11, 30)));
  assert.deepEqual(await checkCikis(home), { sent: true });

  const school = fakeCtx({ now: at(8, 41), arrivals: [["T1", 9]] });
  await school.kv.put(`${LAST_PREFIX}okul`, String(at(8, 20)));
  assert.equal((await checkCikis(school)).skipped, "okulda");

  const off = fakeCtx({ now: at(8, 41), cfg: { ...CFG, acik: false }, arrivals: [["T1", 9]] });
  assert.equal((await checkCikis(off)).skipped, "ayar yok");
  assert.equal((await checkCikis(fakeCtx({ now: at(8, 41), cfg: null }))).skipped, "ayar yok");
});

test("çıkış (cron): çıkışa 10 dakikadan fazla varsa beklemeye devam eder", async () => {
  const ctx = fakeCtx({ now: at(8, 31), arrivals: [["T1", 24]] });   // 08:55'te bin, 08:50'de çık: 19 dk var
  assert.equal((await checkCikis(ctx)).skipped, "bekliyor");
  assert.equal(ctx.sent.length, 0);
});

test("çıkış komutu: ayarlar yalnız KV'ye yazılır, kayıtlı durak adı da kabul edilir, hatalı girdi reddedilir", async () => {
  const kv = fakeKv({ [BUS_KEY]: JSON.stringify({ stops: [{ id: "1111", label: "ev" }] }) });
  const ctx = fakeCtx({ now: at(8, 31), kv, cfg: null });
  assert.match(await cmdCikis("", ctx), /Önce şunları ayarla/);
  await cmdCikis("durak ev", ctx);
  await cmdCikis("hat t1 T2", ctx);
  await cmdCikis("yurume 5", ctx);
  await cmdCikis("yol 15", ctx);
  assert.match(await cmdCikis("pay 500", ctx), /0-60 arası/);
  assert.match(await cmdCikis("hat abc", ctx), /Hangi hatlar/);
  assert.match(await cmdCikis("durak yokboyle", ctx), /kayıtlı durak yok/);
  assert.deepEqual(JSON.parse(kv.values.get(CIKIS_KEY)), { durak: "1111", durakAd: "ev", hatlar: ["T1", "T2"], yurume: 5, yol: 15 });
  await cmdCikis("kapat", ctx);
  assert.match(await cmdCikis("ayar", ctx), /Otomatik uyarı: kapalı/);
  assert.match(await cmdCikis("", fakeCtx({ now: at(8, 31), arrivals: [["T1", 24]] })), /08:50'de çık/);
  assert.match(await cmdCikis("", fakeCtx({ now: at(16, 0) })), /başka dersin ya da fitness randevun yok/);
});

test("çıkış: komut menüde, yardımda ve README'de", () => {
  const root = new URL("../../", import.meta.url);
  assert.match(HELP, /\/cikis — /);
  const menu = /setMyCommands" -H "Content-Type: application\/json" -d '([^']*)'/.exec(readFileSync(new URL("scripts/deploy_worker.sh", root), "utf8"));
  assert.ok(JSON.parse(menu[1]).commands.some((c) => c.command === "cikis"));
  assert.match(readFileSync(new URL("README.md", root), "utf8"), /\| `\/cikis` \|/);
});

test("çıkış: yalnız açık okuma soruları eşleşir", () => {
  for (const text of ["Ne zaman çıkmalıyım?", "Jarvis, evden kaçta çıkayım?", "derse yetişmek için ne zaman çıkmalıyım", "çıkış saatim ne?"]) {
    assert.equal(cikisRequest(text), "", text);
  }
  for (const text of ["çıkış yaptım", "toplantıdan ne zaman çıkmalıyım", "evden çıktım", "çıkış uyarısını kapat"]) assert.equal(cikisRequest(text), null, text);
});

// İnceleme düzeltmesi: bugün "girmedim" kaydı olan derse çıkış uyarısı gitmez
test("çıkış: devamsızlık kaydı olan ders atlanır, sıradaki etkinliğe bakılır", async () => {
  const kv = fakeKv({ [CIKIS_KEY]: JSON.stringify(CFG), devam: JSON.stringify({ courses: { XX101: { days: [{ day: "2026-12-21", hours: 2 }] } } }) });
  const ctx = fakeCtx({ now: at(8, 41), kv, arrivals: [["T1", 9]] });
  assert.equal((await checkCikis(ctx)).skipped, "erken", "09:15 XX101 atlandı, 13:15 XX202 için erken");
  assert.equal(ctx.fetched, 0);
  assert.match(await cmdCikis("", ctx), /XX202/);
});

test("çıkış (cron): sabah yapılmış fitness randevusu da kampüste sayılır", async () => {
  const schedule = { [WD]: [{ code: "XX202", start: "13:15", end: "15:00" }] };
  const site = { at: at(12, 0), list: [{ ref: "r1", startMs: at(10, 0), endMs: at(11, 0) }] };
  const ctx = fakeCtx({ now: at(12, 31), schedule, arrivals: [["T1", 14]] });
  await ctx.kv.put("fit:state", JSON.stringify({ rules: [], slots: {}, site }));
  assert.equal((await checkCikis(ctx)).skipped, "kampüste");
  assert.equal(ctx.fetched, 0);
});

test("çıkış (cron): kaynaklar dünyadan, her anahtar bir kez; konum yalnız vakit gelince okunur", async () => {
  const reads = (ctx) => {
    const list = [], base = ctx.kv.get.bind(ctx.kv);
    ctx.kv.get = async (k) => { list.push(k); return base(k); };
    return list;
  };
  const early = fakeCtx({ now: at(7, 1) });
  const r1 = reads(early);
  assert.equal((await checkCikis(early)).skipped, "erken");
  assert.deepEqual(r1.toSorted(), [CIKIS_KEY, "devam", "fit:state"].toSorted());
  const ctx = fakeCtx({ now: at(8, 41), arrivals: [["T1", 9]] });
  const r2 = reads(ctx);
  assert.deepEqual(await checkCikis(ctx), { sent: true });
  assert.deepEqual(r2.filter((k, i) => r2.indexOf(k) !== i), []);
  assert.ok(r2.includes(`${LAST_PREFIX}okul`) && r2.includes(`${LAST_PREFIX}ev`));
});

test("çıkış (cron): devamsızlık ya da konum okunamazsa uyarı gitmez", async () => {
  for (const [key, why] of [["devam", "devamsızlık okunamadı"], [`${LAST_PREFIX}ev`, "konum okunamadı"]]) {
    const ctx = fakeCtx({ now: at(8, 41), arrivals: [["T1", 9]] });
    const base = ctx.kv.get.bind(ctx.kv);
    ctx.kv.get = async (k) => { if (k === key) throw new Error("kv"); return base(k); };
    assert.equal((await checkCikis(ctx)).skipped, why);
    assert.deepEqual([ctx.sent.length, ctx.fetched], [0, 0]);
  }
});
