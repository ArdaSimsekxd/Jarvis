// Ses: konuşmayı yazıya çevirmeyi iyileştiren ipuçları ve Jarvis'in cevabını sesli okunacak yazıya çeviren yardımcılar.
// Yazıya çevirmeyi Workers AI'daki Whisper yapar; sesli okumayı iPhone'un kendi Türkçe sesi (Siri kestirmesi ve panel).
import { plain } from "./logic.js";
import { plainText } from "./panel.js";
import { VOCABULARY } from "./sozluk.js";

export const MAX_SPOKEN = 600;      // sesli okunan cevabın en uzun hâli (harf); fazlası ekranda ya da Telegram'da durur
const MAX_HINT_CODES = 12;

// Whisper'a verilen bağlam (initial_prompt): model bunu konuşmanın öncesi sayar, ders kodlarını ve Jarvis'in sık duyduğu
// özel sözcükleri doğru yazar ("i i dört yüz elli iki" yerine "EE452"). Kişisel bilgi yalnızca ders kodlarıdır.
const WORDS = "Aklımda listesine ekle, Canvas ödevleri, fitness randevusu, yemekhane menüsü, tramvay ve otobüs saatleri, hatırlatma kur, vize, final, quiz, lab";
const courseCodes = (schedule) => [...new Set(Object.values(schedule ?? {}).flat().map((x) => x?.code).filter(Boolean))].slice(0, MAX_HINT_CODES);
export function speechHint(schedule = {}) {
  const codes = courseCodes(schedule);
  return `Jarvis, ${codes.length ? `${codes.join(", ")} derslerim. ` : ""}${WORDS}.`;
}

