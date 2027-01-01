// Görevler: son tarihi olan, birden çok adımlı işler ("Cuma'ya kadar EE452 projesi"). /hedef'ten ayrıdır: hedef haftada
// tek, kişisel bir proje ya da alışkanlıktır; görevler aynı anda birkaç tane olabilir, her birinin son günü ve adımları
// vardır. Adımlar elle eklenir (yapay zekâ gerekmez) ya da /gorev planla ile önerilen plandan onayla kaydedilir; günlük
// teslim ve takip sonraki aşamalarda. Kayıt tek KV anahtarında (yedeğe girer) ve yalnız bu komutla yazılır.
import { looseJson } from "./ai.js";
import { DAILY_NEURONS, quotaDay } from "./kota.js";
import { muted } from "./rehber.js";
import { PENDING_KEY, WEEKDAYS, dateKey, esc, parseDay, plain, trParts, trToMs } from "./logic.js";

export const GOREV_KEY = "gorev";      // { next, items: [{ id, hedef, son: "YYYY-AA-GG", bas, adimlar: [{ n, metin, dk?, bitti? }], bitti? }] }
export const MAX_OPEN = 5;             // açık görev sınırı
export const MAX_STEPS = 12;           // görev başına adım
export const KEEP_DONE = 10;           // biten görevlerden saklanan son kayıtlar
export const MAX_TEXT = 100;
const MAX_AHEAD_DAYS = 366;
export const ONERI_PREFIX = "gorev:oneri:";   // + görev id: onay bekleyen plan önerisi (10 dk)
export const PLAN_COUNT_PREFIX = "gorev:plan:"; // + gün: o gün yapılan plan isteği (model çağrısı) sayısı
export const MAX_PLANS = 3;                    // günde en fazla bu kadar plan isteği
export const MAX_PLAN_STEPS = 6;
export const PLAN_DAYS = 14;                   // plan bu kadar günlük boş vakte bakar
const PLAN_QUOTA_SHARE = 0.7;                  // günlük kotanın bu kadarı harcandıysa plan istenmez (inisiyatifle aynı eşik)
const ONERI_TTL = 10 * 60;
const DAY = 24 * 3600 * 1000;

export const GOREV_HELP = [
  "🎯 <b>Görevler</b> (son tarihli, adım adım işler; haftalık kişisel hedef için <code>/hedef</code>)",
  "<code>/gorev ekle EE452 projesi | cuma</code> görev ve son gün (yarın, cuma, 05.01)",
  "<code>/gorev adim 1 Literatür tara | 60 | çarşamba</code> 1. göreve adım; süre (dakika) ve gün isteğe bağlı",
  "<code>/gorev planla 1</code> boş vaktine göre adım önerir; onaylarsan kaydederim (yapay zekâ gerekir)",
  "<code>/gorev hatirlat 1 2 16:00</code> 1. görevin 2. adımı için hatırlatma (gün isteğe bağlı: <code>yarın 16:00</code>)",
  "<code>/gorev kaydir 1 2</code> adımı yarından sonraki ilk boş güne taşır (<code>/gorev kaydir 1 2 perşembe</code> o güne); akşam 19:15'te bugünkü adımları sorarım",
  "<code>/gorev</code> liste · <code>/gorev 1</code> ayrıntı · <code>/gorev tamam 1 2</code> 1. görevin 2. adımı bitti",
  "<code>/gorev bitti 1</code> görevi kapatır · <code>/gorev sil 1</code> kaldırır (onay ister)",
].join("\n");

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const tooLong = (s) => Array.from(s).length > MAX_TEXT;

// strict: okunamaz ya da bozuksa (tek bir görev ya da adım bile) hata fırlatır; dünya modeli bunu "eksik" sayar, komut
// hiçbir şey yazmaz. Yazan her yol strict okur: boş sanılan kayıt üstüne yazmak bütün görevleri silerdi.
// strict değilse (yalnız okuyan sohbet bağlamı) bozuk kayıtlar atlanır, okunamazsa boş döner.
export async function loadTasks(kv, strict = false) {
  try {
    const s = JSON.parse((await kv.get(GOREV_KEY)) ?? "null");
    if (s && Array.isArray(s.items)) {
      const items = s.items.filter((x) => x && Number.isInteger(x.id) && typeof x.hedef === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.son ?? ""))
        .map((x) => ({ ...x, adimlar: Array.isArray(x.adimlar) ? x.adimlar.filter((a) => a && Number.isInteger(a.n) && typeof a.metin === "string") : [] }));
      const dropped = items.length !== s.items.length || items.some((x, i) => x.adimlar.length !== (s.items[i].adimlar ?? []).length);
      if (dropped && strict) throw new Error("görev kaydı bozuk");
      // next hiçbir zaman var olan bir numaranın altına inmez: numaralar yeniden kullanılmaz
      return { next: Math.max(Number(s.next) || 0, Math.max(0, ...items.map((x) => x.id)) + 1), items };
    }
    if (s !== null && strict) throw new Error("görev kaydı bozuk");
  } catch (err) {
    if (strict) throw err;
  }
  return { next: 1, items: [] };
}
const save = (kv, s) => kv.put(GOREV_KEY, JSON.stringify(s));

