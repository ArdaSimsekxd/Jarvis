// Türkiye saatine göre tek günlük plan. Öneri takvime yazılmaz.
import { PENDING_KEY, dateKey, esc, fmtDate, plain, trParts, trToMs } from "./logic.js";
import { lessonsFor } from "./panel.js";
import { getGoal, goalDone } from "./hedef.js";
import { loadItems } from "./aklimda.js";
import { countdownText, daysLeft, examAt, examLabel, upcomingExams } from "./sinav.js";
import { devamWarnings } from "./devam.js";
import { freeDays, worldReader } from "./dunya.js";
import { cmdGorev, daySteps, placeSteps, stepTitle } from "./gorev.js";
import { izinli } from "./izin.js";
import { fmtTl } from "./harcama.js";
import { risks } from "./kurallar.js";
import { onDate, readCalendar } from "./takvim.js";

const DIKKAT_MAX = 3;   // Dikkat bloğu en fazla bu kadar satır
const TASK_MAX = 3;     // Görev adımları bloğu en fazla bu kadar satır
const OFFER_LEAD = 10;  // hatırlatma teklifi için adıma en az bu kadar dakika olmalı
const OFFER_TTL = 2 * 3600;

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

export function agendaEvents({ day, now, lessons, fitness, reminders, homework, exams = [], calendar = [] }) {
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
  for (const c of calendar) {   // Google Takvim: gece yarısını aşan etkinlik o günün sınırında kesilir
    if (!c.gun && c.end >= now) events.push({ at: Math.max(c.at, day), ...(c.end > c.at ? { end: Math.min(c.end, day + 24 * 60 * MIN) } : {}), text: "📆 " + label(c.ad) });
  }
  return events.sort((a, b) => a.at - b.at);
}

// Görev bloklarından takvim etkinlikleri çıkarılır (dünya modeli takvimi okumaz)
export function withoutCalendar(blocks, calendar) {
  return calendar.filter(c => !c.gun).reduce((left, c) => left.flatMap(b => (c.end <= b.at || c.at >= b.end ? [b]
    : [{ ...b, end: c.at }, { ...b, at: c.end }].filter(x => x.end - x.at >= 15 * MIN))), blocks);
}

// Çalışma önerisi (💡): 3 gün içindeki sınav, ondan önce teslimi olan bir ödev yoksa bloğu alır; blok sınav saatini
// geçmez. Kaynak eksikse öneri yok (at null).
function studyPick(data, events) {
  const { day, now, homework, missing = [], exams = [] } = data;
  const next = homework.filter(h => h.due > Math.max(now, day)).sort((a, b) => a.due - b.due)[0];
  const exam = exams.find(x => daysLeft(x.day, now) <= 3);
  const forExam = exam && (!next || next.due > examAt(exam));
  const limit = forExam ? (exam.time ? examAt(exam) : Infinity) : next?.due ?? Infinity;
  const at = missing.length ? null : studyWindow(events, Math.max(now, day + 8 * 60 * MIN), Math.min(day + 22 * 60 * MIN, limit));
  return { at, next, exam, forExam };
}

// O günün görev adımları ve boş bloklara yerleşimi (çalışma önerisinin 45 dakikasıyla çakışmaz). Görev kaynağı yoksa boş.
export function agendaTasks(data, events = agendaEvents(data)) {
  if (!data.tasks) return [];
  const items = daySteps(data.tasks, dateKey(data.day), dateKey(data.now)).slice(0, TASK_MAX);
  if (!data.taskBlocks) return items.map(it => ({ ...it, at: null }));
  const { at } = studyPick(data, events);
  return placeSteps(items, data.taskBlocks, at === null ? [] : [{ at, end: at + 45 * MIN }]);
}

