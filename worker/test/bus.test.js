import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BASE, BUS_HELP, BUS_KEY, INDEX_KEY, PASS_KEY, busLocation, crawlBus, cmdOtobus, formatPasses, formatStop, formatTimetable, groupByLine, parseTimetable, learnLines, measure, mentionedLine, mentionedStop,
  nearestStops, parseArrivals, parseMapStops, parseStops, routeGuess, splitLine, stopCode, titleTr,
} from "../src/bus.js";
import { toSteps } from "../src/brain.js";
import { handleMessage } from "../src/index.js";
import { distanceText, trToMs } from "../src/logic.js";

const NOW = trToMs(2026, 11, 22, 13, 12);
const ARRIVE = `${BASE}/OtobusTramvayHatlari/DurakDetay?DurakID=`;
const SEARCH = `${BASE}/DurakListInp/`;
const NUMBER = `${BASE}/OtobusTramvayHatlari/AracNeZamanGelecek/`;
const MAP = `${BASE}/OtobusTramvayHatlari/OtobusDuraklariHaritaJSON`;
const AGU = { lat: 38.740692, lon: 35.476428 };

// kayseriulasim.com'un 7548 (AGÜ) durağı için verdiği cevap, sadeleştirilmiş
const line = (code, name, min, type = "bus") => ({ name: null, line: { code, description: code, name, type, city: { code: "KAY", name: "Kayseri", id: "6" }, id: "-1" }, timeToStop: min, busLineDirection: "ARRIVAL", stop: null });
const ARRIVALS = [
  line("448", "ŞEHİR MERKEZİ - ERKİLET 5 KATLI", 5),
  line("15", "15 TE TALAS - ERKİLET", 10),
  line("206", "ŞEHİR MERKEZİ -YEŞİL MAHALLE İSTASYON CAD.", 10),
  line("485", "ŞEHİR MERKEZİ- ERTUĞRUL GAZİ MAH.-CAMİKEBİR", 13),
  line("449", "ŞEHİR MERKEZİ - ERKİLET ORTAYOL", 17),
  line("485", "ŞEHİR MERKEZİ- ERTUĞRUL GAZİ MAH.-CAMİKEBİR", 23),
  line("441", "ŞEHİR MERKEZİ-ERKİLET 5 KATLI ÇORAKLI", 27),
];
const SEARCH_7548 = [{ DURAK_ADI: "7548-ERKİLET BULV.AGÜ 1", DURAK_TURU: "", DURAK_NO: "7548", DURAK_ID: "7548", HAT_NO: null }];
const mapStop = (DurakAdi, DurakNo, Lat, Lng) => ({ DurakAdi, DurakNo, BirOncekiDuraklaMesafe: null, Lat, Lng, SiraNo: "BUS" });
const LINE_448 = [
  mapStop("ERKİLET BLV 7", "449", "38.742777", "35.475193"),
  mapStop("ERKİLET BLV 5 AGÜ", "7548", "38.740691996", "35.476427824"),
  mapStop("ERKİLET BLV 3 EMNİYET MÜDÜRLÜĞÜ", "288", "38.73633069", "35.47909851"),
  mapStop("HUNAT 1", "14", "38.720008", "35.490761"),
];

// Sitenin "Hareket Saatleri" penceresi, sadeleştirilmiş: sütunlar Haftaiçi, Cumartesi, Pazar; iki uçtan kalkışlar art arda
const HOURS = `${BASE}/OtobusTramvayHatlari/HareketSaatleri`;
const hoursHtml = (rows) => `<table><tr style="height: 42px;"><td align="center" style="padding: 10px;">Haftai&#231;i</td><td>Cumartesi</td><td>Pazar</td></tr>
${rows.map((r) => `<tr style="height: 40px;">${r.map((t) => `<td align="center" style="font-weight: 600;">${t}</td>`).join("\n")}</tr>`).join("\n")}</table>`;
const HOURS_250 = hoursHtml([["06:40", "07:40", "07:40"], ["07:40", "21:25", "21:25"], ["21:25", "06:15", "06:15"], ["06:15", "13:15", ""], ["13:15", "", ""]]);

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}

// answers: verilirse planlayıcının (yapay zekâ) sırayla vereceği cevaplar
function fakeCtx({ kv = fakeKv(), routes = {}, answers = null } = {}) {
  const calls = [], sent = [];
  const all = {
    [ARRIVE]: { status: 200, body: ARRIVALS },
    [SEARCH]: { status: 200, body: SEARCH_7548 },
    [NUMBER]: { status: 200, body: SEARCH_7548 },
    [MAP]: (url) => ({ status: 200, body: url.includes("lineId=448&") ? LINE_448 : [] }),
    [HOURS]: { status: 200, body: HOURS_250 },
    ...routes,
  };
  return {
    now: NOW, kv, calls, sent, chatId: "1",
    send: async (t) => { sent.push(t); return true; },
    ...(answers ? { ai: { chat: async () => answers.shift() } } : {}),
    webFetch: async (url, init = {}) => {
      calls.push({ url, init });
      const hit = Object.entries(all).find(([prefix]) => url.startsWith(prefix));
      if (!hit) throw new Error(`beklenmeyen istek ${url}`);
      const r = typeof hit[1] === "function" ? hit[1](url, init) : hit[1];
      if (r instanceof Error) throw r;
      return { ok: r.status === 200, status: r.status, headers: new Headers({ "content-type": "application/json; charset=utf-8" }), json: async () => r.body, text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)) };
    },
  };
}

test("otobüs: adlar düzgün yazılır", () => {
  assert.equal(titleTr("ŞEHİR MERKEZİ- ERTUĞRUL GAZİ MAH.-CAMİKEBİR"), "Şehir Merkezi - Ertuğrul Gazi Mah. - Camikebir");
  assert.equal(titleTr("ERKİLET BULV.AGÜ 1"), "Erkilet Bulv. AGÜ 1");
  assert.equal(titleTr("OSB VE TALAS"), "OSB ve Talas");
  assert.equal(titleTr("ERKİLET BLV 43 İTFAYE "), "Erkilet Blv 43 İtfaye");
});

test("otobüs: geliş süreleri okunur, aynı hat tek satır olur", () => {
  const list = parseArrivals([...ARRIVALS, line("99", "BOZUK", -3), line("", "ADSIZ", 4), { line: null }, line("T1", "TRAMVAY", 2, "tram")]);
  assert.deepEqual(list.map((x) => [x.code, x.min]), [["T1", 2], ["448", 5], ["15", 10], ["206", 10], ["485", 13], ["449", 17], ["485", 23], ["441", 27]]);
  assert.equal(list.find((x) => x.code === "15").name, "Talas - Erkilet", "baştaki '15 TE' atılır");
  assert.equal(list[0].type, "tram");
  assert.deepEqual(parseArrivals({ hata: 1 }), []);
  assert.equal(parseArrivals({ list: ARRIVALS }).length, 7, "sarılı liste de okunur");
  const lines = groupByLine(parseArrivals(ARRIVALS));
  assert.deepEqual(lines.find((l) => l.code === "485").mins, [13, 23]);
  const text = formatStop({ id: "7548", label: "okul" }, parseArrivals(ARRIVALS), NOW);
  assert.match(text, /^🚌 <b>okul durağı<\/b> \(7548\) · 13:12/);
  assert.match(text, /<b>485<\/b> Şehir Merkezi - Ertuğrul Gazi Mah\. - Camikebir · 13 dk \(13:25\), 23 dk/);
  assert.match(formatStop({ id: "1", name: "X", km: 0.123 }, [], NOW), /X<\/b> \(1\) · 13:12 · 120\u00a0m uzakta\nŞu an bu durağa yaklaşan otobüs görünmüyor/);
});