export const openTasks = (s) => s.items.filter((x) => !x.bitti);
export const READ_FAIL = "Görev kaydını şu an okuyamadım; hiçbir şeyi değiştirmedim. Biraz sonra yeniden dener misin?";
const find = (s, word) => (/^\d+$/.test(word ?? "") ? s.items.find((x) => x.id === Number(word)) : null);

// "05.01" ya da "cuma" -> "YYYY-AA-GG"; bugünden önce ya da bir yıldan uzaksa null
export function deadline(word, nowMs) {
  const p = trParts(nowMs), today = trToMs(p.y, p.m, p.d);
  const ms = parseDay(word, nowMs);
  if (ms == null || ms < today || ms > today + MAX_AHEAD_DAYS * DAY) return null;
  return dateKey(ms);
}

// "26.12", başka yıldaysa "26.12.2027"; bugün ve yarın adıyla
function dayText(key, nowMs) {
  const [y, m, d] = key.split("-").map(Number);
  const left = daysLeft(key, nowMs);
  if (left === 0) return "bugün";
  if (left === 1) return "yarın";
  const short = `${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}`;
  return y === trParts(nowMs).y ? short : `${short}.${y}`;
}

function daysLeft(key, nowMs) {
  const [y, m, d] = key.split("-").map(Number);
  const p = trParts(nowMs);
  return Math.round((trToMs(y, m, d) - trToMs(p.y, p.m, p.d)) / DAY);
}

function headline(x, nowMs) {
  const done = x.adimlar.filter((a) => a.bitti).length, left = daysLeft(x.son, nowMs);
  const when = left < 0 ? `son gün ${dayText(x.son, nowMs)}, süresi geçti` : `son gün ${dayText(x.son, nowMs)}${left > 1 ? ` (${left} gün)` : ""}`;
  const steps = x.adimlar.length ? ` · ${done}/${x.adimlar.length} adım` : " · adım yok";
  return `#${x.id} <b>${esc(x.hedef)}</b> · ${when}${steps}`;
}

// Adım günü: bugün, yarın ya da "Çarşamba 24.12"
function stepDay(key, nowMs) {
  const left = daysLeft(key, nowMs);
  if (left === 0 || left === 1) return dayText(key, nowMs);
  const [y, m, d] = key.split("-").map(Number);
  return `${WEEKDAYS[trParts(trToMs(y, m, d)).wd]} ${dayText(key, nowMs)}`;
}
const stepText = (a, nowMs) => `${esc(a.metin)}${a.dk ? ` · ${a.dk} dk` : ""}${a.gun ? ` · ${stepDay(a.gun, nowMs)}` : ""}`;
const stepLine = (a, nowMs) => `${a.bitti ? "✅" : "▫️"} ${a.n}. ${stepText(a, nowMs)}`;

function listText(s, nowMs) {
  const open = openTasks(s).sort((a, b) => a.son.localeCompare(b.son) || a.id - b.id);
  if (!open.length) return `Açık görev yok.\n${GOREV_HELP}`;
  const lines = open.map((x) => {
    const nextStep = x.adimlar.find((a) => !a.bitti);
    return headline(x, nowMs) + (nextStep ? `\n   Sıradaki: ${esc(nextStep.metin)}` : "");
  });
  return [`🎯 <b>Görevler</b>`, ...lines, `Ayrıntı: <code>/gorev ${open[0].id}</code>`].join("\n");
}

function detailText(x, nowMs) {
  const lines = [headline(x, nowMs)];
  if (x.bitti) lines.push(`Kapandı: ${dayText(x.bitti, nowMs)}`);
  lines.push(...x.adimlar.map((a) => stepLine(a, nowMs)));
  if (!x.bitti && !x.adimlar.length) lines.push(`Adım ekle: <code>/gorev adim ${x.id} İlk adım | 30</code>`);
  return lines.join("\n");
}