export function formatAgenda(data) {
  const { day, now, homework, missing = [], partial = [], exams = [], absences = [], payments = [], risks = [], calendar = [] } = data;
  const today = dateKey(day) === dateKey(now);
  const events = agendaEvents(data);
  const lines = [`<b>${today ? "Günün kalanı" : "Yarın"} · ${esc(fmtDate(day))}</b>`];
  if (risks.length) lines.push("⚠️ <b>Dikkat</b>", ...risks.slice(0, DIKKAT_MAX).map(r => "• " + esc(r.metin)));
  const overdue = homework.filter(h => h.due < now && h.overdue).length;
  if (overdue) lines.push(`⚠️ Geciken ödev sayısı ${overdue} · /odevler`);
  // Günün saatli akışında satırı olan sınav üstte tekrar yazılmaz; saatsiz ya da başka güne ait olanın geri sayımı kalır
  const inFlow = new Set(events.filter(e => e.exam).map(e => e.exam));
  for (const x of exams.filter(x => !inFlow.has(x)).slice(0, 3)) lines.push(`🎓 ${label(examLabel(x))} · ${countdownText(x, now)}`);
  for (const c of calendar.filter(c => c.gun).slice(0, 5)) lines.push(`📆 Tüm gün · ${label(c.ad)}`);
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
  const { at, next, exam, forExam } = studyPick(data, events);
  if (at !== null) {
    const slot = `${time(at)}–${time(at + 45 * MIN)}`;
    // Hedef yoksa blok yalnız boş: neden öneri hedefsiz, açıkça söylenir (sınav ancak 3 gün içindeyse hedef olur)
    lines.push("", forExam ? `💡 ${slot} · ${label(examLabel(exam))} için çalışabilirsin.`
      : next ? `💡 ${slot} · ${label(next.course + " " + next.name)} için çalışabilirsin.`
      : `💡 ${slot} boş · bekleyen teslim ya da 3 gün içinde sınav görünmüyor.`);
  }
  const steps = agendaTasks(data, events);
  if (steps.length) {
    lines.push("", "🎯 <b>Görev adımları</b>", ...steps.map(it => `🎯 ${it.at === null ? "" : `${time(it.at)}–${time(it.end)} · `}`
      + `${label(stepTitle(it.task, it.step))}${it.late ? " (ertelendi)" : ""} · <code>/gorev tamam ${it.task.id} ${it.step.n}</code>`));
  }
  return lines.join("\n");
}

export async function cmdGunum(args, ctx) {
  const arg = plain(args);
  if (!["", "bugun", "yarin"].includes(arg)) return "Bugün için /gunum, yarın için /gunum yarın yaz.";
  const data = await readAgenda(ctx, arg === "yarin");
  const text = formatAgenda(data);
  if (arg === "yarin") return text;
  // Bugünün yerleşen ilk adımı için hatırlatma teklifi: adıma 10 dakikadan fazla varsa, adımda kurulu hatırlatma yoksa ve
  // başka bir onay beklemiyorsa. "evet" /gorev hatirlat'ı çalıştırır (yapay zekâsız da).
  const first = agendaTasks(data).find(it => it.at !== null);
  if (!first || first.step.hat || first.at < ctx.now + OFFER_LEAD * MIN) return text;
  const job = `hatirlat ${first.task.id} ${first.step.n} ${time(first.at)}`;
  try {
    if (await izinli(ctx.kv, "adim")) return `${text}\n${await cmdGorev(job, ctx)}`;
    if ((await ctx.kv.get(PENDING_KEY)) != null) return text;
    await ctx.kv.put(PENDING_KEY, JSON.stringify({ command: "gorev", args: job }), { expirationTtl: OFFER_TTL });
  } catch {
    return text;
  }
  return `${text}\n⏰ «${label(stepTitle(first.task, first.step))}» · ${time(first.at)} için hatırlatayım mı? (<b>evet</b> / <b>hayır</b> / <b>hep izin ver</b>)`;
}

