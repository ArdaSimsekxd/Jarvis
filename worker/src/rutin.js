// Rutinler (/rutin): bir ad, birkaç komut. "film zamanı" yazınca ya da söyleyince adımlar sırayla çalışır.
// Adım yalnız SAFE listesindeki komutlardan olabilir: silen, para ya da kayıt yazan, bilgisayarı kapatan komut rutine giremez,
// çünkü rutin tek sözle, onay sormadan çalışır. Kayıt KV "rutin"de: { items: [{ ad, adimlar: ["/pc ses 40"] }] }.
import { kumandaRequest } from "./kumanda.js";
import { PENDING_KEY, esc, parseCommand, plain } from "./logic.js";
import { parsePc } from "./pc.js";

export const RUTIN_KEY = "rutin";
const MAX_ROUTINES = 15, MAX_STEPS = 6, MAX_NAME = 40, MAX_STEP = 200, PENDING_S = 600;
const SAFE = new Set(["kumanda", "gunum", "simdi", "dersler", "yemek", "odevler", "notlar", "mailler", "gmail", "takvim", "hatirlatmalar", "hava", "otobus", "tramvay",
  "eczane", "cikis", "odak", "ekran", "aklimda", "kota", "varlik", "pc"]);
const READ_ONLY = new Set(["gmail", "aklimda", "otobus", "cikis"]);   // bu komutların argümanı kayıt değiştirebilir: rutinde yalnız argümansız (otobüste durak numarası)
const SAFE_PC = new Set(["ses", "parlaklik", "medya", "ac", "kilitle", "ekran", "durum", "uyku"]);
const RESERVED = /^(?:evet|hayir|tamam|olur|onayla|iptal|vazgec|sil|yardim|liste|bitti|selam|merhaba)$/;

export const RUTIN_HELP = ["🎬 <b>Rutinler</b>", "Kur: <code>/rutin film zamanı = /pc aç netflix ; /pc ses 40</code>",
  "Ya da düz cümleyle: \"film zamanı deyince netflixi aç, sesi 40 yap\"", "Çalıştır: <code>film zamanı</code> yaz ya da söyle",
  "Sil: <code>/rutin sil film zamanı</code>", "", "Adımlar sorulmadan çalıştığı için silen, kayıt yazan ya da bilgisayarı kapatan komut rutine eklenemez."].join("\n");

