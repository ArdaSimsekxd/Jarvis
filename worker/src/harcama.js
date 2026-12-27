// Harcama defteri: /harcama ile elle girilen harcamalar. Her ay tek KV anahtarı (harcama:YYYY-AA), tutarlar kuruş
// cinsinden tam sayı. Yapay zekâ, cron ya da dış istek yok; KV'ye yalnız komut ve panel yazar. Tutarlar loglanmaz.
// Bütçe ayrı anahtarda (BUTCE_KEY); %80 / %100 uyarısı kayıt cevabında, bir kez (eşik o ayın kaydında: uyari).
import { ReadFail, dateKey, esc, pastDay, plain, trParts, trToMs } from "./logic.js";
import { unlinkPayment } from "./odeme.js";   // döngülü içe aktarma: yalnız çalışırken kullanılır

export const HARCAMA_PREFIX = "harcama:";   // + "YYYY-AA" -> { next, items: [{ id, day, kurus, cat, note }] }
const MAX_ITEMS = 500;                      // ay başına
export const MAX_KURUS = 100000 * 100;            // tek kayıtta en fazla 100.000 TL
export const TTL = 400 * 24 * 3600;                // bir yıldan eski aylar kendiliğinden silinir
const DOT_DAY = /^(0?[1-9]|[12]\d|3[01])[./](0?[1-9]|1[0-2])([./]\d{4})?$/;   // 5.12, 05/12, 5.12.2026
export const BUTCE_KEY = "butce";   // { aylik?: kuruş, kat?: { <plain kategori>: { ad, kurus } } }; süresiz, yedeğe girer
export const MAX_BUDGET_CATS = 20;
export const CAT_WORD = /^[\p{L}\d]{1,30}$/u;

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

// strict: okuma hatası ya da bozuk kayıt boş ay sayılmaz, hata fırlatılır (ödeme cron'u "harcamada yok" sanıp bildirmesin).
// Kayıt hiç yoksa (null) her iki modda da boş aydır.
export async function loadMonth(kv, key, strict = false) {
  try {
    const s = JSON.parse((await kv.get(key)) ?? "null");
    if (s && Array.isArray(s.items)) {
      const out = { next: Number(s.next) || s.items.length + 1, items: s.items.filter((x) => x && Number.isInteger(x.kurus)) };
      if (s.uyari && typeof s.uyari === "object") out.uyari = s.uyari;
      return out;
    }
    if (strict && s !== null) throw new Error("harcama kaydı bozuk");
  } catch (err) {
    if (strict) throw new ReadFail(err?.message);   // bozuk ya da okunamadı
  }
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
  "<code>/harcama butce 3000</code> aylık bütçe · <code>/harcama butce yemek 1200</code> kategori bütçesi · <code>/harcama butce</code> durum (%80'de ve aşınca kaydın altında uyarırım)",
].join("\n");

const DAY_WORD = /^(dun|bugun|pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar)$/;
const SPENT = new Set(["harcadim", "odedim", "verdim"]);   // yalnız olumlu geçmiş: "harcamadım" kayıt açmaz
const SOFT = { "ğ": "k", "b": "p", "c": "ç", "d": "t" };
// shortcut: ünlü uyumu bunları ayıramaz (fatur+a gibi okunur); yanlış kök çıkan yaygın bir ad olursa buraya eklenir
const NOMINATIVE = new Set(["fatura", "sigorta", "pasta", "çorba", "salata", "kola", "bira", "araba", "dondurma"]);

// Yönelme ekli kelimenin kökü: "yemeğe" -> "yemek", "kahveye" -> "kahve", "çaya" -> "çay", "pizza'ya" -> "pizza".
export function dativeStem(word) {
  const w = String(word ?? "").toLocaleLowerCase("tr");
  const quoted = /^(\p{L}{2,30})'y?[ae]$/u.exec(w);
  if (quoted) return quoted[1];   // özel ad: yumuşama yok
  const m = /^(\p{L}+)([ae])$/u.exec(w);
  if (!m || NOMINATIVE.has(w)) return null;
  let stem = m[1];
  // Ünlü uyumu: son ünlü kalınsa ek -a, inceyse -e olur; "kira", "kahve" yönelme değil ("kir"e, "kahv"a olurdu)
  const last = (/[aeıioöuü](?=[^aeıioöuü]*$)/.exec(stem.replace(/y$/, "")) ?? [])[0];
  if (!last || ("aıou".includes(last) ? "a" : "e") !== m[2]) return null;
  // Ünlüyle biten kök kaynaştırma y'si alır (kahve-ye); "çay, köy" gibi kısa kökte y köke aittir.
  if (/[aeıioöuü]y$/.test(stem) && (stem.length > 3 || stem === "suy")) stem = stem.slice(0, -1);
  else stem = stem.replace(/[ğbcd]$/, (c) => SOFT[c]).replace(/([aeı])g$/, "$1k");   // Türkçe harfsiz "yemege"
  return stem.length >= 2 && stem.length <= 30 ? stem : null;
}

