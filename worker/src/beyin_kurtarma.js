// Planlayıcının cevabını denetler ve kurtarır: iç işlem adı sızıntısı, yapmadan yapılmış gibi konuşma, okuma isteği tahmini.
// brain.js'ten taşındı; brain.js dışa aktarımlarını aynen sürdürür. Bu dosya brain.js'i içe almaz.
import { DAY } from "./beyin_sabit.js";
import { lineAtStop, mentionedStop } from "./bus.js";
import { dateKey, listNumber, plain, stems, trParts, trToMs } from "./logic.js";
import { DISTRICTS } from "./pharmacy.js";

export const ACTIONS = [
  "yemek", "dersler", "odevler", "notlar", "mailler", "hatirlatma_ekle", "hatirlatmalar", "hatirlatma_sil",
  "fitness_ekle", "fitness_liste", "fitness_iptal", "fitness_istek_sil", "hafiza_kaydet", "hafiza_ara", "hafiza_sil", "tarihler", "firsatlar",
  "internet_ara", "sayfa_ozetle", "bilgisayar", "deprem", "kargo", "telefonu_bul", "nobetci_eczane", "kisilik", "otobus", "tramvay", "aklimda_ekle", "aklimda_liste", "aklimda_bitti", "ani_defteri",
  "jarvis_durumu", "kota", "sohbet_sifirla", "hava", "kestirme", "siri", "inisiyatif", "takip",
];

// Planlayıcı bazen işlemi yapmak yerine kullanıcıya iç işlem adını önerir ("Fitness_liste yazıp kontrol edebilirsiniz").
// Böyle bir cevap gönderilmez; geçmişe de girmez, yoksa model sonraki benzer mesajlarda aynı cevabı tekrarlar.
// Yalnızca alt çizgili adlara bakılır ("hava", "deprem" gibi adlar sıradan kelimedir).
const INTERNAL_NAME = new RegExp(`(?<![\\p{L}_])(${ACTIONS.filter((a) => a.includes("_")).join("|")})(?![\\p{L}_])`, "iu");
const SLASH_COMMAND = /(?<![\p{L}\d/:])\/[a-z]{2,}/iu;
// Adı sızan işlem parametresiz bir okuma işiyse model aslında onu kastetmiştir: cevap yerine o iş yapılır.
const LEAK_SAFE = ["fitness_liste", "aklimda_liste", "jarvis_durumu", "ani_defteri"];

// Planlayıcının cevabı iç işlem adı ya da komut öneriyorsa gönderilmez; parametresiz bir okuma işiyse o iş yapılır.
// Sızan adı döndürür (sorun kaydı için), sızıntı yoksa null.
export function guardLeak(plan) {
  const leak = plan.reply ? leakedAction(plan.reply, { commands: true }) : null;
  if (!leak) return null;
  console.error("planlayıcı cevabında işlem adı ya da komut vardı", leak.name ?? "komut");
  if (leak.safe && !plan.actions.length) plan.actions = [{ ad: leak.name }];
  plan.reply = "";
  return leak.name ?? "komut";
}

// İşi yapmadan yapılmış ya da yapılacak gibi konuşan cevap: "zaten gösterildi", "kontrol edeyim", "bakıyorum", "gösteremem".
// Planlayıcı böyle derken islemler'i boş bırakırsa kullanıcı hiçbir şey görmez.
const STALL = new RegExp([
  "(zaten|daha once|az once|yukarida)\\b.{0,30}(goster|paylas|ilet|yazd|verd)",
  "\\bkontrol ed(eyim|iyorum|ecegim)",
  "\\b(bak|goster|getir|ogren|listel|hazirl|ilet)(ayim|eyim|ayayim|eyeyim|iyorum|acagim|ecegim)\\b",
  "\\bhemen (bak|kontrol|goster|getir)",
  "\\bgosterem(em|iyorum)",
].join("|"));
export const stalls = (text) => STALL.test(plain(text));

export const RETRY_NOTE = "(Sistem notu, kullanıcıdan değil) Bir işi yapacağını ya da zaten yaptığını söyledin ama islemler boş kaldı, bu yüzden kullanıcı hiçbir şey görmedi. Kullanıcının istediği yukarıdaki işlemlerden biriyle yapılabiliyorsa onu şimdi islemler'e yaz; daha önce gösterilmiş olsa bile yeniden göster, kullanıcı her istediğinde görmeli. Yalnızca gerçekten eksik bir bilgi varsa cevap'ta kısa bir soru sor. Yalnızca JSON yaz.";

