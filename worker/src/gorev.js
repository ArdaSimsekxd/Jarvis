// Görevler: son tarihi olan, birden çok adımlı işler ("Cuma'ya kadar EE452 projesi"). /hedef'ten ayrıdır: hedef haftada
// tek, kişisel bir proje ya da alışkanlıktır; görevler aynı anda birkaç tane olabilir, her birinin son günü ve adımları
// vardır. Bu aşamada adımlar elle eklenir (yapay zekâ yok); plan önerisi, günlük teslim ve takip sonraki aşamalarda.
// Kayıt tek KV anahtarında (yedeğe girer) ve yalnız bu komutla yazılır.
import { dateKey, esc, parseDay, plain, trParts, trToMs } from "./logic.js";

export const GOREV_KEY = "gorev";      // { next, items: [{ id, hedef, son: "YYYY-AA-GG", bas, adimlar: [{ n, metin, dk?, bitti? }], bitti? }] }
export const MAX_OPEN = 5;             // açık görev sınırı
export const MAX_STEPS = 12;           // görev başına adım
export const KEEP_DONE = 10;           // biten görevlerden saklanan son kayıtlar
export const MAX_TEXT = 100;
const MAX_AHEAD_DAYS = 366;
const DAY = 24 * 3600 * 1000;

export const GOREV_HELP = [
  "🎯 <b>Görevler</b> (son tarihli, adım adım işler; haftalık kişisel hedef için <code>/hedef</code>)",
  "<code>/gorev ekle EE452 projesi | cuma</code> görev ve son gün (yarın, cuma, 05.01)",
  "<code>/gorev adim 1 Literatür tara | 60</code> 1. göreve adım; süre (dakika) isteğe bağlı",
  "<code>/gorev</code> liste · <code>/gorev 1</code> ayrıntı · <code>/gorev tamam 1 2</code> 1. görevin 2. adımı bitti",
  "<code>/gorev bitti 1</code> görevi kapatır · <code>/gorev sil 1</code> kaldırır (onay ister)",
].join("\n");

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const tooLong = (s) => Array.from(s).length > MAX_TEXT;

export async function loadTasks(kv) {
  try {
    const s = JSON.parse((await kv.get(GOREV_KEY)) ?? "null");
    if (s && Array.isArray(s.items)) {
      const items = s.items.filter((x) => x && Number.isInteger(x.id) && typeof x.hedef === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.son ?? ""))
        .map((x) => ({ ...x, adimlar: Array.isArray(x.adimlar) ? x.adimlar.filter((a) => a && Number.isInteger(a.n) && typeof a.metin === "string") : [] }));
      return { next: Number(s.next) || Math.max(0, ...items.map((x) => x.id)) + 1, items };
    }
  } catch { /* bozuk: boş başla */ }
  return { next: 1, items: [] };
}
const save = (kv, s) => kv.put(GOREV_KEY, JSON.stringify(s));

export const openTasks = (s) => s.items.filter((x) => !x.bitti);
const find = (s, word) => (/^\d+$/.test(word ?? "") ? s.items.find((x) => x.id === Number(word)) : null);

// "05.01" ya da "cuma" -> "YYYY-AA-GG"; bugünden önce ya da bir yıldan uzaksa null
function deadline(word, nowMs) {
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

const stepLine = (a) => `${a.bitti ? "✅" : "▫️"} ${a.n}. ${esc(a.metin)}${a.dk ? ` · ${a.dk} dk` : ""}`;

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
  lines.push(...x.adimlar.map(stepLine));
  if (!x.bitti && !x.adimlar.length) lines.push(`Adım ekle: <code>/gorev adim ${x.id} İlk adım | 30</code>`);
  return lines.join("\n");
}

