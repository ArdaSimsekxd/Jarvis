// Yanlış anlaşılan mesajlar: kullanıcı "yanlış anladın", "onu sormadım" deyince önceki soru ve cevap kaydedilir.
// Haftada bir /hatalar ile bakılır; planlayıcıdaki gerçek hatalar buradan bulunur ve test örneğine dönüşür.
// İçerik loglara yazılmaz (repo açık), yalnızca KV'de durur.
import { esc, fmtDateTime, plain } from "./logic.js";

export const MISS_KEY = "ai:hatalar";
export const MAX_MISSES = 50;
const MISS_TTL = 60 * 24 * 60 * 60;   // 60 gün bakılmazsa kendiliğinden silinir

// "yanlış anladın", "beni anlamadın", "onu sormadım", "öyle demedim", "alakasız"
export const MISSED = /\b(yanlis anla|beni anlamad|anlamadin|onu sormad|bunu sormad|oyle demed|bunu demed|alakasiz|alakasi yok|yanlis cevap)/;

export async function loadMisses(kv) {
  try {
    const list = JSON.parse((await kv.get(MISS_KEY)) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Mesaj bir "yanlış anladın" ise önceki turu kaydeder. Cevabı değiştirmez: mesaj yine normal işlenir.
export async function noteMiss(kv, message, history, nowMs) {
  const last = history.at(-1);
  if (!last || !MISSED.test(plain(message))) return false;
  const list = await loadMisses(kv);
  list.push({ at: nowMs, u: String(last.u).slice(0, 300), a: String(last.a).slice(0, 500), why: String(message).slice(0, 200) });
  await kv.put(MISS_KEY, JSON.stringify(list.slice(-MAX_MISSES)), { expirationTtl: MISS_TTL });
  return true;
}

export async function cmdHatalar(args, ctx) {
  if (/^(sil|temizle)$/.test(plain(args).trim())) {
    await ctx.kv.delete(MISS_KEY);
    return "🧹 Yanlış anlama listesi silindi.";
  }
  const list = await loadMisses(ctx.kv);
  if (!list.length) return "👍 Kayıtlı bir yanlış anlama yok. \"Yanlış anladın\" dediğinde önceki mesaj buraya düşer.";
  const rows = list.slice(-10).reverse().map((m) => `<b>${fmtDateTime(m.at)}</b>\nSen: ${esc(m.u)}\nJarvis: ${esc(m.a.slice(0, 200))}\nSonra: <i>${esc(m.why)}</i>`);
  return `🤔 <b>Yanlış anladığım mesajlar</b> (${list.length}, son 10)\n\n${rows.join("\n\n")}\n\nSilmek için: <code>/hatalar sil</code>`;
}
