// Sorun kaydı: Jarvis'in kendi fark ettiği hatalar (planlayıcı işlem seçmedi, yapay zekâ cevap vermedi, "yanlış anladın"...).
// Günlük Claude görevi bunları /sorunlar'dan okur, teste çevirir ve düzeltme PR'ı açar.
// Liste KV'de değil PcHub'da durur: her mesajda yazılabilir, KV'nin günlük 1.000 yazma sınırı buna yetmez.
// Kayıt hiçbir zaman cevabı bozmaz: noteProblem hatayı yutar.

export const PROBLEM_KINDS = ["ai-down", "ai-quota", "rescued", "stalled", "leak", "miss"];
export const PROBLEM_MAX = 100;
export const PROBLEM_DAYS = 30;
const DAY_MS = 86400000;
const LIMITS = { msg: 300, reply: 500, detail: 200 };

const cut = (value, n) => String(value ?? "").slice(0, n);

// Saf: yeni kaydı ekler, 30 günden eskileri ve 100'ü aşanları atar. Bilinmeyen tür listeyi değiştirmez.
export function addProblem(list, item, now) {
  const rows = Array.isArray(list) ? list : [];
  if (!PROBLEM_KINDS.includes(item?.kind)) return rows;
  const entry = { at: now, kind: item.kind, msg: cut(item.msg, LIMITS.msg), reply: cut(item.reply, LIMITS.reply), detail: cut(item.detail, LIMITS.detail) };
  return [...rows, entry].filter((p) => p.at > now - PROBLEM_DAYS * DAY_MS).slice(-PROBLEM_MAX);
}

export const problemsSince = (list, since) => (Array.isArray(list) ? list : []).filter((p) => p.at > since);

// ctx.problem yoksa (eval, yerel deneme) hiçbir şey yapmaz. Mesaj metni loga yazılmaz.
export async function noteProblem(ctx, item) {
  if (!ctx?.problem) return;
  try {
    await ctx.problem(item);
  } catch (err) {
    console.error("sorun kaydedilemedi", err?.message);
  }
}

const digest = async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

// İki anahtar özetlenip bayt bayt karşılaştırılır: uzunluk ve süre anahtardan bilgi sızdırmaz.
async function sameKey(given, real) {
  const [a, b] = await Promise.all([digest(given), digest(real)]);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

// GET /sorunlar?since=<ms>: günlük Claude görevi okur. Yalnız SORUN_KEY ile açılır; panel anahtarı burada geçmez.
export async function serveProblems(request, env, read) {
  if (!env.SORUN_KEY || !env.PC) return new Response("Not found", { status: 404 });
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  if (!(await sameKey(request.headers.get("Authorization") ?? "", `Bearer ${env.SORUN_KEY}`))) return new Response("Unauthorized", { status: 401 });
  const since = Number(new URL(request.url).searchParams.get("since")) || 0;
  const result = await read(since);
  // PcHub hata verince pcCall {error} döndürür; bunu "sorun yok" diye okumasın diye 502
  if (!Array.isArray(result?.items)) return new Response("Bad gateway", { status: 502 });
  return Response.json(result);
}
