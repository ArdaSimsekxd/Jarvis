// Kişisel kayıtların yedeği: haftada bir (pazar 21:30'dan sonra) ve /yedek ile Telegram'a JSON dosyası olarak gider.
// Yalnız aşağıdaki izin listesi okunur; erişim anahtarları (panel:key, kestirme:key), sohbet geçmişi, önbellekler ve
// anı fotoğrafları listede olmadığı için yedeğe giremez. Hiçbir şey loglanmaz, repoya yazılmaz.
import { dateKey, isQuiet, trParts } from "./logic.js";
import { HARCAMA_PREFIX } from "./harcama.js";
import { WEIGHT_PREFIX } from "./final.js";

export const YEDEK_KEY = "sched:yedek";   // son haftalık yedeğin günü
const MONTHS = 13;                         // harcama anahtarlarının ömrü kadar
const SENT_TTL = 8 * 24 * 3600;

// KV anahtarı -> yedekteki ad. pick: kaydın yalnız bir parçası (fit:state'in geri kalanı sitenin önbelleği).
const KEYS = [
  ["mem:notes", "hafiza"], ["aklimda", "aklimda"], ["devam", "devamsizlik"], ["cikis", "cikis"],
  ["fit:state", "fitness", (v) => (v?.rules ? { rules: v.rules } : null)], ["ai:tanima", "tanima"], ["takip", "takip"],
  ["ani", "ani_defteri"], ["mail:mute", "susturulan_mailler"], ["kargo", "kargo"], ["otobus", "duraklar"],
];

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
