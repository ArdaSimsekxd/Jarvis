// Dünya modeli: Jarvis'in dağınık kaynaklarından tek durum nesnesi. Gölge modda: yalnız /durum dunya okur; Günüm, panel,
// cron ve inisiyatif henüz kendi okumalarını kullanır. Dış ağ isteği (Canvas, hava), KV yazması ve yapay zekâ yok.
import { CAMPUS_HOURS, onCampus } from "./cikis.js";
import { DEVAM_KEY, devamRisks, loadDevam } from "./devam.js";
import { STATE_KEY } from "./fitness.js";
import { MIN, fitnessPart, freeBlocks } from "./gunum.js";
import { BUTCE_KEY, HARCAMA_PREFIX, budgetView, loadBudget, loadMonth, monthKey } from "./harcama.js";
import { LAST_PREFIX } from "./kestirme.js";
import { dateKey, lessonsFor, trParts, trToMs } from "./logic.js";
import { MEMORY_KEY, loadMemory } from "./memory.js";
import { ODEME_KEY, duePayments } from "./odeme.js";
import { daysLeft, examAt, examLabel, upcomingExams } from "./sinav.js";
import { knownHomework } from "./sohbet.js";

const HOUR = 60 * MIN;
export const WINDOW_MS = 48 * HOUR;      // siradaki: bu süre içinde başlayanlar ve şu an sürenler
const EXAM_DAYS = 3;                      // Günüm'ün çalışma bloğunu sınava verdiği süreyle aynı
const TIMED = ["ders programı", "hatırlatmalar", "fitness", "hafıza"];   // biri eksikse boş vakit bilinemez

const keyMs = (day) => { const [y, m, d] = day.split("-").map(Number); return trToMs(y, m, d); };

// Neredesin: önce kestirme (2 saat duran varış anları), yoksa ders programı. İkisi de bir şey demiyorsa tahmin edilmez.
// kestirme:okul:gun kullanılmaz: eve dönüş anı 2 saatte silindiği için akşam yanlışlıkla "okul" derdi.
function placeOf({ school = 0, home = 0 }, events, nowMs) {
  if (school || home) return school > home ? { nerede: "okul", kaynak: "kestirme", at: school } : { nerede: "ev", kaynak: "kestirme", at: home };
  const attended = events.filter((e) => !e.atlandi);
  if (!onCampus(attended, nowMs)) return { nerede: "bilinmiyor", kaynak: null, at: null };
  const recent = attended.filter((e) => e.startMs <= nowMs && e.endMs > nowMs - CAMPUS_HOURS * HOUR);
  return { nerede: "okul", kaynak: "program", at: Math.max(...recent.map((e) => e.startMs)) };
}

