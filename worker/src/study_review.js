import { dateKey, plain } from "./logic.js";

export function validStudyIds(ids) {
  return Array.isArray(ids) && ids.length > 0 && ids.length <= 3 && new Set(ids).size === ids.length &&
    ids.every(id => typeof id === "string" && /^\d+:\d+$/.test(id));
}

// Numaralar akşam mesajındaki sırayı izler. Her cevap bir öncekinin yerini alır.
export async function cmdCalisma(args, ctx) {
  const day = dateKey(ctx.now);
  const answer = plain(args);
  try {
    const ids = JSON.parse(await ctx.kv.get("study:review:" + day));
    if (!validStudyIds(ids)) {
      return "Bugüne ait akşam çalışma listesi yok. Liste geldikten sonra yanıtlayabilirsin.";
    }
    let selected = [];
    if (answer === "hepsi") selected = ids;
    else if (answer !== "hicbiri") {
      const numbers = answer.split(/[\s,]+/);
      if (numbers.some(n => !/^[1-3]$/.test(n) || Number(n) > ids.length)) {
        return "Akşam listesinden bitirdiklerini yaz (ör. /calisma 1), ya da /calisma hepsi veya /calisma hiçbiri yaz.";
      }
      selected = numbers.map(n => ids[Number(n) - 1]);
    }
    const done = ids.filter(id => selected.includes(id));
    const left = ids.filter(id => !selected.includes(id));
    await ctx.kv.put("study:answer:" + day, JSON.stringify({ done, left }), { expirationTtl: 172800 });
    return "✅ " + done.length + "/" + ids.length + " çalışma tamamlandı. " +
      (left.length ? "Kalanlardan teslim süresi devam edenleri yarınki plan için değerlendireceğim. " : "") +
      "Canvas teslim durumunu değiştirmedim.";
  } catch {
    return "Çalışma kaydını doğrulayamadım. Biraz sonra tekrar dene.";
  }
}
