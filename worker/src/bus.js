// Otobüs: bir durağa yaklaşan otobüsler ve kaç dakikada gelecekleri. Veri Kayseri Ulaşım'ın sitesinin
// (kayseriulasim.com) durak sayfasında kullandığı adresten gelir; resmi, belgeli bir API değil.
// Site değişirse burası güncellenmeli. Siteden gelen yazılar yalnızca veridir.
import { ReadFail, distanceText, esc, plain, stems, trParts } from "./logic.js";
import { distanceKm } from "./quake.js";
import { tramAlone, tramNear } from "./tram.js";

export const BUS_KEY = "otobus";
export const BASE = "https://www.kayseriulasim.com";
const MAX_STOPS = 8;
const CACHE_TTL = 30;   // aynı durak 30 saniye içinde yeniden sorulmaz
const NAME_TTL = 7 * 24 * 3600;   // durak adları bir hafta saklanır
const NEAR_KM = 0.8;    // konuma bundan uzak durak "yakın" sayılmaz (yürüme mesafesi)
export const INDEX_KEY = "otobus:duraklar";   // bilinen duraklar ve konumları (hat hat öğrenilir)
const LINE_TTL_MS = 14 * 24 * 3600 * 1000;    // bir hattın durakları iki haftada bir yenilenir
const LINES_PER_ASK = 10;                     // bir durak sorulunca en fazla bu kadar hattı hemen öğrenir
const CRAWL_LINES = 2;                        // arka planda (10 dakikada bir) öğrenilen hat sayısı
const FAIL_WAIT_MS = 6 * 3600 * 1000;         // arka planda alınamayan hat ya da durak bu kadar beklenir (11 Aralık: aynı hat 10 dakikada bir 500 aldı ve sırayı tıkadı)
const CRAWL_PROBES = 3;                       // öğrenilecek hat kalmadıysa yoklanan durak sayısı (yeni hat bulmak için)
const FAR_KM = 0.2;                           // en yakın bilinen durak bundan uzaksa "dibindeki durağı tanımıyor olabilirim" denir
const HEADERS = {
  Accept: "application/json, text/javascript, */*; q=0.01",
  "Content-Type": "application/json; charset=utf-8",
  "X-Requested-With": "XMLHttpRequest",
  Referer: `${BASE}/hatlar/otobus`,
  "User-Agent": "Mozilla/5.0 (JarvisBot; kisisel asistan)",
};

export const BUS_HELP = [
  "🚌 <b>Otobüs</b>",
  "<code>/otobus 7548</code> durağa yaklaşan otobüsler (durak numarası tabelada ve kayseriulasim.com'da yazar)",
  "<code>/otobus ekle 7548 okul</code> durağı adıyla kaydet · <code>/otobus okul</code> o durak",
  "<code>/otobus 1 250</code> o duraktan yalnız 250: kaç dakikada, saat kaçta ve bugün o durağa geliş saatleri · <code>/otobus okul 250</code>",
  "<code>/otobus saat 250</code> 250'nin bugünkü kalkış saatleri (hafta içi, cumartesi, pazar ayrı)",
  "<code>/otobus</code> kayıtlı ilk 3 durağa yaklaşanlar · <code>/otobus liste</code> kayıtlı durakların hepsi · <code>/otobus sil okul</code> · <code>/otobus ara erkilet</code> durak arama",
  "Konumunu gönderirsen (Telegram'da 📎 → Konum, panelde 🚌) en yakın durağa gelen otobüsleri gösteririm.",
  "Normal cümle de olur: \"okul durağına otobüs ne zaman gelir?\", \"9. duraktayım\", \"1. duraktan 250 ne zaman geçer?\"",
].join("\n");