test("otobüs: durak arama ve harita cevapları okunur", () => {
  assert.deepEqual(parseStops(SEARCH_7548), [{ id: "7548", name: "Erkilet Bulv. AGÜ 1" }]);
  assert.deepEqual(parseStops([{ DURAK_ADI: "", DURAK_ID: "5" }, { DURAK_ADI: "A", DURAK_ID: "x" }]), []);
  const stops = parseMapStops([...LINE_448, mapStop("BOZUK", "12", "0", "0"), mapStop("ADSIZ", "", "38.7", "35.4")]);
  assert.equal(stops.length, 4);
  assert.deepEqual(stops[1], { id: "7548", name: "Erkilet Blv 5 AGÜ", lat: 38.740691996, lon: 35.476427824 });
});

test("otobüs: durak numarasıyla sorulur, adı siteden gelir, hatların durakları öğrenilir", async () => {
  const ctx = fakeCtx();
  const text = await cmdOtobus("7548", ctx);
  assert.match(text, /^🚌 <b>Erkilet Bulv\. AGÜ 1<\/b> \(7548\)/);
  assert.match(text, /<b>15<\/b> Talas - Erkilet · 10 dk/);
  const arrive = ctx.calls.find((c) => c.url.startsWith(ARRIVE));
  assert.equal(arrive.url, `${ARRIVE}7548`);
  assert.equal(arrive.init.method, undefined, "GET");
  assert.equal(arrive.init.headers["Content-Type"], undefined);
  assert.equal(arrive.init.headers["X-Requested-With"], "XMLHttpRequest");
  const byNo = ctx.calls.find((c) => c.url.startsWith(NUMBER));
  assert.equal(byNo.url, `${NUMBER}007548`, "site gibi başına 00");
  assert.equal(byNo.init.method, "POST");
  assert.equal(byNo.init.body, "");
  const maps = ctx.calls.filter((c) => c.url.startsWith(MAP)).map((c) => c.url.slice(MAP.length));
  assert.deepEqual(maps.slice(0, 2), ["?lineId=448&directions=1", "?lineId=448&directions=2"]);
  assert.equal(maps.length, 12, "duraktaki 6 hattın hepsi hemen öğrenilir");
  const index = JSON.parse(ctx.kv.values.get(INDEX_KEY));
  assert.deepEqual(index.stops["7548"], ["Erkilet Blv 5 AGÜ", 38.74069, 35.47643]);
  assert.deepEqual(Object.keys(index.lines).sort(), ["15", "206", "441", "448", "449", "485"]);
  assert.deepEqual(index.queue, []);
  // İkinci soru bilinen hatları yeniden istemez
  const again = fakeCtx({ kv: ctx.kv });
  await cmdOtobus("7548", again);
  assert.equal(again.calls.filter((c) => c.url.startsWith(MAP)).length, 0);
});

test("otobüs: belli bir hat sorulunca yalnız o hat, dakika ve saatiyle", async () => {
  assert.deepEqual(splitLine("1 250"), { stop: "1", line: "250" });
  assert.deepEqual(splitLine("9 nolu durak 485 hattı"), { stop: "9", line: "485" });
  assert.deepEqual(splitLine("okul 250"), { stop: "okul", line: "250" });
  assert.equal(splitLine("7548"), null);
  assert.equal(splitLine("9 nolu durak"), null);
  const ctx = fakeCtx({ kv: fakeKv({ [BUS_KEY]: JSON.stringify({ stops: [{ id: "7548", label: "okul" }] }) }) });
  const text = await cmdOtobus("7548 485", ctx);
  assert.match(text, /\(7548\) · 13:12\n<b>485<\/b> Şehir Merkezi - Ertuğrul Gazi Mah\. - Camikebir · 13 dk \(13:25\), 23 dk \(13:35\)\n\nBu durağın güzergâhtaki yerini bulamadım; hattın uçlarından kalkış saatleri:\n🕒 <b>485<\/b> tarifesi/);
  assert.doesNotMatch(text, /448/, "başka hat gösterilmez");
  assert.equal(ctx.calls.find((c) => c.url.startsWith(HOURS)).url, `${HOURS}?HatID=485&DurakID=1&HatYon=ARRIVAL`);
  assert.match(await cmdOtobus("okul 485", ctx), /^🚌 <b>okul durağı<\/b> \(7548\)[^]*13 dk \(13:25\)/);
  // Hat şu an yaklaşmıyorsa söylenir, yaklaşanlar ve hattın tarifesi yine gösterilir
  const none = await cmdOtobus("7548 250", ctx);
  assert.match(none, /<b>250<\/b> şu an bu durağa yaklaşmıyor\.\nYaklaşanlar:\n<b>448<\/b>[^]*\n\n<b>250<\/b> bu durağın olduğu güzergâhta görünmüyor; hattın uçlarından kalkış saatleri:\n🕒 <b>250<\/b> tarifesi · bugün \(pazar\)/);
  // Tarife alınamazsa canlı bilgi yine gelir
  const down = fakeCtx({ routes: { [HOURS]: { status: 500, body: "" } } });
  assert.match(await cmdOtobus("7548 485", down), /13 dk \(13:25\)[^]*485 hattının tarifesini Kayseri Ulaşım'dan şu an alamadım\./);
  // Canlı veri (DurakDetay) 500 dönerse hat sorusu boş kalmaz, tarife gösterilir
  const noLive = fakeCtx({ routes: { [ARRIVE]: { status: 500, body: null } } });
  assert.match(await cmdOtobus("7548 250", noLive), /canlı geliş bilgisini şu an vermiyor; tarifeye göre:\n\n[^]*250/);
});

test("otobüs: hattın tarifesi okunur, bugünün günü ve sıradaki kalkış gösterilir", async () => {
  assert.deepEqual(parseTimetable(HOURS_250), [
    [["06:40", "07:40", "21:25"], ["06:15", "13:15"]],
    [["07:40", "21:25"], ["06:15", "13:15"]],
    [["07:40", "21:25"], ["06:15"]],
  ]);
  assert.deepEqual(parseTimetable("<p>hata</p>"), [[], [], []]);
  const table = parseTimetable(HOURS_250);
  assert.equal(formatTimetable("250", table, NOW), [
    "🕒 <b>250</b> tarifesi · bugün (pazar)", "07:40 21:25", "06:15", "Sıradaki kalkış: 21:25",
    "<i>Hattın iki ucundan kalkış saatleri; bir durağa geliş saati için durağı da söyle (ör. \"1. duraktan 250 kaçta geçer?\").</i>",
  ].join("\n"));
  const monday = NOW + 24 * 3600 * 1000;
  assert.match(formatTimetable("250", table, monday), /bugün \(hafta içi\)\n06:40 07:40 21:25\n06:15 13:15\nSıradaki kalkış: 13:15, 21:25/);
  assert.match(formatTimetable("250", table, monday + 9 * 3600 * 1000), /Bugün kalkış kalmadı\./);
  assert.match(formatTimetable("250", [[], [], []], NOW), /Bugün bu hattın seferi yok\./);
  // Komut: "/otobus saat 250"; tarife bir kez alınınca önbellekten gelir
  const store = new Map();
  const ctx = { ...fakeCtx(), cache: { get: async (k) => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); } } };
  assert.match(await cmdOtobus("saat 250", ctx), /^🕒 <b>250<\/b> tarifesi · bugün \(pazar\)\n07:40 21:25/);
  await cmdOtobus("tarife 250", ctx);
  assert.equal(ctx.calls.length, 1, "ikinci soru siteye gitmez");
  assert.match(await cmdOtobus("saat", ctx), /Hangi hattın saatleri\?/);
  assert.match(await cmdOtobus("saat 999", fakeCtx({ routes: { [HOURS]: { status: 200, body: "<table></table>" } } })), /999 hattının tarifesini bulamadım/);
});

