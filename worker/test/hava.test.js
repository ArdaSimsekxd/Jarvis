import assert from "node:assert/strict";
import { test } from "node:test";
import {
  WEATHER_KEY, alertMessage, checkWeather, cmdHava, daySummary, hourRange, markMorningSent, parseForecast, weatherAlerts,
} from "../src/hava.js";
import { parseSchedule, trToMs } from "../src/logic.js";
import { PLAN_SCHEMA, plannerPrompt, toSteps } from "../src/brain.js";

const two = (n) => String(n).padStart(2, "0");
const DAYS = ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"];   // 05.12.2026 cumartesi
const SCHEDULE = parseSchedule("Cumartesi 10:00-11:45 EE452 F0C04\nPazar 08:00-09:45 PHYS101 B101");

// Open-Meteo biçiminde sahte tahmin. set(day, from, to, values): o günün from..to saatlerini değiştirir.
function raw(edit = () => {}, current = { temperature_2m: 1.2, apparent_temperature: -2.6, weather_code: 2 }) {
  const rows = new Map();
  for (const day of DAYS) {
    for (let h = 0; h < 24; h += 1) {
      rows.set(`${day}T${two(h)}:00`, {
        temperature_2m: 3, apparent_temperature: 0, precipitation: 0, snowfall: 0, weather_code: 2, wind_gusts_10m: 15, precipitation_probability: 0,
      });
    }
  }
  edit((day, from, to, values) => {
    for (let h = from; h <= to; h += 1) Object.assign(rows.get(`${day}T${two(h)}:00`), values);
  });
  const hourly = { time: [...rows.keys()] };
  for (const name of Object.keys(rows.values().next().value)) hourly[name] = [...rows.values()].map((r) => r[name]);
  return { current, hourly };
}
const fc = (edit, current) => parseForecast(raw(edit, current));
const texts = (alerts) => alerts.map((a) => a.text);

test("hava: Open-Meteo cevabı sadeleştirilir, bozuk saat atlanır", () => {
  const data = raw();
  data.hourly.temperature_2m[1] = null;
  const f = parseForecast(data);
  assert.equal(f.hours.length, 4 * 24 - 1);
  assert.deepEqual(f.hours[0], { day: "2026-12-04", h: 0, t: 3, feels: 0, mm: 0, snow: 0, code: 2, gust: 15, prob: 0 });
  assert.deepEqual(f.current, { t: 1.2, feels: -2.6, code: 2 });
  assert.equal(parseForecast({ ...data, current: undefined }).current, null);
  assert.throws(() => parseForecast({}), /saatlik/);
});

test("hava: saatler aralıklara toplanır", () => {
  assert.equal(hourRange([14, 15, 17, 18]), "14:00–19:00 arası");
  assert.equal(hourRange([7, 8, 13]), "07:00–09:00, 13:00–14:00 arası");
  assert.equal(hourRange([23]), "23:00–24:00 arası");
  assert.equal(hourRange([...Array(16).keys()].map((i) => i + 6)), "gün boyu");
  assert.equal(hourRange([]), "");
});

test("hava: sakin günde uyarı yok, özet sıcaklık ve gökyüzünü verir", () => {
  const f = fc((set) => { set("2026-12-05", 0, 6, { temperature_2m: -4 }); set("2026-12-05", 13, 15, { temperature_2m: 6, weather_code: 3 }); });
  assert.deepEqual(weatherAlerts(f, "2026-12-05"), []);
  assert.equal(daySummary(f, "2026-12-05"), "-4°C / 6°C, parçalı bulutlu");
  assert.equal(daySummary(f, "2026-12-05", 7), "3°C / 6°C, parçalı bulutlu");   // sabahın soğuğu geçti
  assert.equal(daySummary(f, "2026-12-20"), null);
});