// Planlayıcı açık bir okuma isteğini hiçbir işleme bağlayamazsa (cevabı boş, söz veren ya da verisiz bir sohbet cevabı)
// mesajdaki kelimelere bakılır: "kota ne durumda?", "fitness listemi göster", "ödevlerim neler?", "kargom nerede?".
// Yalnızca okuma işleri; ekleme, silme ve iptal tahminle yapılmaz. ask: konu kelimesinin yanında bir soru da gerekir;
// not: konu aynı ama istek başka ("ödevime yardım et", "deprem çantası nasıl hazırlanır"). day: gün bugün ya da yarın
// olmalı; başka bir gün söylendiyse ("cuma", "haftaya") tahmin edilmez.
const ASKS = /(goster|listele|\bliste|\bneler\b|\bne var\b|\bvar mi\b|ne durumda|\bnedir\b|ne kadar|\bkac\b)/;
const CHANGES = /\b(ekle|sil|iptal|kaldir|bitir|bitti|kaydet|ayarla)/;   // bir şeyi değiştirmek isteniyorsa tahmin edilmez
const RESCUE = [
  { ad: "kota", topic: /\bkota/, not: /(internet|mobil|\bgb\b|\bmb\b|ders|erasmus|kontenjan)/ },   // başka kotalar değil
  // Planlayıcı bu beş komutu tanımaz (istem büyümesin diye ACTIONS'ta yoklar); serbest okuma sorusu sohbet modeline
  // veri olmadan gitmesin. Kayıt cümleleri ("girmedim", "150 TL harcadım") kurtarılmaz: model "kaydettim" demesin.
  { ad: "devamsizlik", topic: /(devamsiz|\bdevam hakk|kac (?:saat|ders|kez|kere|hafta) (?:daha )?(?:kacirabil|gelmeyebil|girmeyebil|gitmeyebil|asabil))/,
    ask: /(ne durumda|\bkac|kaldi|goster|listele|var mi|hakk|astim|asar mi|sinir|kacirabil|gelmeyebil|girmeyebil|gitmeyebil)/,
    not: /(\bkota|mesaj|internet|\bgb\b|nedir|neden|nasil hesap|girmedim|gitmedim|katilmadim|kacirdim|gelmedim)/ },
  { ad: "harcama", topic: /(harcama|harcadim|masraf|\bgider(im|ler)|\bparam\b|\bbutce)/, ask: /(ne kadar|\bkac|goster|listele|nereye|ne durumda|toplam|ozet|\bneler\b|\bne\b)/,
    not: /(\boner|tavsiye|\bal(?:icam|acagim|acam|sam|ayim|mali|mayi)|\d ?(tl|lira)\b|₺|\bsaat|dakika|zaman|vakit|emek|enerji|harcamadim|odemedim)/ },
  // Düzenli ödemeler: "ödemelerim neler?", "kira ödemem ne zaman?"; "kirayı ödedim" kayıt cümlesi, kurtarılmaz
  { ad: "odeme", topic: /(\bodeme(ler|lerim|m|mi|min|si)?\b|\bfatura(lar|larim|m|mi)?\b|\bkira(m|mi|yi)?\b|\babonelik)/,
    ask: /(ne zaman|\bkac|ne kadar|kaldi|hangi|goster|listele|\bliste|\bneler\b|ne durumda|odendi mi|var mi|yaklasan)/,
    not: /(\d ?(tl|lira)\b|₺|\bodedim|odemedim|yatirdim|\bev\b ara|kiralik|kirala)/ },
  // /cikis bugünün canlı otobüsüne bakar: başka bir gün sorulduysa tahmin edilmez
  { ad: "cikis", topic: /(cikis saat|cikmam (lazim|gerek)|cikmaliyim|cikayim|ciksam|evden (ne zaman|kacta))/, today: true,
    not: /(\bdisari|\bmi cik|cikis yap|ciktim|kapat|\bac\b|uyari|okuldan|dersten|sinavdan|isten|toplanti|evden cik(t|ar))/ },
  { ad: "final", topic: /\bfinal(in|i|e|de|den|inde|inden|im|imde|imden)?\b/, ask: /(\bkac\b|ne kadar|lazim|gerek|almaliyim|almam)/,
    not: /(ne zaman|tarih|kacta|finalist|butunleme|\bbut\b|nerede|salon|hangi gun|sonuc|aciklan|\baldim)/ },
  // Görevler de planlayıcıda yok (istem sınırı); haftalık kişisel hedef /hedef'e kalır
  { ad: "gorev", topic: /\bgorev(ler|lerim|lerimi|lerimde|im|imi)?\b/, ask: /(goster|listele|\bliste|\bneler\b|\bne var\b|\bvar mi\b|ne durumda|ne kaldi|\bkac\b|nasil gidiyor)/, not: /\bhedef/ },
  { ad: "fitness_liste", topic: /\bfitness|\bspor salon/, ask: ASKS },
  { ad: "aklimda_liste", topic: /\baklimda/, ask: ASKS },
  { ad: "jarvis_durumu", topic: /(sistem durum|jarvis(in)? durum|her sey yolunda mi|bildirimler (neden|niye) gelmiyor)/ },
  { ad: "hatirlatmalar", topic: /\bhatirlatma(lar|m)/, ask: ASKS },
  { ad: "odevler", topic: /\bodev/, ask: /(goster|listele|\bliste|\bneler\b|\bne var\b|var mi|\bkac\b|ne zaman|kaldi|hangi|yaklasan|gecik)/,
    not: /(yardim|nasil|coz|anlat|\byaz|yap(ar|abilir)|ornek|konu|hakkinda|fikir)/ },
  { ad: "tarihler", topic: /(\bsinav(lar|im)|son basvuru|yaklasan (tarih|etkinlik|sinav)|onemli tarih)/,
    ask: /(goster|listele|\bliste|\bneler\b|ne zaman|var mi|\bkac|hangi|tarih)/, not: /(calis|hazirlan|nasil|\bnot|sonuc|gec(ti|er)|kaygi|stres|kork)/ },
  { ad: "kargo", topic: /\bkargo/, ask: /(nerede|nerde|ne durumda|geldi mi|ne zaman|goster|\bliste|durum|var mi|\bneler\b)/ },
  { ad: "nobetci_eczane", topic: /\beczane/, ask: /(nobetci|acik|nerede|nerde|var mi|hangi|goster|\bliste)/ },
  { ad: "deprem", topic: /(deprem|sallandi|sallaniyor|sarsinti)/, ask: /(\bmi\b|\bmu\b|oldu|\bson\b|nerede|nerde|\bkac\b|buyuklu|\bneler\b|goster|\bliste)/,
    not: /(esik|ayar|bildirim|uyari|kapat|\bac\b|canta|nasil|risk|nedir|neden|sigorta|hazirl|\bfay)/ },
  { ad: "yemek", topic: /(yemek(hane|te|ler)|\bmenu)/, ask: /(ne var|\bneler\b|ne cik|goster|\bnedir\b|\bne\b|nasil|guzel mi|var mi)/,
    not: /(tarif|yapal|yapsam|yiyel|yesem|siparis|nerede|disar|restoran|pisir|oner)/, day: true },
  { ad: "dersler", topic: /(\bders(im|ler|lerim|imiz|in)?\b|ders program)/, ask: /(var mi|kacta|ne zaman|\bneler\b|hangi|goster|\bne\b|program|bitiyor|basliyor|nerede)/,
    not: /(calis|anlat|konu|ogren|odev|nedir|soru|sinav|\bnot|hoca|ozet|coz|nasil)/, day: true },
  { ad: "tramvay", topic: /\btramvay/, ask: /(ne zaman|\bkac\b|geliyor|gelir|gelecek|gecer|geciyor|kalk)/ },
  { ad: "mailler", topic: /(\be-?mail|\bmail|\beposta|posta kutu)/, ask: /(goster|listele|\bliste|\bneler\b|var mi|geldi mi|\bson\b|yeni|\boku|\bac\b|tamami|devami|kimden)/,
    not: /(\byaz|gonder|\bat\b|atacag|atay|attim|atsam|cevapla|yanitla)/ },
];
const TRAM_FILLER = /^(tramvay\p{L}*|durak\p{L}*|durag\p{L}*|ne|zaman|kac|dakika\p{L}*|dk|gel\p{L}*|gec\p{L}*|kalk\p{L}*|mi|mu|sonra|icin|de|da|var|hangi|ilk|siradaki|simdi|bir|sonraki)$/u;
const OTHER_DAY = /(pazartesi|\bsali|carsamba|persembe|\bcuma|pazar|hafta|obur|ertesi|gelecek|onumuzdeki|\bayin|yarindan|\d)/;
// Jarvis'in "bakayım mı?", "ister misin?" gibi bir teklifi: ardından gelen kısa "evet" o işi ister
const OFFER = /(bak|goster|kontrol|ogren|listel|getir|ister mi|bulay|okuy)/;
const YES = /^(evet|olur|tamam|tabi|tabii|aynen|bak|goster|lutfen)\b/;
const offered = (turn) => { const a = plain(turn?.a ?? "").trim(); return a.endsWith("?") && OFFER.test(a); };
const shortYes = (s) => s.split(/\s+/).length <= 3 && YES.test(s);

