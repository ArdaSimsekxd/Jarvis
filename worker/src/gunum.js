// Türkiye saatine göre tek günlük plan. Öneri takvime yazılmaz.
import { dateKey, esc, fmtDate, plain, trParts, trToMs } from "./logic.js";
import { lessonsFor } from "./panel.js";
import { getGoal, goalDone } from "./hedef.js";
import { loadItems } from "./aklimda.js";
import { countdownText, daysLeft, examAt, examLabel, upcomingExams } from "./sinav.js";
import { devamWarnings } from "./devam.js";
import { worldReader } from "./dunya.js";
import { fmtTl } from "./harcama.js";
import { risks } from "./kurallar.js";

const DIKKAT_MAX = 3;   // Dikkat bloğu en fazla bu kadar satır

const MIN = 60000;
const two = n => String(n).padStart(2, "0");
function time(ms) {
  const p = trParts(ms);
  return two(p.hh) + ":" + two(p.mm);
}
const label = t => esc(Array.from(String(t)).slice(0, 72).join("").replace(/\s+/g, " "));

// Süreli etkinliklerin birleşimini atla. Hatırlatmaların ve teslimlerin üzerinden geçme.
export function studyWindow(events, start, end) {
  const block = 45 * MIN;
  let from = Math.ceil(start / (5 * MIN)) * 5 * MIN;
  for (const e of events) {
    if (e.at >= from + block) break;
    const until = e.end ?? e.at + MIN;
    if (until > from) from = Math.ceil(until / (5 * MIN)) * 5 * MIN;
  }
  return from + block <= end ? from : null;
}

export function agendaEvents({ day, now, lessons, fitness, reminders, homework, exams = [] }) {
  const same = at => dateKey(at) === dateKey(day);
  const events = [];
  for (const l of lessons) {
    if (l.endMs > now) events.push({ at: l.startMs, end: l.endMs, text: "📚 " + label(l.code + (l.room ? " · " + l.room : "")) });
  }
  for (const f of fitness) {
    if (same(f.startMs) && f.endMs > now) events.push({ at: f.startMs, end: f.endMs, text: "🏋️ Fitness" });
  }
  for (const r of reminders) {
    if (same(r.at) && r.at >= now) events.push({ at: r.at, text: "⏰ " + label(r.text) });
  }
  for (const h of homework) {
    if (same(h.due) && h.due >= now) events.push({ at: h.due, homework: h, text: "📝 Teslim · " + label(h.course + " " + h.name) });
  }
  for (const x of exams) {
    if (x.time && same(examAt(x)) && examAt(x) >= now) events.push({ at: examAt(x), exam: x, text: "🎓 " + label(examLabel(x)) });
  }
  return events.sort((a, b) => a.at - b.at);
}

export function formatAgenda(data) {
  const { day, now, homework, missing = [], partial = [], exams = [], absences = [], payments = [], risks = [] } = data;
  const today = dateKey(day) === dateKey(now);
  const events = agendaEvents(data);
  const lines = [`<b>${today ? "Günün kalanı" : "Yarın"} · ${esc(fmtDate(day))}</b>`];
  if (risks.length) lines.push("⚠️ <b>Dikkat</b>", ...risks.slice(0, DIKKAT_MAX).map(r => "• " + esc(r.metin)));
  const overdue = homework.filter(h => h.due < now && h.overdue).length;
  if (overdue) lines.push(`⚠️ Geciken ödev sayısı ${overdue} · /odevler`);
  // Günün saatli akışında satırı olan sınav üstte tekrar yazılmaz; saatsiz ya da başka güne ait olanın geri sayımı kalır
  const inFlow = new Set(events.filter(e => e.exam).map(e => e.exam));
  for (const x of exams.filter(x => !inFlow.has(x)).slice(0, 3)) lines.push(`🎓 ${label(examLabel(x))} · ${countdownText(x, now)}`);
  lines.push(...absences.map(esc));
  const todayKey = dateKey(now);
  for (const x of payments.slice(0, 3)) {
    lines.push(`💳 ${label(x.ad)} · ${fmtTl(x.kurus)} · ${x.overdue ? "gecikti" : x.day === todayKey ? "bugün" : "yarın"}`);
  }
  if (!events.length) lines.push("Görünen kayıtlarda başka etkinlik yok.");
  let busyUntil = 0;
  const rows = events.map(e => {
    const overlap = e.end && e.at < busyUntil;
    if (e.end) busyUntil = Math.max(busyUntil, e.end);
    return `${time(e.at)}${e.end ? "–" + time(e.end) : ""}  ${e.text}${overlap ? " ⚠️ Çakışma" : ""}${e.at < now ? " (sürüyor)" : ""}`;
  });
  for (const [i, row] of rows.entries()) {
    if (lines.join("\n").length + row.length > 3300) {
      lines.push(`+ ${rows.length - i} kayıt daha`);
      break;
    }
    lines.push(row);
  }
  if (missing.length || partial.length) lines.push("", "Eksik kaynaklar · " + [...missing, ...partial].join(", "));
  const next = homework.filter(h => h.due > Math.max(now, day)).sort((a, b) => a.due - b.due)[0];
  // 3 gün içindeki sınav, ondan önce teslimi olan bir ödev yoksa çalışma bloğunu alır; blok sınav saatini geçmez.
  const exam = exams.find(x => daysLeft(x.day, now) <= 3);
  const forExam = exam && (!next || next.due > examAt(exam));
  const limit = forExam ? (exam.time ? examAt(exam) : Infinity) : next?.due ?? Infinity;
  const at = studyWindow(events, Math.max(now, day + 8 * 60 * MIN), Math.min(day + 22 * 60 * MIN, limit));
  if (at !== null && !missing.length) {
    const slot = `${time(at)}–${time(at + 45 * MIN)}`;
    // Hedef yoksa blok yalnız boş: neden öneri hedefsiz, açıkça söylenir (sınav ancak 3 gün içindeyse hedef olur)
    lines.push("", forExam ? `💡 ${slot} · ${label(examLabel(exam))} için çalışabilirsin.`
      : next ? `💡 ${slot} · ${label(next.course + " " + next.name)} için çalışabilirsin.`
      : `💡 ${slot} boş · bekleyen teslim ya da 3 gün içinde sınav görünmüyor.`);
  }
  return lines.join("\n");
}

