// iPhone tetikleyicileri: Kestirmeler uygulamasındaki bir otomasyon (alarm durdurulunca, okula ya da eve varınca)
// Jarvis'in gizli bağlantısını açar; Jarvis o ana uygun kısa bir mesajı Jarvis paneline yazar. Aynı mesaj düz yazı olarak
// da döner: kestirmeye "Metni Seslendir" eklenirse iPhone onu sesli okur. Yapay zekâ kullanılmaz, kota harcamaz.
// "Hey Siri, Jarvis": /kestirme/sor bağlantısı Siri'nin yazıya çevirdiği soruyu alır, Jarvis'in cevabını düz yazı döndürür.
import { loadItems } from "./aklimda.js";
import { SCHOOL_DAY_KEY } from "./devam.js";
import { personaOn } from "./brain.js";
import { fitnessBookings, loadState } from "./fitness.js";
import { DAY_FROM, currentText, daySummary, fetchForecast, markMorningSent, saveWeatherDay, weatherAlerts } from "./hava.js";
import { LAST_PREFIX, WEEKDAYS, dateKey, esc, plain, sameKey, trParts, trToMs } from "./logic.js";
import { lessonDays, lessonsFor, menuItems, newKey } from "./panel.js";
import { goodbyeReply, isGoodbye, speakable, spoken } from "./ses.js";

export const KESTIRME_KEY = "kestirme:key";
export { LAST_PREFIX };   // logic.js'te (dünya modeli kestirme.js'i içe aktaramaz: panel.js döngüsü)
export const COOLDOWN_S = 2 * 60 * 60;   // aynı tetikleyici bu sürede bir kez yazar (birden çok alarm, konumdaki oynamalar)
export const EVENTS = ["uyandim", "okul", "ev"];
const GATHER_MS = 9000;                  // kestirme cevabı bekler; yavaş kalan kaynak atlanır
const MAX_QUESTION = 1000;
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

export function within(promise, ms) {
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
  const fitness = fit ? fitnessBookings(fit, ctx.now, 2) : [];   // siteden elle alınanlar dahil
  return {
    now: ctx.now, schedule: ctx.schedule ?? {}, persona, weather,
    reminders: reminders ?? [], homework: homework ?? [], menu, aklimda: aklimda ?? [], fitness,
  };
}

const reply = (text, status = 200) => new Response(text, {
  status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
});

async function keyOk(kv, url) {
  const real = await kv.get(KESTIRME_KEY);
  return await sameKey(url.searchParams.get("k"), real);
}

// /kestirme/<olay>?k=<anahtar> isteğini karşılar. Anahtar yanlışsa hiçbir şey yapılmaz.
export async function handleKestirme(request, ctx, src) {
  const url = new URL(request.url);
  const event = /^\/kestirme\/([a-z]+)\/?$/.exec(url.pathname)?.[1];
  if (!EVENTS.includes(event)) return reply("yok", 404);
  if (!(await keyOk(ctx.kv, url))) return reply("yok", 403);
  const last = `${LAST_PREFIX}${event}`;
  if (await ctx.kv.get(last)) return reply("");   // az önce yazdı: ikinci alarm ya da konumdaki oynama
  await ctx.kv.put(last, String(ctx.now), { expirationTtl: COOLDOWN_S });
  // Ders sonu yoklaması için: bekleme anahtarı 2 saatte silinir, okula varış günü 2 gün durur
  if (event === "okul") await ctx.kv.put(SCHOOL_DAY_KEY, String(ctx.now), { expirationTtl: 2 * 24 * 3600 });
  const d = await gather(ctx, src, event);
  // Alarm kestirmesi 07:00 tahminini atlatabilir: alınan tahminin özeti çıkış hesabı için burada da saklanır
  if (d.weather) await saveWeatherDay(ctx.kv, d.weather, ctx.now);
  const html = BUILD[event](d);
  const delivered = await ctx.send(html);
  if (delivered === false) await ctx.kv.delete(last);
  else if (event === "uyandim" && d.weather) await markMorningSent(ctx.kv, ctx.now).catch(() => {});
  return reply(speakable(html));
}

// Siri kestirmesinin gönderdiği soru: JSON ({"metin": ...}), form, düz yazı ya da ?metin= olabilir.
async function questionOf(request, url) {
  let q = url.searchParams.get("metin") ?? "";
  if (!q && request.method === "POST") {
    const type = request.headers.get("Content-Type") ?? "";
    if (/json/i.test(type)) {
      const body = await request.json().catch(() => null);
      q = body?.metin ?? body?.text ?? body?.soru ?? "";
    } else if (/form/i.test(type)) {
      q = (await request.formData().catch(() => null))?.get("metin") ?? "";
    } else {
      q = await request.text().catch(() => "");
    }
  }
  return String(q ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_QUESTION);
}

