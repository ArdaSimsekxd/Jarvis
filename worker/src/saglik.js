// Kendini deneme: Jarvis'in veri çektiği resmi olmayan siteler habersiz değişiyor (11 Aralık'ta Kayseri Ulaşım durak
// aramasının adresi değişti ve ancak kullanıcı sorunca fark edildi). Günde bir kez her kaynağa küçük bir istek atılır;
// bir kaynak bozulunca ya da düzelince Telegram'a tek mesaj gider (her gün aynı uyarı tekrarlanmaz). Son sonuç /durum'da.
import { fetchArrivals, fetchTimetable, searchStops } from "./bus.js";
import { dateKey, esc, fmtDateTime, trParts } from "./logic.js";
import { fetchPharmacies } from "./pharmacy.js";
import { HEADERS as TRAM_HEADERS, parseTramStops, tramMapUrl } from "./tram.js";

export const SAGLIK_KEY = "saglik";
export const PROBE_AT = { hh: 11, mm: 2 };   // sessiz saatlerin dışında; 10'un katı olmayan dakika (otobüs taraması istek harcamasın)
const PROBE_STOP = "7548";                  // AGÜ önündeki durak
const PROBE_LINE = "250";

// Her deneme ya sorunsuz biter ya da sebebiyle hata atar. Önbellek kapalı: gerçekten siteye gidilir.
export const PROBES = [
  {
    name: "Otobüs durak arama",
    run: async (ctx) => {
      if (!(await searchStops(ctx, PROBE_STOP)).some((s) => s.id === PROBE_STOP)) throw new Error("durak bulunamadı");
    },
  },
  { name: "Otobüs canlı geliş", run: (ctx) => fetchArrivals(ctx, PROBE_STOP) },   // gece boş liste de olabilir; yalnız HTTP hatası sayılır
  {
    name: "Otobüs tarifesi",
    run: async (ctx) => {
      if (!(await fetchTimetable(ctx, PROBE_LINE)).some((d) => d.length)) throw new Error("tarife boş");
    },
  },
  {
    name: "Tramvay durakları",
    run: async (ctx) => {
      const res = await ctx.webFetch(tramMapUrl("T1", 1), { headers: TRAM_HEADERS });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!parseTramStops(await res.json()).length) throw new Error("durak listesi boş");
    },
  },
  {
    name: "Nöbetçi eczane",
    run: async (ctx) => {
      if ((await fetchPharmacies(ctx)).error) throw new Error("hiçbir kaynak okunamadı");
    },
  },
];

const reason = (err) => String(err?.message ?? err ?? "hata").slice(0, 80);

// Bütün denemeler: { ad: null (çalışıyor) | "sebep" }
export async function runProbes(ctx, probes = PROBES) {
  const bare = { ...ctx, cache: null };
  const results = await Promise.all(probes.map((p) => Promise.resolve().then(() => p.run(bare)).then(() => null, reason)));
  return Object.fromEntries(probes.map((p, i) => [p.name, results[i]]));
}

async function loadState(kv) {
  try {
    const s = JSON.parse((await kv.get(SAGLIK_KEY)) ?? "null");
    if (s && typeof s === "object" && s.results) return s;
  } catch { /* bozuk kayıt: ilk çalışma gibi */ }
  return null;
}

// Zamanlanmış görev: günde bir kez dener; durum değiştiyse haber verir
export async function selfCheck(ctx, probes = PROBES) {
  const p = trParts(ctx.now);
  if (p.hh !== PROBE_AT.hh || p.mm % 10 !== PROBE_AT.mm) return null;
  const before = await loadState(ctx.kv);
  if (before?.day === dateKey(ctx.now)) return null;
  const results = await runProbes(ctx, probes);
  const save = () => ctx.kv.put(SAGLIK_KEY, JSON.stringify({ day: dateKey(ctx.now), at: ctx.now, results }));
  const was = before?.results ?? {};
  const broke = Object.entries(results).filter(([n, why]) => why && !was[n]);
  const fixed = Object.entries(was).filter(([n, why]) => why && n in results && !results[n]);
  if (!broke.length && !fixed.length) {
    await save();
    return results;
  }
  const lines = ["🩺 <b>Kendini deneme</b>"];
  for (const [n, why] of broke) lines.push(`⚠️ ${esc(n)} bozuk: ${esc(why)}`);
  for (const [n] of fixed) lines.push(`✅ ${esc(n)} yeniden çalışıyor`);
  if (broke.length) lines.push("", "Site değişmiş olabilir; bu kısma sorulan sorular şimdilik cevapsız kalabilir.");
  // Telegram reddederse eski durumu koru. Aynı saat içindeki bir sonraki tur tekrar dener.
  if (await ctx.send(lines.join("\n")) !== false) await save();
  return results;
}

// /durum'daki satırlar
export async function healthLines(kv) {
  const s = await loadState(kv);
  if (!s) return [`🔎 Siteler henüz denenmedi (her gün ${PROBE_AT.hh}:${String(PROBE_AT.mm).padStart(2, "0")}'de denenir)`];
  const bad = Object.entries(s.results).filter(([, why]) => why);
  const when = fmtDateTime(s.at);
  if (!bad.length) return [`🔎 Siteler: hepsi çalışıyor (son deneme ${when})`];
  return [`🔎 Siteler (son deneme ${when}):`, ...bad.map(([n, why]) => `❌ ${esc(n)}: ${esc(why)}`)];
}
