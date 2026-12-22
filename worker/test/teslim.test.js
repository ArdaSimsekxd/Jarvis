import assert from "node:assert/strict";
import { test } from "node:test";
import { CIKIS_KEY, checkCikis, cmdCikis } from "../src/cikis.js";
import { DEVAM_KEY } from "../src/devam.js";
import { STATE_KEY } from "../src/fitness.js";
import { BUTCE_KEY } from "../src/harcama.js";
import { WEATHER_DAY_KEY, checkWeather, parseForecast, rainPad, saveWeatherDay, wetHours } from "../src/hava.js";
import { onceList } from "../src/index.js";
import { gather, snapshot } from "../src/inisiyatif.js";
import { DELIVERY, checkRisks, riskKey } from "../src/kurallar.js";
import { parseSchedule, trParts, trToMs } from "../src/logic.js";
import { MEMORY_KEY } from "../src/memory.js";
import { ODEME_KEY, checkOdeme } from "../src/odeme.js";

// Bütün değerler uydurmadır (repo herkese açık).
function fakeKv(init = {}) {
  const values = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const reads = [], writes = [];
  return {
    values, reads, writes,
    async get(k) { reads.push(k); return values.get(k) ?? null; },
    async put(k, v) { writes.push(k); values.set(k, v); },
    async delete(k) { writes.push(k); values.delete(k); },
    async list() { return { keys: [], list_complete: true }; },
  };
}

// ---------- hava özeti ve çıkış payı ----------

// Saatlik tahmin: günler ve saat aralıklarına değer basılır
function forecast(edit = () => {}) {
  const rows = new Map();
  for (const day of ["2026-12-20", "2026-12-21", "2026-12-22"]) {
    for (let h = 0; h < 24; h += 1) rows.set(`${day}T${String(h).padStart(2, "0")}:00`, { temperature_2m: 5, precipitation: 0, snowfall: 0, weather_code: 2 });
  }
  edit((day, from, to, v) => { for (let h = from; h <= to; h += 1) Object.assign(rows.get(`${day}T${String(h).padStart(2, "0")}:00`), v); });
  const hourly = { time: [...rows.keys()] };
  for (const name of Object.keys(rows.values().next().value)) hourly[name] = [...rows.values()].map((r) => r[name]);
  return parseForecast({ hourly });
}

test("hava özeti: yağmur, kar ve kaygan saatler; çisenti sayılmaz; bugün ve yarın saklanır", async () => {
  const fc = forecast((set) => {
    set("2026-12-21", 8, 9, { precipitation: 1.2 });
    set("2026-12-21", 11, 11, { precipitation: 0.3 });                 // çisenti
    set("2026-12-21", 14, 14, { snowfall: 0.4, weather_code: 73 });
    set("2026-12-21", 17, 17, { weather_code: 66, precipitation: 0.2 });   // dondurucu yağmur
    set("2026-12-22", 7, 7, { precipitation: 2 });
  });
  assert.deepEqual(wetHours(fc, "2026-12-21"), [{ h: 8, tur: "yagmur" }, { h: 9, tur: "yagmur" }, { h: 14, tur: "kar" }, { h: 17, tur: "kaygan" }]);
  const kv = fakeKv();
  await saveWeatherDay(kv, fc, trToMs(2026, 12, 21, 7, 0));
  assert.deepEqual(JSON.parse(kv.values.get(WEATHER_DAY_KEY)).gunler["2026-12-22"], [{ h: 7, tur: "yagmur" }]);
  // Yazma hatası işi durdurmaz
  await saveWeatherDay({ put: async () => { throw new Error("yazılamadı"); } }, fc, trToMs(2026, 12, 21, 7, 0));
});

test("yağış payı: aralıktaki en kötü saat; özet yok, bozuk ya da başka gün ise 0", async () => {
  const at = (hh, mm = 0) => trToMs(2026, 12, 21, hh, mm);
  const kv = fakeKv({ [WEATHER_DAY_KEY]: { at: at(7), gunler: { "2026-12-21": [{ h: 9, tur: "yagmur" }, { h: 10, tur: "kar" }, { h: 15, tur: "kaygan" }] } } });
  assert.deepEqual(await rainPad(kv, at(8, 31), at(9, 15)), { dk: 10, tur: "yagmur" });
  assert.deepEqual(await rainPad(kv, at(8, 31), at(10, 15)), { dk: 15, tur: "kar" });
  assert.deepEqual(await rainPad(kv, at(11, 0), at(14, 30)), { dk: 0 }, "aralıkta yağış yok");
  assert.deepEqual(await rainPad(fakeKv(), at(8, 31), at(9, 15)), { dk: 0 });
  assert.deepEqual(await rainPad(fakeKv({ [WEATHER_DAY_KEY]: "{bozuk" }), at(8, 31), at(9, 15)), { dk: 0 });
  assert.deepEqual(await rainPad(kv, trToMs(2026, 12, 22, 8, 31), trToMs(2026, 12, 22, 9, 15)), { dk: 0 }, "başka gün");
});

