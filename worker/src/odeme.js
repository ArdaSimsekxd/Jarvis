// Düzenli ödemeler: kira, fatura, abonelik. Her ay aynı gün; ay o günü içermiyorsa (31 Şubat) ayın son günü.
// Bir gün önce hatırlatır, o gün 19:00'dan sonra hâlâ ödenmediyse "ödedin mi?" diye sorar; "ödedim" harcamaya yazar.
// Kayıt tek KV anahtarında (yedeğe girer); hatırlatma işaretleri ayrı, kısa ömürlü anahtarlarda. Yapay zekâ yok, tutar loglanmaz.
import { ReadFail, PENDING_KEY, dateKey, esc, isQuiet, plain, stems, trParts, trToMs } from "./logic.js";
import { CAT_WORD, HARCAMA_PREFIX, addSpending, budgetPressure, budgetView, fmtTl, loadBudget, loadMonth, monthKey, parseAmount, pressureText } from "./harcama.js";

export const ODEME_KEY = "odeme";                 // { next, items: [{ id, ad, kurus, kat, gun, paid: ["YYYY-AA"], bas?, harc?: { "YYYY-AA": "YYYY-AA:<harcama id>" } }] }
export const MARK_PREFIX = "odeme:soruldu:";      // + gün:id:once|gun, aynı gün ikinci bildirim gitmez
export const MAX_PAYMENTS = 20;
export const REMIND_HOUR = 10;                    // bir gün önceki hatırlatma bu saatten sonra
export const ASK_HOUR = 19;                       // ödeme günü soru bu saatten sonra
const ASK_TTL = 4 * 3600;
const MARK_TTL = 2 * 24 * 3600;
const PAID_MONTHS = 13;
const MAX_KURUS = 100000 * 100;
const DAY = 24 * 3600 * 1000;

export const ODEME_HELP = [
  "💳 <b>Düzenli ödemeler</b>",
  "<code>/odeme ekle kira 5000 1</code> her ayın 1'inde 5.000 TL kira (isteğe bağlı kategori: <code>/odeme ekle netflix 230 15 eglence</code>)",
  "<code>/odeme</code> liste · <code>/odeme odedim 1</code> bu ay ödendi, harcamaya yazılır · <code>/odeme sil 1</code> kaldırır",
  "Bir gün önce hatırlatırım; o gün akşam hâlâ ödenmediyse sorarım (<b>ödedim</b> / <b>hayır</b>). Ay o günü içermiyorsa ayın son günü sayılır.",
].join("\n");

