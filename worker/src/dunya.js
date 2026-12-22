// Dünya modeli: Jarvis'in dağınık kaynaklarından tek durum nesnesi. Gölge modda: yalnız /durum dunya okur; Günüm, panel,
// cron ve inisiyatif henüz kendi okumalarını kullanır. Dış ağ isteği (Canvas, hava), KV yazması ve yapay zekâ yok.
import { DEVAM_KEY, devamRisks, loadDevam } from "./devam.js";
import { STATE_KEY, fitnessBookings, fitnessState, wantedSlots } from "./fitness.js";
import { BUTCE_KEY, HARCAMA_PREFIX, budgetView, loadBudget, loadMonth, monthKey } from "./harcama.js";
import { CAMPUS_HOURS, LAST_PREFIX, dateKey, knownHomework, lessonsFor, onCampus, trParts, trToMs } from "./logic.js";
import { MEMORY_KEY, loadMemory } from "./memory.js";
import { ODEME_KEY, duePayments } from "./odeme.js";
import { daySteps, loadTasks, openTasks } from "./gorev.js";
import { daysLeft, examAt, examLabel, upcomingExams } from "./sinav.js";
import { risks } from "./kurallar.js";

const MIN = 60 * 1000, HOUR = 60 * MIN;
const PAY_DAYS = 7;
const TASK_RISK_DAYS = 3;                // gecikme kuralı son günü bu kadar gün içindeki görevlere bakar                      // panelin Yaklaşanlar penceresi; Günüm kendi gününe süzer
export const WINDOW_MS = 48 * HOUR;      // siradaki: bu süre içinde başlayanlar ve şu an sürenler
const EXAM_DAYS = 3;                      // Günüm'ün çalışma bloğunu sınava verdiği süreyle aynı
const TIMED = ["ders programı", "hatırlatmalar", "fitness", "hafıza"];   // biri eksikse boş vakit bilinemez

// Aralıktaki en az 45 dakikalık bütün boşluklar (events başlangıca göre sıralı). İlk blok studyWindow ile aynı yerde
// başlar. Bitişi bilinmeyen kayıt (sınav, teslim, hatırlatma) orada da burada da 1 dakika sayılır.
export function freeBlocks(events, start, end) {
  const out = [], round = (ms) => Math.ceil(ms / (5 * MIN)) * 5 * MIN;
  let from = round(start);
  for (const e of [...events, { at: end }]) {
    const to = Math.min(e.at, end);
    if (to - from >= 45 * MIN) out.push({ at: from, end: to });
    from = Math.max(from, round(e.end ?? e.at + MIN));
  }
  return out;
}

// Görev planı için çok günlük boş vakit: bugünden son güne kadar (en fazla maxDays gün) her gün 08:00-22:00 arasındaki
// en az 45 dakikalık bloklar; bugün şimdiden başlar. Dolu sayılanlar: dersler (programdan), fitness (sitedeki randevular
// ve haftalık kurallardan çıkan saatler: site yalnız birkaç günü gösterir), saatli hatırlatmalar, sınavlar ve teslimler;
// her birinin önüne ve ardına GAP_MIN ara konur. world readWorld'ün sonucudur (hafıza, fitness, hatırlatma parçalarıyla);
// zamanlı bir kaynak eksikse null (bilinmiyor). Ödevler yalnız world'de varsa (önbellek) sayılır. [{ gun, bloklar, dk }]
export const GAP_MIN = 15;
export function freeDays(world, schedule, nowMs, son, maxDays = 14) {
  if (world?.bos == null) return null;
  const { y, m, d } = trParts(nowMs), k = world.kaynak ?? {};
  const gap = GAP_MIN * MIN, out = [];
  const fit = [...(k.fitness ?? []), ...wantedSlots(k.fitState?.rules ?? [], nowMs, maxDays)];
  const points = [
    ...(k.reminders ?? []).map((r) => r.at),
    ...upcomingExams(k.notes ?? [], nowMs, maxDays).filter((x) => x.time).map(examAt),
    ...(k.odev?.items ?? []).map((h) => h.due),
  ].filter(Number.isFinite);
  for (let i = 0; i < maxDays; i += 1) {
    const dayMs = trToMs(y, m, d + i), gun = dateKey(dayMs);
    if (gun > son) break;
    const end = dayMs + 22 * HOUR;
    const busy = [
      ...lessonsFor(schedule ?? {}, dayMs).map((l) => ({ at: l.startMs, end: l.endMs })),
      ...fit.map((f) => ({ at: f.startMs, end: f.endMs })),
      ...points.map((at) => ({ at, end: at + MIN })),
    ].filter((e) => e.end > dayMs && e.at < end).map((e) => ({ at: e.at - gap, end: e.end + gap })).sort((a, b) => a.at - b.at);
    const bloklar = freeBlocks(busy, Math.max(nowMs, dayMs + 8 * HOUR), end);
    out.push({ gun, bloklar, dk: bloklar.reduce((t, b) => t + (b.end - b.at) / MIN, 0) });
  }
  return out;
}

