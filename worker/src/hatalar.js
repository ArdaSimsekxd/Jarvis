// Kullanıcı örnek bir hatayı açıkça bir okuma komutuna bağlayabilir.
// Serbest komut, model talimatı veya değişiklik yapan işlem kaydedilmez.
import { esc, fmtDateTime, plain } from "./logic.js";

export const MISS_KEY = "ai:hatalar";
export const MAX_MISSES = 50;
const MISS_TTL = 60 * 24 * 60 * 60;
const READS = new Set(["fitness", "odevler", "notlar", "hatirlatmalar", "kota", "aklimda", "mailler"]);
const DAYS = new Set(["bugun", "yarin", "pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi", "pazar"]);
const hint = "Örnek: <code>/hatalar öğret 1 /dersler yarın</code>\nBağı kaldır: <code>/hatalar unut 1</code>\nListe ve eşleşmeleri temizle: <code>/hatalar sil</code>";

export const MISSED = /\b(yanlis anla|beni anlamad|anlamadin|onu sormad|bunu sormad|oyle demed|bunu demed|alakasiz|alakasi yok|yanlis cevap)/;

const phrase = text => plain(text).replace(/\s+/g, " ").replace(/[.?!]+$/, "").trim();

// Kaydederken ve kullanırken aynı izin listesi uygulanır.
function readCommand(value) {
  const m = /^\/?([a-z]+)(?: ([a-z]+))?$/.exec(plain(value));
  if (!m) return null;
  const [, command, args = ""] = m;
  if (["dersler", "yemek", "hava"].includes(command) ? !args || DAYS.has(args) : !args && READS.has(command)) {
    return { command, args };
  }
  return null;
}

async function readList(kv) {
  const list = JSON.parse((await kv.get(MISS_KEY)) ?? "[]");
  if (!Array.isArray(list)) throw new Error("Geçersiz hata listesi");
  return list;
}
export async function loadMisses(kv) {
  try { return await readList(kv); } catch { return []; }
}
const save = (kv, list) => kv.put(MISS_KEY, JSON.stringify(list.slice(-MAX_MISSES)), { expirationTtl: MISS_TTL });

export async function noteMiss(kv, message, history, nowMs) {
  const last = history.at(-1);
  if (!last || !MISSED.test(plain(message))) return false;
  const list = await readList(kv);
  list.push({ at: nowMs, u: String(last.u).slice(0, 300), a: String(last.a).slice(0, 500), why: String(message).slice(0, 200) });
  await save(kv, list);
  return true;
}

function teachable(message) {
  const key = phrase(message);
  return key.length >= 4 && String(message).length < 300 && !MISSED.test(key)
    && !/^(evet|hayir|tamam|olur|onayla|iptal|vazgec|aynen|yap)$/.test(key);
}

export async function learnedRead(kv, message) {
  if (!teachable(message)) return null;
  const key = phrase(message);
  const hit = (await loadMisses(kv)).findLast(m => m?.route && phrase(m.u) === key);
  return hit ? readCommand(hit.route) : null;
}

export async function cmdHatalar(args, ctx) {
  const input = plain(args).replace(/\s+/g, " ");
  try {
    if (/^(sil|temizle)$/.test(input)) {
      await ctx.kv.delete(MISS_KEY);
      return "🧹 Yanlış anlama listesi ve eşleşmeler silindi.";
    }
    const list = await readList(ctx.kv);
    if (!list.length) return '👍 Kayıtlı bir yanlış anlama yok. "Yanlış anladın" dediğinde önceki mesaj buraya düşer.';
    if (input) {
      const m = /^(ogret|unut) ([1-9]\d?)(?: (.+))?$/.exec(input);
      if (!m || (m[1] === "unut" && m[3])) return hint;
      const item = list.at(-Number(m[2]));
      if (!item) return "Bu numarada kayıt yok. /hatalar ile listeye bak.";
      const cmd = m[1] === "ogret" ? readCommand(m[3] ?? "") : null;
      if (m[1] === "ogret" && !cmd) return "Yalnızca desteklenen bilgi sorguları öğretilebilir.\n" + hint;
      if (cmd && !teachable(item.u)) return "Bu ifadeyi eşleştiremiyorum. Daha açık bir soru kullan.";
      const key = phrase(item.u);
      for (const row of list) if (phrase(row.u) === key) delete row.route;
      if (cmd) item.route = "/" + cmd.command + (cmd.args ? " " + cmd.args : "");
      await save(ctx.kv, list);
      return cmd ? `✅ “${esc(item.u)}” için <code>${item.route}</code> kullanacağım.` : "Eşleşmeyi kaldırdım.";
    }
    const lines = [`🤔 <b>Yanlış anladığım mesajlar</b> (${list.length}, son 10)`];
    for (const [i, m] of list.slice(-10).reverse().entries()) {
      const route = readCommand(m.route ?? "") ? `\nÖğretilen: <code>${esc(m.route)}</code>` : "";
      const row = `<b>${i + 1}. ${fmtDateTime(m.at)}</b>\nSen: ${esc(m.u)}\nJarvis: ${esc(m.a.slice(0, 200))}\nSonra: <i>${esc(m.why)}</i>${route}`;
      if (lines.join("\n\n").length + row.length + hint.length > 3950) break;
      lines.push(row);
    }
    return [...lines, hint].join("\n\n");
  } catch {
    return "Hata listesine erişemedim. Biraz sonra tekrar dene.";
  }
}