// Durak numarası tek başına mı yazılmış: "9", "9.", "9 nolu", "9 numaralı durak", "durak 9", "7548'e" -> "9" / "7548".
// Durak adı ("okul") ya da başka bir şeyse null.
const CODE_FILLER = /^(durak\w*|durag\w*|no|nolu|numara\w*|otobus\w*|hat\w*)$/;
export function stopCode(text) {
  const words = plain(text).replace(/['’]\S*/g, " ").replace(/[^\p{L}\d ]/gu, " ").split(/\s+/).filter((w) => w && !CODE_FILLER.test(w));
  return words.length === 1 && /^\d{1,6}$/.test(words[0]) ? String(Number(words[0])) : null;
}

// Cümlede durak numarası geçiyor mu: "9. durak otobüslerini söyle", "9. duraktayım", "9 nolu durağa", "durak 9",
// "7548 durağı". "3 durak sonra inerim" ya da "durak 5 dakika uzakta" gibi sayılar numara sayılmaz. Dönen: numara ya da null.
const STOP_MENTION = [
  /(?<![\d.,:])(\d{1,6}) ?(?:\.|no ?lu|numarali|no) ?(?:durak|durag)/,
  /(?<![\d.,:])(\d{3,6}) (?:durak|durag)/,
  /\bdurak (?:no|numarasi|numara)? ?:? ?(\d{1,6})(?![\d.,:])(?! ?(?:dk|dakika|saat|sn|saniye|km|metre|m\b|kisi|tane|kez|defa|durak))/,
];
export function mentionedStop(text) {
  const s = plain(text).replace(/['’]/g, " ").replace(/\s+/g, " ");
  for (const re of STOP_MENTION) {
    const m = re.exec(s);
    if (m) return String(Number(m[1]));
  }
  return null;
}

// "1 250", "okul 250", "9 nolu durak 250 hattı": sondaki hat kodu ve önündeki durak -> { stop: "1", line: "250" }.
// Hat yoksa null. Hat kodunda rakam vardır ("250", "15"); durak adı ("okul") hat sayılmaz.
export const LINE_CODE = /^[a-z]?\d{1,3}[a-z]?$/;
export function splitLine(text) {
  const words = plain(text).replace(/['’]\S*/g, " ").replace(/[^\p{L}\d ]/gu, " ").split(/\s+/).filter((w) => w && !CODE_FILLER.test(w));
  return words.length >= 2 && LINE_CODE.test(words.at(-1)) ? { stop: words.slice(0, -1).join(" "), line: words.at(-1) } : null;
}

// Cümlede belli bir hat soruluyor mu: "en yakın 250 ne zaman geçiyor", "250'nin geçtiği saatler", "15 hattı kaçta gelir".
// Sayının ardından "'nin" ya da bir geliş sözcüğü gelmeli; "9. durağa ne zaman", "5 dakika sonra gelir" hat sayılmaz. Dönen: hat ya da null.
const LINE_MENTION = /(?<![\w.,:])(\d{1,3}) (?:(?:nin|in|un|nun) |(?:(?:e|a|ye|ya|i|u|numarali|nolu|hat\w*|otobus\w*) )*(?:ne zaman|kac|gec|gel|saat|bekle|yaklas|kalk|tarife|sefer))/;
export function mentionedLine(text) {
  return LINE_MENTION.exec(plain(text).replace(/['’]/g, " ").replace(/\s+/g, " "))?.[1] ?? null;
}

// Durağı belli bir cümlede kalan sayı hattır: "4. durakta 292 var mı", "292 otobüsü 4. durağa kaçta gelir". Süre, saat, uzaklık
// ve adet sayılmaz; tek haneli sayı yalnız "5 nolu", "5 hattı" diye yazılınca hattır. Dönen: hat ya da null.
const UNIT = "(?:dk|dakika|saat|sn|saniye|km|metre|m|kisi|tane|kez|defa|dura[kg]|tl|lira|gun|hafta)";
const LINE_LEFT = new RegExp(`(?<![\\w.,:]|saat )(?:(\\d{3})(?![\\w.:])(?! ${UNIT})|(\\d{2})(?![\\w.:])(?! (?:${UNIT}|[dt][ea]\\b|gibi|bucuk))|(\\d)(?= (?:nolu|numarali|hat)))`);
export function lineAtStop(text) {
  let s = plain(text).replace(/['’]/g, " ").replace(/\s+/g, " ");
  const stop = STOP_MENTION.map((re) => re.exec(s)).find(Boolean);
  if (stop) s = `${s.slice(0, stop.index)} ${s.slice(stop.index + stop[0].length)}`;
  const m = LINE_LEFT.exec(s);
  return m ? m[1] ?? m[2] ?? m[3] : null;
}

const getHeaders = () => { const { "Content-Type": _, ...h } = HEADERS; return h; };
const arrivalsUrl = (id) => `${BASE}/OtobusTramvayHatlari/DurakDetay?DurakID=${encodeURIComponent(String(id))}`;
const SEARCH_URL = `${BASE}/DurakListInp/`;   // adla arama (11 Aralık'ta buraya taşındı, numarayla boş döner)
// Numarayla durak: sitenin kendisi gibi POST ve başına "00" ("1" -> 001, 0001 boş döner)
const NUMBER_URL = `${BASE}/OtobusTramvayHatlari/AracNeZamanGelecek/`;

// "ŞEHİR MERKEZİ- ERKİLET BULV.AGÜ 1" -> "Şehir Merkezi - Erkilet Bulv. AGÜ 1". Üç harfli kısaltmalar (AGÜ, OSB) büyük kalır.
const SMALL = new Set(["ve", "ile", "de", "da", "ki", "mah", "cad", "sok", "blv", "yol", "kat", "bul"]);
export function titleTr(text) {
  return String(text ?? "")
    .replace(/\.(?=\p{L})/gu, ". ")
    .replace(/\s*-\s*/g, " - ")
    .replace(/\s+/g, " ").trim()
    .split(" ")
    .map((w, i) => {
      const low = w.toLocaleLowerCase("tr");
      const letters = low.replace(/[^\p{L}]/gu, "");
      if (letters.length >= 2 && letters.length <= 3 && w === w.toLocaleUpperCase("tr") && /\p{L}/u.test(w) && !SMALL.has(letters)) return w;
      if (i > 0 && ["ve", "ile", "de", "da", "ki"].includes(low)) return low;
      return low.replace(/(^|[(/])(\p{L})/u, (_, a, b) => a + b.toLocaleUpperCase("tr"));
    })
    .join(" ");
}

// Sitenin cevabı: [{ line: { code, name, type }, timeToStop, busLineDirection }]
export function parseArrivals(data) {
  if (!Array.isArray(data)) data = Object.values(data ?? {}).find(Array.isArray) ?? [];   // { ...: [...] } biçimi de olur
  return data
    .map((x) => ({
      code: String(x?.line?.code ?? "").trim(),
      name: titleTr(String(x?.line?.name ?? "").replace(new RegExp(`^${String(x?.line?.code ?? "").replace(/\W/g, "")}\\s+(te\\s+)?`, "i"), "")),
      type: x?.line?.type === "tram" ? "tram" : "bus",
      min: String(x?.timeToStop ?? "").trim() ? Number(x.timeToStop) : NaN,
      dir: x?.busLineDirection,   // "DEPARTURE" ya da "ARRIVAL": hattın hangi yönü
    }))
    .filter((x) => x.code && Number.isFinite(x.min) && x.min >= 0 && x.min < 180)
    .sort((a, b) => a.min - b.min);
}

// Aynı hattın gelişleri tek satırda: "15 · 1 dk, 13 dk"
export function groupByLine(arrivals) {
  const lines = new Map();
  for (const a of arrivals) {
    if (!lines.has(a.code)) lines.set(a.code, { ...a, mins: [] });
    lines.get(a.code).mins.push(a.min);
  }
  return [...lines.values()];
}

const minText = (m) => (m <= 0 ? "geliyor" : `${m} dk`);
const hhmm = (ms) => { const p = trParts(ms); return `${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`; };

export async function fetchArrivals(ctx, id) {
  return (await arrivalSnapshot(ctx, id)).list;
}

async function arrivalSnapshot(ctx, id) {
  const name = `otobus:v2:${id}`;
  const hit = await ctx.cache?.get(name).catch(() => null);
  if (hit) return hit;
  // Durak sayfası geliş sürelerini DurakDetay'dan okur (AracNeZamanGelecek yalnızca kısa bir özet döner)
  const res = await ctx.webFetch(arrivalsUrl(id), { headers: getHeaders() });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data) && !Object.values(data ?? {}).some(Array.isArray)) throw new Error("Geliş verisi okunamadı");
  const snapshot = { at: ctx.now, list: parseArrivals(data) };
  await ctx.cache?.put(name, snapshot, CACHE_TTL).catch(() => {});
  return snapshot;
}

// ---------- tarife ----------
// Sitenin "Hareket Saatleri" penceresi (HTML tablo), sütunlar Haftaiçi, Cumartesi, Pazar. Her sütunda hattın iki ucundan
// kalkışlar art arda yazılı (06:40 … 21:25, sonra 06:15 … 21:55); saat geri dönünce yeni dizi başlar. Tablo durağa ve yöne
// göre değişmez ama DurakID zorunlu. Dönen: [haftaiçi, cumartesi, pazar], her biri [[saat, …], …]
const TABLE_TTL = 12 * 3600;
const timetableUrl = (line) => `${BASE}/OtobusTramvayHatlari/HareketSaatleri?HatID=${encodeURIComponent(line)}&DurakID=1&HatYon=ARRIVAL`;
export function parseTimetable(html) {
  const rows = [...String(html ?? "").matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((m) => [...m[1].matchAll(/<td[^>]*>\s*([^<]*?)\s*<\/td>/g)].map((c) => c[1]));
  return [0, 1, 2].map((col) => {
    const runs = [];
    for (const t of rows.map((r) => r[col] ?? "")) {
      if (!/^\d{1,2}:\d{2}$/.test(t)) continue;
      const time = t.padStart(5, "0");
      if (!runs.length || time < runs.at(-1).at(-1)) runs.push([]);
      runs.at(-1).push(time);
    }
    return runs;
  });
}

export async function fetchTimetable(ctx, line) {
  const name = `tarife:${line}`;
  const hit = await ctx.cache?.get(name).catch(() => null);
  if (hit) return hit;
  const res = await ctx.webFetch(timetableUrl(line), { headers: getHeaders() });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const table = parseTimetable(await res.text());
  await ctx.cache?.put(name, table, TABLE_TTL).catch(() => {});
  return table;
}

const DAYS = ["hafta içi", "cumartesi", "pazar"];
// shortcut: resmî tatiller hafta içi sayılır; site tatil tarifesi verirse o da seçilmeli.
const dayOf = (nowMs) => { const wd = trParts(nowMs).wd; return wd === 6 ? 1 : wd === 0 ? 2 : 0; };

// Bugünün tarifesi ve sıradaki kalkışlar.
export function formatTimetable(line, table, nowMs) {
  const day = dayOf(nowMs);
  const runs = table[day] ?? [];
  const head = `🕒 <b>${esc(line.toUpperCase())}</b> tarifesi · bugün (${DAYS[day]})`;
  if (!runs.length) return `${head}\nBugün bu hattın seferi yok.`;
  const now = hhmm(nowMs);
  const next = runs.map((r) => r.find((t) => t > now)).filter(Boolean).sort();
  return [
    head,
    ...runs.map((r) => r.join(" ")),
    next.length ? `Sıradaki kalkış: ${next.join(", ")}` : "Bugün kalkış kalmadı.",
    "<i>Hattın iki ucundan kalkış saatleri; bir durağa geliş saati için durağı da söyle (ör. \"1. duraktan 250 kaçta geçer?\").</i>",
  ].join("\n");
}

// ---------- durağa geliş saati ----------
// Tarife yalnız hattın iki ucundan kalkışları verir; durağa geliş = kalkış + yol süresi. Yol süresi hattın haritadaki
// durak sırasından (directions=1 ve 2, sırayla) kuş uçuşu mesafeyle tahmin edilir. Otobüs o an durağa yaklaşıyorsa
// hangi kalkışın otobüsü olduğu bulunup gerçek yol süresi ölçülür ve saklanır (PASS_KEY); sonraki sorular onu kullanır.
// Site durağa göre otobüs tarifesi vermiyor (DurakDetay yalnız canlı, AracNeZamanGelecek yalnız durağın adı; 11 Aralık'ta bakıldı).
// Tarifenin ilk dizisi DEPARTURE yönünün (haritada directions=1), ikincisi ARRIVAL yönünün (directions=2) kalkışlarıdır:
// hat sayfası HAT_YON=DEPARTURE'da ilk diziyi gösteriyor, haritayı DEPARTURE -> 1, ARRIVAL -> 2 diye istiyor.
export const PASS_KEY = "otobus:gecis";   // { "durak:hat": [dizi, dakika, an] } ölçülen yol süreleri
const RUN = { DEPARTURE: 0, ARRIVAL: 1 };   // canlı gelişin yönü -> tarife dizisi
// shortcut: hattın hiçbir durağı ölçülmemişse durak arası kuş uçuşu mesafe ve sabit hız; ölçüm gelince o kullanılır.
// 18 km/sa: 11 Aralık 19:40'ta 10 seyrek hatta yoldaki otobüslerin ortalama hızı 14-25 km/sa (ortanca ~18); 10 Aralık
// 20:49'da 250'nin merkezden geçen yönü 11 km/sa. Hızlıdan yana hata otobüsü erken gösterir, kaçırtmaz.
const KMH = 18;
const PROBES = 5;   // durak ölçülmemişse hattın güzergâhından bakılan durak sayısı (her biri bir istek)
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// Hattın iki yönünün durakları sırayla, baştan uzaklıkla (km): [[[durak, km], …], […]]
export async function fetchRoute(ctx, line) {
  const name = `guzergah:${line}`;
  const hit = await ctx.cache?.get(name).catch(() => null);
  if (hit) return hit;
  const route = [];
  for (const dir of [1, 2]) {
    const stops = await fetchLineStops(ctx, line, dir);
    let km = 0;
    route.push(stops.map((s, i) => [s.id, Math.round((km += i ? distanceKm(stops[i - 1], s) : 0) * 100) / 100]));
  }
  await ctx.cache?.put(name, route, TABLE_TTL).catch(() => {});
  return route;
}

// Durak hangi yönde, kalkıştan kaç dakika sonra: [{ run, min, rough? }] (halka hatta iki kez geçebilir). Aynı hattın
// aynı yönünde ölçülmüş duraklar (passes) varsa süre onlardan mesafeye göre doğrusal bulunur (hattın başı 0 dk, son
// ölçülen duraktan ötesi onun ortalama hızıyla); hiç yoksa sabit hızla (rough).
// shortcut: halka hatta iki kez geçilen durağın tek ölçümü iki yerde de sayılır; halka hat sorunu çıkarsa ayrılmalı.
export function routeGuess(route, id, passes = {}, line = "") {
  return route.flatMap((dir, run) => {
    const pts = dir.flatMap(([s, km]) => (passes[`${s}:${line}`]?.[0] === run && km > 0 ? [[km, passes[`${s}:${line}`][1]]] : []))
      .sort((a, b) => a[0] - b[0]);
    return dir.filter(([s]) => s === id).map(([, km]) => ({ run, ...along(pts, km) }));
  });
}

function along(pts, km) {
  if (!pts.length) return { min: Math.round((km / KMH) * 60), rough: true };
  const i = pts.findIndex(([k]) => k >= km);
  if (i < 0) return { min: Math.round((km * pts.at(-1)[1]) / pts.at(-1)[0]) };
  const [k0, m0] = i ? pts[i - 1] : [0, 0];
  const [k1, m1] = pts[i];
  return { min: Math.round(k1 === k0 ? m1 : m0 + ((km - k0) / (k1 - k0)) * (m1 - m0)) };
}

// Şu an yaklaşan otobüs (seen: [{ min: kaç dakikada, run?: yönü }]) hangi kalkışın otobüsü: tahmine en yakın yol
// süresini veren kalkış. Yönü bilinen geliş yalnız kendi yönünün kalkışlarıyla eşleşir. Dönen { run, min } ya da null.
// Ölçüme dayanan tahminden çok sapan geliş (gecikmiş otobüs) sayılmaz; sabit hızlı tahmin kaba olduğundan onda
// süre tahminin yarısı ile 2,5 katı arası (±5 dk) kabul edilir.
const fits = (g, took) => (g.rough ? took >= g.min / 2 - 5 && took <= g.min * 2.5 + 5 : Math.abs(took - g.min) <= Math.max(10, g.min / 2));
export function measure(runs, guesses, nowMin, seen) {
  let best = null;
  for (const g of guesses) for (const s of seen) for (const t of s.run === undefined || s.run === g.run ? runs[g.run] ?? [] : []) {
    const took = nowMin + s.min - toMin(t);
    const off = Math.abs(took - g.min);
    if (took >= 0 && fits(g, took) && (!best || off < best.off)) best = { run: g.run, min: took, off };
  }
  return best && { run: best.run, min: best.min };
}

// Ölçülen yol süresini saklananla ortalar: tek bir gecikme her şeyi kaydırmasın
function remember(passes, key, found, now) {
  const old = passes[key];
  passes[key] = [found.run, old?.[0] === found.run ? Math.round((old[1] + found.min) / 2) : found.min, now];
}

// Hattın yoldaki otobüsleri: güzergâhtan seçilen duraklarda bu hattın gelişi varsa hangi kalkışın otobüsü olduğu
// bulunur ve o durağın yol süresi saklanır (passes'e yazar). Site henüz kalkmamış otobüsü göstermez, yoldaki otobüsü
// önündeki her durakta (kendi "X dk" tahminiyle) gösterir; duraklar güzergâhın sonundan başa doğru eşit aralıkla seçilir.
// Duraklar baştan sona işlenir, böylece her ölçüm sonrakinin kalkışını bulmaya yardım eder. Dönen: yeni ölçüm var mı.
async function probeLine(ctx, route, id, line, runs, passes, nowMin, dirs) {
  const picks = [];
  for (const run of dirs) {
    const dir = route[run] ?? [];
    const step = Math.max(1, Math.ceil(dir.length / Math.ceil(PROBES / dirs.length)));
    for (let i = dir.length - 1; i > 0; i -= step) if (dir[i][0] !== String(id)) picks.push({ run, stop: dir[i][0], km: dir[i][1] });
  }
  const got = await Promise.all(picks.map((p) => ctx.webFetch(arrivalsUrl(p.stop), { headers: getHeaders() })
    .then((res) => (res.ok ? res.json() : [])).then(parseArrivals).catch(() => [])));
  let found = false;
  for (const [p, arrivals] of picks.map((p, i) => [p, got[i]]).sort((a, b) => a[0].km - b[0].km)) {
    const seen = arrivals.filter((a) => plain(a.code) === line && RUN[a.dir] === p.run).map((a) => ({ min: a.min, run: p.run }));
    const live = seen.length ? measure(runs, routeGuess(route, p.stop, passes, line).filter((g) => g.run === p.run), nowMin, seen) : null;
    if (live) { remember(passes, `${p.stop}:${line}`, live, ctx.now); found = true; }
  }
  return found;
}

// how: "canli" (şu an gelen otobüsten ölçüldü), "olcum" (daha önce ölçüldü), "hat" (hattın başka duraklarındaki
// ölçümlerden), "tahmin" (sabit hızla güzergâhtan)
export function formatPasses(line, runs, passes, nowMs, how, day = dayOf(nowMs)) {
  const L = esc(line.toUpperCase());
  const times = [...new Set(passes.flatMap((p) => (runs[p.run] ?? []).map((t) => toMin(t) + p.min)))].sort((a, b) => a - b);
  const p = trParts(nowMs);
  const now = p.hh * 60 + p.mm;
  const next = times.filter((m) => m > now).slice(0, 3).map(clock);
  const took = passes.map((x) => x.min).join(" / ");
  const why = {
    canli: "şu an gelen otobüse göre ölçüldü",
    olcum: "daha önce gelen bir otobüse göre ölçüldü",
    hat: "hattın başka duraklarında ölçülen sürelerden hesaplandı",
  }[how] ?? "güzergâha göre tahmin, birkaç dakika sapabilir";
  return [
    `🕒 <b>${L}</b> bu durağa bugün (${DAYS[day]}) yaklaşık şu saatlerde gelir:`,
    next.length ? `Sıradaki: ${next.join(", ")}` : "Bugün bu durağa gelecek sefer kalmadı.",
    times.map(clock).join(" "),
    `<i>Kalkıştan ~${took} dk sonra; ${why}.</i>`,
  ].join("\n");
}

async function loadPasses(kv) {
  try { return JSON.parse((await kv.get(PASS_KEY)) ?? "{}") ?? {}; } catch { return {}; }
}

// "/otobus 1 250": 250'nin bu durağa bugünkü geliş saatleri. arrivals: duraktaki canlı gelişler (ölçüm için).
async function passText(ctx, id, line, arrivals) {
  const L = esc(line.toUpperCase());
  let table;
  try {
    table = await fetchTimetable(ctx, line);
  } catch (err) {
    console.error("tarife alınamadı", err?.message);
    return `${L} hattının tarifesini Kayseri Ulaşım'dan şu an alamadım.`;
  }
  if (!table.some((d) => d.length)) return `${L} hattının tarifesini bulamadım.`;
  const day = dayOf(ctx.now);
  const runs = table[day] ?? [];
  if (!runs.length) return formatTimetable(line, table, ctx.now);
  const passes = await loadPasses(ctx.kv);
  const key = `${id}:${line}`;
  const known = passes[key] ? [{ run: passes[key][0], min: passes[key][1] }] : null;
  const seen = arrivals.filter((a) => plain(a.code) === line).map((a) => ({ min: a.min, run: RUN[a.dir] }));
  let guesses = known;
  let route = null;
  if (!guesses) {
    try {
      route = await fetchRoute(ctx, line);
      guesses = routeGuess(route, String(id), passes, line);
    } catch (err) {
      console.error("hat güzergâhı alınamadı", err?.message);
      return formatTimetable(line, table, ctx.now);
    }
    if (!guesses.length) {
      // Hat şu an buraya geliyorsa güzergâh verisi eksiktir; "geçmiyor" denmez
      const why = seen.length ? "Bu durağın güzergâhtaki yerini bulamadım" : `<b>${L}</b> bu durağın olduğu güzergâhta görünmüyor`;
      return `${why}; hattın uçlarından kalkış saatleri:\n${formatTimetable(line, table, ctx.now)}`;
    }
  }
  const p = trParts(ctx.now);
  const nowMin = p.hh * 60 + p.mm;
  const save = () => ctx.kv.put(PASS_KEY, JSON.stringify(passes)).catch((err) => console.error("yol süresi saklanamadı", err?.message));
  const live = seen.length ? measure(runs, guesses, nowMin, seen) : null;
  if (live) {
    remember(passes, key, live, ctx.now);
    await save();
    return formatPasses(line, runs, [live], ctx.now, "canli", day);
  }
  // Bu durak hiç ölçülmemiş ve otobüs şimdi buraya gelmiyor: hattın yoldaki otobüslerinden öbür duraklar ölçülür
  if (!known && await probeLine(ctx, route, id, line, runs, passes, nowMin, [...new Set(guesses.map((g) => g.run))])) {
    await save();
    guesses = routeGuess(route, String(id), passes, line);
  }
  return formatPasses(line, runs, guesses, ctx.now, known ? "olcum" : guesses.some((g) => g.rough) ? "tahmin" : "hat", day);
}

async function timetableText(ctx, line) {
  try {
    const table = await fetchTimetable(ctx, line);
    if (!table.some((day) => day.length)) return `${esc(line.toUpperCase())} hattının tarifesini bulamadım.`;
    return formatTimetable(line, table, ctx.now);
  } catch (err) {
    console.error("tarife alınamadı", err?.message);
    return `${esc(line.toUpperCase())} hattının tarifesini Kayseri Ulaşım'dan şu an alamadım.`;
  }
}

// Durak arama cevabı: [{ DURAK_ADI: "7548-ERKİLET BULV.AGÜ 1", DURAK_NO: "7548", DURAK_ID: "7548" }]
export function parseStops(data) {
  if (!Array.isArray(data)) return [];
  const seen = new Set();
  return data
    .map((x) => {
      const raw = String(x?.DURAK_ID ?? x?.DURAK_NO ?? "").trim();
      const id = /^\d{1,6}$/.test(raw) ? String(Number(raw)) : "";
      return { id, name: titleTr(String(x?.DURAK_ADI ?? "").replace(/^\s*\d+\s*-\s*/, "")).slice(0, 60) };
    })
    .filter((s) => s.id && s.name && !seen.has(s.id) && seen.add(s.id))
    .slice(0, 10);
}

// Sitenin durak arama kutusu (numara ya da ad). Sonuç bir hafta saklanır.
export async function searchStops(ctx, query) {
  const q = String(query ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!q) return [];
  const name = `durak:${plain(q)}`;
  const hit = await ctx.cache?.get(name).catch(() => null);
  if (hit) return hit;
  const byNo = /^\d{1,6}$/.test(q);
  const res = await ctx.webFetch(byNo ? `${NUMBER_URL}00${q}` : SEARCH_URL, { method: "POST", headers: HEADERS, body: byNo ? "" : JSON.stringify({ Search: q }) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const list = parseStops(await res.json());
  await ctx.cache?.put(name, list, NAME_TTL).catch(() => {});
  return list;
}

// Durak numarasının sitedeki adı; bulunamazsa boş (ad yalnızca süs, hata cevabı bozmaz)
// Önce öğrenilmiş durak listesine, yoksa sitenin arama kutusuna bakılır.
export async function stopName(ctx, id) {
  try {
    const known = (await loadIndex(ctx.kv)).stops[String(id)]?.[0];
    if (known) return known;
    return (await searchStops(ctx, id)).find((s) => s.id === String(id))?.name ?? "";
  } catch {
    return "";
  }
}

// line verilirse yalnızca o hat: her gelişin kaç dakikada ve saat kaçta olacağı
export function formatStop(stop, arrivals, nowMs, line = null) {
  const time = hhmm(nowMs);
  const title = stop.label ? `${esc(stop.label)} durağı` : stop.name ? esc(stop.name) : "Durak";
  const far = Number.isFinite(stop.km) ? ` · ${distanceText(stop.km)}` : "";
  let head = `🚌 <b>${title}</b> (${esc(stop.id)}) · ${time}${far}`;
  if (line) {
    const mine = arrivals.filter((a) => plain(a.code) === line);
    if (mine.length) return `${head}\n<b>${esc(mine[0].code)}</b> ${esc(mine[0].name)} · ${mine.map((a) => (a.min <= 0 ? "geliyor" : `${a.min} dk (${hhmm(nowMs + a.min * 60000)})`)).join(", ")}`;
    // Site yalnızca yola çıkmış otobüsleri verir; durağa ne zaman geleceğini tarife söyler (arrivalsText altına ekler)
    head += `\n<b>${esc(line.toUpperCase())}</b> şu an bu durağa yaklaşmıyor.`;
    if (!arrivals.length) return head;
    head += "\nYaklaşanlar:";
  }
  // Canlı liste boşsa hat sorgusu canlı veri olmadan da tarifeden geliş saatlerini verir. Örnek yer tutucuyla:
  // belli bir hat yazılsaydı o duraktan geçen bir sefer gibi okunurdu.
  if (!arrivals.length) {
    return `${head}\nŞu an bu durağa yaklaşan otobüs görünmüyor.\n` +
      `Belli bir hattın bugünkü geliş saatleri için durak numarasından sonra hat kodunu yaz: <code>/otobus ${esc(stop.id)} HAT</code> (HAT yerine hattın numarası)`;
  }
  const rows = groupByLine(arrivals).slice(0, 8).map((l) => {
    const icon = l.type === "tram" ? "🚋 " : "";
    // İlk dakika tahmininin yanında tahmini saat (mesaj geç okunursa da anlaşılsın); "geliyor" saatsiz kalır
    const mins = l.mins.slice(0, 3), first = mins.findIndex((m) => m > 0);
    const times = mins.map((m, i) => (i === first ? `${m} dk (${hhmm(nowMs + m * 60000)})` : minText(m)));
    return `${icon}<b>${esc(l.code)}</b> ${esc(l.name)} · ${times.join(", ")}`;
  });
  return [head, ...rows].join("\n");
}

// ---------- durak konumları ----------
// Haritadaki duraklar, hat hat: [{ DurakAdi, DurakNo, Lat: "38.74", Lng: "35.47" }]. directions 1 ve 2 hattın iki yönü.
export function parseMapStops(data) {
  if (!Array.isArray(data)) return [];
  return data
    .map((x) => ({
      id: /^\d{1,6}$/.test(String(x?.DurakNo ?? "").trim()) ? String(Number(x.DurakNo)) : "",
      name: titleTr(String(x?.DurakAdi ?? "")).slice(0, 60),
      lat: Number(x?.Lat), lon: Number(x?.Lng),
    }))
    .filter((s) => s.id && s.name && s.lat > 35 && s.lat < 42 && s.lon > 26 && s.lon < 45);
}

async function fetchLineStops(ctx, code, direction) {
  const url = `${BASE}/OtobusTramvayHatlari/OtobusDuraklariHaritaJSON?lineId=${encodeURIComponent(code)}&directions=${direction}`;
  const res = await ctx.webFetch(url, { headers: getHeaders() });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseMapStops(await res.json());
}

// KV "otobus:duraklar": { stops: { no: [ad, enlem, boylam] }, lines: { hat: öğrenildiği an }, queue: [hat], probed: { no: an },
//   failed: { hat ya da "d:durak": son başarısız deneme anı } }
export async function loadIndex(kv) {
  try {
    const data = JSON.parse((await kv.get(INDEX_KEY)) ?? "null");
    return { stops: data?.stops ?? {}, lines: data?.lines ?? {}, queue: Array.isArray(data?.queue) ? data.queue : [], probed: data?.probed ?? {}, failed: data?.failed ?? {} };
  } catch {
    return { stops: {}, lines: {}, queue: [], probed: {}, failed: {} };
  }
}

const fresh = (idx, code, now) => now - (idx.lines[code] ?? 0) < LINE_TTL_MS;
const okCode = (c) => /^[\w-]{1,8}$/.test(c);
const waiting = (idx, key, now) => now - (idx.failed[key] ?? 0) < FAIL_WAIT_MS;

// Verilen hatların duraklarını öğrenir (yalnızca bilinmeyen ya da eskimiş olanları). Sığmayanlar sıraya girer,
// arka plandaki tarama (crawlBus) onları sonra öğrenir.
export async function learnLines(ctx, codes, index = null, max = LINES_PER_ASK) {
  const idx = index ?? (await loadIndex(ctx.kv));
  const wanted = [...new Set(codes.map(String))].filter((c) => okCode(c) && !fresh(idx, c, ctx.now));
  const todo = wanted.slice(0, max);
  let changed = false;
  for (const code of todo) {
    try {
      for (const dir of [1, 2]) {
        for (const st of await fetchLineStops(ctx, code, dir)) idx.stops[st.id] = [st.name, Math.round(st.lat * 1e5) / 1e5, Math.round(st.lon * 1e5) / 1e5];
      }
      idx.lines[code] = ctx.now;
      delete idx.failed[code];
      changed = true;
    } catch (err) {
      console.error("hat durakları alınamadı", err?.message);
      idx.failed[code] = ctx.now;
      changed = true;
    }
  }
  const queue = [...new Set([...idx.queue, ...wanted])].filter((c) => !fresh(idx, c, ctx.now));
  if (queue.join() !== idx.queue.join()) { idx.queue = queue; changed = true; }
  if (changed) await ctx.kv.put(INDEX_KEY, JSON.stringify(idx));
  return idx;
}

// Arka plan taraması (10 dakikada bir, birkaç istek): sıradaki hatları öğrenir; sıra boşsa yoklanmamış
// duraklara uğrayan hatlara bakar. Böylece Jarvis zamanla şehrin bütün duraklarını tanır, sonra durur.
export async function crawlBus(ctx) {
  if (trParts(ctx.now).mm % 10 !== 0) return { skipped: true };
  const idx = await loadIndex(ctx.kv);
  for (const [code, at] of Object.entries(idx.lines)) if (ctx.now - at >= LINE_TTL_MS && !idx.queue.includes(code)) idx.queue.push(code);
  if (!Object.keys(idx.lines).length && !idx.queue.length) {
    for (const s of (await loadStops(ctx.kv)).slice(0, 3)) idx.queue.push(...(await fetchArrivals(ctx, s.id).catch(() => [])).filter((x) => x.type === "bus").map((x) => x.code));
  }
  // Yakında başarısız olanlar atlanır; site o hat için hata veriyorsa sıranın geri kalanı beklemez
  const ready = idx.queue.filter((c) => !waiting(idx, c, ctx.now));
  if (ready.length) {
    await learnLines(ctx, ready, idx, CRAWL_LINES);
    return { learned: true, queue: idx.queue.length };
  }
  const todo = Object.keys(idx.stops).filter((id) => !idx.probed[id] && !waiting(idx, `d:${id}`, ctx.now)).slice(0, CRAWL_PROBES);
  if (!todo.length) return { done: true };
  for (const id of todo) {
    try {
      const codes = (await fetchArrivals(ctx, id)).filter((x) => x.type === "bus").map((x) => x.code);
      idx.queue.push(...codes.filter((c) => okCode(c) && !fresh(idx, c, ctx.now) && !idx.queue.includes(c)));
      idx.probed[id] = ctx.now;
      delete idx.failed[`d:${id}`];
    } catch (err) {
      console.error("durak yoklanamadı", err?.message);
      idx.failed[`d:${id}`] = ctx.now;
    }
  }
  await ctx.kv.put(INDEX_KEY, JSON.stringify(idx));
  return { probed: todo.length, queue: idx.queue.length };
}

// Konuma en yakın duraklar, en fazla iki tane (yolun iki yakası)
export function nearestStops(index, here, maxKm = NEAR_KM) {
  return Object.entries(index.stops)
    .map(([id, [name, lat, lon]]) => ({ id, name, lat, lon, km: distanceKm(here, { lat, lon }) }))
    .filter((s) => s.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .filter((s, i, all) => i === 0 || s.km - all[0].km < 0.25)
    .slice(0, 2);
}

// ---------- kayıtlı duraklar ----------
// KV "otobus": { stops: [{ id, label, name? }] }

export async function loadStops(kv, strict = false) {
  try {
    const data = JSON.parse((await kv.get(BUS_KEY)) ?? "null");
    if (Array.isArray(data?.stops)) return data.stops;
    if (strict && data !== null) throw new Error("durak kaydı bozuk");
  } catch (err) {
    if (strict) throw new ReadFail(err?.message);
  }
  return [];
}

const saveStops = (kv, stops) => kv.put(BUS_KEY, JSON.stringify({ stops: stops.slice(0, MAX_STOPS) }));

export function findStop(stops, word) {
  const w = plain(word);
  if (/^\d+$/.test(w)) return stops.find((s) => s.id === String(Number(w))) ?? null;
  return stops.find((s) => plain(s.label) === w) ?? stops.find((s) => w.length >= 3 && plain(s.label).startsWith(w))
    ?? stops.find((s) => stems(w).includes(plain(s.label))) ?? null;   // "okula", "okuldaki" -> okul
}

// Durakların geliş süreleri. Gelen hatların durakları da (yavaş yavaş) öğrenilir: konumla arama için.
// Duraklar aynı anda sorulur: site yavaşsa iki durak için iki kez beklenmez. line verilirse (tek durak) altına
// o hattın bu durağa bugünkü geliş saatleri eklenir.
async function arrivalsText(ctx, stops, line = null) {
  const got = await Promise.all(stops.map((stop) => fetchArrivals(ctx, stop.id).then(
    (arrivals) => ({ stop, arrivals }),
    (err) => { console.error("otobüs bilgisi alınamadı", err?.message); return { stop, arrivals: null }; },
  )));
  const down = got.filter((g) => !g.arrivals).map((g) => `<b>${esc(g.stop.label || g.stop.name || g.stop.id)}</b>`);
  // Site cevap vermiyorsa her durak için aynı cümle tekrarlanmaz. Hat sorulduysa canlı veri olmadan da tarifeden
  // ve güzergâhtan geliş saatleri verilir (11 Aralık 19:55'te DurakDetay 500 döndü, cevap tümden boş kaldı).
  if (down.length && line) {
    return `🚌 ${down[0]}: Kayseri Ulaşım canlı geliş bilgisini şu an vermiyor; tarifeye göre:\n\n${await passText(ctx, stops[0].id, line, [])}`;
  }
  const out = down.length ? [`🚌 ${down.join(", ")}: Kayseri Ulaşım'ın sitesi şu an cevap vermiyor, birazdan yeniden dener misin?`] : [];
  for (const { stop, arrivals } of got.filter((g) => g.arrivals)) {
    const named = stop.label || stop.name ? stop : { ...stop, name: await stopName(ctx, stop.id) };
    out.push(formatStop(named, arrivals, ctx.now, line) + (line ? `\n\n${await passText(ctx, stop.id, line, arrivals)}` : ""));
  }
  const codes = got.flatMap((g) => (g.arrivals ?? []).filter((x) => x.type === "bus").map((x) => x.code));
  if (codes.length) await learnLines(ctx, codes, null, stops.length > 1 ? 4 : LINES_PER_ASK).catch((err) => console.error("hatlar öğrenilemedi", err?.message));
  return out.join("\n\n");
}

const HOW_LOCATION = "Telegram'da 📎 → <b>Konum</b> → <b>Mevcut konumumu gönder</b>; panelde 🚌 düğmesi.";

async function nearbyBusStops(ctx, here) {
  let index = await loadIndex(ctx.kv);
  let near = nearestStops(index, here);
  if (!near.length) {
    // Henüz bilinen durak yoksa kayıtlı durakların hatlarından öğrenmeye başla
    const saved = (await loadStops(ctx.kv)).slice(0, 3);
    const codes = [];
    for (const s of saved) codes.push(...(await fetchArrivals(ctx, s.id).catch(() => [])).filter((x) => x.type === "bus").map((x) => x.code));
    if (codes.length) {
      index = await learnLines(ctx, codes, index);
      near = nearestStops(index, here);
    }
  }
  return near;
}

// Telegram'dan ya da panelden gelen konum: en yakın durağa yaklaşan otobüsler (ve yakındaysa tramvay). Konum saklanmaz.
// only: "bus" yalnız otobüs, "tram" yalnız tramvay (panel düğmeleri); boşsa ikisi birlikte.
export async function busLocation(loc, ctx, { only = null } = {}) {
  const here = { lat: Number(loc?.latitude), lon: Number(loc?.longitude) };
  if (!Number.isFinite(here.lat) || !Number.isFinite(here.lon)) return "Konumu okuyamadım.";
  if (only === "tram") return tramAlone(ctx, here);
  const tram = only === "bus" ? null : await tramNear(ctx, here).catch((err) => { console.error("tramvay durağı bulunamadı", err?.message); return null; });
  const near = await nearbyBusStops(ctx, here);
  if (!near.length) {
    if (tram) return tram.text;
    return [
      "📍 Bu civardaki durakları henüz tanımıyorum.",
      "Yakınındaki durağın numarasını (tabelada yazar) bir kez sorarsan, örneğin <code>/otobus 7548</code>, o durağa uğrayan hatların bütün duraklarını öğrenirim. Bir dahaki sefere konumundan bulurum.",
    ].join("\n");
  }
  let text = await arrivalsText(ctx, near.map((s) => ({ id: s.id, label: "", name: s.name, km: s.km })));
  // Tramvay durağı otobüs durağından yakınsa önce o gösterilir; tramvay durağı dibindeyse "tanımıyorum" uyarısı gereksiz
  if (tram) text = tram.km < near[0].km ? `${tram.text}\n\n${text}` : `${text}\n\n${tram.text}`;
  if (near[0].km <= FAR_KM || (tram && tram.km <= FAR_KM)) return text;
  return `${text}\n\n📍 Bildiğim en yakın durak ${distanceText(near[0].km)}. Yanındaki durağı henüz tanımıyor olabilirim: tabeladaki numarayı yaz (örneğin <code>/otobus 467</code>), bir dahakine konumundan bulurum. Şehrin duraklarını arka planda da yavaş yavaş öğreniyorum.`;
}

// "/otobus test 7548": site değişti mi diye ham cevapların başını gösterir (yalnızca herkese açık durak verisi)
async function busTest(ctx, id) {
  const probes = [
    ["Geliş süreleri", arrivalsUrl(id), { headers: getHeaders() }],
    ["Durak arama", `${NUMBER_URL}00${id}`, { method: "POST", headers: HEADERS, body: "" }],
  ];
  const out = [`🔧 <b>Otobüs testi</b> · durak ${esc(id)}`];
  for (const [label, url, init] of probes) {
    try {
      const res = await ctx.webFetch(url, init);
      const body = await res.text();
      out.push(`<b>${label}</b>: HTTP ${res.status} · ${esc(res.headers?.get?.("content-type") ?? "?")} · ${body.length} karakter\n<code>${esc(body.slice(0, 160))}</code>`);
    } catch (err) {
      out.push(`<b>${label}</b>: ulaşılamadı (${esc(String(err?.message ?? err).slice(0, 80))})`);
    }
  }
  return out.join("\n\n");
}

// Durak numarası ("9", "9 nolu durak") ya da kayıtlı durağın adı -> durak; bilinmiyorsa null
function pickStop(stops, text) {
  const id = stopCode(text);
  return id ? stops.find((s) => s.id === id) ?? { id, label: "" } : findStop(stops, text);
}

const stopLine = (s) => `<code>${esc(s.id)}</code> ${esc(s.name)}`;

// "/otobus" komutu
export async function cmdOtobus(args, ctx) {
  const raw = String(args ?? "").replace(/\s+/g, " ").trim();
  const words = raw.split(" ").filter(Boolean);
  const first = plain(words[0] ?? "");
  const stops = await loadStops(ctx.kv, true);

  if (["yardim", "help"].includes(first)) return BUS_HELP;
  if (["saat", "saatler", "saatleri", "tarife", "sefer", "seferler"].includes(first)) {
    const line = plain(words[1] ?? "");
    return LINE_CODE.test(line) ? timetableText(ctx, line) : "Hangi hattın saatleri? Örnek: <code>/otobus saat 250</code>";
  }
  if (first === "test") return busTest(ctx, /^\d{1,6}$/.test(words[1] ?? "") ? String(Number(words[1])) : "7548");
  if (["ara", "bul"].includes(first)) {
    const q = words.slice(1).join(" ");
    if (!q) return "Ne arayayım? Örnek: <code>/otobus ara erkilet</code>";
    let found;
    try {
      found = await searchStops(ctx, q);
    } catch (err) {
      console.error("durak araması yapılamadı", err?.message);
      return "Kayseri Ulaşım'a şu an ulaşamadım, birazdan yeniden dener misin?";
    }
    if (!found.length) return `"${esc(q)}" için durak bulamadım. Durak numarası tabelada yazar.`;
    return [`🚏 <b>Duraklar</b> · "${esc(q)}"`, ...found.map(stopLine), "", "Sormak için: <code>/otobus 7548</code> · kaydetmek için: <code>/otobus ekle 7548 okul</code>"].join("\n");
  }
  if (["ekle", "kaydet"].includes(first)) {
    const id = /^\d{1,6}$/.test(words[1] ?? "") ? String(Number(words[1])) : null;
    const label = words.slice(2).join(" ").slice(0, 30);
    if (!id) return "Durak numarasını yazar mısın? Örnek: <code>/otobus ekle 7548 okul</code>";
    const name = await stopName(ctx, id);
    const short = label || name.split(" - ")[0].slice(0, 30) || `Durak ${id}`;
    const rest = stops.filter((s) => s.id !== id && plain(s.label) !== plain(short));
    if (rest.length >= MAX_STOPS) return `En fazla ${MAX_STOPS} durak kaydedebilirim. Birini sil: <code>/otobus sil ad</code>`;
    await saveStops(ctx.kv, [...rest, { id, label: short, ...(name ? { name } : {}) }]);
    const real = name && plain(name) !== plain(short) ? ` (${esc(name)})` : "";
    return `🚌 ${esc(short)} durağını kaydettim: ${esc(id)}${real}.\nSormak için: <code>/otobus ${esc(id)}</code>`;   // ad başka kayıtla ya da alt komutla çakışabilir, numara hep bu durağı sorar
  }
  if (["sil", "kaldir"].includes(first)) {
    const stop = findStop(stops, words.slice(1).join(" "));
    if (!stop) return "Bu adla kayıtlı durak yok. Kayıtlılar için: <code>/otobus</code>";
    await saveStops(ctx.kv, stops.filter((s) => s !== stop));
    return `${esc(stop.label)} durağını sildim.`;
  }
  if (["liste", "kayitli", "kayitlilar"].includes(plain(raw))) {
    // Kayıtlı durakların hepsi, siteye istek atmadan. "ekle", "sil" gibi alt komut: aynı adlı kayıtlı durağın önüne geçer
    // (o durak listede numarasıyla görünür ve numarayla sorulur), böylece gösterilen "/otobus liste" ipucu hep listeyi açar.
    if (!stops.length) return `Henüz kayıtlı durak yok. Kaydetmek için: <code>/otobus ekle 7548 okul</code>`;
    return [`🚏 <b>Kayıtlı duraklar</b> (${stops.length})`, ...stops.map((s) => `<code>${esc(s.id)}</code> ${esc(s.label)}`),
      "", `Sormak için durak numarasıyla: <code>/otobus ${esc(stops[0].id)}</code>`].join("\n");   // ad bir alt komutla çakışabilir, numara hep çalışır
  }
  if (["konum", "yer", "yakin", "yakinimdaki", "yakindaki"].includes(first) || plain(raw) === "en yakin") {
    return `📍 Konumunu gönderirsen en yakın durağa gelen otobüsleri gösteririm: ${HOW_LOCATION}`;
  }
  if (raw) {
    const stop = pickStop(stops, raw);
    if (stop) return arrivalsText(ctx, [stop]);
    const want = splitLine(raw);   // "1 250", "okul 250": o duraktan yalnız o hat, altında bugünkü tarifesi
    const at = want && pickStop(stops, want.stop);
    if (at) return arrivalsText(ctx, [at], want.line);
    return stops.length
      ? `"${esc(raw)}" adında kayıtlı durak yok. Kayıtlılar: ${stops.map((s) => `<code>${esc(s.label)}</code>`).join(", ")}\nDurak aramak için: <code>/otobus ara ${esc(raw.slice(0, 20))}</code>`
      : `Henüz kayıtlı durak yok. Durak aramak için: <code>/otobus ara ${esc(raw.slice(0, 20))}</code>\n\n${BUS_HELP}`;
  }
  if (!stops.length) return `Henüz kayıtlı durak yok. Durak numarasıyla sorabilir ya da kaydedebilirsin.\n\n${BUS_HELP}`;
  // Canlı istek ilk 3 durakla sınırlı; kalanların sayısı ve listesi istek atmadan söylenir
  const shown = await arrivalsText(ctx, stops.slice(0, 3));
  return stops.length > 3 ? `${shown}\n\nKayıtlı ${stops.length - 3} durak daha var. Hepsi için: <code>/otobus liste</code>` : shown;
}

// Belirli bir hat veya saat sorusu normal sohbet akışında kalır.
export function busIntent(text) {
  const raw = String(text).trim().replace(/^jarvis[, ]+/i, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  const s = plain(raw);
  if (/^(?:bir )?(?:otobus|otobusler|durak|duraklar|otobus duragi|otobus duraklari|yakinimdaki duraklar)(?: (?:ariyorum|aramak istiyorum|bulmak istiyorum|ara|bul|sec|goster))?$/.test(s)
      || /^\/(?:otobus|durak) (?:sec|ara)$/.test(s)) return { query: "" };
  const match = /^(?:\/?durak|\/?otobus) (?:ara|bul) (.+)$/.exec(s)
    || /^(.+) durag(?:i|ini) (?:ara|bul|goster|ariyorum)$/.exec(s)
    || /^(\d{1,6}) (?:numarali )?durak(?:tan)?(?: ara| goster)?$/.exec(s);
  if (!match || !/^[\p{L}\d .'-]{1,40}$/u.test(match[1])) return null;
  const query = /^(?:\/?durak|\/?otobus) (?:ara|bul) /.test(s) ? raw.slice(-match[1].length) : raw.slice(0,match[1].length);
  return { query };
}

export async function busCard(ctx, body) {
  const invalid = { error: "Durak veya hat bilgisi geçersiz." };
  if (body?.action === "saved") return { stops: await loadStops(ctx.kv) };
  if (body?.action === "search") {
    const q = typeof body.query === "string" && body.query.trim();
    if (!q || q.length > 40 || (/^\d+$/.test(q) && !/^\d{1,6}$/.test(q))) return invalid;
    const num = /^\d+$/.test(q) ? String(Number(q)) : null;
    const stops = await searchStops(ctx, num || q).catch(() => null);
    // Kayseri Ulaşım bazen numaradan ad döndürmese de canlı gelişleri verir.
    if (num) return { stops: [stops?.find(x => x.id === num) ?? { id:num, name:"Durak" }] };
    if (!stops) throw new Error("Durak araması başarısız");
    return { stops };
  }
  if (body?.action === "near") {
    const {lat,lon} = body;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) return invalid;
    const near = await nearbyBusStops(ctx,{lat,lon});
    return { stops: near.map(({id,name,km}) => ({id,name,meters:Math.round(km*1000)})) };
  }
  if (body?.action === "arrivals" && typeof body.id === "string" && /^\d{1,6}$/.test(body.id)) {
    const {at,list} = await arrivalSnapshot(ctx,body.id);
    const lines = groupByLine(list.filter(a => a.type === "bus")).map(({code,name,mins}) => ({
      code,name, times:mins.map(min => ({min,time:hhmm(at+min*60000)})),
    }));
    return { lines, updated:hhmm(at) };
  }
  if (body?.action === "schedule" && typeof body.code === "string" && LINE_CODE.test(plain(body.code))) {
    const table = await fetchTimetable(ctx,plain(body.code));
    if (!table.some(d => d.length)) return { error:"Bu hattın tarifesi bulunamadı." };
    const day = dayOf(ctx.now);
    return { day:DAYS[day], runs:table[day], now:hhmm(ctx.now) };
  }
  return invalid;
}