// "bu ay ne kadar harcadım", "dün markete 320,50 TL ödedim" -> /harcama argümanı; değilse null.
// Dönem adı kategori değildir: "ocak bütçesi 5000 olsun" planlayıcıya kalır
const NOT_CAT = /^(?:bu|ay|aylik|haftalik|gunluk|yillik|genel|toplam|gelecek|gecen|ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)$/;
export function harcamaRequest(text) {
  const raw = String(text ?? "").trim().replace(/\s+/g, " ").replace(/^jarvis[, ]+/i, "");
  const s = plain(raw);
  if (/^(?:bu ay(?:ki)? )?(?:ne kadar harcadim|harcamalarim(?:i goster| ne durumda)?)[.!?]*$/.test(s)) return "";
  if (/^gecen ay(?:ki)? (?:ne kadar harcadim|harcamalarim(?:i goster)?)[.!?]*$/.test(s)) return "ay gecen";
  const say = s.replace(/[.!?]+$/, "").replace(/(?: (?:bi baksana|bi bak|ya|artik))+$/, "");
  // "çok mu" yalnız soruda atılır: "yemek bütçesi 2000 olsun çok mu" bütçeyi değiştirmemeli
  const ask = say.replace(/(?: ya)? cok mu(?: acildik)?$/, "");
  if (/^bu ay (?:toplam )?(?:ne kadar|kac (?:tl|lira|para)) (?:harcadim|harcamisim|gitti)$/.test(ask)) return "";
  if (/^gecen ay (?:toplam )?(?:ne kadar|kac (?:tl|lira|para)) (?:harcadim|harcamisim|gitti)$/.test(ask)) return "ay gecen";
  if (/^(?:butcem(?:den)?|bu ayki butcem(?:den)?) (?:ne durumda|ne kadar kaldi|ne kadar)(?: gunde (?:kac lira|ne kadar) harcayabilirim)?$/.test(say)) return "butce";
  if (raw.includes("?")) return null;   // "45 TL harcadım?" soru, kayıt değil
  if (/^(?:en )?son harcama(?:mi|yi) sil(?: yanlis (?:yazdim|yazmistim|girdim|girmistim))?$/.test(say)) return "sil";
  // Bütçe: "bu ayki bütçemi 4500 yap", "yemek bütçesi 1500 olsun", "eğlence bütçesini kaldır"
  const ow = raw.replace(/[.!]+$/, "").split(" ");
  let m = /^(?:bu ayki |aylik )?butce(?:mi|yi|m)? (\d[\d.,]*)(?: ?(?:tl|lira))? (?:yap|olsun)(?: bu ay)?$/.exec(say);
  if (m) return `butce ${m[1]}`;
  m = /^(\p{L}{2,30}) butcesi(?:ni)? (\d[\d.,]*)(?: ?(?:tl|lira))? (?:yap|olsun)(?: bu ay)?$/u.exec(say);
  if (m && !NOT_CAT.test(m[1])) return `butce ${ow[0].toLocaleLowerCase("tr")} ${m[2]}`;
  if (/^(?:aylik )?butce(?:mi|yi) (?:kaldir|sil)$/.test(say)) return "butce sil";
  m = /^(\p{L}{2,30}) butcesini (?:kaldir|sil)$/u.exec(say);
  if (m) return `butce ${m[1] === "aylik" ? "" : ow[0].toLocaleLowerCase("tr") + " "}sil`;
  const words = ow;
  // "yemeğe 145 TL verdim bugün": gün sonda da olabilir (başta gün yoksa)
  if (words.length > 2 && DAY_WORD.test(plain(words.at(-1))) && !DAY_WORD.test(plain(words[0]))) words.unshift(words.pop());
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
    : words.length === 1 ? dativeStem(words[0]) ?? (/^\p{L}{2,30}$/u.test(words[0]) ? words[0].toLocaleLowerCase("tr") : null) : null;   // "5000 TL kira ödedim"
  if (!cat || DAY_WORD.test(plain(cat))) return null;   // gün adı kategori olursa komut onu gün sanar
  return `${day ? day + " " : ""}${amount} ${cat}`;
}