const monthOf = (ms) => dateKey(ms).slice(0, 7);
// "YYYY-AA" sonrasındaki ay (Aralık → gelecek yılın Ocak'ı)
const monthAfter = (ym) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; };
// Ödenmiş ayların ardından ödenmemiş ilk ayın vadesi; 24 ay sınırı yalnız döngüyü keser
function nextDue(item, ym) {
  let m = monthAfter(ym);
  for (let i = 0; i < 24 && item.paid.includes(m); i += 1) m = monthAfter(m);
  return dueKey(item, m);
}
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// Ödemenin o aydaki günü: ay kısaysa son gün (31 -> Şubat 28/29, Nisan 30)
export const dueDay = (gun, y, m) => Math.min(gun, lastDay(y, m));
// "YYYY-AA" ayındaki ödeme günü, "YYYY-AA-GG"
export function dueKey(item, ym) {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(dueDay(item.gun, y, m)).padStart(2, "0")}`;
}

// Ödeme cümleyle ya da /harcama ile zaten yazıldıysa (aynı tutar, kategori ya da ad) ikinci kez yazılmaz, sorulmaz
const spent = (s, x) => s.items.some((i) => i.kurus === x.kurus && (i.cat === x.kat || i.cat === x.ad));
async function spentIn(kv, x, months) {
  for (const ym of new Set(months)) if (spent(await loadMonth(kv, `${HARCAMA_PREFIX}${ym}`, true), x)) return true;
  return false;
}

// Bugünden itibaren `days` gün içinde günü gelen ve bu ay günü geçmiş, ödenmemiş ödemeler (Günüm, panel Yaklaşanlar).
// Ödendi işaretli ya da harcamada zaten olanlar düşer. Harcama ayı yalnız aday varken, ay başına bir kez okunur.
// keep(day, ym): isteğe bağlı aday süzgeci, harcama okunmadan önce uygulanır (cron yalnız bu turun bildirim adaylarını
// ister, böylece geciken ya da günü uzak ödeme için her turda harcama ayı okunmaz). Günüm ve panel vermez.
// strict: harcama ayı okunamazsa hata fırlatır (cron); Günüm ve panel boş ay sayar.
export async function duePayments(kv, nowMs, days, keep = null, strict = false) {
  const s = await loadPayments(kv);
  if (!s.items.length) return [];
  const p = trParts(nowMs), today = dateKey(nowMs), endMs = trToMs(p.y, p.m, p.d + days);
  const end = dateKey(endMs), months = [...new Set([monthOf(nowMs), monthOf(endMs)])];   // days < 28: en fazla iki ay
  const loaded = new Map(), out = [];
  for (const x of s.items) {
    for (const ym of months) {
      const day = dueKey(x, ym);
      if (day > end || day < (x.bas ?? "") || x.paid.includes(ym) || (keep && !keep(day, ym))) continue;
      if (!loaded.has(ym)) loaded.set(ym, await loadMonth(kv, `${HARCAMA_PREFIX}${ym}`, strict));
      if (spent(loaded.get(ym), x)) continue;
      out.push({ id: x.id, ad: x.ad, kurus: x.kurus, kat: x.kat ?? x.ad, ay: ym, day, overdue: day < today });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id);
}

export async function loadPayments(kv, strict = false) {
  try {
    const s = JSON.parse((await kv.get(ODEME_KEY)) ?? "null");
    if (s && Array.isArray(s.items)) {
      const items = s.items.filter((x) => x && Number.isInteger(x.id) && Number.isInteger(x.kurus) && Number.isInteger(x.gun))
        .map((x) => ({ ...x, paid: Array.isArray(x.paid) ? x.paid : [] }));
      return { next: Number(s.next) || items.length + 1, items };
    }
    if (strict && s !== null) throw new Error("ödeme kaydı bozuk");
  } catch (err) {
    if (strict) throw new ReadFail(err?.message);
  }
  return { next: 1, items: [] };
}
const save = (kv, s) => kv.put(ODEME_KEY, JSON.stringify(s));

const find = (s, word) => (/^\d+$/.test(word) ? s.items.find((x) => x.id === Number(word)) : s.items.find((x) => plain(x.ad) === plain(word)));

function listText(s, nowMs) {
  if (!s.items.length) return `Düzenli ödeme yok.\n${ODEME_HELP}`;
  const ym = monthOf(nowMs), today = dateKey(nowMs);
  const lines = s.items.map((x) => {
    // Bugünkü yıldaysa GG.AA, başka yıldaysa GG.AA.YYYY
    const short = (k) => `${k.slice(8)}.${k.slice(5, 7)}${k.slice(0, 4) === today.slice(0, 4) ? "" : `.${k.slice(0, 4)}`}`;
    const due = dueKey(x, ym), when = short(due);
    const state = x.paid.includes(ym) ? `✅ ödendi · sıradaki ${short(nextDue(x, ym))}` : due < today ? (due < (x.bas ?? "") ? "eklenmeden önceydi" : `⚠️ ${when} ödenmedi`) : `sıradaki ${when}`;
    return `${x.id}. <b>${esc(x.ad)}</b> · ${fmtTl(x.kurus)} · ayın ${x.gun}. günü · ${state}`;
  });
  return ["💳 <b>Düzenli ödemeler</b>", ...lines, "", "Ödendi: <code>/odeme odedim 1</code> · kaldır: <code>/odeme sil 1</code>"].join("\n");
}

export async function cmdOdeme(args, ctx) {
  const words = String(args ?? "").trim().split(/\s+/).filter(Boolean);
  const first = plain(words[0] ?? "");
  const s = await loadPayments(ctx.kv, true);
  if (!first) return listText(s, ctx.now);
  if (["yardim", "help", "?"].includes(first)) return ODEME_HELP;

  if (first === "ekle") {
    let [ad, tutar, gun, kat] = words.slice(1);
    if (parseAmount(ad) != null && parseAmount(tutar) == null) [ad, tutar] = [tutar, ad];   // "/odeme ekle 5000 kira 1"
    const kurus = parseAmount(tutar), day = Number(gun);
    if (!ad || !CAT_WORD.test(ad) || !/\p{L}/u.test(ad) || kurus == null || !/^\d{1,2}$/.test(gun ?? "") || words.length > 5 || (kat && !CAT_WORD.test(kat))) {
      return `Ödemeyi anlayamadım. Örnek: <code>/odeme ekle kira 5000 1</code> (ad tek kelime, tutar, ayın günü)`;
    }
    if (kurus <= 0 || kurus > MAX_KURUS) return "Tutar 0'dan büyük ve 100.000 TL'den küçük olmalı.";
    if (day < 1 || day > 31) return "Ayın günü 1 ile 31 arasında olmalı.";
    if (find(s, ad)) return `<b>${esc(ad)}</b> zaten kayıtlı. Önce <code>/odeme sil</code> ile kaldır.`;
    if (s.items.length >= MAX_PAYMENTS) return `En fazla ${MAX_PAYMENTS} düzenli ödeme olabilir.`;
    // bas: eklendiği gün; ondan önceki ödeme günü "gecikti" sayılmaz
    const item = { id: s.next, ad: ad.toLocaleLowerCase("tr"), kurus, kat: (kat ?? ad).toLocaleLowerCase("tr"), gun: day, paid: [], bas: dateKey(ctx.now) };
    s.items.push(item);
    s.next += 1;
    await save(ctx.kv, s);
    return `💳 #${item.id} <b>${esc(item.ad)}</b> · ${fmtTl(kurus)} · her ayın ${day}. günü${day > 28 ? " (kısa aylarda ayın son günü)" : ""}. Bir gün önce hatırlatırım.`;
  }

  if (first === "sil") {
    const item = find(s, words[1] ?? "");
    if (!item) return "Silmek için numara ya da ad ver: <code>/odeme sil 1</code>";
    s.items = s.items.filter((x) => x !== item);
    await save(ctx.kv, s);
    return `🗑 <b>${esc(item.ad)}</b> düzenli ödemesi kaldırıldı. Geçmiş harcamalar duruyor.`;
  }

  if (first === "odedim") {
    const item = find(s, words[1] ?? "");
    if (!item) return "Hangi ödeme? <code>/odeme odedim 1</code> ya da <code>/odeme odedim kira</code>";
    // Ay bekleyen sorudan (gece yarısından sonra: geçen ay) ya da paneldeki satırdan (erken ödeme: gelecek ay) gelir.
    // Verilmezse bu ay; bu ayın günü ödeme eklenmeden önceyse gelecek ay. Bu ay ödendiyse kaymaz: iki kez yazmak
    // fazladan bir ay ödemez, gelecek ay açıkça istenir.
    const now = monthOf(ctx.now), { y, m } = trParts(ctx.now);
    const prev = monthOf(trToMs(y, m, 0)), next = monthOf(trToMs(y, m + 1, 1));
    const ym = words[2] ?? (dueKey(item, now) < (item.bas ?? "") && !item.paid.includes(now) ? next : now);
    if (![prev, now, next].includes(ym)) return "Yalnız geçen ayın, bu ayın ya da gelecek ayın ödemesi işaretlenebilir.";
    if (item.paid.includes(ym)) {
      return `<b>${esc(item.ad)}</b> ${esc(ym)} için zaten ödendi; yeniden yazmadım.`
        + (ym === now && !words[2] && !item.paid.includes(next) ? ` Gelecek ayınki için: <code>/odeme odedim ${item.id} ${next}</code>` : "");
    }
    // Gelecek ayın ödemesi bu ayın harcamasında aranmaz: orada bu ayın kirası durur
    if (await spentIn(ctx.kv, item, ym === prev ? [ym, now] : [ym])) {
      item.paid = [...item.paid, ym].sort().slice(-PAID_MONTHS);
      await save(ctx.kv, s);
      return `✅ <b>${esc(item.ad)}</b> ${esc(ym)} ödendi. Tutar harcamalarda zaten vardı; yeniden yazmadım.`;
    }
    const added = await addSpending(ctx.kv, { kurus: item.kurus, cat: item.kat, note: item.ad, day: ctx.now });
    if (added.error) return `Harcamaya yazamadım: ${esc(added.error)}`;
    item.paid = [...item.paid, ym].sort().slice(-PAID_MONTHS);
    // Yazılan harcama silinirse ödendi işareti de kalksın (unlinkPayment)
    const harc = { ...item.harc, [ym]: `${added.item.day.slice(0, 7)}:${added.item.id}` };
    item.harc = Object.fromEntries(Object.entries(harc).filter(([k]) => item.paid.includes(k)));
    await save(ctx.kv, s);
    return [`✅ <b>${esc(item.ad)}</b> ${esc(ym)} ödendi · ${fmtTl(item.kurus)} harcamaya yazıldı (#${added.item.id}, ${esc(item.kat)}).`, ...added.warnings.map(esc)].join("\n");
  }
  return ODEME_HELP;
}