// Fitness kaydından (ham JSON) günün başından itibaren randevular. stale: liste yok, bozuk ya da 2 saatten eski.
export function fitnessPart(state, booked, now, day, days) {
  const site = state?.site;
  const validList = Array.isArray(site?.list) && site.list.every(x =>
    Number.isFinite(x?.startMs) && Number.isFinite(x.endMs) && x.endMs > x.startMs);
  const stale = Boolean(booked && (!validList || !Number.isFinite(site.at) || site.at > now || now - site.at > 2 * 3600000));
  // Devam eden randevular da görünmeli.
  const list = validList || (!site && Array.isArray(state?.rules) && state.slots) ? fitnessBookings(state, day - 1, days) : [];
  return { list, stale };
}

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
  [STATE_KEY]: ["fitness", isObj],   // site listesi kuralsız da gelebilir (Günüm ile aynı)
  [DEVAM_KEY]: ["devamsızlık", (x) => isObj(x?.courses)],
  [ODEME_KEY]: ["ödemeler", (x) => Array.isArray(x?.items)],
  [BUTCE_KEY]: ["bütçe", isObj],
};
const MONTH_SHAPE = ["harcama", (x) => Array.isArray(x?.items)];

// Salt okunur, okuma sayan KV: her anahtar bir kez okunur. Paylaşılabilir: worldReader bir çağrıdaki bütün dünya
// okumalarına aynısını verir, böylece aynı turda iki kontrolün istediği anahtar bir kez okunur. Sonuç bozukluk bilgisiyle
// saklanır; her okuma (view) bozuk ya da okunamayan kaynağı kendi `bad` kümesine yazar. put/delete yok.
function sharedKv(kv, cost) {
  const seen = new Map();
  const read = async (key) => {
    const [name, ok] = key.startsWith(HARCAMA_PREFIX) ? MONTH_SHAPE : SHAPES[key] ?? [key.startsWith(LAST_PREFIX) ? "konum" : "hatırlatmalar"];
    cost.get += 1;
    try {
      const value = await kv.get(key);
      return { value, bad: value != null && ok && !ok(JSON.parse(value)) ? name : null };
    } catch (err) {
      return err instanceof SyntaxError ? { value: null, bad: name } : { bad: name, error: err };
    }
  };
  return {
    cost,
    view(bad) {
      return {
        async get(key) {
          if (!seen.has(key)) seen.set(key, read(key));
          const r = await seen.get(key);
          if (r.bad) bad.add(r.bad);
          if (r.error) throw r.error;
          return r.value;
        },
        list(options) { cost.list += 1; return kv.list(options); },   // yalnız hatırlatmalar; ayrıca saklanmaz
      };
    },
  };
}

// Okunabilen kaynaklar. Cron kontrolleri yalnız gerekeni ister: hatırlatma istenmezse KV list çağrılmaz (günlük 1.000 list
// bütçesini sendDueReminders kullanıyor), hafıza ve bütçe istenmezse büyük JSON'lar ayrıştırılmaz (10 ms CPU).
export const PARCALAR = ["hatirlatma", "hafiza", "fitness", "devam", "odeme", "butce", "odev", "konum", "gorev"];

