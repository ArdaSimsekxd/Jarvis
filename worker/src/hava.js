// Hava durumu: Kayseri için Open-Meteo'nun ücretsiz, anahtarsız tahmini (saatlik, 7 gün). Yapay zekâ kullanılmaz.
// Jarvis kendiliğinden yalnızca önemli bir durum olunca yazar: kar, buzlanma, dondurucu yağmur, kuvvetli yağmur,
// fırtına, kuvvetli rüzgâr ve -10°C altı. Sabah sessiz saatler biter bitmez bugün için, akşam önizlemesi saatinde yarın için.
import { EVENING_HOUR, QUIET_UNTIL, WEEKDAYS, dateKey, esc, fmtDate, parseDay, trParts, trToMs } from "./logic.js";
import { lessonsFor } from "./panel.js";

export const PLACE = { name: "Kayseri", lat: 38.72, lon: 35.49 };
export const WEATHER_KEY = "hava:uyari";   // en son gönderilen uyarı turu: "2026-12-05:sabah" ya da "2026-12-05:aksam"
export const WEATHER_DAY_KEY = "hava:gun"; // { at, gunler: { "2026-12-05": [{ h, tur }] } }: bugünün ve yarının yağışlı saatleri
export const RAIN_PAD = { yagmur: 10, kar: 15, kaygan: 15 };   // çıkış uyarısında yağışa göre ek dakika
export const RAIN_PAD_MAX = Math.max(...Object.values(RAIN_PAD));
export const WET_HOUR_MM = 0.5;            // bir saatte bu kadar yağmur "yağışlı saat" sayılır (çisenti sayılmaz)
export const ALERT_HOURS = { sabah: QUIET_UNTIL, aksam: EVENING_HOUR };
export const DAY_FROM = 6;                 // bir günün uyarılarına 06:00'dan sonrası girer (gece yarısı yolda değilsin)
const DAY_MS = 24 * 60 * 60 * 1000;

// Uyarı eşikleri
export const LIMITS = {
  snowCm: 0.5,      // gün içinde toplam kar
  heavySnowCm: 5,   // "yoğun kar"
  rainMm: 10,       // gün içinde toplam yağmur
  hourRainMm: 4,    // tek saatte yağmur (sağanak)
  coldC: -10,       // sıcaklık
  gustKmh: 60,      // rüzgâr hamlesi
  wetMm: 0.5,       // buzlanma: 0°C ve altındaki bir saatten önceki 12 saatte en az bu kadar yağış
  wetHours: 12,
};

const SNOW = new Set([71, 73, 75, 77, 85, 86]);
const FREEZING = new Set([56, 57, 66, 67]);
const STORM = new Set([95, 96, 99]);
const HAIL = new Set([96, 99]);
const ROAD = new Set(["kar", "buzlanma", "dondurucu"]);   // yolu etkileyen uyarılar: "erken çık" denir

// WMO hava kodları
const CODE_TEXT = {
  0: "açık", 1: "az bulutlu", 2: "parçalı bulutlu", 3: "kapalı", 45: "sisli", 48: "kırağılı sis",
  51: "hafif çisenti", 53: "çisenti", 55: "yoğun çisenti", 56: "dondurucu çisenti", 57: "yoğun dondurucu çisenti",
  61: "hafif yağmur", 63: "yağmur", 65: "kuvvetli yağmur", 66: "dondurucu yağmur", 67: "kuvvetli dondurucu yağmur",
  71: "hafif kar", 73: "kar", 75: "yoğun kar", 77: "kar taneleri",
  80: "hafif sağanak", 81: "sağanak", 82: "şiddetli sağanak", 85: "kar sağanağı", 86: "yoğun kar sağanağı",
  95: "gök gürültülü sağanak", 96: "dolulu fırtına", 99: "şiddetli dolulu fırtına",
};
export const codeText = (code) => CODE_TEXT[code] ?? "";