// ---- Bütçe ----
export async function loadBudget(kv, strict = false) {
  const out = { kat: {} };
  try {
    const b = JSON.parse((await kv.get(BUTCE_KEY)) ?? "null");
    if (Number.isInteger(b?.aylik) && b.aylik > 0) out.aylik = b.aylik;
    for (const [k, v] of Object.entries(b?.kat ?? {})) if (Number.isInteger(v?.kurus) && v.kurus > 0) out.kat[k] = { ad: String(v.ad ?? k), kurus: v.kurus };
    if (strict && b !== null && !(b && typeof b === "object" && !Array.isArray(b) && (b.aylik == null || Number.isInteger(b.aylik))
      && (b.kat == null || (typeof b.kat === "object" && Object.values(b.kat).every((v) => Number.isInteger(v?.kurus)))))) throw new Error("bütçe kaydı bozuk");
  } catch (err) {
    if (strict) throw new ReadFail(err?.message);
  }
  return out;
}
const saveBudget = (kv, b) => (b.aylik || Object.keys(b.kat).length ? kv.put(BUTCE_KEY, JSON.stringify(b)) : kv.delete(BUTCE_KEY));
const level = (spent, limit) => (spent >= limit ? 100 : spent * 5 >= limit * 4 ? 80 : 0);

// Bir eşik aşıldıysa uyarı metni (düz yazı; panel textContent ile gösterir). name: "Aylık bütçe" / "yemek bütçesi"
function crossed(name, spent, limit, before) {
  const now = level(spent, limit);
  if (now <= (before ?? 0)) return { now, line: null };
  if (now === 100) return { now, line: spent > limit ? `⛔ ${name} ${fmtTl(spent - limit)} aşıldı.` : `⛔ ${name} doldu.` };
  return { now, line: `⚠️ ${name} %${Math.floor((spent * 100) / limit)} doldu: kalan ${fmtTl(limit - spent)}.` };
}

// Aylık toplamın ve değişen kategorinin eşiğini günceller (s.uyari). Dönen: yeni aşılan eşiklerin uyarıları.
// İşaret her seferinde o anki seviyeye çekilir: silme ya da bütçe artışıyla altına inilirse uyarı yeniden gelebilir.
function settle(s, budget, cat) {
  const marks = { kat: { ...(s.uyari?.kat ?? {}) } }, lines = [];
  if (budget.aylik) {
    const r = crossed("Aylık bütçe", sum(s.items), budget.aylik, s.uyari?.toplam);
    marks.toplam = r.now;
    if (r.line) lines.push(r.line);
  }
  const k = plain(cat), limit = budget.kat[k];
  if (limit) {
    const r = crossed(`${limit.ad} bütçesi`, sum(s.items.filter((x) => plain(x.cat) === k)), limit.kurus, marks.kat[k]);
    marks.kat[k] = r.now;
    if (r.line) lines.push(r.line);
  } else delete marks.kat[k];
  s.uyari = marks;
  return lines;
}

// Ayın kalan günü, bugün dahil
const daysLeft = (nowMs) => { const { y, m, d } = trParts(nowMs); return new Date(Date.UTC(y, m, 0)).getUTCDate() - d + 1; };

// Özet, panel ve /hafta için bütçe durumu; bütçe yoksa null. daily yalnız bu ay ve kalan varken.
// Yalnız bu ay: bütçe tek kayıt ve geçmişi tutulmaz, başka aya bugünkü bütçe uygulanırsa (sonradan değişmiş olabilir)
// "aşıldı" ya da kategori limiti yanlış olur. Geçmiş ayın toplamları bütçesiz gösterilir.
export function budgetView(budget, s, key, nowMs) {
  if (key !== monthKey(nowMs)) return null;
  if (!budget.aylik && !Object.keys(budget.kat).length) return null;
  const out = { kat: {} };
  if (budget.aylik) {
    const total = sum(s.items);
    Object.assign(out, { aylik: budget.aylik, left: budget.aylik - total, pct: Math.floor((total * 100) / budget.aylik) });
    if (out.left > 0) out.daily = Math.floor(out.left / daysLeft(nowMs));
  }
  for (const [k, v] of Object.entries(budget.kat)) out.kat[k] = { ad: v.ad, kurus: v.kurus, spent: sum(s.items.filter((x) => plain(x.cat) === k)) };
  return out;
}

