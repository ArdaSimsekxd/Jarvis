// Yedek yapay zekâ: Workers AI cevap veremezse (kota dolması, hata) Google Gemini'ye sorulur. Anahtar GEMINI_API_KEY secret'ı;
// yoksa ctx.ai.yedek de yoktur. Gizlilik: buraya yalnızca çağıranın ayrıca hazırladığı temiz mesajlar gelir (ownTurns, sohbet.js):
// kullanıcının kendi yazdıkları. Not, mail, ödev, profil, fotoğraf içeriği ya da Jarvis'in eski cevapları hiç gönderilmez.
import { aiText } from "./ai.js";

const URL_CHAT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
export const GEMINI_MODEL = "gemini-3.5-flash-lite";
const MIN_TOKENS = 2000;   // düşünme de bu sınırdan harcanır; düşük sınır cevabı yarıda keser

// JSON kalıbı gönderilmez: istenen biçim yönergede yazar, cevabı looseJson okur. Hata yalnızca durum kodudur (gövde mesajı içerebilir).
export async function askGemini(fetchFn, key, model, messages, { maxTokens = 0, timeoutMs = 12000 } = {}) {
  const res = await fetchFn(URL_CHAT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: model || GEMINI_MODEL, messages, max_tokens: Math.max(maxTokens, MIN_TOKENS) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const text = aiText(await res.json());
  if (!text) throw new Error("Gemini boş cevap verdi");
  return text;
}
