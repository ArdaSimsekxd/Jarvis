// Kumanda: bilgisayarda öndeki pencereyi sözle kullanma ("kaydete tıkla", "videoyu 1.5 hıza al", "tam ekran yap").
// Cümle burada, yapay zekâsız, bilinen adımlara çevrilir; bilgisayarda jarvis-el uygular (el/kumanda.py) ve kuralları ORADA uygular.
// Tanınmayan bir parça varsa bütün cümle bırakılır (null): yarım anlaşılan istek yapılmaz, mesaj normal yoldan gider.
import { looseJson } from "./ai.js";
import { PENDING_KEY, esc, plain } from "./logic.js";
import { NOT_PAIRED, OFFLINE } from "./pc.js";

export const KUMANDA_HELP = ["🖱 <b>Kumanda</b>: bilgisayarda öndeki pencereyi sözle kullan", "",
  "• “kaydete tıkla”, “numaraları göster”, “7'ye tıkla”, “ikinci videoya tıkla”", "• “arama kutusuna kedi videoları yaz ve enter'a bas”, “google'da hava durumu ara”",
  "• “aşağı kaydır”, “geri git”, “yeni sekme aç”, “sekmeyi kapat”, “pencereyi büyüt”", "• “tam ekran yap”, “videoyu 1.5 hıza al”, “30 saniye ileri sar”, “altyazıyı aç”, “sesi 0 yap”", "",
  "Peş peşe de olur: “youtube'u aç, sonra kedi videoları ara”. Gönder, sil, giriş gibi düğmelerden önce sorarım; şifre yazmam, ödeme düğmesine basmam."].join("\n");

const SPEED = { "0.25": 1, "0.5": 1, "0.75": 1, 1: 1, "1.25": 1, "1.5": 1, "1.75": 1, 2: 1 };
const KEYS = [
  [/^enter(?:'?[ae])? bas$|^enter$/, "enter"], [/^(?:esc|escape)(?:'?[aey]+)? bas$/, "esc"], [/^(?:bosluk|space)(?: tusuna|'?[ae])? bas$/, "bosluk"], [/^tab(?:'?a)? bas$/, "tab"],
  [/^(?:bir )?(?:onceki sayfaya|geri) (?:git|don)$/, "geri"], [/^ileri git$|^sonraki sayfaya git$/, "ileri"], [/^(?:sayfayi )?yenile$/, "yenile"],
  [/^yeni (?:bir )?sekme(?:ye)?(?: ac| gec)?$/, "yeni_sekme"], [/^(?:bu )?sekmeyi kapat$/, "sekme_kapat"], [/^(?:kapanan|kapattigim) sekmeyi (?:geri )?ac$/, "sekme_ac"],
  [/^(?:sonraki|diger) sekmeye (?:gec|git)$/, "sonraki_sekme"], [/^onceki sekmeye (?:gec|git|don)$/, "onceki_sekme"], [/^(?:sayfayi )?(?:yakinlastir|yaziyi buyut)$/, "yakinlas"],
  [/^(?:sayfayi )?(?:uzaklastir|yaziyi kucult)$/, "uzaklas"], [/^(?:son yaptigini|yazdigini) geri al$/, "geri_al"],
];
const FIXED = [
  [/^(?:ekrandaki )?(?:numaralari|numaralar) (?:goster|ac|cikar)$/, ["numara"]], [/^(?:numaralari|numaralar) (?:gizle|kapat|kaldir)$/, ["gizle"]],
  [/^(?:sayfayi |ekrani )?(?:biraz )?asagi(?:ya)? (?:kaydir|in)$/, ["kaydir", "asagi"]], [/^(?:sayfayi |ekrani )?(?:biraz )?yukari(?:ya)? (?:kaydir|cik)$/, ["kaydir", "yukari"]],
  [/^(?:sayfanin )?en (?:uste|basina|basa) (?:cik|git|don|kaydir)$/, ["kaydir", "bas"]], [/^(?:sayfanin )?en (?:alta|sonuna|sona) (?:in|git|kaydir)$/, ["kaydir", "son"]],
  [/^(?:videoyu |ekrani |bunu )?(?:tam|full) ekran(?:a)?(?: yap| al| ac| gec)?$/, ["tamekran", "ac"]], [/^(?:tam|full) ekran(?:dan cik|i kapat)$/, ["tamekran", "kapat"]],
  [/^(?:videonun )?altyazi(?:yi|lari)? (?:ac|kapat)$/, ["altyazi"]], [/^videoyu (?:durdur|duraklat|oynat|baslat|devam ettir)$/, ["medya", "oynat"]],
  [/^(?:bu |ondeki )?pencereyi (?:buyut|tam yap)$/, ["pencere", "buyut"]], [/^(?:bu |ondeki )?pencereyi (?:kucult|indir)$/, ["pencere", "kucult"]], [/^(?:bu |ondeki )?pencereyi kapat$/, ["pencere", "kapat"]],
  [/^(?:videonun |bilgisayarin )?sesi(?:ni)? (?:kapat|sifirla)$/, ["ses", "0"]],
];
const VERB = /\b(?:tikla|bas|yaz|kaydir|ac|kapat|yap)\b/;
const FIELD = /^(.*?(?:kutusuna|kutucuguna|alanina|cubuguna|kismina|bolumune|yerine)|buraya|oraya|imlecin oldugu yere) (.+) yaz$/;

