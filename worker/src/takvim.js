// Google Takvim (/takvim): takvimin gizli iCal adresinden okur (salt okunur; Google Cloud projesi gerekmez).
// Etkinlikler Günüm'ün akışına girer ve çalışma önerisi üzerlerine düşmez. Adres ve etkinlik adı hiç loglanmaz.
import { dateKey, esc, fmtDate, plain, trParts, trToMs } from "./logic.js";

const DAY = 86400000, MAX_BYTES = 3 * 1024 * 1024, FETCH_MS = 6000, CACHE_S = 600, DAYS = 8, MAX_COUNT_DAYS = 4000;
const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
export const calendarUrl = (u) => (/^https:\/\/calendar\.google\.com\/calendar\/ical\/[^\s?#]+\.ics$/.test(String(u ?? "").trim()) ? String(u).trim() : null);
const NO_SETUP = "Google Takvim henüz bağlı değil. Takvimin gizli iCal adresini GitHub'a <code>GOOGLE_TAKVIM_ICS</code> secret'ı olarak ekleyip <b>Botu kur</b>'u çalıştırman gerekiyor (README, \"Gmail ve Google Takvim\").";

const unescape = (s) => s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").replace(/\s+/g, " ").trim();

// Saat diliminin o andaki farkı (ms). Türkiye +3 sabit; başka dilimler Intl ile.
function zoneOffset(tz, utc) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })
    .formatToParts(utc).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utc;
}

// { wall: dilimin kendi saatiyle (UTC gibi yazılmış) an, tz, allDay }
function parseTime(params, value) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value);
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  if (!m[4]) return { wall, tz: null, allDay: true };
  return { wall, tz: m[7] ? "UTC" : /TZID="?([^;:"]+)/i.exec(params)?.[1] ?? "Europe/Istanbul", allDay: false };
}
function toUtc(wall, tz, allDay) {
  if (allDay || tz === "Europe/Istanbul") return wall - 3 * 3600000;
  if (tz === "UTC") return wall;
  try { return wall - zoneOffset(tz, wall - zoneOffset(tz, wall)); } catch { return wall - 3 * 3600000; }
}

