import { weekEvents } from "./plan.js";
import { panelActivity } from "./islemler.js";
import { busCard } from "./bus.js";
import { fitnessPicker } from "./fitness_picker.js";
// Jarvis paneli: Jarvis'in bildiği her şeyi tek ekranda gösteren, Iron Man tarzı sayfa.
// Sayfanın kendisi veri içermez; veriler yalnızca gizli anahtarla (/panel komutunun verdiği bağlantı) okunur.
import { muted } from "./rehber.js";
import { loadItems } from "./aklimda.js";
import { MAX_ANI_BYTES, aniImage, aniList, aniSummary, dropAni, isJpeg, loadAni, saveAni, setCaption, validDay } from "./ani.js";
import { ReadFail, lessonsFor, MAIL_KEY, WEEKDAYS, dateKey, esc, gradeData, isMissing, isSubmitted, oneLine, plain, sameKey, trParts, trToMs } from "./logic.js";
import { panelProfile } from "./tanima.js";
import { loadMemory, removeNote } from "./memory.js";
import { dateSuggestions, htmlText, remindNote } from "./dates.js";
import { cmdFitness, fitnessBookings } from "./fitness.js";
import { readWorld } from "./dunya.js";
import { PANEL_HTML, PANEL_VERSION } from "./panel_page.js";
import { cmdDevamsizlik, loadDevam, standing } from "./devam.js";
import { cmdFinal } from "./final.js";
import { loadPayments } from "./odeme.js";
import { sirali } from "./pc_is_sira.js";
import { MAX_TEXT as TASK_TEXT, ONERI_PREFIX, cmdGorev, dropPlan, loadTasks, openTasks } from "./gorev.js";
import { MAX_KURUS, fmtTl, monthSummary, parseAmount } from "./harcama.js";
import { countdownText, examAt, examLabel, upcomingExams } from "./sinav.js";
import { ICON_180, ICON_512 } from "./app_icons.js";
import { CLOUD_VOICES, MAX_SPOKEN, sayText } from "./ses.js";

const taskReminder = (r) => String(r.ev).startsWith("gorev:");
export const PANEL_KEY = "panel:key";
export const WAKE_KEY = "wake:model";   // Eğitilmiş uyandırma modeli; Jarvis yalnız okur, yazmaz
// Panel (telefondaki uygulama ve bilgisayardaki sayfa) wrangler.toml'daki PANEL = "kapali" satırıyla kapatılır;
// satır silinince eskisi gibi açılır.
export const panelClosed = (env) => env?.PANEL === "kapali";
export const PHOTO_ID = /^[\w-]{10,200}$/;   // Telegram'ın fotoğraf kimliği (panel sohbetindeki ekran görüntüleri)
const MAX_SHOT_BYTES = 5 * 1024 * 1024;   // panel sohbetindeki ekran görüntüsü (Telegram sıkıştırdığı için çok daha küçük)
export const PANEL_CLOSED = "🛡 Jarvis paneli şimdilik kapalı. Her şeye Telegram'dan ulaşabilirsin.";
const DAY = 24 * 60 * 60 * 1000;
const CANVAS_TTL = 10 * 60;       // Canvas'tan okunan ödevler 10 dakika saklanır (her açılışta 10+ istek olmasın)
const DATA_TTL = 3 * 60;          // geri kalan veriler 3 dakika (KV list sınırı: günde 1.000)
const HOMEWORK_DAYS = 14;
const PC_ACTIONS = new Set(["durum", "kilitle", "uyku", "ekran", "medya", "ses"]);   // panelden kapatma yok
const MAIL_CARD = 15;             // panelde listelenen mail sayısı (mail ajanı en fazla 15 mail saklar)
const MAIL_PREVIEW = 140;
const MAIL_TEXT_MAX = 10000;

export function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---------- veriyi panel için sadeleştiren saf fonksiyonlar (test edilir) ----------

export { lessonsFor };

// Bugünün dersleri; bugün ders kalmadıysa sıradaki dersli gün de verilir.
export function lessonDays(schedule, nowMs, names = {}) {
  const p = trParts(nowMs);
  const today = trToMs(p.y, p.m, p.d);
  const todayList = lessonsFor(schedule, today, names);
  let next = null;
  if (!todayList.some((x) => x.endMs > nowMs)) {
    for (let i = 1; i <= 7 && !next; i += 1) {
      const list = lessonsFor(schedule, today + i * DAY, names);
      if (list.length) next = { day: today + i * DAY, label: i === 1 ? "Yarın" : WEEKDAYS[trParts(today + i * DAY).wd], lessons: list };
    }
  }
  return { today: todayList, next };
}

export function homeworkItems(courses, assignmentsByCourse, nowMs) {
  const out = [];
  for (const c of courses ?? []) {
    for (const a of assignmentsByCourse.get(c.id) ?? []) {
      if (!a?.due_at || a.published === false || isSubmitted(a)) continue;
      const due = Date.parse(a.due_at);
      if (Number.isNaN(due)) continue;
      const overdue = due < nowMs;
      if (overdue ? nowMs - due > HOMEWORK_DAYS * DAY || !isMissing(a) : due - nowMs > 30 * DAY) continue;
      out.push({
        due, overdue, course: c.course_code || c.name || "", name: String(a.name ?? "").slice(0, 120),
        url: /^https:\/\//.test(a.html_url ?? "") ? a.html_url : "",
      });
    }
  }
  return out.sort((x, y) => x.due - y.due).slice(0, 12);
}