// Harf harf sadeleştirir: uzunluk değişmez, bulunan yer asıl yazıda da aynı yerdir (yazılacak metin bozulmaz)
const flat = (s) => [...s].map((c) => { const p = plain(c); return p.length === c.length ? p : c; }).join("");

function one(raw, site, chained) {
  const p = flat(raw);
  for (const [re, step] of FIXED) if (re.test(p)) return { step };
  for (const [re, key] of KEYS) if (re.test(p)) return { step: ["tus", key] };
  let m = /^(?:bilgisayarin |videonun )?sesi(?:ni)? (?:yuzde |%)?(\d{1,3}|sifir)(?:'?[a-z]{1,3})? (?:yap|al|getir|cikar|cikart|indir|ayarla)$/.exec(p);
  if (m) return m[1] === "sifir" ? { step: ["ses", "0"] } : Number(m[1]) <= 100 ? { step: ["ses", String(Number(m[1]))] } : null;
  m = /^(?:videoyu |videonun hizini |hizi(?:ni)? )?(?:(\d(?:[.,]\d{1,2})?)(?:x| kat)?|(bir bucuk)|(normal))(?:'?[ae])?(?: (?:hiza|hizina|hizda))? (?:al|yap|getir|oynat|cikar|cikart)$/.exec(p);
  if (m && /hiz|\dx/.test(p)) {
    const v = m[2] ? "1.5" : m[3] ? "1" : String(Number(m[1].replace(",", ".")));
    return SPEED[v] ? { step: ["hiz", v] } : null;
  }
  m = /^(?:videoyu )?(\d{1,3}) (saniye|dakika) (ileri|geri)(?:ye)? (?:sar|al|git)$/.exec(p) ?? (/^(?:videoyu )?(ileri|geri) sar$/.exec(p) ? [0, "10", "saniye", /ileri/.test(p) ? "ileri" : "geri"] : null);
  if (m) {
    const s = Number(m[1]) * (m[2] === "dakika" ? 60 : 1);
    return s && s <= 300 ? { step: ["sar", String(m[3] === "geri" ? -s : s)] } : null;
  }
  m = /^(google|youtube)(?:'?[dt][ae]) (.+?) (?:ara|arat|aratir)$/.exec(p);
  if (m && !/\b(?:yaz|tikla)\b/.test(m[2])) return { step: ["ara", m[1], cut(raw, p, m[2], m[1].length)], site: m[1] };
  m = /^(google|youtube)(?:'?[a-z]{1,2})? (?:gir|git|ac)$/.exec(p);
  if (m) return { step: ["ac", m[1]], site: m[1], open: true };
  m = FIELD.exec(p);
  if (m) {
    const text = raw.slice(m[1].length + 1, raw.length - 4).trim();
    return text ? { step: ["yaz", text, /^(?:buraya|oraya|imlecin)/.test(m[1]) ? "" : raw.slice(0, m[1].length)] } : null;
  }
  m = /^(.+) tikla$/.exec(p) ?? /^(.+(?:dugmesine|butonuna|tusuna|sekmesine|linkine|baglantisina)|\d{1,3}(?:'?[a-z]{1,3}| numaraya)) bas$/.exec(p);
  if (m && !VERB.test(m[1]) && m[1].length <= 80) return { step: ["tikla", raw.slice(0, m[1].length)] };
  if (!chained) return null;
  // Bunlar tek başına kumanda sayılmaz ("bana şiir yaz", "annemi ara"); yalnız başka bir kumanda adımının yanında
  m = /^(.+) yaz$/.exec(p);
  if (m && !VERB.test(m[1])) return { step: ["yaz", raw.slice(0, m[1].length), site ? "arama kutusuna" : ""], weak: true };
  if (/^(?:ara|arat)$/.test(p)) return { step: ["tus", "enter"], weak: true };
  m = /^(.+) (?:ara|arat)$/.exec(p);
  if (m && site && !VERB.test(m[1])) return { step: ["ara", site, raw.slice(0, m[1].length)], site, weak: true };
  m = /^((?:\S+ ){0,2}?\S{2,}?)(?:'?[yn]?[iu])? ac$/.exec(p);
  if (m && !VERB.test(m[1])) return { step: ["ac", raw.slice(0, m[1].length)], weak: true };
  return null;
}
const cut = (raw, p, part, from) => { const i = p.indexOf(part, from); return raw.slice(i, i + part.length); };

const JOIN = /\s*,\s*(?:(?:ve|sonra|ardindan)\s+)*|\s+(?:(?:ve|sonra|ardindan|ondan sonra|daha sonra)\s+)+/g;
function split(raw, site, chained, depth) {
  const whole = one(raw, site, chained);
  if (whole) return [whole];
  if (depth >= 8) return null;
  const p = flat(raw);
  for (const m of p.matchAll(JOIN)) {
    const head = one(raw.slice(0, m.index).trim(), site, true);
    if (!head) continue;
    const rest = split(raw.slice(m.index + m[0].length).trim(), head.site ?? site, true, depth + 1);
    if (rest) return [head, ...rest];
  }
  return null;
}

// Cümle -> adımlar ya da null. Örnek: "google'a gir ve kedi yaz, enter'a bas" -> [["ac","google"],["yaz","kedi","arama kutusuna"],["tus","enter"]]
export function kumandaRequest(text) {
  let raw = String(text ?? "").normalize("NFC").replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();
  if (/\b(?:deyince|diyince|dedi[gğ]imde|gelince|olunca)\b/i.test(raw)) return null;   // rutin tanımı ya da koşul
  if (!raw || raw.length > 300 || raw.startsWith("/") || /\n/.test(String(text).trim())) return null;
  raw = raw.replace(/^(?:hey )?jarvis[,:!. ]+/i, "").replace(/[.!?]+$/, "").replace(/^(?:l[uü]tfen|[sş]imdi|bilgisayarda)\s+/i, "").replace(/\s+l[uü]tfen$/i, "").trim();
  const polite = /(?:(?<=tikla|bas|yap|ac|kapat|git|gir|al|yaz|sar|ara|don|buyut|kucult|goster|kaydir)[aiu]?r) m[iu]s[iu]n$/.exec(flat(raw));
  if (polite) raw = raw.slice(0, polite.index);
  const parts = split(raw, null, false, 0);
  if (!parts || parts.length > 8 || parts.every((x) => x.weak)) return null;
  return parts.map((x) => x.step);
}

export async function cmdKumanda(args, ctx) {
  const raw = String(args ?? "").trim();
  if (!raw || /^(?:yard[ıi]m|help)$/i.test(raw)) return KUMANDA_HELP;
  if (!ctx.pc) return "Bilgisayar bağlantısı bu kurulumda yok.";
  const code = /^onayla (\d{6})$/.exec(raw)?.[1];
  const steps = code ? null : kumandaRequest(raw);
  if (!code && !steps) return "Bu kumandayı anlamadım. Örnekler için: <code>/kumanda</code>";
  const r = await ctx.pc.call("send", { is: "kumanda", arg: JSON.stringify(code ? { onayla: code } : { adimlar: steps }) });
  if (!r.paired) return NOT_PAIRED;
  if (!r.online) return OFFLINE;
  if (r.timeout) return "🖥 Komutu bilgisayara ilettim ama cevap gelmedi.";
  const out = looseJson(r.reply);
  if (typeof out?.metin !== "string") return esc(r.reply ?? "");   // eski program: "yeni sürüm gerekebilir"
  if (!/^\d{6}$/.test(out.kod ?? "")) return "🖱 " + esc(out.metin);
  // Onay: kod tek kullanımlık ve 1 dakikalık, jarvis-el'de denetlenir. Bekleyen başka bir soru varsa onun yerine geçmez.
  if (await ctx.kv.get(PENDING_KEY)) return `🖱 ${esc(out.metin)}\nÖnceki sorum beklediği için “evet” ona gider. Bunu onaylamak için: <code>/kumanda onayla ${out.kod}</code>`;
  await ctx.kv.put(PENDING_KEY, JSON.stringify({ command: "kumanda", args: "onayla " + out.kod }), { expirationTtl: 60 });
  return `🖱 ${esc(out.metin)} (evet / hayır)`;
}
