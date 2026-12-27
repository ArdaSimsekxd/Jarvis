// Yalnızca kullanıcının isteğiyle okunur. Bilgisayarın güç durumuna dokunmaz.
import { dateKey, esc, fmtDate, plain } from "./logic.js";
import { readStudyDay } from "./study_review.js";
import { getGoal } from "./hedef.js";

export function dayEndRequest(text) {
  return /^(?:jarvis[, ]+)?(?:gunu kapat(?:alim)?|gun sonu (?:ozeti|ozetimi goster|alalim)|bugunu degerlendirelim)[.!?]*$/
    .test(plain(text).replace(/\s+/g, " "));
}

const label = (value, limit = 80) => esc(Array.from(String(value).trim().replace(/\s+/g, " ")).slice(0, limit).join(""));

async function assignment(ctx, id) {
  if (!ctx.canvas) return null;
  const [course, task] = id.split(":");
  const a = await ctx.canvas(`courses/${course}/assignments/${task}?include[]=submission`);
  if (String(a?.id) !== task || String(a.course_id) !== course) return null;
  const sub = a.submission;
  let status = "";
  if (sub?.excused === true) status = "Canvas’ta muaf";
  else if (Number.isFinite(Date.parse(sub?.submitted_at)) || sub?.workflow_state === "submitted") status = "Canvas’ta teslim edildi";
  return { name: a.name && label(a.name), status };
}

async function studyLines(ctx) {
  const day = dateKey(ctx.now);
  const { plan, review, answer, ids, valid } = await readStudyDay(ctx.kv, day);
  if (!ids.length) return ["Bugüne ait kayıtlı çalışma planı yok."];
  const details = await Promise.all(ids.map(id => assignment(ctx, id).catch(() => null)));
  const rows = ids.map((id, i) => {
    const a = details[i];
    const number = review?.includes(id) ? (i + 1) + ". " : "• ";
    const name = a?.name || (review?.includes(id) ? "Akşam listesindeki çalışma" : "Sabah planı #" + (plan.indexOf(id) + 1));
    const state = valid && answer.done.includes(id) ? "Çalışmayı bitirdin" :
      valid && answer.left.includes(id) ? "Çalışma kaldı" : "Çalışma durumu bilinmiyor";
    return number + [name, state, a?.status].filter(Boolean).join(" · ");
  });
  if (details.some(a => !a)) rows.push("Bazı Canvas kayıtlarına ulaşamadım.");
  if (answer !== null && !valid) rows.push("Çalışma yanıtını doğrulayamadım.");
  if (review && !valid) rows.push("Akşam listesinden bitirdiklerini /calisma 1 gibi bildirebilirsin. Hepsi için /calisma hepsi, hiçbiri için /calisma hiçbiri yaz.");
  return rows;
}

async function goalLines(ctx) {
  const item = await getGoal(ctx);
  if (!item) return ["Bu hafta seçilmiş bir hedef yok."];
  const today = dateKey(ctx.now);
  if (!Array.isArray(item.days) || typeof item.daily !== "boolean" || !item.title || !item.step) throw Error();
  const done = item.days.includes(today);
  const earlier = !item.daily && item.days.some(d => d < today);
  const status = done ? "Bugün tamamladın." : earlier ? "Bu adımı hafta içinde daha önce tamamladın." :
    "Bugün için tamamlanma kaydı yok. Bitirdiysen /hedef bitti yaz.";
  return [label(item.title, 100) + " · " + label(item.step, 100), status];
}

async function resumeLine(ctx) {
  const result = await ctx.pc.call("resume", { action: "get" });
  if (result?.item === null) return "";
  if (!result?.item?.text) throw Error();
  return "📍 <b>Kaldığın yer</b>\n" + label(result.item.text, 160);
}

export async function cmdDayEnd(ctx) {
  const [study, goal, resume] = await Promise.all([
    studyLines(ctx).catch(() => ["Bugünkü çalışma kayıtlarını doğrulayamadım."]),
    goalLines(ctx).catch(() => ["Kişisel hedef kaydını doğrulayamadım."]),
    resumeLine(ctx).catch(() => "Kaldığın yeri doğrulayamadım."),
  ]);
  return [`🌙 <b>Gün sonu · ${fmtDate(ctx.now)}</b>`,
    "📚 <b>Ders çalışması</b>\n" + study.join("\n"),
    "🎯 <b>Kişisel hedef</b>\n" + goal.join("\n"), resume].filter(Boolean).join("\n\n");
}