test("otobüs: hattın durağa geliş saati kalkış + yol süresi; canlı otobüsle ölçülür ve saklanır", async () => {
  // 250: 1. yön (DEPARTURE) Hunat 1 -> 288 -> 7548 (2,6 km, 18 km/sa ile ~9 dk) -> 449; 2. yön başka duraklar
  const ROUTE = {
    "lineId=250&directions=1": [mapStop("HUNAT 1", "14", "38.720008", "35.490761"), LINE_448[2], LINE_448[1], LINE_448[0]],
    "lineId=250&directions=2": [mapStop("ERKİLET BLV 8", "450", "38.7429", "35.4754"), mapStop("HUNAT 2", "15", "38.7201", "35.4909")],
  };
  const map = (url) => ({ status: 200, body: Object.entries(ROUTE).find(([k]) => url.includes(k))?.[1] ?? (url.includes("lineId=448&") ? LINE_448 : []) });
  // Hafta içi sütununda iki uçtan kalkışlar art arda: 12:40 13:40 14:40 21:25 | 06:15 13:15 14:15
  const hours = { status: 200, body: hoursHtml(["12:40", "13:40", "14:40", "21:25", "06:15", "13:15", "14:15"].map((t) => [t, "", ""])) };
  const MON = NOW + 24 * 3600 * 1000;   // pazartesi 13:12
  const kv = fakeKv();
  const ask = async (args, { now = MON, near = null, dir = "DEPARTURE" } = {}) => {
    const c = fakeCtx({ kv, routes: { [MAP]: map, [HOURS]: hours, ...(near ? { [ARRIVE]: { status: 200, body: [...ARRIVALS, { ...line("250", "ŞEHİR MERKEZİ - HUNAT", near), busLineDirection: dir }] } } : {}) } });
    c.now = now;
    return [await cmdOtobus(args, c), c.calls];
  };

  // Otobüs yaklaşmıyor: güzergâhtan tahmin, yalnız durağın olduğu yönün kalkışları
  let [text] = await ask("7548 250");
  assert.match(text, /\n\n🕒 <b>250<\/b> bu durağa bugün \(hafta içi\) yaklaşık şu saatlerde gelir:\nSıradaki: 13:49, 14:49, 21:34\n12:49 13:49 14:49 21:34\n<i>Kalkıştan ~9 dk sonra; güzergâha göre tahmin/);
  assert.doesNotMatch(text, /06:15|tarifesi/, "öbür yönün kalkışları ve uçlardaki saatler gösterilmez");
  assert.equal(kv.values.has(PASS_KEY), false, "tahmin saklanmaz");

  // Öbür yönde (ARRIVAL) gelen 250 bu yönün kalkışlarıyla ölçülmez
  await ask("7548 250", { now: MON + 33 * 60000, near: 11, dir: "ARRIVAL" });
  assert.equal(kv.values.has(PASS_KEY), false);
  // 13:45'te 250 on bir dakikada geliyor: 13:40 kalkışının otobüsü, yol 16 dk; ölçülür ve saklanır
  [text] = await ask("7548 250", { now: MON + 33 * 60000, near: 11 });
  assert.match(text, /<b>250<\/b> Şehir Merkezi - Hunat · 11 dk \(13:56\)/);
  assert.match(text, /Sıradaki: 13:56, 14:56, 21:41\n12:56 13:56 14:56 21:41\n<i>Kalkıştan ~16 dk sonra; şu an gelen otobüse göre ölçüldü\.<\/i>/);
  assert.deepEqual(JSON.parse(kv.values.get(PASS_KEY))["7548:250"].slice(0, 2), [0, 16]);

  // Sonraki soru ölçülen süreyi kullanır, güzergâhı yeniden istemez; yeni ölçüm eskisiyle ortalanır
  let calls;
  [text, calls] = await ask("7548 250");
  assert.match(text, /Sıradaki: 13:56, 14:56, 21:41[^]*Kalkıştan ~16 dk sonra; daha önce gelen bir otobüse göre ölçüldü/);
  assert.equal(calls.some((c) => c.url.includes("lineId=250")), false);
  await ask("7548 250", { now: MON + 33 * 60000, near: 13 });
  assert.equal(JSON.parse(kv.values.get(PASS_KEY))["7548:250"][1], 17);

  // Tahmine uymayan bir geliş (ör. 40 dk gecikmiş otobüs) ölçüm sayılmaz
  const runs = [["12:40", "13:40"], ["06:15"]];
  assert.equal(measure(runs, [{ run: 0, min: 10 }], 14 * 60 + 30, [{ min: 5 }]), null);
  assert.deepEqual(measure(runs, [{ run: 0, min: 10 }, { run: 1, min: 30 }], 13 * 60 + 45, [{ min: 5 }]), { run: 0, min: 10 });
  assert.equal(measure(runs, [{ run: 0, min: 10 }], 13 * 60 + 45, [{ min: 5, run: 1 }]), null, "yönü tutmayan geliş");
  assert.deepEqual(routeGuess([[["14", 0], ["7548", 2.6]], [["7548", 5]]], "7548"), [{ run: 0, min: 9, rough: true }, { run: 1, min: 17, rough: true }], "iki yönde de geçen durak");
  // Aynı hattın ölçülmüş durakları varsa mesafeye göre doğrusal: iki ölçüm arası, son ölçümün ötesi, öbür yönün ölçümü sayılmaz
  const R = [[["a", 0], ["b", 2], ["c", 4], ["d", 6]]];
  assert.deepEqual(routeGuess(R, "c", { "b:9": [0, 10, 1], "d:9": [0, 40, 1] }, "9"), [{ run: 0, min: 25 }]);
  assert.deepEqual(routeGuess(R, "b", { "d:9": [0, 30, 1] }, "9"), [{ run: 0, min: 10 }], "hattın başı 0 dk");
  assert.deepEqual(routeGuess(R, "d", { "b:9": [0, 10, 1] }, "9"), [{ run: 0, min: 30 }], "son ölçümün ötesi onun hızıyla");
  assert.deepEqual(routeGuess(R, "c", { "b:9": [1, 10, 1], "b:8": [0, 10, 1] }, "9"), [{ run: 0, min: 13, rough: true }]);
  // Kaba tahminde (sabit hız) gerçek süre tahminin yarısı ile 2,5 katı arasında olabilir; ölçüme dayanan tahminde dar
  assert.deepEqual(measure([["12:40"]], [{ run: 0, min: 10, rough: true }], 13 * 60 + 2, [{ min: 0 }]), { run: 0, min: 22 });
  assert.equal(measure([["12:40"]], [{ run: 0, min: 10 }], 13 * 60 + 2, [{ min: 0 }]), null);
  assert.equal(measure([["12:40"]], [{ run: 0, min: 10, rough: true }], 13 * 60 + 12, [{ min: 0 }]), null, "32 dk: tutmuyor");

  // Güzergâhta olmayan durak: uçlardaki kalkışlar, bunu söyleyerek
  [text] = await ask("9 250");
  assert.match(text, /<b>250<\/b> bu durağın olduğu güzergâhta görünmüyor; hattın uçlarından kalkış saatleri:\n🕒 <b>250<\/b> tarifesi · bugün \(hafta içi\)\n12:40 13:40 14:40 21:25\n06:15 13:15 14:15/);
  assert.match(formatPasses("250", [["23:50"]], [{ run: 0, min: 20 }], MON), /Sıradaki: 00:10\n00:10\n/, "gece yarısını geçen geliş");
  assert.match(formatPasses("250", [["06:40"]], [{ run: 0, min: 20 }], MON), /Bugün bu durağa gelecek sefer kalmadı\.\n07:00\n/);
});