export async function cmdGunum(args, ctx) {
  const arg = plain(args);
  if (!["", "bugun", "yarin"].includes(arg)) return "Bugün için /gunum, yarın için /gunum yarın yaz.";
  return formatAgenda(await readAgenda(ctx, arg === "yarin"));
}

// Dünya modelinin eksik adları → Günüm'deki ad. Ödeme satırı harcama ayı okunamazsa da eksik olabilir.
const PARTIAL = [[["hafıza"], "hafıza (sınavlar)"], [["devamsızlık"], "devamsızlık"], [["ödemeler", "harcama"], "ödemeler"]];
const AGENDA_PARTS = ["hatirlatma", "hafiza", "fitness", "devam", "odeme", "butce", "odev"];   // bütçe ödeme kuralı için; konum gerekmez
// Günüm ve /simdi dünya modelinden beslenir. Canvas yedeğini yalnız burası açar: panelin önbelleği yoksa ödevler okunur.
async function readAgenda(ctx, tomorrow = false) {
  const { y, m, d } = trParts(ctx.now);
  const day = trToMs(y, m, d + (tomorrow ? 1 : 0));
  const world = await (ctx.world ?? worldReader(ctx))({ canvas: true, parca: AGENDA_PARTS });
  const { kaynak: k, eksik } = world;
  // Çakışma ve risk kuralları yalnız bugünün Günüm'ünde; kuralın söylediği ders devamsızlık satırında ikinci kez çıkmaz
  const dikkat = tomorrow ? [] : risks(world, ctx.schedule, ctx.now);
  const lastCall = new Set(dikkat.filter(r => r.tur === "devam_son").map(r => r.ref));
  const missing = [];
  if (!Object.keys(ctx.schedule ?? {}).length) missing.push("ders programı");
  if (!ctx.canvas || !k.odev || k.odev.missing) missing.push("Canvas");
  if (eksik.includes("hatırlatmalar")) missing.push("hatırlatmalar");
  if (eksik.includes("fitness")) missing.push("güncel fitness listesi");
  // Satır kaynakları: okunamazsa sınav, devamsızlık ya da ödeme satırı sessizce kaybolmasın diye söylenir. Boş vakti
  // değiştirmedikleri için çalışma önerisini ve /simdi'yi engellemezler (missing'den ayrı).
  const partial = PARTIAL.filter(([names]) => names.some(n => eksik.includes(n))).map(([, label]) => label);
  const lastDay = dateKey(trToMs(y, m, d + 1));
  return { day, now: ctx.now, lessons: lessonsFor(ctx.schedule, day), fitness: k.fitness, reminders: k.reminders,
    homework: k.odev?.items ?? [], missing, partial,
    // Hafıza okunamazsa yalnız sınav satırları eksik kalır; plan engellenmez.
    exams: upcomingExams(k.notes, ctx.now, 7),
    // bugün, yarın ve bu ay gecikenler (dünya 7 gün okur)
    payments: k.payments.filter(x => x.day <= lastDay),
    // O gün dersi olup devamsızlık sınırına yaklaşan dersler
    absences: devamWarnings(k.devam, ctx.schedule, lessonsFor(ctx.schedule, day).map(l => l.code).filter(c => !lastCall.has(c))),
    risks: dikkat };
}

