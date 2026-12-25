// Yapay zekâ kotası: Workers AI ücretsiz planda günde 10.000 "neuron" verir. Kota 00:00 UTC'de, yani Türkiye'de 03:00'te yenilenir.
// Cloudflare harcamayı bota anlık söylemez. Bu yüzden her çağrıdan sonra tahmin edilir: modelin bildirdiği token sayısı
// (bildirmezse yazının uzunluğu) Cloudflare'in fiyat tablosuyla çarpılır. Sayaç PcHub'da durur, KV'nin günlük yazma sınırını harcamaz.
// Bütün yapay zekâ çağrıları index.js'teki aiRun'dan geçer.
import { aiText } from "./ai.js";
import { claudeLine } from "./claude.js";

export const DAILY_NEURONS = 10000;
export const WARN_SHARE = 0.8;    // bu orana gelince günde bir kez Telegram'dan uyarılır
// Normal cümleyle yazılan bir mesajın kabaca maliyeti (Gemma): planlayıcı ~36 (istemi uzun) + cevabı yazan sohbet modeli ~20.
// İş isteyen mesajın sonucu da sohbet modeliyle anlatıldığı için iki tür mesaj aşağı yukarı aynı tutar. Kalan mesaj sayısı için.
export const MESSAGE_NEURONS = 60;

// neuron / milyon token: [girdi, çıktı]. Kaynak: developers.cloudflare.com/workers-ai/platform/pricing (Kasım 2026).
// wrangler.toml'da model değişirse buraya da eklenmeli (test denetler). Bilinmeyen model en pahalıyla sayılır.
export const PRICES = {
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast": [26668, 204805],
  "@cf/google/gemma-4-26b-a4b-it": [9091, 27273],
  "@cf/meta/llama-4-scout-17b-16e-instruct": [24545, 77273],
  "@cf/meta/llama-3.2-11b-vision-instruct": [4410, 61493],
  "@cf/qwen/qwen3-30b-a3b-fp8": [4625, 30475],
  "@cf/openai/gpt-oss-20b": [18182, 27273],
  "@cf/mistralai/mistral-small-3.1-24b-instruct": [31876, 50488],
  "@cf/zai-org/glm-4.7-flash": [5500, 36400],
  "@cf/baai/bge-m3": [1075, 0],   // anlamsal bellek gömmeleri (anlam.js)
};
const FALLBACK_PRICE = [26668, 204805];
const SPEECH_PER_MINUTE = 46.63;   // whisper-large-v3-turbo, ses dakikası başına
const CHARS_PER_TOKEN = 3;         // model token sayısını bildirmezse Türkçe yazı için kaba oran
const IMAGE_TOKENS = 1600;         // model bildirmezse bir fotoğrafın kabaca token karşılığı
const AUDIO_BYTES_PER_SEC = 4000;  // süre bilinmezse: Telegram sesli mesajı (Opus) saniyede ~4 KB

// Kotanın günü UTC'dir: Cloudflare sayacı 00:00 UTC'de sıfırlar
export const quotaDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export { isQuotaError } from "./ai.js";

function inputTokens(input) {
  if (typeof input?.prompt === "string") return input.prompt.length / CHARS_PER_TOKEN;
  if (Array.isArray(input?.text)) return input.text.reduce((n, t) => n + String(t).length, 0) / CHARS_PER_TOKEN;   // gömme
  let chars = 0, images = 0;
  for (const m of Array.isArray(input?.messages) ? input.messages : []) {
    if (typeof m?.content === "string") chars += m.content.length;
    for (const part of Array.isArray(m?.content) ? m.content : []) {
      if (part?.type === "text") chars += String(part.text ?? "").length;
      else images += 1;
    }
  }
  return chars / CHARS_PER_TOKEN + images * IMAGE_TOKENS;
}

function outputText(out) {
  const text = aiText(out);
  if (text) return text;
  return typeof out?.response === "object" && out.response ? JSON.stringify(out.response) : "";   // JSON kalıbında cevap nesne olabilir
}

