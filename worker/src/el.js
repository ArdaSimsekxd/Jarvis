// Jarvis'in eli (/el): fiyat takibi ve karşılaştırmalı arama. İşi bilgisayardaki ayrı proje (jarvis-el) yapar; burası
// yalnız satırı PC ajanına iletir. Sonuç, bitince ajandan /pc/haber ile gelir. Form da orada doldurulur; onay kodunu
// jarvis-el üretir ve denetler, burası yalnız taşır. Onay yalnız açık /el onay komutuyla olur, düz cümle ya da "evet" saymaz.
import { esc } from "./logic.js";
import { NOT_PAIRED, OFFLINE } from "./pc.js";

export const EL_HELP = [
  "🦾 <b>Jarvis'in eli</b>",
  "<code>/el takip https://… 1500</code>: fiyat 1.500 TL altına inince ekran görüntüsüyle haber veririm",
  "<code>/el liste</code> · <code>/el kontrol 2</code> · <code>/el devam 2</code> · <code>/el sil 2</code>",
  "<code>/el ara kablosuz kulaklık</code>: üç seçenek ve bağlantı",
  "<code>/el bilet kayseri istanbul cuma otobüs</code> (ya da uçak); tek yaka için <code>istanbul anadolu</code>",
  "",
  "📝 <b>Form</b> (her satıra bir alan):",
  "<code>/el form https://…\nAd Soyad: Deneme Kişi\nSaat: 17:00\ndüğme: Randevu Al</code>",
  "Doldurur, son düğmede durur, ekran görüntüsü ve onay kodu gönderirim: <code>/el onay 123456</code> ya da <code>/el vazgec</code>",
  "",
  "Onayın olmadan hiçbir şey göndermem. Ödeme, giriş, şifre ve kart her zaman sende; onları buraya da yazma. Bot engeli çıkarsa durup sana bırakırım. Bilgisayarın açık olmalı.",
].join("\n");

export async function cmdEl(args, ctx) {
  const raw = String(args ?? "").trim();
  const line = (/^form\s/i.test(raw) ? raw.replace(/\s*\n\s*/g, " | ") : raw).replace(/\s+/g, " ");
  if (/^form$/i.test(line)) return EL_HELP;
  if (!line || /^(?:yard[ıi]m|help)$/i.test(line)) return EL_HELP;
  if (line.length > 1000) return "Bu çok uzun. Bağlantının soru işaretinden sonraki kısmını silip yeniden dener misin?";
  if (!ctx.pc) return "Bilgisayar bağlantısı bu kurulumda yok.";
  const r = await ctx.pc.call("send", { is: "el", arg: line });
  if (!r.paired) return NOT_PAIRED;
  if (!r.online) return OFFLINE;
  return r.timeout ? "🖥 İşi bilgisayara ilettim ama henüz cevap gelmedi." : esc(r.reply ?? "");
}

const GUN = "bugün|yarın|pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|pazar|\\d{1,2}[./]\\d{1,2}(?:[./]\\d{4})?";
const SEHIR = "[a-zçğıöşü]{3,20}";
const YAKA = "(?: (?:avrupa|anadolu)(?:['’]?(?:ya|dan)| yakası(?:na|ndan)?)?)?";
const BILET = new RegExp(`^(?:(${GUN})(?: günü)? )?(${SEHIR}${YAKA})(?:['’][dt][ae]n)? (${SEHIR}${YAKA})(?:['’]y?[ae])? (?:(${GUN})(?: günü)? )?(?:için )?(?:en ucuz )?(otobüs|uçak)(?: bileti)? (?:bul|ara|bak|karşılaştır)$`);

// Açık cümle → /el satırı; emin olunmayan her şey null (planlayıcıya gider).
export function elRequest(text) {
  const raw = String(text ?? "").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  const link = /https?:\/\/\S+/i.exec(raw)?.[0];
  if (link) {
    const rest = raw.replace(link, " ").toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
    const m = /^(?:bu(?:nun)? )?(?:ürün(?:ün)? )?(?:fiyatı )?(\d[\d.,]*) ?(?:tl|lira)?(?:['’]?n[ıi]n|['’]?[ıi]n)? altına (?:düşünce|inince|düşerse|inerse) (?:bana )?haber ver$/.exec(rest);
    return m ? `takip ${link} ${m[1]}` : null;
  }
  const m = BILET.exec(raw.toLocaleLowerCase("tr"));
  if (!m || Boolean(m[1]) === Boolean(m[4])) return null;   // gün yoksa ya da iki kez geçiyorsa tahmin yok
  // Eki kesme işaretsiz şehir adını ("kayseriden") jarvis-el çözer: komutla yazılanda da aynı kural geçerli
  const yer = (s) => s.replace(/ yakası\S*$/, "").replace(/(anadolu|avrupa)['’]?(?:ya|dan)$/, "$1");
  return `bilet ${yer(m[2])} ${yer(m[3])} ${m[1] ?? m[4]} ${m[5]}`;
}