// Saf hesap: KV ve ağ yok. girdi readWorld'ün topladıklarıdır; eksik kaynak boş gelir ve adı `eksik`te durur.
export function worldState(girdi, nowMs) {
  const { schedule = {}, notes = [], reminders = [], homework = [], fitness = [], payments = [], budget = null, eksik = [], odevAt = null } = girdi;
  const devam = girdi.devam ?? { courses: {} };
  const { y, m, d } = trParts(nowMs);
  const day = trToMs(y, m, d), today = dateKey(nowMs), until = nowMs + WINDOW_MS;
  const lessons = [0, 1, 2].flatMap((i) => lessonsFor(schedule, trToMs(y, m, d + i)));
  // "Girmedim" denen ders listede kalır (Günüm gibi) ama konum tahminine girmez
  const skipped = (l) => Boolean(devam.courses?.[l.code]?.days?.some((x) => x.day === dateKey(l.startMs)));
  const exams = upcomingExams(notes, nowMs, EXAM_DAYS);

  const siradaki = [
    ...lessons.filter((l) => l.endMs > nowMs).map((l) => ({ tur: "ders", at: l.startMs, end: l.endMs, ad: l.code, yer: l.room, ...(skipped(l) ? { atlandi: true } : {}) })),
    ...fitness.filter((f) => f.endMs > nowMs).map((f) => ({ tur: "fitness", at: f.startMs, end: f.endMs, ad: "Fitness" })),
    ...reminders.filter((r) => r.at >= nowMs).map((r) => ({ tur: "hatirlatma", at: r.at, ad: r.text, key: r.key })),
    ...homework.filter((h) => h.due >= nowMs).map((h) => ({ tur: "teslim", at: h.due, ad: `${h.course} ${h.name}` })),
    ...exams.map((x) => ({ tur: "sinav", at: examAt(x), ad: examLabel(x), id: x.id, ...(x.time ? {} : { tumGun: true }) })),
    ...payments.filter((x) => !x.overdue).map((x) => ({ tur: "odeme", at: keyMs(x.day), ad: x.ad, id: x.id, ay: x.ay, kurus: x.kurus, tumGun: true })),
  ].filter((e) => e.at < until).sort((a, b) => a.at - b.at);

  const late = homework.filter((h) => h.due < nowMs).length;
  const codes = lessons.filter((l) => dateKey(l.startMs) === today).map((l) => l.code);
  const limits = budget ? [...(budget.aylik ? [{ ad: null, pct: budget.pct }] : []),
    ...Object.values(budget.kat).map((k) => ({ ad: k.ad, pct: Math.floor((k.spent * 100) / k.kurus) }))] : [];
  const sinyaller = [
    ...devamRisks(devam, schedule, codes).map((x) => ({ tur: "devamsizlik", kod: x.code, kalan: x.left })),
    ...limits.filter((x) => x.pct >= 80).map((x) => ({ tur: "butce", kategori: x.ad, yuzde: x.pct, seviye: x.pct >= 100 ? 100 : 80 })),
    ...payments.filter((x) => x.overdue).map((x) => ({ tur: "odeme_gecikti", id: x.id, ad: x.ad, ay: x.ay, kurus: x.kurus, gun: x.day })),
    ...(late ? [{ tur: "teslim_gecikti", adet: late }] : []),
    ...exams.map((x) => ({ tur: "sinav_yakin", id: x.id, ad: examLabel(x), kalanGun: daysLeft(x.day, nowMs) })),
  ];

  const busy = siradaki.filter((e) => !e.tumGun);
  return {
    at: nowMs,
    yer: placeOf(girdi, [...lessons.map((l) => ({ ...l, atlandi: skipped(l) })), ...fitness], nowMs),
    siradaki,
    // null: bilinmiyor (boş liste "boş vakit yok" demektir)
    bos: eksik.some((x) => TIMED.includes(x)) ? null : freeBlocks(busy, Math.max(nowMs, day + 8 * HOUR), day + 22 * HOUR),
    sinyaller, eksik, odevAt,
  };
}

// Kaynak adı ve beklenen biçim: yükleyiciler bozuk kaydı sessizce boş saydığı için eksik kaynak burada anlaşılır
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const SHAPES = {
  [MEMORY_KEY]: ["hafıza", (x) => Array.isArray(x?.notes)],
  [STATE_KEY]: ["fitness", (x) => Array.isArray(x?.rules)],
  [DEVAM_KEY]: ["devamsızlık", (x) => isObj(x?.courses)],
  [ODEME_KEY]: ["ödemeler", (x) => Array.isArray(x?.items)],
  [BUTCE_KEY]: ["bütçe", isObj],
};
const MONTH_SHAPE = ["harcama", (x) => Array.isArray(x?.items)];

// Salt okunur KV: her anahtarı bir kez okur, okumaları sayar, okunamayan ya da bozuk kaynağı `bad`e yazar.
// put/delete yok: bu yoldan KV'ye yazılamaz.
function countingKv(kv, cost, bad) {
  const seen = new Map();
  const read = async (key) => {
    const [name, ok] = key.startsWith(HARCAMA_PREFIX) ? MONTH_SHAPE : SHAPES[key] ?? [key.startsWith(LAST_PREFIX) ? "konum" : "hatırlatmalar"];
    cost.get += 1;
    try {
      const value = await kv.get(key);
      if (value != null && ok && !ok(JSON.parse(value))) bad.add(name);
      return value;
    } catch (err) {
      bad.add(name);
      if (err instanceof SyntaxError) return null;
      throw err;
    }
  };
  return {
    get(key) { if (!seen.has(key)) seen.set(key, read(key)); return seen.get(key); },
    list(options) { cost.list += 1; return kv.list(options); },
  };
}

