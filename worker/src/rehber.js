import { dateKey, plain } from "./logic.js";

// Python özetleri de aynı tarihi okur. Tur kaydının güncellenmesi bu tercihi ezmemeli.
const KEY = "guide:muted";

export function muteRequest(text) {
  return /^(?:jarvis[, ]+)?bugun (?:bana )?(?:onerme|oneri (?:verme|gonderme|yapma))[.!]*$/.test(plain(text).replace(/\s+/g, " "));
}

export async function muted(ctx) {
  return (await ctx.kv.get(KEY)) === dateKey(ctx.now);
}

export async function muteToday(ctx) {
  try {
    await ctx.kv.put(KEY, dateKey(ctx.now), { expirationTtl: 86400 });
    return "Bugün kendiliğimden öneri göndermeyeceğim; telefona da yalnız hatırlatma, çıkış ve deprem gibi önemli bildirimler gelecek, diğerleri sohbette durur. Türkiye saatiyle gece yarısında bu ara bitecek.";
  } catch {
    return "Bugünkü önerileri durduramadım. Biraz sonra tekrar dener misin?";
  }
}