test("hava uyarısı turu tahmini alınca özeti de saklar", async () => {
  const kv = fakeKv();
  const fc = { hourly: { time: ["2026-12-21T09:00"], temperature_2m: [5], precipitation: [3], snowfall: [0], weather_code: [63] } };
  await checkWeather({ now: trToMs(2026, 12, 21, 7, 0), kv, schedule: {}, send: async () => true,
    webFetch: async () => ({ ok: true, json: async () => fc }) });
  assert.deepEqual(JSON.parse(kv.values.get(WEATHER_DAY_KEY)).gunler["2026-12-21"], [{ h: 9, tur: "yagmur" }]);
});

const at21 = (hh, mm) => trToMs(2026, 12, 21, hh, mm);   // 21 Aralık 2026 pazartesi
const WD = trParts(at21(9, 0)).wd;
const CFG = { durak: "9999", hatlar: ["T1"], yurume: 5, yol: 15, pay: 5 };
function cikisCtx(now, { rain = null, arrivals = [] } = {}) {
  const kv = fakeKv({ [CIKIS_KEY]: CFG, ...(rain ? { [WEATHER_DAY_KEY]: { at: at21(7, 0), gunler: { "2026-12-21": rain } } } : {}) });
  const ctx = {
    now, kv, schedule: { [WD]: [{ code: "XX101", start: "09:15", end: "11:00" }] }, sent: [], fetched: 0,
    send: async (t) => { ctx.sent.push(t); return true; },
    webFetch: async () => {
      ctx.fetched += 1;
      return new Response(JSON.stringify(arrivals.map(([code, min]) => ({ line: { code, name: code, type: "bus" }, timeToStop: min }))), { headers: { "Content-Type": "application/json" } });
    },
  };
  return ctx;
}