const key = (name) => plain(name).replace(/[.!?,"']+/g, " ").replace(/\s+/g, " ").trim();
const cut = (s) => String(s).replace(/\s+/g, " ").trim();

export function validRoutines(v) {
  return Boolean(v) && typeof v === "object" && Array.isArray(v.items) && v.items.length <= MAX_ROUTINES && v.items.every((r) => r && typeof r.ad === "string"
    && !nameError(r.ad) && Array.isArray(r.adimlar) && r.adimlar.length > 0 && r.adimlar.length <= MAX_STEPS && r.adimlar.every((a) => typeof a === "string" && !stepError(a)));
}

function nameError(name) {
  const k = key(name);
  if (k.length < 3 || name.length > MAX_NAME) return `Rutinin adı 3 ile ${MAX_NAME} harf arasında olmalı.`;
  if (RESERVED.test(k) || /^(?:sil|liste|yardim)\b/.test(k) || /^[\d\s]+$/.test(k) || /[=;|/<>]/.test(name)) return "Bu ad rutin için uygun değil, başka bir ad seçer misin?";
  return "";
}

// Adım rutinde sorulmadan çalışabilir mi: boş metin = olur
export function stepError(step) {
  const c = parseCommand(step);
  const shown = `<code>${esc(String(step).slice(0, 60))}</code>`;
  if (!c || step.length > MAX_STEP) return `${shown} bir komut değil. Adımlar / ile başlamalı.`;
  if (!SAFE.has(c.command)) return `${shown} rutine eklenemez.`;
  if (c.command === "kumanda" && !kumandaRequest(c.args)) return `${shown} rutine eklenemez.`;   // "onayla" da giremez
  if (c.command === "pc" && !SAFE_PC.has(parsePc(c.args).job?.is)) return `${shown} rutine eklenemez.`;
  if (READ_ONLY.has(c.command) && c.args && !(c.command === "otobus" && /^\d{1,5}(?: \w{1,6})?$/.test(c.args))) return `${shown} rutine eklenemez (yalnız bilgi veren hâli eklenebilir).`;
  return "";
}

// Okunamayan kayıt hata fırlatır: üzerine yazılmasın
async function load(kv) {
  const raw = await kv.get(RUTIN_KEY);
  if (raw == null) return { items: [] };
  const v = JSON.parse(raw);
  if (!validRoutines(v)) throw new Error("rutin kaydı bozuk");
  return v;
}

const show = (r) => `<b>${esc(r.ad)}</b>: ${r.adimlar.map((a) => `<code>${esc(a)}</code>`).join(", ")}`;

export async function cmdRutin(args, ctx, run) {
  const raw = cut(args);
  if (/^(?:yard[ıi]m|help)$/i.test(raw)) return RUTIN_HELP;
  let state;
  try { state = await load(ctx.kv); } catch { return "Rutinleri şu an okuyamadım, hiçbir şeyi değiştirmedim. Biraz sonra yeniden dener misin?"; }
  if (!raw || /^liste$/i.test(raw)) return state.items.length ? ["🎬 <b>Rutinlerin</b>", ...state.items.map(show)].join("\n") : RUTIN_HELP;
  const eq = raw.indexOf("=");
  if (eq >= 0) {
    const ad = cut(raw.slice(0, eq)), adimlar = raw.slice(eq + 1).split(/\s*;\s*/).map(cut).filter(Boolean);
    const bad = nameError(ad) || (!adimlar.length || adimlar.length > MAX_STEPS ? `Bir rutinde 1 ile ${MAX_STEPS} arasında adım olabilir.` : adimlar.map(stepError).find(Boolean));
    if (bad) return bad;
    const items = state.items.filter((r) => key(r.ad) !== key(ad));
    if (items.length >= MAX_ROUTINES) return `En fazla ${MAX_ROUTINES} rutin tutabilirim. Birini silmek için: <code>/rutin sil ad</code>`;
    await ctx.kv.put(RUTIN_KEY, JSON.stringify({ items: [...items, { ad, adimlar }] }));
    return `🎬 ${items.length < state.items.length ? "Güncelledim" : "Kaydettim"}. ${show({ ad, adimlar })}\nÇalıştırmak için <b>${esc(ad)}</b> yazman ya da söylemen yeterli.`;
  }
  const del = /^sil\s+(.+)$/i.exec(raw);
  const name = key(del ? del[1] : raw), found = state.items.find((r) => key(r.ad) === name);
  if (!found) return `"${esc(raw.slice(0, 60))}" adında bir rutin yok. Liste: /rutin`;
  if (del) {
    await ctx.kv.put(RUTIN_KEY, JSON.stringify({ items: state.items.filter((r) => r !== found) }));
    return `🗑 "${esc(found.ad)}" rutinini sildim.`;
  }
  return runRoutine(found, run);
}

// Bir adımın hatası ötekileri durdurmaz. Dönen: cevaplar (dizi; fotoğraf nesnesi de olabilir)
async function runRoutine(routine, run) {
  const out = [`🎬 <b>${esc(routine.ad)}</b>`];
  for (const step of routine.adimlar) {
    try {
      const r = await run(parseCommand(step));
      if (r) out.push(...[r].flat());
    } catch (err) {
      console.error("rutin adımı yapılamadı", err?.name);
      out.push(`⚠️ <code>${esc(step)}</code> yapılamadı.`);
    }
  }
  const texts = out.filter((r) => typeof r === "string");   // kısa cevaplar tek mesajda
  return texts.join("\n").length < 3500 ? [texts.join("\n"), ...out.filter((r) => typeof r !== "string")] : out;
}

// Mesaj bir rutinin adıysa adını döndürür ("Jarvis, film zamanı!" de olur). Kayıt okunamazsa mesaj normal yoldan gider.
export async function routineNamed(text, kv) {
  const s = key(String(text ?? "").replace(/^\s*(?:hey\s+)?jarvis\b[\s,]*/i, ""));
  if (s.length < 3 || s.length > MAX_NAME) return null;
  const { items } = await load(kv).catch(() => ({ items: [] }));
  return items.find((r) => key(r.ad) === s)?.ad ?? null;
}

// "film zamanı deyince netflixi aç, sesi 40 yap" → { ad, istek }
export function routineDefinition(text) {
  const m = /^\s*["“]?(.{3,40}?)["”]?\s+(?:dediğimde|deyince|dersem|yazınca|yazdığımda)\s*[,:]?\s+(.{4,300}?)[.!]*\s*$/iu.exec(String(text ?? "").replace(/\s+/g, " "));
  return m && !/\?/.test(text) && !nameError(m[1]) ? { ad: m[1].trim(), istek: m[2] } : null;
}

// Cümleyle kurulan rutin: adımları planlayıcı bulur (steps: istek → toSteps çıktısı), denetim burada; kayıt "evet"ten sonra.
export async function proposeRoutine({ ad, istek }, ctx, steps) {
  let found;
  try { found = await steps(istek); } catch { return "Bu rutinin adımlarını şu an çıkaramadım. Komutlarla da kurabilirsin: <code>/rutin yardım</code>"; }
  const adimlar = found.map((s) => (["run", "private"].includes(s.type) ? cut(`/${s.command} ${s.args ?? ""}`) : null));
  if (!adimlar.length || adimlar.includes(null)) return `Bu isteği rutin adımlarına çeviremedim. Komutlarla kurabilirsin: <code>/rutin ${esc(ad)} = /pc ses 40</code>`;
  const bad = adimlar.length > MAX_STEPS ? `Bir rutinde en fazla ${MAX_STEPS} adım olabilir.` : adimlar.map((a) => (/[;=]/.test(a) ? "Bu adımı rutine ekleyemiyorum." : stepError(a))).find(Boolean);
  if (bad) return bad;
  if ((await ctx.kv.get(PENDING_KEY)) != null) return "Önce bekleyen soruyu cevaplar mısın? Sonra rutini yeniden yaz.";
  await ctx.kv.put(PENDING_KEY, JSON.stringify({ command: "rutin", args: `${ad} = ${adimlar.join(" ; ")}` }), { expirationTtl: PENDING_S });
  return `🎬 Şu rutini kaydedeyim mi?\n${show({ ad, adimlar })}\n\n<b>evet</b> / <b>hayır</b>`;
}
