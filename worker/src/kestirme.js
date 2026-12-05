// iPhone tetikleyicileri: Kestirmeler uygulamasındaki bir otomasyon (alarm durdurulunca, okula ya da eve varınca)
// Jarvis'in gizli bağlantısını açar; Jarvis o ana uygun kısa bir mesajı Telegram'dan yazar. Aynı mesaj düz yazı olarak
// da döner: kestirmeye "Metni Seslendir" eklenirse iPhone onu sesli okur. Yapay zekâ kullanılmaz, kota harcamaz.
import { loadItems } from "./aklimda.js";
import { personaOn } from "./brain.js";
import { loadState, wantedSlots } from "./fitness.js";
import { DAY_FROM, currentText, daySummary, fetchForecast, markMorningSent, weatherAlerts } from "./hava.js";
import { WEEKDAYS, dateKey, esc, plain, trParts, trToMs } from "./logic.js";
import { lessonDays, lessonsFor, menuItems, newKey, plainText } from "./panel.js";

export const KESTIRME_KEY = "kestirme:key";
const LAST_PREFIX = "kestirme:son:";
export const COOLDOWN_S = 2 * 60 * 60;   // aynı tetikleyici bu sürede bir kez yazar (birden çok alarm, konumdaki oynamalar)
export const EVENTS = ["uyandim", "okul", "ev"];
const GATHER_MS = 9000;                  // kestirme cevabı bekler; yavaş kalan kaynak atlanır
const LUNCH_UNTIL = 14;                  // okula bu saatten önce varınca öğle menüsü de yazılır
const EVENING_FROM = 15;                 // eve bu saatten sonra varınca yarının havası yazılır
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const two = (n) => String(n).padStart(2, "0");
const hhmm = (ms) => { const p = trParts(ms); return `${two(p.hh)}:${two(p.mm)}`; };
const hello = (base, persona) => (persona ? `${base} efendim` : base);
const lessonText = (x) => `${x.start} ${esc(x.code)}${x.room ? ` (${esc(x.room)})` : ""}`;
const more = (list, n) => (list.length > n ? ` (+${list.length - n})` : "");

// "25 dk sonra", "1 sa 10 dk sonra"
export function inText(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return `${min} dk sonra`;
  return `${Math.floor(min / 60)} sa${min % 60 ? ` ${min % 60} dk` : ""} sonra`;
}

// Teslim zamanı: "bugün 23:59", "yarın 17:00", "Pazartesi 09:00"
export function dueText(ms, nowMs) {
  const p = trParts(nowMs);
  const days = Math.round((trToMs(...dateKey(ms).split("-").map(Number)) - trToMs(p.y, p.m, p.d)) / DAY);
  const day = days === 0 ? "bugün" : days === 1 ? "yarın" : WEEKDAYS[trParts(ms).wd];
  return `${day} ${hhmm(ms)}`;
}

const homeworkLine = (label, list, nowMs) => (list.length
  ? [`📝 ${label}: ${list.slice(0, 3).map((h) => `${esc(h.course)} ${esc(h.name)} (${dueText(h.due, nowMs)})`).join("; ")}${more(list, 3)}`]
  : []);
const overdueLine = (homework) => {
  const n = homework.filter((h) => h.overdue).length;
  return n ? [`⚠️ Geciken ${n} ödev var: /odevler`] : [];
};
const reminderLines = (reminders, from, until) => reminders
  .filter((r) => r.at >= from && r.at < until).slice(0, 4).map((r) => `⏰ ${hhmm(r.at)} ${esc(r.text)}`);
const aklimdaLine = (items) => (items.length ? [`🧠 Aklımda: ${items.slice(0, 3).map((i) => esc(i.text)).join(", ")}${more(items, 3)}`] : []);
const fitnessLines = (slots, day) => slots.filter((s) => s.date === day).map((s) => `🏋️ Fitness: ${s.start}–${s.end}`);

function dayStart(nowMs) {
  const p = trParts(nowMs);
  return trToMs(p.y, p.m, p.d);
}

// ---------- mesajlar (saf fonksiyonlar; d: gather'ın topladıkları) ----------

// Alarm kapanınca: günaydın, hava, bugünkü dersler, fitness, teslimler, hatırlatmalar, Aklımda
export function wakeText(d) {
  const { now } = d;
  const p = trParts(now);
  const day = dateKey(now);
  const lines = [`☀️ <b>${hello("Günaydın", d.persona)}</b> · ${WEEKDAYS[p.wd]} ${two(p.d)}.${two(p.m)}`];
  if (d.weather) {
    const summary = daySummary(d.weather, day, p.hh);
    lines.push(`🌡 ${[currentText(d.weather.current), summary && `Bugün: ${summary}`].filter(Boolean).join(". ")}`);
    lines.push(...weatherAlerts(d.weather, day, Math.max(DAY_FROM, p.hh)).map((a) => a.text));
  }
  const lessons = lessonsFor(d.schedule, now).filter((x) => x.endMs > now);
  lines.push(lessons.length ? `📚 Bugün ${lessons.length} ders: ${lessons.map(lessonText).join(", ")}` : "📚 Bugün ders yok.");
  lines.push(...fitnessLines(d.fitness, day));
  const end = dayStart(now) + DAY;
  lines.push(...homeworkLine("Bugün teslim", d.homework.filter((h) => !h.overdue && h.due < end), now));
  lines.push(...overdueLine(d.homework));
  lines.push(...reminderLines(d.reminders, now, end));
  lines.push(...aklimdaLine(d.aklimda));
  return lines.join("\n");
}