// /harcama sil ya da panelden silinen harcama bir ödemenin kaydıysa o ayın ödendi işareti kalkar.
// Yalnız silmede bir KV okuması; eşleşme yoksa yazmaz. İşareti kalkan ödemelerin adlarını döndürür.
// Düzenli ödeme cümleleri -> /odeme argümanı ya da null. "Ödedim" yalnız kayıtlı tek bir ödemeye uyarsa işlenir.
export async function odemeRequest(text, load) {   // load: kayıtlı ödemeleri okur
  const raw = String(text ?? "").trim().replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(/^jarvis[, ]+/i, ""), s = plain(raw);
  if (/^(?:bu ay )?(?:odenmemis|odemedigim) (?:faturam|odemem|duzenli odemem)(?: ya da (?:duzenli odemem|faturam))? (?:var mi|neler)$|^duzenli odemelerim(?:i goster| neler)?$/.test(s)) return "";
  if (String(text).includes("?")) return null;
  const add = /^(?:her )?ayin (\d{1,2})(?:'?(?:s?[iu]nde|unde|inde|nde))? (\d[\d.,]*) ?(?:tl|lira) (\p{L}+)(?: (?:kirasi|faturasi|aboneligi|taksiti|odemesi|aidati|kira|fatura|abonelik))?(?: var)?(?:,? (\p{L}+) kategorisine)?(?:,? (?:ekle|yaz|kaydet))$/u.exec(s);
  if (add) {
    const own = (w) => raw.split(" ").find((x) => plain(x) === w)?.toLocaleLowerCase("tr") ?? w;
    return `ekle ${own(add[3])} ${add[2]} ${add[1]}${add[4] ? ` ${own(add[4])}` : ""}`;
  }
  const paid = /^(?:bu ay(?:ki)? )?(\p{L}+)(?: (?:kirasini|faturasini|aboneligini|taksitini|odemesini|aidatini))?(?: bu ay)? odedim(?: bu ay)?$/u.exec(s);
  if (!paid) return null;
  const { items } = await load();
  const hit = items.filter((x) => [plain(x.ad), ...stems(plain(x.ad))].includes(paid[1]) || stems(paid[1]).includes(plain(x.ad)));
  return hit.length === 1 ? `odedim ${hit[0].id}` : null;
}

export async function unlinkPayment(kv, month, id) {
  const s = await loadPayments(kv, true), ref = `${month}:${id}`, names = [];
  for (const x of s.items) {
    for (const [ym, r] of Object.entries(x.harc ?? {})) {
      if (r !== ref) continue;
      x.paid = x.paid.filter((p) => p !== ym);
      delete x.harc[ym];
      names.push(x.ad);
    }
  }
  if (names.length) await save(kv, s);
  return names;
}

// Bir gün önceki hatırlatmaya bütçe satırı (Günüm'ün odeme_butce kuralıyla aynı eşik): bu ayın aylık ya da ödemenin
// kategorisindeki bütçe %90'ı geçtiyse. Yalnız ödeme bu aya düşüyorsa çağrılır (yeni ayın 1'i biten ayın bütçesiyle
// karşılaştırılmaz). İki KV okuması yalnız hatırlatma giderken; okunamazsa satır eklenmez.
export const BUDGET_NOTE_PCT = 90;
async function budgetNote(ctx, x) {
  try {
    const key = monthKey(ctx.now);
    const [budget, month] = await Promise.all([loadBudget(ctx.kv), loadMonth(ctx.kv, key, true)]);
    const hit = budgetPressure(budgetView(budget, month, key, ctx.now), x.kat, BUDGET_NOTE_PCT);
    return hit ? `\n${esc(pressureText(hit))}` : "";
  } catch {
    return "";
  }
}

// Cron: bir gün önce hatırlatma (10:00'dan sonra) ve ödeme günü soru (19:00'dan sonra); bir turda en fazla bir bildirim.
// Ödeme yoksa tek KV okuması. Döndürdüğü nesne yalnız testler içindir.
export async function checkOdeme(ctx) {
  const p = trParts(ctx.now);
  if (p.mm % 10 === 0) return { skipped: "otobüs taraması turu" };   // crawlBus bu turda alt istek harcıyor
  if (isQuiet(ctx.now) || p.hh < REMIND_HOUR) return { skipped: "saat" };
  const today = dateKey(ctx.now), tomorrowMs = trToMs(p.y, p.m, p.d + 1);
  const tomorrow = dateKey(tomorrowMs), tm = monthOf(tomorrowMs), ym = monthOf(ctx.now);
  // Yalnız bu turun bildirim adayları: yarınki (yarının ayı: 31 Mart'ta 1 Nisan kirası Nisan'ındır) ve 19:00'dan sonra
  // bugünkü. Kural Günüm ve panelle aynı (duePayments: ödenen, harcamaya yazılmış ve eklenmeden önceki vade düşer), ama
  // harcama ayı yalnız aday varken okunur. Dünya modelinin 7 günlük ödeme parçası bu yüzden kullanılmaz.
  const keep = (day, m) => (day === tomorrow && m === tm) || (p.hh >= ASK_HOUR && day === today && m === ym);
  // Ödeme kaydı okunamazsa yükleyici boş döner: aday olmaz. Harcama ayı okunamazsa ödemenin zaten yazılıp yazılmadığı
  // bilinmez: bu tur bildirim gitmez (kayıt hiç yoksa boş ay, normal çalışır).
  let due;
  try {
    due = await duePayments(ctx.kv, ctx.now, 1, keep, true);
  } catch {
    return { skipped: "harcama okunamadı" };
  }
  const jobs = [
    ...due.filter((x) => x.day === tomorrow && x.ay === tm).map((x) => ({ x, kind: "once" })),
    ...(p.hh >= ASK_HOUR ? due.filter((x) => x.day === today && x.ay === ym).map((x) => ({ x, kind: "gun" })) : []),
  ];
  for (const { x, kind } of jobs) {
    const mark = `${MARK_PREFIX}${today}:${x.id}:${kind}`;
    if (await ctx.kv.get(mark)) continue;
    if (kind === "gun" && (await ctx.kv.get(PENDING_KEY))) return { skipped: "başka onay bekliyor" };   // kullanıcının onayını ezme
    const text = kind === "once"
      ? `💳 Yarın <b>${esc(x.ad)}</b> ödemesi: ${fmtTl(x.kurus)}.${x.ay === ym ? await budgetNote(ctx, x) : ""}`
      : `💳 <b>${esc(x.ad)}</b> (${fmtTl(x.kurus)}) bugün. Ödedin mi? (<b>ödedim</b> / <b>hayır</b>)`;
    if ((await ctx.send(text)) === false) return { skipped: "gönderilemedi" };
    await Promise.all([
      ctx.kv.put(mark, "1", { expirationTtl: MARK_TTL }),
      kind === "gun" ? ctx.kv.put(PENDING_KEY, JSON.stringify({ odeme: { id: x.id, ay: ym } }), { expirationTtl: ASK_TTL }) : null,
    ]);
    return { sent: `${x.id}:${kind}` };
  }
  return { skipped: "iş yok" };
}