// Kaynakları okur ve worldState'i kurar; hava bu aşamada yok. Ödev varsayılan olarak yalnız önbellekten (panel ya da son
// Canvas okuması) gelir: dış ağa çıkılmaz. canvas: true yalnız gerçekten isteyen çağıranlar içindir (Günüm): önbellek
// yoksa homeworkSnapshot Canvas'a gider. Cron ve panel bunu açmamalı. parca: okunacak kaynaklar (PARCALAR; varsayılan
// hepsi). İstenmeyen kaynak boş gelir ve eksik sayılmaz; panel ödevi istemez (Canvas'ı kendi bölümünde okur).
// shared: worldReader'ın paylaşılan KV'si (iç kullanım); verilmezse bu okuma kendi sayacıyla okur.
export async function readWorld(ctx, { canvas = false, parca = PARCALAR } = {}, shared = null) {
  const now = ctx.now, { y, m, d } = trParts(now), day = trToMs(y, m, d);
  const want = new Set(parca), bad = new Set();
  const store = shared ?? sharedKv(ctx.kv, { get: 0, list: 0, onbellek: 0 });
  const maliyet = store.cost, kv = store.view(bad);
  const cache = ctx.cache ? { get(name) { maliyet.onbellek += 1; return ctx.cache.get(name); } } : null;
  const safe = async (part, name, make, empty) => {
    if (!want.has(part)) return empty;
    try { return await make(); } catch { bad.add(name); return empty; }
  };
  const [reminders, mem, raw, devam, payments, budget, hw, school, home, gorevler] = await Promise.all([
    safe("hatirlatma", "hatırlatmalar", () => ctx.reminders.pending(kv), []),
    safe("hafiza", "hafıza", () => loadMemory(kv), { notes: [] }),
    safe("fitness", "fitness", async () => JSON.parse((await kv.get(STATE_KEY)) ?? "null"), null),
    safe("devam", "devamsızlık", () => loadDevam(kv), { courses: {} }),
    safe("odeme", "ödemeler", () => duePayments(kv, now, PAY_DAYS), []),
    safe("butce", "bütçe", async () => {
      const b = await loadBudget(kv);
      if (!b.aylik && !Object.keys(b.kat).length) return null;   // bütçe yoksa harcama ayı okunmaz
      return budgetView(b, await loadMonth(kv, monthKey(now)), monthKey(now), now);
    }, null),
    safe("odev", "ödevler", async () => {
      if (canvas) return ctx.homeworkSnapshot ? ctx.homeworkSnapshot() : { items: await ctx.homework(), missing: 0 };
      const hit = cache ? await knownHomework({ cache }) : null;
      return hit && { items: hit.homework, missing: 0, at: hit.at ?? null };
    }, null),
    safe("konum", "konum", async () => Number(await kv.get(`${LAST_PREFIX}okul`)) || 0, 0),
    safe("konum", "konum", async () => Number(await kv.get(`${LAST_PREFIX}ev`)) || 0, 0),
    safe("gorev", "görevler", async () => openTasks(await loadTasks(kv, true)), []),
  ]);
  const fit = fitnessPart(raw, ctx.booked, now, day, 3);
  if (!Object.keys(ctx.schedule ?? {}).length) bad.add("ders programı");
  if (want.has("odev") && (!Array.isArray(hw?.items) || hw.missing)) bad.add("ödevler");
  const odev = Array.isArray(hw?.items) ? hw : null;
  const near = dateKey(trToMs(y, m, d + 2));   // worldState yalnız 48 saati ister
  if (want.has("fitness") && fit.stale) bad.add("fitness");
  const out = {
    ...worldState({
      schedule: ctx.schedule ?? {}, notes: mem.notes, reminders, homework: odev?.items ?? [], odevAt: odev?.at ?? null,
      fitness: fit.list, devam, payments: payments.filter((x) => x.day <= near), budget, school, home, eksik: [...bad],
    }, now),
    // Ham kaynaklar: her okuyucu kendi penceresini bunlardan süzer (Günüm 1 gün ödeme, 7 gün sınav)
    // fitState: düzenli fitness kaydı (loadState ile aynı), kendi penceresini hesaplayan okuyucular için (panel 7 gün)
    kaynak: { notes: mem.notes, reminders, fitness: fit.list, fitState: fitnessState(raw), devam, payments, odev, butce: budget, gorevler },
    maliyet: { ...maliyet },   // paylaşılan okumada o ana kadarki toplam
  };
  // Son günü 3 gün içindeki açık görevlerin son güne kadarki boş dakikası (gecikme kuralı); boş vakit bilinmiyorsa yok
  const today = dateKey(now);
  out.gorevBos = out.bos == null ? {} : Object.fromEntries(gorevler.filter((x) => x.son >= today && daysLeft(x.son, now) <= TASK_RISK_DAYS)
    .map((x) => [x.id, freeDays(out, ctx.schedule, now, x.son, TASK_RISK_DAYS + 1).reduce((n, g) => n + g.dk, 0)]));
  return out;
}