// Dünya modelinin eksik adları → Günüm'deki ad. Ödeme satırı harcama ayı okunamazsa da eksik olabilir.
const PARTIAL = [[["hafıza"], "hafıza (sınavlar)"], [["devamsızlık"], "devamsızlık"], [["ödemeler", "harcama"], "ödemeler"], [["görevler"], "görevler"]];
const AGENDA_PARTS = ["hatirlatma", "hafiza", "fitness", "devam", "odeme", "butce", "odev", "gorev"];   // bütçe ödeme kuralı için; konum gerekmez
// Günüm ve /simdi dünya modelinden beslenir. Canvas yedeğini yalnız burası açar: panelin önbelleği yoksa ödevler okunur.
async function readAgenda(ctx, tomorrow = 0) {   // kaç gün sonrası (true: yarın)
  const { y, m, d } = trParts(ctx.now);
  const day = trToMs(y, m, d + Number(tomorrow));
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
  const cal = ctx.calendar ? await readCalendar(ctx).catch(() => null) : { items: [] };
  if (!cal || cal.eksik) partial.push("Google Takvim");
  const calendar = onDate(cal?.items ?? [], day);
  const blocks = freeDays(world, ctx.schedule, ctx.now, dateKey(day), Number(tomorrow) + 1)?.find(g => g.gun === dateKey(day))?.bloklar ?? null;
  const lastDay = dateKey(trToMs(y, m, d + 1));
  return { day, now: ctx.now, lessons: lessonsFor(ctx.schedule, day), fitness: k.fitness, reminders: k.reminders,
    homework: k.odev?.items ?? [], missing, partial, calendar,
    // Hafıza okunamazsa yalnız sınav satırları eksik kalır; plan engellenmez.
    exams: upcomingExams(k.notes, ctx.now, 7),
    // bugün, yarın ve bu ay gecikenler (dünya 7 gün okur)
    payments: k.payments.filter(x => x.day <= lastDay),
    // O gün dersi olup devamsızlık sınırına yaklaşan dersler
    absences: devamWarnings(k.devam, ctx.schedule, lessonsFor(ctx.schedule, day).map(l => l.code).filter(c => !lastCall.has(c))),
    risks: dikkat,
    // Görev adımları: kaynak okunamazsa blok yazılmaz (partial söyler); boş vakit bilinmiyorsa adımlar saatsiz
    tasks: eksik.includes("görevler") ? null : k.gorevler,
    taskBlocks: blocks && withoutCalendar(blocks, calendar) };
}

// Yalnızca açık, tek amaçlı sorular. İşlem isteklerini genel sohbetten devralma.
export function nowQuestion(text) {
  const s = plain(text).replace(/\s+/g, " ").replace(/^(su an|simdi) (?=(?:bi |bir )?\d)/, "");
  const m = /^(?:(?:bi |bir )?(\d{1,3}) (?:dakikam|dakika|dakka|dk) (?:var|bosum)[, ]+)?(?:(?:su an|simdi) )?ne (?:yapayim|yapiyim|yapim|yapsam|onerirsin|yapmaliyim)[?.!]*$/.exec(s);
  if (!m || (!m[1] && !/^(su an|simdi) /.test(s))) return null;
  return m[1] ?? "";
}

