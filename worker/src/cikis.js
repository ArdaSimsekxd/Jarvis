// Çıkış uyarısı: sıradaki ders ya da fitness randevusuna otobüsle yetişmek için evden ne zaman çıkılmalı.
// Durak, hatlar, yürüme ve yol süreleri kişiseldir ve repo herkese açıktır: hepsi yalnız KV'de (CIKIS_KEY) durur,
// /cikis komutuyla ayarlanır; koda, teste ya da örneklere gerçek değer yazılmaz.
// Canlı gelişler Kayseri Ulaşım'dan okunur (fetchArrivals). Yapay zekâ çağrısı yoktur.

import { LINE_CODE, fetchArrivals, findStop, loadStops } from "./bus.js";
import { CAMPUS_HOURS, dateKey, esc, isQuiet, lessonsFor, onCampus, plain, trParts } from "./logic.js";
import { worldReader } from "./dunya.js";
import { RAIN_PAD_MAX, rainPad } from "./hava.js";

export const CIKIS_KEY = "cikis";            // { durak, durakAd, hatlar: [kod], yurume, yol, pay, acik }
export const SENT_PREFIX = "cikis:son:";     // + etkinliğin başlangıç anı; aynı etkinliğe ikinci uyarı gitmez
const SENT_TTL = 24 * 3600;
export const DEFAULT_PAY = 5;                // derse bu kadar dakika önce varılır
export const WINDOW_EXTRA = 45;              // etkinliğe yürüme + yol + pay + bu kadar dakika kalmadan istek atılmaz
export const NOTIFY_MIN = 10;                // çıkışa bu kadar dakika (ya da daha az) kalınca uyarı gider
const MIN = 60 * 1000;

export const CIKIS_HELP = [
  "🚌 <b>Çıkış uyarısı</b>",
  "Sıradaki ders ya da fitness randevuna otobüsle yetişmek için ne zaman çıkman gerektiğini canlı gelişlere bakarak söyler; vakti gelince kendisi de bir kez haber verir.",
  "",
  "<code>/cikis</code> şu anki öneri",
  "<code>/cikis durak 1234</code> evin yanındaki durak (numara ya da <code>/otobus ekle</code> ile kaydettiğin ad)",
  "<code>/cikis hat 12 34</code> binebileceğin hatlar",
  "<code>/cikis yurume 5</code> evden durağa kaç dakika",
  "<code>/cikis yol 20</code> otobüste kaç dakika",
  `<code>/cikis pay 5</code> derse kaç dakika önce varmak istersin (varsayılan ${DEFAULT_PAY})`,
  "<code>/cikis ayar</code> kayıtlı ayarlar · <code>/cikis kapat</code> / <code>/cikis ac</code> otomatik uyarı",
].join("\n");

const two = (n) => String(n).padStart(2, "0");
const hhmm = (ms) => { const p = trParts(ms); return `${two(p.hh)}:${two(p.mm)}`; };