// Panelde bitmiş ses kaydını Google Gemini yazıya çevirir (isteğe bağlı, GEMINI_API_KEY): gürültüde Whisper'ın yarısı kadar
// yanılıyor, sessizlikte cümle uydurmuyor. Ücretsiz katman günde 300 istek verir (bitince geminiLive) ve Google gönderilen sesi ürün geliştirmede
// kullanabilir; bu yüzden Telegram'ın sesli mesajları (başkasından iletilmiş olabilir) ve konuşurkenki önizlemeler buraya gitmez.
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
// names: ders kodu -> dersin adı (Jarvis'in Canvas'tan sakladığı)
export const speechTerms = (schedule, names) => [...new Set([...courseCodes(schedule), ...Object.values(names ?? {}).filter((x) => typeof x === "string" && x.trim()), ...VOCABULARY])];
// audio: base64 WAV. Söz yoksa "" döner. Hata yalnızca durum kodudur (gövde anahtarı ya da sözü içerebilir).
export async function geminiSpeech(fetchFn, key, audio, terms) {
  const res = await fetchFn(GEMINI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    body: JSON.stringify({
      model: "gemini-transcribe-1", store: false,
      input: [{ type: "audio", data: audio, mime_type: "audio/wav" }],
      generation_config: { transcription_config: { language_codes: ["tr-TR"], custom_vocabulary: terms } },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const out = await res.json().catch(() => null);   // ayrıştırma hatasının metni sözün bir parçasını taşır
  const parts = (out?.steps ?? []).filter((s) => s?.type === "model_output").flatMap((s) => s.content ?? []).map((c) => c?.text);
  if (out?.status !== "completed" || parts.some((t) => typeof t !== "string")) throw new Error("Gemini beklenmeyen cevap verdi");
  return parts.join(" ").trim();
}
// Günlük hak bitince aynı işi yapan canlı model: Google günlük istek sınırı belirtmiyor (yalnız dakikada 50.000 token). Doğruluğu
// aynı düzeyde ama yavaş: kısa cümle ~1,5 sn, 1 dakikalık kayıt ~17 sn. Anahtar adreste değil başlıkta gider.
const GEMINI_LIVE_URL = "https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";
const WAV_HEAD = 64, LIVE_CHUNK = 43008;   // base64 harfi: 64 = 44 baytlık WAV başlığı + 2 örnek; parça 8'in katı, örnekler bölünmez
export async function geminiLive(fetchFn, key, audio, terms) {
  const stop = new AbortController(), limit = setTimeout(() => stop.abort(), 20000);   // yükleme ve yedekteki Whisper ile panelin 60 saniyesine sığar
  let ws, quiet;
  try {
    const res = await fetchFn(GEMINI_LIVE_URL, { headers: { Upgrade: "websocket", "X-Goog-Api-Key": key }, signal: stop.signal });
    ws = res.webSocket;
    if (!ws) throw new Error(`Gemini canlı ${res.status}`);
    ws.accept();
    return await new Promise((resolve, reject) => {
      const send = (o) => ws.send(JSON.stringify(o)), realtime = (o) => send({ realtimeInput: o });
      let text = "";
      stop.signal.addEventListener("abort", () => reject(new Error("Gemini canlı zamanında bitmedi")));
      ws.addEventListener("error", () => reject(new Error("Gemini canlı koptu")));
      ws.addEventListener("close", (e) => reject(new Error(`Gemini canlı kapandı ${e.code}`)));   // sınırda 1011
      ws.addEventListener("message", (e) => {
        let m;
        try { m = JSON.parse(typeof e.data === "string" ? e.data : new TextDecoder().decode(e.data)); } catch { return reject(new Error("Gemini canlı beklenmeyen cevap verdi")); }
        if (m.setupComplete) {
          realtime({ activityStart: {} });
          for (let i = WAV_HEAD; i < audio.length; i += LIVE_CHUNK) realtime({ audio: { data: audio.slice(i, i + LIVE_CHUNK), mimeType: "audio/pcm;rate=16000" } });
          realtime({ activityEnd: {} });
        }
        const said = m.serverContent;
        if (typeof said?.inputTranscription?.text === "string") text += said.inputTranscription.text;
        if (said?.generationComplete || said?.turnComplete) resolve(text.trim());
        // Söz yoksa sunucu yalnız bunu gönderir ve susar
        if (m.voiceActivity?.type === "ACTIVITY_END") quiet = setTimeout(() => resolve(text.trim()), 2500);
      });
      send({ setup: {
        model: "models/gemini-transcribe-live-1", generationConfig: { responseModalities: ["TEXT"] },
        realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
        inputAudioTranscription: { languageCodes: ["tr-TR"], customVocabulary: terms },
      } });
    });
  } finally {
    clearTimeout(limit); clearTimeout(quiet);
    try { ws?.close(); } catch { /* zaten kapandı */ }
  }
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

// Mikrofonla yazdırmada kayıt iki ayrı bağlamla dinlenir: biri yukarıdaki sözcük listesi, öteki bu doğal cümleler.
export const NATURAL_HINT = "Yarın hangi derslerim var? Yemekhanede bugün ne var? En yakın tramvay kaçta? Ödevimi hatırlat.";

// İki dinlemeyi tek doğru cümleye indiren yönerge
export const FIX_PROMPT = "Türkçe ses tanıma çıktısını düzeltiyorsun. Yazı, kişisel asistan Jarvis'e söylenen kısa bir istek ya da soru: dersler, ödev, sınav, yemekhane, tramvay, otobüs, harcama, hatırlatma, takvim, spor, hava, bilgisayar, günlük sohbet. Yanlış duyulmuş, bölünmüş ya da Türkçede olmayan sözcükleri, sesçe en yakın ve anlamlı sözcükle değiştir. Doğru cümleyi aynen bırak. Soruyu cevaplama, bilgi ekleme, sayı ve adları değiştirme. Yalnız düzeltilmiş cümleyi yaz. Emin değilsen aynen bırak. Aynı kayıt birkaç kez dinlendi, dinlemeler alt alta; en tutarlı cümleyi bul.";

export const letters = (s) => plain(s).replace(/[^\p{L}\p{N}]/gu, "");
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}
// Düzeltme, dinlemelerden birine yakınsa (harflerin en çok dörtte biri değişmiş) ve sayılar aynıysa kabul edilir;
// yoksa model cümleyi yeniden yazmış ya da soruyu cevaplamış demektir.
// Olumsuzluk eki ya da sayı değişirse istek tersine döner; o düzeltmeler de geçmez.
const NUMBER = /^(?:iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on|yirmi|otuz|kirk|elli|altmis|yetmis|seksen|doksan|yuz|bin|milyon|yarim|bucuk)(?:[dt][ae]n?|y?[aeiu]|n?[iu]n)?$/;
const NEGATIVE = /^(?:degil|yok|hayir|asla|sakin|hic)/;
const words = (s) => plain(s).replace(/['’]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// "kur" ile "kurma", "geliyor" ile "gelmiyor": aradaki tek fark -m-/-ma- eki. Sondaki tek -m kişi ekidir ("harcadı", "harcadım").
function negated(x, y) {
  [x, y] = [x, y].map((w) => w.replace(/d/g, "t").replace(/g/g, "k").replace(/[aeiu]+yor/, "yor"));   // gidecek-gitmeyecek, istiyor-istemiyor
  const [short, long] = x.length < y.length ? [x, y] : [y, x], n = long.length - short.length;
  if (n < 1 || n > 4) return false;
  for (let i = 2; i <= short.length; i += 1) {
    const part = long.slice(i, i + n);
    if (short.slice(0, i) + part + short.slice(i) === long && /^[aeiu]?m[aeiu]?[ym]?$/.test(part) && !(n === 1 && i === short.length)) return true;
  }
  return false;
}
export function meaningChanged(heard, fixed) {
  const a = words(heard), b = words(fixed), signed = (s) => String(plain(s).replace(/(?:\beksi|[-−])\s*(?=\d)/g, "-").match(/-?\d+/g));
  const counts = a.filter((w) => NUMBER.test(w));
  if (signed(heard) !== signed(fixed)) return true;
  if (counts.length && String(counts) !== String(b.filter((w) => NUMBER.test(w)))) return true;   // hiç sayı duyulmadıysa bozuk sözcük sayıya düzelebilir
  if (a.filter((w) => NEGATIVE.test(w)).length !== b.filter((w) => NEGATIVE.test(w)).length) return true;
  return a.some((w) => !b.includes(w) && b.some((v) => !a.includes(v) && negated(w, v)));
}
export function closeEnough(heard, fixed) {
  const a = letters(heard), b = letters(fixed);
  if (!a || !b || Math.abs(a.length - b.length) > a.length / 4) return false;
  return !meaningChanged(heard, fixed) && editDistance(a, b) <= a.length / 4;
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

// Panelde okunacak cevap: kısaltıldıysa sonuna "Ayrıntısı ekranda." eklenir
export function sayText(replies) {
  const { text, cut } = spoken(replies);
  return cut ? `${text}\nAyrıntısı ekranda.` : text;
}

// Panelin sesi: Google Cloud Text-to-Speech'in Chirp 3 HD Türkçe sesleri (ayda 1 milyon harf ücretsiz). Anahtar
// (GOOGLE_TTS_KEY) yoksa panel telefonun kendi sesiyle okur. İlki varsayılandır; erkek sesler önde. Algieba yumuşak ve akıcı,
// Sadaltager bilgili, Achird samimi okur; Charon haber spikeri gibi düz kaldığı için geride.
export const CLOUD_VOICES = ["Algieba", "Sadaltager", "Achird", "Umbriel", "Charon", "Iapetus", "Orus", "Kore", "Aoede"];
const SPEAKING_RATE = 1.15;   // 1 Google'ın doğal hızı; sohbet için biraz yavaş kalıyordu
const TTS_URL = "https://texttospeech.googleapis.com/v1/text:synthesize";

// Yazıyı MP3'e çevirir; base64 döner. Anahtar adreste değil başlıkta gider (kayıtlara düşmesin).
export async function cloudSpeech(fetchFn, key, text, voice) {
  const name = CLOUD_VOICES.includes(voice) ? voice : CLOUD_VOICES[0];
  const res = await fetchFn(TTS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    body: JSON.stringify({
      input: { text: String(text).slice(0, MAX_SPOKEN + 40) },
      voice: { languageCode: "tr-TR", name: `tr-TR-Chirp3-HD-${name}` },
      audioConfig: { audioEncoding: "MP3", speakingRate: SPEAKING_RATE },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`ses üretilemedi (${res.status})`);
  const audio = (await res.json())?.audioContent;
  if (!audio) throw new Error("ses boş geldi");
  return audio;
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