function parseEvents(ics) {
  const out = [];
  for (const block of ics.replace(/\r?\n[ \t]/g, "").split("BEGIN:VEVENT").slice(1)) {
    const e = { ex: [] };
    for (const l of block.split("END:VEVENT")[0].split(/\r?\n/)) {
      const m = /^([A-Z-]+)((?:;[^:"]*(?:"[^"]*")?[^:"]*)*):(.*)$/.exec(l);
      if (!m) continue;
      const [, name, params, value] = m;
      if (name === "DTSTART") e.start = parseTime(params, value);
      else if (name === "DTEND") e.end = parseTime(params, value);
      else if (name === "SUMMARY") e.ad = unescape(value);
      else if (name === "LOCATION") e.yer = unescape(value);
      else if (name === "UID") e.uid = value;
      else if (name === "STATUS") e.iptal = value === "CANCELLED";
      else if (name === "RRULE") e.rule = Object.fromEntries(value.split(";").map((x) => x.split("=")));
      else if (name === "EXDATE") e.ex.push(...value.split(",").map((v) => parseTime(params, v)).filter(Boolean));
      else if (name === "RECURRENCE-ID") e.rid = parseTime(params, value);
    }
    if (e.start) out.push(e);
  }
  return out;
}

const midnight = (t) => Math.floor(t / DAY) * DAY;
// Kural o gün (dilimin kendi günü) tekrar ediyor mu; başlangıç günü her zaman sayılır. Bilinmeyen kural: null
function onDay(rule, start, day) {
  if (day === start) return true;
  const n = Math.max(1, Number(rule.INTERVAL) || 1), a = new Date(start), d = new Date(day), wd = d.getUTCDay();
  const by = rule.BYDAY?.split(",");
  if (rule.BYSETPOS || rule.BYWEEKNO || rule.BYYEARDAY || rule.BYHOUR) return null;
  if (rule.BYMONTH && !rule.BYMONTH.split(",").map(Number).includes(d.getUTCMonth() + 1)) return false;
  const months = (d.getUTCFullYear() - a.getUTCFullYear()) * 12 + d.getUTCMonth() - a.getUTCMonth();
  const inMonth = () => {
    if (by) return by.some((b) => {
      const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(b);
      if (!m || WD[m[2]] !== wd) return false;
      if (!m[1]) return true;
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(), k = Number(m[1]);
      return k > 0 ? Math.ceil(d.getUTCDate() / 7) === k : Math.ceil((last - d.getUTCDate() + 1) / 7) === -k;
    });
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    return (rule.BYMONTHDAY?.split(",").map(Number) ?? [a.getUTCDate()]).some((x) => (x > 0 ? x : last + 1 + x) === d.getUTCDate());
  };
  if (rule.FREQ === "DAILY") return (day - start) / DAY % n === 0 && (!by || by.some((b) => WD[b] === wd));
  if (rule.FREQ === "WEEKLY") {
    const first = WD[rule.WKST ?? "MO"], week = (t) => midnight(t) - ((new Date(t).getUTCDay() - first + 7) % 7) * DAY;
    return (week(day) - week(start)) / (7 * DAY) % n === 0 && (by ? by.some((b) => WD[b] === wd) : wd === a.getUTCDay());
  }
  if (rule.FREQ === "MONTHLY") return months % n === 0 && inMonth();
  if (rule.FREQ === "YEARLY") return (d.getUTCFullYear() - a.getUTCFullYear()) % n === 0 && (rule.BYMONTH || d.getUTCMonth() === a.getUTCMonth()) && inMonth();
  return null;
}

// [from, to) aralığına değen etkinlikler: { items: [{ at, end, ad, yer?, gun? }], eksik: çözülemeyen tekrar kuralı sayısı }
export function calendarEvents(ics, from, to) {
  const events = parseEvents(ics), items = [];
  const moved = new Set(events.filter((e) => e.rid).map((e) => `${e.uid}|${toUtc(e.rid.wall, e.rid.tz, e.rid.allDay)}`));   // tek seferi değişen tekrarlar
  let eksik = 0;
  for (const e of events) {
    const { start } = e, len = Math.max(0, (e.end?.wall ?? start.wall + (start.allDay ? DAY : 0)) - start.wall);
    const add = (wall) => {
      const at = toUtc(wall, start.tz, start.allDay), end = at + len;
      if (e.iptal || at >= to || (end <= from && at < from)) return;
      if (e.rule && (moved.has(`${e.uid}|${at}`) || e.ex.some((x) => toUtc(x.wall, x.tz, x.allDay) === at))) return;
      items.push({ at, end, ad: e.ad || "(adsız)", ...(e.yer ? { yer: e.yer } : {}), ...(start.allDay ? { gun: true } : {}) });
    };
    if (!e.rule || e.rid) { add(start.wall); continue; }
    const day0 = midnight(start.wall), hour = start.wall - day0, count = Number(e.rule.COUNT) || 0;
    const until = e.rule.UNTIL ? parseTime("", e.rule.UNTIL) : null;
    const limit = until ? (until.tz === "UTC" ? until.wall : toUtc(until.wall, start.tz, false)) + (until.allDay ? DAY - 1 : 0) : Infinity;
    if (limit < from - len) continue;
    let seen = 0, unknown = false;
    // COUNT başlangıçtan sayılır; onsuz yalnız aralığın günlerine bakılır
    const first = count ? day0 : Math.max(day0, midnight(from) - DAY - Math.ceil(len / DAY) * DAY), last = Math.min(midnight(to) + DAY, first + MAX_COUNT_DAYS * DAY);
    for (let day = first; day <= last; day += DAY) {
      const hit = onDay(e.rule, day0, day);
      if (hit === null) { unknown = true; break; }
      if (!hit) continue;
      seen += 1;
      if ((count && seen > count) || toUtc(day + hour, start.tz, start.allDay) > limit) break;
      add(day + hour);
    }
    if (unknown) eksik += 1;
  }
  return { items: items.sort((a, b) => a.at - b.at || a.end - b.end), eksik };
}

// Bugünden 8 gün: 10 dakika PcHub önbelleğinde durur (KV'ye ve yedeğe girmez). Okunamazsa hata fırlatır.
export async function readCalendar(ctx) {
  const { y, m, d } = trParts(ctx.now), from = trToMs(y, m, d);
  const hit = await ctx.cache?.get("takvim").catch(() => null);
  if (hit?.from === from && Array.isArray(hit.items)) return hit;
  const res = await ctx.calendar();
  if (!res.ok) throw new Error(`takvim ${res.status}`);
  if (Number(res.headers.get("Content-Length") ?? 0) > MAX_BYTES) throw new Error("takvim çok büyük");
  const ics = await res.text();
  if (ics.length > MAX_BYTES || !ics.startsWith("BEGIN:VCALENDAR")) throw new Error("takvim okunamadı");
  const data = { from, ...calendarEvents(ics, from, from + DAYS * DAY) };
  await ctx.cache?.put("takvim", data, CACHE_S).catch(() => {});
  return data;
}

export const fetchCalendar = (url) => () => fetch(url, { redirect: "error", signal: AbortSignal.timeout(FETCH_MS) });

const two = (n) => String(n).padStart(2, "0");
const clock = (ms) => { const p = trParts(ms); return `${two(p.hh)}:${two(p.mm)}`; };
export const onDate = (items, day) => items.filter((e) => e.at < day + DAY && (e.end > day || e.at >= day));

export async function cmdTakvim(args, ctx) {
  const word = plain(args);
  if (!ctx.calendar) return NO_SETUP;
  if (!["", "bugun", "yarin", "hafta"].includes(word)) return "Takvim için: <code>/takvim</code>, <code>/takvim yarın</code> ya da <code>/takvim hafta</code>. Yalnız okuyabilirim, etkinlik ekleyemem.";
  let data;
  try { data = await readCalendar(ctx); } catch (err) {
    console.error("takvim okunamadı", err?.name);
    return "Google Takvim'i şu an okuyamadım. Sürerse gizli adres değişmiş olabilir.";
  }
  const days = word === "hafta" ? [0, 1, 2, 3, 4, 5, 6] : [word === "yarin" ? 1 : 0], lines = [];
  for (const i of days) {
    const day = data.from + i * DAY, list = onDate(data.items, day);
    if (!list.length && days.length > 1) continue;
    lines.push(`📆 <b>${esc(fmtDate(day))}</b>`, ...(list.length ? list.slice(0, 20).map((e) => `${e.gun ? "Tüm gün" : `${clock(e.at)}–${clock(e.end)}`}  ${esc(e.ad.slice(0, 100))}${e.yer ? ` · ${esc(e.yer.slice(0, 60))}` : ""}`) : ["Etkinlik yok."]), "");
  }
  if (!lines.length) lines.push("📆 Önümüzdeki 7 günde etkinlik yok.");
  if (data.eksik) lines.push(`⚠️ ${data.eksik} etkinliğin tekrar kuralını çözemedim; onları Google Takvim'den kontrol et.`);
  return lines.join("\n").trim();
}

export function takvimRequest(text) {
  const s = plain(text).replace(/[.!?]+$/, "").trim();
  const m = /^(?:google )?takvim(?:im|imde|de|ime|imi)?(?: (bugun|yarin|bu hafta))?(?: icin)?(?: (?:ne var|neler var|bak|goster|ne gorunuyor))?$/.exec(s) ?? /^(bugun|yarin|bu hafta) (?:google )?takvim(?:im)?(?:de)? (?:ne|neler) (?:var|gorunuyor)$/.exec(s);
  return m ? (m[1] === "bu hafta" ? "hafta" : m[1] === "yarin" ? "yarin" : "") : null;
}
