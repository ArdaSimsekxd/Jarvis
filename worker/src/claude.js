// Güçlü sohbet modeli: Anthropic'in Claude Sonnet'i. ANTHROPIC_API_KEY secret'ı varsa sohbet (chatAnswer) ve ders dosyası (dosya.js)
// cevaplarını yazar; çağıran bunu { guclu: true } ile ister (index.js strongTalk). Cevap veremezse aynı mesaj Workers AI'a gider.
// Ücretlidir: harcama PcHub'da ay ay sayılır, AYLIK_USD dolunca ay sonuna kadar hiç sorulmaz.
// Gizlilik: mail, harcama gibi okunan sonuçlar (speakResults), fotoğraf içeriği, Gmail taslağı ve gece notu (tanima.js) buraya gelmez.
// Repoda npm paketi olmadığı için SDK yerine düz fetch kullanılır (groq.js gibi).
import { dateKey } from "./logic.js";

const URL_MESSAGES = "https://api.anthropic.com/v1/messages";
export const CLAUDE_MODEL = "claude-sonnet-5-6";
const USD_IN = 2 / 1e6, USD_OUT = 10 / 1e6;   // token başına fiyat; model değişirse bunlar da değişir
export const AYLIK_USD = 3;
const MIN_TOKENS = 4000;          // düşünme de bu sınırdan harcanır ve kapatılamaz; düşük sınır cevabı yarıda keser
const CLAUDE_MS = 14000;
const GERI_MS = 6000;             // Claude cevap veremezse Workers AI'a kalması gereken süre

export const ayKey = (nowMs) => dateKey(nowMs).slice(0, 7);

// Claude'a ayrılabilecek süre; yedeğe yer kalmıyorsa 0
export const claudeSuresi = (timeoutMs) => (timeoutMs - GERI_MS < 5000 ? 0 : Math.min(CLAUDE_MS, timeoutMs - GERI_MS));

// Döner: { text, usd }. Reddedilen ya da boş cevapta text boştur ama ücreti sayılır.
// Hata metni yalnızca durum kodudur (gövde mesajı içerebilir). err.usd: cevabı alınamayan isteğin en yüksek olası ücreti.
export async function askClaude(fetchFn, key, messages, { maxTokens = 0, timeoutMs = CLAUDE_MS } = {}) {
  const max_tokens = Math.max(maxTokens, MIN_TOKENS);
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const turns = messages.filter((m) => m.role !== "system");
  while (turns[0]?.role === "assistant") turns.shift();   // ilk mesaj kullanıcınınki olmak zorunda
  const body = JSON.stringify({ model: CLAUDE_MODEL, max_tokens, ...(system ? { system } : {}), messages: turns, output_config: { effort: "low" } });
  let res, out;
  try {
    res = await fetchFn(URL_MESSAGES, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21" },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) out = await res.json();
  } catch (err) {
    throw Object.assign(new Error(err?.name === "TimeoutError" ? "Claude zaman aşımı" : "Claude bağlantı hatası"), { usd: (body.length / 2) * USD_IN + max_tokens * USD_OUT });
  }
  if (!res.ok) throw new Error(`Claude ${res.status}`);
  const u = out?.usage ?? {};
  const girdi = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  const text = out?.stop_reason === "refusal" ? "" : (Array.isArray(out?.content) ? out.content : [])
    .filter((b) => b?.type === "text").map((b) => b.text).join("").trim();
  return { text, usd: girdi * USD_IN + (u.output_tokens ?? 0) * USD_OUT };
}

// Aylık sayaç: { ay, usd, n }. Ay değişince sıfırlanır. doldu: sınır bu çağrıyla aşıldıysa true (ayda bir kez)
export function addClaude(state, { ay, usd = 0 }) {
  const s = state?.ay === ay ? { ...state } : { ay, usd: 0, n: 0 };
  const once = s.usd, ek = Math.max(0, Number(usd) || 0);
  if (ek) { s.usd = Math.round((s.usd + ek) * 1e6) / 1e6; s.n += 1; }
  return { state: s, doldu: once < AYLIK_USD && s.usd >= AYLIK_USD };
}

const dolar = (n) => `${n.toFixed(2).replace(".", ",")} $`;

// /kota ve /durum satırı
export function claudeLine(s) {
  if (!s) return "✨ Claude: harcama sayacı okunamadı; okunana kadar cevapları ücretsiz model yazar.";
  return `✨ Claude (bu ay): yaklaşık ${dolar(s.usd)} / ${dolar(AYLIK_USD)}, ${s.n} cevap${s.usd >= AYLIK_USD ? ". Sınır doldu, ay sonuna kadar ücretsiz model yazıyor" : ""}.`;
}