// Dönen: planlayıcının yazacağı biçimde bir işlem ({ ad, tarih?, metin?, sayi? }) ya da null.
export function rescueAction(message, nowMs = Date.now(), history = []) {
  const s = plain(message);
  if (CHANGES.test(s)) return null;
  const hit = RESCUE.find((r) => r.topic.test(s) && !r.not?.test(s) && (!r.ask || r.ask.test(s)));
  if (hit) {
    const action = { ad: hit.ad };
    if (hit.today && (OTHER_DAY.test(s) || /\byarin/.test(s))) return null;
    if (hit.ad === "harcama" && /\bgecen ay/.test(s)) action.metin = "ay gecen";
    if (hit.ad === "final") {
      const code = /\b([a-z]{2,5}) ?(\d{3}[a-z]?)\b/.exec(s);
      if (code) action.metin = code[1] + code[2];
    }
    if (hit.day) {
      if (OTHER_DAY.test(s)) return null;
      const p = trParts(nowMs);
      action.tarih = dateKey(trToMs(p.y, p.m, p.d) + (/\byarin/.test(s) ? DAY : 0));
    }
    if (hit.ad === "nobetci_eczane") {
      const words = s.split(/[^\p{L}]+/u).filter(Boolean);
      const district = DISTRICTS.find((d) => words.some((w) => stems(w).includes(plain(d))));
      action.metin = /\b(hepsi|tum|butun)\b/.test(s) ? "hepsi" : district ?? "";
    }
    if (hit.ad === "mailler" && /(\boku|\bac\b|tamami|devami|icerig)/.test(s)) Object.assign(action, { metin: "oku", sayi: String(mailNumber(s) ?? 1) });
    if (hit.ad === "tramvay") {
      // Durağın adı soru kelimeleri atılınca kalandır ("ildem tramvay ne zaman gelir" -> "ildem"); ad yoksa tahmin edilmez
      action.metin = s.split(/[^\p{L}\d]+/u).filter((w) => w && !TRAM_FILLER.test(w)).join(" ");
      if (!action.metin) return null;
    }
    return action;
  }
  const last = history.at(-1);
  return shortYes(s) && offered(last) ? rescueAction(last.u, nowMs) : null;
}