// Panelin Notlar kutusu: bağlantı yalnızca Canvas'ın https adresiyse gösterilir
export function panelGrades(courses, assignmentsByCourse) {
  const { graded, totals } = gradeData(courses, assignmentsByCourse);
  return { graded: graded.map((g) => ({ ...g, name: g.name.slice(0, 120), url: /^https:\/\//.test(g.url) ? g.url : "" })), totals };
}

export function upcomingItems({ notes = [], reminders = [], fitness = [], payments = [] }, nowMs) {
  const today = dateKey(nowMs);
  const items = [];
  for (const n of notes) {
    if (n.kind !== "tarih" || !n.day || (n.until || n.day) < today) continue;
    const [y, m, d] = (n.day < today ? today : n.day).split("-").map(Number);   // süren olay bugünün satırında
    items.push({ kind: "tarih", id: n.id, at: trToMs(y, m, d, 12, 0), allDay: true, text: String(n.text ?? "").replace(/\. Kaynak: [\s\S]*$/, "").slice(0, 160) });
  }
  for (const r of reminders) {
    // ev: tarih notunun hatırlatması (not satırı zaten gösterilir); "gorev:…" bağı kullanıcının kurduğu adım hatırlatmasıdır
    if (r.at >= nowMs && (!r.ev || taskReminder(r))) items.push({ kind: "hatirlatma", key: r.key, at: r.at, text: String(r.text ?? "").slice(0, 160) });
  }
  for (const s of fitness) items.push({ kind: "fitness", date: s.date, at: s.startMs, text: `Fitness ${s.start}–${s.end}` });
  for (const x of payments) {   // gecikmiş ödeme bugünün satırında
    const [y, m, d] = (x.day < today ? today : x.day).split("-").map(Number);
    items.push({ kind: "odeme", id: x.id, ay: x.ay, at: trToMs(y, m, d, 12, 0), allDay: true,
      text: `${x.ad} · ${fmtTl(x.kurus)}${x.overdue ? " · gecikti" : ""}` });
  }
  return items.sort((a, b) => a.at - b.at).slice(0, 10);
}

// Bekleyen bütün hatırlatmalar (kendi kurduğun ve mail/duyurudaki tarihlerden Jarvis'in kurduğu), silmek için anahtarıyla
export function reminderItems(reminders = [], nowMs) {
  return reminders
    .filter((r) => r.at >= nowMs - 60 * 1000)
    .sort((a, b) => a.at - b.at)
    .slice(0, 25)
    .map((r) => ({ key: r.key, at: r.at, text: String(r.text ?? "").slice(0, 200), auto: Boolean(r.ev) && !taskReminder(r) }));
}

// ---------- ilgilenmediğin mailler ----------
// Panelde "İLGİLENMİYORUM" denen gönderen ya da konu: mail ajanı bunları ne Telegram'a gönderir ne Jarvis'e aktarır
// (jarvis/recent_mail.py MUTE_KEY ile aynı). { from: [{ k, n, label }], subject: [{ k, label }] }. Gönderende n, adının
// sadeleşmiş hali: adresi saklanmamış eski kayıtlar da adıyla eşleşir.
export const MUTE_KEY = "mail:mute";
const MUTE_MAX = 100;   // her türden en fazla bu kadar; dolunca en eskisi düşer
const MUTE_BY = ["from", "subject"];

// Gönderen ve konu karşılaştırması: jarvis/recent_mail.py'deki fold_text/subject_key/sender_key/is_muted ile aynı
// (iki taraftaki testler aynı örnekleri dener).
const FOLD_FROM = "çğıöşüÇĞİÖŞÜâîû", FOLD_TO = "cgiosuCGIOSUaiu";
export function foldText(text) {
  return [...String(text ?? "")].map((ch) => FOLD_TO[FOLD_FROM.indexOf(ch)] ?? ch).join("")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
export const subjectKey = (subject) => foldText(subject).replace(/^((re|fw|fwd|ynt|ilt) )+/, "").slice(0, 200);
export function senderKey(m) {
  const addr = String(m?.addr ?? "").trim().toLowerCase();
  return addr.includes("@") ? addr : foldText(m?.from).slice(0, 100);
}

export async function loadMute(kv, strict = false) {
  const data = await readJson(kv, MUTE_KEY, strict);
  if (strict && data !== null && (typeof data !== "object" || Array.isArray(data))) throw new ReadFail("susturma kaydı bozuk");
  return Object.fromEntries(MUTE_BY.map((by) => [by, (Array.isArray(data?.[by]) ? data[by] : []).filter((e) => e?.k)]));
}

export function isMuted(m, mute) {
  const has = (by, k) => Boolean(k) && mute[by].some((e) => e.k === k || e.n === k);
  return has("from", senderKey(m)) || has("from", foldText(m?.from).slice(0, 100)) || has("subject", subjectKey(m?.subject));
}

// Bir maili gönderenine ya da konusuna göre susturur; Jarvis'in son mailler listesinden de hemen çıkarır.
export async function muteMail(kv, id, by) {
  if (!MUTE_BY.includes(by)) return { error: "Geçersiz seçim." };
  const stored = await readJson(kv, MAIL_KEY);
  const mails = Array.isArray(stored?.mails) ? stored.mails : [];
  const m = mails.find((x) => x && String(x.uid) === String(id));
  if (!m) return { error: "Bu mail artık listede yok." };
  const k = by === "from" ? senderKey(m) : subjectKey(m.subject);
  if (!k) return { error: by === "from" ? "Bu mailin göndereni okunamadı." : "Bu mailin konusu yok." };
  const mute = await loadMute(kv, true);
  if (!mute[by].some((e) => e.k === k)) {
    const label = String((by === "from" ? m.from || m.addr : m.subject) ?? "").slice(0, 120);
    const n = by === "from" ? foldText(m.from).slice(0, 100) : "";
    mute[by] = [...mute[by], { k, ...(n && n !== k ? { n } : {}), label }].slice(-MUTE_MAX);
    await kv.put(MUTE_KEY, JSON.stringify(mute));
  }
  await kv.put(MAIL_KEY, JSON.stringify({ ...stored, mails: mails.filter((x) => !isMuted(x, mute)) }));
  return { ok: true };
}

export async function unmuteMail(kv, by, k) {
  const mute = await loadMute(kv, true);
  if (!MUTE_BY.includes(by) || !mute[by].some((e) => e.k === k)) return false;
  mute[by] = mute[by].filter((e) => e.k !== k);
  await kv.put(MUTE_KEY, JSON.stringify(mute));
  return true;
}

// Son mailler kartı: konu, gönderen ve kısa önizleme. Tam metin panele ancak "Devamını göster"e basınca gelir (/panel/mail).
export function mailList(mails) {
  return (Array.isArray(mails) ? mails : []).filter((m) => m && typeof m === "object" && m.uid !== undefined).slice(-MAIL_CARD).reverse()
    .map((m) => {
      const text = oneLine(m.text);
      const preview = text.length <= MAIL_PREVIEW ? text : `${text.slice(0, MAIL_PREVIEW).trimEnd()}…`;
      return {
        id: String(m.uid), from: String(m.from ?? "").slice(0, 60), subject: String(m.subject ?? "").slice(0, 120), at: Number(m.at) || null,
        preview, more: text.length > MAIL_PREVIEW || String(m.text ?? "").includes("\n") || Boolean(m.files?.length),
      };
    });
}

// Canvas duyuruları da Son mailler kartında durur: Telegram'a "📢 Yeni duyuru" diye gelen her şey panelde de okunur.
// Kimlik "c<ders>-<duyuru>": "Devamını göster" duyurunun tamamını Canvas'tan bu kimlikle okur.
export const ANN_ID = /^c(\d{1,15})-(\d{1,15})$/;

// Tarih notunun bulunduğu mail ya da duyuru (paneldeki kimliği), panelde hâlâ açılabiliyorsa. Mail ajanı yalnız son
// mailleri saklar; listeden düşen mail açılamaz. Eski notlarda kimlik yok: kaynak yazısındaki konudan aranır.
export function mailOf(note, mails) {
  const id = String(note?.src ?? "");
  if (ANN_ID.test(id)) return id;
  const list = (Array.isArray(mails) ? mails : []).filter((m) => m && typeof m === "object" && m.uid !== undefined);
  if (id) return list.some((m) => String(m.uid) === id) ? id : null;
  const from = /\. Kaynak: mail · ([\s\S]+)$/.exec(String(note?.text ?? ""))?.[1];
  const hit = from && list.find((m) => String(m.subject ?? "").trim() && from.includes(String(m.subject).trim()));
  return hit ? String(hit.uid) : null;
}

function announcementMail(it, course) {
  return {
    uid: `c${it.course_id}-${it.announcement_id ?? it.id}`,
    from: [it.author?.display_name, course].filter(Boolean).join(" · ") || "Canvas",
    subject: `📢 ${String(it.title ?? "").trim() || "Duyuru"}`,
    at: Date.parse(it.posted_at ?? it.created_at ?? it.updated_at ?? "") || null,
    text: htmlText(it.message),
    files: (Array.isArray(it.attachments) ? it.attachments : []).map((a) => a?.display_name).filter(Boolean),
  };
}

// Canvas aktivite akışındaki duyurular, Son mailler kartının biçiminde (yeniden eskiye)
export function announcementCards(stream, courses) {
  const code = new Map((Array.isArray(courses) ? courses : []).map((c) => [c?.id, c?.course_code || c?.name || ""]));
  const anns = (Array.isArray(stream) ? stream : [])
    .filter((it) => it?.type === "Announcement" && /^\d+$/.test(String(it.course_id)) && /^\d+$/.test(String(it.announcement_id ?? it.id)))
    .map((it) => announcementMail(it, code.get(it.course_id)))
    .sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  return mailList(anns);
}

// Mailler ve duyurular tek listede, yeniden eskiye
export function mergeMailCards(mails, anns) {
  return [...(mails ?? []), ...(anns ?? [])].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, MAIL_CARD);
}

// Bir duyurunun tamamı: Canvas'tan o anda okunur
async function announcementDetail(ctx, id) {
  const m = ANN_ID.exec(id);
  if (!m || !ctx.canvas) return null;
  const topic = await ctx.canvas(`courses/${m[1]}/discussion_topics/${m[2]}`).catch(() => null);
  if (!topic || typeof topic !== "object" || topic.errors) return null;
  return mailDetail([announcementMail({ ...topic, course_id: m[1], announcement_id: m[2] }, "")], id);
}

// Bir mailin tamamı (panelde "Devamını göster")
export function mailDetail(mails, id) {
  const m = (Array.isArray(mails) ? mails : []).find((x) => x && typeof x === "object" && String(x.uid) === String(id));
  if (!m) return null;
  return {
    id: String(m.uid), from: String(m.from ?? ""), subject: String(m.subject ?? ""), at: Number(m.at) || null,
    text: String(m.text ?? "").slice(0, MAIL_TEXT_MAX), files: (Array.isArray(m.files) ? m.files : []).map(String).slice(0, 10),
  };
}

export function menuItems(menu, dayMs) {
  const entry = menu?.days?.[dateKey(dayMs)];
  if (!entry) return [];
  if (Array.isArray(entry)) return entry.map(String).slice(0, 8);
  const out = [];
  for (const [name, value] of Object.entries(entry)) {
    if (Array.isArray(value)) out.push(...value.map((v) => `${name}: ${v}`));
    else if (typeof value === "string" && value) out.push(`${name}: ${value}`);
  }
  // Toplam kalori (Telegram'daki /yemek ile aynı yazı); yemek satırları kırpılsa da düşmez
  const kcal = [];
  if (Number.isFinite(entry["Kalori"])) kcal.push(`${entry["Kalori"]} kcal`);
  if (Number.isFinite(entry["Vejetaryen kalori"])) kcal.push(`vejetaryen menü ${entry["Vejetaryen kalori"]} kcal`);
  return [...out.slice(0, 8), ...(kcal.length ? [`Kalori: ${kcal.join(" · ")}`] : [])];
}

export function greeting(nowMs) {
  const h = trParts(nowMs).hh;
  if (h >= 5 && h < 12) return "Günaydın efendim";
  if (h >= 12 && h < 18) return "İyi günler efendim";
  if (h >= 18 && h < 23) return "İyi akşamlar efendim";
  return "İyi geceler efendim";
}

// Hatırlatma ve teslim tek bir anı gösterir, zaman aralığını doldurmaz.
export function dayFlow(lessons, fitness, reminders, homework, now) {
  const today = dateKey(now);
  const rows = [
    ...lessons.map(x => ({ at: x.startMs, end: x.endMs, title: x.name || x.code, detail: ["Ders", x.room].filter(Boolean).join(" · ") })),
    ...fitness.map(x => ({ at: x.startMs, end: x.endMs, title: "Fitness", detail: "Randevu" })),
    ...reminders.map(x => ({ at: x.at, title: x.text, detail: "Hatırlatma" })),
    ...homework.map(x => ({ at: x.due, title: x.name, detail: ["Teslim", x.course].filter(Boolean).join(" · ") })),
  ].filter(x => Number.isFinite(x.at) && dateKey(x.at) === today).sort((a, b) => a.at - b.at);
  const blocks = rows.filter(x => x.end > x.at);
  for (const x of blocks) {
    x.conflict = blocks.some(y => x !== y && x.at < y.end && y.at < x.end);
  }
  return rows;
}

// ---------- veriyi toplama ----------

async function cached(ctx, name, ttl, make) {
  const hit = await ctx.cache?.get(name).catch(() => null);
  if (hit && (name !== "data" || hit.weekDay === dateKey(ctx.now))) return hit;
  const value = await make();
  if (value !== undefined && value?.ok !== false) await ctx.cache?.put(name, value, ttl).catch(() => {});
  return value;
}

// Komut cevabı düz yazıya: etiketler boşluksuz silinir ("<b>XX101</b>:" -> "XX101:"), sayfa textContent ile basar.
// Komut ipucunu yalnız kendi cümlesiyle atar; aynı satırdaki açıklama kalır
// ("Final grubunu bulamadım (gruplar: …). Ağırlıkları elle gir: /final …" -> "Final grubunu bulamadım (gruplar: …).")
export function dropHints(text, command) {
  const lines = text.split("\n").map((line) => {
    const at = line.indexOf(command);
    if (at < 0) return line;
    const head = line.slice(0, at);
    const cut = Math.max(0, head.lastIndexOf("("), ...[". ", "! ", "? "].map((s) => head.lastIndexOf(s) + 1));
    return head.slice(0, cut).trim() || null;
  });
  return lines.filter((l) => l !== null).join("\n").trim();
}

const replyText = (html) => htmlText(String(html ?? "").replace(/<(?!br|\/p|\/li)[^>]+>/gi, ""));

// Panelin görev işlemini /gorev argümanına çevirir; güven sınırı: sayılar tam sayı, metin tek satır, en fazla 100
// karakter ve "|" içermez (komutun alan ayırıcısı), gün takvimden (YYYY-AA-GG), saat SS:DD. Dönen: metin ya da { error }.
export function taskArgs(b) {
  const id = b?.id, n = b?.n;
  const num = (v) => Number.isInteger(v) && v > 0 && v < 1e6;
  const text = (v) => (typeof v === "string" && v.trim() && !/[|\n\r]/.test(v) && Array.from(v.trim()).length <= TASK_TEXT ? v.trim() : null);
  const day = (v) => (v == null || v === "" ? "" : typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const gun = day(b?.gun);
  if (gun === null) return { error: "Gün takvimden seçilmeli." };
  const needId = !["ekle"].includes(b?.op), needStep = ["tamam", "kaydir", "hatirlat"].includes(b?.op);
  if (needId && !num(id)) return { error: "Görev numarası geçersiz." };
  if (needStep && !num(n)) return { error: "Adım numarası geçersiz." };
  switch (b?.op) {
    case "ekle": {
      const hedef = text(b.hedef), son = day(b.son);
      if (!hedef) return { error: `Görevi yaz (en fazla ${TASK_TEXT} karakter, "|" olmadan).` };
      if (!son) return { error: "Son günü seç." };
      return `ekle ${hedef} | ${son}`;
    }
    case "adim": {
      const metin = text(b.metin);
      if (!metin) return { error: `Adımı yaz (en fazla ${TASK_TEXT} karakter, "|" olmadan).` };
      const dk = b.dk == null || b.dk === "" ? "" : Number.isInteger(Number(b.dk)) && Number(b.dk) >= 5 && Number(b.dk) <= 600 ? String(Number(b.dk)) : null;
      if (dk === null) return { error: "Süre 5 ile 600 dakika arasında olmalı." };
      return `adim ${id} ${metin}${dk || gun ? ` | ${dk} | ${gun}` : ""}`;
    }
    case "tamam": return `tamam ${id} ${n}`;
    case "kaydir": return `kaydir ${id} ${n}${gun ? ` ${gun}` : ""}`;
    case "hatirlat":
      if (typeof b.saat !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(b.saat)) return { error: "Saati SS:DD olarak seç." };
      return `hatirlat ${id} ${n}${gun ? ` ${gun}` : ""} ${b.saat}`;
    case "bitti": return `bitti ${id}`;
    case "sil": return `sil ${id} onayla`;   // sayfa iki kez sorar
    case "planla": return `planla ${id}`;
    case "planla_onayla": return `planla ${id} onayla`;
    case "plan_vazgec": return "";
    default: return { error: "işlem" };
  }
}

// Bugün dersi olan her ders için kalan hak; today: bugün için kayıt var mı (panelde "Geri al").
export function devamToday(state, schedule, today, now) {
  const out = {}, day = dateKey(now);
  for (const { code } of today ?? []) {
    if (out[code]) continue;
    const s = standing(state, schedule, code);
    if (!s.weekly) continue;
    out[code] = { left: s.left, allowed: s.allowed, warn: s.left < s.weekly, today: (state.courses?.[code]?.days ?? []).some((d) => d.day === day) };
  }
  return out;
}

async function readJson(kv, key, strict = false) {
  try {
    return JSON.parse(await kv.get(key));
  } catch (err) {
    if (strict) throw new ReadFail(err?.message);
    return null;
  }
}

// src: index.js'teki veri kaynakları { canvas, reminders, names, menu }
export async function buildPanel(ctx, src) {
  const now = ctx.now;
  const canvasPart = ctx.canvas
    ? cached(ctx, "canvas", CANVAS_TTL, async () => {
      try {
        // Duyurular okunamasa da ödevler gösterilsin
        const [{ courses, assignments, missing }, stream] = await Promise.all([src.canvas(), src.stream ? src.stream().catch(() => []) : []]);
        return { ok: !missing, homework: homeworkItems(courses, assignments, now), grades: panelGrades(courses, assignments), ann: announcementCards(stream, courses) };
      } catch (err) {
        console.error("panel: canvas okunamadı", err?.message);
        return undefined;   // saklama, bir dahakine yeniden dene
      }
    }).then((v) => v ?? { ok: false, homework: [], ann: [] })
    : Promise.resolve({ ok: false, homework: [], ann: [] });

  // Dünya modelinin eksik adı → Yaklaşanlar'daki ad. Ödemeler harcama ayı okunamazsa da eksik olabilir.
  const UPCOMING_SOURCES = [[["hafıza"], "hafıza (tarihler ve sınavlar)"], [["ödemeler", "harcama"], "ödemeler"]];
  const dataPart = cached(ctx, "data", DATA_TTL, async () => {
    // Hafıza, hatırlatma, fitness, devamsızlık ve 7 günlük ödemeler dünya modelinden; ödev (Canvas bölümü kendi önbelleğiyle
    // ayrı okunur), bütçe ve konum istenmez. Hatırlatmalar src'den: panelin kaynak sözleşmesi bu.
    const [world, mails, names, menu, mute] = await Promise.all([
      readWorld({ ...ctx, reminders: { pending: () => src.reminders() } }, { parca: ["hatirlatma", "hafiza", "fitness", "devam", "odeme"] }),
      readJson(ctx.kv, MAIL_KEY), src.names().catch(() => ({})), src.menu().catch(() => null), loadMute(ctx.kv),
    ]);
    const { notes, reminders, fitState: fit, payments } = world.kaynak;
    const mem = { notes };
    const devam = world.eksik.includes("devamsızlık") ? null : world.kaynak.devam;
    const aklimda = (await loadItems(ctx.kv)).map((i) => ({ id: i.id, text: i.text, at: i.at }));
    const ani = aniSummary(await loadAni(ctx.kv), now);
    const fitness = fitnessBookings(fit, now);   // siteden elle alınanlar dahil
    const p = trParts(now);
    const week = weekEvents({schedule:ctx.schedule,names,fitness:fitnessBookings(fit,trToMs(p.y,p.m,p.d)-1,7),
      reminders,notes:mem.notes}, now);
    const byId = new Map(mem.notes.map((n) => [n.id, n]));
    const linked = (x) => {   // tarih satırına bulunduğu mail ("MAİLİ GÖSTER")
      const n = !x.kind || x.kind === "tarih" ? byId.get(x.id) : null;   // ödeme kimliği not kimliğiyle karışmasın
      const mail = n?.kind === "tarih" ? mailOf(n, mails?.mails) : null;
      return mail ? { ...x, mail } : x;
    };
    const lessons = lessonDays(ctx.schedule, now, names);
    return {
      week, weekDay:dateKey(now),
      lessons,
      devam: devam ? devamToday(devam, ctx.schedule, lessons.today, now) : {},
      // /gunum ile aynı: 7 gün içindeki sınavlar
      exams: upcomingExams(mem.notes, now, 7).map((n) => ({ label: examLabel(n), when: countdownText(n, now), at: examAt(n) })),
      dayFitness: fitnessBookings(fit, trToMs(p.y, p.m, p.d) - 1, 1).map(({ startMs, endMs }) => ({ startMs, endMs })),
      upcoming: upcomingItems({ notes: mem.notes, reminders, fitness, payments }, now).map(linked),
      // Yaklaşanlar'ın okunamayan kaynakları (dünya modelinin eksik listesinden, ek okuma yok); yalnız ad, içerik yok
      upcomingMissing: UPCOMING_SOURCES.filter(([names]) => names.some((n) => world.eksik.includes(n))).map(([, ad]) => ad),
      reminders: reminderItems(reminders, now),
      dates: dateSuggestions(mem.notes, reminders, now).map(linked),
      aklimda,
      ani,
      mails: mailList((Array.isArray(mails?.mails) ? mails.mails : []).filter((m) => !isMuted(m, mute))),
      muted: MUTE_BY.flatMap((by) => mute[by].map((e) => ({ by, k: e.k, label: e.label || e.k }))),
      menu: menuItems(menu, trToMs(p.y, p.m, p.d)),
      notes: mem.notes.length,
    };
  });

  const pcPart = ctx.pc ? ctx.pc.call("status", { resume: true, plans:true }).catch(() => null) : Promise.resolve(null);
  const [canvas, { dayFitness = [], weekDay, ...data }, pc] = await Promise.all([canvasPart, dataPart, pcPart]);
  return {
    now, greeting: greeting(now), v: PANEL_VERSION,
    homework: canvas.homework, canvas: canvas.ok, grades: canvas.grades ?? { graded: [], totals: [] },
    ...data,
    planner:pc?.planner ?? null, noticeAt:pc?.noticeAt ?? 0, pushDevices:pc?.devices ?? null,
    week:[...(data.week ?? []),...weekEvents({homework:canvas.homework},now)].sort((a,b)=>a.at-b.at),
    ...(pc && Object.hasOwn(pc, "resume") ? { resume: pc.resume } : {}),
    dayFlow: dayFlow(data.lessons.today, dayFitness, data.reminders, canvas.homework, now),
    mails: mergeMailCards(data.mails, canvas.ann),
    pc: pc ? { paired: Boolean(pc.paired), online: Boolean(pc.online), ...(pc.welcome ? { welcome: true } : {}) } : null,
    voices: ctx.tts ? CLOUD_VOICES : [],   // Google sesleri (anahtar varsa); yoksa panel telefonun sesini kullanır
  };
}

// ---------- bağlantı ve istekler ----------

// Giriş kodu bağlantının anahtarından türetilir: /panel yenile yazılana kadar aynı kalır, yenilenince kendiliğinden
// değişir; eski kodla yeni anahtar alınamaz. Telefonda da bilgisayarda da aynı kod geçer. Karışan harfler (0/O, 1/I) yok.
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export async function loginCode(key) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`jarvis-panel-giris:${key}`)));
  const s = [...digest.slice(0, 8)].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

// Giriş çerezi: cihazın girişi sayfanın hafızasının yanında bir de burada durur. Safari, bir hafta açılmayan sitenin
// hafızasını silebiliyor; sunucunun koyduğu HttpOnly çerez bu silmeden etkilenmez ve sayfa anahtarı /panel/session'dan
// geri alır. Çerez yalnızca bu siteden gönderilir (SameSite=Strict), sayfanın betiği okuyamaz (HttpOnly) ve her
// açılışta süresi uzar. /panel yenile anahtarı değiştirince eski çerez işe yaramaz.
export const SESSION_COOKIE = "jarvis_giris";
const SESSION_AGE = 400 * 24 * 60 * 60;   // tarayıcıların izin verdiği en uzun süre (400 gün)
function withSession(res, key) {
  res.headers.append("Set-Cookie", `${SESSION_COOKIE}=${key}; Path=/panel; Max-Age=${SESSION_AGE}; HttpOnly; Secure; SameSite=Strict`);
  return res;
}
function cookieKey(request) {
  const m = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([\\w-]+)`).exec(request.headers.get("Cookie") ?? "");
  return m?.[1] ?? null;
}
const bearerKey = (request) => /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? null;

export async function panelKey(kv, { renew = false } = {}) {
  let key = renew ? null : await kv.get(PANEL_KEY);
  if (!key) {
    key = newKey();
    await kv.put(PANEL_KEY, key);
  }
  return key;
}

// "/panel" komutu
export async function cmdPanel(args, ctx) {
  if (ctx.panelOff) return PANEL_CLOSED;
  if (!ctx.origin) return "Paneli şu an hazırlayamadım, biraz sonra yeniden dener misin?";
  const renew = ["yenile", "degistir", "sifirla"].includes(plain(args));
  const key = await panelKey(ctx.kv, { renew });
  if (renew && ctx.pc) {
    await ctx.pc.call("pushclear").catch(() => {});   // eski cihazlara bildirim gitmesin
    await ctx.pc.call("lreset").catch(() => {});      // yanlış deneme kilidi kalkar, yeni kod hemen girilir
  }
  const link = `${ctx.origin}/panel#${key}`;
  const code = ctx.pc ? await loginCode(key) : null;   // kodun yanlış denemelere karşı kilidi bilgisayar bağlantısında durur
  return [
    renew ? "🛡 Panel bağlantısını ve giriş kodunu yeniledim. Eski bağlantı, eski kod ve cihazlardaki eski girişler artık açılmaz." : "🛡 <b>Jarvis paneli</b>",
    `<a href="${esc(link)}">Paneli aç</a>`,
    ...(code ? [
      "",
      `🔑 Giriş kodu: <code>${code}</code>`,
      "Telefonda da bilgisayarda da aynı kod. Her cihazda bir kez girersin; <code>/panel yenile</code> yazana kadar kod değişmez, giriş de yeniden sorulmaz.",
    ] : []),
    "",
    "📱 <b>iPhone'a uygulama olarak kurmak için:</b>",
    "1. Bağlantıyı <b>Safari</b>'de aç (Telegram'ın içinde açılırsa sağ üstten \"Safari'de aç\").",
    "2. Alttaki paylaş düğmesine (kare ve yukarı ok) dokun, <b>Ana Ekrana Ekle</b>'yi seç.",
    "3. Ana ekrandaki Jarvis simgesini aç." + (code ? " Kod sorarsa yukarıdaki kodu gir." : ""),
    "",
    "💻 Bilgisayarda: bağlantıyı tarayıcıda aç" + (code ? "; kod sorarsa aynı kodu gir." : "."),
    "",
    "Bağlantı ve kod sana özel, kimseyle paylaşma. Paylaştıysan: <code>/panel yenile</code>",
  ].join("\n");
}

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
});

