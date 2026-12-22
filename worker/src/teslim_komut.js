// /teslim: akıllı teslim ayarı ve son 7 günün sayıları. Ayar PcHub'da durur (KV'ye yazılmaz); panel aynı işi kullanır.
import { dateKey, esc, plain } from "./logic.js";
import { muted, muteToday } from "./rehber.js";
import { BUTCE_MAX } from "./teslim.js";

export const TESLIM_HELP = [
  "<code>/teslim</code> — telefon bildirimlerinin ayarı ve son 7 gün",
  "<code>/teslim derste ac|kapat</code> — ders sırasında bildirimleri ders bitene kadar beklet",
  `<code>/teslim sinir 15</code> — günde en fazla bu kadar bildirim (0: sınırsız, en çok ${BUTCE_MAX}); hatırlatma, çıkış ve deprem sayılmaz`,
  "<code>/teslim bugun</code> — bugün rahatsız etme: yalnız önemli bildirimler telefona gelir",
  "<code>/teslim kapat|ac</code> — akıllı teslimi kapat (her bildirim hemen gelir) ya da aç",
].join("\n");

const onOff = (v) => (v ? "açık" : "kapalı");

export function teslimText(r, mute = false) {
  const a = r.ayar;
  return [
    "📨 <b>Telefon bildirimleri</b>",
    `Akıllı teslim: ${onOff(a.acik)}`,
    `Derste bekletme: ${onOff(a.derste)}`,
    `Günlük sınır: ${a.butce ? `${a.butce} (bugün ${r.bugun} gitti)` : "yok"}`,
    ...(mute ? ["Bugün rahatsız etme: açık"] : []),
    ...(r.bekleyen ? [`Bekleyen: ${r.bekleyen}`] : []),
    "",
    "<b>Son 7 gün</b>",
    esc(r.sayac),
  ].join("\n");
}

// Komut sözcüğü → ayar değişikliği (null: tanınmadı)
export function teslimSet(args) {
  const w = plain(args).split(/\s+/).filter(Boolean);
  const on = (x) => (/^(ac|acik|evet)$/.test(x) ? true : /^(kapat|kapali|hayir)$/.test(x) ? false : null);
  if (w.length === 1 && on(w[0]) !== null) return { acik: on(w[0]) };
  if (w.length === 2 && /^ders(te)?$/.test(w[0]) && on(w[1]) !== null) return { derste: on(w[1]) };
  if (w.length === 2 && /^(sinir|butce)$/.test(w[0]) && /^\d{1,2}$/.test(w[1]) && Number(w[1]) <= BUTCE_MAX) return { butce: Number(w[1]) };
  return null;
}

export async function cmdTeslim(args, ctx) {
  if (!ctx.pc) return "Telefon bildirimleri kurulu değil.";
  const word = plain(args).trim();
  if (/^bugun\b/.test(word)) return muteToday(ctx);
  const set = word ? teslimSet(word) : null;
  if (word && !set) return TESLIM_HELP;
  try {
    const [r, mute] = await Promise.all([
      ctx.pc.call("teslimayar", { gun: dateKey(ctx.now), ...(set ? { set } : {}) }),
      muted(ctx).catch(() => false),
    ]);
    if (!r?.ayar) throw new Error("cevap yok");
    return (set ? "Tamam.\n\n" : "") + teslimText(r, mute);
  } catch {
    return "Bildirim ayarına şu an ulaşamadım. Biraz sonra yeniden dener misin?";
  }
}
