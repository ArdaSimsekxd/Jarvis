// Yapay zekâya soru sormanın ortak parçaları (planlayıcı, hafıza ve tarihler kullanır).

// Metin içinden JSON nesnesini çıkarır; olmazsa null
export function looseJson(raw) {
  if (raw && typeof raw === "object") return raw;
  const s = String(raw ?? "");
  try {
    return JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

// Workers AI modellerinin cevabındaki yazı. Modeller farklı biçimde döner: Llama { response }, yeni modeller
// OpenAI gibi { choices: [{ message: { content } }] }, gpt-oss { output_text } ya da { output: [düşünme, mesaj] }.
// Düşünen modellerin düşünme bölümü (<think>…</think>, Gemma'nın <|channel>thought…<channel|>) atılır.
const after = (s, tag) => (s.includes(tag) ? s.slice(s.lastIndexOf(tag) + tag.length) : s);
export function aiText(out) {
  if (typeof out === "string") return after(after(out.replace(/<think>[\s\S]*?(<\/think>|$)/g, ""), "</think>"), "<channel|>").trim();
  const message = Array.isArray(out?.output) ? out.output.find((o) => o?.type === "message") : undefined;
  const text = out?.response
    ?? out?.choices?.[0]?.message?.content
    ?? out?.output_text
    ?? (Array.isArray(message?.content) ? message.content.find((c) => typeof c?.text === "string")?.text : undefined);
  return typeof text === "string" ? aiText(text) : "";
}

export async function ask(ctx, messages, options) {
  const out = await ctx.ai.chat(messages, options);
  if (out === undefined || out === null || out === "") throw new Error("boş cevap");
  return out;
}

// Ücretsiz günlük hak bittiğinde Workers AI'ın verdiği hata (kod 3036)
export const isQuotaError = (err) => /\b3036\b|daily free allocation/i.test(String(err?.message ?? err ?? ""));

const BACKUP_BUDGET_MS = 14000;   // asıl model bu süreyi yediyse yedek denenmez: Telegram'ın 30 saniyesi dolar
const BACKUP_MIN_MS = 3000;

// JSON kalıbıyla sorar; model kalıbı tutturamazsa kalıpsız bir kez daha sorar.
// yedek: Workers AI cevap veremezse Gemini'ye gidecek, özel veri içermeyen mesajlar (gemini.js). Verilmezse yedeğe sorulmaz.
export async function askJson(ctx, messages, schema, maxTokens, yedek = null) {
  const started = Date.now();
  try {
    try {
      return await ask(ctx, messages, { schema, maxTokens });
    } catch (err) {
      if (isQuotaError(err)) throw err;
      return await ask(ctx, messages, { maxTokens });
    }
  } catch (err) {
    const timeoutMs = BACKUP_BUDGET_MS - (Date.now() - started);
    if (!yedek || !ctx.ai.yedek || timeoutMs < BACKUP_MIN_MS) throw err;
    try {
      return await ctx.ai.yedek(yedek, { maxTokens, timeoutMs });
    } catch (err2) {
      console.error("yedek model cevap vermedi", err2?.message);
      throw err;
    }
  }
}