export async function cmdGorev(args, ctx) {
  const raw = clean(args);
  const [first0, ...rest] = raw.split(" ");
  const first = plain(first0 ?? "");
  let s;
  try { s = await loadTasks(ctx.kv, true); } catch { return READ_FAIL; }   // boş sanıp üstüne yazmasın
  if (!first) return listText(s, ctx.now);
  if (["yardim", "help", "?"].includes(first)) return GOREV_HELP;
  if (/^\d+$/.test(first) && !rest.length) {
    const x = find(s, first);
    return x ? detailText(x, ctx.now) : `#${first} numaralı görev yok. Liste: <code>/gorev</code>`;
  }

  if (first === "ekle") {
    const [hedef, gun, ...extra] = rest.join(" ").split("|").map(clean);
    if (!hedef || !gun || extra.length) return "Görevi ve son günü ayır: <code>/gorev ekle EE452 projesi | cuma</code>";
    if (tooLong(hedef)) return `Görev en fazla ${MAX_TEXT} karakter olabilir.`;
    const son = deadline(gun, ctx.now);
    if (!son) return "Son günü anlayamadım ya da geçmişte. Örnek: yarın, cuma, 05.01 (en fazla bir yıl sonrası).";
    const open = openTasks(s);
    if (open.length >= MAX_OPEN) return `En fazla ${MAX_OPEN} açık görev olabilir. Önce birini <code>/gorev bitti N</code> ile kapat.`;
    if (open.some((x) => plain(x.hedef) === plain(hedef))) return `<b>${esc(hedef)}</b> zaten açık bir görev.`;
    const item = { id: s.next, hedef, son, bas: dateKey(ctx.now), adimlar: [] };
    s.items.push(item);
    s.next += 1;
    await save(ctx.kv, s);
    return `🎯 #${item.id} <b>${esc(hedef)}</b> · son gün ${dayText(son, ctx.now)}.\nAdımları ekle: <code>/gorev adim ${item.id} İlk adım | 30</code>`
      + (ctx.ai ? `\nPlan önereyim mi? <code>/gorev planla ${item.id}</code>` : "");
  }

  if (first === "adim") {
    const x = find(s, rest[0]);
    if (!x) return "Hangi göreve? <code>/gorev adim 1 Literatür tara | 60</code>";
    if (x.bitti) return "Bu görev kapandı; adım eklenmez.";
    const [metin, sure, gunWord, ...extra] = rest.slice(1).join(" ").split("|").map(clean);
    if (!metin || extra.length) return `Adımı yaz: <code>/gorev adim ${x.id} Literatür tara | 60 | çarşamba</code> (süre ve gün isteğe bağlı)`;
    if (tooLong(metin)) return `Adım en fazla ${MAX_TEXT} karakter olabilir.`;
    let dk = null;
    if (sure) {
      const m = /^(\d{1,3})\s*(?:dk|dakika)?$/i.exec(sure);
      if (!m || +m[1] < 5 || +m[1] > 600) return "Süre 5 ile 600 dakika arasında bir sayı olmalı.";
      dk = +m[1];
    }
    let gun = null;
    if (gunWord) {
      gun = deadline(gunWord, ctx.now);
      if (!gun) return "Adımın gününü anlayamadım ya da geçmişte. Örnek: yarın, çarşamba, 24.12.";
      if (gun > x.son) return `Adımın günü son günden (${dayText(x.son, ctx.now)}) sonra olamaz.`;
    }
    if (x.adimlar.length >= MAX_STEPS) return `Bir görevde en fazla ${MAX_STEPS} adım olabilir.`;
    const step = { n: Math.max(0, ...x.adimlar.map((a) => a.n)) + 1, metin, ...(dk ? { dk } : {}), ...(gun ? { gun } : {}) };
    x.adimlar.push(step);
    await save(ctx.kv, s);
    return `➕ #${x.id} <b>${esc(x.hedef)}</b>\n${stepLine(step, ctx.now)}`;
  }

  if (first === "tamam") {
    const x = find(s, rest[0]);
    const step = x?.adimlar.find((a) => a.n === Number(rest[1]));
    if (!x || !step || rest.length !== 2) return "Hangi adım? <code>/gorev tamam 1 2</code> (görev numarası, adım numarası)";
    if (x.bitti) return "Bu görev zaten kapandı.";
    if (step.bitti) return `${stepLine(step, ctx.now)}\nBu adım zaten bitmiş.`;
    step.bitti = dateKey(ctx.now);
    const gone = await dropStepReminders(ctx, x, [step]);
    await save(ctx.kv, s);
    const left = x.adimlar.filter((a) => !a.bitti);
    return `${stepLine(step, ctx.now)}\n${gone}` + (left.length ? `Sıradaki: ${esc(left[0].metin)}` : `Bütün adımlar bitti. Görevi kapat: <code>/gorev bitti ${x.id}</code>`);
  }

  if (first === "bitti") {
    const x = find(s, rest[0]);
    if (!x || rest.length !== 1) return "Hangi görev? <code>/gorev bitti 1</code>";
    if (x.bitti) return `<b>${esc(x.hedef)}</b> zaten kapandı.`;
    x.bitti = dateKey(ctx.now);
    const gone = await dropStepReminders(ctx, x, x.adimlar);
    // Biten görevlerin yalnız son KEEP_DONE tanesi kalır
    const done = s.items.filter((i) => i.bitti).sort((a, b) => b.bitti.localeCompare(a.bitti) || b.id - a.id).slice(KEEP_DONE);
    s.items = s.items.filter((i) => !done.includes(i));
    await save(ctx.kv, s);
    const open = x.adimlar.filter((a) => !a.bitti).length;
    return `🏁 <b>${esc(x.hedef)}</b> kapandı${open ? ` (${open} adım işaretlenmeden)` : ""}.${gone ? `\n${gone}`.trimEnd() : ""}`;
  }

  if (first === "sil") {
    const x = find(s, rest[0]);
    if (!x || rest.length > 2 || (rest[1] && plain(rest[1]) !== "onayla")) return "Hangi görev? <code>/gorev sil 1</code>";
    if (!rest[1]) return `${headline(x, ctx.now)}\nAdımlarıyla birlikte silinir, geri alınamaz. Onay: <code>/gorev sil ${x.id} onayla</code>`;
    const gone = await dropStepReminders(ctx, x, x.adimlar);
    s.items = s.items.filter((i) => i !== x);
    await save(ctx.kv, s);
    return `🗑 <b>${esc(x.hedef)}</b> görevi silindi.${gone ? `\n${gone}`.trimEnd() : ""}`;
  }

  if (first === "kaydir" || first === "kaydır") {
    const x = find(s, rest[0]);
    const step = x?.adimlar.find((a) => a.n === Number(rest[1]));
    if (!x || !step || rest.length < 2 || rest.length > 3) return "Hangi adım? <code>/gorev kaydir 1 2</code> (görev, adım; gün isteğe bağlı: <code>perşembe</code>)";
    if (x.bitti || step.bitti) return "Bu adım ya da görev bitmiş; kaydırmadım.";
    if (rest[2]) return moveStep(ctx, s, x, step, rest[2]);
    return shiftStep(ctx, s, x, step);
  }

  if (first === "hatirlat" || first === "hatırlat") {
    const x = find(s, rest[0]);
    const step = x?.adimlar.find((a) => a.n === Number(rest[1]));
    if (!x || !step) return "Hangi adım? <code>/gorev hatirlat 1 2 16:00</code> (görev, adım, saat; gün isteğe bağlı: <code>yarın 16:00</code>)";
    if (x.bitti || step.bitti) return "Bu adım ya da görev bitmiş; hatırlatma kurmadım.";
    return remindStep(ctx, s, x, step, rest.slice(2));
  }

  if (first === "planla") {
    const x = find(s, rest[0]);
    if (!x || rest.length > 2 || (rest[1] && plain(rest[1]) !== "onayla")) return "Hangi görev? <code>/gorev planla 1</code>";
    return rest[1] ? acceptPlan(ctx, s, x) : proposePlan(ctx, s, x);
  }

  return `Anlayamadım.\n${GOREV_HELP}`;
}

