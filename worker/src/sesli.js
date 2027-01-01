// Telegram'da sesli Jarvis (/sesli): sesli mesaja sesli cevap, istenince ya da her sabah sesli günün özeti.
// Sesi panelin de kullandığı Google sesi üretir (ctx.tts, GOOGLE_TTS_KEY); yazılı cevap her zaman ayrıca gider.
import { gather, wakeText } from "./kestirme.js";
import { dateKey, knownHomework, plain, trParts } from "./logic.js";
import { sayText } from "./ses.js";

export const SESLI_KEY = "sesli";          // { cevap?: false, sabah?: true }
export const SABAH_KEY = "sesli:gun";      // sesli özetin gönderildiği gün
const SABAH_HOUR = 8;
// Giriş kodu, panel bağlantısı ve pano içeriği sese çevrilmez: parola olabilir, Google'a gitmesin. 🔊: "sesli gönderdim" cevabı ikinci bir ses olmasın
const GIZLI = /\/panel#|giriş kodu|^📋|^🔊/iu;

const NO_TTS = "Sesli cevap için Google sesi kurulu değil (<code>GOOGLE_TTS_KEY</code>).";

async function load(kv) {
  try { return JSON.parse((await kv.get(SESLI_KEY)) ?? "null") ?? {}; } catch { return {}; }
}

export async function sesliAcik(ctx) {
  return Boolean(ctx.tts && ctx.sendVoice) && (await load(ctx.kv)).cevap !== false;
}

// Cevapları sese çevirip Telegram'a yollar. Olmazsa sessizce vazgeçer: yazı zaten gitti.
export async function sesGonder(ctx, replies) {
  if (replies.some((r) => typeof r === "string" && GIZLI.test(r))) return false;
  const text = sayText(replies);
  if (!text) return false;
  try {
    return await ctx.sendVoice(await ctx.tts(text));
  } catch (err) {
    console.error("sesli cevap gönderilemedi", err?.message);
    return false;
  }
}

// Günün özeti: alarm kestirmesinin günaydın metni. Ödevler yalnız önbellekten okunur, Canvas'a gidilmez.
async function ozet(ctx) {
  const known = await knownHomework(ctx).catch(() => null);
  const d = await gather(ctx, { reminders: () => ctx.reminders?.pending?.() ?? [], homework: () => known?.homework ?? [] }, "uyandim");
  return wakeText(d) + (known ? "" : "\nÖdevlere bakamadım.");
}

export async function cmdSesli(args, ctx) {
  const a = plain(args).replace(/\s+/g, " ").trim();
  if (!ctx.tts || !ctx.sendVoice) return NO_TTS;
  if (/^(?:ozet|gunum|brifing)$/.test(a)) {
    const text = await ozet(ctx);
    return (await sesGonder(ctx, [text])) ? "🔊 Günün özetini sesli gönderdim." : text;
  }
  const m = /^(sabah )?(ac|kapat)$/.exec(a);
  const s = await load(ctx.kv);
  if (m) {
    s[m[1] ? "sabah" : "cevap"] = m[2] === "ac";
    await ctx.kv.put(SESLI_KEY, JSON.stringify(s));
  }
  return [`🔊 Sesli mesajına sesli cevap: <b>${s.cevap === false ? "kapalı" : "açık"}</b>`, `Her sabah 08:00'de sesli özet: <b>${s.sabah ? "açık" : "kapalı"}</b>`,
    "<code>/sesli ac</code> · <code>/sesli kapat</code> · <code>/sesli sabah ac</code> · <code>/sesli sabah kapat</code> · <code>/sesli ozet</code> (şimdi dinle)"].join("\n");
}

// Zamanlayıcı: sabah özeti açıksa 08:00-08:59 arasında bir kez. Önce işaretlenir: hata olursa her turda yeniden denenmez.
export async function checkSesli(ctx) {
  const p = trParts(ctx.now);
  if (p.hh !== SABAH_HOUR || p.mm % 10 === 0 || !ctx.tts || !ctx.sendVoice || !(await load(ctx.kv)).sabah) return null;
  const today = dateKey(ctx.now);
  if ((await ctx.kv.get(SABAH_KEY)) === today) return null;
  await ctx.kv.put(SABAH_KEY, today, { expirationTtl: 2 * 24 * 3600 });
  return sesGonder(ctx, [await ozet(ctx)]);
}

// "Günümü sesli anlat", "sabah özetini sesli oku" → /sesli ozet
export function sesliRequest(text) {
  const s = plain(text).replace(/[.!?]+$/, "").replace(/^(?:hey )?jarvis,? /, "").trim();
  return /^(?:gunumu|bugunumu|gunun ozetini|gunluk ozetimi|sabah ozetini) (?:bana )?sesli (?:anlat|oku|soyle|gonder)(?:ir misin|ur misun|r misin)?$/.test(s) ? "ozet" : null;
}