export async function loadCikis(kv) {
  try {
    const data = JSON.parse((await kv.get(CIKIS_KEY)) ?? "null");
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

// Eksik zorunlu ayarların adları
export function missing(cfg) {
  const out = [];
  if (!cfg.durak) out.push("durak");
  if (!cfg.hatlar?.length) out.push("hat");
  if (!Number.isFinite(cfg.yurume)) out.push("yurume");
  if (!Number.isFinite(cfg.yol)) out.push("yol");
  return out;
}

// Bugünün kalan dersleri ve fitness randevuları, zaman sırasıyla: { label, startMs, endMs }
export function todayEvents(schedule, fitness, nowMs) {
  const day = trParts(nowMs);
  const sameDay = (ms) => { const p = trParts(ms); return p.y === day.y && p.m === day.m && p.d === day.d; };
  const lessons = lessonsFor(schedule, nowMs).map((x) => ({ label: x.code, startMs: x.startMs, endMs: x.endMs }));
  const fit = (fitness ?? []).filter((x) => sameDay(x.startMs)).map((x) => ({ label: "fitness", startMs: x.startMs, endMs: x.endMs }));
  return [...lessons, ...fit].sort((a, b) => a.startMs - b.startMs);
}

export { CAMPUS_HOURS, onCampus };   // logic.js'te: dünya modeli de kullanır ve cikis.js'i (kestirme, panel döngüsü) içe aktaramaz

// Etkinliğe yetişen en geç otobüs. arrivals: parseArrivals çıktısı (min: durağa kaç dakikada gelir).
// extra: yağış payı (dakika, rainPad): derse o kadar daha erken varılacak gibi hesaplanır.
// Dönen: { bus: { code, min }, leaveMs, boardMs, arriveMs } ya da uygun otobüs yoksa { bus: null, latestLeaveMs, next }.
export function plan(cfg, event, arrivals, nowMs, extra = 0) {
  const pay = (Number.isFinite(cfg.pay) ? cfg.pay : DEFAULT_PAY) + extra;
  const target = event.startMs - pay * MIN;
  const lines = new Set(cfg.hatlar.map((x) => plain(x)));
  const mine = arrivals.filter((a) => a.type !== "tram" && lines.has(plain(a.code)));
  const fits = mine.filter((a) => a.min >= cfg.yurume && nowMs + (a.min + cfg.yol) * MIN <= target);
  const bus = fits.sort((a, b) => b.min - a.min)[0];
  if (bus) {
    const boardMs = nowMs + bus.min * MIN;
    return { bus, boardMs, leaveMs: boardMs - cfg.yurume * MIN, arriveMs: boardMs + cfg.yol * MIN };
  }
  // Site yalnız yola çıkmış otobüsleri verir: listede uygun otobüs olmaması geç kalındığı anlamına gelmez.
  return { bus: null, latestLeaveMs: target - (cfg.yol + cfg.yurume) * MIN, next: mine.find((a) => a.min >= cfg.yurume) ?? null };
}

const eventText = (e) => `${hhmm(e.startMs)} ${esc(e.label)}`;

const RAIN_TEXT = { yagmur: "🌧 Yolda yağmur bekleniyor", kar: "❄️ Yolda kar bekleniyor", kaygan: "🧊 Yollar kaygan olabilir" };

// rain: rainPad sonucu; payı varsa hesaba katıldığı ayrı satırda söylenir
export function planText(p, event, nowMs, rain = null) {
  const note = rain?.dk ? `\n${RAIN_TEXT[rain.tur]}; ${rain.dk} dk erken çıkman için hesaba kattım.` : "";
  if (p.bus) {
    const leave = p.leaveMs <= nowMs ? "Hemen çık" : `${hhmm(p.leaveMs)}'de çık`;
    return `🚌 <b>${leave}</b>, ${esc(p.bus.code)} numaraya ${hhmm(p.boardMs)}'de bin, ${hhmm(p.arriveMs)}'de kampüstesin (${eventText(event)})${note}`;
  }
  const next = p.next ? ` Sıradaki ${esc(p.next.code)}, ${p.next.min} dakika sonra durakta.` : "";
  if (p.latestLeaveMs < nowMs) return `🚌 ${eventText(event)} için otobüsle zamanında varmak zor: en geç ${hhmm(p.latestLeaveMs)}'de çıkman gerekiyordu.${next}${note}`;
  return `🚌 ${eventText(event)} için en geç ${hhmm(p.latestLeaveMs)}'de çıkmalısın. Yetişen otobüs henüz yola çıkmadı.${next}${note}`;
}

// Bugünün etkinlikleri, dünya modelinden (yalnız fitness ve devamsızlık: list yok, büyük JSON yok). Bugün için
// devamsızlık kaydı olan ders ("Girmedim") atlanır: kullanıcı o derse gitmiyor. Fitness günün başından gelir, böylece
// sabah yapılmış randevu da kampüste olduğunu gösterir. eksik: devamsızlık okunamadıysa atlanacak ders bilinmez.
async function eventsToday(ctx, world) {
  const w = await world({ parca: ["fitness", "devam"] });
  const day = dateKey(ctx.now);
  const all = todayEvents(ctx.schedule, w.kaynak.fitness, ctx.now)
    .filter((e) => !w.kaynak.devam.courses?.[e.label]?.days?.some((d) => d.day === day));
  return { all, eksik: w.eksik.includes("devamsızlık") };
}

// Cron: vakti gelmişse bir kez "çık" uyarısı gönderir. Döndürdüğü nesne yalnız testler içindir.
export async function checkCikis(ctx) {
  if (trParts(ctx.now).mm % 10 === 0) return { skipped: "otobüs taraması turu" };   // crawlBus bu turda alt istek harcıyor
  if (isQuiet(ctx.now)) return { skipped: "sessiz saat" };
  const cfg = await loadCikis(ctx.kv);
  if (cfg.acik === false || missing(cfg).length) return { skipped: "ayar yok" };
  const world = ctx.world ?? worldReader(ctx);
  const { all, eksik } = await eventsToday(ctx, world);
  if (eksik) return { skipped: "devamsızlık okunamadı" };   // girilmeyecek derse uyarı gitmesin
  const event = all.find((e) => e.startMs > ctx.now);
  if (!event) return { skipped: "etkinlik yok" };
  const pay = Number.isFinite(cfg.pay) ? cfg.pay : DEFAULT_PAY;
  // Kapı azami yağış payını gözetir: yağış payı çıkışı en çok bu kadar öne çeker, hava özeti ancak kapıdan sonra okunur
  if (event.startMs - ctx.now > (cfg.yurume + cfg.yol + pay + RAIN_PAD_MAX + WINDOW_EXTRA) * MIN) return { skipped: "erken" };
  const sentKey = `${SENT_PREFIX}${event.startMs}`;
  if (await ctx.kv.get(sentKey)) return { skipped: "gönderildi" };
  // Neredesin: kestirme (2 saat duran varış anları) okul diyorsa ya da kestirme yokken bugünkü ders/fitness kampüs
  // diyorsa uyarı gereksiz; sonra eve döndüyse yine gerekli. Konum yalnız vakit gelince okunur; fitness ve devamsızlık
  // aynı çağrıda yeniden okunmaz (paylaşılan KV).
  const w = await world({ parca: ["fitness", "devam", "konum"] });
  if (w.eksik.includes("konum")) return { skipped: "konum okunamadı" };
  if (w.yer.nerede === "okul") return { skipped: w.yer.kaynak === "kestirme" ? "okulda" : "kampüste" };
  const rain = await rainPad(ctx.kv, ctx.now, event.startMs);
  const p = plan(cfg, event, await fetchArrivals(ctx, cfg.durak), ctx.now, rain.dk);
  if (!p.bus || p.leaveMs - ctx.now > NOTIFY_MIN * MIN) return { skipped: "bekliyor" };
  if ((await ctx.send(planText(p, event, ctx.now, rain))) === false) return { skipped: "gönderilemedi" };
  await ctx.kv.put(sentKey, "1", { expirationTtl: SENT_TTL });
  return { sent: true };
}

function settingsText(cfg) {
  const val = (v, unit = "") => (v === undefined || v === null || v === "" ? "—" : `${esc(String(v))}${unit}`);
  return [
    "🚌 <b>Çıkış ayarları</b>",
    `Durak: ${cfg.durak ? `${esc(cfg.durak)}${cfg.durakAd ? ` (${esc(cfg.durakAd)})` : ""}` : "—"}`,
    `Hatlar: ${cfg.hatlar?.length ? cfg.hatlar.map(esc).join(", ") : "—"}`,
    `Yürüme: ${val(cfg.yurume, " dk")} · Yol: ${val(cfg.yol, " dk")} · Pay: ${val(Number.isFinite(cfg.pay) ? cfg.pay : DEFAULT_PAY, " dk")}`,
    `Otomatik uyarı: ${cfg.acik === false ? "kapalı" : "açık"}`,
  ].join("\n");
}

const MINUTE_FIELDS = { yurume: [0, 60], yuru: [0, 60], yol: [1, 180], pay: [0, 60] };

// Yalnız okuma soruları: "ne zaman çıkmalıyım?" -> /cikis. Ayar cümleleri komutla kalır.
export function cikisRequest(text) {
  const s = plain(text).replace(/\s+/g, " ").replace(/^jarvis[, ]+/, "");
  return /^(?:(?:evden|derse|okula|(?:derse|okula|otobuse) yetismek icin) )?(?:ne zaman|kacta|saat kacta) (?:cikmaliyim|cikayim|cikmam (?:lazim|gerek(?:iyor)?))[?.!]*$/.test(s)
    || /^cikis saatim (?:ne|kac)[?.!]*$/.test(s) ? "" : null;
}

export async function cmdCikis(args, ctx) {
  const words = String(args ?? "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const first = plain(words[0] ?? "");
  const cfg = await loadCikis(ctx.kv);
  const save = async (text) => { await ctx.kv.put(CIKIS_KEY, JSON.stringify(cfg)); return text; };

  if (["yardim", "help"].includes(first)) return CIKIS_HELP;
  if (["ayar", "ayarlar"].includes(first)) return settingsText(cfg);
  if (["kapat", "kapa"].includes(first)) { cfg.acik = false; return save("🚌 Otomatik çıkış uyarısı kapandı. <code>/cikis</code> ile yine sorabilirsin."); }
  if (["ac", "aç"].includes(first)) { cfg.acik = true; return save("🚌 Otomatik çıkış uyarısı açık."); }
  if (first === "durak") {
    const word = words.slice(1).join(" ");
    if (!word) return "Hangi durak? Örnek: <code>/cikis durak 1234</code>";
    if (/^\d{1,6}$/.test(word)) {
      cfg.durak = String(Number(word));
      delete cfg.durakAd;
    } else {
      const stop = findStop(await loadStops(ctx.kv), word);
      if (!stop) return `"${esc(word)}" adında kayıtlı durak yok. Durak numarasını yaz ya da önce <code>/otobus ekle</code> ile kaydet.`;
      cfg.durak = stop.id;
      cfg.durakAd = stop.label;
    }
    return save("🚌 Durak kaydedildi.");
  }
  if (["hat", "hatlar"].includes(first)) {
    const codes = words.slice(1).map((w) => plain(w));
    if (!codes.length || !codes.every((c) => LINE_CODE.test(c))) return "Hangi hatlar? Örnek: <code>/cikis hat 12 34</code>";
    cfg.hatlar = [...new Set(codes)].map((c) => c.toUpperCase());
    return save("🚌 Hatlar kaydedildi.");
  }
  if (MINUTE_FIELDS[first]) {
    const [lo, hi] = MINUTE_FIELDS[first];
    const n = Number(words[1]);
    if (!/^\d{1,3}$/.test(words[1] ?? "") || n < lo || n > hi) return `Kaç dakika? ${lo}-${hi} arası bir sayı yaz. Örnek: <code>/cikis ${first} 5</code>`;
    cfg[first === "yuru" ? "yurume" : first] = n;
    return save("🚌 Kaydedildi.");
  }
  if (first) return CIKIS_HELP;

  const lack = missing(cfg);
  if (lack.length) return `🚌 Önce şunları ayarla: ${lack.map((x) => `<code>/cikis ${x}</code>`).join(", ")}.\n\n${CIKIS_HELP}`;
  const event = (await eventsToday(ctx, ctx.world ?? worldReader(ctx))).all.find((e) => e.startMs > ctx.now);
  if (!event) return "🚌 Bugün başka dersin ya da fitness randevun yok.";
  let arrivals;
  try {
    arrivals = await fetchArrivals(ctx, cfg.durak);
  } catch (err) {
    console.error("çıkış: gelişler okunamadı", err?.message);
    return "Kayseri Ulaşım'a şu an ulaşamadım, birazdan yeniden dener misin?";
  }
  // Otomatik uyarıyla aynı hesap: yağış payı elle sorulan /cikis'e de uygulanır
  const rain = await rainPad(ctx.kv, ctx.now, event.startMs);
  return planText(plan(cfg, event, arrivals, ctx.now, rain.dk), event, ctx.now, rain);
}