const HOURLY = ["temperature_2m", "apparent_temperature", "precipitation", "snowfall", "weather_code", "wind_gusts_10m", "precipitation_probability"];

export function forecastUrl(place = PLACE) {
  const q = new URLSearchParams({
    latitude: String(place.lat), longitude: String(place.lon), timezone: "Europe/Istanbul", past_days: "1", forecast_days: "7",
    current: "temperature_2m,apparent_temperature,weather_code", hourly: HOURLY.join(","),
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Open-Meteo'nun cevabını sadeleştirir: { current: { t, feels, code } | null, hours: [{ day, h, t, feels, mm, snow, code, gust, prob }] }
// Saatler Türkiye saatiyle ve sıralı gelir (dünden başlar: buzlanma için önceki yağış gerekir).
export function parseForecast(data) {
  const h = data?.hourly;
  if (!Array.isArray(h?.time)) throw new Error("hava: saatlik tahmin yok");
  const at = (name, i) => (Array.isArray(h[name]) ? num(h[name][i]) : null);
  const hours = [];
  h.time.forEach((time, i) => {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):/.exec(String(time));
    const t = at("temperature_2m", i);
    if (!m || t === null) return;
    hours.push({
      day: m[1], h: Number(m[2]), t, feels: at("apparent_temperature", i) ?? t,
      mm: at("precipitation", i) ?? 0, snow: at("snowfall", i) ?? 0, code: at("weather_code", i) ?? 0,
      gust: at("wind_gusts_10m", i) ?? 0, prob: at("precipitation_probability", i),
    });
  });
  if (!hours.length) throw new Error("hava: saatlik tahmin boş");
  const c = data.current;
  const current = num(c?.temperature_2m) === null ? null
    : { t: c.temperature_2m, feels: num(c.apparent_temperature) ?? c.temperature_2m, code: num(c.weather_code) ?? 0 };
  return { current, hours };
}

export async function fetchForecast(fetchFn) {
  const res = await fetchFn(forecastUrl(), { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`hava ${res.status}`);
  return parseForecast(await res.json());
}

// ---------- metin parçaları ----------

const two = (n) => String(n).padStart(2, "0");
export const deg = (x) => `${Math.round(x)}°C`;
const amount = (x) => (x < 2 ? x.toFixed(1).replace(".", ",") : String(Math.round(x)));

// Saatleri aralıklara toplar: [14, 15, 17, 18] -> "14:00–19:00 arası" (bir saatlik boşluk aralığı bölmez)
export function hourRange(hours) {
  const list = [...new Set(hours)].sort((a, b) => a - b);
  if (!list.length) return "";
  if (list.length >= 15) return "gün boyu";
  const spans = [];
  for (const h of list) {
    const last = spans[spans.length - 1];
    if (last && h - last[1] <= 2) last[1] = h;
    else spans.push([h, h]);
  }
  return `${spans.slice(0, 3).map(([a, b]) => `${two(a)}:00–${two(b + 1)}:00`).join(", ")} arası`;
}

// ---------- uyarılar ----------

// Buzlanma: 0°C ya da altında, kar yağmıyorken, önceki saatlerde yağış olmuşsa ıslak zemin donar
function isIcy(all, i) {
  const x = all[i];
  if (x.t > 0 || x.snow >= 0.1 || FREEZING.has(x.code)) return false;
  const wet = all.slice(Math.max(0, i - LIMITS.wetHours), i + 1).reduce((s, y) => s + y.mm, 0);
  return wet >= LIMITS.wetMm;
}

// Bir günün önemli hava olayları: [{ kind, text }]. fromHour: o saatten sonrası (bugün için şimdiki saat).
export function weatherAlerts(fc, day, fromHour = DAY_FROM) {
  const all = fc?.hours ?? [];
  const idx = all.map((x, i) => i).filter((i) => all[i].day === day && all[i].h >= fromHour);
  const hours = idx.map((i) => all[i]);
  if (!hours.length) return [];
  const out = [];
  const pick = (test) => hours.filter(test);
  const sum = (list, field) => list.reduce((s, x) => s + x[field], 0);

  const snowy = pick((x) => x.snow >= 0.1);
  const snowCm = sum(snowy, "snow");
  if (snowCm >= LIMITS.snowCm) {
    out.push({ kind: "kar", text: `❄️ <b>${snowCm >= LIMITS.heavySnowCm ? "Yoğun kar" : "Kar"}</b>: ${hourRange(snowy.map((x) => x.h))}, toplam ~${amount(snowCm)} cm` });
  }
  const freezing = pick((x) => FREEZING.has(x.code));
  if (freezing.length) {
    out.push({ kind: "dondurucu", text: `🧊 <b>Dondurucu yağmur</b>: ${hourRange(freezing.map((x) => x.h))}; yollar ve kaldırımlar buz tutar` });
  }
  const icy = idx.filter((i) => isIcy(all, i)).map((i) => all[i]);
  if (icy.length && !freezing.length) {
    out.push({ kind: "buzlanma", text: `⚠️ <b>Buzlanma</b>: ${hourRange(icy.map((x) => x.h))} (en düşük ${deg(Math.min(...icy.map((x) => x.t)))}); yollar ve kaldırımlar kaygan olabilir` });
  }
  const rainy = pick((x) => x.snow < 0.1 && x.mm >= 0.1);
  const rainMm = sum(rainy, "mm");
  if (rainMm >= LIMITS.rainMm || rainy.some((x) => x.mm >= LIMITS.hourRainMm)) {
    const heavy = rainMm >= LIMITS.rainMm ? rainy : rainy.filter((x) => x.mm >= LIMITS.hourRainMm / 2);
    out.push({ kind: "yagmur", text: `🌧 <b>Kuvvetli yağmur</b>: ${hourRange(heavy.map((x) => x.h))}, toplam ~${amount(rainMm)} mm` });
  }
  const storm = pick((x) => STORM.has(x.code));
  if (storm.length) {
    out.push({ kind: "firtina", text: `⛈ <b>Gök gürültülü fırtına</b>: ${hourRange(storm.map((x) => x.h))}${storm.some((x) => HAIL.has(x.code)) ? ", dolu olabilir" : ""}` });
  }
  const windy = pick((x) => x.gust >= LIMITS.gustKmh);
  if (windy.length) {
    out.push({ kind: "ruzgar", text: `💨 <b>Kuvvetli rüzgâr</b>: ${hourRange(windy.map((x) => x.h))}, hamlelerde ${Math.round(Math.max(...windy.map((x) => x.gust)))} km/sa` });
  }
  const cold = pick((x) => x.t <= LIMITS.coldC);
  if (cold.length) {
    out.push({ kind: "soguk", text: `🥶 <b>Çok soğuk</b>: ${hourRange(cold.map((x) => x.h))}, en düşük ${deg(Math.min(...cold.map((x) => x.t)))} (hissedilen ${deg(Math.min(...cold.map((x) => x.feels)))})` });
  }
  return out;
}

export const roadAlert = (alerts) => alerts.some((a) => ROAD.has(a.kind));

// Bir günün kısa özeti: "-4°C / 6°C, parçalı bulutlu; 14:00–17:00 arası hafif yağmur (%70)". Tahmin yoksa null.
export function daySummary(fc, day, fromHour = 0) {
  const hours = (fc?.hours ?? []).filter((x) => x.day === day && x.h >= fromHour);
  if (!hours.length) return null;
  const temps = hours.map((x) => x.t);
  const daytime = hours.filter((x) => x.h >= 7 && x.h <= 20);
  const skyHours = (daytime.length ? daytime : hours).filter((x) => x.code < 51);
  const counts = new Map();
  for (const x of skyHours) {
    const c = x.code >= 45 ? 45 : x.code;
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const sky = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const parts = [`${deg(Math.min(...temps))} / ${deg(Math.max(...temps))}`];
  if (sky) parts.push(codeText(sky[0]));
  let text = parts.join(", ");
  const wet = hours.filter((x) => x.code >= 51);
  if (wet.length) {
    const worst = Math.max(...wet.map((x) => x.code));
    const prob = Math.max(0, ...wet.map((x) => x.prob ?? 0));
    text += `; ${hourRange(wet.map((x) => x.h))} ${codeText(worst)}${prob ? ` (%${prob})` : ""}`;
  }
  return text;
}

export function currentText(current) {
  if (!current) return "";
  const feels = Math.round(current.feels) !== Math.round(current.t) ? ` (hissedilen ${deg(current.feels)})` : "";
  return `Şu an ${deg(current.t)}${feels}, ${codeText(current.code) || "—"}`;
}

const lessonText = (x) => `${x.start} ${esc(x.code)}${x.room ? ` (${esc(x.room)})` : ""}`;

// Kendiliğinden giden uyarı mesajı. slot: "sabah" (bugünün kalanı) ya da "aksam" (yarın). Önemli bir şey yoksa null.
export function alertMessage(fc, { now, schedule }, slot) {
  const dayMs = slot === "aksam" ? now + DAY_MS : now;
  const day = dateKey(dayMs);
  const from = slot === "aksam" ? DAY_FROM : Math.max(DAY_FROM, trParts(now).hh);
  const alerts = weatherAlerts(fc, day, from);
  if (!alerts.length) return null;
  const lines = [slot === "aksam" ? `🌦 <b>Yarın için hava uyarısı</b> (${WEEKDAYS[trParts(dayMs).wd]})` : "🌦 <b>Bugün için hava uyarısı</b>"];
  const summary = daySummary(fc, day, from);
  if (summary) lines.push(`🌡 ${summary}`);
  lines.push(...alerts.map((a) => a.text));
  const first = lessonsFor(schedule, dayMs).find((x) => x.startMs > now);
  if (first) lines.push(`📚 ${slot === "aksam" ? "Yarın ilk ders" : "Sıradaki ders"}: ${lessonText(first)}`);
  if (roadAlert(alerts)) lines.push("Yollar kaygan olabilir; yola her zamankinden erken çık.");
  return lines.join("\n");
}

// ---------- çıkış için yağış özeti ----------

// Bir günün yolu etkileyen saatleri: kar, buzlanma ya da dondurucu yağış "kar"/"kaygan", saatte ≥0,5 mm yağmur "yagmur"
export function wetHours(fc, day) {
  const all = fc?.hours ?? [];
  return all.flatMap((x, i) => {
    if (x.day !== day) return [];
    const tur = x.snow >= 0.1 || SNOW.has(x.code) ? "kar" : FREEZING.has(x.code) || isIcy(all, i) ? "kaygan" : x.mm >= WET_HOUR_MM ? "yagmur" : null;
    return tur ? [{ h: x.h, tur }] : [];
  });
}

// Tahmin alındığında bugünün ve yarının özeti saklanır (çıkış uyarısı ve /cikis okur; tahmin ayrıca istenmez).
// Yazma hatası tahmini kullanan işi durdurmaz.
export async function saveWeatherDay(kv, fc, nowMs) {
  const { y, m, d } = trParts(nowMs), days = [dateKey(nowMs), dateKey(trToMs(y, m, d + 1))];
  const gunler = Object.fromEntries(days.map((day) => [day, wetHours(fc, day)]));
  await kv.put(WEATHER_DAY_KEY, JSON.stringify({ at: nowMs, gunler }), { expirationTtl: 2 * 24 * 60 * 60 }).catch(() => {});
}

// [fromMs, toMs] aralığındaki (Türkiye saatiyle) yağışa göre ek dakika: { dk, tur } ya da { dk: 0 }.
// Özet yoksa, bozuksa ya da o günü içermiyorsa 0: tahmin yokken çıkış hesabı değişmez.
export async function rainPad(kv, fromMs, toMs) {
  let data;
  try { data = JSON.parse((await kv.get(WEATHER_DAY_KEY)) ?? "null"); } catch { return { dk: 0 }; }
  const hours = data?.gunler?.[dateKey(fromMs)];
  if (!Array.isArray(hours)) return { dk: 0 };
  const a = trParts(fromMs).hh, b = dateKey(toMs) === dateKey(fromMs) ? trParts(toMs).hh : 23;
  const hit = hours.filter((x) => x?.h >= a && x.h <= b && RAIN_PAD[x.tur]);
  if (!hit.length) return { dk: 0 };
  const worst = hit.reduce((w, x) => (RAIN_PAD[x.tur] > RAIN_PAD[w.tur] ? x : w));
  return { dk: RAIN_PAD[worst.tur], tur: worst.tur };
}

// Zamanlayıcı (2 dakikada bir): sabah 07:00'de bugün, akşam 21:00'de yarın için bir kez bakar; önemli bir şey varsa yazar.
// Tahmin okunamazsa işaret konmaz, sonraki turda yeniden denenir.
export async function checkWeather(ctx) {
  const hh = trParts(ctx.now).hh;
  const slot = Object.keys(ALERT_HOURS).find((s) => ALERT_HOURS[s] === hh);
  if (!slot) return false;
  const mark = `${dateKey(ctx.now)}:${slot}`;
  if ((await ctx.kv.get(WEATHER_KEY)) === mark) return false;
  const fc = await fetchForecast(ctx.webFetch);
  await saveWeatherDay(ctx.kv, fc, ctx.now);
  await ctx.kv.put(WEATHER_KEY, mark, { expirationTtl: 2 * 24 * 60 * 60 });
  const text = alertMessage(fc, ctx, slot);
  if (!text) return false;
  await ctx.send(text);
  return true;
}

// Uyanınca giden günaydın mesajı bugünün uyarısını zaten içerdiyse sabahki ayrı uyarı gönderilmez.
export async function markMorningSent(kv, nowMs) {
  if (trParts(nowMs).hh <= ALERT_HOURS.sabah) await kv.put(WEATHER_KEY, `${dateKey(nowMs)}:sabah`, { expirationTtl: 2 * 24 * 60 * 60 });
}

// "/hava" komutu: bugün (şu andan sonrası) ya da istenen gün
export async function cmdHava(args, ctx) {
  const dayMs = parseDay(args, ctx.now);
  if (dayMs === null) return "Günü anlayamadım. Örnekler: <code>/hava</code>, <code>/hava yarın</code>, <code>/hava cuma</code>";
  let fc;
  try {
    fc = await fetchForecast(ctx.webFetch);
  } catch (err) {
    console.error("hava durumu okunamadı", err?.message);
    return "Hava durumuna şu an ulaşamadım, birazdan tekrar dener misin?";
  }
  const day = dateKey(dayMs);
  const today = day === dateKey(ctx.now);
  const from = today ? trParts(ctx.now).hh : 0;
  const summary = daySummary(fc, day, from);
  if (!summary || day < dateKey(ctx.now)) return "Bu gün için tahmin yok; bugünden itibaren 7 günü gösterebilirim.";
  const alerts = weatherAlerts(fc, day, today ? from : DAY_FROM);
  return [
    `🌤 <b>${PLACE.name} · ${esc(fmtDate(dayMs))}</b>`,
    ...(today && fc.current ? [currentText(fc.current)] : []),
    `${today ? "Günün kalanı" : "Gün içinde"}: ${summary}`,
    "",
    ...(alerts.length ? ["<b>Dikkat</b>", ...alerts.map((a) => a.text)] : ["Önemli bir hava olayı beklenmiyor."]),
    "",
    "<i>Kaynak: Open-Meteo</i>",
  ].join("\n");
}