test("otobüs: durak ölçülmemişse hattın yoldaki otobüsü öbür duraklarda ölçülür, süre onlardan hesaplanır", async () => {
  // 250: Hunat 1 (0 km) -> 288 (2,08) -> 7548 (2,62) -> 449 (2,87). 12:40 kalkışının otobüsü 12:59'da 7548'i geçmiş,
  // 449'a bir dakikada varacak: 449 kalkıştan 20 dk sonra, 7548 de mesafeye göre ~18 dk sonra.
  const ROUTE = [mapStop("HUNAT 1", "14", "38.720008", "35.490761"), LINE_448[2], LINE_448[1], LINE_448[0]];
  const map = (url) => ({ status: 200, body: url.includes("lineId=250&directions=1") ? ROUTE : [] });
  const hours = { status: 200, body: hoursHtml(["12:40", "13:40", "14:40", "21:25", "06:15", "13:15"].map((t) => [t, "", ""])) };
  const at449 = [{ ...line("250", "ŞEHİR MERKEZİ - HUNAT", 1), busLineDirection: "DEPARTURE" }];
  const kv = fakeKv();
  const c = fakeCtx({ kv, routes: { [MAP]: map, [HOURS]: hours, [ARRIVE]: (url) => ({ status: 200, body: url.endsWith("=449") ? at449 : ARRIVALS }) } });
  c.now = NOW + 24 * 3600 * 1000 - 13 * 60000;   // pazartesi 12:59
  const text = await cmdOtobus("7548 250", c);
  assert.match(text, /Sıradaki: 13:58, 14:58, 21:43\n12:58 13:58 14:58 21:43\n<i>Kalkıştan ~18 dk sonra; hattın başka duraklarında ölçülen sürelerden hesaplandı\.<\/i>/);
  const stored = JSON.parse(kv.values.get(PASS_KEY));
  assert.deepEqual(stored["449:250"], [0, 20, c.now]);
  assert.equal(stored["7548:250"], undefined, "hesaplanan süre ölçüm diye saklanmaz");
  assert.deepEqual(c.calls.filter((x) => x.url.startsWith(ARRIVE)).map((x) => x.url.slice(ARRIVE.length)).sort(), ["288", "449", "7548"], "hattın başı yoklanmaz");
});

