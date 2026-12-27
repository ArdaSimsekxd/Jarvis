// Kişisel kayıtların yedeği: haftada bir (pazar 21:30'dan sonra) ve /yedek ile Telegram'a JSON dosyası olarak gider.
// Yalnız aşağıdaki izin listesi okunur; erişim anahtarları (panel:key, kestirme:key), sohbet geçmişi, önbellekler ve
// anı fotoğrafları listede olmadığı için yedeğe giremez. Hiçbir şey loglanmaz, repoya yazılmaz.
import { sirali } from "./pc_is_sira.js";
import { RUTIN_KEY, validRoutines } from "./rutin.js";
import { PENDING_KEY, dateKey, esc, fmtDateTime, isQuiet, trParts } from "./logic.js";
import { BUTCE_KEY, HARCAMA_PREFIX, MAX_BUDGET_CATS, TTL as HARCAMA_TTL } from "./harcama.js";
import { WEIGHT_PREFIX } from "./final.js";
import { MAX_PAYMENTS, ODEME_KEY } from "./odeme.js";
import { GOREV_KEY, MAX_OPEN, MAX_STEPS, KEEP_DONE } from "./gorev.js";
import { CEVRE_KEY, validCevre } from "./cevre.js";
import { IZLEME_KEY, validIzleme } from "./izle.js";
import { KEEP as ODAK_KEEP, ODAK_KEY } from "./odak.js";

export const YEDEK_KEY = "sched:yedek";   // son haftalık yedeğin günü
const MONTHS = 13;                         // harcama anahtarlarının ömrü kadar
const SENT_TTL = 8 * 24 * 3600;

// KV anahtarı -> yedekteki ad. pick: kaydın yalnız bir parçası (fit:state'in geri kalanı sitenin önbelleği).
const KEYS = [
  ["mem:notes", "hafiza"], ["aklimda", "aklimda"], ["devam", "devamsizlik"], ["cikis", "cikis"],
  ["fit:state", "fitness", (v) => (v?.rules ? { rules: v.rules } : null)], ["ai:tanima", "tanima", withoutLog], ["takip", "takip"],
  ["ani", "ani_defteri"], ["mail:mute", "susturulan_mailler"], ["kargo", "kargo"], ["otobus", "duraklar"], [BUTCE_KEY, "harcama_butce"], [ODEME_KEY, "duzenli_odemeler"],
  [GOREV_KEY, "gorevler"], [CEVRE_KEY, "cevre"],
  [RUTIN_KEY, "rutinler"], [IZLEME_KEY, "izlenen_konular"],
  [ODAK_KEY, "odak_oturumlari", (v) => (Array.isArray(v?.gecmis) ? { gecmis: v.gecmis } : null)],   // açık oturum yedeğe girmez
];

// Tanıma kaydının günlüğü (son konuşma turları) sohbet geçmişidir: yedeğe girmez, geri yüklenince mevcut günlük kalır
function withoutLog(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v;
  const { log, ...rest } = v;
  return rest;
}

const parse = (raw) => { try { return JSON.parse(raw); } catch { return raw; } };

