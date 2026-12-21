// Harcama defteri: /harcama ile elle girilen harcamalar. Her ay tek KV anahtarı (harcama:YYYY-AA), tutarlar kuruş
// cinsinden tam sayı. Yapay zekâ, cron ya da dış istek yok; KV'ye yalnız komut yazar. Tutarlar loglanmaz.
import { dateKey, esc, pastDay, plain, trParts } from "./logic.js";

export const HARCAMA_PREFIX = "harcama:";   // + "YYYY-AA" -> { next, items: [{ id, day, kurus, cat, note }] }
const MAX_ITEMS = 500;                      // ay başına
const MAX_KURUS = 100000 * 100;             // tek kayıtta en fazla 100.000 TL
export const TTL = 400 * 24 * 3600;
const DOT_DAY = /^(0?[1-9]|[12]\d|3[01])[./](0?[1-9]|1[0-2])([./]\d{4})?$/;   // 5.12, 05/12, 5.12.2026                // bir yıldan eski aylar kendiliğinden silinir

export const monthKey = (ms) => HARCAMA_PREFIX + dateKey(ms).slice(0, 7);

// "85", "85,50", "85.50", "1.250", "1.250,75", "₺85", "85tl" -> kuruş; tutar değilse null.
export function parseAmount(word) {
  const w = String(word ?? "").toLowerCase().replace(/^₺/, "").replace(/(₺|tl)$/, "");
  let m = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(w);   // binlik noktalı
  if (!m) m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(w);
  if (!m) return null;
  const lira = Number(m[1].replace(/\./g, ""));
  const kurus = lira * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
  return Number.isSafeInteger(kurus) ? kurus : null;
}

export function fmtTl(kurus) {
  const lira = Math.floor(kurus / 100), k = kurus % 100;
  return `${String(lira).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${k ? "," + String(k).padStart(2, "0") : ""} TL`;
}

export async function loadMonth(kv, key) {
  try {
    const s = JSON.parse((await kv.get(key)) ?? "null");
    if (s && Array.isArray(s.items)) return { next: Number(s.next) || s.items.length + 1, items: s.items.filter((x) => x && Number.isInteger(x.kurus)) };
  } catch { /* bozuk: boş ay */ }
  return { next: 1, items: [] };
}
const saveMonth = (kv, key, s) => kv.put(key, JSON.stringify(s), { expirationTtl: TTL });

// Kategoriye göre toplam, çoktan aza. Büyük/küçük harf ve Türkçe harf farkı aynı kategori; ilk yazılan biçim gösterilir.
export function byCategory(items) {
  const map = new Map();
  for (const x of items) {
    const k = plain(x.cat);
    const cur = map.get(k) ?? { cat: x.cat, kurus: 0 };
    cur.kurus += x.kurus;
    map.set(k, cur);
  }
  return [...map.values()].sort((a, b) => b.kurus - a.kurus);
}

const sum = (items) => items.reduce((s, x) => s + x.kurus, 0);
const short = (day) => day.slice(8, 10) + "." + day.slice(5, 7);

// /hafta için: pazartesiden bugüne (ya da verilen günlere) toplam ve en çok harcanan kategori. Kayıt yoksa null.
export async function weekSpending(kv, days) {
  const keys = [...new Set(days.map((d) => HARCAMA_PREFIX + d.slice(0, 7)))];
  const months = await Promise.all(keys.map((k) => loadMonth(kv, k)));
  const set = new Set(days);
  const items = months.flatMap((m) => m.items).filter((x) => set.has(x.day));
  if (!items.length) return null;
  const top = byCategory(items)[0];
  return { total: sum(items), top };
}