// Cevabın Google sesi aynı yanıtta gelir (audio): panel ayrıca /panel/say'e gitmez, cevap bir gidiş-dönüş daha erken duyulur.
// voice: panelin seçtiği Google sesi; sesli cevap kapalıysa ya da telefonun sesi seçiliyse gelmez. Ses çıkmazsa cevap sessiz gider.
async function withAudio(r, voice, ctx) {
  if (!voice || !r.say || !ctx.tts) return r;
  try {
    return { ...r, audio: await ctx.tts(r.say, String(voice)) };
  } catch (err) {
    console.error("panel sesi üretilemedi", err?.message);
    return r;
  }
}

// Panel kapalıyken /panel ile başlayan her adrese verilen cevap: veri okunmaz, giriş yapılmaz, bildirime abone olunmaz.
// Açık kalmış sayfa /panel/api'den farklı bir sürüm görüp kendini yeniler ve bu notu açar; yeniden denemeye devam etmez.
const CLOSED_HTML = `<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#080304"><meta name="robots" content="noindex"><title>Jarvis</title>
<style>html,body{margin:0;height:100%;background:#07090b;color:#e4ebef;font:16px/1.5 -apple-system,system-ui,sans-serif}
main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;box-sizing:border-box}
h1{margin:0 0 8px;font-size:20px;font-weight:600;color:#8ecdf0}p{margin:0;color:#9aa8b1}</style></head>
<body><main><h1>Jarvis paneli şimdilik kapalı</h1><p>Her şeye Telegram'dan ulaşabilirsin.</p></main></body></html>`;