// Bu ayın bütçe görünümünde (budgetView) eşiği geçmiş sınır: önce aylık, yoksa verilen kategorinin. { ne, pct, left } | null.
// Ödeme öncesi uyarılar kullanır (Günüm'ün Dikkat kuralı ve bir gün önceki ödeme hatırlatması); ikisi aynı kuralla konuşur.
export function budgetPressure(view, cat, pct = 90) {
  if (!view) return null;
  if (view.aylik && view.pct >= pct) return { ne: "aylık bütçe", pct: view.pct, left: view.left };
  const k = cat != null ? view.kat?.[plain(cat)] : null;
  const kp = k ? Math.floor((k.spent * 100) / k.kurus) : 0;
  return k && kp >= pct ? { ne: `${k.ad} bütçesi`, pct: kp, left: k.kurus - k.spent } : null;
}

// Eşik cümlesi: "Bu ay aylık bütçe: %92 harcandı (kalan 80 TL)." Yüzdeye ek getirilmez: "%90'ı", "%95'i" sayıya göre değişir
export const pressureText = (x) => `Bu ay ${x.ne}: %${x.pct} harcandı (${x.left > 0 ? `kalan ${fmtTl(x.left)}` : `${fmtTl(-x.left)} aşıldı`}).`;

// "Bütçe 3.000 TL · kalan 450 TL · günlük 64,28 TL" ya da "… · 120 TL aşıldı"; aylık bütçe yoksa null
export function budgetLine(v) {
  if (!v?.aylik) return null;
  const tail = v.left < 0 ? `${fmtTl(-v.left)} aşıldı` : `kalan ${fmtTl(v.left)}${v.daily != null ? ` · günlük ${fmtTl(v.daily)}` : ""}`;
  return `Bütçe ${fmtTl(v.aylik)} · ${tail}`;
}

// /hafta için: bu ayın bütçe satırı (iki KV get); bütçe yoksa null
export async function monthBudgetLine(kv, nowMs) {
  const key = monthKey(nowMs);
  const [budget, s] = await Promise.all([loadBudget(kv), loadMonth(kv, key)]);
  return budgetLine(budgetView(budget, s, key, nowMs));
}

export async function cmdButce(words, ctx) {
  const budget = await loadBudget(ctx.kv, true);
  const [a = "", b = ""] = words;
  if (!a) {
    const key = monthKey(ctx.now);
    const v = budgetView(budget, await loadMonth(ctx.kv, key), key, ctx.now);
    if (!v) return "Bütçe yok. Aylık: <code>/harcama butce 3000</code> · kategori: <code>/harcama butce yemek 1200</code>";
    const cats = Object.values(v.kat).map((c) => `• ${esc(c.ad)}: ${fmtTl(c.spent)} / ${fmtTl(c.kurus)}`);
    return ["🎯 <b>Bütçe · bu ay</b>", esc(budgetLine(v) ?? "Aylık bütçe yok."), ...cats, "", "Kaldırmak: <code>/harcama butce sil</code> ya da <code>/harcama butce yemek sil</code>"].join("\n");
  }
  if (plain(a) === "sil") {
    if (!budget.aylik) return "Aylık bütçe zaten yok.";
    delete budget.aylik;
    await saveBudget(ctx.kv, budget);
    return "🗑 Aylık bütçe kaldırıldı.";
  }
  const amount = parseAmount(a);
  if (amount != null && !b) {
    if (amount <= 0 || amount > MAX_KURUS) return "Bütçe 0'dan büyük ve 100.000 TL'den küçük olmalı.";
    budget.aylik = amount;
    await saveBudget(ctx.kv, budget);
    return `🎯 Aylık bütçe ${fmtTl(amount)}. %80'e gelince ve aşınca kaydın altında söylerim.`;
  }
  if (!CAT_WORD.test(a) || !b || words.length > 2) return "Örnek: <code>/harcama butce 3000</code>, <code>/harcama butce yemek 1200</code>, <code>/harcama butce yemek sil</code>";
  const k = plain(a);
  if (plain(b) === "sil") {
    if (!budget.kat[k]) return `<b>${esc(a)}</b> için bütçe yok.`;
    delete budget.kat[k];
    await saveBudget(ctx.kv, budget);
    return `🗑 <b>${esc(a)}</b> bütçesi kaldırıldı.`;
  }
  const limit = parseAmount(b);
  if (limit == null || limit <= 0 || limit > MAX_KURUS) return "Bütçe tutarını sayı olarak yaz (0'dan büyük, 100.000 TL'den küçük).";
  if (!budget.kat[k] && Object.keys(budget.kat).length >= MAX_BUDGET_CATS) return `En fazla ${MAX_BUDGET_CATS} kategoriye bütçe konabilir.`;
  budget.kat[k] = { ad: a.toLocaleLowerCase("tr"), kurus: limit };
  await saveBudget(ctx.kv, budget);
  return `🎯 <b>${esc(budget.kat[k].ad)}</b> bütçesi ${fmtTl(limit)}.`;
}