// ---------- plan önerisi (2. aşama) ----------

export const PLAN_SCHEMA = {
  type: "object",
  properties: {
    adimlar: {
      type: "array",
      items: { type: "object", properties: { metin: { type: "string" }, dk: { type: "integer" }, gun: { type: "string" } }, required: ["metin", "dk", "gun"] },
    },
  },
  required: ["adimlar"],
};

const hhmm = (ms) => { const p = trParts(ms); return `${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`; };
const LINK_OR_COMMAND = /https?:|www\.|(?:^|\s)\/[a-z]/i;

// Modele giden istem: görev, mevcut adımlar, adı görevle eşleşen önbellekteki ödevler ve günlere göre boş saatler.
// Mail ve not içeriği gönderilmez.
export function planPrompt(x, days, homework, nowMs) {
  const codes = (x.hedef.match(/\b[A-ZÇĞİÖŞÜ]{2,4}\s?\d{3}\b/gu) ?? []).map((c) => c.replace(/\s/g, ""));
  const related = (homework ?? []).filter((h) => codes.includes(String(h.course ?? "").replace(/\s/g, "")))
    .slice(0, 5).map((h) => `- ${h.course} ${String(h.name ?? "").slice(0, 80)} (teslim ${dateKey(h.due)} ${hhmm(h.due)})`);
  const free = days.filter((g) => g.dk).map((g) => `- ${g.gun} (${WEEKDAYS[trParts(g.bloklar[0].at).wd]}): ${g.bloklar.map((b) => `${hhmm(b.at)}-${hhmm(b.end)}`).join(", ")} · toplam ${g.dk} dk`);
  const system = [
    "Bir öğrencinin görevini adımlara bölüyorsun. Yalnız JSON yaz: {\"adimlar\": [{\"metin\": \"\", \"dk\": 60, \"gun\": \"YYYY-AA-GG\"}]}.",
    `En fazla ${MAX_PLAN_STEPS} adım; her adım somut, kısa (en fazla 100 karakter), Türkçe; komut, bağlantı ya da açıklama yazma.`,
    "dk 15 ile 240 arasında. gun yalnız aşağıdaki boş günlerden biri olabilir ve bir günün adımları o günün boş süresini aşmasın.",
    "Mevcut adımları tekrar etme; işi son günden önce bitirecek sırayla dağıt.",
  ].join("\n");
  const user = [
    `Görev: ${x.hedef}`,
    `Son gün: ${x.son}; bugün: ${dateKey(nowMs)}`,
    x.adimlar.length ? `Mevcut adımlar:\n${x.adimlar.map((a) => `- ${a.metin}${a.bitti ? " (bitti)" : ""}`).join("\n")}` : "Mevcut adım yok.",
    ...(related.length ? [`İlgili ödevler:\n${related.join("\n")}`] : []),
    `Boş günler:\n${free.join("\n")}`,
  ].join("\n");
  return [{ role: "system", content: system }, { role: "user", content: user }];
}

