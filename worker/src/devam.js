// Devamsızlık sayacı: kaçırılan ders saatleri elle girilir, süreler ders programından (DERS_PROGRAMI) gelir.
// Hak = haftalık ders saati × dönem haftası × sınır yüzdesi. Kayıt yalnız KV'de; yapay zekâ, Canvas ve cron yok.
import { dateKey, esc, pastDay, plain, trParts } from "./logic.js";

export const DEVAM_KEY = "devam";   // { weeks?, courses: { KOD: { limit?, days: [{ day: "YYYY-AA-GG", hours }] } } }
export const DEFAULT_WEEKS = 14;
export const DEFAULT_LIMIT = 30;

export const DEVAM_HELP = [
  "🗓 <b>Devamsızlık</b>",
  "<code>/devamsizlik</code> bütün derslerde kullanılan ve kalan hak",
  "<code>/devamsizlik XX101</code> bugünkü dersi devamsızlık say (süre programdan)",
  "<code>/devamsizlik XX101 1</code> yalnız 1 saatini kaçırdım · <code>/devamsizlik XX101 dun</code> başka gün",
  "<code>/devamsizlik XX101 sil</code> son kaydı geri al · <code>sil 2027-01-05</code> o günü",
  "<code>/devamsizlik XX101 sinir 20</code> o dersin sınırı (%) · <code>/devamsizlik donem 14</code> dönem haftası",
].join("\n");

const norm = (s) => plain(s).replace(/[^a-z0-9]/g, "");
const minutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

// Bir dersin o haftanın gününde programdaki saati (60 dakika ≈ 1 saat, en az 1). Programda yoksa 0.
export function dayHours(schedule, code, wd) {
  const mins = (schedule?.[wd] ?? []).filter((x) => norm(x.code) === norm(code))
    .reduce((s, x) => s + minutes(x.end) - minutes(x.start), 0);
  return mins > 0 ? Math.max(1, Math.round(mins / 60)) : 0;
}

export function weeklyHours(schedule, code) {
  let sum = 0;
  for (let wd = 0; wd < 7; wd += 1) sum += dayHours(schedule, code, wd);
  return sum;
}

// Programdaki ders kodları (yazıldığı gibi), tekrarsız
export function courseCodes(schedule) {
  return [...new Set(Object.values(schedule ?? {}).flat().map((x) => x.code))];
}

export async function loadDevam(kv) {
  try {
    const s = JSON.parse((await kv.get(DEVAM_KEY)) ?? "null");
    if (s && typeof s.courses === "object" && s.courses) return s;
  } catch { /* bozuk kayıt: boş başla */ }
  return { courses: {} };
}

// Hak ve kullanılan saat. defaults: hafta ya da sınır varsayılandan geliyorsa true.
export function standing(state, schedule, code) {
  const c = state.courses?.[code] ?? {};
  const weeks = state.weeks ?? DEFAULT_WEEKS;
  const limit = c.limit ?? DEFAULT_LIMIT;
  const weekly = weeklyHours(schedule, code);
  const allowed = Math.floor((weekly * weeks * limit) / 100);
  const used = (c.days ?? []).reduce((s, d) => s + d.hours, 0);
  return { weekly, allowed, used, left: allowed - used, defaults: state.weeks == null || c.limit == null };
}

function warning(s) {
  if (s.left < 0) return `⛔ Sınır ${-s.left} saat aşıldı.`;
  if (s.left < s.weekly) return "⚠️ Bir hafta daha gelmezsen sınırı aşarsın.";
  return "";
}

function line(code, s) {
  return `• <b>${esc(code)}</b>: ${s.used}/${s.allowed} saat · ${s.left >= 0 ? `${s.left} saat kaldı` : "sınır aşıldı"}`;
}

const DEFAULT_NOTE = `<i>Varsayılan: ${DEFAULT_WEEKS} hafta, %${DEFAULT_LIMIT} (izlencene göre değiştir: <code>/devamsizlik donem 14</code>, <code>/devamsizlik XX101 sinir 20</code>)</i>`;

// Günüm için: o gün dersi olan ve kalan hakkı bir haftalık dersten az olan dersler
export function devamWarnings(state, schedule, codes) {
  const out = [];
  for (const code of new Set(codes)) {
    const s = standing(state, schedule, code);
    if (s.used && s.weekly && s.left < s.weekly) out.push(`⚠️ ${code} devamsızlık: ${s.left >= 0 ? `${s.left} saat hakkın kaldı` : "sınır aşıldı"}`);
  }
  return out;
}

const DAY = "(bugun|dun|pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar|\\d{1,2}[./]\\d{1,2})";
const MISSED = new RegExp(`^(?:${DAY} )?([a-z]{2,5}) ?(\\d{3,4}[a-z]?)(?:'?y?[aeiu])?(?: ders(?:ine|ini|lerine|inden))?(?: ${DAY})?(?: (\\d{1,2}) saat)? (?:girmedim|gitmedim|katilmadim|kacirdim)$`);

