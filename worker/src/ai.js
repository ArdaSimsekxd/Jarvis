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

// JSON kalıbıyla sorar; model kalıbı tutturamazsa kalıpsız bir kez daha sorar.
export async function askJson(ctx, messages, schema, maxTokens) {
  try {
    const out = await ask(ctx, messages, { schema, maxTokens });
    // object: model şemaya uydu; string: şema yok sayıldı, model serbest yazdı. İçerik loglanmaz.
    console.log("JSON şemalı cevabın türü:", typeof out);
    return out;
  } catch (err) {
    if (isQuotaError(err)) throw err;
    // Canlıda hangi yolun çalıştığı görülsün diye; hata metni loglanmaz, içinde kullanıcı mesajı olabilir
    const text = String(err?.message ?? "");
    const why = text.match(/\b\d{4}\b/)?.[0] ?? (/zaman aşımı/.test(text) ? "zaman aşımı" : /boş cevap/.test(text) ? "boş cevap" : "başka hata");
    console.warn("JSON şeması kullanılamadı, şemasız soruldu:", why);
    return ask(ctx, messages, { maxTokens });
  }
}

