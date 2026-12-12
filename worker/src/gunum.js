// Türkiye saatine göre tek günlük plan. Öneri takvime yazılmaz.
import { dateKey, esc, fmtDate, plain, trParts, trToMs } from "./logic.js";
import { fitnessBookings, STATE_KEY } from "./fitness.js";
import { lessonsFor } from "./panel.js";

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

export function formatAgenda({ day, now, lessons, fitness, reminders, homework, missing = [] }) {
  const today = dateKey(day) === dateKey(now);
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
    if (same(h.due) && h.due >= now) events.push({ at: h.due, text: "📝 Teslim · " + label(h.course + " " + h.name) });
  }
  events.sort((a, b) => a.at - b.at);
  const lines = [`<b>${today ? "Günün kalanı" : "Yarın"} · ${esc(fmtDate(day))}</b>`];
  const overdue = homework.filter(h => h.due < now && h.overdue).length;
  if (overdue) lines.push(`⚠️ Geciken ödev sayısı ${overdue} · /odevler`);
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
  const at = studyWindow(events, Math.max(now, day + 8 * 60 * MIN), Math.min(day + 22 * 60 * MIN, next?.due ?? Infinity));
  if (at !== null && !missing.length) {
    lines.push("", `💡 ${time(at)}–${time(at + 45 * MIN)} · ${next ? label(next.course + " " + next.name) + " için çalışabilirsin." : "Çalışma önerisi"}`);
  }
  return lines.join("\n");
}

export async function cmdGunum(args, ctx) {
  const arg = plain(args);
  if (!["", "bugun", "yarin"].includes(arg)) return "Bugün için /gunum, yarın için /gunum yarın yaz.";
  const { y, m, d } = trParts(ctx.now);
  const day = trToMs(y, m, d + (arg === "yarin" ? 1 : 0));
  const [hw, reminders, fit] = await Promise.allSettled([
    Promise.resolve().then(async () => ctx.homeworkSnapshot ? ctx.homeworkSnapshot() : { items: await ctx.homework() }),
    Promise.resolve().then(() => ctx.reminders.pending()),
    Promise.resolve().then(async () => JSON.parse(await ctx.kv.get(STATE_KEY))),
  ]);
  const missing = [];
  if (!Object.keys(ctx.schedule ?? {}).length) missing.push("ders programı");
  if (!ctx.canvas || hw.status !== "fulfilled" || hw.value?.missing) missing.push("Canvas");
  if (reminders.status !== "fulfilled") missing.push("hatırlatmalar");
  const state = fit.value;
  if (fit.status !== "fulfilled" || (ctx.booked && (!state?.site?.at || ctx.now - state.site.at > 2 * 3600000))) missing.push("güncel fitness listesi");
  // Devam eden randevular da görünmeli.
  const bookings = state?.site?.list || state?.rules ? fitnessBookings(state, day - 1, 2) : [];
  return formatAgenda({ day, now: ctx.now, lessons: lessonsFor(ctx.schedule, day), fitness: bookings,
    reminders: reminders.value ?? [], homework: hw.value?.items ?? [], missing });
}