// Okula varınca: şu anki ya da sıradaki ders ve dersliği, fitness, öğle menüsü, günün kalanındaki hava uyarıları
export function schoolText(d) {
  const { now } = d;
  const p = trParts(now);
  const day = dateKey(now);
  const lines = [`🏫 <b>${hello("Kampüse hoş geldin", d.persona)}</b>`];
  const all = lessonsFor(d.schedule, now);
  const current = all.find((x) => x.startMs <= now && x.endMs > now);
  const next = all.filter((x) => x.startMs > now);
  if (current) lines.push(`📚 Şu an dersin var: ${lessonText(current)}, bitiş ${current.end}`);
  if (next.length) {
    lines.push(`📚 Sıradaki ders: ${lessonText(next[0])}, ${inText(next[0].startMs - now)}`);
    if (next.length > 1) lines.push(`Sonra: ${next.slice(1).map(lessonText).join(", ")}`);
  } else if (!current) {
    lines.push(all.length ? "📚 Bugün başka dersin yok." : "📚 Bugün dersin yok.");
  }
  lines.push(...fitnessLines(d.fitness, day));
  const menu = p.hh < LUNCH_UNTIL ? menuItems(d.menu, dayStart(now)) : [];
  if (menu.length) lines.push(`🍽 Öğle: ${menu.slice(0, 5).map(esc).join(" · ")}`);
  if (d.weather) lines.push(...weatherAlerts(d.weather, day, Math.max(DAY_FROM, p.hh)).map((a) => a.text));
  lines.push(...reminderLines(d.reminders, now, dayStart(now) + DAY));
  return lines.join("\n");
}

// Eve varınca: yaklaşan teslimler, akşamın hatırlatmaları, sıradaki ders, (akşamsa) yarının havası, Aklımda
export function homeText(d) {
  const { now } = d;
  const p = trParts(now);
  const lines = [`🏠 <b>${hello("Hoş geldin", d.persona)}</b>`];
  lines.push(...homeworkLine("Yaklaşan teslim", d.homework.filter((h) => !h.overdue && h.due < now + 2 * DAY), now));
  lines.push(...overdueLine(d.homework));
  lines.push(...reminderLines(d.reminders, now, dayStart(now) + DAY));
  const { today, next } = lessonDays(d.schedule, now);
  const left = today.filter((x) => x.startMs > now);
  if (left.length) lines.push(`📚 Bugün sırada: ${left.map(lessonText).join(", ")}`);
  else if (next) lines.push(`📚 ${next.label} ilk ders: ${lessonText(next.lessons[0])}${next.lessons.length > 1 ? `, toplam ${next.lessons.length} ders` : ""}`);
  const evening = p.hh >= EVENING_FROM;
  if (evening) lines.push(...fitnessLines(d.fitness, dateKey(now + DAY)).map((l) => l.replace("Fitness:", "Yarın fitness:")));
  if (d.weather) {
    if (evening) {
      const tomorrow = dateKey(now + DAY);
      const summary = daySummary(d.weather, tomorrow);
      if (summary) lines.push(`🌦 Yarın: ${summary}`);
      lines.push(...weatherAlerts(d.weather, tomorrow).map((a) => a.text));
    } else {
      lines.push(...weatherAlerts(d.weather, dateKey(now), Math.max(DAY_FROM, p.hh)).map((a) => a.text));
    }
  }
  lines.push(...aklimdaLine(d.aklimda));
  return lines.join("\n");
}

const BUILD = { uyandim: wakeText, okul: schoolText, ev: homeText };
const NEEDS = { uyandim: ["homework"], okul: ["menu"], ev: ["homework"] };

// iPhone'un sesli okuması için: etiketler, emojiler ve komut adları atılır
export function speakable(html) {
  return plainText(html)
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/:\s*\/[a-z]+\b/g, "")
    .split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
}

function within(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("zaman aşımı")), ms); })])
    .finally(() => clearTimeout(timer));
}