// Çağrı başına tek okuma: aynı seçenekle ikinci çağrı aynı sonucu bekler, farklı seçenekli çağrılar KV anahtarlarını paylaşır.
// Çağrılar arası saklanmaz. reset(): bir yazmadan sonra (runCommand her komuttan sonra çağırır) sonraki okuma tazedir.
export function worldReader(ctx) {
  let memo, store;
  const reset = () => { memo = new Map(); store = sharedKv(ctx.kv, { get: 0, list: 0, onbellek: 0 }); };
  reset();
  const read = ({ canvas = false, parca = PARCALAR } = {}) => {
    const key = `${canvas}:${[...new Set(parca)].sort().join(",")}`;
    if (!memo.has(key)) memo.set(key, readWorld(ctx, { canvas, parca }, store));
    return memo.get(key);
  };
  return Object.assign(read, { reset });
}

const KINDS = { ders: "ders", sinav: "sınav", teslim: "teslim", fitness: "fitness", hatirlatma: "hatırlatma", odeme: "ödeme" };
const SIGNALS = { devamsizlik: "devamsızlık", butce: "bütçe", odeme_gecikti: "geciken ödeme", teslim_gecikti: "geciken teslim", sinav_yakin: "yakın sınav" };
const RISKS = { devam_son: "devamsızlıkta son hak", sinav_hazirlik: "sınava hazırlık", gorev_gecikme: "görev gecikmesi", odeme_butce: "ödeme ve bütçe" };
const counts = (list, names) => Object.entries(names).map(([k, ad]) => [list.filter((x) => x.tur === k).length, ad])
  .filter(([n]) => n).map(([n, ad]) => `${n} ${ad}`).join(", ") || "yok";

// /durum dunya: hata ayıklama özeti. Yalnız sayılar ve kaynak adları; ders kodu, metin, tutar ve konumun kendisi yazılmaz.
export async function worldSummary(ctx) {
  const w = await readWorld(ctx), c = w.maliyet;
  return [
    "🌍 <b>Dünya modeli</b> · Günüm, panel, inisiyatif, çıkış uyarısı ve yoklama bu ortak okumayı kullanır",
    `Konum: ${w.yer.kaynak ? `biliniyor (${w.yer.kaynak})` : "bilinmiyor"}`,
    `Sıradaki 48 saat: ${counts(w.siradaki, KINDS)}`,
    `Bugün boş blok: ${w.bos ? w.bos.length : "hesaplanamadı"}`,
    `Sinyaller: ${counts(w.sinyaller, SIGNALS)}`,
    `Riskler: ${counts(risks(w, ctx.schedule, ctx.now), RISKS)}`,
    `Görevler: ${w.kaynak.gorevler.length} açık · bugün ${daySteps(w.kaynak.gorevler, dateKey(ctx.now), dateKey(ctx.now)).length} adım`,
    `Eksik kaynak: ${w.eksik.join(", ") || "yok"}`,
    `Okuma: ${c.get} KV get · ${c.list} KV list · ${c.onbellek} önbellek · dış istek yok`,
  ].join("\n");
}