test("otobüs: site cevap vermezse duraklar aynı anda beklenir, tek cümle söylenir", async () => {
  let open = 0, peak = 0;
  const kv = fakeKv({ [BUS_KEY]: JSON.stringify({ stops: [{ id: "7548", label: "okul" }, { id: "449", label: "ev" }] }) });
  const ctx = { ...fakeCtx({ kv }), webFetch: async () => { open += 1; peak = Math.max(peak, open); await new Promise((r) => setTimeout(r, 5)); open -= 1; throw new Error("zaman aşımı"); } };
  const text = await cmdOtobus("", ctx);
  assert.equal(text, "🚌 <b>okul</b>, <b>ev</b>: Kayseri Ulaşım'ın sitesi şu an cevap vermiyor, birazdan yeniden dener misin?");
  assert.equal(peak, 2, "iki durak aynı anda soruldu");
  // Biri gelirse o gösterilir, gelmeyen tek cümleyle söylenir
  const half = fakeCtx({ kv, routes: { [ARRIVE]: (url) => (url.endsWith("=449") ? new Error("zaman aşımı") : { status: 200, body: ARRIVALS }) } });
  assert.match(await cmdOtobus("", half), /^🚌 <b>ev<\/b>: Kayseri Ulaşım'ın sitesi şu an cevap vermiyor[^]*\n\n🚌 <b>okul durağı<\/b> \(7548\)/);
});

test("otobüs: cümledeki hat yakalanır, planlayıcı unutsa ya da durak sansa da", () => {
  assert.equal(mentionedLine("1. duraktan en yakın 250 ne zaman geçiyor?"), "250");
  assert.equal(mentionedLine("250'nin 1. duraktan geçtiği saatler"), "250");
  assert.equal(mentionedLine("15 hattı kaçta gelir"), "15");
  for (const text of ["9. durağa ne zaman gelir", "5 dakika sonra gelir mi", "durak 7548 ne zaman gelir", "saat 14:30 gelir"]) {
    assert.equal(mentionedLine(text), null, text);
  }
  const msg = "1. duraktan en yakın 250 ne zaman geçiyor?";
  assert.deepEqual(["1 250", "1. durak", "250", ""].map((metin) => toSteps([{ ad: "otobus", metin }], NOW, msg)[0].args), ["1 250", "1 250", "1 250", "1 250"]);
  assert.equal(toSteps([{ ad: "otobus", metin: "okul" }], NOW, "okul durağından 250 kaçta geçer")[0].args, "okul 250");
  assert.equal(toSteps([{ ad: "otobus", metin: "9" }], NOW, "9. duraktayım")[0].args, "9", "hat sorulmadıysa bütün hatlar");
  assert.equal(toSteps([{ ad: "otobus", metin: "15" }], NOW, "durak 15 ne zaman gelir")[0].args, "15", "durak numarası hat sayılmaz");
  // Durak yoksa hattın tarifesi
  const hours = "250'nin geçtiği saatler neler?";
  assert.deepEqual(["saat 250", "250 saatleri", "250", ""].map((metin) => toSteps([{ ad: "otobus", metin }], NOW, hours)[0].args), ["saat 250", "saat 250", "saat 250", "saat 250"]);
  assert.equal(toSteps([{ ad: "otobus", metin: "saat 250" }], NOW, "250 hattının programı")[0].args, "saat 250", "mesajda hat yakalanmasa da");
  assert.equal(toSteps([{ ad: "otobus", metin: "1 250 saatleri" }], NOW, hours)[0].args, "1 250");
});

test("otobüs: durakta sorulan hat, geliş sözcüğü olmasa da yakalanır", () => {
  const args = (msg, metin = "4") => toSteps([{ ad: "otobus", metin }], NOW, msg)[0].args;
  for (const msg of ["4. durakta 292 otobüsü", "4.durakta 292 var mı", "4. duraktayım 292 nerede", "292 4. durağa ne zaman gelir", "292 otobüsü 4. durağa kaç dakikada gelir",
    "4. duraktaki 292 otobüsünü söyle", "4. durakta 292'yi bekliyorum", "4. durakta 292 de var mı", "durak 4 292 geldi mi"]) {
    assert.deepEqual(["4", "4 292", "292", ""].map((metin) => args(msg, metin)), ["4 292", "4 292", "4 292", "4 292"], msg);
  }
  assert.equal(args("okul durağında 292 var mı", "okul"), "okul 292");
  assert.equal(args("4. durakta 5 nolu otobüs var mı"), "4 5");
  for (const msg of ["4. duraktayım", "4. durakta 15 dakika bekledim ne gelir", "4. durakta saat 15 gibi ne var", "4. durağa 15'te ne gelir", "4. durağa 14:30 da ne gelir", "4. durakta 3 otobüs var mı",
    "4. durağa 300 metre kaldı", "4. duraktan 10 durak sonra ineceğim"]) assert.equal(args(msg), "4", msg);
  assert.equal(args("7548'e hangi otobüsler geliyor", "7548"), "7548");
  assert.equal(args("123'e hangi otobüsler gelir", "123"), "123", "durak numarası hat sayılmaz");
});

test("otobüs: kaydet, adla sor, sil", async () => {
  const ctx = fakeCtx();
  assert.match(await cmdOtobus("ekle 7548 okul", ctx), /okul durağını kaydettim: 7548 \(Erkilet Bulv\. AGÜ 1\)\.\nSormak için: <code>\/otobus 7548<\/code>/);
  assert.deepEqual(JSON.parse(ctx.kv.values.get(BUS_KEY)).stops, [{ id: "7548", label: "okul", name: "Erkilet Bulv. AGÜ 1" }]);
  assert.match(await cmdOtobus("okul", ctx), /^🚌 <b>okul durağı<\/b> \(7548\)/);
  assert.match(await cmdOtobus("okula", ctx), /^🚌 <b>okul durağı<\/b> \(7548\)/, "ekle yazılmış ad");
  assert.match(await cmdOtobus("okuldaki", ctx), /^🚌 <b>okul durağı<\/b> \(7548\)/);
  assert.match(await cmdOtobus("", ctx), /okul durağı/);
  assert.match(await cmdOtobus("ev", ctx), /"ev" adında kayıtlı durak yok/);
  assert.match(await cmdOtobus("ekle", ctx), /Durak numarasını yazar mısın/);
  assert.match(await cmdOtobus("sil okul", ctx), /okul durağını sildim/);
  assert.match(await cmdOtobus("", ctx), /Henüz kayıtlı durak yok/);
  // Ad verilmezse sitedeki adın ilk parçası kullanılır
  assert.match(await cmdOtobus("ekle 7548", ctx), /Erkilet Blv 5 AGÜ durağını kaydettim: 7548\./);
});

test("otobüs: ad öğrenilmiş duraklardan gelir, test komutu ham cevabı gösterir", async () => {
  const kv = fakeKv({ [INDEX_KEY]: JSON.stringify({ stops: { 7548: ["Erkilet Blv 5 AGÜ", 38.74069, 35.47643] }, lines: {} }) });
  const ctx = fakeCtx({ kv, routes: { [NUMBER]: { status: 404, body: null } } });
  assert.match(await cmdOtobus("7548", ctx), /^🚌 <b>Erkilet Blv 5 AGÜ<\/b> \(7548\)/);
  assert.equal(ctx.calls.filter((c) => c.url.startsWith(NUMBER)).length, 0);
  const t = await cmdOtobus("test 7548", fakeCtx());
  assert.match(t, /<b>Geliş süreleri<\/b>: HTTP 200 · application\/json; charset=utf-8 · \d+ karakter\n<code>\[\{/);
  assert.match(t, /<b>Durak arama<\/b>: HTTP 200/);
});

test("otobüs: durak arama ve siteye ulaşılamazsa", async () => {
  const ctx = fakeCtx();
  assert.match(await cmdOtobus("ara agü", ctx), /🚏 <b>Duraklar<\/b> · "agü"\n<code>7548<\/code> Erkilet Bulv\. AGÜ 1/);
  const down = fakeCtx({ routes: { [ARRIVE]: { status: 500, body: null }, [SEARCH]: { status: 500, body: null }, [NUMBER]: { status: 500, body: null } } });
  assert.match(await cmdOtobus("7548", down), /^🚌 <b>7548<\/b>: Kayseri Ulaşım'ın sitesi şu an cevap vermiyor/);
  assert.match(await cmdOtobus("ara agü", down), /ulaşamadım/);
});

test("otobüs: konuma en yakın durak", async () => {
  const index = { stops: { 7548: ["Erkilet Blv 5 AGÜ", 38.74069, 35.47643], 449: ["Erkilet Blv 7", 38.74278, 35.47519], 14: ["Hunat 1", 38.72001, 35.49076] }, lines: {} };
  const near = nearestStops(index, { lat: 38.7405, lon: 35.4766 });
  assert.equal(near[0].id, "7548");
  assert.ok(near[0].km < 0.05);
  assert.deepEqual(nearestStops(index, { lat: 39.9, lon: 32.8 }), [], "Ankara'da yakın durak yok");

  // Hiç bilinen durak yokken: kayıtlı durağın hatlarından öğrenip bulur
  const kv = fakeKv({ [BUS_KEY]: JSON.stringify({ stops: [{ id: "7548", label: "okul" }] }) });
  const ctx = fakeCtx({ kv });
  const text = await busLocation({ latitude: AGU.lat + 0.0003, longitude: AGU.lon }, ctx);
  assert.match(text, /^🚌 <b>Erkilet Blv 5 AGÜ<\/b> \(7548\) · 13:12 · 30\u00a0m uzakta/);
  assert.match(text, /<b>448<\/b>/);
  assert.equal(kv.values.has("konum"), false);

  // Tanınmayan bir yer
  const empty = fakeCtx({ routes: { [MAP]: { status: 200, body: [] } } });
  assert.match(await busLocation({ latitude: 38.6, longitude: 35.2 }, empty), /henüz tanımıyorum/);
  assert.equal(await busLocation({ latitude: "x" }, empty), "Konumu okuyamadım.");
});

test("otobüs: Telegram konumu ve yapay zekâ adımı", async () => {
  const kv = fakeKv({ [INDEX_KEY]: JSON.stringify({ stops: { 7548: ["Erkilet Blv 5 AGÜ", 38.74069, 35.47643] }, lines: { 448: NOW, 15: NOW, 206: NOW, 485: NOW, 449: NOW, 441: NOW } }) });
  const ctx = fakeCtx({ kv });
  await handleMessage({ chat: { id: "1" }, location: { latitude: AGU.lat, longitude: AGU.lon } }, ctx);
  assert.equal(ctx.sent.length, 1);
  assert.match(ctx.sent[0], /Erkilet Blv 5 AGÜ/);
  assert.equal(ctx.calls.filter((c) => c.url.startsWith(MAP) && !/lineId=T\d/.test(c.url)).length, 0, "bilinen hatlar yeniden istenmez");

  const steps = toSteps([{ ad: "otobus", metin: "okul durağı" }, { ad: "otobus", metin: "7548'e" }, { ad: "otobus", metin: "" }], {});
  assert.deepEqual(steps.map((s) => [s.type, s.command, s.args]), [["private", "otobus", "okul"], ["private", "otobus", "7548"], ["private", "otobus", ""]]);
});

test("otobüs: uzaktaki bilinen durakta not düşülür", async () => {
  const kv = fakeKv({ [INDEX_KEY]: JSON.stringify({ stops: { 7548: ["Erkilet Blv 5 AGÜ", 38.74069, 35.47643] }, lines: { 448: NOW, 15: NOW, 206: NOW, 485: NOW, 449: NOW, 441: NOW } }) });
  const text = await busLocation({ latitude: AGU.lat + 0.005, longitude: AGU.lon }, fakeCtx({ kv }));
  assert.match(text, /560\u00a0m uzakta/);
  assert.match(text, /Bildiğim en yakın durak 560\u00a0m uzakta\. Yanındaki durağı henüz tanımıyor olabilirim/);
});

test("otobüs: arka planda alınamayan hat 6 saat beklenir, sıranın gerisi tıkanmaz", async () => {
  const at = (h, mm) => trToMs(2026, 11, 22, h, mm);
  const kv = fakeKv({ [INDEX_KEY]: JSON.stringify({ stops: {}, lines: {}, queue: ["250", "448"], probed: {} }) });
  const map = (url) => (url.includes("lineId=250&") ? { status: 500, body: null } : { status: 200, body: LINE_448 });
  const run = async (h, mm) => { const c = fakeCtx({ kv, routes: { [MAP]: map } }); c.now = at(h, mm); await crawlBus(c); return c.calls.map((x) => x.url); };
  let urls = await run(14, 10);
  assert.ok(urls.some((u) => u.includes("lineId=250&")) && urls.some((u) => u.includes("lineId=448&")));
  let idx = JSON.parse(kv.values.get(INDEX_KEY));
  assert.deepEqual(idx.queue, ["250"]);
  assert.equal(idx.failed["250"], at(14, 10));
  urls = await run(14, 20);
  assert.ok(!urls.some((u) => u.includes("lineId=250&")), "6 saat dolmadan yeniden denenmez");
  urls = await run(20, 10);
  assert.ok(urls.some((u) => u.includes("lineId=250&")), "6 saat sonra yeniden denenir");
});

test("otobüs: arka plan taraması sıradaki hatları öğrenir, sonra durakları yoklar, bitince durur", async () => {
  const at = (mm) => trToMs(2026, 11, 22, 14, mm);
  const kv = fakeKv({ [BUS_KEY]: JSON.stringify({ stops: [{ id: "7548", label: "okul" }] }) });
  const run = async (mm, routes) => { const c = fakeCtx({ kv, routes }); c.now = at(mm); return [await crawlBus(c), c.calls]; };

  const [skip, none] = await run(2);
  assert.deepEqual(skip, { skipped: true });
  assert.equal(none.length, 0, "10 dakikada bir çalışır");

  // Boş başlangıç: kayıtlı durağın hatları sıraya girer, ikisi öğrenilir
  let [r, calls] = await run(10);
  assert.deepEqual(r, { learned: true, queue: 4 });
  assert.equal(calls.filter((c) => c.url.startsWith(MAP)).length, 4);
  [r] = await run(20);
  assert.deepEqual(r, { learned: true, queue: 2 });
  [r] = await run(30);
  assert.deepEqual(r, { learned: true, queue: 0 });

  // Sıra boş: bilinen duraklar yoklanır; yeni bir hat (99) bulunursa sıraya girer
  const arrivals = (url) => ({ status: 200, body: url.endsWith("=449") ? [{ line: { code: "99", name: "YENİ", type: "bus" }, timeToStop: 3 }] : ARRIVALS });
  [r, calls] = await run(40, { [ARRIVE]: arrivals });
  assert.equal(r.probed, 3);
  assert.equal(r.queue, 1);
  assert.equal(calls.filter((c) => c.url.startsWith(ARRIVE)).length, 3);
  [r] = await run(50, { [ARRIVE]: arrivals });
  assert.deepEqual(r, { learned: true, queue: 0 });
  assert.ok(JSON.parse(kv.values.get(INDEX_KEY)).lines["99"], "yeni hat öğrenildi");
  // Bütün duraklar yoklanınca istek atmadan durur
  let guard = 0;
  while (!(r.done) && guard++ < 10) [r] = await run(0, { [ARRIVE]: arrivals });
  assert.deepEqual(r, { done: true });
  const [, quiet] = await run(0, { [ARRIVE]: arrivals });
  assert.equal(quiet.length, 0);
});

test("otobüs: durak numarası her biçimde anlaşılır", async () => {
  for (const [text, code] of [["9", "9"], ["9.", "9"], ["9 nolu", "9"], ["9 numaralı durak", "9"], ["durak 9", "9"], ["7548'e", "7548"], ["009", "9"]]) {
    assert.equal(stopCode(text), code, text);
  }
  for (const text of ["okul", "", "9 10", "AGÜ 1"]) assert.equal(stopCode(text), null, text);
  for (const [text, code] of [
    ["9. durak otobuslerininsoyle", "9"], ["9. duraktayim", "9"], ["9.durağa ne zaman gelir?", "9"], ["9 nolu durak", "9"], ["9 no'lu durağa", "9"],
    ["12 numaralı durakta bekliyorum", "12"], ["Durak 7548'e otobüs?", "7548"], ["durak no: 467", "467"], ["7548 durağına hangi hatlar geliyor", "7548"],
  ]) assert.equal(mentionedStop(text), code, text);
  for (const text of ["3 durak sonra ineceğim", "durak 5 dakika uzakta", "saat 12.30 durakta buluşalım", "okul durağı", "durakta 10 dk bekledim"]) {
    assert.equal(mentionedStop(text), null, text);
  }
  // Komut da "9." ya da "9 nolu" biçimini anlar
  const ctx = fakeCtx();
  assert.match(await cmdOtobus("9.", ctx), /^🚌 <b>Durak<\/b> \(9\)/);
  assert.equal(ctx.calls.find((c) => c.url.startsWith(ARRIVE)).url, `${ARRIVE}9`);
  assert.match(await cmdOtobus("9 nolu durak", fakeCtx()), /\(9\)[\s\S]*<b>448<\/b>/);
});

test("otobüs: \"9. durak\" sorusu planlayıcı anlamasa da o durağa bakar", async () => {
  const stall = "9. duraktan geçen otobüslerin listesini hemen kontrol edeyim efendim. Hangi hatları merak ediyorsunuz?";
  const ctx = fakeCtx({ answers: [
    { islemler: [], cevap: stall },
    { islemler: [], cevap: "Kayseri'de duraklar numarayla değil adla bilinir.", sohbet: "evet" },
    { islemler: [{ ad: "internet_ara", metin: "Kayseri 9. durak otobüs hatları" }], cevap: "" },
    { islemler: [{ ad: "otobus", metin: "9 nolu durak" }], cevap: "" },
  ] });
  for (const text of ["9. durak otobuslerininsoyle", "9. duraktayim", "9 numaralı durağa hangi otobüsler geçiyor", "9 nolu durak ne zaman gelir"]) {
    await handleMessage({ chat: { id: "1" }, text }, ctx);
    assert.match(ctx.sent.at(-1), /^🚌 <b>Durak<\/b> \(9\)[\s\S]*<b>448<\/b>/, text);
  }
  const asked = ctx.calls.filter((c) => c.url.startsWith(ARRIVE)).map((c) => c.url.slice(ARRIVE.length));
  assert.deepEqual([...new Set(asked)], ["9"]);
  assert.equal(ctx.calls.some((c) => !c.url.startsWith(BASE)), false, "internete bakılmaz");
});

import { busIntent } from "../src/bus.js";
import { handlePanel, PANEL_KEY } from "../src/panel.js";
import { BUS_CARD } from "../src/bus_card.js";
import vm from "node:vm";

// Sunucu tarafı anahtarı crypto.subtle ile özetler; tek bir tur yetmez, açık istekler bitene kadar beklenir.
const inflight=[];
const track=p=>{inflight.push(p);return p;};
async function settle(){
  for(;;){await new Promise(setImmediate);if(!inflight.length)return;await Promise.allSettled(inflight.splice(0));}
}
function cardPost(ctx, key="test") {
  ctx.kv.values.set(PANEL_KEY,"test");
  return body=>handlePanel(new Request("https://jarvis.test/panel/bus",{
    method:"POST",headers:{Authorization:"Bearer "+key},body:JSON.stringify(body),
  }),ctx,{});
}

test("durak kartı sohbetten açılır, doğrudan hat ve şehirler arası soruları yakalamaz",async()=>{
  const ctx=fakeCtx();
  for(const text of ["Otobüs arıyorum.","Durak ara AGÜ","7548 durağını göster"]) {
    await handleMessage({chat:{id:1},text},{...ctx,panelChat:true});
  }
  assert.deepEqual(ctx.sent,["🚌 Durak seç","🚌 Durak seç · AGÜ","🚌 Durak seç · 7548"]);
  assert.equal(busIntent("Yarın Ankara'ya otobüs var mı?"),null);
  assert.equal(busIntent("/otobus 7548"),null);
  assert.equal(busIntent("1. duraktan 250 ne zaman geçer?"),null);
  await handleMessage({chat:{id:1},text:"Durak ara AGÜ"},{...ctx,telegram:true,origin:"https://jarvis.test"});
  assert.match(ctx.sent.at(-1),/panel\?bus=AG%C3%9C/);
  assert.equal(ctx.calls.length,0);
});

test("durak kartı yalnız yetkili panelde kayıtlı, aranan ve yakın durakları listeler",async()=>{
  const kv=fakeKv({[BUS_KEY]:JSON.stringify({stops:[{id:"7548",label:"Okul"}]}),
    [INDEX_KEY]:JSON.stringify({stops:{7548:["AGÜ",AGU.lat,AGU.lon]}})});
  const ctx=fakeCtx({kv}),post=cardPost(ctx);
  assert.equal((await cardPost(ctx,"bad")({action:"search",query:"AGÜ"})).status,401);
  for(const body of [{action:"arrivals",id:"../foo"},{action:"near",lat:92,lon:13},{action:"schedule",code:"123&"}]){
    assert.ok((await (await post(body)).json()).error);
  }
  assert.equal(ctx.calls.length,0);
  assert.deepEqual((await (await post({action:"saved"})).json()).stops,[{id:"7548",label:"Okul"}]);
  assert.deepEqual((await (await post({action:"near",...AGU})).json()).stops,[{id:"7548",name:"AGÜ",meters:0}]);
  for(const query of ["AGÜ","7548"]){
    const data=await (await post({action:"search",query})).json();
    assert.equal(data.stops[0].id,"7548");
    assert.match(data.stops[0].name,/AGÜ/);
  }
});

test("durak kartı hatları sıralar, aynı hattı gruplar, tarih değişiminde saat ve önbellek zamanını korur",async()=>{
  const ctx=fakeCtx({routes:{[ARRIVE]:{status:200,body:[...ARRIVALS,line("T1","TRAM",1,"tram"),line("99","BOŞ",null)]}}});
  ctx.now=trToMs(2026,11,22,23,49);
  const cache=new Map();
  ctx.cache={get:async k=>cache.get(k),put:async(k,v)=>cache.set(k,v)};
  const post=cardPost(ctx),arrivals=async()=> (await post({action:"arrivals",id:"7548"})).json();
  const data=await arrivals();
  assert.deepEqual(data.lines.map(l=>l.code),["448","15","206","485","449","441"]);
  assert.deepEqual(data.lines[3].times,[{min:13,time:"00:02"},{min:23,time:"00:12"}]);
  ctx.now+=60000;
  assert.deepEqual(await arrivals(),data);
  assert.equal(ctx.calls.length,1);
  const schedule=await (await post({action:"schedule",code:"250"})).json();
  assert.equal(schedule.day,"pazar");
  assert.deepEqual(schedule.runs,[["07:40","21:25"],["06:15"]]);
});

test("durak kartı boş sonuçla kaynak hatasını ayırır",async()=>{
  for(const [body,status] of [[[],200],[{error:true},502]]){
    const post=cardPost(fakeCtx({routes:{[ARRIVE]:{status:200,body}}}));
    const res=await post({action:"arrivals",id:"7548"});
    assert.equal(res.status,status);
    const data=await res.json();
    if(status===200) assert.deepEqual(data.lines,[]);
    else assert.match(data.error,/Kayseri/);
  }
});

test("durak kartında geç gelen liste yeni seçimi ezmez, hat tarifesi ve geri dönüş çalışır",async()=>{
  const el=(tag,cls,text)=>({
    tag,cls,text,children:[],set textContent(t){this.children=[];this.text=t;},
    get firstChild(){return this.children[0];},
    appendChild(child){this.children.push(child);},setAttribute(){},showModal(){this.open=true;},close(){this.open=false;},
  });
  const box=el("dialog"),post=cardPost(fakeCtx());
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  const reveals=[];
  const sandbox={revealPanel:(node,quick)=>reveals.push(!!quick),el,$:()=>box,location:{search:""},key:"test",drawing:false,
    fetch:async(url,opts)=>{
      assert.equal(url,"/panel/bus");
      const body=JSON.parse(opts.body);
      if(body.action==="saved") await pending;
      return track(post(body));
    }};
  vm.runInNewContext(BUS_CARD,sandbox);
  sandbox.busBubble(el("div"),"🚌 Durak seç");
  assert.deepEqual(reveals,[false]);
  function flat(n){return [n,...n.children.flatMap(flat)];}
  const find=t=>flat(box).find(n=>n.text===t);
  const row=()=>flat(box).find(n=>n.cls==="busRow");
  const form=flat(box).find(n=>n.tag==="form");
  form.firstChild.value="AGÜ";
  form.onsubmit({preventDefault(){}});
  await settle();
  assert.ok(find("7548"));
  row().onclick();
  release();
  await settle();
  assert.ok(find("5 dk · 13:17"));
  assert.ok(reveals.includes(true));
  row().onclick();
  await settle();
  assert.ok(find("Hat uçlarından kalkış saatleri"));
  find("‹ Yaklaşan otobüsler").onclick();
  await settle();
  assert.ok(find("5 dk · 13:17"));
  assert.ok(reveals.includes(true));
});

test("otobüs durak listesi: her hattın ilk dakika tahmini saatli; geliyor saatsiz; saat başı ve gece yarısı; tek hat aynı", () => {
  const stop = { id: "7548", label: "Cumhuriyet" };
  const a = (code, min) => ({ code, name: "Hat", type: "bus", min });
  const rows = (now, list) => formatStop(stop, [...list].sort((x, y) => x.min - y.min), now).split("\n").slice(1);   // parseArrivals sıralı verir
  // Saat başı geçişi: 13:58 + 5 dk = 14:03
  assert.deepEqual(rows(trToMs(2026, 12, 22, 13, 58), [a("15", 5), a("250", 2), a("15", 17), a("15", 30), a("15", 45)]), [
    "<b>250</b> Hat · 2 dk (14:00)",
    "<b>15</b> Hat · 5 dk (14:03), 17 dk, 30 dk",     // en fazla 3 geliş, yalnız ilki saatli
  ]);
  // Gece yarısı: 23:55 + 10 dk = 00:05; "geliyor" saatsiz, saat ilk dakika tahmininde
  assert.deepEqual(rows(trToMs(2026, 12, 31, 23, 55), [a("62", 0), a("62", 10), a("448", 0)]), [
    "<b>62</b> Hat · geliyor, 10 dk (00:05)",
    "<b>448</b> Hat · geliyor",
  ]);
  // Tek hat yanıtı değişmez
  assert.equal(formatStop(stop, [a("15", 5), a("15", 17)], trToMs(2026, 12, 22, 13, 58), "15"),
    "🚌 <b>Cumhuriyet durağı</b> (7548) · 13:58\n<b>15</b> Hat · 5 dk (14:03), 17 dk (14:15)");
  // En fazla 8 hat
  assert.equal(rows(trToMs(2026, 12, 22, 10, 0), Array.from({ length: 10 }, (_, i) => a(String(100 + i), i + 1))).length, 8);
});

test("durak mesafesi: önce yuvarlanır, sonra birim seçilir; sıfıra düşen mesafe «10 m'den yakın»; konumla durak seçimi aynı", async () => {
  const NB = "\u00a0";
  const cases = [[0, `10${NB}m'den yakın`], [0.004, `10${NB}m'den yakın`], [0.005, `10${NB}m uzakta`], [0.123, `120${NB}m uzakta`],
    [0.994, `990${NB}m uzakta`], [0.995, `1.0${NB}km uzakta`], [0.996, `1.0${NB}km uzakta`], [1.04, `1.0${NB}km uzakta`], [3.66, `3.7${NB}km uzakta`]];
  for (const [km, want] of cases) {
    assert.equal(distanceText(km), want, String(km));
    assert.match(formatStop({ id: "1", name: "X", km }, [], NOW), new RegExp(`^🚌 <b>X</b> \\(1\\) · 13:12 · ${want}\n`), String(km));
  }
  // Sahte konum tam durağın üstünde: aynı durak seçilir, mesafe sıfır yazılmaz
  const index = { stops: { 7548: ["Erkilet Blv 5 AGÜ", AGU.lat, AGU.lon], 449: ["Erkilet Blv 7", 38.74278, 35.47519] }, lines: {} };
  const near = nearestStops(index, AGU);
  assert.equal(near[0].id, "7548", "seçilen durak aynı");
  assert.equal(near[0].km, 0, "mesafe hesabı aynı");
  const kv = fakeKv({ [BUS_KEY]: JSON.stringify({ stops: [{ id: "7548", label: "okul" }] }) });
  const text = await busLocation({ latitude: AGU.lat, longitude: AGU.lon }, fakeCtx({ kv }));
  assert.match(text, /^🚌 <b>Erkilet Blv 5 AGÜ<\/b> \(7548\) · 13:12 · 10\u00a0m'den yakın\n/);
  assert.doesNotMatch(text, /0\u00a0m uzakta/);
});

test("/otobus: ilk 3 kayıtlı durak canlı sorulur, kalanların sayısı ve liste yolu yazılır; /otobus liste istek atmaz", async () => {
  const saved = [["7548", "okul"], ["449", "ev"], ["14", "spor"], ["467", "kütüphane <2>"]].map(([id, label]) => ({ id, label }));
  const run = async (count, args = "") => {
    const ctx = fakeCtx({ kv: fakeKv({ [BUS_KEY]: JSON.stringify({ stops: saved.slice(0, count) }) }) });
    const text = await cmdOtobus(args, ctx);
    return { text, live: ctx.calls.filter((c) => c.url.startsWith(ARRIVE)).map((c) => c.url.slice(ARRIVE.length)), calls: ctx.calls.length };
  };
  // Üç kayıt: üçü sorulur, ek satır yok
  const three = await run(3);
  assert.deepEqual(three.live, ["7548", "449", "14"]);
  assert.doesNotMatch(three.text, /durak daha|otobus liste/);
  // Dört kayıt: yine yalnız ilk üçü sorulur; kalan sayısı ve liste yolu
  const four = await run(4);
  assert.deepEqual(four.live, ["7548", "449", "14"], "canlı istek artmaz");
  assert.ok(four.text.endsWith("\n\nKayıtlı 1 durak daha var. Hepsi için: <code>/otobus liste</code>"));
  assert.doesNotMatch(four.text, /kütüphane/);
  // Liste: hepsi, siteye istek yok
  const list = await run(4, "liste");
  assert.equal(list.calls, 0);
  assert.equal(list.text, "🚏 <b>Kayıtlı duraklar</b> (4)\n<code>7548</code> okul\n<code>449</code> ev\n<code>14</code> spor\n<code>467</code> kütüphane &lt;2&gt;\n\nSormak için durak numarasıyla: <code>/otobus 7548</code>");
  assert.match((await run(0, "liste")).text, /^Henüz kayıtlı durak yok\./);
  // "liste" adlı kayıtlı durak: /otobus liste yine tüm listeyi açar (ipucu hep çalışır), o durak numarasıyla sorulur
  const withListe = [...saved, { id: "88", label: "liste" }];
  const named = () => fakeCtx({ kv: fakeKv({ [BUS_KEY]: JSON.stringify({ stops: withListe }) }) });
  const all = named();
  const footer = await cmdOtobus("", all);
  assert.ok(footer.endsWith("Kayıtlı 2 durak daha var. Hepsi için: <code>/otobus liste</code>"));
  assert.deepEqual(all.calls.filter((c) => c.url.startsWith(ARRIVE)).map((c) => c.url.slice(ARRIVE.length)), ["7548", "449", "14"]);
  for (const word of ["liste", "Liste", "kayıtlı", "kayıtlılar"]) {
    const ctx = named();
    const text = await cmdOtobus(word, ctx);
    assert.equal(ctx.calls.length, 0, word);
    assert.match(text, /^🚏 <b>Kayıtlı duraklar<\/b> \(5\)\n[\s\S]*\n<code>88<\/code> liste\n\nSormak için durak numarasıyla: <code>\/otobus 7548<\/code>$/, word);
  }
  const byNumber = named();
  assert.match(await cmdOtobus("88", byNumber), /liste durağı<\/b> \(88\)/);
  assert.deepEqual(byNumber.calls.filter((c) => c.url.startsWith(ARRIVE)).map((c) => c.url.slice(ARRIVE.length)), ["88"]);
  // Listedeki örnek komut gerçekten o durağı sorar
  const first = fakeCtx({ kv: fakeKv({ [BUS_KEY]: JSON.stringify({ stops: [{ id: "88", label: "liste" }] }) }) });
  const example = /<code>\/otobus (\d+)<\/code>$/.exec(await cmdOtobus("liste", first))[1];
  assert.equal(example, "88");
  await cmdOtobus(example, first);
  assert.deepEqual(first.calls.filter((c) => c.url.startsWith(ARRIVE)).map((c) => c.url.slice(ARRIVE.length)), ["88"]);
  assert.match(BUS_HELP, /<code>\/otobus liste<\/code> kayıtlı durakların hepsi/);
});

test("canlı liste boşken hat sorma yolu durak numarasıyla, yer tutucuyla; dolu liste, tek hat ve site hatası aynı", async () => {
  const hint = (id) => `\nBelli bir hattın bugünkü geliş saatleri için durak numarasından sonra hat kodunu yaz: <code>/otobus ${id} HAT</code> (HAT yerine hattın numarası)`;
  const kv = () => fakeKv({ [BUS_KEY]: JSON.stringify({ stops: [{ id: "7548", label: "okul" }] }) });
  const empty = { [ARRIVE]: { status: 200, body: [] } };
  // Kayıtlı ad ve yalnız numara: örnek hep numarayla
  const saved = await cmdOtobus("okul", fakeCtx({ kv: kv(), routes: empty }));
  assert.equal(saved, "🚌 <b>okul durağı</b> (7548) · 13:12\nŞu an bu durağa yaklaşan otobüs görünmüyor." + hint("7548"));
  assert.ok(formatStop({ id: "449", name: "Erkilet Blv 7" }, [], NOW).endsWith(hint("449")));
  // Örnek gerçek bir hat kodu taşımaz: o duraktan geçen bir sefer gibi okunmaz
  assert.equal(splitLine("7548 HAT"), null);
  assert.doesNotMatch(saved, /\/otobus 7548 [a-z]?\d/i);
  // Konumdan gelen boş durak da aynı ipucunu alır (bilinen durak dizini sahte)
  const located = fakeKv({ [INDEX_KEY]: JSON.stringify({ stops: { 7548: ["Erkilet Blv 5 AGÜ", AGU.lat, AGU.lon] }, lines: {} }) });
  const near = await busLocation({ latitude: AGU.lat, longitude: AGU.lon }, fakeCtx({ kv: located, routes: empty }), { only: "bus" });
  assert.equal(near, "🚌 <b>Erkilet Blv 5 AGÜ</b> (7548) · 13:12 · 10\u00a0m'den yakın\nŞu an bu durağa yaklaşan otobüs görünmüyor." + hint("7548"));
  // Dolu liste değişmez
  const full = await cmdOtobus("okul", fakeCtx({ kv: kv() }));
  assert.doesNotMatch(full, /HAT|görünmüyor/);
  assert.match(full, /<b>448<\/b>/);
  // Tek hat sorusu boş listede ipucu almaz
  assert.doesNotMatch(formatStop({ id: "7548", label: "okul" }, [], NOW, "250"), /HAT/);
  // Site hatası aynı
  const down = await cmdOtobus("okul", fakeCtx({ kv: kv(), routes: { [ARRIVE]: { status: 500, body: null } } }));
  assert.equal(down, "🚌 <b>okul</b>: Kayseri Ulaşım'ın sitesi şu an cevap vermiyor, birazdan yeniden dener misin?");
});

test("durak kaydetme onayı: örnek durak numarasıyla, çok kelimeli ve alt komutla çakışan adda da yeni durağı sorar", async () => {
  const live = (ctx) => ctx.calls.filter((c) => c.url.startsWith(ARRIVE)).map((c) => c.url.slice(ARRIVE.length));
  for (const [saved, args, id] of [
    [[{ id: "7548", label: "okul arka" }], "ekle 449 okul ön", "449"],   // ilk kelimesi başka kayıtla aynı
    [[], "ekle 88 liste", "88"],                                          // alt komut adı
    [[], "ekle 14 sil", "14"],
    [[], "ekle 467 merkez kütüphane önü", "467"],
  ]) {
    const ctx = fakeCtx({ kv: fakeKv({ [BUS_KEY]: JSON.stringify({ stops: saved }) }) });
    const reply = await cmdOtobus(args, ctx);
    const example = /Sormak için: <code>\/otobus (.+)<\/code>$/.exec(reply)?.[1];
    assert.equal(example, id, args);
    ctx.calls.length = 0;
    await cmdOtobus(example, ctx);
    assert.deepEqual(live(ctx), [id], `${args}: örnek yalnız yeni durağı sorar`);
  }
});
