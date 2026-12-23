// Jarvis'in eli (/el): fiyat takibi ve karşılaştırmalı arama. İşi bilgisayardaki ayrı proje (jarvis-el) yapar; burası
// yalnız satırı PC ajanına iletir. Sonuç, bitince ajandan /pc/haber ile gelir. Form gönderme buradan bilerek yok.
import { esc } from "./logic.js";
import { NOT_PAIRED, OFFLINE } from "./pc.js";

export const EL_HELP = [
  "🦾 <b>Jarvis'in eli</b>",
  "<code>/el takip https://… 1500</code>: fiyat 1.500 TL altına inince ekran görüntüsüyle haber veririm",
  "<code>/el liste</code> · <code>/el kontrol 2</code> · <code>/el devam 2</code> · <code>/el sil 2</code>",
  "<code>/el ara kablosuz kulaklık</code>: üç seçenek ve bağlantı",
  "<code>/el bilet kayseri istanbul cuma otobüs</code> (ya da uçak)",
  "",
  "Yalnızca okurum: satın almam, göndermem. Bot engeli çıkarsa durup sana bırakırım. Bilgisayarın açık olmalı.",
].join("\n");

export async function cmdEl(args, ctx) {
  const line = String(args ?? "").replace(/\s+/g, " ").trim();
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
const BILET = new RegExp(`^(?:(${GUN})(?: günü)? )?(${SEHIR})(?:['’][dt][ae]n)? (${SEHIR})(?:['’]y?[ae])? (?:(${GUN})(?: günü)? )?(?:için )?(?:en ucuz )?(otobüs|uçak)(?: bileti)? (?:bul|ara|bak|karşılaştır)$`);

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
  return `bilet ${m[2]} ${m[3]} ${m[1] ?? m[4]} ${m[5]}`;
}
