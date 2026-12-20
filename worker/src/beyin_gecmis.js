// Konuşma geçmişi: okunması ve kaydedilmesi (remember, rememberOwn).
// brain.js'ten taşındı; brain.js dışa aktarımlarını aynen sürdürür. Bu dosya brain.js'i içe almaz.
import { HISTORY_KEY, HISTORY_TTL } from "./beyin_sabit.js";
import { noteTurn } from "./tanima.js";
import { CHAT_TURNS } from "./sohbet.js";

export async function readJson(kv, key) {
  try {
    return JSON.parse(await kv.get(key));
  } catch {
    return null;
  }
}

export const stripTags = (html) => String(html).replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

// Sohbet modeli devam sorularını anlayabilsin diye cevaplar paragraflarıyla ve daha uzun saklanır;
// planlayıcı bunların yalnızca son 4'ünü, kısaltılmış görür (plannerPrompt).
export async function remember(ctx, history, user, answer, decision = null) {
  const short = (s, n) => stripTags(s).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, n);
  const next = [...history, { u: short(user, 600), a: short(answer, 1200), t: ctx.now, ...(decision ? { decision } : {}) }].slice(-CHAT_TURNS);
  // İki farklı anahtar. Birinin yazılamaması diğerini veya yanıtı engellemez.
  await Promise.allSettled([
    Promise.resolve().then(() => ctx.kv.put(HISTORY_KEY, JSON.stringify(next), { expirationTtl: HISTORY_TTL })),
    noteTurn(ctx.kv, next.at(-1).u, next.at(-1).a),
  ]);
}

// Jarvis'in kendiliğinden yazdıkları (inisiyatif, takip) da konuşmaya girer: kullanıcı "evet, kur" ya da "attım"
// diye cevap verince neye cevap verdiği anlaşılsın.
export async function rememberOwn(ctx, text) {
  const stored = await readJson(ctx.kv, HISTORY_KEY);
  await remember(ctx, Array.isArray(stored) ? stored : [], "(Jarvis kendiliğinden yazdı)", text);
}