// Modelin önerisini doğrular (çıktı güvenilmez sayılır). Geçersiz adım atılır; günü dolu adım boşluğu olan sonraki güne
// kayar, yer yoksa atılır. Adım günü bugünden son güne kadar (son gün dahil) ve boş günler listesinde olmalı.
// Dönen: { adimlar: [{ metin, dk, gun }], sigmadi: sığmadığı için atılan adım sayısı }
export function checkPlan(raw, x, days, nowMs) {
  const data = looseJson(raw);
  const list = Array.isArray(data?.adimlar) ? data.adimlar.slice(0, MAX_PLAN_STEPS) : [];
  const left = new Map(days.map((g) => [g.gun, g.dk]));
  const order = days.map((g) => g.gun);
  const seen = new Set(x.adimlar.map((a) => plain(a.metin)));
  const today = dateKey(nowMs), out = [];
  let sigmadi = 0;
  for (const a of list) {
    if (x.adimlar.length + out.length >= MAX_STEPS) break;
    const metin = clean(a?.metin);
    if (!metin || tooLong(metin) || LINK_OR_COMMAND.test(metin) || seen.has(plain(metin))) continue;
    const n = Number(a?.dk);
    if (!Number.isFinite(n)) continue;
    const dk = Math.min(240, Math.max(15, Math.round(n / 5) * 5));
    const gun = String(a?.gun ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(gun) || gun < today || gun > x.son || !left.has(gun)) continue;
    const fit = order.slice(order.indexOf(gun)).find((g) => left.get(g) >= dk);
    if (!fit) { sigmadi += 1; continue; }
    left.set(fit, left.get(fit) - dk);
    seen.add(plain(metin));
    out.push({ metin, dk, gun: fit });
  }
  out.sort((a, b) => a.gun.localeCompare(b.gun));
  return { adimlar: out, sigmadi };
}

async function proposePlan(ctx, s, x) {
  const manual = `Adımları elle ekleyebilirsin: <code>/gorev adim ${x.id} İlk adım | 30</code>`;
  if (x.bitti) return "Bu görev kapandı; plan çıkarmam.";
  if (x.son < dateKey(ctx.now)) return `Son günü geçmiş görev için plan çıkarmam. ${manual}`;
  if (x.adimlar.length >= MAX_STEPS) return `Bu görevde zaten ${MAX_STEPS} adım var.`;
  if (!ctx.ai) return `Plan için yapay zekâ kurulu değil. ${manual}`;
  const use = ctx.quota ? await ctx.quota().catch(() => null) : null;
  if (use?.day === quotaDay(ctx.now) && (use.full || use.n >= DAILY_NEURONS * PLAN_QUOTA_SHARE)) return `Bugünkü yapay zekâ kotası azaldı; plan çıkarmadım. ${manual}`;
  const countKey = PLAN_COUNT_PREFIX + dateKey(ctx.now);
  const count = Number(await ctx.kv.get(countKey)) || 0;
  if (count >= MAX_PLANS) return `Bugün ${MAX_PLANS} plan istedin; yarın yeniden deneyebilirsin. ${manual}`;
  const world = ctx.world ? await ctx.world({ parca: ["hafiza", "fitness", "hatirlatma", "odev"] }) : null;
  const { freeDays } = await import("./dunya.js");   // dunya.js bu dosyayı içe aktarır
  const days = world ? freeDays(world, ctx.schedule, ctx.now, x.son, PLAN_DAYS) : null;
  if (!days) return `Boş vaktini şu an hesaplayamadım (takvim kaynaklarından biri okunamadı). ${manual}`;
  if (!days.some((g) => g.dk)) return `Son güne kadar boş vakit bulamadım. ${manual}`;
  await ctx.kv.put(countKey, String(count + 1), { expirationTtl: 2 * 24 * 3600 });   // yalnız model çağrılınca sayılır
  let raw;
  try {
    raw = await ctx.ai.chat(planPrompt(x, days, world.kaynak?.odev?.items, ctx.now), { schema: PLAN_SCHEMA, maxTokens: 400 });
  } catch {
    return `Plan çıkaramadım (yapay zekâ cevap vermedi). ${manual}`;
  }
  const plan = checkPlan(raw, x, days, ctx.now);
  if (!plan.adimlar.length) return `Plan çıkaramadım. ${manual}`;
  await ctx.kv.put(ONERI_PREFIX + x.id, JSON.stringify({ id: x.id, n: x.adimlar.length, adimlar: plan.adimlar }), { expirationTtl: ONERI_TTL });
  // Başka bir onay bekliyorsa ezilmez: o zaman yalnız komutla kaydedilir
  const asked = (await ctx.kv.get(PENDING_KEY)) == null;
  if (asked) await ctx.kv.put(PENDING_KEY, JSON.stringify({ gorev: { id: x.id } }), { expirationTtl: ONERI_TTL });
  const total = plan.adimlar.reduce((t, a) => t + a.dk, 0);
  return [
    `🗂 <b>${esc(x.hedef)}</b> için plan önerim (son gün ${dayText(x.son, ctx.now)}, toplam ${total} dk):`,
    ...plan.adimlar.map((a, i) => `${i + 1}. ${stepText(a, ctx.now)}`),
    ...(plan.sigmadi ? [`${plan.sigmadi} adım boş vaktine sığmadı; gerekirse elle ekle.`] : []),
    asked ? `Kaydedeyim mi? <b>evet</b> / <b>hayır</b> (ya da <code>/gorev planla ${x.id} onayla</code>)` : `Kaydetmek için: <code>/gorev planla ${x.id} onayla</code>`,
  ].join("\n");
}