// "sabah 4te ne var", "yarın 15:30'da dersim var mı", "gece yarısı ne olacak" -> { at }. Başka bir istek de varsa null.
// Sabah/akşam denmeyen 1-7 öğleden sonradır. Gün denmediyse geçmiş saat yarınındır.
const HOUR_Q = /^(?:(bugun|yarin) )?(?:(sabah|sabaha karsi|ogle|oglen|ogleden sonra|aksam|gece) )?(?:(yarisi)(?:nda)?|(?:saat )?(\d{1,2})(?:[:.](\d{2}))? ?'?(?:de|da|te|ta)?) (?:benim )?(?:ne(?:ler)? (?:var|olacak|olcak|yapacagim|yapicam|yapiyorum)|(?:bir |bi )?(?:sey|isim|dersim|planim|programim) var mi|(?:musait|bos) mi?yim|(?:musait|bos) muyum)(?: (bugun|yarin))?(?: (?:ya|acaba|jarvis))?[?.! ]*$/;
export function hourQuestion(text, nowMs) {
  const s = plain(text).replace(/[’`]/g, "'").replace(/\s+/g, " "), m = HOUR_Q.exec(s);
  if (!m) return null;
  const [, gunBas, part, midnight, hour, min, gunSon] = m, gun = gunBas ?? gunSon;
  if (midnight ? part !== "gece" : !part && !min && !/saat|\d ?'?(?:de|da|te|ta) /.test(s)) return null;
  let h = midnight ? 0 : Number(hour);
  if (h > 23 || Number(min ?? 0) > 59) return null;
  if ((part === "gece" || part === "aksam") && h === 12) h = 0;
  const late = part === "gece" ? h < 6 : part === "aksam" && h === 0;   // gece yarısından sonrası: takvimde ertesi gün
  if (!late && h < 12 && (part === "aksam" || part === "ogleden sonra" || (/^ogle/.test(part ?? "") && h < 6) || (part === "gece" && h >= 6) || (!part && hour.length === 1 && h >= 1 && h <= 7))) h += 12;   // "07:30" sabahtır, "7:30" akşam
  const p = trParts(nowMs);
  const on = (add) => trToMs(p.y, p.m, p.d + add, h, Number(min ?? 0));
  // "bugün gece 1" bu gecedir: takvimde yarın; saat zaten gece yarısını geçtiyse ve o saat gelmediyse bugün
  if (gun) return { at: on((gun === "yarin" ? 1 : 0) + (late && !(gun === "bugun" && p.hh < 6 && on(0) + MIN > nowMs) ? 1 : 0)) };
  return { at: on(0) + MIN <= nowMs ? on(1) : on(0) };   // sorulan dakikanın içindeyken bugün
}

// "bugün hangi derslerim vardı", "yarın derslerim ne" -> /dersler argümanı ya da null. Model süren derse "bitti" diyordu.
export function lessonQuestion(text) {
  const m = /^(?:(bugun|yarin) )?(?:hangi dersler(?:im)? (?:var|vardi)|dersler(?:im)? (?:ne|neler|neydi|nelerdi))(?: (bugun|yarin))?(?: (?:ya|acaba))?[?.! ]*$/.exec(plain(text).replace(/\s+/g, " "));
  return m ? (m[1] ?? m[2] ?? "") : null;
}

export async function cmdSaat(at, ctx) {
  const midnight = ms => trToMs(...dateKey(ms).split("-").map(Number));
  const offset = Math.round((midnight(at) - midnight(ctx.now)) / (24 * 60 * MIN));
  const data = await readAgenda(ctx, offset);
  // Gece yarısı sorulunca önceki günün 23:59 teslimi de görünsün
  const before = at - midnight(at) < 30 * MIN && offset > 0 ? agendaEvents(await readAgenda(ctx, offset - 1)).filter(e => !e.end && at - e.at < 30 * MIN) : [];
  const events = [...before, ...agendaEvents(data)], day = `${fmtDate(at)} ${time(at)}`;
  const row = e => `${time(e.at)}${e.end ? "–" + time(e.end) : ""} · ${e.text}`;
  const lines = [`🕓 <b>${day}</b>`];
  const past = at + MIN <= ctx.now;
  if (past) lines.push("Bu saat geçti.");
  const here = events.filter(e => e.end ? e.at <= at && e.end > at : Math.abs(e.at - at) < 30 * MIN);
  const next = events.find(e => e.at > at && !here.includes(e));
  if (here.length) lines.push(...here.map(row));
  else if (!past) lines.push("Kayıtlı bir şey yok.");
  if (next) lines.push(`Sonra ${row(next)}`);
  const eksik = [...data.missing, ...data.partial];
  if (eksik.length) lines.push("Eksik kaynaklar · " + eksik.join(", "));
  return lines.join("\n");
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
  // Bugünün görev adımı: son günü (gün sonu) en yakın teslimden önceyse teslimden önce gelir; sınav yine önce
  const todo = data.tasks ? daySteps(data.tasks, dateKey(now), dateKey(now))[0] : null;
  const todoEnd = todo ? (([y, m, d]) => trToMs(y, m, d + 1) - 1)(todo.task.son.split("-").map(Number)) : Infinity;
  if (exam && (!due || due.due > examAt(exam))) {
    if (next?.exam === exam) info.pop();
    info.push(`🎓 ${label(examLabel(exam))} · ${countdownText(exam, now)}`, `💡 ${slot} arası bu sınava çalışabilirsin.`);
  } else if (todo && (!due || todoEnd < due.due)) {
    const mins = Math.min(minutes, todo.step.dk ?? minutes);
    info.push(`💡 <b>${time(start)}–${time(start + mins * MIN)}</b> arası 🎯 ${label(stepTitle(todo.task, todo.step))}${todo.late ? " (ertelendi)" : ""}`,
      `Bitirince <code>/gorev tamam ${todo.task.id} ${todo.step.n}</code> yaz.`);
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