// Mesajda okunacak mailin sırası: "3. maili oku", "3 numaralı mail", "üçüncü maili aç", "son maili" (en yeni 1). Yoksa null.
export function mailNumber(message) {
  const s = plain(message).replace(/['’]/g, " ");
  const m = /(?<![\d.:])(\d{1,2}) ?(?:\.|nolu|numarali|no)? ?(?:e-?)?mail/.exec(s);
  if (m) return Number(m[1]) || null;
  const w = /(\p{L}+) (?:e-?)?mail/u.exec(s)?.[1];
  return w === "son" ? 1 : w ? listNumber(w) : null;
}

// Durak numarası geçen bir otobüs sorusu ("9. durak otobüslerini söyle", "9. duraktayım", "durak 7548 ne zaman gelir?")
// planlayıcı onu anlamasa da otobüs işidir. Cümle otobüsten söz etmeli ya da kısa olmalı ("9. durak?"); bir şeyi değiştirme
// isteği tahmin edilmez. Kısa bir onay ("evet") Jarvis'in az önceki sorusundan sonra geldiyse önceki mesajdaki durağa bakılır.
// Dönen: durak numarası ya da null.
const BUS_TALK = /(otobus|\bhat|gel|gec|ne zaman|dakika|\bdk\b|kalk|bekl|ta(yim|yiz)\b|da(yim|yiz)\b|\?)/;
export function stopRescue(message, history = []) {
  const s = plain(message);
  if (CHANGES.test(s)) return null;
  const code = mentionedStop(s);
  if (code) return BUS_TALK.test(s) || lineAtStop(s) || s.split(/\s+/).length <= 4 ? code : null;
  const last = history.at(-1);
  if (shortYes(s) && offered(last)) return mentionedStop(last?.u ?? "");
  return null;
}

// Metinde iç işlem adı (ya da commands ise "/fitness" gibi bir komut) var mı? Dönen: { name, safe } ya da null
export function leakedAction(text, { commands = false } = {}) {
  const s = String(text ?? "");
  const m = INTERNAL_NAME.exec(s);
  if (m) return { name: m[1].toLowerCase(), safe: LEAK_SAFE.includes(m[1].toLowerCase()) };
  return commands && SLASH_COMMAND.test(s) ? { name: null, safe: false } : null;
}