test("hava: kar uyarısı ve özetteki yağış", () => {
  const f = fc((set) => set("2026-12-05", 14, 18, { snowfall: 0.8, precipitation: 0.6, weather_code: 73, precipitation_probability: 90, temperature_2m: -1 }));
  assert.deepEqual(texts(weatherAlerts(f, "2026-12-05")), ["❄️ <b>Kar</b>: 14:00–19:00 arası, toplam ~4 cm"]);
  assert.equal(daySummary(f, "2026-12-05"), "-1°C / 3°C, parçalı bulutlu; 14:00–19:00 arası kar (%90)");
  const heavy = fc((set) => set("2026-12-05", 8, 12, { snowfall: 1.4, weather_code: 75 }));
  assert.match(texts(weatherAlerts(heavy, "2026-12-05"))[0], /^❄️ <b>Yoğun kar<\/b>: 08:00–13:00 arası, toplam ~7 cm$/);
  const light = fc((set) => set("2026-12-05", 9, 11, { snowfall: 0.4, weather_code: 71 }));
  assert.match(texts(weatherAlerts(light, "2026-12-05"))[0], /toplam ~1,2 cm$/);   // 2 cm altı ondalıkla
  const dust = fc((set) => set("2026-12-05", 9, 10, { snowfall: 0.2, weather_code: 71 }));
  assert.deepEqual(weatherAlerts(dust, "2026-12-05"), []);   // 0,4 cm: önemli sayılmaz
});

test("hava: dünkü yağmurdan sonra sabah donarsa buzlanma uyarısı", () => {
  const f = fc((set) => {
    set("2026-12-04", 20, 23, { precipitation: 0.4, weather_code: 61 });
    set("2026-12-05", 0, 9, { temperature_2m: -3 });
  });
  assert.deepEqual(texts(weatherAlerts(f, "2026-12-05")),
    ["⚠️ <b>Buzlanma</b>: 06:00–10:00 arası (en düşük -3°C); yollar ve kaldırımlar kaygan olabilir"]);
  // Yağış yoksa soğuk tek başına buzlanma sayılmaz
  assert.deepEqual(weatherAlerts(fc((set) => set("2026-12-05", 0, 9, { temperature_2m: -3 })), "2026-12-05"), []);
  // Dondurucu yağmur varsa ayrıca buzlanma yazılmaz
  const freezing = fc((set) => {
    set("2026-12-05", 0, 9, { temperature_2m: -1 });
    set("2026-12-05", 6, 7, { precipitation: 1, weather_code: 66 });
  });
  assert.deepEqual(texts(weatherAlerts(freezing, "2026-12-05")), ["🧊 <b>Dondurucu yağmur</b>: 06:00–08:00 arası; yollar ve kaldırımlar buz tutar"]);
});

test("hava: kuvvetli yağmur, fırtına, rüzgâr ve sert soğuk", () => {
  const rain = fc((set) => set("2026-12-05", 13, 16, { precipitation: 3, weather_code: 63 }));
  assert.deepEqual(texts(weatherAlerts(rain, "2026-12-05")), ["🌧 <b>Kuvvetli yağmur</b>: 13:00–17:00 arası, toplam ~12 mm"]);
  const burst = fc((set) => { set("2026-12-05", 17, 17, { precipitation: 5, weather_code: 82 }); set("2026-12-05", 19, 19, { precipitation: 0.5, weather_code: 61 }); });
  assert.deepEqual(texts(weatherAlerts(burst, "2026-12-05")), ["🌧 <b>Kuvvetli yağmur</b>: 17:00–18:00 arası, toplam ~6 mm"]);
  const rough = fc((set) => {
    set("2026-12-05", 15, 16, { weather_code: 96 });
    set("2026-12-05", 10, 12, { wind_gusts_10m: 75 });
    set("2026-12-05", 6, 8, { temperature_2m: -12, apparent_temperature: -18 });
  });
  assert.deepEqual(texts(weatherAlerts(rough, "2026-12-05")), [
    "⛈ <b>Gök gürültülü fırtına</b>: 15:00–17:00 arası, dolu olabilir",
    "💨 <b>Kuvvetli rüzgâr</b>: 10:00–13:00 arası, hamlelerde 75 km/sa",
    "🥶 <b>Çok soğuk</b>: 06:00–09:00 arası, en düşük -12°C (hissedilen -18°C)",
  ]);
  // Gece yarısından 06:00'ya kadarki saatler ve istenen saatten öncesi sayılmaz
  assert.deepEqual(weatherAlerts(fc((set) => set("2026-12-05", 2, 4, { wind_gusts_10m: 80 })), "2026-12-05"), []);
  assert.deepEqual(weatherAlerts(rough, "2026-12-05", 14).map((a) => a.kind), ["firtina"]);
});