// Yalnızca açık, tek amaçlı sorular. İşlem isteklerini genel sohbetten devralma.
export function nowQuestion(text) {
  const m = /^(?:(\d{1,3}) (?:dakikam|dk) var[, ]+)?(?:(?:su an|simdi) )?ne (?:yapayim|onerirsin|yapmaliyim)[?.!]*$/.exec(plain(text));
  if (!m || (!m[1] && !/^(su an|simdi) /.test(plain(text)))) return null;
  return m[1] ?? "";
}

export async function cmdSimdi(args, ctx) {
  if (args && (!/^\d{1,3}$/.test(args) || Number(args) < 1 || Number(args) > 180)) {
    return "Kaç dakikan var? 1–180 arasında yazabilirsin. Örneğin /simdi 30";
  }
  const [data, items, resume, goal] = await Promise.all([
    readAgenda(ctx), loadItems(ctx.kv),
    ctx.pc ? ctx.pc.call("resume", { action: "get" }).catch(() => null) : null,
    ctx.pc ? getGoal(ctx).catch(() => null) : null,
  ]);
  const { now, day, missing, partial, homework } = data;
  // Satır kaynakları eksikse yalnız bilgi verilir; öneri yine yapılır
  const reply = () => [...info, ...(partial.length ? ["Eksik kaynaklar · " + partial.join(", ")] : [])].join("\n");
  const events = agendaEvents(data);
  const active = events.filter(e => e.at <= now && e.end > now);
  const next = events.find(e => e.at >= now && !active.includes(e));
  const info = [];
  if (active.length) {
    info.push(active.length > 1 ? "⚠️ Programında çakışma var." : "Programına göre şu an");
    for (const e of active.slice(0, 3)) info.push(`${time(e.at)}–${time(e.end)} · ${e.text}`);
  }
  if (next) info.push(`Sırada ${time(next.at)} · ${next.text}`);
  if (missing.length) {
    info.push("Eksik kaynaklar · " + [...missing, ...partial].join(", "), "Boş vaktini doğrulayamadım. /gunum ile görünen kayıtları inceleyebilirsin.");
    return info.join("\n");
  }
  if (active.length) return reply();
  // Başlamadan önce tam dakikaya yuvarla. Etkinlikten önce 10, teslim veya hatırlatmadan önce 5 dakika bırak.
  const start = Math.ceil(now / MIN) * MIN;
  // Yakın iki kayıt varsa daha sonraki dersin hazırlık payı önce başlayabilir.
  const stop = events.reduce((until, e) => Math.min(until, e.at - (e.end ? 10 : 5) * MIN),
    Math.min(day + 24 * 60 * MIN, now + Number(args || 45) * MIN));
  const minutes = Math.min(45, Math.floor((stop - start) / MIN));
  if (minutes < 10) {
    info.push("Yeni bir işe başlamak için süre kısa. " + (next && next.at - now <= 20 * MIN ? "Sıradaki kayda hazırlanabilirsin." : "Kısa bir mola verebilirsin."));
    return reply();
  }
  const due = homework.filter(h => h.due > now && h.due <= now + 7 * 24 * 60 * MIN).sort((a, b) => a.due - b.due)[0];
  const slot = `<b>${time(start)}–${time(start + minutes * MIN)}</b>`;
  const done = goal && goalDone(goal, now);
  const available = text => text && !(done && plain(text) === plain(goal.step));
  const exam = data.exams.find(x => daysLeft(x.day, now) <= 3);
  if (exam && (!due || due.due > examAt(exam))) {
    if (next?.exam === exam) info.pop();
    info.push(`🎓 ${label(examLabel(exam))} · ${countdownText(exam, now)}`, `💡 ${slot} arası bu sınava çalışabilirsin.`);
  } else if (due) {
    const when = dateKey(due.due) === dateKey(now) ? "bugün" : fmtDate(due.due);
    if (next?.homework === due) info.pop();
    info.push(`En yakın teslim ${when} ${time(due.due)} · ${label(due.course + " " + due.name)}`,
      `💡 ${slot} arası ${minutes < 25 ? "ödevin ilk adımını belirleyip malzemelerini hazırla." : "bu ödevin bir bölümüne odaklanabilirsin."}`);
  } else if (goal && !done) {
    info.push(`🎯 Bu hafta · ${esc(goal.title)}`, `💡 ${slot} arası bu adıma zaman ayırabilirsin · ${esc(goal.step)}`, "Tamamlayınca /hedef bitti yaz.");
  } else if (available(resume?.item?.text)) {
    info.push(`💡 ${slot} arası kaldığın yerden devam edebilirsin · ${label(resume.item.text)}`);
  } else if (available(items[0]?.text)) {
    info.push(`💡 ${slot} arası Aklımda listesinin ilk maddesine başlayabilirsin · ${label(items[0].text)}`);
  } else {
    info.push("Önümüzdeki 7 gün için yaklaşan bir teslim görünmüyor. Kısa bir mola verebilirsin.");
  }
  return reply();
}