// Ortak kayıt: komut ve panel aynı sınırları kullanır. day: kaydın günü (ms). Dönen: { item, key, s } ya da { error }
export async function addSpending(kv, { kurus, cat, note = "", day }) {
  if (!Number.isInteger(kurus) || kurus <= 0 || kurus > MAX_KURUS) return { error: "Tutar 0'dan büyük ve 100.000 TL'den küçük olmalı." };
  const key = monthKey(day);
  const [s, budget] = await Promise.all([loadMonth(kv, key, true), loadBudget(kv)]);
  if (s.items.length >= MAX_ITEMS) return { error: `Bu ay için ${MAX_ITEMS} kayıt sınırına ulaşıldı.` };
  const item = { id: s.next, day: dateKey(day), kurus, cat: String(cat).slice(0, 30) };
  note = String(note ?? "").trim().slice(0, 80);
  if (note) item.note = note;
  s.items.push(item);
  s.next += 1;
  const warnings = settle(s, budget, item.cat);
  await saveMonth(kv, key, s);
  return { item, key, s, warnings };
}

// Bu aydan bir kaydı siler; id yoksa son kaydı. Dönen: { gone, s } ya da { gone: null }
export async function removeSpending(kv, nowMs, id = null) {
  const key = monthKey(nowMs);
  const s = await loadMonth(kv, key, true);
  const idx = id == null ? s.items.length - 1 : s.items.findIndex((x) => x.id === id);
  if (idx < 0) return { gone: null, s };
  const [gone] = s.items.splice(idx, 1);
  settle(s, await loadBudget(kv), gone.cat);   // eşiğin altına inildiyse uyarı yeniden gelebilir
  await saveMonth(kv, key, s);
  // Düzenli ödemenin kaydıysa o ay ödenmemiş sayılır (hatırlatma ve soru yeniden gelir)
  const unpaid = await unlinkPayment(kv, key.slice(HARCAMA_PREFIX.length), gone.id).catch(() => []);
  return { gone, s, unpaid };
}

// Panelde gezilebilen aylar: bu ay ve kayıtların saklandığı 12 ay geri (TTL ~13 ay). "YYYY-AA" listesi, yeniden eskiye.
export function panelMonths(nowMs) {
  const { y, m } = trParts(nowMs);
  return Array.from({ length: 13 }, (_, i) => monthKey(trToMs(y, m - i, 1)).slice(HARCAMA_PREFIX.length));
}

// Panelin Harcama bölümü: ayın toplamı, bütçe, kategori payları ve son 10 kayıt (iki KV get).
// ym verilirse o ay (panelMonths içinde olmalı); geçmiş ay salt okunur, bütçe çubuğu ve kategori limiti yok (budgetView yalnız bu ay).
export async function monthSummary(kv, nowMs, ym = null) {
  const months = panelMonths(nowMs), i = ym ? months.indexOf(ym) : 0;
  if (i < 0) return null;
  const key = HARCAMA_PREFIX + months[i];
  const [s, budget] = await Promise.all([loadMonth(kv, key), loadBudget(kv)]);
  const total = sum(s.items), v = budgetView(budget, s, key, nowMs);
  return {
    month: key.slice(HARCAMA_PREFIX.length), total, totalText: fmtTl(total),
    current: i === 0, prev: months[i + 1] ?? null, next: i > 0 ? months[i - 1] : null,
    // budget: aylık bütçe varsa çubuk ve "kalan · günlük" satırı
    budget: v?.aylik ? { pct: v.pct, text: budgetLine(v), over: v.left < 0 } : null,
    cats: byCategory(s.items).map((c) => {
      const lim = v?.kat[plain(c.cat)];
      return { cat: c.cat, text: fmtTl(c.kurus), pct: total ? Math.round((c.kurus / total) * 100) : 0,
        ...(lim ? { limit: fmtTl(lim.kurus), limitPct: Math.floor((c.kurus * 100) / lim.kurus) } : {}) };
    }),
    items: s.items.slice(-10).reverse().map((x) => ({ id: x.id, day: short(x.day), text: fmtTl(x.kurus), cat: x.cat, note: x.note ?? "" })),
  };
}