test("hava: akşam uyarısı yarını, ilk dersi ve erken çıkmayı söyler", () => {
  const f = fc((set) => set("2026-12-06", 5, 9, { snowfall: 0.6, precipitation: 0.5, weather_code: 73, temperature_2m: -2 }));
  const now = trToMs(2026, 12, 5, 21, 2);
  assert.equal(alertMessage(f, { now, schedule: SCHEDULE }, "aksam"), [
    "🌦 <b>Yarın için hava uyarısı</b> (Pazar)",
    "🌡 -2°C / 3°C, parçalı bulutlu; 06:00–10:00 arası kar",
    "❄️ <b>Kar</b>: 06:00–10:00 arası, toplam ~2 cm",
    "📚 Yarın ilk ders: 08:00 PHYS101 (B101)",
    "Yollar kaygan olabilir; yola her zamankinden erken çık.",
  ].join("\n"));
  assert.equal(alertMessage(f, { now, schedule: SCHEDULE }, "sabah"), null);   // bugün için bir şey yok
  const today = fc((set) => set("2026-12-05", 15, 16, { wind_gusts_10m: 70 }));
  const msg = alertMessage(today, { now: trToMs(2026, 12, 5, 7, 0), schedule: SCHEDULE }, "sabah");
  assert.match(msg, /^🌦 <b>Bugün için hava uyarısı<\/b>\n🌡 3°C \/ 3°C, parçalı bulutlu\n💨 .*\n📚 Sıradaki ders: 10:00 EE452 \(F0C04\)$/);
});

function weatherCtx(now, data, kv = new Map()) {
  const sent = [], urls = [];
  return {
    now, sent, urls, schedule: SCHEDULE, values: kv,
    kv: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } },
    send: async (t) => { sent.push(t); return true; },
    webFetch: async (url) => {
      urls.push(url);
      if (data instanceof Error) throw data;
      return { ok: true, status: 200, json: async () => data };
    },
  };
}

test("hava: zamanlayıcı yalnızca 07:00 ve 21:00'de, turda bir kez bakar", async () => {
  const stormy = raw((set) => set("2026-12-05", 9, 20, { wind_gusts_10m: 70 }));
  const off = weatherCtx(trToMs(2026, 12, 5, 9, 0), stormy);
  assert.equal(await checkWeather(off), false);
  assert.equal(off.urls.length, 0);   // saati değilken istek atılmaz

  const morning = weatherCtx(trToMs(2026, 12, 5, 7, 4), stormy);
  assert.equal(await checkWeather(morning), true);
  assert.match(morning.urls[0], /latitude=38\.72&longitude=35\.49.*past_days=1/);
  assert.match(morning.sent[0], /Kuvvetli rüzgâr/);
  assert.equal(morning.values.get(WEATHER_KEY), "2026-12-05:sabah");
  assert.equal(await checkWeather({ ...morning, now: trToMs(2026, 12, 5, 7, 30) }), false);   // aynı turda tekrar yok
  assert.equal(morning.sent.length, 1);

  const calm = weatherCtx(trToMs(2026, 12, 5, 21, 0), raw());
  assert.equal(await checkWeather(calm), false);
  assert.equal(calm.sent.length, 0);
  assert.equal(calm.values.get(WEATHER_KEY), "2026-12-05:aksam");   // sakin gün de işaretlenir, saat boyunca yeniden sorulmaz

  const down = weatherCtx(trToMs(2026, 12, 5, 21, 0), new Error("ağ yok"));
  await assert.rejects(checkWeather(down), /ağ yok/);
  assert.equal(down.values.has(WEATHER_KEY), false);   // sonraki turda yeniden dener
});