// Son 13 ayın anahtarları: listeleme gerekmez
export function monthKeys(nowMs) {
  const { y, m } = trParts(nowMs);
  return Array.from({ length: MONTHS }, (_, i) => {
    const t = y * 12 + (m - 1) - i;
    return `${HARCAMA_PREFIX}${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  });
}

// reminders: index.js'teki listReminders (rem: önekinde tek list). Dönen: { surum, tarih, veriler }
export async function buildBackup(kv, nowMs, reminders) {
  const veriler = {};
  const fixed = await Promise.all(KEYS.map(([key]) => kv.get(key)));
  KEYS.forEach(([, name, pick], i) => {
    if (fixed[i] == null) return;
    const value = pick ? pick(parse(fixed[i])) : parse(fixed[i]);
    if (value != null) veriler[name] = value;
  });
  const months = monthKeys(nowMs);
  const spent = await Promise.all(months.map((k) => kv.get(k)));
  const harcama = Object.fromEntries(months.flatMap((k, i) => (spent[i] == null ? [] : [[k.slice(HARCAMA_PREFIX.length), parse(spent[i])]])));
  if (Object.keys(harcama).length) veriler.harcama = harcama;
  const weights = (await kv.list({ prefix: WEIGHT_PREFIX, limit: 100 })).keys.map((k) => k.name);
  const values = await Promise.all(weights.map((k) => kv.get(k)));
  const agirlik = Object.fromEntries(weights.flatMap((k, i) => (values[i] == null ? [] : [[k.slice(WEIGHT_PREFIX.length), parse(values[i])]])));
  if (Object.keys(agirlik).length) veriler.final_agirliklari = agirlik;
  const rem = reminders ? await reminders() : [];
  if (rem.length) veriler.hatirlatmalar = rem.map(({ at, text, ev }) => ({ at, text, ...(ev ? { ev } : {}) }));
  return { surum: 1, tarih: new Date(nowMs).toISOString(), veriler };
}

// Dosyanın açıklaması: yalnız hangi kayıtların girdiği, içerik yok
export function backupCaption(backup, nowMs) {
  const names = Object.keys(backup.veriler);
  return `💾 Jarvis yedeği · ${dateKey(nowMs)}\n${names.length ? names.join(", ") : "Yedeklenecek kayıt yok."}`;
}

// Yedeği Telegram'a belge olarak gönderir. Dönen: gönderildiyse true.
export async function sendBackup(ctx) {
  if (!ctx.sendDocument) return false;
  const backup = await buildBackup(ctx.kv, ctx.now, ctx.reminders);
  return ctx.sendDocument(`jarvis-yedek-${dateKey(ctx.now)}.json`, JSON.stringify(backup, null, 1), backupCaption(backup, ctx.now), "application/json");
}

export async function cmdYedek(args, ctx) {
  const word = String(args ?? "").trim().toLocaleLowerCase("tr");
  if (/^(?:onayla|onay|evet)$/.test(word)) return applyRestore(ctx);
  if (/^(?:vazgec|vazgeç|iptal|hayir|hayır)$/.test(word)) {
    await ctx.kv.delete(RESTORE_KEY);
    return "Tamam, geri yüklemeden vazgeçtim. Hiçbir kaydı değiştirmedim.";
  }
  if (!ctx.sendDocument) return "Yedek dosyası gönderilemiyor: Telegram bağlantısı yok.";
  if (!(await sendBackup(ctx))) return "Yedek dosyasını Telegram'a gönderemedim, biraz sonra yeniden dener misin?";
  return ctx.panelChat ? "💾 Yedek dosyası Telegram'a gönderildi." : "💾 Yedek dosyası yukarıda. Haftalık yedek pazar akşamı kendiliğinden gelir.";
}

// Haftalık yedek: pazar 21:30–21:59, 10'un katı dakikalar hariç (crawlBus). Yalnız başarılı gönderimden sonra işaretlenir.
export async function weeklyBackup(ctx) {
  const p = trParts(ctx.now);
  if (p.wd !== 0 || p.hh !== 21 || p.mm < 30 || p.mm % 10 === 0 || isQuiet(ctx.now)) return { skipped: "zamanı değil" };
  const today = dateKey(ctx.now);
  if ((await ctx.kv.get(YEDEK_KEY)) === today) return { skipped: "gönderildi" };
  if (!(await sendBackup(ctx))) return { skipped: "gönderilemedi" };
  await ctx.kv.put(YEDEK_KEY, today, { expirationTtl: SENT_TTL });
  return { sent: true };
}

// ---- Geri yükleme: Telegram'a gönderilen yedek dosyası doğrulanır, özetlenir, "evet" gelince yazılır ----
export const RESTORE_KEY = "yedek:geri";   // doğrulanmış, onay bekleyen yedek (yedeğe girmez)
const RESTORE_TTL = 10 * 60;
export const MAX_RESTORE_BYTES = 1024 * 1024;
const MAX_RESTORE_REMINDERS = 200;
const LABELS = {
  hafiza: "Hafıza", aklimda: "Aklımda", devamsizlik: "Devamsızlık", cikis: "Çıkış ayarı", fitness: "Fitness istekleri",
  tanima: "Tanıma notu", takip: "Takipler", ani_defteri: "Anı defteri", susturulan_mailler: "Susturulan mailler",
  kargo: "Kargolar", duraklar: "Kayıtlı duraklar", harcama_butce: "Harcama bütçesi", duzenli_odemeler: "Düzenli ödemeler", gorevler: "Görevler", cevre: "Çevrem", rutinler: "Rutinler", izlenen_konular: "İzlenen konular", odak_oturumlari: "Odak oturumları",
};
const BY_NAME = Object.fromEntries(KEYS.map(([key, name]) => [name, key]));

// Yedek dosyası adı: /yedek'in ürettiği biçim
export const isBackupFile = (doc) => /^jarvis-yedek-[\w-]*(?: \(\d{1,3}\))?\.json$/i.test(String(doc?.file_name ?? ""));

// Dosyayı doğrular. Tek bir bilinmeyen ad ya da bozuk kayıt bütün dosyayı reddeder. Dönen: { data } ya da { error }
export function parseBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { return { error: "Dosya JSON olarak okunamadı." }; }
  if (!b || typeof b !== "object" || Array.isArray(b) || b.surum !== 1) return { error: "Bu bir Jarvis yedeği değil ya da sürümü desteklenmiyor." };
  const v = b.veriler;
  if (!v || typeof v !== "object" || Array.isArray(v)) return { error: "Yedekte kayıt bölümü yok." };
  const record = (x) => x !== null && (typeof x === "object" || typeof x === "string");
  for (const [name, value] of Object.entries(v)) {
    if (name === "harcama") {
      if (!record(value) || typeof value === "string" || Object.entries(value).some(([m, x]) => !/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || !record(x) || typeof x === "string")) return { error: "Harcama kayıtları beklenen biçimde değil." };
    } else if (name === "final_agirliklari") {
      if (!record(value) || typeof value === "string" || Object.entries(value).some(([id, x]) => !/^\d{1,12}$/.test(id) || !record(x) || typeof x === "string")) return { error: "Final ağırlıkları beklenen biçimde değil." };
    } else if (name === "hatirlatmalar") {
      if (!Array.isArray(value) || value.length > MAX_RESTORE_REMINDERS || value.some((r) => !Number.isFinite(r?.at) || typeof r?.text !== "string" || !r.text.trim())) return { error: "Hatırlatmalar beklenen biçimde değil." };
    } else if (name === "harcama_butce") {
      const kurus = (x) => Number.isInteger(x) && x > 0;
      const kat = value?.kat ?? {};
      if (!record(value) || typeof value === "string" || (value.aylik != null && !kurus(value.aylik)) || !record(kat) || typeof kat === "string"
        || Object.keys(kat).length > MAX_BUDGET_CATS || Object.values(kat).some((c) => !kurus(c?.kurus) || typeof c?.ad !== "string")) return { error: "Harcama bütçesi beklenen biçimde değil." };
    } else if (name === "duzenli_odemeler") {
      const items = value?.items;
      const ok = (x) => x && Number.isInteger(x.id) && x.id > 0 && Number.isInteger(x.kurus) && x.kurus > 0 && Number.isInteger(x.gun) && x.gun >= 1 && x.gun <= 31
        && typeof x.ad === "string" && typeof x.kat === "string" && (x.bas == null || /^\d{4}-\d{2}-\d{2}$/.test(x.bas))
        && (x.harc == null || (typeof x.harc === "object" && x.harc !== null && !Array.isArray(x.harc) && Object.keys(x.harc).length <= 13
          && Object.entries(x.harc).every(([k, v]) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k) && /^\d{4}-(0[1-9]|1[0-2]):\d{1,6}$/.test(String(v))))) && (x.paid == null || (Array.isArray(x.paid) && x.paid.every((m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m))));
      if (!record(value) || typeof value === "string" || !Array.isArray(items) || items.length > MAX_PAYMENTS || !items.every(ok)) return { error: "Düzenli ödemeler beklenen biçimde değil." };
    } else if (name === "gorevler") {
      const day = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d));
      const text = (t) => typeof t === "string" && t.trim() && Array.from(t).length <= 100;
      const step = (a) => a && Number.isInteger(a.n) && a.n > 0 && text(a.metin) && (a.dk == null || (Number.isInteger(a.dk) && a.dk >= 5 && a.dk <= 600)) && (a.bitti == null || day(a.bitti)) && (a.gun == null || day(a.gun)) && (a.hat == null || (Number.isInteger(a.hat) && a.hat > 0)) && (a.kayma == null || (Number.isInteger(a.kayma) && a.kayma >= 0));   // hat: adıma kurulan hatırlatmanın anı
      const ok = (x) => x && Number.isInteger(x.id) && x.id > 0 && text(x.hedef) && day(x.son) && (x.bas == null || day(x.bas)) && (x.bitti == null || day(x.bitti))
        && Array.isArray(x.adimlar) && x.adimlar.length <= MAX_STEPS && x.adimlar.every(step);
      const items = value?.items;
      if (!record(value) || typeof value === "string" || !Array.isArray(items) || items.length > MAX_OPEN + KEEP_DONE || !items.every(ok)
        || items.filter((x) => !x.bitti).length > MAX_OPEN) return { error: "Görevler beklenen biçimde değil." };
    } else if (name === "cevre") {
      if (!validCevre(value)) return { error: "Kişi kayıtları beklenen biçimde değil." };
    } else if (name === "izlenen_konular") {
      if (!validIzleme(value)) return { error: "İzlenen konular beklenen biçimde değil." };
    } else if (name === "rutinler") {
      if (!validRoutines(value)) return { error: "Rutinler beklenen biçimde değil." };
    } else if (name === "odak_oturumlari") {
      const day = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d));
      const ok = (x) => x && day(x.gun) && Number.isFinite(x.bas) && Number.isInteger(x.dk) && x.dk >= 0 && x.dk <= 180 && Number.isInteger(x.plan)
        && typeof x.konu === "string" && Array.from(x.konu).length <= 60 && typeof x.tamam === "boolean"
        && (x.ref == null || (Array.isArray(x.ref) && x.ref.length === 2 && x.ref.every((n) => Number.isInteger(n) && n > 0)))
        && (x.dagilma == null || (Number.isInteger(x.dagilma) && x.dagilma >= 0));
      if (!record(value) || typeof value === "string" || Object.keys(value).join() !== "gecmis" || !Array.isArray(value.gecmis)
        || value.gecmis.length > ODAK_KEEP || !value.gecmis.every(ok)) return { error: "Odak oturumları beklenen biçimde değil." };
    } else if (name === "fitness") {
      if (!record(value) || Object.keys(value).join() !== "rules" || !Array.isArray(value.rules)) return { error: "Fitness kaydı beklenen biçimde değil." };
    } else if (!BY_NAME[name]) {
      return { error: "Yedekte izin listesinde olmayan bir kayıt var; dosyayı hiç kullanmadım." };
    } else if (!record(value)) {
      return { error: `${LABELS[name]} kaydı beklenen biçimde değil.` };
    }
  }
  if (!Object.keys(v).length) return { error: "Yedekte geri yüklenecek kayıt yok." };
  return { data: { tarih: String(b.tarih ?? ""), veriler: v } };
}

// Hangi hatırlatmaların ekleneceği: geçmiştekiler, aynı zaman ve metinli olanlar ve 100 sınırını aşanlar atlanır
function reminderPlan(list = [], current, nowMs, max) {
  const have = new Set(current.map((r) => `${r.at}|${r.text}`));
  const add = [];
  let past = 0, dup = 0, full = 0;
  for (const r of list) {
    if (r.at <= nowMs) past++;
    else if (have.has(`${r.at}|${r.text}`)) dup++;
    else if (current.length + add.length >= max) full++;
    else { add.push(r); have.add(`${r.at}|${r.text}`); }
  }
  return { add, past, dup, full };
}

// Yalnız adlar ve sayılar; içerik ve tutar yazmaz
async function restoreLines(ctx, v) {
  const lines = [];
  const names = Object.keys(v).filter((n) => BY_NAME[n]);
  const now = await Promise.all(names.map((n) => ctx.kv.get(BY_NAME[n])));
  names.forEach((n, i) => lines.push(`• ${LABELS[n]}: ${now[i] == null ? "şu an boş, eklenir" : "mevcut kaydın üzerine yazılır"}`));
  if (v.harcama) {
    const months = Object.keys(v.harcama);
    const now = await Promise.all(months.map((m) => ctx.kv.get(HARCAMA_PREFIX + m)));
    const over = now.filter((x) => x != null).length;
    lines.push(`• Harcama: ${months.length} ay${over ? ` (${over} ayın mevcut kaydının üzerine yazılır)` : ""}`);
  }
  if (v.final_agirliklari) lines.push(`• Final ağırlıkları: ${Object.keys(v.final_agirliklari).length} ders`);
  if (v.hatirlatmalar) {
    const p = reminderPlan(v.hatirlatmalar, await ctx.reminders(), ctx.now, ctx.maxReminders);
    const skip = [p.past && `${p.past} geçmiş`, p.dup && `${p.dup} zaten var`, p.full && `${p.full} sınır (${ctx.maxReminders}) yüzünden`].filter(Boolean);
    lines.push(`• Hatırlatmalar: ${p.add.length} eklenir${skip.length ? `, atlanan: ${skip.join(", ")}` : ""}`);
  }
  return lines;
}

// Telegram'a gönderilen yedek dosyası: doğrula, bekleyen işe koy, özetleyip onay iste. Hiçbir kayda yazmaz.
export async function previewRestore(text, ctx) {
  const parsed = parseBackup(text);
  if (parsed.error) return `⚠️ Geri yüklemedim: ${parsed.error}`;
  const { data } = parsed;
  await ctx.kv.put(RESTORE_KEY, JSON.stringify(data), { expirationTtl: RESTORE_TTL });
  await ctx.kv.put(PENDING_KEY, JSON.stringify({ command: "yedek", args: "onayla", label: "Yedeği geri yükle" }), { expirationTtl: RESTORE_TTL });
  const at = Date.parse(data.tarih);
  return [
    `💾 <b>Yedek geri yükleme</b>${Number.isFinite(at) ? ` · ${esc(fmtDateTime(at))}` : ""}`,
    ...(await restoreLines(ctx, data.veriler)),
    "",
    "Üzerine yazılan kayıtlarda yedekten sonra girdiklerin silinir. Yedekte olmayan kayıtlara dokunmam.",
    "Geri yükleyeyim mi? Onaylıyorsan <b>evet</b>, vazgeçtiysen <b>hayır</b> yaz (10 dakika geçerli).",
  ].join("\n");
}

// Onaydan sonra yazar. Silme yok: yedekte olmayan kayıt yerinde kalır.
export async function applyRestore(ctx) {
  const raw = await ctx.kv.get(RESTORE_KEY);
  if (!raw) return "Onay bekleyen bir yedek yok. Geri yüklemek için yedek dosyasını buraya belge olarak gönder.";
  await ctx.kv.delete(RESTORE_KEY);
  try {
    return await writeRestore(ctx, JSON.parse(raw).veriler);
  } catch (err) {
    // Aynı yedeği yeniden yazmak zararsız: kayıtlar aynı değeri alır, var olan hatırlatma ikinci kez eklenmez
    console.error("yedek geri yükleme yarıda kaldı", err);
    await ctx.kv.put(RESTORE_KEY, raw, { expirationTtl: RESTORE_TTL });
    return "⚠️ Geri yükleme yarıda kaldı: kayıtların bir kısmı yazılmış olabilir. Tamamlamak için 10 dakika içinde <code>/yedek onayla</code> yaz.";
  }
}

async function writeRestore(ctx, v) {
  let count = 0;
  const put = async (key, value, options) => { await sirali(ctx, "yaz", [key, typeof value === "string" ? value : JSON.stringify(value), options]); count++; };
  for (const [name, value] of Object.entries(v)) {
    const key = BY_NAME[name];
    if (!key) continue;
    if (name === "fitness") {
      const state = parse(await ctx.kv.get(key));
      await put(key, { ...(state && typeof state === "object" ? state : {}), rules: value.rules });   // sitenin önbelleği kalır
    } else if (name === "odak_oturumlari") {
      const state = parse(await ctx.kv.get(key));   // açık oturum kalır
      await put(key, { ...(state && typeof state === "object" && !Array.isArray(state) ? state : {}), gecmis: value.gecmis });
    } else if (name === "tanima" && value && typeof value === "object" && !Array.isArray(value)) {
      const log = parse(await ctx.kv.get(key))?.log;   // eski bir yedekte günlük olsa da yazılmaz; mevcut günlük kalır
      await put(key, { ...withoutLog(value), log: Array.isArray(log) ? log : [] });
    } else await put(key, value);
  }
  for (const [m, value] of Object.entries(v.harcama ?? {})) await put(HARCAMA_PREFIX + m, value, { expirationTtl: HARCAMA_TTL });
  for (const [id, value] of Object.entries(v.final_agirliklari ?? {})) await put(WEIGHT_PREFIX + id, value);
  let added = 0, full = 0;
  if (v.hatirlatmalar) {
    const p = reminderPlan(v.hatirlatmalar, await ctx.reminders(), ctx.now, ctx.maxReminders);
    for (const r of p.add) await ctx.saveReminder(r.at, r.text, r.ev ?? null);
    added = p.add.length; full = p.full;
  }
  await ctx.pc?.call("notify").catch(() => {});   // panel önbelleği
  return `✅ Yedek geri yüklendi: ${count} kayıt yazıldı${v.hatirlatmalar ? `, ${added} hatırlatma eklendi` : ""}.${full ? `\n${full} hatırlatma ${ctx.maxReminders} sınırı yüzünden eklenmedi.` : ""}`;
}