export const HARCAMA_HELP = [
  "💸 <b>Harcama defteri</b>",
  "<code>/harcama 85 yemek</code> ya da <code>/harcama yemek 85</code> bugüne kaydeder; kalan kelimeler not olur.",
  "Tutar: <code>85</code>, <code>85,50</code>, <code>1.250</code>, <code>₺85</code>, <code>85tl</code>.",
  "Başka gün: <code>/harcama 120 market dun</code> (ya da <code>pazartesi</code>, <code>5.1</code>, <code>2027-01-05</code>).",
  "<code>/harcama</code> bu ayın özeti · <code>/harcama ay gecen</code> ya da <code>/harcama ay 2026-12</code> başka ay",
  "<code>/harcama sil</code> son kaydı, <code>/harcama sil 12</code> bu aydaki 12 numarayı siler.",
].join("\n");

const DAY_WORD = /^(dun|bugun|pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar)$/;
const SPENT = new Set(["harcadim", "odedim", "verdim"]);   // yalnız olumlu geçmiş: "harcamadım" kayıt açmaz
const SOFT = { "ğ": "k", "b": "p", "c": "ç", "d": "t" };

// Yönelme ekli kelimenin kökü: "yemeğe" -> "yemek", "kahveye" -> "kahve", "çaya" -> "çay", "pizza'ya" -> "pizza".
export function dativeStem(word) {
  const w = String(word ?? "").toLocaleLowerCase("tr");
  const quoted = /^(\p{L}{2,30})'y?[ae]$/u.exec(w);
  if (quoted) return quoted[1];   // özel ad: yumuşama yok
  const m = /^(\p{L}+)[ae]$/u.exec(w);
  if (!m) return null;
  let stem = m[1];
  // Ünlüyle biten kök kaynaştırma y'si alır (kahve-ye); "çay, köy" gibi kısa kökte y köke aittir.
  if (/[aeıioöuü]y$/.test(stem) && (stem.length > 3 || stem === "suy")) stem = stem.slice(0, -1);
  else stem = stem.replace(/[ğbcd]$/, (c) => SOFT[c]);
  return stem.length >= 2 && stem.length <= 30 ? stem : null;
}

