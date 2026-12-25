// Yedek yapay zekâ: Workers AI cevap veremezse (kota dolması, hata) Groq'a sorulur. Anahtar GROQ_API_KEY secret'ı;
// yoksa ctx.ai.yedek de yoktur. Gizlilik: buraya yalnızca çağıranın ayrıca hazırladığı temiz mesajlar gelir (ownTurns, sohbet.js):
// kullanıcının kendi yazdıkları. Not, mail, ödev, profil, fotoğraf içeriği ya da Jarvis'in eski cevapları hiç gönderilmez.
// Groq'un sınırı model başına dakikada 8.000 token: planlayıcının istemi bunun yarısını yer, bu yüzden sohbeti ayrı model yazar.
import { aiText } from "./ai.js";

const URL_CHAT = "https://api.groq.com/openai/v1/chat/completions";
export const GROQ_MODEL = "openai/gpt-oss-120b";
export const GROQ_CHAT_MODEL = "qwen/qwen3.8-27b";
const MIN_TOKENS = 1500;   // gpt-oss'un düşünmesi de bu sınırdan harcanabilir; düşük sınır cevabı yarıda keser

// Düşünme cevabı geciktirir ve sınırdan yer: gpt-oss'ta en aza indirilir, Qwen'de kapatılır
const thinking = (model) => (/gpt-oss/.test(model) ? { reasoning_effort: "low", include_reasoning: false }
  : /qwen/.test(model) ? { reasoning_effort: "none" } : {});

// JSON kalıbı gönderilmez: istenen biçim yönergede yazar, cevabı looseJson okur. Hata yalnızca durum kodudur (gövde mesajı içerebilir).
export async function askGroq(fetchFn, key, model, messages, { maxTokens = 0, timeoutMs = 12000 } = {}) {
  const res = await fetchFn(URL_CHAT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages, max_completion_tokens: Math.max(maxTokens, MIN_TOKENS), ...thinking(model) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const text = aiText(await res.json());
  if (!text) throw new Error("Groq boş cevap verdi");
  return text;
}