// "devamsızlığım ne durumda?" -> liste; "dün XX101'e 2 saat girmedim" -> kayıt. Değilse null.
export function devamRequest(text) {
  const s = plain(text).replace(/\s+/g, " ").replace(/^jarvis[, ]+/, "");
  // Derse özel soru da listeye gider: "/devamsizlik KOD" tek başına bugüne kayıt yazar.
  if (/^(?:[a-z]{2,5} ?\d{3,4}[a-z]?(?:'?[a-z]+)? )?(?:devamsizligim|devamsizlik durumum|devamsizlik hakkim)(?: (?:ne durumda|nasil|ne kadar kaldi|kac saat kaldi|kaldi mi))?[?.!]*$/.test(s)
    || /^(?:kac saat devamsizlik hakkim kaldi|(?:devamsizligimi|devamsizliklarimi) goster)[?.!]*$/.test(s)) return "";
  if (s.includes("?")) return null;
  const m = MISSED.exec(s.replace(/[.!]+$/, ""));
  return m ? [m[2] + m[3], m[1] ?? m[4] ?? "", m[5] ?? ""].filter(Boolean).join(" ") : null;
}

export async function cmdDevamsizlik(args, ctx) {
  const schedule = ctx.schedule ?? {};
  const codes = courseCodes(schedule);
  if (!codes.length) return "Ders programı girilmemiş; devamsızlık ders saatlerinden hesaplanır (<code>DERS_PROGRAMI</code>).";
  const words = String(args ?? "").trim().split(/\s+/).filter(Boolean);
  const state = await loadDevam(ctx.kv);
  const save = () => ctx.kv.put(DEVAM_KEY, JSON.stringify(state));

  if (!words.length) {
    const rows = codes.map((code) => ({ code, s: standing(state, schedule, code) })).sort((a, b) => a.s.left - a.s.weekly - (b.s.left - b.s.weekly));
    const lines = rows.map(({ code, s }) => line(code, s) + (s.used && warning(s) ? " " + warning(s) : ""));
    const note = rows.some((r) => r.s.defaults) ? DEFAULT_NOTE + "\n" : "";
    return ["🗓 <b>Devamsızlık</b>", ...lines, "", note + "Kaydet: <code>/devamsizlik XX101</code> · <code>/devamsizlik yardım</code>"].join("\n");
  }
  const first = plain(words[0]);
  if (["yardim", "help"].includes(first)) return DEVAM_HELP;
  if (first === "donem") {
    const n = Number(words[1]);
    if (!Number.isInteger(n) || n < 1 || n > 30) return "Dönem kaç hafta? Örnek: <code>/devamsizlik donem 14</code>";
    state.weeks = n;
    await save();
    return `🗓 Dönem ${n} hafta olarak kaydedildi.`;
  }

  // Ders kodu bir ya da iki kelime olabilir ("xx 101")
  let code = codes.find((c) => norm(c) === norm(words[0]));
  let rest = words.slice(1);
  if (!code && words.length > 1) {
    code = codes.find((c) => norm(c) === norm(words[0] + words[1]));
    rest = words.slice(2);
  }
  if (!code) return `Bu ders programında yok: <b>${esc(words[0])}</b>. Dersler: ${codes.map(esc).join(", ")}`;
  const course = (state.courses[code] ??= { days: [] });
  course.days ??= [];
  const op = plain(rest[0] ?? "");

  if (op === "sinir") {
    const n = Number(String(rest[1] ?? "").replace("%", ""));
    if (!Number.isFinite(n) || n <= 0 || n > 100) return `Sınır yüzde olarak verilir. Örnek: <code>/devamsizlik ${esc(code)} sinir 20</code>`;
    course.limit = n;
    await save();
    const s = standing(state, schedule, code);
    return `🗓 <b>${esc(code)}</b> sınırı %${n}: ${s.allowed} saat hak.\n${line(code, s)}`;
  }

  if (op === "sil") {
    if (!course.days.length) return `<b>${esc(code)}</b> için kayıtlı devamsızlık yok.`;
    let idx = course.days.length - 1;
    if (rest[1]) {
      const day = pastDay(rest[1], ctx.now);
      idx = day == null ? -1 : course.days.findIndex((d) => d.day === dateKey(day));
      if (idx < 0) return `<b>${esc(code)}</b> için o güne ait kayıt yok.`;
    }
    const [gone] = course.days.splice(idx, 1);
    await save();
    return `🗑 <b>${esc(code)}</b> ${esc(gone.day)} kaydı silindi (${gone.hours} saat).\n${line(code, standing(state, schedule, code))}`;
  }

  // Kayıt: isteğe bağlı gün ve saat, sırası fark etmez
  let day = null, hours = null;
  for (const w of rest) {
    if (/^\d{1,2}$/.test(w)) { hours = Number(w); continue; }
    day = pastDay(w, ctx.now);
    if (day == null) return `Günü anlayamadım ya da ileri bir tarih: <b>${esc(w)}</b>. Örnek: <code>/devamsizlik ${esc(code)} dun</code>`;
  }
  if (day == null) day = pastDay("bugun", ctx.now);
  const key = dateKey(day);
  const full = dayHours(schedule, code, trParts(day).wd);
  if (!full) return `<b>${esc(code)}</b> o gün (${esc(key)}) programda yok; kaydetmedim.`;
  if (hours != null && (hours < 1 || hours > full)) return `O gün <b>${esc(code)}</b> ${full} saat; 1 ile ${full} arasında bir saat ver.`;
  hours ??= full;
  if (course.days.some((d) => d.day === key)) return `<b>${esc(code)}</b> için ${esc(key)} zaten kayıtlı. Değiştirmek için önce <code>/devamsizlik ${esc(code)} sil ${esc(key)}</code>.`;
  course.days.push({ day: key, hours });
  course.days.sort((a, b) => (a.day < b.day ? -1 : 1));
  await save();
  const s = standing(state, schedule, code);
  return [`🗓 <b>${esc(code)}</b> ${esc(key)}: ${hours} saat devamsızlık kaydedildi.`, line(code, s), warning(s), s.defaults ? DEFAULT_NOTE : ""].filter(Boolean).join("\n");
}