// "bu ay ne kadar harcadım", "dün markete 320,50 TL ödedim" -> /harcama argümanı; değilse null.
export function harcamaRequest(text) {
  const raw = String(text ?? "").trim().replace(/\s+/g, " ").replace(/^jarvis[, ]+/i, "");
  const s = plain(raw);
  if (/^(?:bu ay(?:ki)? )?(?:ne kadar harcadim|harcamalarim(?:i goster| ne durumda)?)[.!?]*$/.test(s)) return "";
  if (/^gecen ay(?:ki)? (?:ne kadar harcadim|harcamalarim(?:i goster)?)[.!?]*$/.test(s)) return "ay gecen";
  if (raw.includes("?")) return null;   // "45 TL harcadım?" soru, kayıt değil
  const words = raw.replace(/[.!]+$/, "").split(" ");
  if (!SPENT.has(plain(words.pop()))) return null;
  const day = DAY_WORD.test(plain(words[0] ?? "")) ? plain(words.shift()) : "";
  // Tutar para birimiyle yazılmalı: "50 dakika harcadım" kayıt değil.
  let amount = null;
  const i = words.findIndex((w, k) => /^\d[\d.,]*$/.test(w) && /^(?:tl|lira)(?:'?y?i)?$/.test(plain(words[k + 1] ?? "")));
  if (i >= 0) amount = words.splice(i, 2)[0];
  else {
    const j = words.findIndex((w) => /^(?:₺\d[\d.,]*|\d[\d.,]*(?:tl|₺))$/i.test(w));
    if (j >= 0) amount = words.splice(j, 1)[0].replace(/₺|tl$/gi, "");
  }
  if (amount == null || parseAmount(amount) == null) return null;
  const cat = words.length === 2 && plain(words[1]) === "icin" && /^\p{L}{2,30}$/u.test(words[0])
    ? words[0].toLocaleLowerCase("tr")
    : words.length === 1 ? dativeStem(words[0]) : null;
  if (!cat || DAY_WORD.test(plain(cat))) return null;   // gün adı kategori olursa komut onu gün sanar
  return `${day ? day + " " : ""}${amount} ${cat}`;
}

// Ortak kayıt: komut ve panel aynı sınırları kullanır. day: kaydın günü (ms). Dönen: { item, key, s } ya da { error }
export async function addSpending(kv, { kurus, cat, note = "", day }) {
  if (!Number.isInteger(kurus) || kurus <= 0 || kurus > MAX_KURUS) return { error: "Tutar 0'dan büyük ve 100.000 TL'den küçük olmalı." };
  const key = monthKey(day);
  const s = await loadMonth(kv, key);
  if (s.items.length >= MAX_ITEMS) return { error: `Bu ay için ${MAX_ITEMS} kayıt sınırına ulaşıldı.` };
  const item = { id: s.next, day: dateKey(day), kurus, cat: String(cat).slice(0, 30) };
  note = String(note ?? "").trim().slice(0, 80);
  if (note) item.note = note;
  s.items.push(item);
  s.next += 1;
  await saveMonth(kv, key, s);
  return { item, key, s };
}

// Bu aydan bir kaydı siler; id yoksa son kaydı. Dönen: { gone, s } ya da { gone: null }
export async function removeSpending(kv, nowMs, id = null) {
  const key = monthKey(nowMs);
  const s = await loadMonth(kv, key);
  const idx = id == null ? s.items.length - 1 : s.items.findIndex((x) => x.id === id);
  if (idx < 0) return { gone: null, s };
  const [gone] = s.items.splice(idx, 1);
  await saveMonth(kv, key, s);
  return { gone, s };
}

// Panelin Harcama bölümü: bu ayın toplamı, kategori payları ve son 10 kayıt (tek KV get)
export async function monthSummary(kv, nowMs) {
  const key = monthKey(nowMs);
  const s = await loadMonth(kv, key);
  const total = sum(s.items);
  return {
    month: key.slice(HARCAMA_PREFIX.length), total, totalText: fmtTl(total),
    cats: byCategory(s.items).map((c) => ({ cat: c.cat, text: fmtTl(c.kurus), pct: total ? Math.round((c.kurus / total) * 100) : 0 })),
    items: s.items.slice(-10).reverse().map((x) => ({ id: x.id, day: short(x.day), text: fmtTl(x.kurus), cat: x.cat, note: x.note ?? "" })),
  };
}

function summary(key, s) {
  const month = key.slice(HARCAMA_PREFIX.length);
  if (!s.items.length) return `💸 <b>Harcama · ${esc(month)}</b>\nBu ay kayıt yok. Örnek: <code>/harcama 85 yemek</code>`;
  const cats = byCategory(s.items).map((c) => `• ${esc(c.cat)}: ${fmtTl(c.kurus)}`);
  const last = s.items.slice(-5).reverse().map((x) => `#${x.id} ${short(x.day)} · ${fmtTl(x.kurus)} · ${esc(x.cat)}${x.note ? " · " + esc(x.note) : ""}`);
  return [`💸 <b>Harcama · ${esc(month)}</b>`, `Toplam: <b>${fmtTl(sum(s.items))}</b>`, "", ...cats, "", "<i>Son kayıtlar</i>", ...last].join("\n");
}

export async function cmdHarcama(args, ctx) {
  const words = String(args ?? "").trim().split(/\s+/).filter(Boolean);
  const first = plain(words[0] ?? "");
  const thisMonth = monthKey(ctx.now);

  if (!words.length) return summary(thisMonth, await loadMonth(ctx.kv, thisMonth));
  if (["yardim", "help", "?"].includes(first)) return HARCAMA_HELP;

  if (first === "ay") {
    const w = plain(words[1] ?? "");
    const p = trParts(ctx.now);
    let key = null;
    if (w === "gecen") key = HARCAMA_PREFIX + (p.m === 1 ? `${p.y - 1}-12` : `${p.y}-${String(p.m - 1).padStart(2, "0")}`);
    else if (/^\d{4}-\d{2}$/.test(w)) key = HARCAMA_PREFIX + w;
    else if (!w) key = thisMonth;
    if (!key) return "Ayı anlayamadım. Örnek: <code>/harcama ay gecen</code> ya da <code>/harcama ay 2026-12</code>";
    return summary(key, await loadMonth(ctx.kv, key));
  }

  if (first === "sil") {
    if (words[1] && !/^\d+$/.test(words[1])) return "Silmek için kayıt numarası ver: <code>/harcama sil 12</code>";
    const { gone, s } = await removeSpending(ctx.kv, ctx.now, words[1] ? Number(words[1]) : null);
    if (!gone) return words[1] ? `Bu ay #${esc(words[1])} numaralı kayıt yok.` : "Bu ay silinecek kayıt yok.";
    return `🗑 #${gone.id} silindi: ${fmtTl(gone.kurus)} · ${esc(gone.cat)}. Bu ay toplam: ${fmtTl(sum(s.items))}`;
  }

  // Kayıt: tutar başta ya da sonda; tek gün kelimesi (dun, pazartesi, 5.1, 2027-01-05) herhangi bir yerde olabilir.
  // Önce adlı gün ve ISO tarih çıkarılır ("dun 30 simit"). "5.12" hem gün hem tutar olabilir: geri kalanda tutar varsa
  // gündür ("market 120 5.12"), yoksa tutardır ("5.12 simit"). İki noktalı gün varsa tahmin edilmez, sorulur.
  const named = /^(dun|bugun|pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar|\d{4}-\d{2}-\d{2})$/;
  const namedAt = words.findIndex((w) => named.test(plain(w)));
  let left = words.filter((_, i) => i !== namedAt);
  let dayWord = namedAt >= 0 ? words[namedAt] : null;
  const amountIn = (list) => (parseAmount(list[0]) != null ? 0 : parseAmount(list.at(-1)) != null ? list.length - 1 : -1);
  if (!dayWord) {
    const dots = left.flatMap((w, i) => (DOT_DAY.test(w) ? [i] : []));
    if (dots.length > 1) return "Hangisinin tutar, hangisinin gün olduğunu anlayamadım. Örnek: <code>/harcama 120 market 5.12</code>";
    const others = left.filter((_, i) => i !== dots[0]);
    if (dots.length && amountIn(others) >= 0) { dayWord = left[dots[0]]; left = others; }
  }
  const amountAt = amountIn(left);
  if (amountAt < 0) return `Tutarı anlayamadım.\n${HARCAMA_HELP}`;
  const kurus = parseAmount(left[amountAt]);
  if (kurus <= 0 || kurus > MAX_KURUS) return "Tutar 0'dan büyük ve 100.000 TL'den küçük olmalı.";
  const rest = left.filter((_, i) => i !== amountAt);
  let day = null;
  if (dayWord) {
    day = pastDay(dayWord, ctx.now);
    if (day == null) return `Bu günü kaydedemem (ileri bir tarih ya da geçersiz): <b>${esc(dayWord)}</b>`;
  }
  if (!rest.length) return `Kategori yaz: <code>/harcama ${esc(left[amountAt])} yemek</code>`;
  day ??= pastDay("bugun", ctx.now);
  const added = await addSpending(ctx.kv, { kurus, cat: rest[0], note: rest.slice(1).join(" "), day });
  if (added.error) return added.error;
  const { item, key, s } = added, note = item.note ?? "";
  const catTotal = byCategory(s.items).find((c) => plain(c.cat) === plain(item.cat));
  return `✅ #${item.id} ${short(item.day)} · <b>${fmtTl(kurus)}</b> · ${esc(item.cat)}${note ? " · " + esc(note) : ""}\n`
    + `${esc(key.slice(HARCAMA_PREFIX.length))} toplamı: ${fmtTl(sum(s.items))} (${esc(catTotal.cat)}: ${fmtTl(catTotal.kurus)})`;
}