export async function cmdGorev(args, ctx) {
  const raw = clean(args);
  const [first0, ...rest] = raw.split(" ");
  const first = plain(first0 ?? "");
  const s = await loadTasks(ctx.kv);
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
    return `🎯 #${item.id} <b>${esc(hedef)}</b> · son gün ${dayText(son, ctx.now)}.\nAdımları ekle: <code>/gorev adim ${item.id} İlk adım | 30</code>`;
  }

  if (first === "adim") {
    const x = find(s, rest[0]);
    if (!x) return "Hangi göreve? <code>/gorev adim 1 Literatür tara | 60</code>";
    if (x.bitti) return "Bu görev kapandı; adım eklenmez.";
    const [metin, sure, ...extra] = rest.slice(1).join(" ").split("|").map(clean);
    if (!metin || extra.length) return `Adımı yaz: <code>/gorev adim ${x.id} Literatür tara | 60</code> (süre dakika, isteğe bağlı)`;
    if (tooLong(metin)) return `Adım en fazla ${MAX_TEXT} karakter olabilir.`;
    let dk = null;
    if (sure) {
      const m = /^(\d{1,3})\s*(?:dk|dakika)?$/i.exec(sure);
      if (!m || +m[1] < 5 || +m[1] > 600) return "Süre 5 ile 600 dakika arasında bir sayı olmalı.";
      dk = +m[1];
    }
    if (x.adimlar.length >= MAX_STEPS) return `Bir görevde en fazla ${MAX_STEPS} adım olabilir.`;
    const step = { n: Math.max(0, ...x.adimlar.map((a) => a.n)) + 1, metin, ...(dk ? { dk } : {}) };
    x.adimlar.push(step);
    await save(ctx.kv, s);
    return `➕ #${x.id} <b>${esc(x.hedef)}</b>\n${stepLine(step)}`;
  }

  if (first === "tamam") {
    const x = find(s, rest[0]);
    const step = x?.adimlar.find((a) => a.n === Number(rest[1]));
    if (!x || !step || rest.length !== 2) return "Hangi adım? <code>/gorev tamam 1 2</code> (görev numarası, adım numarası)";
    if (x.bitti) return "Bu görev zaten kapandı.";
    if (step.bitti) return `${stepLine(step)}\nBu adım zaten bitmiş.`;
    step.bitti = dateKey(ctx.now);
    await save(ctx.kv, s);
    const left = x.adimlar.filter((a) => !a.bitti);
    return `${stepLine(step)}\n` + (left.length ? `Sıradaki: ${esc(left[0].metin)}` : `Bütün adımlar bitti. Görevi kapat: <code>/gorev bitti ${x.id}</code>`);
  }

  if (first === "bitti") {
    const x = find(s, rest[0]);
    if (!x || rest.length !== 1) return "Hangi görev? <code>/gorev bitti 1</code>";
    if (x.bitti) return `<b>${esc(x.hedef)}</b> zaten kapandı.`;
    x.bitti = dateKey(ctx.now);
    // Biten görevlerin yalnız son KEEP_DONE tanesi kalır
    const done = s.items.filter((i) => i.bitti).sort((a, b) => b.bitti.localeCompare(a.bitti) || b.id - a.id).slice(KEEP_DONE);
    s.items = s.items.filter((i) => !done.includes(i));
    await save(ctx.kv, s);
    const open = x.adimlar.filter((a) => !a.bitti).length;
    return `🏁 <b>${esc(x.hedef)}</b> kapandı${open ? ` (${open} adım işaretlenmeden)` : ""}.`;
  }

  if (first === "sil") {
    const x = find(s, rest[0]);
    if (!x || rest.length > 2 || (rest[1] && plain(rest[1]) !== "onayla")) return "Hangi görev? <code>/gorev sil 1</code>";
    if (!rest[1]) return `${headline(x, ctx.now)}\nAdımlarıyla birlikte silinir, geri alınamaz. Onay: <code>/gorev sil ${x.id} onayla</code>`;
    s.items = s.items.filter((i) => i !== x);
    await save(ctx.kv, s);
    return `🗑 <b>${esc(x.hedef)}</b> görevi silindi.`;
  }

  return `Anlayamadım.\n${GOREV_HELP}`;
}