async function acceptPlan(ctx, s, x) {
  const raw = await ctx.kv.get(ONERI_PREFIX + x.id);
  let p = null;
  try { p = JSON.parse(raw ?? "null"); } catch { /* bozuk öneri: yok sayılır */ }
  if (!p || !Array.isArray(p.adimlar)) return `Bekleyen plan önerisi yok ya da süresi doldu. Yeniden iste: <code>/gorev planla ${x.id}</code>`;
  await ctx.kv.delete(ONERI_PREFIX + x.id);
  if (x.bitti || x.adimlar.length !== p.n || x.adimlar.length + p.adimlar.length > MAX_STEPS) {
    return `Görev öneriden sonra değişti; planı kaydetmedim. Yeniden iste: <code>/gorev planla ${x.id}</code>`;
  }
  let n = Math.max(0, ...x.adimlar.map((a) => a.n));
  for (const a of p.adimlar) x.adimlar.push({ n: ++n, metin: a.metin, dk: a.dk, gun: a.gun });
  await save(ctx.kv, s);
  await dropPlanQuestion(ctx.kv, x.id);   // komutla onaylandıysa "evet" artık bir şey beklemesin
  return `✅ ${p.adimlar.length} adım kaydedildi.\n${detailText(x, ctx.now)}`;
}

// ---------- günlük teslim (3. aşama) ----------

const DAY_MS = 24 * 3600 * 1000;
const nextDay = (key) => { const [y, m, d] = key.split("-").map(Number); return dateKey(trToMs(y, m, d) + DAY_MS); };
export const DEFAULT_STEP_MIN = 45;   // süresiz adım bu kadar yer tutar
export const stepTitle = (x, a) => `${x.hedef}: ${a.metin}`;

// Bir günün görev adımları (Günüm, /simdi): o güne düşen bitmemiş adımlar; gün bugünse günü geçmiş olanlar da (late);
// günü olmayan sıradaki adım yalnız görevin son günü o gün ya da ertesi günse. Görev başına sıra korunur, son güne göre sıralı.
export function daySteps(tasks, day, today) {
  const out = [];
  for (const x of [...(tasks ?? [])].sort((a, b) => a.son.localeCompare(b.son) || a.id - b.id)) {
    if (x.bitti) continue;
    const open = x.adimlar.filter((a) => !a.bitti);
    for (const a of open) {
      if (a.gun === day) out.push({ task: x, step: a });
      else if (a.gun && day === today && a.gun < today) out.push({ task: x, step: a, late: true });
    }
    const undated = open.find((a) => !a.gun);
    if (undated && (x.son === day || x.son === nextDay(day))) out.push({ task: x, step: undated });
  }
  return out;
}

// Adımları boş bloklara sırayla yerleştirir (adım süresi, yoksa 45 dk sığan ilk blok); reserved: ayrılmış aralıklar
// (Günüm'ün çalışma önerisi). Sığmayanın at'i null. Saf hesap.
export function placeSteps(items, blocks, reserved = []) {
  let free = (blocks ?? []).map((b) => ({ ...b }));
  for (const r of reserved) {
    free = free.flatMap((b) => (r.end <= b.at || r.at >= b.end ? [b]
      : [{ at: b.at, end: r.at }, { at: r.end, end: b.end }].filter((x) => x.end > x.at)));
  }
  return items.map((it) => {
    const need = (it.step.dk ?? DEFAULT_STEP_MIN) * 60000;
    const b = free.find((x) => x.end - x.at >= need);
    if (!b) return { ...it, at: null };
    const at = b.at;
    b.at += need;
    return { ...it, at, end: at + need };
  });
}

// /gorev hatirlat N M [gün] SS:DD: adım için mevcut hatırlatma kaydıyla hatırlatma kurar; aynı saat ve metin varsa
// ikinci kez kurmaz. Adıma kurulan an (hat) yazılır: Günüm aynı adım için yeniden sormaz.
async function remindStep(ctx, s, x, step, words) {
  const usage = `Saat yaz: <code>/gorev hatirlat ${x.id} ${step.n} 16:00</code> (gün isteğe bağlı: <code>yarın 16:00</code>)`;
  const clock = /^(\d{1,2})[:.](\d{2})$/.exec(words.at(-1) ?? "");
  if (!clock || words.length > 2 || +clock[1] > 23 || +clock[2] > 59) return usage;
  const dayKey = words.length === 2 ? deadline(words[0], ctx.now) : dateKey(ctx.now);
  if (!dayKey) return "Günü anlayamadım ya da geçmişte. Örnek: yarın 16:00, cuma 10:00.";
  const [y, m, d] = dayKey.split("-").map(Number);
  const at = trToMs(y, m, d, +clock[1], +clock[2]);
  if (at <= ctx.now) return "Bu saat geçti. İleri bir saat yazar mısın?";
  if (!ctx.reminders) return "Hatırlatma kaydına şu an ulaşamıyorum.";
  const text = `🎯 ${stepTitle(x, step)}`;
  const when = `<b>${dayText(dayKey, ctx.now)} ${clock[1].padStart(2, "0")}:${clock[2]}</b>`;
  const list = await ctx.reminders.pending(ctx.kv);
  const same = (t) => plain(t).replace(/\s+/g, " ").trim();
  const exists = list.some((r) => r.at === at && same(r.text) === same(text));
  if (!exists) {
    if (list.length >= (ctx.reminders.max ?? 100)) return "Bekleyen hatırlatma sınırı dolu. Önce /hatirlatmalar ile bakıp birkaçını sil.";
    await ctx.reminders.add(at, text, stepRef(x, step));
  }
  // Saat değiştiyse adımın eski hatırlatması kalkar (yenisi kurulduktan sonra: kurulamazsa eskisi durur)
  const gone = step.hat && step.hat !== at ? await dropStepReminders(ctx, x, [step], at) : "";
  step.hat = at;
  await save(ctx.kv, s);
  return (exists ? `✅ ${when} için bu hatırlatma zaten kurulu:\n${esc(text)}` : `✅ Tamam, ${when} için hatırlatacağım:\n${esc(text)}`) + (gone ? `\n${gone}`.trimEnd() : "");
}