function summary(key, s, budget, nowMs) {
  const month = key.slice(HARCAMA_PREFIX.length);
  const v = budgetView(budget, s, key, nowMs), line = budgetLine(v);
  if (!s.items.length) return `💸 <b>Harcama · ${esc(month)}</b>\nBu ay kayıt yok. Örnek: <code>/harcama 85 yemek</code>${line ? "\n" + esc(line) : ""}`;
  const cats = byCategory(s.items).map((c) => `• ${esc(c.cat)}: ${fmtTl(c.kurus)}${v?.kat[plain(c.cat)] ? ` / ${fmtTl(v.kat[plain(c.cat)].kurus)}` : ""}`);
  const last = s.items.slice(-5).reverse().map((x) => `#${x.id} ${short(x.day)} · ${fmtTl(x.kurus)} · ${esc(x.cat)}${x.note ? " · " + esc(x.note) : ""}`);
  return [`💸 <b>Harcama · ${esc(month)}</b>`, `Toplam: <b>${fmtTl(sum(s.items))}</b>`, ...(line ? [esc(line)] : []), "", ...cats, "", "<i>Son kayıtlar</i>", ...last].join("\n");
}

export async function cmdHarcama(args, ctx) {
  const words = String(args ?? "").trim().split(/\s+/).filter(Boolean);
  const first = plain(words[0] ?? "");
  const thisMonth = monthKey(ctx.now);

  if (!words.length) return summary(thisMonth, await loadMonth(ctx.kv, thisMonth, true), await loadBudget(ctx.kv), ctx.now);
  if (["yardim", "help", "?"].includes(first)) return HARCAMA_HELP;
  if (first === "butce") return cmdButce(words.slice(1), ctx);

  if (first === "ay") {
    const w = plain(words[1] ?? "");
    const p = trParts(ctx.now);
    let key = null;
    if (w === "gecen") key = HARCAMA_PREFIX + (p.m === 1 ? `${p.y - 1}-12` : `${p.y}-${String(p.m - 1).padStart(2, "0")}`);
    else if (/^\d{4}-\d{2}$/.test(w)) key = HARCAMA_PREFIX + w;
    else if (!w) key = thisMonth;
    if (!key) return "Ayı anlayamadım. Örnek: <code>/harcama ay gecen</code> ya da <code>/harcama ay 2026-12</code>";
    return summary(key, await loadMonth(ctx.kv, key, true), await loadBudget(ctx.kv), ctx.now);
  }

  if (first === "sil") {
    if (words[1] && !/^\d+$/.test(words[1])) return "Silmek için kayıt numarası ver: <code>/harcama sil 12</code>";
    const { gone, s, unpaid } = await removeSpending(ctx.kv, ctx.now, words[1] ? Number(words[1]) : null);
    if (!gone) return words[1] ? `Bu ay #${esc(words[1])} numaralı kayıt yok.` : "Bu ay silinecek kayıt yok.";
    return `🗑 #${gone.id} silindi: ${fmtTl(gone.kurus)} · ${esc(gone.cat)}. Bu ay toplam: ${fmtTl(sum(s.items))}`
      + unpaid.map((ad) => `\n💳 ${esc(ad)} ödemesi artık ödenmemiş görünüyor.`).join("");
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
  const { item, key, s, warnings } = added, note = item.note ?? "";
  const catTotal = byCategory(s.items).find((c) => plain(c.cat) === plain(item.cat));
  return `✅ #${item.id} ${short(item.day)} · <b>${fmtTl(kurus)}</b> · ${esc(item.cat)}${note ? " · " + esc(note) : ""}\n`
    + `${esc(key.slice(HARCAMA_PREFIX.length))} toplamı: ${fmtTl(sum(s.items))} (${esc(catTotal.cat)}: ${fmtTl(catTotal.kurus)})`
    + warnings.map((w) => "\n" + esc(w)).join("");
}