// "Hey Siri, Jarvis": /kestirme/sor?k=<anahtar>. Soru, Telegram'a yazılmış gibi cevaplanır (sohbet geçmişi, onay
// isteyen işler ve panelin ortak sohbeti aynıdır). Cevap Siri'nin okuyacağı düz yazı olarak döner; uzunsa başı okunur,
// tamamı Jarvis paneline yazılır. ask: soruyu cevaplayıp HTML cevapları döndüren işlev (index.js).
export async function handleAsk(request, ctx, ask) {
  const url = new URL(request.url);
  if (!(await keyOk(ctx.kv, url))) return reply("yok", 403);
  const q = await questionOf(request, url);
  const persona = await personaOn(ctx.kv).catch(() => true);
  if (!q) return reply(persona ? "Seni duyamadım efendim." : "Seni duyamadım.");
  if (isGoodbye(q)) return reply(goodbyeReply(q, persona));
  let replies;
  try {
    replies = await ask(q);
  } catch (err) {
    console.error("siri sorusu cevaplanamadı", err?.message);
    return reply("Şu an cevap veremedim, biraz sonra yeniden dener misin?");
  }
  const { text, cut } = spoken(replies);
  if (!cut) return reply(text || "Tamam.");
  // appChat tam yanıtı zaten panel sohbetine kaydeder.
  return reply(`${text}\nTamamını Jarvis sohbetinde görebilirsin.`);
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
    renew ? "🛡 Bağlantıları yeniledim; eskiler artık çalışmaz. Kestirmelerdeki (Siri'ninki dahil) bağlantıları yenileriyle değiştir." : "📱 <b>iPhone tetikleyicileri</b>",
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
    "🗣 \"Hey Siri, Jarvis\" ile sesli konuşmak için: /siri",
  ].join("\n");
}

// "/siri" komutu: "Hey Siri, Jarvis" kestirmesinin kurulumu ve kişiye özel bağlantısı
export async function cmdSiri(args, ctx) {
  if (!ctx.origin) return "Bağlantıyı şu an hazırlayamadım, biraz sonra yeniden dener misin?";
  const key = await kestirmeKey(ctx.kv);
  return [
    "🗣 <b>Hey Siri, Jarvis</b>",
    "Telefona dokunmadan sor: \"Hey Siri, Jarvis\" de, Siri \"Efendim?\" diye sorsun, sen konuş; Jarvis'in cevabını Siri sesli okur. AirPods'la, arabada, çoğu zaman kilidi açmadan da çalışır.",
    "",
    "<b>Kurulum</b> (bir kez):",
    "1. <b>Kestirmeler</b> uygulamasında sağ üstteki <b>+</b>'ya dokun, kestirmenin adını <b>Jarvis</b> yap. Siri onu bu adla çalıştırır.",
    "2. <b>Girdi İste</b> (Ask for Input) eylemini ekle, soru olarak <b>Efendim?</b> yaz.",
    "3. <b>URL'nin İçeriğini Al</b> (Get Contents of URL) eylemini ekle, adresine aşağıdaki bağlantıyı yapıştır. Oka dokun: <b>Yöntem</b> POST, <b>İstek Gövdesi</b> JSON. <b>Yeni Alan Ekle › Metin</b>: anahtar <b>metin</b>, değer olarak <b>Sağlanan Girdi</b>'yi seç.",
    "4. <b>Metni Seslendir</b> (Speak Text) eylemini ekle, girdisi <b>URL'nin İçeriği</b> olsun.",
    "",
    `🔗 <code>${esc(`${ctx.origin}/kestirme/sor?k=${key}`)}</code>`,
    "",
    "<b>Sürekli konuşma</b> (isteğe bağlı): 2–4. adımları <b>Yinele</b> (Repeat) eyleminin içine al, sayıyı 20 yap. Siri her cevaptan sonra yeniden \"Efendim?\" diye sorar; ekran kilitliyken ve kulaklıkla da sürer. Bitirmek için 4. adımın altına <b>Eğer</b> (If) ekle: <b>Sağlanan Girdi</b> <b>şunu içerir</b> <b>teşekkür</b> ise <b>Bu Kestirmeyi Durdur</b> (Stop This Shortcut). Sonra \"teşekkürler\" demen ya da hiçbir şey söylememen yeter.",
    "",
    "Konuşman iPhone'da yazıya çevrilir; yazarak sormakla aynı kotayı harcar. Uzun cevapların başını okur, tamamını Jarvis paneline yazarım. Silme gibi işlerde yine onay isterim: yeniden \"Hey Siri, Jarvis\" deyip \"evet\" demen yeter.",
    "İpucu: Kestirmeyi <b>Eylem Düğmesi</b>'ne ya da Ayarlar › Erişilebilirlik › Dokunma › <b>Arkaya Dokun</b>'a da atayabilirsin. Siri \"Jarvis\" adını tanımazsa kestirmeye \"Jarvis'e sor\" gibi bir ad ver.",
    "Bağlantı sana özel, /kestirme bağlantılarıyla aynı anahtarı kullanır. Paylaştıysan: <code>/kestirme yenile</code>",
  ].join("\n");
}