// Bir çağrının yaklaşık neuron maliyeti
export function callNeurons(model, input = {}, out = null) {
  if (input?.audio !== undefined) {
    const sec = Number(out?.transcription_info?.duration) || (String(input.audio).length * 0.75) / AUDIO_BYTES_PER_SEC;
    return (sec / 60) * SPEECH_PER_MINUTE;
  }
  const [perIn, perOut] = PRICES[model] ?? FALLBACK_PRICE;
  const tokensIn = Number(out?.usage?.prompt_tokens) || inputTokens(input);
  const tokensOut = Number(out?.usage?.completion_tokens) || outputText(out).length / CHARS_PER_TOKEN;
  return (tokensIn * perIn + tokensOut * perOut) / 1e6;
}

// Günlük sayaç: { day, n, calls, warned, full }. Gün değişince sıfırlanır.
// warn: sayaç bu çağrıyla %80'i geçtiyse true (günde bir kez). full: Cloudflare "kota bitti" dediyse.
export function addUse(state, { day, n = 0, full = false } = {}) {
  const s = state && state.day === day ? { ...state } : { day, n: 0, calls: 0, warned: false, full: false };
  if (full) {
    s.full = true;
  } else {
    s.n = Math.round((s.n + Math.max(0, Number(n) || 0)) * 10) / 10;
    s.calls += 1;
  }
  const warn = !s.warned && !s.full && s.n >= DAILY_NEURONS * WARN_SHARE;
  if (warn || s.full) s.warned = true;
  return { state: s, warn };
}

const thousands = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

function left(state) {
  const rest = Math.max(0, DAILY_NEURONS - (state?.n ?? 0));
  return `~${Math.floor(rest / MESSAGE_NEURONS)} mesaj`;
}

// /durum'daki satır
export function quotaLine(state, nowMs) {
  const s = state?.day === quotaDay(nowMs) ? state : null;
  if (s?.full) return "📊 Bugünkü kota: doldu. Gece 03:00'te yenilenir; komutlar yine çalışıyor.";
  if (!s?.n) return `📊 Bugünkü kota: henüz harcanmadı (günde ${thousands(DAILY_NEURONS)} neuron, gece 03:00'te yenilenir)`;
  const used = Math.min(s.n, DAILY_NEURONS);
  const pct = Math.min(100, Math.round((used / DAILY_NEURONS) * 100));
  return `📊 Bugünkü kota: yaklaşık %${pct} kullanıldı (${thousands(used)} / ${thousands(DAILY_NEURONS)} neuron, ${s.calls} çağrı). `
    + `Kalan: ${left(s)}. Gece 03:00'te yenilenir.`;
}

// "/kota": yalnızca bugünkü harcama. /durum'un aksine yapay zekâya deneme sorusu sormaz, kota harcamaz.
export async function cmdKota(args, ctx) {
  if (!ctx.quota) return "📊 Kota sayılmıyor: yapay zekâ ya da sayacı kurulu değil.";
  const use = await ctx.quota().catch(() => undefined);
  const line = use === undefined ? "📊 Kota sayacı şu an okunamadı, birazdan yeniden sorar mısın?" : quotaLine(use, ctx.now);
  return ctx.ai?.claude ? `${line}\n${claudeLine(await ctx.ai.claude.harcama().catch(() => null))}` : line;
}

// %80'i geçince giden uyarı
export function quotaWarning(state) {
  const pct = Math.min(100, Math.round(((state?.n ?? 0) / DAILY_NEURONS) * 100));
  return `⚠️ <b>Yapay zekâ kotası azalıyor</b>: bugünkü ücretsiz hakkından yaklaşık %${pct} kullanıldı. Kalan: ${left(state)}. `
    + "Gece 03:00'te yenilenir; dolarsa komutlar yine çalışır. Ayrıntı: /durum";
}