// ---------- takip, kaydırma ve temizlik (4. aşama) ----------

// Adım hatırlatmasının bağı (hatırlatmanın ev alanı): not numaralarıyla (sayı) karışmaz
export const stepRef = (x, a) => `gorev:${x.id}:${a.n}`;

// Adımlara kurulmuş, zamanı gelmemiş hatırlatmaları siler (bitti, sil, kaydırma). ev bağıyla, bağı olmayan eski kayıtları
// adımın hat anı ve metniyle bulur. Yalnız hat'ı olan adım varken tek bir liste okunur. Dönen: yanıta eklenecek satır ya da "".
// keepAt: bu andaki hatırlatma kalır (saat değişirken yeni kurulan)
export async function dropStepReminders(ctx, x, steps, keepAt = null) {
  const due = steps.filter((a) => a.hat);
  if (!due.length) return "";
  const future = due.filter((a) => a.hat > ctx.now).map((a) => ({ a, hat: a.hat }));
  for (const a of due) delete a.hat;
  if (!future.length || !ctx.reminders) return "";
  const same = (t) => plain(t).replace(/\s+/g, " ").trim();
  let list = [];
  try { list = await ctx.reminders.pending(ctx.kv); } catch { return "Kurulu hatırlatmaya ulaşamadım; /hatirlatmalar ile bakabilirsin.\n"; }
  const gone = [];
  for (const { a, hat } of future) {
    const text = same(`🎯 ${stepTitle(x, a)}`);
    for (const r of list.filter((r) => r.at !== keepAt && (r.ev === stepRef(x, a) || (r.at === hat && same(r.text) === text)))) {
      await ctx.kv.delete(r.key);
      gone.push(r.at);
    }
  }
  if (!gone.length) return "";
  return `${[...new Set(gone)].sort((p, q) => p - q).map((t) => hhmm(t)).join(", ")} hatırlatmasını da kaldırdım.\n`;
}

// Kalan adım süresi (süresiz adım 45 dk)
export const stepMinutes = (a) => a.dk ?? DEFAULT_STEP_MIN;

// /gorev kaydir N M: adımı yarından (adımın günü ilerideyse o günden sonra) son güne kadar süresinin sığdığı ilk boş güne taşır (o güne verilmiş öteki adımlar
// boş vakitten düşülür); yer yoksa gün değişmez. Yapay zekâ yok. kayma: kaç kez kaydığı (gecikme kuralı okur).
async function shiftStep(ctx, s, x, step) {
  const { freeDays } = await import("./dunya.js");   // dunya.js bu dosyayı içe aktarır
  const world = ctx.world ? await ctx.world({ parca: ["hafiza", "fitness", "hatirlatma", "odev"] }) : null;
  const days = world ? freeDays(world, ctx.schedule, ctx.now, x.son, PLAN_DAYS) : null;
  if (!days) return "Boş vaktini şu an hesaplayamadım; adımın gününü değiştirmedim.";
  const today = dateKey(ctx.now), need = stepMinutes(step);
  const taken = (gun) => s.items.filter((t) => !t.bitti).flatMap((t) => t.adimlar)
    .filter((a) => a !== step && !a.bitti && a.gun === gun).reduce((n, a) => n + stepMinutes(a), 0);
  const after = step.gun && step.gun > today ? step.gun : today;   // ileri günlü adım kendi gününden sonraya kayar
  const target = days.find((g) => g.gun > after && g.dk - taken(g.gun) >= need);
  if (!target) return `${stepLine(step, ctx.now)}\nSon güne (${dayText(x.son, ctx.now)}) kadar bu adıma yetecek boş vakit yok; gününü değiştirmedim.`;
  step.gun = target.gun;
  step.kayma = (step.kayma ?? 0) + 1;
  const gone = await dropStepReminders(ctx, x, [step]);
  await save(ctx.kv, s);
  return `↪️ ${stepLine(step, ctx.now)}\n${gone}`.trimEnd();
}

// /gorev kaydir N M <gün>: adımı söylenen güne alır (bugünden son güne kadar; boş vakit aranmaz, gün kullanıcının).
// İleri bir güne alındıysa kayma sayılır; öne alınması kayma değildir.
async function moveStep(ctx, s, x, step, word) {
  const gun = deadline(word, ctx.now);
  if (!gun) return "Günü anlayamadım ya da geçmişte. Örnek: yarın, perşembe, 24.12.";
  if (gun > x.son) return `Adımın günü son günden (${dayText(x.son, ctx.now)}) sonra olamaz.`;
  if (gun === step.gun) return `${stepLine(step, ctx.now)}\nAdım zaten o günde.`;
  const later = !step.gun || gun > step.gun;
  step.gun = gun;
  if (later) step.kayma = (step.kayma ?? 0) + 1;
  const gone = await dropStepReminders(ctx, x, [step]);
  await save(ctx.kv, s);
  return `↪️ ${stepLine(step, ctx.now)}\n${gone}`.trimEnd();
}

