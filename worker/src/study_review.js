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
      // Dünkü listeye gece yarısından sonra gelen yanıt kaydedilmez (soru "gece yarısından önce" der); bunu açıkça söyle
      const late = validStudyIds(JSON.parse(await ctx.kv.get("study:review:" + dateKey(ctx.now - 86400000))));
      return late ? "Dünkü çalışma listesinin yanıt süresi gece yarısı doldu, yanıtını kaydetmedim. Kalanları bugünkü planda değerlendireceğim."
        : "Bugüne ait akşam çalışma listesi yok. Liste geldikten sonra yanıtlayabilirsin.";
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
    await ctx.kv.put("study:answer:" + day, JSON.stringify({ done, left }), { expirationTtl: 8 * 86400 });
    return "✅ " + done.length + "/" + ids.length + " çalışma tamamlandı. " +
      (left.length ? "Kalanlardan teslim süresi devam edenleri yarınki plan için değerlendireceğim. " : "") +
      "Canvas teslim durumunu değiştirmedim.";
  } catch {
    return "Çalışma kaydını doğrulayamadım. Biraz sonra tekrar dene.";
  }
}

// Gün ve hafta özetlerinde aynı sıra ve aynı doğrulama kullanılır.
export async function readStudyDay(kv, day) {
  const [plan, review, answer] = await Promise.all(["plan", "review", "answer"].map(async kind => {
    const raw = await kv.get(`study:${kind}:${day}`);
    return raw == null ? null : JSON.parse(raw);
  }));
  if ((plan !== null && !validStudyIds(plan)) || (review !== null && !validStudyIds(review))) throw Error();
  // Akşam listesi sabah planından düşen teslimleri içermeyebilir. Numaraları değiştirme.
  const ids = [...(review ?? []), ...(plan ?? []).filter(id => !review?.includes(id))];
  if (ids.length > 3 || (answer && !review)) throw Error();
  const valid = review !== null && Array.isArray(answer?.done) && Array.isArray(answer?.left) &&
    validStudyIds([...answer.done, ...answer.left]) && answer.done.length + answer.left.length === review?.length &&
    review.every(id => answer.done.includes(id) || answer.left.includes(id));
  return { plan, review, answer, ids, valid };
}