export function closedPanel(path) {
  if (path === "/panel/api") return json({ v: "kapali" });
  if (path === "/panel" || path === "/panel/") {
    return new Response(CLOSED_HTML, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
    });
  }
  return json({ error: "Panel şimdilik kapalı." }, 503);
}

async function authorized(request, kv) {
  const key = bearerKey(request);
  const real = await kv.get(PANEL_KEY);
  return await sameKey(key, real);
}

// /panel, /panel/api ve /panel/pc isteklerini karşılar. Bu yollardan biri değilse null.
const MANIFEST = JSON.stringify({
  name: "Jarvis", short_name: "Jarvis", id: "/panel", start_url: "/panel", scope: "/panel", display: "standalone",
  background_color: "#080304", theme_color: "#080304", lang: "tr",
  icons: [
    { src: "/panel/icon-180.png", sizes: "180x180", type: "image/png" },
    { src: "/panel/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  ],
});

// Bildirimleri gösteren servis çalışanı (service worker). Uygulama kapalıyken de çalışır.
// Telefonumu bul: telefondaki Jarvis uygulamasına 3 dakika boyunca 20 saniyede bir sesli bildirim gider.
export function findText(r) {
  if (!r?.subs) {
    return "📱 Telefonuna ulaşamıyorum: Jarvis uygulamasında bildirimler açık değil. iPhone'da ana ekrandaki Jarvis'i açıp üstteki 🔔 Bildirimler düğmesine bas, sonra yeniden dene.";
  }
  if (!r.sent) return "📱 Bildirim gönderemedim. Telefonun internete bağlı olmayabilir; biraz sonra yeniden dener misin?";
  return [
    "📱 Telefonunu çaldırıyorum: 3 dakika boyunca 20 saniyede bir bildirim gelecek.",
    "Bulunca bildirime dokun, durur. (Ya da <code>/bul dur</code> yaz.)",
    "Telefon sessizdeyse yalnızca titrer. Sessizdeyken de ses çıkarması için <a href=\"https://www.icloud.com/find\">iCloud Bul</a> sayfasından \"Ses Çal\"ı kullan.",
  ].join("\n");
}

export async function cmdBul(args, ctx) {
  if (ctx.panelOff) {
    return "📱 Telefonumu bul, Jarvis paneliyle birlikte şimdilik kapalı. Telefonunu <a href=\"https://www.icloud.com/find\">iCloud Bul</a> sayfasından çaldırabilirsin.";
  }
  if (!ctx.pc) return "Bu özellik için telefondaki Jarvis uygulaması gerekiyor. Kurmak için /panel yaz.";
  if (["dur", "durdur", "iptal", "buldum", "tamam"].includes(plain(args ?? ""))) {
    const r = await ctx.pc.call("findstop");
    return r.stopped ? "👍 Tamam, çaldırmayı durdurdum." : "Şu an çalan bir arama yok.";
  }
  return findText(await ctx.pc.call("find"));
}

export const SERVICE_WORKER = `self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  var opts = { body: d.body || "", icon: "/panel/icon-180.png", badge: "/panel/icon-180.png", data: { url: d.url || "/panel", bul: !!d.bul } };
  if (d.tag) { opts.tag = d.tag; opts.renotify = true; }
  if (d.bul) { opts.requireInteraction = true; opts.vibrate = [400, 200, 400, 200, 400]; }
  e.waitUntil(self.registration.showNotification(d.title || "Jarvis", opts).then(function () {
    return self.clients.matchAll({ type: "window" }).then(function (list) {
      list.forEach(function (c) { c.postMessage({ tip: "yenile" }); });
    });
  }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var data = e.notification.data || {};
  var url = data.url || "/panel";
  var closeFind = data.bul ? self.registration.getNotifications().then(function (list) {
    list.forEach(function (n) { if (n.data && n.data.bul) n.close(); });
  }) : Promise.resolve();
  e.waitUntil(closeFind.then(function () {
    return self.clients.matchAll({ type: "window", includeUncontrolled: true });
  }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if ("focus" in list[i]) {
        if (data.bul) list[i].postMessage({ tip: "bulundu" });
        else if (url.indexOf("/panel?bildirim=1") === 0) list[i].postMessage({ tip: "bildirim", bolum: (url.match(/[?&]bolum=(s-[a-z]+)/) || [])[1] || "" });
        return list[i].focus();
      }
    }
    return self.clients.openWindow(url);
  }));
});
`;

function png(b64) {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Response(bytes, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
}

// Bot cevapları Telegram'ın HTML'iyle yazılır; bildirimde düz yazı gerekir.
export function plainText(html) {
  return String(html ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

export const MAX_PANEL_AUDIO = 2 * 1024 * 1024;   // 16 kHz tek kanal WAV: 1 dakika ≈ 1,9 MB

export function isWav(bytes) {
  const tag = (from, to) => String.fromCharCode(...bytes.slice(from, to));
  return bytes.length > 44 && tag(0, 4) === "RIFF" && tag(8, 12) === "WAVE";
}

export async function handlePanel(request, ctx, src) {
  const path = new URL(request.url).pathname;
  if (path === "/panel/manifest.webmanifest") {
    return new Response(MANIFEST, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "no-cache" } });
  }
  if (path === "/panel/sw.js") {
    return new Response(SERVICE_WORKER, {
      headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/panel" },
    });
  }
  if (path === "/panel/icon-180.png") return png(ICON_180);
  if (path === "/panel/icon-512.png") return png(ICON_512);
  if (path === "/panel/login" && request.method === "POST") {
    if (!ctx.pc) return json({ error: "Giriş kodu bu kurulumda yok." }, 400);
    const body = await request.json().catch(() => ({}));
    const key = await ctx.kv.get(PANEL_KEY);
    if (!key) return json({ error: "Önce Telegram'da Jarvis'e /panel yaz, gelen kodu gir." }, 403);
    const r = await ctx.pc.call("lcheck", { code: String(body.code ?? "").slice(0, 20), expect: await loginCode(key) });
    if (r.locked) return json({ error: "Çok fazla yanlış deneme. 15 dakika sonra yeniden dene." }, 429);
    if (!r.ok) return json({ error: "Kod yanlış. Telegram'da /panel yazınca gelen kodu gir." }, 403);
    return withSession(json({ key }), key);
  }
  // Sayfanın hafızası silinmişse giriş çerezinden anahtar geri verilir (kod yeniden sorulmasın)
  if (path === "/panel/session" && request.method === "GET") {
    const key = cookieKey(request);
    const real = await ctx.kv.get(PANEL_KEY);
    if (!(await sameKey(key, real))) return json({ error: "giriş yok" }, 401);
    return withSession(json({ key }), key);
  }
  if ((path === "/panel" || path === "/panel/") && request.method === "GET") {
    return new Response(PANEL_HTML, {
      headers: {
        "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "X-Robots-Tag": "noindex",
        "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
      },
    });
  }
  if (path === "/panel/uyandirma" && request.method === "GET") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const model = await ctx.kv.get(WAKE_KEY);
    if (model === null) return json({ error: "yok" }, 404);
    return new Response(model, { headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=3600" } });
  }
  if (path === "/panel/api" && request.method === "GET") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    return withSession(json(await buildPanel(ctx, src)), bearerKey(request));   // giriş çerezinin süresi uzar
  }
  if (path === "/panel/profile" && ["GET", "POST"].includes(request.method)) {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const change = request.method === "POST" ? await request.json().catch(() => null) : undefined;
    try {
      const result = await panelProfile(ctx.kv, change);
      return json(result, result.conflict ? 409 : result.error ? 400 : 200);
    } catch {
      return json({ error: "Hafızaya erişemedim. Listeyi yenileyip tekrar dene." }, 503);
    }
  }
  // Ortak sohbet geçmişi: her cihazdaki panel açılınca ve bir şey değişince buradan okur
  if (path === "/panel/chat" && (request.method === "GET" || request.method === "DELETE")) {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (!src.chatLog) return json({ log: null });
    try {
      if (request.method === "DELETE") await src.chatClear();
      return json({ log: request.method === "DELETE" ? [] : await src.chatLog() });
    } catch (err) {
      console.error("sohbet geçmişi okunamadı", err?.message);
      return json({ log: null });
    }
  }
  // Aklımda listesi: panelden ekle ve bitti işaretle; diğer cihazlar hemen yenilenir
  if (path === "/panel/aklimda" && (request.method === "POST" || request.method === "DELETE")) {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const body = await request.json().catch(() => ({}));
    if (request.method === "POST") {
      const r = await sirali(ctx, "aklimdaEkle", body.text);
      if (r.error) return json({ ok: false, error: r.error.replace(/<[^>]+>/g, "") }, r.dup ? 409 : 400);
    } else if (!(await sirali(ctx, "aklimdaBitti", String(body.id ?? "")))) {
      return json({ ok: false }, 404);
    }
    await ctx.pc?.call("notify").catch(() => {});
    return json({ ok: true });
  }
  // Anı defteri: sayfa listesi, fotoğraflar, ekle/değiştir/sil. Fotoğraflar yalnızca anahtarla okunur.
  if (path === "/panel/ani" || path === "/panel/ani/foto") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const day = new URL(request.url).searchParams.get("d");
    if (path === "/panel/ani/foto" && request.method === "GET") {
      const bytes = validDay(day, ctx.now) ? await aniImage(ctx.kv, day) : null;
      if (!bytes) return new Response("yok", { status: 404 });
      return new Response(bytes, {
        headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Robots-Tag": "noindex" },
      });
    }
    if (path !== "/panel/ani") return null;
    if (request.method === "GET") return json({ days: aniList(await loadAni(ctx.kv)) });
    if (Number(request.headers.get("Content-Length") ?? 0) > MAX_ANI_BYTES * 1.4 + 4096) return json({ error: "Fotoğraf çok büyük." }, 413);
    const body = await request.json().catch(() => ({}));
    const d = String(body.d ?? "");
    if (!validDay(d, ctx.now)) return json({ error: "Bu tarih olmaz (gelecekteki bir güne anı eklenemez)." }, 400);
    let ok;
    if (request.method === "DELETE") {
      ok = await dropAni(ctx.kv, d);
    } else if (request.method === "POST" && body.img) {
      let bytes;
      try {
        bytes = Uint8Array.from(atob(String(body.img)), (c) => c.charCodeAt(0));
      } catch {
        return json({ error: "Fotoğraf okunamadı." }, 400);
      }
      if (!isJpeg(bytes)) return json({ error: "Fotoğraf okunamadı." }, 400);
      const r = await saveAni(ctx.kv, d, bytes, body.cap, ctx.now);
      if (r.error) return json({ error: r.error }, 400);
      ok = true;
    } else if (request.method === "POST") {
      ok = await setCaption(ctx.kv, d, body.cap);
    } else {
      return null;
    }
    if (ok) await ctx.pc?.call("notify").catch(() => {});
    return json({ ok }, ok ? 200 : 404);
  }
  // Son mailler: bir mailin tamamı ("Devamını göster")
  // Panel sohbetindeki ekran görüntüsü: yalnızca sohbet geçmişinde olan bir fotoğraf, Telegram'dan okunur
  if (path === "/panel/foto" && request.method === "GET") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const f = new URL(request.url).searchParams.get("f") ?? "";
    if (!PHOTO_ID.test(f) || !ctx.tgFile || !src.chatLog) return json({ error: "Fotoğraf yok." }, 404);
    const log = await src.chatLog().catch(() => []);
    if (!log.some((h) => h?.img === f)) return json({ error: "Fotoğraf yok." }, 404);
    try {
      const bytes = await ctx.tgFile(f, MAX_SHOT_BYTES);
      return new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
    } catch (err) {
      console.error("panel: fotoğraf Telegram'dan okunamadı", err?.message);
      return json({ error: "Fotoğraf Telegram'dan okunamadı." }, 502);
    }
  }
  if (path === "/panel/mail" && request.method === "GET") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (ANN_ID.test(id)) {
      const ann = await announcementDetail(ctx, id);
      return ann ? json({ mail: ann }) : json({ error: "Duyuru Canvas'tan okunamadı, biraz sonra yeniden dene." }, 404);
    }
    const mail = /^[\w-]{1,40}$/.test(id) ? mailDetail((await readJson(ctx.kv, MAIL_KEY))?.mails, id) : null;
    return mail ? json({ mail }) : json({ error: "Bu mail artık listede yok." }, 404);
  }
  // İLGİLENMİYORUM: bu gönderenden ya da bu konuda mail gelmesin (POST), geri al (DELETE)
  if (path === "/panel/mute" && (request.method === "POST" || request.method === "DELETE")) {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const body = await request.json().catch(() => ({}));
    const by = String(body.by ?? "");
    if (request.method === "DELETE") {
      const ok = await unmuteMail(ctx.kv, by, String(body.k ?? ""));
      if (ok) await ctx.pc?.call("notify").catch(() => {});
      return json({ ok }, ok ? 200 : 404);
    }
    const r = await muteMail(ctx.kv, String(body.id ?? "").slice(0, 40), by);
    if (r.error) return json({ ok: false, error: r.error }, 400);
    await ctx.pc?.call("notify").catch(() => {});
    return json({ ok: true });
  }
  // Maillerde bulunan bir tarih için hatırlatma kur (🔔 HATIRLAT). Jarvis bunu kendiliğinden yapmaz.
  if (path === "/panel/date" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const body = await request.json().catch(() => ({}));
    const r = await remindNote(ctx, Number(body.id), await src.reminders().catch(() => []));
    if (r.error) return json({ ok: false, error: r.error }, r.already ? 409 : 400);
    await ctx.pc?.call("notify").catch(() => {});
    return json({ ok: true, times: r.times.map((t) => t.at) });
  }
  // Yaklaşanlar'dan bir tarihi siler; o tarih için kurulmuş hatırlatmalar da gider. Yalnızca tarih notu silinir.
  if (path === "/panel/date" && request.method === "DELETE") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const id = Number((await request.json().catch(() => ({}))).id);
    if (!(await loadMemory(ctx.kv)).notes.some((n) => n.id === id && n.kind === "tarih")) return json({ ok: false }, 404);
    await removeNote(ctx.kv, id);
    if (ctx.dropReminders) await ctx.dropReminders(id);
    await ctx.pc?.call("notify").catch(() => {});
    return json({ ok: true });
  }
  // Yaklaşanlar'dan fitness randevusu: o günün randevusu sitede iptal edilir (Telegram'daki /fitness iptal ile aynı iş).
  // Sonuç yazı olarak döner; iptal edilemediyse panel bunu gösterir.
  if (path === "/panel/fitness" && request.method === "DELETE") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String((await request.json().catch(() => ({}))).date ?? ""));
    if (!day) return json({ ok: false }, 400);
    // Yıl da yazılır: aralıkta "05.01" geçen yılın ocağı sanılıyordu
    const text = plainText(await cmdFitness(`iptal ${day[3]}.${day[2]}.${day[1]}`, ctx));
    await ctx.pc?.call("notify").catch(() => {});
    return json({ ok: true, text });
  }
  if (path === "/panel/reminder" && request.method === "DELETE") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const body = await request.json().catch(() => ({}));
    const ok = src.dropReminder ? await src.dropReminder(String(body.key ?? "")) : false;
    return json({ ok }, ok ? 200 : 400);
  }
  if (path === "/panel/plans" && request.method === "POST") {
    if (!(await authorized(request,ctx.kv))) return json({error:"yetkisiz"},401);
    if (!ctx.pc) return json({error:"Plan kaydı kullanılamıyor."},503);
    const body = await request.json().catch(()=>null);
    if (!body || !Number.isSafeInteger(body.rev)) return json({error:"Geçersiz plan."},400);
    const result = await ctx.pc.call("plans",body).catch(()=>({error:"Planın kaydedildiğini doğrulayamadım. Paneli yenile."}));
    return json(result,result.conflict ? 409 : result.error ? 400 : 200);
  }
  if (path === "/panel/notices" && request.method === "GET") {
    if (!(await authorized(request,ctx.kv))) return json({error:"yetkisiz"},401);
    const result = await ctx.pc?.call("notices",{}).catch(()=>null);
    return Array.isArray(result?.items) ? json(result) : json({error:"Bildirimler alınamadı."},503);
  }
  if (path === "/panel/activity" && request.method === "GET") {
    if (!(await authorized(request,ctx.kv))) return json({error:"yetkisiz"},401);
    try { return json({events:await cached(ctx,"panelActivity",60,()=>panelActivity(ctx))}); }
    catch { return json({error:"İşlem geçmişi alınamadı."},503); }
  }
  // Dersler bölümü: bugünkü dersi devamsızlık say (POST) ya da bugünün kaydını geri al (DELETE). İş /devamsizlik komutunda.
  if (path === "/panel/devam" && (request.method === "POST" || request.method === "DELETE")) {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const code = String((await request.json().catch(() => ({}))).code ?? "");
    if (!/^[A-Za-z]{2,5} ?\d{3,4}[A-Za-z]?$/.test(code)) return json({ ok: false, error: "ders kodu" }, 400);
    const before = JSON.stringify(await loadDevam(ctx.kv));
    const text = await cmdDevamsizlik(request.method === "POST" ? code : `${code} sil ${dateKey(ctx.now)}`, ctx);
    const changed = JSON.stringify(await loadDevam(ctx.kv)) !== before;
    if (changed) await ctx.pc?.call("notify").catch(() => {});
    // Komut ipucu satırları ("/devamsizlik donem 14" gibi) panelde işe yaramaz
    const short = dropHints(replyText(text), "/devamsizlik");
    return json({ ok: changed, text: short }, changed ? 200 : 409);
  }
  // Çıkış hesabı yalnız istenince: otobüs gelişleri bu düğmeyle okunur.
  // Harcama bölümü: yalnız açılınca okunur (bu ayın tek anahtarı); ana panelin önbelleğine girmez, notify gerekmez
  if (path === "/panel/harcama") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (request.method === "GET") {
      const ay = new URL(request.url).searchParams.get("ay");
      const d = await monthSummary(ctx.kv, ctx.now, ay || null);
      return d ? json(d) : json({ error: "ay" }, 400);   // biçim bozuk, gelecek ya da 12 aydan eski
    }
    const body = await request.json().catch(() => ({}));
    if (request.method === "POST") {
      const kurus = parseAmount(String(body.tutar ?? "").trim().replace(/\s+/g, ""));
      const cat = String(body.kategori ?? "").trim();
      const note = String(body.not ?? "").trim();
      if (kurus == null) return json({ error: "Tutarı sayı olarak yaz (örn. 85 ya da 85,50)." }, 400);
      if (!/^[\p{L}\d]{1,30}$/u.test(cat)) return json({ error: "Kategori tek kelime olmalı (en fazla 30 harf)." }, 400);
      if (note.length > 80) return json({ error: "Not en fazla 80 karakter olabilir." }, 400);
      const added = await sirali(ctx, "harcamaEkle", { kurus, cat, note, day: ctx.now });   // panelden yalnız bugüne
      if (added.error) return json({ error: added.error }, 400);
      return json({ ok: true, id: added.item.id, warn: added.warnings });   // düz yazı; sayfa textContent ile gösterir
    }
    if (request.method === "DELETE") {
      const id = Number(body.id);
      if (!Number.isInteger(id) || id < 1) return json({ error: "kayıt" }, 400);
      const { gone, unpaid = [] } = await sirali(ctx, "harcamaSil", id);
      if (!gone) return json({ error: "yok" }, 404);
      if (!unpaid.length) return json({ ok: true });
      await ctx.pc?.call("notify").catch(() => {});   // ödeme Yaklaşanlar'a geri döner
      return json({ ok: true, text: unpaid.map((ad) => `${ad} ödemesi artık ödenmemiş görünüyor.`).join("\n") });
    }
  }
  // Harcama bölümünden aylık bütçe: /harcama butce ile aynı yol (cmdButce). Bütçe buildPanel'de yok: notify gerekmez.
  if (path === "/panel/butce" && (request.method === "POST" || request.method === "DELETE")) {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (request.method === "DELETE") return json({ ok: true, text: replyText(await sirali(ctx, "butce", ["sil"])) });
    const tutar = String((await request.json().catch(() => ({}))).tutar ?? "").trim().replace(/\s+/g, "");
    const kurus = parseAmount(tutar);
    if (kurus == null || kurus <= 0 || kurus > MAX_KURUS) return json({ error: "Bütçe 0'dan büyük ve 100.000 TL'den küçük bir tutar olmalı." }, 400);
    return json({ ok: true, text: replyText(await sirali(ctx, "butce", [tutar])) });
  }
  // Menüdeki telefon bildirimi ayarı (akıllı teslim): ayar PcHub'da, sınırları oradaki ayarOf denetler; KV okunmaz.
  if (path === "/panel/teslim" && (request.method === "GET" || request.method === "POST")) {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (!ctx.pc) return json({ error: "kurulu değil" }, 503);
    let set = null;
    if (request.method === "POST") {
      const b = await request.json().catch(() => ({}));
      set = {};
      if (typeof b.derste === "boolean") set.derste = b.derste;
      if (Number.isInteger(b.butce)) set.butce = b.butce;
      if (!Object.keys(set).length) return json({ error: "ayar" }, 400);
    }
    const r = await ctx.pc.call("teslimayar", { gun: dateKey(ctx.now), ...(set ? { set } : {}) }).catch(() => null);
    if (!r?.ayar) return json({ error: "Ayara ulaşamadım." }, 503);
    if (set && Object.entries(set).some(([k, v]) => r.ayar[k] !== v)) return json({ error: "ayar" }, 400);
    return json({ ayar: r.ayar, bugun: r.bugun, bekleyen: r.bekleyen });
  }
  // Notlar: bir dersin final hesabı yalnız istenince (en fazla 2 Canvas isteği; not grupları 10 dk önbellekte). Kayıt yok.
  if (path === "/panel/final" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const code = String((await request.json().catch(() => ({}))).code ?? "").trim();
    if (!code || code.length > 60) return json({ error: "ders" }, 400);
    const text = dropHints(replyText(await cmdFinal(code, ctx)), "/final");
    return json({ text });
  }
  // Görevler bölümü: yalnız açılınca okunur (buildPanel'de yok). Yazmalar /gorev komutundan geçer: kurallar tek yerde.
  if (path === "/panel/gorev") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (request.method === "GET") {
      let s;
      try { s = await loadTasks(ctx.kv, true); } catch { return json({ error: "Görevler okunamadı." }, 503); }
      return json({ today: dateKey(ctx.now), items: openTasks(s), done: s.items.length - openTasks(s).length });
    }
    if (request.method !== "POST") return json({ error: "yöntem" }, 405);
    const body = await request.json().catch(() => ({}));
    const args = taskArgs(body);
    if (typeof args !== "string") return json({ error: args.error }, 400);
    if (body.op === "plan_vazgec") return json({ ok: true, text: await dropPlan(ctx.kv, body.id) });
    // Hatırlatma kuran ya da kurulu hatırlatmayı silebilecek işlem: Yaklaşanlar güncel kalsın diye panel önbelleği yenilenir
    let x;
    try { x = (await loadTasks(ctx.kv, true)).items.find((t) => t.id === body.id); } catch { return json({ error: "Görevler okunamadı; hiçbir şey değiştirilmedi." }, 503); }
    const touched = body.op === "hatirlat"
      || (x?.adimlar ?? []).some((a) => a.hat > ctx.now && (["bitti", "sil"].includes(body.op) || (["tamam", "kaydir"].includes(body.op) && a.n === body.n)));
    // Plan önerisinin "Kaydedeyim mi? evet / hayır" satırı sohbet içindir; panelde Kaydet ve Vazgeç düğmeleri var
    const text = dropHints(replyText(await cmdGorev(args, ctx)), "/gorev").split("\n").filter((l) => !/^Kayded|^Kaydetmek için/.test(l)).join("\n");
    if (touched) await ctx.pc?.call("notify").catch(() => {});
    const oneri = body.op === "planla" && (await ctx.kv.get(ONERI_PREFIX + body.id)) != null;
    return json({ ok: true, text, ...(body.op === "planla" ? { oneri } : {}) });
  }
  // Yaklaşanlar'daki ödeme satırının ÖDEDİM düğmesi: /odeme odedim ile aynı kurallar (işaret, harcama, tekrar kaydı, bütçe uyarısı)
  if (path === "/panel/odeme" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const body = await request.json().catch(() => ({}));
    const id = Number(body.id), ay = String(body.ay ?? "");
    if (!Number.isInteger(id) || id < 1 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(ay)) return json({ error: "ödeme" }, 400);
    if (!(await sirali(ctx, "odemeler")).items.some((x) => x.id === id)) return json({ ok: false }, 404);
    const text = replyText(await sirali(ctx, "odeme", `odedim ${id} ${ay}`));
    await ctx.pc?.call("notify").catch(() => {});
    return json({ ok: true, text });
  }
  if (path === "/panel/cikis" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (!src.cikis) return json({ error: "yok" }, 404);
    try { return json({ text: replyText(await src.cikis()) }); }
    catch { return json({ error: "Çıkış saati hesaplanamadı." }, 502); }
  }
  if (path === "/panel/bus" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    try {
      return json(await busCard(ctx, await request.json().catch(() => null)));
    } catch {
      return json({ error: "Kayseri Ulaşım verisi alınamadı. Biraz sonra tekrar dene." }, 502);
    }
  }
  if (path === "/panel/fitness" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const body = await request.json().catch(() => null);
    try {
      const result = await fitnessPicker(ctx, body);
      if (result.lines && src.fitnessLog) await src.fitnessLog(result.lines).catch(() => {});
      return json(result);
    } catch {
      return json({ error: "Sonucu doğrulayamadım. Tekrar denemeden önce siteyi kontrol et." });
    }
  }
  if (path === "/panel/chat" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const body = await request.json().catch(() => ({}));
    const text = String(body.text ?? "").trim().slice(0, 1000);
    // Konum (🚌 düğmesi): yalnızca o anki soru için kullanılır, saklanmaz
    const lat = Number(body.location?.lat), lon = Number(body.location?.lon);
    const location = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { latitude: lat, longitude: lon } : null;
    if (!text && !location) return json({ replies: [] });
    try {
      const replies = await src.chat(text, location, ["bus", "tram"].includes(body.only) ? body.only : null);
      // Mikrofonla söylenip gönderilen mesaj: cevabın sesli okunacak hâli de döner
      return json(body.sesli === true ? await withAudio({ replies, say: sayText(replies) }, body.ses, ctx) : { replies });
    } catch (err) {
      console.error("uygulama sohbeti cevaplanamadı", err?.message);
      return json({ replies: ["Şu an cevap veremedim, biraz sonra yeniden dener misin?"] });
    }
  }
  // Sesli komut: panel kaydı WAV olarak gönderir; yazıya çevrilir ve sohbet gibi cevaplanır. Kayıt saklanmaz, loglanmaz.
  // ?yazi=1 (mikrofon düğmesi): yalnızca yazıya çevrilir, hiçbir şey çalıştırılmaz; yazıyı kullanıcı görüp kendisi gönderir.
  if (path === "/panel/voice" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const params = new URL(request.url).searchParams, only = params.get("yazi") === "1";
    const off = "Sesli komut bu kurulumda açık değil.";
    if (only ? !src.transcribe : !src.voice) return json(only ? { text: "", error: off } : { text: "", replies: [off] });
    if (Number(request.headers.get("Content-Length") ?? 0) > MAX_PANEL_AUDIO) return json({ error: "Kayıt çok uzun (en fazla 1 dakika)." }, 413);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_PANEL_AUDIO) return json({ error: "Kayıt çok uzun (en fazla 1 dakika)." }, 413);
    if (!isWav(bytes)) return json({ error: "Ses kaydı okunamadı." }, 400);
    const deaf = "Ses kaydında bir şey duyamadım. Biraz daha yakından konuşup tekrar dener misin?";
    const failed = "Sesi yazıya çeviremedim. Birazdan tekrar dener misin ya da yazarak gönderir misin?";
    try {
      if (only) {
        const { text, heard } = await src.transcribe(bytes, params.get("son") === "1");
        return json(text ? { text, ...(heard ? { heard } : {}) } : { text: "", error: deaf });
      }
      const r = await src.voice(bytes);
      const spoke = Date.now();
      if (!r.text) return json({ text: "", replies: [deaf], bos: true });   // bos: panel bir kez daha dinler
      // İşlem sonucu kesinleştikten sonra seslendirme ve ortak geçmiş birbirini beklemez.
      const audio = withAudio(r, params.get("ses"), ctx);
      const log = Promise.resolve().then(() => src.logVoice?.(r)).catch(() => console.error("Sesli tur kaydedilemedi"));
      const out = await audio;
      const ses = Date.now() - spoke;
      await log;
      // Son iki iş eşzamanlıdır. Yalnızca süreleri yaz, konuşma içeriğini kaydetme.
      if (r.ms) console.log("sesli tur süreleri", JSON.stringify({ ...r.ms, ses, sesVeKayit: Date.now() - spoke }));
      return json(out);
    } catch (err) {
      console.error("panel sesi çevrilemedi", err?.message);
      return json(only ? { text: "", error: failed } : { text: "", replies: [failed] });
    }
  }
  // Cevabı Google'ın Türkçe sesiyle okutmak için MP3 (base64). Yazı ve ses saklanmaz, loglanmaz.
  if (path === "/panel/say" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (!ctx.tts) return json({ error: "Google sesi bu kurulumda açık değil." }, 404);
    const body = await request.json().catch(() => ({}));
    const text = String(body.text ?? "").trim().slice(0, MAX_SPOKEN + 40);
    if (!text) return json({ error: "Okunacak yazı yok." }, 400);
    try {
      return json({ audio: await ctx.tts(text, String(body.voice ?? "")) });
    } catch (err) {
      console.error("panel sesi üretilemedi", err?.message);
      return json({ error: "Ses üretilemedi." }, 502);
    }
  }
  if (path === "/panel/push" && (request.method === "POST" || request.method === "DELETE")) {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (!ctx.pc) return json({ error: "Bildirimler bu kurulumda yok." }, 400);
    const body = await request.json().catch(() => ({}));
    if (request.method === "DELETE") return json(await ctx.pc.call("pushunsub", { endpoint: String(body.endpoint ?? "") }));
    const r = await ctx.pc.call("pushsub", { sub: body.sub, test: true });
    return json(r, r.ok ? 200 : r.error ? 503 : 400);
  }
  if (path === "/panel/push-key" && request.method === "GET") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (!ctx.pc) return json({ error: "Bildirimler bu kurulumda yok." }, 400);
    return json(await ctx.pc.call("vapid"));
  }
  // Telefonumu bul: panel bilgisayarda açıkken düğmeyle başlar; telefonda bildirime dokununca durur.
  if ((path === "/panel/bul" || path === "/panel/found") && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (!ctx.pc) return json({ text: "Bildirimler bu kurulumda yok." });
    if (path === "/panel/found") return json(await ctx.pc.call("findstop"));
    return json({ text: findText(await ctx.pc.call("find")) });
  }
  if (path === "/panel/resume" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    const body = await request.json().catch(() => null);
    if (!["save", "done"].includes(body?.action)) return json({ error: "Geçersiz işlem." }, 400);
    const result = await ctx.pc?.call("resume", body).catch(() => null);
    if (!result || (!result.error && !Object.hasOwn(result, "item"))) return json({ error: "Kayıt doğrulanamadı." }, 503);
    return json(result, result.conflict ? 409 : result.error ? 400 : 200);
  }
  if (path === "/panel/welcome" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (!ctx.pc || await muted(ctx).catch(() => true)) return json({ show: false });
    const result = await ctx.pc.call("welcome").catch(() => null);
    return json({ show: result?.show === true });
  }
  if (path === "/panel/pc" && request.method === "POST") {
    if (!(await authorized(request, ctx.kv))) return json({ error: "yetkisiz" }, 401);
    if (!ctx.pc) return json({ text: "Bilgisayar bağlantısı kurulu değil." });
    const body = await request.json().catch(() => ({}));
    const is = String(body.is ?? "");
    if (!PC_ACTIONS.has(is)) return json({ error: "Bu iş panelden yapılamaz." }, 400);
    const r = await ctx.pc.call("send", { is, arg: String(body.arg ?? "").slice(0, 20) });
    const text = !r.paired ? "Bilgisayar bağlı değil. Telegram'da /pc bağla yaz."
      : !r.online ? "Bilgisayar şu an bağlı değil."
        : r.timeout ? "İletildi, cevap bekleniyor."
          : r.reply || (is === "ekran" ? "Ekran görüntüsü Telegram'a ve sohbete gönderildi." : "Tamam.");
    return json({ text });
  }
  return null;
}