test("hava: 07:00'den önce uyanınca sabahki ayrı uyarı gönderilmez", async () => {
  const kv = new Map();
  const store = { put: async (k, v) => { kv.set(k, v); } };
  await markMorningSent(store, trToMs(2026, 12, 5, 9, 0));
  assert.equal(kv.size, 0);
  await markMorningSent(store, trToMs(2026, 12, 5, 6, 40));
  const c = weatherCtx(trToMs(2026, 12, 5, 7, 0), raw((set) => set("2026-12-05", 9, 20, { wind_gusts_10m: 70 })), kv);
  assert.equal(await checkWeather(c), false);
  assert.equal(c.urls.length, 0);
});

test("hava: /hava bugün, yarın ve hatalar", async () => {
  const data = raw((set) => set("2026-12-06", 9, 12, { snowfall: 0.5, weather_code: 71, precipitation_probability: 80 }));
  const now = trToMs(2026, 12, 5, 14, 20);
  const today = await cmdHava("", weatherCtx(now, data));
  assert.equal(today, [
    "🌤 <b>Kayseri · Cumartesi, 05.12.2026</b>",
    "Şu an 1°C (hissedilen -3°C), parçalı bulutlu",
    "Günün kalanı: 3°C / 3°C, parçalı bulutlu",
    "",
    "Önemli bir hava olayı beklenmiyor.",
    "",
    "<i>Kaynak: Open-Meteo</i>",
  ].join("\n"));
  const tomorrow = await cmdHava("yarın", weatherCtx(now, data));
  assert.match(tomorrow, /Pazar, 06\.12\.2026<\/b>\nGün içinde: 3°C \/ 3°C, parçalı bulutlu; 09:00–13:00 arası hafif kar \(%80\)\n\n<b>Dikkat<\/b>\n❄️ <b>Kar<\/b>: 09:00–13:00 arası, toplam ~2 cm\n/);
  assert.doesNotMatch(tomorrow, /Şu an/);
  assert.match(await cmdHava("dün", weatherCtx(now, data)), /tahmin yok/);
  assert.match(await cmdHava("25.12", weatherCtx(now, data)), /tahmin yok/);
  assert.match(await cmdHava("bilmem", weatherCtx(now, data)), /Günü anlayamadım/);
  assert.match(await cmdHava("", weatherCtx(now, new Error("ağ yok"))), /ulaşamadım/);
});

test("hava: yapay zekâ \"yarın kar yağacak mı?\" sorusunu /hava'ya, kurulum sorusunu /kestirme'ye çevirir", () => {
  const now = trToMs(2026, 12, 5, 14, 20);
  assert.deepEqual(toSteps([{ ad: "hava", tarih: "2026-12-06" }, { ad: "hava" }], now).map((s) => [s.type, s.read, s.command, s.args]),
    [["run", true, "hava", "06.12.2026"], ["run", true, "hava", "05.12.2026"]]);
  assert.deepEqual(toSteps([{ ad: "kestirme" }], now).map((s) => [s.type, s.command]), [["run", "kestirme"]]);
  const actions = PLAN_SCHEMA.properties.islemler.items.properties.ad.enum;
  assert.ok(actions.includes("hava") && actions.includes("kestirme"));
  assert.match(plannerPrompt(now), /\{"ad":"hava","tarih":"YYYY-AA-GG"\} Kayseri'nin hava durumu/);
});