// Kaynakları okur ve worldState'i kurar. Ödev yalnız önbellekten (panel ya da son Canvas okuması); hava bu aşamada yok.
export async function readWorld(ctx) {
  const now = ctx.now, { y, m, d } = trParts(now), day = trToMs(y, m, d);
  const maliyet = { get: 0, list: 0, onbellek: 0 }, bad = new Set();
  const kv = countingKv(ctx.kv, maliyet, bad);
  const cache = ctx.cache ? { get(name) { maliyet.onbellek += 1; return ctx.cache.get(name); } } : null;
  const safe = async (name, make, empty) => {
    try { return await make(); } catch { bad.add(name); return empty; }
  };
  const [reminders, mem, raw, devam, payments, budget, hw, school, home] = await Promise.all([
    safe("hatırlatmalar", () => ctx.reminders.pending(kv), []),
    safe("hafıza", () => loadMemory(kv), { notes: [] }),
    safe("fitness", async () => JSON.parse((await kv.get(STATE_KEY)) ?? "null"), null),
    safe("devamsızlık", () => loadDevam(kv), { courses: {} }),
    safe("ödemeler", () => duePayments(kv, now, 2), []),
    safe("bütçe", async () => {
      const b = await loadBudget(kv);
      if (!b.aylik && !Object.keys(b.kat).length) return null;   // bütçe yoksa harcama ayı okunmaz
      return budgetView(b, await loadMonth(kv, monthKey(now)), monthKey(now), now);
    }, null),
    safe("ödevler", () => (cache ? knownHomework({ cache }) : null), null),
    safe("konum", async () => Number(await kv.get(`${LAST_PREFIX}okul`)) || 0, 0),
    safe("konum", async () => Number(await kv.get(`${LAST_PREFIX}ev`)) || 0, 0),
  ]);
  const fit = fitnessPart(raw, ctx.booked, now, day, 3);
  if (!Object.keys(ctx.schedule ?? {}).length) bad.add("ders programı");
  if (!hw) bad.add("ödevler");
  if (fit.stale) bad.add("fitness");
  return {
    ...worldState({
      schedule: ctx.schedule ?? {}, notes: mem.notes, reminders, homework: hw?.homework ?? [], odevAt: hw?.at ?? null,
      fitness: fit.list, devam, payments, budget, school, home, eksik: [...bad],
    }, now),
    maliyet,
  };
}

const KINDS = { ders: "ders", sinav: "sınav", teslim: "teslim", fitness: "fitness", hatirlatma: "hatırlatma", odeme: "ödeme" };
const SIGNALS = { devamsizlik: "devamsızlık", butce: "bütçe", odeme_gecikti: "geciken ödeme", teslim_gecikti: "geciken teslim", sinav_yakin: "yakın sınav" };
const counts = (list, names) => Object.entries(names).map(([k, ad]) => [list.filter((x) => x.tur === k).length, ad])
  .filter(([n]) => n).map(([n, ad]) => `${n} ${ad}`).join(", ") || "yok";

// /durum dunya: hata ayıklama özeti. Yalnız sayılar ve kaynak adları; ders kodu, metin, tutar ve konumun kendisi yazılmaz.
export async function worldSummary(ctx) {
  const w = await readWorld(ctx), c = w.maliyet;
  return [
    "🌍 <b>Dünya modeli</b> · gölge modda, hiçbir özelliğe bağlı değil",
    `Konum: ${w.yer.kaynak ? `biliniyor (${w.yer.kaynak})` : "bilinmiyor"}`,
    `Sıradaki 48 saat: ${counts(w.siradaki, KINDS)}`,
    `Bugün boş blok: ${w.bos ? w.bos.length : "hesaplanamadı"}`,
    `Sinyaller: ${counts(w.sinyaller, SIGNALS)}`,
    `Eksik kaynak: ${w.eksik.join(", ") || "yok"}`,
    `Okuma: ${c.get} KV get · ${c.list} KV list · ${c.onbellek} önbellek · dış istek yok`,
  ].join("\n");
}