// ---------- 19:15 takip sorusu ----------

export const FOLLOW_FROM = 19 * 60 + 15;       // checkOdeme ve takip 19:00'da sorar: üst üste gelmesin
export const ASKED_PREFIX = "gorev:soruldu:";  // + gün: o gün soruldu (adım yoksa da yazılır)
const FOLLOW_TTL = 4 * 3600;
const FOLLOW_MAX = 3;

// Cron: 19:15'ten sonra günde bir kez, günü bugün olan bitmemiş adımları sorar (en fazla 3). Sessiz saatte, otobüs
// turunda ve susturulmuşken hiçbir şey okunmaz; önce işaret, sonra görev kaydı okunur (KV list yok). Bekleyen başka
// onay yoksa "evet" hepsini bitti işaretler, "hayır" kaydırır; varsa yalnız komut örnekleri yazılır. İşaret gönderim
// başarılı olunca yazılır. Zamanlayıcıda checkOdeme'den sonra çalışır: aynı turda PENDING_KEY için yarışmaz.
export async function checkTaskFollowup(ctx, remember = null) {
  const p = trParts(ctx.now);
  if (p.mm % 10 === 0) return { skipped: "otobüs taraması turu" };
  if (p.hh * 60 + p.mm < FOLLOW_FROM) return { skipped: "saat erken" };   // sessiz saatler (00-07) de bunun içinde
  const day = dateKey(ctx.now), mark = ASKED_PREFIX + day;
  if ((await ctx.kv.get(mark)) != null) return { skipped: "soruldu" };
  if (await muted(ctx).catch(() => true)) return { skipped: "susturuldu" };
  const s = await loadTasks(ctx.kv, true);   // okunamazsa hata: işaret yazılmaz, sonraki tur dener
  // Önce bugünün adımları, sonra günü geçmiş ama görevi hâlâ açık ve son günü gelmemiş olanlar: cevapsız kalan adım ertesi
  // akşam yeniden sorulur, yoksa Günüm'de "geç" diye kalıp bir daha hiç sorulmuyordu
  const steps = openTasks(s).flatMap((x) => x.adimlar.filter((a) => !a.bitti && a.gun && (a.gun === day || (a.gun < day && x.son >= day))).map((a) => [x, a]));
  const refs = [...steps.filter(([, a]) => a.gun === day), ...steps.filter(([, a]) => a.gun < day)].slice(0, FOLLOW_MAX);
  if (!refs.length) {
    await ctx.kv.put(mark, "0", { expirationTtl: 2 * 24 * 3600 });
    return { skipped: "adım yok" };
  }
  const asked = (await ctx.kv.get(PENDING_KEY)) == null;
  const text = [
    refs.some(([, a]) => a.gun < day) ? "🎯 <b>Görev adımları</b>" : "🎯 <b>Bugünkü görev adımları</b>",
    ...refs.map(([x, a], i) => `${i + 1}) ${esc(stepTitle(x, a))}${a.gun < day ? ` · ${a.gun.slice(8)}.${a.gun.slice(5, 7)}'den kaldı` : ""}`),
    asked ? "Bitirdin mi? <b>evet</b> hepsini bitti işaretler, <b>hayır</b> boş vaktine kaydırır." : "Bitirdiklerini işaretle, kalanları kaydır:",
    `Tek tek: <code>/gorev tamam ${refs[0][0].id} ${refs[0][1].n}</code> · <code>/gorev kaydir ${refs[0][0].id} ${refs[0][1].n}</code>`,
  ].join("\n");
  if ((await ctx.send(text)) === false) return { skipped: "gönderilemedi" };
  await Promise.resolve(remember?.(text)).catch(() => {});
  await ctx.kv.put(mark, String(refs.length), { expirationTtl: 2 * 24 * 3600 });
  if (asked) await ctx.kv.put(PENDING_KEY, JSON.stringify({ gorev_takip: { day, refs: refs.map(([x, a]) => [x.id, a.n]) } }), { expirationTtl: FOLLOW_TTL });
  return { sent: refs.length, asked };
}

// "hayır" cevabı: öneriyi siler (resolvePending)
// Bu görevin plan sorusu bekliyorsa siler (başka bir onaya dokunmaz; okunamazsa dokunulmaz)
async function dropPlanQuestion(kv, id) {
  let pending = null;
  try { pending = JSON.parse((await kv.get(PENDING_KEY)) ?? "null"); } catch { /* okunamadı */ }
  if (pending?.gorev?.id === id) await kv.delete(PENDING_KEY);
}

export async function dropPlan(kv, id) {
  await kv.delete(ONERI_PREFIX + id);
  await dropPlanQuestion(kv, id);   // panelde "Vazgeç": sohbette sonradan "evet" eski öneriyi aramasın
  return "Tamam, planı kaydetmedim. Adımları elle ekleyebilir ya da yeniden plan isteyebilirsin.";
}
