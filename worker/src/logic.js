// Saf mantık: zaman hesabı, komut ayrıştırma, menü metni. Ağ ya da depolama yok, testi kolay.

const TR_OFFSET_MS = 3 * 60 * 60 * 1000; // Türkiye saati = UTC+3, yaz saati yok
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

export const WEEKDAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
export const MONTH_NAMES = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const WEEKDAY_KEYS = ["pazar", "pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi"];

export function esc(text) {
  return String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const sha = async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

// Gizli anahtar karşılaştırması: iki değer özetlenip bayt bayt karşılaştırılır, uzunluk ve süre anahtardan bilgi
// sızdırmaz. Boş ya da metin olmayan değer hiçbir zaman eşleşmez (iki boş anahtar "doğru" sayılmasın).
export async function sameKey(given, real) {
  if (typeof given !== "string" || typeof real !== "string" || !given || !real) return false;
  const [a, b] = await Promise.all([sha(given), sha(real)]);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Türkçe harfleri sadeleştirir: "Yarın" -> "yarin", "ÇARŞAMBA" -> "carsamba"
export function plain(text) {
  return String(text ?? "")
    .replace(/İ/g, "i").replace(/I/g, "i").toLowerCase()
    .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g")
    .replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c").trim();
}

// Listedeki sıra: "2", "2.", "#2", "2'yi", "2. madde", "ikinci", "ikincisini", "ilk" -> 2 (ilk 1). Başka bir şeyse null.
// Yapay zekâ ve kullanıcı numarayı bu biçimlerin hepsiyle yazar; yalnızca "2" beklemek "bulamadım" dedirtir.
const ORDINALS = ["birinci", "ikinci", "ucuncu", "dorduncu", "besinci", "altinci", "yedinci", "sekizinci", "dokuzuncu", "onuncu"];
const LIST_WORDS = /^(madde|numara|nolu|no|sira|mail|kargo|hatirlatma|plan|takip|dosya|not)\p{L}*$/u;
export function listNumber(text) {
  const words = plain(text).replace(/['’]\p{L}*/gu, "").replace(/[#.)]/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 2 || (words[1] && !LIST_WORDS.test(words[1]))) return null;
  const w = words[0];
  if (/^\d{1,2}$/.test(w)) return Number(w) || null;
  if (/^ilk(i|ini)?$/.test(w)) return 1;
  const i = ORDINALS.findIndex((o) => w.startsWith(o) && w.length - o.length <= 4);
  return i >= 0 ? i + 1 : null;
}

// Türkçe hâl ekleri (plain yazıyla): "okul-a", "okul-daki", "ildem-e", "meydani-na", "selimiye-den", "hastanesi-ne".
// Ad ekle yazılınca da bulunsun diye: stems("okuldaki") -> ["okuldaki", "okul"] (uzundan kısaya, kök en az 2 harf).
const CASE_SUFFIX = /^(y?[aeiu]|n?[iu]n|y?l[ae]|n?[dt][ae](ki|n)?|[iu]?n[ae]|[iu]?n[dt][ae](ki|n)?|s[iu])$/;
export function stems(word) {
  const w = plain(word);
  const out = [w];
  for (let i = w.length - 1; i >= 2; i -= 1) if (CASE_SUFFIX.test(w.slice(i))) out.push(w.slice(0, i));
  return out;
}

// Türkiye saatine göre takvim parçaları
export function trParts(ms) {
  const d = new Date(ms + TR_OFFSET_MS);
  return {
    y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
    hh: d.getUTCHours(), mm: d.getUTCMinutes(), wd: d.getUTCDay(),
  };
}

// Türkiye saatiyle verilen tarih ve saatin UTC milisaniyesi
export function trToMs(y, m, d, hh = 0, mm = 0) {
  return Date.UTC(y, m - 1, d, hh, mm) - TR_OFFSET_MS;
}

const two = (n) => String(n).padStart(2, "0");

// Kaydı değiştirecek yol, okuyamadığı kaydı boş sayıp üstüne yazmasın: strict yükleyiciler bunu fırlatır.
export class ReadFail extends Error {}
export const READ_FAIL = "Kaydı şu an okuyamadım; hiçbir şeyi değiştirmedim. Biraz sonra yeniden dener misin?";

export function dateKey(ms) {
  const p = trParts(ms);
  return `${p.y}-${two(p.m)}-${two(p.d)}`;
}

export function fmtDateTime(ms) {
  const p = trParts(ms);
  return `${WEEKDAYS[p.wd]} ${two(p.d)}.${two(p.m)} ${two(p.hh)}:${two(p.mm)}`;
}

// fmtDateTime gibi; zaman bugünden başka bir yıldaysa yılı da yazar ("Çarşamba 22.12.2027 09:00")
// Durağa mesafe (otobüs ve tramvay): önce 10 m'ye yuvarlanır, sonra birim seçilir, böylece 995 m "1000 m" değil "1.0 km" olur.
// Yuvarlama sıfıra düşerse "0 m uzakta" yerine "10 m'den yakın". 1 km ve üstü eskisi gibi km'nin ondalığı.
export function distanceText(km) {
  const m = Math.round(km * 100) * 10;
  if (m < 10) return "10\u00a0m'den yakın";
  return m < 1000 ? `${m}\u00a0m uzakta` : `${Math.max(km, 1).toFixed(1)}\u00a0km uzakta`;
}

export function fmtDateTimeFrom(ms, nowMs) {
  const p = trParts(ms);
  if (p.y === trParts(nowMs).y) return fmtDateTime(ms);
  return `${WEEKDAYS[p.wd]} ${two(p.d)}.${two(p.m)}.${p.y} ${two(p.hh)}:${two(p.mm)}`;
}

export function fmtDate(ms) {
  const p = trParts(ms);
  return `${WEEKDAYS[p.wd]}, ${two(p.d)}.${two(p.m)}.${p.y}`;
}

// Zamanlayıcı: GitHub'ın kendi zamanlayıcısı işleri saatlerce geciktirebildiği için
// Canvas/mail kontrolünü ve sabah özetini bot başlatır. Şu an zamanı gelen işleri döndürür.
// Sabah/akşam saatleri Python tarafında da var: jarvis/send_window.py (GitHub'ın yedek zamanlayıcısı bu aralık dışında göndermez).
export const CANVAS_EVERY_MIN = 10;
export const MORNING_HOUR = 8;      // Türkiye saati
export const MORNING_UNTIL = 12;    // bu saatten sonra o günün özeti artık gönderilmez
export const EVENING_HOUR = 21;     // akşam önizlemesi; gece yarısına kadar yakalanır

export const INISIYATIF_KEY = "inisiyatif";

// Sessiz saatler (Türkiye saati): bu aralıkta Canvas/mail kontrolü başlatılmaz, yani bildirim gelmez.
// Birikenler sabah ilk kontrolde gönderilir. Aynı değerler Python tarafında da var: jarvis/agents/canvas_notifier.py
export const QUIET_FROM = 0;
export const QUIET_UNTIL = 7;

export function isQuiet(nowMs) {
  const { hh } = trParts(nowMs);
  return hh >= QUIET_FROM && hh < QUIET_UNTIL;
}

export function dueJobs(nowMs) {
  const p = trParts(nowMs);
  const jobs = [];
  if (p.mm % CANVAS_EVERY_MIN < 2 && !isQuiet(nowMs)) jobs.push("canvas");   // bot 2 dakikada bir uyanır: :00, :10, :20 ...
  if (p.hh >= MORNING_HOUR && p.hh < MORNING_UNTIL) jobs.push("morning");   // günde bir kez, çağıran taraf süzer
  if (p.hh >= EVENING_HOUR) jobs.push("evening");                             // günde bir kez
  return jobs;
}

// "/yemek@bot yarın" -> { command: "yemek", args: "yarın" }
export function parseCommand(text) {
  const m = /^\/([a-zA-Z_ğüşıöçĞÜŞİÖÇ]+)(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(String(text ?? "").trim());
  if (!m) return null;
  return { command: plain(m[1]), args: (m[2] ?? "").trim() };
}

// Gün ifadesini o günün başlangıcına (Türkiye saati 00:00) çevirir. Anlaşılmazsa null.
// Date.UTC 31.02'yi 03.03'e, 0099 yılını 1999'a taşır: kurulan tarih girilen yıl, ay ve güne denk değilse tarih yoktur
export function sameDate(ms, year, month, day) {
  const p = trParts(ms);
  return p.y === year && p.m === month && p.d === day;
}

export function parseDay(word, nowMs) {
  const w = plain(word);
  const p = trParts(nowMs);
  const today = trToMs(p.y, p.m, p.d);
  if (w === "" || w === "bugun") return today;
  if (w === "yarin") return today + DAY;
  if (w === "dun") return today - DAY;
  const wd = WEEKDAY_KEYS.indexOf(w);
  if (wd >= 0) return today + ((wd - p.wd + 7) % 7) * DAY; // bugün o günse bugün
  const m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?$/.exec(w);
  if (m) {
    const day = +m[1], month = +m[2];
    if (day < 1 || day > 31 || month < 1 || month > 12) return null;
    // Yıl yazılmamışsa yalnız yıl dönümü: Aralık'ta "05.01" gelecek Ocak, Ocak'ta "30.12" geçen Aralık. Diğer aylar bu yıl.
    const year = m[3] ? +m[3] : p.y + (p.m === 12 && month === 1) - (p.m === 1 && month === 12);
    const ms = trToMs(year, month, day);
    return sameDate(ms, year, month, day) ? ms : null;
  }
  // Açık "2027-01-05": yıl aynen, yıl dönümü kuralı yok
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w);
  if (iso) {
    const ms = trToMs(+iso[1], +iso[2], +iso[3]);
    return sameDate(ms, +iso[1], +iso[2], +iso[3]) ? ms : null;
  }
  return null;
}

// "dun", "pazartesi", "5.1", "2027-01-05" -> o günün başlangıcı. Haftanın günü en yakın geçmiş gündür. Gelecek gün olmaz.
export function pastDay(word, nowMs) {
  const p = trParts(nowMs);
  const today = trToMs(p.y, p.m, p.d);
  let day = parseDay(word, nowMs);
  if (day == null || !Number.isFinite(day)) return null;
  // Yalnız haftanın günü adı ileriye düşer (parseDay sıradakini verir); onu geçen haftaya çek.
  if (day > today && !/^\d/.test(word) && plain(word) !== "yarin") day -= 7 * DAY;
  return day > today ? null : day;
}

// "/hatirlat" komutunun devamını çözer.
// Dönen değer: { at, text } ya da { error }.
export function parseReminder(args, nowMs) {
  const s = String(args ?? "").trim();
  if (!s) return { error: "empty" };
  const p = trParts(nowMs);
  const today = trToMs(p.y, p.m, p.d);
  const validTime = (hh, mm) => hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
  let m;

  // "30 dk su iç", "2 saat ...", "3 gün ..."
  m = /^(\d{1,4})\s*(dk|dakika|saat|sa|gün|gun)\.?\s+([\s\S]+)$/i.exec(s);
  if (m) {
    const n = +m[1];
    const unit = plain(m[2]);
    const mult = unit.startsWith("d") ? MIN : unit.startsWith("s") ? 60 * MIN : DAY;
    if (n < 1) return { error: "past" };
    return { at: nowMs + n * mult, text: m[3].trim() };
  }

  // "2027-01-05 15:00 ...": açık yıl, seneye taşınmaz
  m = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2})[:.](\d{2})\s+([\s\S]+)$/.exec(s);
  if (m) {
    const month = +m[2], day = +m[3], hh = +m[4], mm = +m[5];
    // Takvimde olmayan gün (31.02) saat hatasından önce söylenir: { error: "date", date: girilen yazım }
    if (!sameDate(trToMs(+m[1], month, day), +m[1], month, day)) return { error: "date", date: s.slice(0, s.search(/\s/)) };
    if (!validTime(hh, mm)) return { error: "format" };
    const at = trToMs(+m[1], month, day, hh, mm);
    if (at <= nowMs) return { error: "past" };
    return { at, text: m[6].trim() };
  }

  // "14.11 15:00 ..." ya da "14.11.2026 15:00 ..."
  m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?\s+(\d{1,2})[:.](\d{2})\s+([\s\S]+)$/.exec(s);
  if (m) {
    const day = +m[1], month = +m[2], hh = +m[4], mm = +m[5];
    const date = s.slice(0, s.search(/\s/));
    if (day < 1 || day > 31 || month < 1 || month > 12) return { error: "date", date };
    if (!validTime(hh, mm)) {
      // Saat bozuk olsa da gün hiçbir aday yılda yoksa önce o söylenir (yılsızsa bu yıl ya da seneye)
      const years = m[3] ? [+m[3]] : [p.y, p.y + 1];
      return years.some((y) => sameDate(trToMs(y, month, day), y, month, day)) ? { error: "format" } : { error: "date", date };
    }
    let year = m[3] ? +m[3] : p.y;
    let at = trToMs(year, month, day, hh, mm);
    if (at <= nowMs && !m[3]) at = trToMs((year += 1), month, day, hh, mm); // geçmişse seneye
    if (!sameDate(at, year, month, day)) return { error: "date", date };
    if (at <= nowMs) return { error: "past" };
    return { at, text: m[6].trim() };
  }

  // "yarın 15:00 ...", "cuma 09:30 ...", "bugün 18:00 ..."
  m = /^(\S+)\s+(\d{1,2})[:.](\d{2})\s+([\s\S]+)$/.exec(s);
  if (m && !/^\d/.test(m[1])) {
    const dayStart = parseDay(m[1], nowMs);
    const hh = +m[2], mm = +m[3];
    if (dayStart !== null) {
      if (!validTime(hh, mm)) return { error: "format" };
      let at = dayStart + (hh * 60 + mm) * MIN;
      const isWeekday = WEEKDAY_KEYS.includes(plain(m[1]));
      if (at <= nowMs && isWeekday) at += 7 * DAY; // bugün o gün ama saat geçmiş: haftaya
      if (at <= nowMs) return { error: "past" };
      return { at, text: m[4].trim() };
    }
  }

  // "15:00 ..." -> bugün, saat geçtiyse yarın
  m = /^(\d{1,2})[:.](\d{2})\s+([\s\S]+)$/.exec(s);
  if (m) {
    const hh = +m[1], mm = +m[2];
    if (!validTime(hh, mm)) return { error: "format" };
    let at = today + (hh * 60 + mm) * MIN;
    if (at <= nowMs) at += DAY;
    return { at, text: m[3].trim() };
  }

  return { error: "format" };
}

// Menü verisi: { "days": { "2026-11-13": <gün> } }. Bir gün üç biçimde olabilir:
//   ["Çorba", "Pilav"]                                  -> düz liste
//   { "Çorba": "Yayla", "Ana yemek": "Tas kebabı", "Kalori": 942 }  -> etiketli tek öğün
//   { "Öğle": ["..."], "Akşam": ["..."] }               -> birden çok öğün
export function formatMenu(menu, dayMs) {
  const entry = menu?.days?.[dateKey(dayMs)];
  if (!entry) return null;
  const blocks = [];
  if (Array.isArray(entry)) {
    if (entry.length) blocks.push(entry.map((i) => `• ${esc(i)}`).join("\n"));
  } else {
    const labeled = [];
    for (const [name, value] of Object.entries(entry)) {
      if (Array.isArray(value) && value.length) {
        blocks.push(`<b>${esc(name)}</b>\n` + value.map((i) => `• ${esc(i)}`).join("\n"));
      } else if (typeof value === "string" && value) {
        labeled.push(`• <b>${esc(name)}:</b> ${esc(value)}`);
      }
    }
    if (labeled.length) blocks.unshift(labeled.join("\n"));
    const kcal = [];
    if (Number.isFinite(entry["Kalori"])) kcal.push(`${entry["Kalori"]} kcal`);
    if (Number.isFinite(entry["Vejetaryen kalori"])) kcal.push(`vejetaryen menü ${entry["Vejetaryen kalori"]} kcal`);
    if (blocks.length && kcal.length) blocks.push(`<i>${kcal.join(" · ")}</i>`);
  }
  if (!blocks.length) return null;
  return `🍽 <b>${esc(fmtDate(dayMs))}</b>\n\n${blocks.join("\n\n")}`;
}

// ---------------------------------------------------------------------------
// Ders programı. Metin biçimi (her satırda bir ders): "Pazartesi 10:00-11:45 EE452 F0C04 not"
const SCHEDULE_LINE = /^(\S+)\s+(\d{1,2})[:.](\d{2})\s*[-–]\s*(\d{1,2})[:.](\d{2})\s+(\S+)(?:\s+(\S+))?(?:\s+(.+))?$/;

// Dönen değer: { <hafta günü, 0=Pazar>: [{ start, end, code, room, note }] }
export function parseSchedule(text) {
  const out = {};
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const m = SCHEDULE_LINE.exec(raw.trim());
    const wd = m ? WEEKDAY_KEYS.indexOf(plain(m[1])) : -1;
    if (wd < 0) continue;
    (out[wd] ??= []).push({
      start: `${two(+m[2])}:${m[3]}`, end: `${two(+m[4])}:${m[5]}`,
      code: m[6], room: m[7] ?? "", note: (m[8] ?? "").trim(),
    });
  }
  for (const list of Object.values(out)) list.sort((a, b) => (a.start + a.code < b.start + b.code ? -1 : 1));
  return out;
}

export function lessonsFor(schedule, dayMs, names = {}) {
  return (schedule?.[trParts(dayMs).wd] ?? []).map((x) => {
    const [sh, sm] = x.start.split(":").map(Number);
    const [eh, em] = x.end.split(":").map(Number);
    const p = trParts(dayMs);
    return {
      start: x.start, end: x.end, code: x.code, name: names?.[x.code] ?? "", room: x.room ?? "",
      startMs: trToMs(p.y, p.m, p.d, sh, sm), endMs: trToMs(p.y, p.m, p.d, eh, em),
    };
  });
}

// Ders adının başında dersin kendisini anlatmayan kelimeler (dönem, şube) atlanır.
const NOISE = new Set(["guz", "bahar", "yaz", "fall", "spring", "summer", "section", "sec", "sube", "donemi", "donem"]);
const norm = (text) => plain(text).replace(/[^0-9a-z]/g, "");

// Ders kodunun Canvas'taki adının ilk kelimesi ("EE452" -> "Digital"). Bulunamazsa "".
export function firstWord(code, courses) {
  const key = norm(code);
  if (!key) return "";
  let match = null;
  for (const c of courses ?? []) {
    if (norm(c?.course_code) === key) { match = c; break; }
    if (!match && (norm(c?.course_code).includes(key) || norm(c?.name).includes(key))) match = c;
  }
  if (!match) return "";
  // Adın içinde kodun kendisi de geçebilir ("EE452 - Digital ...", "EE 452 Digital ..."): onu çıkar.
  const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = /^(\p{L}+)(\d+)$/u.exec(String(code).trim());
  const pattern = m ? `${escRe(m[1])}[\\s\\-_.]*${m[2]}` : escRe(String(code).trim());
  const name = String(match.name ?? "").replace(new RegExp(pattern, "giu"), " ");
  for (const word of name.split(/[^\p{L}\p{N}_]+/u)) {
    if (word.length >= 2 && !/\d/.test(word) && !NOISE.has(plain(word))) return word;
  }
  return "";
}

// names: { <ders kodu>: <adının ilk kelimesi> }; verilirse kodun önüne yazılır.
// nowMs aynı güne düşüyorsa bitiş saati gelmiş ders düz metinle "bitti" diye işaretlenir (sohbet yanıtına da geçsin)
export function formatSchedule(schedule, dayMs, names = {}, nowMs = null) {
  const lessons = schedule?.[trParts(dayMs).wd] ?? [];
  if (!lessons.length) return null;
  const label = (x) => (names?.[x.code] ? `${names[x.code]} ${x.code}` : x.code);
  const today = nowMs != null && dateKey(nowMs) === dateKey(dayMs);
  const ended = (x) => {
    const [h, m] = x.end.split(":").map(Number);
    const p = trParts(dayMs);
    return today && nowMs >= trToMs(p.y, p.m, p.d, h, m);
  };
  const lines = lessons.map((x) =>
    `• <b>${x.start}–${x.end}</b> ${esc(label(x))}` + (x.room ? ` · ${esc(x.room)}` : "") + (x.note ? ` (${esc(x.note)})` : "") +
    (ended(x) ? " · bitti" : ""));
  return `📚 <b>${esc(fmtDate(dayMs))}</b>\n\n${lines.join("\n")}`;
}

// ---------------------------------------------------------------------------
// Canvas: bekleyen ödevler ve notlar. Girdi Canvas'ın verdiği ham ders ve ödev listeleridir.
const OVERDUE_DAYS = 14;    // daha eski gecikmeler listeyi kalabalıklaştırmasın
const UPCOMING_DAYS = 30;
const MAX_LINES = 20;
const MAX_GRADES = 10;

export function isSubmitted(a) {
  const sub = a?.submission ?? {};
  return Boolean(sub.submitted_at) || ["submitted", "graded"].includes(sub.workflow_state) || Boolean(sub.excused);
}

// Teslim tarihi geçmiş ödev gerçekten eksik mi? Canvas'ın kendi "missing" işaretine güvenir.
export function isMissing(a) {
  const missing = a?.submission?.missing;
  if (missing !== undefined && missing !== null) return Boolean(missing);
  return (a?.submission_types ?? []).some((t) => t.startsWith("online") || t === "external_tool");
}

const courseName = (c) => c?.course_code || c?.name || "";
const num = (n) => String(Number.isInteger(n) ? n : +Number(n).toFixed(2));
const titled = (a) => (a.html_url ? `<a href="${esc(a.html_url)}">${esc(a.name)}</a>` : esc(a.name));

// assignmentsByCourse: Map<ders id, ödev listesi>
export function formatPending(courses, assignmentsByCourse, nowMs, missing = 0) {
  const overdue = [], upcoming = [];
  let old = 0;   // OVERDUE_DAYS'ten eski, teslim edilmemiş: listelenmez ama sayısı söylenir
  for (const c of courses) {
    for (const a of assignmentsByCourse.get(c.id) ?? []) {
      if (!a?.due_at || a.published === false || isSubmitted(a)) continue;
      const due = Date.parse(a.due_at);
      if (Number.isNaN(due)) continue;
      const item = { due, course: courseName(c), a };
      if (due < nowMs) {
        if (!isMissing(a)) continue;
        if (nowMs - due <= OVERDUE_DAYS * DAY) overdue.push(item);
        else old++;
      } else if (due - nowMs <= UPCOMING_DAYS * DAY) upcoming.push(item);
    }
  }
  const oldNote = old ? `⚠️ ${OVERDUE_DAYS} günden eski ${old} gecikmiş ödev listelenmedi · Canvas'ta bak.` : "";
  if (!overdue.length && !upcoming.length) {
    if (missing) return ["Okunabilen kayıtlarda bekleyen ödev görünmüyor.", oldNote].filter(Boolean).join("\n");
    if (old) return `Önümüzdeki ${UPCOMING_DAYS} günde teslim görünmüyor.\n${oldNote}`;
    return `✅ Bekleyen ödev yok. Önümüzdeki ${UPCOMING_DAYS} günde teslim görünmüyor.`;
  }
  const today = dateKey(nowMs), tomorrow = dateKey(nowMs + DAY);
  const when = (ms) => {
    const p = trParts(ms), time = `${two(p.hh)}:${two(p.mm)}`;
    if (dateKey(ms) === today) return `Bugün ${time}`;
    if (dateKey(ms) === tomorrow) return `Yarın ${time}`;
    return fmtDateTime(ms);
  };
  const block = (title, items) => {
    items.sort((x, y) => x.due - y.due);
    const lines = items.slice(0, MAX_LINES).map((i) => `• <b>${when(i.due)}</b> ${esc(i.course)}: ${titled(i.a)}`);
    if (items.length > MAX_LINES) lines.push(`… ve ${items.length - MAX_LINES} tane daha`);
    return `${title}\n${lines.join("\n")}`;
  };
  const parts = ["📝 <b>Bekleyen ödevler</b>"];
  if (overdue.length) parts.push(block("⚠️ <b>Gecikenler</b> (teslim edilmemiş)", overdue));
  if (upcoming.length) parts.push(block("📅 <b>Yaklaşanlar</b>", upcoming));
  if (oldNote) parts.push(oldNote);
  return parts.join("\n\n");
}

// Girilen notlar (en yenisi önde, en çok MAX_GRADES) ve derslerin güncel ortalaması: /notlar ve paneldeki Notlar kutusu
export function gradeData(courses, assignmentsByCourse) {
  const graded = [], totals = [];
  for (const c of courses ?? []) {
    for (const a of assignmentsByCourse.get(c.id) ?? []) {
      const sub = a?.submission;
      if (!sub || sub.excused || (sub.score == null && !sub.grade)) continue;
      const at = Date.parse(sub.graded_at ?? sub.posted_at ?? "") || 0;
      const pts = a.points_possible;
      let shown = sub.score != null && pts ? `${num(sub.score)}/${num(pts)}` : String(sub.grade ?? num(sub.score));
      if (sub.grade && sub.score != null && String(sub.grade) !== num(sub.score)) shown = `${sub.grade} (${shown})`;
      graded.push({ at, course: courseName(c), name: String(a.name ?? ""), url: a.html_url ?? "", shown });
    }
  }
  for (const c of courses ?? []) {
    const e = (c.enrollments ?? []).find((x) => x.computed_current_score != null || x.computed_current_grade);
    if (!e) continue;
    const score = e.computed_current_score != null ? `%${num(e.computed_current_score)}` : "";
    const grade = e.computed_current_grade ? (score ? ` (${e.computed_current_grade})` : e.computed_current_grade) : "";
    totals.push({ course: courseName(c), shown: score + grade });
  }
  graded.sort((x, y) => y.at - x.at);
  return { graded: graded.slice(0, MAX_GRADES), totals };
}

export function formatGrades(courses, assignmentsByCourse) {
  const { graded, totals } = gradeData(courses, assignmentsByCourse);
  if (!graded.length && !totals.length) return "📊 Henüz girilmiş bir not görünmüyor.";
  const parts = [];
  if (graded.length) {
    parts.push("📊 <b>Son notlar</b>\n" + graded.map((g) => `• ${esc(g.course)}: ${titled({ html_url: g.url, name: g.name })} → <b>${esc(g.shown)}</b>`
      + (g.at ? ` <i>${fmtDate(g.at).split(", ")[1].slice(0, 5)}</i>` : "")).join("\n"));
  }
  if (totals.length) parts.push("🎓 <b>Derslerde güncel durum</b>\n" + totals.map((t) => `• ${esc(t.course)}: <b>${esc(t.shown)}</b>`).join("\n"));
  return parts.join("\n\n");
}

// Son mailler: mail ajanı (GitHub'da çalışır) gördüğü mailleri kısa hâlleriyle bu anahtara yazar.
// Aynı ad Python tarafında da var: jarvis/recent_mail.py (KEY).
// Onay bekleyen iş (brain.js resolvePending): sıradaki "evet" onu yapar. Mail tarihlerinin hatırlatma teklifi de buraya yazılır.
export const PENDING_KEY = "ai:pending";

// Otomatik bildirimin paneldeki bölümü. Ajanlar mesajı hep aynı simgeyle başlatır (canvas_notifier, mail_notifier, menu_import).
const NOTICE_SECTIONS = [["📊", "s-notlar"], ["📝", "s-odev"], ["📧", "s-mail"], ["⏰", "s-hatir"], ["🍽", "s-yemek"]];
export function noticeSection(text) {
  const t = String(text ?? "").trimStart();
  return NOTICE_SECTIONS.find(([icon]) => t.startsWith(icon))?.[1] ?? "";
}
export function noticeUrl(text) {
  const s = noticeSection(text);
  return "/panel?bildirim=1" + (s ? "&bolum=" + s : "");
}
export const MAIL_KEY = "mail:recent";
export const INBOX_KEY = "panel:inbox";   // Canvas bildirimlerinin panele kuyruğu (jarvis/panel_inbox.py KEY ile aynı)
const MAIL_LIST = 8;           // liste görünümünde gösterilen mail sayısı
const MAIL_FULL = 2;           // en fazla bu kadar mail tam metniyle gösterilir
const MAIL_PREVIEW = 160;
const MAIL_MAX_CHARS = 3600;   // Telegram mesaj sınırının altında kal
const MAIL_FULL_CHARS = 2800;  // tam metinle gösterilen maillerin toplam yazısı (uzunsa kesilir, tamamı /mailler oku ile)
const MAIL_PAGE = 3200;        // /mailler oku: bir mesajdaki metin (mail ajanı mail başına en fazla 6.000 karakter saklar)

const cut = (text, n) => (text.length <= n ? text : `${text.slice(0, n).trimEnd()}…`);
export const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

// Uzun yazıyı en fazla max karakterlik parçalara böler: önce paragraf, sonra satır, sonra boşluktan; olmazsa tam sınırdan.
export function splitText(text, max) {
  const parts = [];
  let rest = String(text ?? "").trim();
  while (rest.length > max) {
    const head = rest.slice(0, max + 1);
    let at = head.lastIndexOf("\n\n");
    if (at < max / 2) at = head.lastIndexOf("\n");
    if (at < max / 2) at = head.lastIndexOf(" ");
    if (at < max / 2) at = max;
    parts.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

// "/mailler oku 3 [2]": en yeniden sayınca 3. mailin tamamı, sayfa sayfa (her sayfa tek Telegram mesajına sığar).
function readMail(all, n, page) {
  const m = all[n - 1];
  if (!m) return `📧 Son ${all.length} mail içinde ${n}. mail yok. Listeyi görmek için: /mailler`;
  const pages = splitText(m.text, MAIL_PAGE);
  const p = Math.min(Math.max(page, 1), Math.max(pages.length, 1));
  const lines = [
    `📧 <b>${esc(m.from)}</b>${m.at ? ` · ${esc(fmtDateTime(m.at))}` : ""}${pages.length > 1 ? ` · ${p}/${pages.length}` : ""}`,
    esc(m.subject),
    "",
    pages.length ? esc(pages[p - 1]) : "<i>(Metni yok.)</i>",
  ];
  if (p === pages.length && m.files?.length) lines.push("", `📎 ${esc(m.files.join(", "))}`);
  if (p < pages.length) lines.push("", `<i>(Devamı: <code>/mailler oku ${n} ${p + 1}</code>)</i>`);
  return lines.join("\n");
}

// "/mailler" komutunun cevabı. args: boş (son mailler), sayı (son N mail), aranan kelime ya da "oku N" (N. mailin tamamı).
// Az sayıda mail gösteriliyorsa metinleri tam yazılır. Numaralar hep en yeniden sayılır; /mailler oku aynı numarayı kullanır.
export function formatMails(mails, args = "") {
  const all = (Array.isArray(mails) ? mails : []).filter((m) => m && typeof m === "object").slice().reverse();   // yeniden eskiye
  if (!all.length) return "📧 Henüz mail bilgisi yok. Mail ajanı bir sonraki kontrolünde (10 dakika içinde) son mailleri buraya aktarır.";
  const query = String(args ?? "").trim();
  const read = /^oku(?:\s+(\d{1,2}))?(?:\s+(\d))?$/i.exec(query);
  if (read) return readMail(all, Math.max(Number(read[1] ?? 1), 1), Number(read[2] ?? 1));
  const n = /^\d{1,2}$/.test(query) ? Math.max(+query, 1) : null;
  let picked = all, title = "Son mailler";
  if (n !== null) {
    picked = all.slice(0, n);
    title = n === 1 ? "Son mail" : `Son ${picked.length} mail`;
  } else if (query) {
    const want = plain(query);
    picked = all.filter((m) => plain(`${m.from} ${m.subject} ${m.text}`).includes(want));
    if (!picked.length) return `📧 Son ${all.length} mail içinde "${esc(query)}" geçen bir mail yok.`;
    title = `"${esc(query)}" geçen mailler`;
  } else {
    picked = all.slice(0, MAIL_LIST);
  }
  const full = picked.length <= MAIL_FULL;
  const room = Math.floor(MAIL_FULL_CHARS / picked.length);
  const blocks = picked.map((m) => {
    const no = all.indexOf(m) + 1;
    const head = `${picked.length > 1 ? `${no}. ` : ""}<b>${esc(m.from)}</b>${m.at ? ` · ${esc(fmtDateTime(m.at))}` : ""}`;
    const lines = [head, esc(m.subject)];
    const body = String(m.text ?? "").trim();
    if (body && full) {
      lines.push(`<i>${esc(cut(body, room))}</i>`);
      if (body.length > room) lines.push(`<i>(Devamı: <code>/mailler oku ${no}</code>)</i>`);
    } else if (body) {
      lines.push(`<i>${esc(cut(oneLine(body), MAIL_PREVIEW))}</i>`);
    }
    if (m.files?.length) lines.push(`📎 ${esc(m.files.join(", "))}`);
    return lines.join("\n");
  });
  let out = `📧 <b>${title}</b>`;
  for (const block of blocks) {
    if (out.length + block.length + 2 > MAIL_MAX_CHARS) break;
    out += `\n\n${block}`;
  }
  // Önizleme listesinde bir mailin tamamına nasıl ulaşılacağı (örnek numara: listedeki ilk mail)
  const tip = `\n\n<i>Bir mailin tamamı: <code>/mailler oku ${all.indexOf(picked[0]) + 1}</code></i>`;
  if (!full && out.length + tip.length <= MAIL_MAX_CHARS) out += tip;
  return out;
}

const HELP_LINES = [
  "🤖 <b>Jarvis</b>",
  "",
  "Bana normal cümleyle ya da sesli mesajla yazabilirsin:",
  "<i>yarın 3'te dişçim var, bir saat önce hatırlat</i>",
  "<i>bu hafta beni ne bekliyor?</i>",
  "<i>en son ne mail geldi?</i>",
  "<i>aklımda kalsın, kitabı iade edeceğim</i> (saatsiz yapılacaklar)",
  "<i>salı günkü fitness'ı iptal et</i>",
  "<i>Ahmet'in doğum günü 3 Mart, kaydet</i>",
  "<i>yarın Kayseri'den Ankara'ya otobüs var mı?</i> (internette ararım)",
  "<i>bilgisayarı kilitle</i>, <i>sesi 30 yap</i>, <i>ekranın fotoğrafını at</i>",
  "<i>yarın kar yağacak mı?</i>, <i>hava nasıl?</i>",
  "<i>bugün dikkat etmem gereken bir şey var mı?</i>, <i>yarın hocaya mail atacağım</i> (ertesi akşam sorarım)",
  "<i>az önce deprem mi oldu?</i>, <i>kargom nerede?</i>, <i>telefonumu bulamıyorum</i>, <i>açık eczane var mı?</i>",
  "<i>okul durağına otobüs kaç dakikada gelir?</i> ya da konumunu gönder: en yakın durağa gelen otobüsler",
  "Fotoğraf ve bağlantı da gönderebilirsin; hafızana kaydederim.",
  "",
  "<b>Komutlar</b>",
  "/hafta — pazartesiden bugüne çalışma ve hedef değerlendirmesi",
  "/gunsonu — bugünkü çalışmalarını, kişisel hedefini ve kaldığın yeri gör",
  "/hedef — haftalık hedefini gör veya seç (ör. /hedef günlük Kitap oku | 10 sayfa oku)",
  "/gorev — son tarihli, adım adım işler (ekle: <code>/gorev ekle EE452 projesi | cuma</code>, adım: <code>/gorev adim 1 Literatür tara | 60</code>; ayrıntı: <code>/gorev yardım</code>)",
  "/karar — seçenekleri birlikte değerlendir (ör. /karar Staj mı, yaz okulu mu?)",
  "/devam — kaldığın yeri gör, /devam kaydet … ile ekle, /devam güncelle … ile değiştir, /devam bitti ile tamamla",
  "/simdi — sıradaki etkinliğe göre öneri al (30 dakikan varsa /simdi 30)",
  "/gunum — ders, fitness, teslim ve hatırlatmalar (yarın için /gunum yarın)",
  "/calisma 1 3 — akşam çalışma listesinde bitirdiklerini numarayla bildir (hepsi: <code>/calisma hepsi</code>, hiçbiri: <code>/calisma hiçbiri</code>; gece yarısına kadar)",
  "/odevler — bekleyen ve geciken ödevler",
  "/notlar — son girilen notlar",
  "/final EE101 — hedef ortalama için finalden kaç alman gerektiği (Canvas ağırlıklarıyla; yoksa elle: <code>/final yardım</code>)",
  "/devamsizlik — derslerde kaç saat devamsızlık hakkın kaldı (kaydet: <code>/devamsizlik XX101</code>; ders bitince sorayım: <code>/devamsizlik yoklama ac</code>; ayrıntı: <code>/devamsizlik yardım</code>)",
  "/harcama 85 yemek — harcama kaydet (<code>/harcama</code> bu ayın özeti; bütçe: <code>/harcama butce 3000</code>; ayrıntı: <code>/harcama yardım</code>)",
  "/odeme — düzenli ödemeler: kira, fatura, abonelik (ekle: <code>/odeme ekle kira 5000 1</code>; bir gün önce hatırlatırım, o gün akşam \"ödedin mi?\" diye sorarım, <b>ödedim</b> harcamaya yazar)",
  "/yedek — kişisel kayıtların yedeğini JSON dosyası olarak gönderir (her pazar akşamı kendiliğinden gelir; geri yüklemek için dosyayı buraya belge olarak gönder)",
  "/dersler — bugünün dersleri (ya da: <code>/dersler yarın</code>, <code>/dersler salı</code>)",
  "",
  "/fitness salı 13:00-14:30 — her salı fitness randevusu al (tek gün için: <code>/fitness 27.11 13:00-14:30</code>)",
  "/fitness — isteklerim ve alınan randevular (ayrıntı: <code>/fitness yardim</code>)",
  "",
  "/hafiza — hafızana kaydettiklerin (ayrıntı: <code>/hafiza yardim</code>)",
  "/not Ahmet'in doğum günü 3 Mart — hafızana kaydet",
  "/aklimda süt al — saati olmayan yapılacaklar listesi (<code>/aklimda</code> liste, <code>/aklimda bitti 1</code>)",
  "/ani — anı defteri: fotoğrafın altına <code>anı</code> yazıp gönder, o günün sayfası olur; <code>/ani dün</code> o günün fotoğrafını gönderir",
  "/cevre — kişiler, verdiğin sözler, doğum günleri, son konuşmalar: \"Ahmet'e cuma kitabı götüreceğim dedim\" dersen kaydedeyim mi diye sorar, günü gelince hatırlatırım (<code>/cevre sozler</code>; ayrıntı: <code>/cevre yardım</code>)",
  "/tarihler — mail ve duyurulardan bulduğum yaklaşan tarihler",
  "/firsatlar — sana uygun yarışma ve programlar (her sabah bakarım; /firsatlar tara şimdi bakar)",
  "",
  "/ara soru — internette ara (ör. <code>/ara RTX 5070 fiyatı</code>)",
  "/ozetle bağlantı — sayfayı okuyup özetle",
  "/arastir konu — derin araştırma: birkaç arama yapar, kaynak numaralı rapor yazarım (\"LoRa'yı derinlemesine araştır\")",
  "/izle konu — her gün bakarım, yeni bir gelişme olunca haber veririm (<code>/izle</code> liste, <code>/izle sil 1</code>)",
  "/sesli — sesli mesajına sesli cevap; <code>/sesli ozet</code> günün özetini dinle, <code>/sesli sabah ac</code> her sabah gelsin",
  "/izin — hangi küçük işleri sormadan yaptığım (hatırlatma sorusuna \"hep izin ver\" dersen eklenir)",
  "/panel — Jarvis paneli: her şey tek ekranda",
  "/odak 50 EE452 — süreli çalışma (odak) oturumu: önemsiz bildirimler bitişe kadar bekler, süre dolunca haber veririm; /odak bitir, /odak iptal. \"50 dakika EE452 çalışıyorum\" de olur",
  "/varlik — şu an ne yaptığını nasıl gördüğüm: masada, derste, yolda, dışarıda, evde ya da uyuyor; masa başındayken bildirimler telefonla birlikte bilgisayara da gelir",
  "/teslim — telefon bildirimleri: derste ve gece bekletilir, önemsizler özetlenir, telefonda panel açıkken gelmez; uygulamaya ulaşmazsa Telegram'dan gelir (<code>/teslim derste kapat</code>, <code>/teslim sinir 10</code>, <code>/teslim bugun</code>)",
  "/hava — Kayseri'de hava (ya da: <code>/hava yarın</code>); kar, buzlanma, fırtına gibi önemli bir durum olunca sabah 07:00'de ve akşam 21:00'de kendim yazarım",
  "Bugün önerme · /inisiyatif bugün önerme ile otomatik önerilere gece yarısına kadar ara ver.",
  "/inisiyatif — günde 4 kez (10:30, 14:00, 18:00, 22:00) durumu kendim gözden geçirir, söylemeye değer bir şey görürsem yazarım (<code>/inisiyatif simdi</code> hemen bakar, <code>/inisiyatif kapat</code>)",
  "/takip — söylediğin planlar: \"yarın hocaya mail atacağım\" dersen o gün akşam 19:00'da sorarım (<code>/takip sil 1</code>, <code>/takip kapat</code>)",
  "/siri — \"Hey Siri, Jarvis\": telefona dokunmadan sor, cevabı Siri sesli okusun",
  "/kestirme — iPhone tetikleyicileri: alarmı kapatınca günaydın, okula ve eve varınca o ana uygun bilgiler",
  "/islemler — son işlemler, /islemler bugün, /islemler son, /islemler hata",
  "/durum — Jarvis'in durumu: zamanlanmış işler en son ne zaman çalıştı, yapay zekâ, bilgisayar, eksik kurulumlar",
  "/kota — bugünkü yapay zekâ kotasından ne kadarı harcandı, kaç mesaj kaldı",
  "/deprem — son depremler; yakınında, Türkiye'de ya da dünyada büyük bir deprem olunca haber veririm (şehir ekle: <code>/deprem ekle İzmir</code>)",
  "/kargo 123456789012 kulaklık — kargoyu kaydet; takip bağlantısı verir, her sabah hatırlatırım (<code>/kargo</code> hepsi)",
  "/eczane — Kayseri'de bu gece nöbetçi eczaneler (ya da: <code>/eczane talas</code>, <code>/eczane hepsi</code>)",
  "/tramvay ildem — tramvay kaç dakikada gelir (<code>/tramvay duraklar</code> bütün duraklar; konum gönderince yakındaki tramvay durağı da çıkar)",
  "/cikis — sıradaki ders ya da fitness için evden ne zaman çıkmalısın (canlı otobüs gelişleriyle; vakti gelince kendisi de haber verir; ayar: <code>/cikis yardım</code>)",
  "/otobus 7548 — durağa yaklaşan otobüsler ve kaç dakikada gelecekleri (tek hat: <code>/otobus 1 250</code>; tarife: <code>/otobus saat 250</code>; kaydet: <code>/otobus ekle 7548 okul</code>; ayrıntı: <code>/otobus yardım</code>)",
  "/bul — telefonumu bul: iPhone'daki Jarvis uygulaması 3 dakika çalar",
  "",
  "/el — fiyat takibi ve karşılaştırma, bilgisayarında çalışır: <code>/el takip bağlantı 1500</code>, <code>/el ara kablosuz kulaklık</code>, <code>/el bilet kayseri istanbul cuma otobüs</code>; <code>/el form</code> formu doldurur, son düğmede onay kodu ister",
  "/ekran — ekranında ne olduğunu söylerim: \"ekranımdaki hata ne diyor?\" (<code>/ekran soru</code>)",
  "/kamera — bilgisayarın kamerasına bakıp cevaplarım: \"kameraya bak, elimdeki ne?\"",
  "/dosya — ders dosyaların: PDF, slayt ya da Word gönder, sonra sor; sayfasıyla cevaplarım: \"ders notlarımda laplace nerede geçiyor?\" (Canvas'tan: <code>/dosya canvas EE201</code>)",
  "/rutin — tek sözle birkaç iş: <code>/rutin film zamanı = /pc aç netflix ; /pc ses 40</code>, sonra yalnız <code>film zamanı</code>",
  "/pilot — açık bir uygulamada düğmelere senin yerine basarım: <code>/pilot hesap makinesi: 12 ile 7'yi çarp</code> (<code>/pilot dur</code>)",
  "/kumanda — öndeki pencereyi konuşarak kullan: \"aşağı kaydır\", \"kaydete tıkla\", \"arama kutusuna kedi yaz\", \"videoyu 1.5 hıza al\", \"numaraları göster\"",
  "/gmail — Gmail'ini okurum, cevap taslağı yazarım ama göndermem (<code>/gmail oku 2</code>, <code>/gmail taslak 2 katılamayacağımı söyle</code>)",
  "/takvim — Google Takvim'indeki etkinlikler (<code>/takvim yarın</code>, <code>/takvim hafta</code>)",
  "/pc — bilgisayarın (kilitle, uyku, ekran, kamera, konum, ses, uygulama aç; dosya: <code>/pc getir devre raporu</code>; çalınırsa <code>/pc kayıp</code>; ayrıntı: <code>/pc yardım</code>, ilk kez: <code>/pc bağla</code>)",
  "/kisilik — Jarvis'in \"efendim\" diyen, esprili konuşma tarzı (<code>/kisilik kapat</code> ile düz cevaplar)",
  "/yeni — yeni sohbet: Jarvis önceki konuşmayı unutur (notların ve listelerin durur)",
  "/hatalar — \"yanlış anladın\" dediğin mesajların listesi (<code>/hatalar sil</code> ile temizlenir)",
  "/tanima — profilini gör, <code>/tanima proje Jarvis = aktif</code> ile ekle veya güncelle, <code>/tanima düzelt 2</code> ile değiştir, <code>/tanima sil 2</code> ile tek maddeyi sil",
  "",
  "/mailler — okul mailine gelen son mailler (ya da: <code>/mailler 1</code>, <code>/mailler burs</code>; bir mailin tamamı: <code>/mailler oku 3</code>)",
  "",
  "/yemek — bugünün menüsü",
  "/yemek yarın — yarının menüsü (ya da: <code>cuma</code>, <code>17.11</code>)",
  "",
  "/hatirlat 15:00 kütüphane kitabı — bugün 15:00 (saat geçtiyse yarın)",
  "/hatirlat yarın 09:30 hocaya mail",
  "/hatirlat cuma 14:00 proje toplantısı",
  "/hatirlat 20.11 18:00 kira",
  "/hatirlat 30 dk çay — ayrıca: <code>2 saat</code>, <code>3 gün</code>",
  "",
  "/hatirlatmalar — bekleyen hatırlatmalar",
  "/sil 2 — listedeki 2 numaralı hatırlatmayı sil",
];

// Telegram bir mesajda 4096 karakterden fazlasını almaz (gönderici 4000'de keser): yardım, boş satırlarda bölünüp
// birkaç mesaj olarak gider. HELP bütün metindir (testler ve arama için).
export const HELP_MAX = 3500;
export const HELP_PARTS = HELP_LINES.join("\n").split("\n\n").reduce((parts, para) => {
  const joined = parts.length ? `${parts.at(-1)}\n\n${para}` : null;
  if (joined && joined.length <= HELP_MAX) parts[parts.length - 1] = joined;
  else parts.push(para);
  return parts;
}, []);
export const HELP = HELP_LINES.join("\n");

// Kestirme tetikleyicilerinin (okul, ev...) son anı: + olay adı, 2 saat durur (kestirme.js yazar; cikis ve dünya modeli okur)
export const LAST_PREFIX = "kestirme:son:";

export const CAMPUS_HOURS = 3;               // bugün bundan yakın zamanda biten ya da süren etkinlik varsa zaten kampüstesin
// Bugün son CAMPUS_HOURS içinde biten ya da şu an süren bir etkinlik varsa kullanıcı büyük ihtimalle kampüstedir.
export function onCampus(events, nowMs) {
  return events.some((e) => e.startMs <= nowMs && e.endMs > nowMs - CAMPUS_HOURS * 3600 * 1000);
}

// Canvas'tan en son okunan bekleyen ödevlerin önbellekteki adı (index.js keepHomework yazar)
export const HOMEWORK_CACHE = "homework";

// Bilinen bekleyen ödevler: panelin 10 dakikalık önbelleği ya da Jarvis'in Canvas'tan en son okuduğu liste
export async function knownHomework(ctx) {
  for (const name of ["canvas", HOMEWORK_CACHE]) {
    const hit = await ctx.cache.get(name).catch(() => null);
    if (hit?.ok && Array.isArray(hit.homework)) return hit;
  }
  return null;
}
