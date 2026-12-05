// Ses: konuşmayı yazıya çevirmeyi iyileştiren ipuçları ve Jarvis'in cevabını sesli okunacak yazıya çeviren yardımcılar.
// Yazıya çevirmeyi Workers AI'daki Whisper yapar; sesli okumayı iPhone'un kendi Türkçe sesi (Siri kestirmesi ve panel).
import { plain } from "./logic.js";
import { plainText } from "./panel.js";

export const MAX_SPOKEN = 600;      // sesli okunan cevabın en uzun hâli (harf); fazlası ekranda ya da Telegram'da durur
const MAX_HINT_CODES = 12;

// Whisper'a verilen bağlam (initial_prompt): model bunu konuşmanın öncesi sayar, ders kodlarını ve Jarvis'in sık duyduğu
// özel sözcükleri doğru yazar ("i i dört yüz elli iki" yerine "EE452"). Kişisel bilgi yalnızca ders kodlarıdır.
const WORDS = "Aklımda listesine ekle, Canvas ödevleri, fitness randevusu, yemekhane menüsü, tramvay ve otobüs saatleri, hatırlatma kur, vize, final, quiz, lab";
export function speechHint(schedule = {}) {
  const codes = [...new Set(Object.values(schedule ?? {}).flat().map((x) => x?.code).filter(Boolean))].slice(0, MAX_HINT_CODES);
  return `Jarvis, ${codes.length ? `${codes.join(", ")} derslerim. ` : ""}${WORDS}.`;
}

// Whisper sessizlikte ya da gürültüde bazen eğitim verisindeki altyazı kalıplarını "duyar"; bunlar boş sayılır.
// Bağlamın kendisini aynen geri yazdıysa da (uzun bir parçası) boş sayılır.
const PHANTOMS = /altyazi|abone ol|izlediginiz icin|videoda gorusmek|www\.|\.com\b/;   // plain() ile sadeleşmiş hâlde
export function cleanTranscript(text, hint = "") {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!t || PHANTOMS.test(plain(t))) return "";
  const p = plain(t).replace(/[^\p{L}\p{N} ]/gu, "");
  if (hint && p.length >= 20 && plain(hint).replace(/[^\p{L}\p{N} ]/gu, "").includes(p)) return "";
  return t;
}

// Konuşmayı bitiren sözler ("teşekkürler", "tamam bu kadar", "iyi geceler Jarvis"). Yalnız "tamam" sayılmaz:
// Jarvis bir şey sorduysa "tamam" evet demektir.
const BYE = /^(?:tamam\s+)?(?:(?:cok\s+)?tesekkurler|tesekkur ederim|sag ?ol(?:un)?|eyvallah|gorusuruz|(?:simdilik\s+)?bu kadar|yeter|iyi geceler|hosca kal|konusmayi (?:bitir|kapat))(?:\s+jarvis)?$/;
export function isGoodbye(text) {
  return BYE.test(plain(text).replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim());
}

export function goodbyeReply(text, persona = true) {
  const p = plain(text);
  const base = /iyi geceler/.test(p) ? "İyi geceler" : /gorusuruz|hosca kal/.test(p) ? "Görüşürüz" : "Rica ederim";
  return persona ? `${base} efendim.` : `${base}.`;
}

// Jarvis'in HTML cevabını sesli okunacak düz yazıya çevirir: etiket, emoji, bağlantı ve komut adları atılır;
// saat aralığı, derece, yüzde gibi işaretler okunacak sözcüklere çevrilir.
export function speakable(html) {
  return plainText(html)
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/:\s*\/[a-z]+[ \t]*$/gm, "")   // satır sonundaki ": /odevler" atılır, cümle kalır
    .split("\n")
    .map((l) => l.trim().replace(/^(?:[•·▪◦-]|\d+\.)\s+/, ""))
    .filter((l) => l && !/(^|[\s(:])\/[a-z]/.test(l))   // "Silmek için: /takip sil 1" gibi komut ipucu satırları okunmaz
    .join("\n")
    .replace(/(\d{1,2}:\d{2})\s*[–—-]\s*(\d{1,2}:\d{2})(?:\s+arası)?/g, "$1 ile $2 arası")
    .replace(/\s+·\s+/g, ", ")
    .replace(/°C?/g, " derece")
    .replace(/%\s?(\d+)/g, "yüzde $1")
    .replace(/(\d+)\s*km\/sa\b/g, "saatte $1 kilometre")
    .replace(/~\s?/g, "yaklaşık ")
    .replace(/\s+\/\s+/g, ", ")
    .replace(/[ \t]+/g, " ")
    .replace(/ +([,.])/g, "$1")
    .trim();
}

// Cevapların sesli okunacak hâli: { text, cut }. Uzunsa satır sınırında kısaltılır (cut: true).
export function spoken(replies, max = MAX_SPOKEN) {
  const text = (Array.isArray(replies) ? replies : [replies])
    .filter((r) => typeof r === "string").map(speakable).filter(Boolean).join("\n");
  if (text.length <= max) return { text, cut: false };
  let out = "";
  for (const line of text.split("\n")) {
    if (`${out}\n${line}`.length > max) break;
    out = out ? `${out}\n${line}` : line;
  }
  if (!out) out = `${text.slice(0, max).replace(/\s+\S*$/, "")}…`;
  return { text: out, cut: true };
}
