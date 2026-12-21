// Türkiye saatine göre tek günlük plan. Öneri takvime yazılmaz.
import { dateKey, esc, fmtDate, plain, trParts, trToMs } from "./logic.js";
import { fitnessBookings, STATE_KEY } from "./fitness.js";
import { lessonsFor } from "./panel.js";
import { getGoal, goalDone } from "./hedef.js";
import { loadItems } from "./aklimda.js";
import { loadMemory } from "./memory.js";
import { countdownText, daysLeft, examAt, examLabel, upcomingExams } from "./sinav.js";
import { devamWarnings, loadDevam } from "./devam.js";
import { duePayments } from "./odeme.js";
import { fmtTl } from "./harcama.js";

export const MIN = 60000;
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

// Aralıktaki en az 45 dakikalık bütün boşluklar (events başlangıca göre sıralı). İlk blok studyWindow ile aynı yerde
// başlar. Bitişi bilinmeyen kayıt (sınav, teslim, hatırlatma) orada da burada da 1 dakika sayılır.
export function freeBlocks(events, start, end) {
  const out = [], round = (ms) => Math.ceil(ms / (5 * MIN)) * 5 * MIN;
  let from = round(start);
  for (const e of [...events, { at: end }]) {
    const to = Math.min(e.at, end);
    if (to - from >= 45 * MIN) out.push({ at: from, end: to });
    from = Math.max(from, round(e.end ?? e.at + MIN));
  }
  return out;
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
  const { day, now, homework, missing = [], exams = [], absences = [], payments = [] } = data;
  const today = dateKey(day) === dateKey(now);
  const events = agendaEvents(data);
  const lines = [`<b>${today ? "Günün kalanı" : "Yarın"} · ${esc(fmtDate(day))}</b>`];
  const overdue = homework.filter(h => h.due < now && h.overdue).length;
  if (overdue) lines.push(`⚠️ Geciken ödev sayısı ${overdue} · /odevler`);
  for (const x of exams.slice(0, 3)) lines.push(`🎓 ${label(examLabel(x))} · ${countdownText(x, now)}`);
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
  if (missing.length) lines.push("", "Eksik kaynaklar · " + missing.join(", "));
  const next = homework.filter(h => h.due > Math.max(now, day)).sort((a, b) => a.due - b.due)[0];
  // 3 gün içindeki sınav, ondan önce teslimi olan bir ödev yoksa çalışma bloğunu alır; blok sınav saatini geçmez.
  const exam = exams.find(x => daysLeft(x.day, now) <= 3);
  const forExam = exam && (!next || next.due > examAt(exam));
  const limit = forExam ? (exam.time ? examAt(exam) : Infinity) : next?.due ?? Infinity;
  const at = studyWindow(events, Math.max(now, day + 8 * 60 * MIN), Math.min(day + 22 * 60 * MIN, limit));
  if (at !== null && !missing.length) {
    const what = forExam ? label(examLabel(exam)) + " için çalışabilirsin."
      : next ? label(next.course + " " + next.name) + " için çalışabilirsin." : "Çalışma önerisi";
    lines.push("", `💡 ${time(at)}–${time(at + 45 * MIN)} · ${what}`);
  }
  return lines.join("\n");
}

export async function cmdGunum(args, ctx) {
  const arg = plain(args);
  if (!["", "bugun", "yarin"].includes(arg)) return "Bugün için /gunum, yarın için /gunum yarın yaz.";
  return formatAgenda(await readAgenda(ctx, arg === "yarin"));
}

// Fitness kaydından (ham JSON) günün başından itibaren randevular. stale: liste yok, bozuk ya da 2 saatten eski.
export function fitnessPart(state, booked, now, day, days) {
  const site = state?.site;
  const validList = Array.isArray(site?.list) && site.list.every(x =>
    Number.isFinite(x?.startMs) && Number.isFinite(x.endMs) && x.endMs > x.startMs);
  const stale = Boolean(booked && (!validList || !Number.isFinite(site.at) || site.at > now || now - site.at > 2 * 3600000));
  // Devam eden randevular da görünmeli.
  const list = validList || (!site && Array.isArray(state?.rules) && state.slots) ? fitnessBookings(state, day - 1, days) : [];
  return { list, stale };
}

async function readAgenda(ctx, tomorrow = false) {
  const { y, m, d } = trParts(ctx.now);
  const day = trToMs(y, m, d + (tomorrow ? 1 : 0));
  const [hw, reminders, fit, mem, devam, pay] = await Promise.allSettled([
    Promise.resolve().then(async () => ctx.homeworkSnapshot ? ctx.homeworkSnapshot() : { items: await ctx.homework() }),
    Promise.resolve().then(() => ctx.reminders.pending()),
    Promise.resolve().then(async () => JSON.parse(await ctx.kv.get(STATE_KEY))),
    Promise.resolve().then(() => loadMemory(ctx.kv)),
    Promise.resolve().then(() => loadDevam(ctx.kv)),
    Promise.resolve().then(() => duePayments(ctx.kv, ctx.now, 1)),   // bugün, yarın ve bu ay gecikenler
  ]);
  const missing = [];
  if (!Object.keys(ctx.schedule ?? {}).length) missing.push("ders programı");
  if (!ctx.canvas || !Array.isArray(hw.value?.items) || hw.value?.missing) missing.push("Canvas");
  if (!Array.isArray(reminders.value)) missing.push("hatırlatmalar");
  const { list: bookings, stale } = fitnessPart(fit.value, ctx.booked, ctx.now, day, 2);
  if (fit.status !== "fulfilled" || stale) missing.push("güncel fitness listesi");
  return { day, now: ctx.now, lessons: lessonsFor(ctx.schedule, day), fitness: bookings,
    reminders: Array.isArray(reminders.value) ? reminders.value : [],
    homework: Array.isArray(hw.value?.items) ? hw.value.items : [], missing,
    // Hafıza okunamazsa yalnız sınav satırları eksik kalır; plan engellenmez.
    exams: upcomingExams(mem.value?.notes, ctx.now, 7),
    // O gün dersi olup devamsızlık sınırına yaklaşan dersler
    payments: Array.isArray(pay.value) ? pay.value : [],
    absences: devam.value ? devamWarnings(devam.value, ctx.schedule, lessonsFor(ctx.schedule, day).map(l => l.code)) : [] };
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
  const { now, day, missing, homework } = data;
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
    info.push("Eksik kaynaklar · " + missing.join(", "), "Boş vaktini doğrulayamadım. /gunum ile görünen kayıtları inceleyebilirsin.");
    return info.join("\n");
  }
  if (active.length) return info.join("\n");
  // Başlamadan önce tam dakikaya yuvarla. Etkinlikten önce 10, teslim veya hatırlatmadan önce 5 dakika bırak.
  const start = Math.ceil(now / MIN) * MIN;
  // Yakın iki kayıt varsa daha sonraki dersin hazırlık payı önce başlayabilir.
  const stop = events.reduce((until, e) => Math.min(until, e.at - (e.end ? 10 : 5) * MIN),
    Math.min(day + 24 * 60 * MIN, now + Number(args || 45) * MIN));
  const minutes = Math.min(45, Math.floor((stop - start) / MIN));
  if (minutes < 10) {
    info.push("Yeni bir işe başlamak için süre kısa. " + (next && next.at - now <= 20 * MIN ? "Sıradaki kayda hazırlanabilirsin." : "Kısa bir mola verebilirsin."));
    return info.join("\n");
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
  return info.join("\n");
}
