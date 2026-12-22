import { MONTH_NAMES, dateKey, esc, plain, trParts, trToMs } from "./logic.js";
import { readStudyDay } from "./study_review.js";
import { getGoal } from "./hedef.js";
import { fmtTl, monthBudgetLine, weekSpending } from "./harcama.js";
import { readFocus, weekFocus } from "./odak.js";

export function weekRequest(text) {
  return /^(?:jarvis[, ]+)?(?:(?:bu )?haftayi degerlendir(?:elim)?|haftalik (?:ozetimi goster|degerlendirme)|bu hafta nasil gecti)[.!?]*$/
    .test(plain(text).replace(/\s+/g, " "));
}

function advice(done, left, unknown, days, goalDays, hasGoal) {
  if (left) return `${left} oturumu sonraya bıraktın. Gelecek hafta ilk çalışma oturumunu iki kısa parçaya bölmeyi dene.`;
  if (unknown) return `${unknown} oturumun sonucu belirsiz. Gelecek hafta akşam listesine aynı gün yanıt vermeyi dene.`;
  if (done) return `${done} oturumu tamamladın. Gelecek hafta ilk oturumdan önce bitirmek istediğin tek işi yaz.`;
  if (hasGoal && goalDays) return `Hedefin için ${goalDays} gün ilerleme kaydettin. Gelecek hafta ilk adımı hangi gün atacağını baştan seç.`;
  if (hasGoal) return "Hedefin için henüz tamamlanma kaydı yok. Gelecek hafta ilk adımı bitirdiğinde /hedef bitti ile işaretle.";
  return days ? "Bu hafta çalışma kaydı görünmüyor. Gelecek hafta için /hedef ile tek bir küçük adım seç." : "";
}

export async function cmdWeek(ctx) {
  const { y, m, d, wd } = trParts(ctx.now);
  const offset = (wd + 6) % 7;
  const dates = Array.from({ length: offset + 1 }, (_, i) => dateKey(trToMs(y, m, d - offset + i)));
  const [records, goal, spent, budget, focus] = await Promise.all([
    Promise.allSettled(dates.map(day => readStudyDay(ctx.kv, day))),
    getGoal(ctx).catch(() => undefined),
    weekSpending(ctx.kv, dates).catch(() => undefined),
    monthBudgetLine(ctx.kv, ctx.now).catch(() => null),
    readFocus(ctx.kv).catch(() => undefined),
  ]);
  let done = 0, left = 0, unknown = 0, missing = 0, empty = 0;
  for (const record of records) {
    if (record.status === "rejected") { missing++; continue; }
    const { ids, answer, valid } = record.value;
    if (!ids.length) empty++;
    if (valid) {
      done += answer.done.length;
      left += answer.left.length;
    }
    unknown += ids.length - (valid ? answer.done.length + answer.left.length : 0);
  }
  const short = date => date.split("-").reverse().join(".");
  const lines = [`📅 <b>Haftalık değerlendirme · ${short(dates[0])} – ${short(dates.at(-1))}</b>`];
  if (done + left + unknown) {
    lines.push("", "📚 <b>Çalışma oturumları</b>", `Tamamlanan · ${done}`, `Sonraya kalan · ${left}`, `Durumu bilinmeyen · ${unknown}`);
  }
  const odak = focus && weekFocus(focus, dates);
  if (odak?.sayi) lines.push("", "⏱ <b>Odak oturumları</b>", `${odak.sayi} oturum · ${odak.dk} dk` + (odak.tamam < odak.sayi ? ` (${odak.sayi - odak.tamam} tanesi erken bitti)` : ""));
  else if (focus === undefined) lines.push("", "⏱ Odak oturumlarına ulaşamadım.");
  if (empty) lines.push(`${empty} gün için kayıtlı çalışma planı yok.`);
  if (missing) lines.push(`${missing} günün çalışma kayıtlarına ulaşamadım.`);
  let goalDays = 0;
  const active = goal && Array.isArray(goal.days) && typeof goal.title === "string" && typeof goal.step === "string";
  lines.push("", "🎯 <b>Bu haftaki kişisel hedef</b>");
  if (active) {
    const days = dates.filter(day => goal.days.includes(day));
    goalDays = days.length;
    lines.push(esc(goal.title) + " · " + esc(goal.step), days.length ?
      `Tamamlandı · ${days.map(short).join(", ")}` : "Tamamlanma durumu bilinmiyor.");
  } else lines.push(goal === null ? "Etkin hedef yok." : "Hedefi doğrulayamadım.");
  // Kayıt yoksa (null) bölüm çıkmaz; okunamazsa (undefined) söylenir.
  // Hafta iki aya yayılabilir; toplam haftanın tamamı, bütçe yalnız bu ayınki: ikisi de hangi döneme ait olduğunu söyler
  const months = [...new Set(dates.map(day => MONTH_NAMES[Number(day.slice(5, 7)) - 1]))];
  const span = months.length > 1 ? ` (${months.join(" ve ")})` : "";
  if (spent) lines.push("", "💸 <b>Harcama</b>", `Toplam · ${fmtTl(spent.total)}${span}`, `En çok · ${esc(spent.top.cat)} (${fmtTl(spent.top.kurus)})`);
  else if (spent === undefined) lines.push("", "💸 Harcamalara ulaşamadım.");
  if (budget) lines.push(...(spent ? [] : ["", "💸 <b>Harcama</b>"]), esc(budget.replace(/^Bütçe /, `${months.at(-1)} bütçesi `)));
  const tip = advice(done, left, unknown, dates.length - missing, goalDays, active);
  if (tip) lines.push("", "💡 <b>Gelecek hafta</b>", tip);
  return lines.join("\n");
}
