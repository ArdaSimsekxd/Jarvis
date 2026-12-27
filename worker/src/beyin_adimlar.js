// Saati açık hatırlatma istekleri ve planın adımlara çevrilmesi (toSteps).
// brain.js'ten taşındı; brain.js dışa aktarımlarını aynen sürdürür. Bu dosya brain.js'i içe almaz.
import { MAX_DAYS, DAY } from "./beyin_sabit.js";
import { mailNumber } from "./beyin_kurtarma.js";
import { two, parseIsoDay } from "./beyin_istem.js";
import { lineAtStop, mentionedLine, mentionedStop, splitLine, stopCode } from "./bus.js";
import { WEEKDAYS, WEEKDAY_KEYS, dateKey, esc, listNumber, parseDay, plain, trParts, trToMs } from "./logic.js";

// Saati açık hatırlatma istekleri modele sorulmaz: şemalı planlayıcı bunları "hava"ya çevirebiliyor (eval: hat-01).
// Belirsiz olanlar (sabah/akşam denmeyen dakikasız 1-7 arası saat, gece, geçmiş zaman) planlayıcıya kalır.
const REMIND_END = /(?:\s+bana)?\s+hat[ıi]rlat(?:[ıi]r m[ıi]s[ıi]n|abilir misin|[ıi]rs[ıi]n)?(?:\s+bana)?[.!?\s]*$/;
const REMIND_DAY = "bug[üu]n|yar[ıi]n|pazartesi|sal[ıi]|[çc]ar[şs]amba|per[şs]embe|cuma|cumartesi|pazar";
export function reminderRequest(message, nowMs) {
  const low = String(message ?? "").toLocaleLowerCase("tr").replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
  if (!REMIND_END.test(low)) return null;
  const head = low.replace(REMIND_END, "");
  const what = (rest) => {
    if (/(?:^| )(?:ne|neydi|dun|gecen)(?: |$)/.test(plain(rest))) return "";
    const words = rest.split(" ");
    const last = words.at(-1).replace(/m[ae](?:y[ıi]|m[ıi]|n[ıi]|s[ıi]n[ıi])$/, "");
    if (last.length >= 2) words[words.length - 1] = last;
    return words.join(" ").replace(/[,;:]+$/, "").trim();
  };
  const rel = /^(\d{1,3}) ?(dakika|dk|saat) sonra (.+)$/.exec(head);
  if (rel) {
    const text = what(rel[3]);
    return +rel[1] >= 1 && text ? `${+rel[1]} ${rel[2] === "saat" ? "saat" : "dk"} ${text}` : null;
  }
  const abs = new RegExp(`^(?:(${REMIND_DAY}) )?(?:(sabah|akşam|aksam|öğleden sonra|ogleden sonra) )?(?:saat )?(\\d{1,2})(?:[:.](\\d{2}))? ?'?(?:da|de|ta|te) (.+)$`).exec(head);
  if (!abs) return null;
  const part = abs[2], m = abs[4] ? +abs[4] : 0, text = what(abs[5]);
  let h = +abs[3];
  // Soru ya da geçmiş ("ne konuştuk", "dersim var mı", "söylediğin şeyi") hatırlatma değildir; ikinci bir saat varsa hangisi belirsizdir
  if (/\b(?:ne|neler|kim\w*|nere\w*|hangi|kac|nasil|m[iu])\b|[dt][iu]g[iu]|,.*\d|\d ?'?(?:de|da|te|ta)\b/.test(plain(text))) return null;
  if (!text || h > 23 || m > 59 || (!part && !abs[4] && h < 8)) return null;
  if (part && (h === 0 || h >= 12)) { if (part === "sabah" || h === 0 || h === 12) return null; }   // "akşam 12", "sabah 14": planlayıcıya
  else if (part && part !== "sabah") h += 12;
  let day = parseDay(abs[1] ?? "", nowMs);
  if (day !== null && part && !abs[1] && day + (h * 60 + m) * 60000 <= nowMs) day += DAY;   // "sabah 7'de" geçtiyse yarın sabah
  if (day === null || day + (h * 60 + m) * 60000 <= nowMs) return null;
  return `${dayArg(day)} ${two(h)}:${two(m)} ${text}`;
}

// Model bazen adı söylenen günü bir gün kaydırır ("pazartesi menüsü" -> salının tarihi). Mesajda tek bir gün adı varsa ve
// seçilen tarih onun hemen yanındaki günse düzeltilir. Bugün seçildiyse ya da başka bir gün ifadesi varsa dokunulmaz:
// "cuma sınavına çalışmayı akşam hatırlat" cumayı değil bugünü ister.
const NAMED_DAY = /\b(pazartesi|sali|carsamba|persembe|cumartesi|cuma|pazar(?! ?(?:yeri|a\b|da\b|dan\b)))(?:y[aei]|d[ae]n?|si|n[ai]n|leri|lari)?\b/g;
const OTHER_DATE = /\b(?:bugun|yarin|dun|obur|ertesi|once|onceki|sonra|sonraki|kala|kadar|haric|ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)|\d[./]\d/;
export function namedDay(day, message, today) {
  const q = plain(message);
  const names = new Set([...q.matchAll(NAMED_DAY)].map((m) => m[1]));
  if (day === null || day === today || names.size !== 1 || OTHER_DATE.test(q)) return day;
  const diff = (WEEKDAY_KEYS.indexOf([...names][0]) - trParts(day).wd + 7) % 7;
  const fixed = diff === 1 ? day + DAY : diff === 6 ? day - DAY : day;
  return fixed < today ? day : fixed;
}

export function dayArg(ms) {
  const p = trParts(ms);
  return `${two(p.d)}.${two(p.m)}.${p.y}`;
}

export function clock(value) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(value ?? "");
  return m && +m[1] <= 23 && +m[2] <= 59 ? `${two(+m[1])}:${m[2]}` : null;
}