// Mesaj için gerekenleri paralel toplar; okunamayan ya da geç kalan kaynak boş sayılır (mesaj yine gider).
// src: index.js'teki kaynaklar { reminders, homework, menu }
export async function gather(ctx, src, event) {
  const need = new Set(NEEDS[event] ?? []);
  const safe = (name, make, empty) => within(Promise.resolve().then(make), GATHER_MS).catch((err) => {
    console.error(`kestirme: ${name} okunamadı`, err?.message);
    return empty;
  });
  const [weather, reminders, homework, menu, aklimda, fit, persona] = await Promise.all([
    safe("hava", () => fetchForecast(ctx.webFetch), null),
    safe("hatırlatmalar", () => src.reminders(), []),
    need.has("homework") ? safe("ödevler", () => src.homework(), []) : [],
    need.has("menu") ? safe("menü", () => src.menu(), null) : null,
    safe("aklımda", () => loadItems(ctx.kv), []),
    safe("fitness", () => loadState(ctx.kv), null),
    personaOn(ctx.kv).catch(() => true),
  ]);
  const fitness = fit ? wantedSlots(fit.rules, ctx.now, 2).filter((s) => fit.slots[s.key]?.ref) : [];
  return {
    now: ctx.now, schedule: ctx.schedule ?? {}, persona, weather,
    reminders: reminders ?? [], homework: homework ?? [], menu, aklimda: aklimda ?? [], fitness,
  };
}

const reply = (text, status = 200) => new Response(text, {
  status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
});

// /kestirme/<olay>?k=<anahtar> isteğini karşılar. Anahtar yanlışsa hiçbir şey yapılmaz.
export async function handleKestirme(request, ctx, src) {
  const url = new URL(request.url);
  const event = /^\/kestirme\/([a-z]+)\/?$/.exec(url.pathname)?.[1];
  if (!EVENTS.includes(event)) return reply("yok", 404);
  const real = await ctx.kv.get(KESTIRME_KEY);
  if (!real || url.searchParams.get("k") !== real) return reply("yok", 403);
  const last = `${LAST_PREFIX}${event}`;
  if (await ctx.kv.get(last)) return reply("");   // az önce yazdı: ikinci alarm ya da konumdaki oynama
  await ctx.kv.put(last, String(ctx.now), { expirationTtl: COOLDOWN_S });
  const d = await gather(ctx, src, event);
  const html = BUILD[event](d);
  if (event === "uyandim" && d.weather) await markMorningSent(ctx.kv, ctx.now).catch(() => {});
  await ctx.send(html);
  return reply(speakable(html));
}

export async function kestirmeKey(kv, { renew = false } = {}) {
  let key = renew ? null : await kv.get(KESTIRME_KEY);
  if (!key) {
    key = newKey();
    await kv.put(KESTIRME_KEY, key);
  }
  return key;
}

// "/kestirme" komutu: kurulum adımları ve kişiye özel bağlantılar
export async function cmdKestirme(args, ctx) {
  if (!ctx.origin) return "Bağlantıları şu an hazırlayamadım, biraz sonra yeniden dener misin?";
  const renew = ["yenile", "degistir", "sifirla"].includes(plain(args));
  const key = await kestirmeKey(ctx.kv, { renew });
  const link = (event) => `<code>${esc(`${ctx.origin}/kestirme/${event}?k=${key}`)}</code>`;
  return [
    renew ? "🛡 Bağlantıları yeniledim; eskiler artık çalışmaz. Kestirmelerdeki bağlantıları yenileriyle değiştir." : "📱 <b>iPhone tetikleyicileri</b>",
    "iPhone bir şey olunca Jarvis'e haber verir, Jarvis de o ana uygun yazar:",
    "☀️ Alarmı kapatınca: günaydın, hava, bugünkü dersler, teslimler, hatırlatmalar",
    "🏫 Okula varınca: sıradaki ders ve dersliği, öğle menüsü",
    "🏠 Eve varınca: yaklaşan teslimler, sıradaki ders, yarının havası, Aklımda",
    "",
    "<b>Kurulum</b> (her biri için bir kez, iOS 17 ve sonrası):",
    "1. <b>Kestirmeler</b> uygulamasında alttan <b>Otomasyon</b>'u aç, <b>+</b>'ya dokun.",
    "2. Tetikleyiciyi seç: <b>Alarm</b> (durdurulduğunda) ya da <b>Varış</b> (konum olarak okulu ya da evini seç).",
    "3. <b>Hemen Çalıştır</b>'ı seç, <b>İleri</b>'ye dokun, <b>Yeni Boş Otomasyon</b>'u seç.",
    "4. <b>URL'nin İçeriğini Al</b> (Get Contents of URL) eylemini ekle, adresine aşağıdaki bağlantılardan uygun olanı yapıştır.",
    "5. İstersen altına <b>Metni Seslendir</b> (Speak Text) ekle: Jarvis yazdığını sesli de okur.",
    "",
    `☀️ Alarm: ${link("uyandim")}`,
    `🏫 Okul: ${link("okul")}`,
    `🏠 Ev: ${link("ev")}`,
    "",
    "Aynı tetikleyici 2 saatte bir kez yazar. Bu bağlantılar sana özel, kimseyle paylaşma. Paylaştıysan: <code>/kestirme yenile</code>",
  ].join("\n");
}