test("çıkış: yağış payı çıkışı öne çeker, otomatik uyarı ve /cikis aynı hesapla", async () => {
  const buses = [["T1", 14], ["T1", 24]];   // 08:45 ya da 08:55'te bin
  // Yağış yokken 08:55 otobüsü yetişir: 08:50'de çık, 19 dk var, beklenir
  assert.equal((await checkCikis(cikisCtx(at21(8, 31), { arrivals: buses }))).skipped, "bekliyor");
  // 09:00'da yağmur: 10 dk erken varmak için 08:45 otobüsü, 08:40'ta çık: uyarı gider
  const wet = cikisCtx(at21(8, 31), { arrivals: buses, rain: [{ h: 9, tur: "yagmur" }] });
  assert.deepEqual(await checkCikis(wet), { sent: true });
  assert.match(wet.sent[0], /08:40'de çık.*08:45'de bin.*09:00'de kampüstesin \(09:15 XX101\)\n🌧 Yolda yağmur bekleniyor; 10 dk erken çıkman için hesaba kattım\.$/);
  // Aralık dışındaki yağış (12:00) hesabı değiştirmez
  assert.equal((await checkCikis(cikisCtx(at21(8, 31), { arrivals: buses, rain: [{ h: 12, tur: "kar" }] }))).skipped, "bekliyor");
  // Elle sorulan /cikis aynı payı uygular; yağış yokken metin eskisi gibi
  assert.match(await cmdCikis("", cikisCtx(at21(8, 31), { arrivals: buses, rain: [{ h: 9, tur: "yagmur" }] })), /08:40'de çık[\s\S]*10 dk erken/);
  const dry = await cmdCikis("", cikisCtx(at21(8, 31), { arrivals: buses }));
  assert.match(dry, /08:50'de çık/);
  assert.doesNotMatch(dry, /\n/);
});

test("çıkış: erken kapısı azami yağış payını (+15 dk) gözetir, hava özeti kapıdan önce okunmaz", async () => {
  // 09:15 dersi: yürüme 5 + yol 15 + pay 5 + yağış en çok 15 + 45 = 85 dk önce, 07:50'de pencere açılır
  const before = cikisCtx(at21(7, 49), { arrivals: [["T1", 50]] });
  assert.equal((await checkCikis(before)).skipped, "erken");
  assert.ok(!before.kv.reads.includes(WEATHER_DAY_KEY));
  assert.equal(before.fetched, 0);
  const open = cikisCtx(at21(7, 52), { arrivals: [["T1", 50]], rain: [{ h: 8, tur: "kar" }] });
  assert.notEqual((await checkCikis(open)).skipped, "erken");
  assert.ok(open.kv.reads.includes(WEATHER_DAY_KEY));
});

// ---------- risk teslimi ----------

// 07.12.2026 pazartesi: XX101 10:00 (2 saat, haftada 2: sınır 8 saat), YY202 13:00
const SCHEDULE = parseSchedule("Pazartesi 10:00-11:45 XX101 A1\nPazartesi 13:00-14:45 YY202 B2");
const at7 = (hh, mm = 0) => trToMs(2026, 12, 7, hh, mm);
const EXAMS = { notes: [
  { id: 4, kind: "tarih", title: "ZZ303 final", day: "2026-12-08", time: "10:00" },
  { id: 5, kind: "tarih", title: "QQ404 vize", day: "2026-12-08", time: "14:00" },
] };
function riskCtx(now, rows = {}, { pendingFails = false, send = true } = {}) {
  const kv = fakeKv({ [MEMORY_KEY]: { notes: [] }, [STATE_KEY]: { rules: [], site: { at: now, list: [] } }, [DEVAM_KEY]: { courses: {} }, ...rows });
  const ctx = {
    now, kv, schedule: SCHEDULE, booked: {}, sent: [], remembered: [],
    cache: { get: async () => null },
    reminders: { pending: async () => { if (pendingFails) throw new Error("okunamadı"); return []; } },
    send: async (t) => { ctx.sent.push(t); return send; },
  };
  return ctx;
}
const lastHour = { [DEVAM_KEY]: { courses: { XX101: { days: [{ day: "2026-11-02", hours: 7 }] } } } };
const busyEvening = (now) => ({ [MEMORY_KEY]: EXAMS, [STATE_KEY]: { rules: [], site: { at: now, list: [{ ref: "f", startMs: at7(17, 30), endMs: at7(21, 30) }] } } });

test("risk teslimi: devamsızlık son hakkı sabah bir kez, geçmişe yazılır; ikinci tur göndermez", async () => {
  const ctx = riskCtx(at7(7, 2), lastHour);
  const result = await checkRisks(ctx, (t) => ctx.remembered.push(t));
  assert.deepEqual(result, { sent: ["devam_son:XX101"] });
  assert.equal(ctx.sent[0], "⚠️ <b>Dikkat</b>\n• XX101: bugün girmezsen devamsızlık sınırı aşılır (1 saat hakkın kaldı, bugün 2 saat ders var).");
  assert.deepEqual(ctx.remembered, ctx.sent);
  assert.equal(ctx.kv.values.get(riskKey("2026-12-07", "devam_son")), '["XX101"]');
  ctx.now = at7(7, 4);
  assert.equal((await checkRisks(ctx)).skipped, "bugün bakıldı");
  assert.equal(ctx.sent.length, 1);
});

test("risk teslimi: sessiz saat, otobüs turu ve aralık dışında KV'ye dokunmaz; başlamış ders için gitmez", async () => {
  for (const [now, why] of [[at7(6, 58), "sessiz saat"], [at7(7, 0), "otobüs taraması turu"], [at7(12, 2), "aralık dışı"], [at7(16, 28), "aralık dışı"], [at7(18, 2), "aralık dışı"]]) {
    const ctx = riskCtx(now, lastHour);
    assert.equal((await checkRisks(ctx)).skipped, why, why);
    assert.deepEqual(ctx.kv.reads, [], why);
  }
  // 10:30: XX101 başladı; bakıldı sayılır, gönderilmez
  const late = riskCtx(at7(10, 32), lastHour);
  assert.deepEqual(await checkRisks(late), { skipped: "risk yok", checked: ["devam_son"] });
  assert.equal(late.kv.values.get(riskKey("2026-12-07", "devam_son")), "[]");
  // Dersi olmayan gün aralık dışıdır
  assert.equal((await checkRisks(riskCtx(at7(7, 2) + 86400000, lastHour))).skipped, "aralık dışı");
});

test("risk teslimi: kaynak okunamaz ya da gönderim başarısızsa işaret yazılmaz, sonraki tur yeniden dener", async () => {
  const broken = riskCtx(at7(7, 2), { [DEVAM_KEY]: "{bozuk" });
  assert.equal((await checkRisks(broken)).skipped, "risk yok");
  assert.ok(!broken.kv.values.has(riskKey("2026-12-07", "devam_son")));
  const failed = riskCtx(at7(7, 2), lastHour, { send: false });
  assert.equal((await checkRisks(failed)).skipped, "gönderilemedi");
  assert.ok(!failed.kv.values.has(riskKey("2026-12-07", "devam_son")));
  // Geçmişe yazılamasa da işaret yazılır (ikinci kez gitmesin)
  const forgot = riskCtx(at7(7, 2), lastHour);
  assert.ok((await checkRisks(forgot, async () => { throw new Error("geçmiş"); })).sent);
  assert.ok(forgot.kv.values.has(riskKey("2026-12-07", "devam_son")));
});

test("risk teslimi: sınav hazırlığı 16:30-18:00 arasında, birden fazla risk tek mesajda; boş vakit bilinmiyorsa bekler", async () => {
  assert.deepEqual(DELIVERY.sinav_hazirlik.parca.includes("hatirlatma"), true);
  const ctx = riskCtx(at7(16, 32), busyEvening(at7(16, 32)));
  assert.deepEqual(await checkRisks(ctx), { sent: ["sinav_hazirlik:4", "sinav_hazirlik:5"] });
  assert.equal(ctx.sent.length, 1);
  assert.match(ctx.sent[0], /^⚠️ <b>Dikkat<\/b>\n• Yarın sınav: ZZ303 final\.[^\n]*\n• Yarın sınav: QQ404 vize\./);
  const unknown = riskCtx(at7(16, 32), busyEvening(at7(16, 32)), { pendingFails: true });
  assert.equal((await checkRisks(unknown)).skipped, "risk yok");
  assert.ok(!unknown.kv.values.has(riskKey("2026-12-07", "sinav_hazirlik")));
});

test("inisiyatif: bugün bildirilen risk özetinde işaretlenir", async () => {
  const ctx = riskCtx(at7(17, 2), { ...busyEvening(at7(17, 2)), [riskKey("2026-12-07", "sinav_hazirlik")]: '["4"]' });
  const d = await gather(ctx);
  const line = snapshot(d).split("\n").find((l) => l.startsWith("Riskler"));
  assert.match(line, /ZZ303 final\.[^;]*\(bugün bildirildi; yeniden söyleme\); Yarın sınav: QQ404 vize\.[^;(]*$/);
});

test("zamanlayıcı: hatırlatma listesi bir turda bir kez okunur", async () => {
  let lists = 0;
  const kv = onceList({ list: async () => { lists += 1; return { keys: [], list_complete: true }; }, get: async () => "x", put: async () => {}, delete: async () => {} });
  await Promise.all([kv.list({ prefix: "rem:" }), kv.list({ prefix: "rem:" })]);
  await kv.list({ prefix: "rem:" });
  assert.equal(lists, 1);
  assert.equal(await kv.get("a"), "x");
});

// ---------- ödeme hatırlatmasında bütçe ----------

test("ödeme hatırlatması: bütçe %90'ı geçtiyse satır eklenir; yeni ayın ödemesine ve bütçe yokken eklenmez", async () => {
  const pay = (gun) => ({ next: 2, items: [{ id: 1, ad: "kira", kurus: 50000, kat: "kira", gun, paid: [], bas: "2026-11-01" }] });
  const spent = (month, kurus) => ({ [`harcama:${month}`]: { next: 2, items: [{ id: 1, kurus, cat: "yemek", day: `${month}-02` }] } });
  const run = async (now, rows) => {
    const ctx = { now, kv: fakeKv(rows), sent: [], send: async (t) => { ctx.sent.push(t); return true; } };
    await checkOdeme(ctx);
    return ctx.sent[0];
  };
  const budget = { [BUTCE_KEY]: { aylik: 100000, kat: {} } };
  assert.equal(await run(trToMs(2026, 12, 14, 10, 2), { [ODEME_KEY]: pay(15), ...budget, ...spent("2026-12", 92000) }),
    "💳 Yarın <b>kira</b> ödemesi: 500 TL.\nBu ay aylık bütçe: %92 harcandı (kalan 80 TL).");
  assert.equal(await run(trToMs(2026, 12, 14, 10, 2), { [ODEME_KEY]: pay(15), ...budget, ...spent("2026-12", 89000) }),
    "💳 Yarın <b>kira</b> ödemesi: 500 TL.");
  // 31 Aralık: yarın 1 Ocak, Aralık bütçesi %95 olsa da satır yok
  assert.equal(await run(trToMs(2026, 12, 31, 10, 2), { [ODEME_KEY]: pay(1), ...budget, ...spent("2026-12", 95000) }),
    "💳 Yarın <b>kira</b> ödemesi: 500 TL.");
  assert.equal(await run(trToMs(2026, 12, 14, 10, 2), { [ODEME_KEY]: pay(15), ...spent("2026-12", 95000) }), "💳 Yarın <b>kira</b> ödemesi: 500 TL.");
});