const yes = (value) => ["evet", "true", "1"].includes(plain(value));

// Planı adımlara çevirir. Adım türleri:
//   run      -> botun bir komutu (read: yalnızca bilgi okur)
//   confirm  -> onaydan sonra çalışacak komut
//   reminder -> metne göre hatırlatma silme (önce bulunur, sonra onay istenir)
//   rule     -> fitness isteği kaldırma (önce bulunur, sonra onay istenir)
//   say      -> kullanıcıya doğrudan söylenecek söz (eksik ya da hatalı bilgi)
//   memory   -> hafızada arama (cevabı yapay zekâ kayıtlardan yazar)
//   private  -> internette arama, sayfa özeti ya da bilgisayardaki iş (cevap dışarıdan gelen yazıya dayanır, sohbet geçmişine girmez)
//   forget   -> hafızadan not silme (önce bulunur, sonra onay istenir)
export function toSteps(actions, nowMs, message = "") {
  const p = trParts(nowMs);
  const today = trToMs(p.y, p.m, p.d);
  const steps = [];
  for (const a of actions) {
    const day = a.tarih ? namedDay(parseIsoDay(a.tarih), message, today) : null;
    if (a.tarih && day === null) {
      steps.push({ type: "say", text: "Tarihi anlayamadım, günü biraz daha açık yazar mısın?" });
      continue;
    }
    if (a.ad === "yemek") {
      steps.push({ type: "run", read: true, command: "yemek", args: dayArg(day ?? today) });
    } else if (a.ad === "dersler") {
      const n = Math.min(Math.max(Number.parseInt(a.gun_sayisi, 10) || 1, 1), MAX_DAYS);
      for (let i = 0; i < n; i += 1) steps.push({ type: "run", read: true, command: "dersler", args: dayArg((day ?? today) + i * DAY) });
    } else if (["odevler", "notlar", "hatirlatmalar", "tarihler", "firsatlar"].includes(a.ad)) {
      steps.push({ type: "run", read: true, command: a.ad, args: "" });
    } else if (a.ad === "mailler") {
      const n = Number.parseInt(a.sayi, 10) || listNumber(a.sayi ?? "");
      const word = (a.metin ?? "").replace(/\s+/g, " ").trim();
      const count = Number.isInteger(n) && n > 0 ? Math.min(n, 15) : null;
      // bir mailin tamamı: sohbet diliyle anlatılmaz, yazıldığı gibi gösterilir. Numara sayi'da, metinde ("oku 3")
      // ya da mesajın kendisinde ("3. maili oku", "üçüncü maili aç") olabilir; hiçbiri yoksa en yeni mail.
      if (/^oku\b/.test(plain(word))) {
        const which = count ?? listNumber(plain(word).slice(4)) ?? mailNumber(message) ?? 1;
        steps.push({ type: "run", read: true, verbatim: true, command: "mailler", args: `oku ${Math.min(which, 15)}` });
      } else steps.push({ type: "run", read: true, command: "mailler", args: count ? String(count) : /^\d+$/.test(word) ? "" : word });
    } else if (a.ad === "fitness_liste") {
      steps.push({ type: "run", read: true, command: "fitness", args: "" });
    } else if (a.ad === "hatirlatma_ekle") {
      const note = (a.metin ?? "").replace(/\s+/g, " ").trim();
      const minutes = Number.parseInt(a.dakika, 10);
      const at = clock(a.saat);
      if (!note) steps.push({ type: "say", text: "Neyi hatırlatmamı istersin?" });
      else if (Number.isInteger(minutes) && minutes > 0) steps.push({ type: "run", command: "hatirlat", args: `${minutes} dk ${note}` });
      else if (!at) steps.push({ type: "say", text: `${day === null ? "" : dayArg(day) + " "}"${esc(note)}" için saat kaçta hatırlatayım?` });
      else steps.push({ type: "run", command: "hatirlat", args: `${day === null ? "" : `${dayArg(day)} `}${at} ${note}` });
    } else if (a.ad === "hatirlatma_sil") {
      steps.push({ type: "reminder", text: a.metin ?? "" });
    } else if (a.ad === "fitness_ekle") {
      const start = clock(a.saat), end = a.bitis ? clock(a.bitis) : "";
      if (day === null || !start || end === null) {
        steps.push({ type: "say", text: "Fitness için gün ve saati yazar mısın? Örnek: salı 13:00-14:30" });
      } else {
        const when = yes(a.haftalik) ? `her ${WEEKDAY_KEYS[trParts(day).wd]}` : `tek ${dayArg(day)}`;
        steps.push({ type: "run", command: "fitness", args: `${when} ${start}${end ? `-${end}` : ""}` });
      }
    } else if (a.ad === "fitness_iptal") {
      if (day === null) steps.push({ type: "say", text: "Hangi günün fitness randevusunu iptal edeyim?" });
      else steps.push({ type: "confirm", command: "fitness", args: `iptal ${dayArg(day)}`, label: `${WEEKDAYS[trParts(day).wd]} ${dayArg(day)} fitness randevusunu iptal et` });
    } else if (a.ad === "fitness_istek_sil") {
      if (day === null) steps.push({ type: "say", text: "Hangi günün fitness isteğini kaldırayım?" });
      else steps.push({ type: "rule", day, weekly: yes(a.haftalik) });
    } else if (a.ad === "hafiza_kaydet") {
      const note = (a.metin || "").trim() || (message.length >= 20 ? message : "");
      if (!note) steps.push({ type: "say", text: "Neyi kaydetmemi istersin?" });
      else steps.push({ type: "run", command: "not", args: note });
    } else if (a.ad === "hafiza_ara") {
      steps.push({ type: "memory", query: a.metin ?? "" });
    } else if (a.ad === "hafiza_sil") {
      steps.push({ type: "forget", text: a.metin ?? "" });
    } else if (a.ad === "internet_ara") {
      const query = (a.metin || message).replace(/\s+/g, " ").trim();
      steps.push({ type: "private", label: "internet", command: "ara", args: query });
    } else if (a.ad === "sayfa_ozetle") {
      const link = /https?:\/\/\S+/.exec(`${a.metin ?? ""} ${message}`)?.[0];
      if (!link) steps.push({ type: "say", text: "Özetlememi istediğin sayfanın bağlantısını gönderir misin?" });
      else steps.push({ type: "private", label: "internet", command: "ozetle", args: `${link} ${message.replace(link, "").trim()}`.trim() });
    } else if (a.ad === "bilgisayar") {
      const job = (a.metin ?? "").replace(/\s+/g, " ").trim();
      const first = plain(job).split(" ")[0];
      if (first === "kapat" || first === "yeniden") {
        const label = first === "kapat" ? "Bilgisayarı kapat (1 dakika sonra)" : "Bilgisayarı yeniden başlat (1 dakika sonra)";
        steps.push({ type: "confirm", command: "pc", args: first, label });
      } else if (["ayir", "kaldir", "unut"].includes(first)) {
        steps.push({ type: "confirm", command: "pc", args: "ayir", label: "Bilgisayarın Jarvis bağlantısını kaldır" });
      } else if (/^(?:pano|temizle)/.test(first)) {
        steps.push({ type: "say", text: "Panoya bakmayı ve geçici dosyaları temizlemeyi yalnız sen <code>/pc pano</code> ya da <code>/pc temizle</code> yazınca yaparım." });
      } else {
        steps.push({ type: "private", label: "bilgisayar", command: "pc", args: job });
      }
    } else if (a.ad === "deprem") {
      const args = (a.metin ?? "").replace(/\s+/g, " ").trim();
      const change = /^(ekle|sil|esik|eşik|kapat|ac|aç)\b/i.test(args);
      steps.push(change ? { type: "run", command: "deprem", args } : { type: "private", label: "deprem", command: "deprem", args: "" });
    } else if (a.ad === "kargo") {
      const args = (a.metin ?? "").replace(/\s+/g, " ").trim();
      // "sil 2", "sil 2.", "2. kargoyu sil", "ikinciyi çıkar" -> "sil 2"
      const drop = /\b(sil|cikar|kaldir)\b/.exec(plain(args));
      if (drop) {
        const rest = plain(args).replace(drop[0], " ").replace(/\bkargo\p{L}*/u, " ").replace(/\s+/g, " ").trim();
        const n = listNumber(rest);
        const what = n ? String(n) : rest;   // takip numarası ya da kargonun adı
        steps.push({ type: "confirm", command: "kargo", args: `sil ${what}`, label: `Kargoyu takipten çıkar: ${n ? `listedeki ${n}. kargo` : what}` });
      } else steps.push({ type: "private", label: "kargo", command: "kargo", args });
    } else if (a.ad === "nobetci_eczane") {
      steps.push({ type: "private", label: "eczane", command: "eczane", args: (a.metin ?? "").trim().split(/\s+/)[0].replace(/['’].*$/, "").replace(/[^\p{L}]/gu, "") });
    } else if (a.ad === "otobus") {
      // Numara ("9. durak", "9 nolu") yalnızca numara olarak gider; metin boşsa mesajdaki durak numarasına bakılır
      const words = (a.metin ?? "").replace(/['’]\S*/g, "").replace(/[^\p{L}\d ]/gu, " ").split(/\s+/)
        .filter((w) => w && !/^(durak|durag)/.test(plain(w)));
      const timetable = (w) => /^(saat|tarife|sefer)/.test(plain(w));
      const stop = words.filter((w) => !timetable(w)).join(" ").slice(0, 30);
      const said = mentionedStop(message);
      let args = stopCode(stop) ?? (stop || said || "");
      // Belli bir hat sorulduysa ("1. duraktan 250 ne zaman geçer?") o duraktan yalnız o hat, durak yoksa hattın tarifesi;
      // planlayıcı hattı unutsa ya da durak sansa da. Metinde "saat 250" varsa ve durak söylenmediyse 250 hattır.
      const left = said || args ? lineAtStop(message) : null;   // durak belliyse cümlede kalan sayı: "4. durakta 292 var mı"
      const line = mentionedLine(message) ?? (left && (said || left !== args) ? left : null) ?? (words.some(timetable) && !said ? stopCode(stop) : null);
      if (line && line !== said && !splitLine(args)) args = args && args !== line ? `${args} ${line}` : said ? `${said} ${line}` : `saat ${line}`;
      steps.push({ type: "private", label: "otobüs", command: "otobus", args });
    } else if (a.ad === "tramvay") {
      const stop = (a.metin ?? "").replace(/['’]\S*/g, "").replace(/[^\p{L}\d ]/gu, " ").split(/\s+/)
        .filter((w) => w && !/^(durak|durag|tramvay)/.test(plain(w))).join(" ").slice(0, 40);
      steps.push({ type: "private", label: "tramvay", command: "tramvay", args: stop });
    } else if (a.ad === "aklimda_ekle") {
      const text = (a.metin ?? "").replace(/\s+/g, " ").trim();
      if (text) steps.push({ type: "run", command: "aklimda", args: `ekle ${text}` });
    } else if (a.ad === "aklimda_liste") {
      steps.push({ type: "run", command: "aklimda", args: "" });
    } else if (a.ad === "ani_defteri") {
      // Belli bir günün sayfası (fotoğrafıyla) ya da en son sayfa; ikisi de yoksa defterin özeti
      const last = plain(a.metin ?? "") === "son";
      steps.push({ type: "run", command: "ani", args: day !== null ? dateKey(day) : last ? "son" : "" });
    } else if (a.ad === "jarvis_durumu") {
      steps.push({ type: "run", command: "durum", args: "" });
    } else if (["devamsizlik", "harcama", "cikis", "odeme", "gorev"].includes(a.ad)) {   // yalnız kurtarmadan gelir, ACTIONS'ta yok
      steps.push({ type: "run", read: true, command: a.ad, args: a.ad === "harcama" && plain(a.metin ?? "") === "ay gecen" ? "ay gecen" : "" });
    } else if (a.ad === "final") {
      const code = plain(a.metin ?? "");
      steps.push({ type: "run", read: true, command: "final", args: /^[a-z]{2,5}\d{3}[a-z]?$/.test(code) ? code : "" });
    } else if (a.ad === "kota") {
      steps.push({ type: "run", command: "kota", args: "" });
    } else if (a.ad === "hava") {
      steps.push({ type: "run", read: true, command: "hava", args: dayArg(day ?? today) });
    } else if (a.ad === "kestirme") {
      steps.push({ type: "run", command: "kestirme", args: "" });
    } else if (a.ad === "siri") {
      steps.push({ type: "run", command: "siri", args: "" });
    } else if (a.ad === "inisiyatif") {
      const m = plain(a.metin ?? "");
      steps.push({ type: "run", command: "inisiyatif", args: ["kapat", "ac", "simdi"].includes(m) ? m : "" });
    } else if (a.ad === "takip") {
      // "sil 2", "sil 2.", "2. planı sil" -> "sil 2"
      const m = plain(a.metin ?? "").replace(/\s+/g, " ").trim();
      const del = /\bsil\b/.test(m) ? listNumber(m.replace(/\bsil\b/, " ").replace(/\bplan\p{L}*/u, " ")) : null;
      steps.push({ type: "run", command: "takip", args: del ? `sil ${del}` : ["kapat", "ac"].includes(m) ? m : "" });
    } else if (a.ad === "sohbet_sifirla") {
      steps.push({ type: "run", command: "yeni", args: "" });
    } else if (a.ad === "aklimda_bitti") {
      const word = (a.metin ?? "").replace(/\s+/g, " ").trim();
      if (word) steps.push({ type: "run", command: "aklimda", args: `bitti ${word}` });
    } else if (a.ad === "kisilik") {
      steps.push({ type: "run", command: "kisilik", args: /kapa|dur|normal|d[uü]z/i.test(a.metin ?? "") ? "kapat" : "ac" });
    } else if (a.ad === "telefonu_bul") {
      steps.push({ type: "run", command: "bul", args: plain(a.metin ?? "") === "dur" ? "dur" : "" });
    }
  }
  return steps;
}
