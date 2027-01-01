// "Hep izin ver": bazı küçük onayların bir daha sorulmaması. Yalnız aşağıdaki iki iş seçilebilir; ikisi de sadece hatırlatma
// kurar ve geri alınabilir. Silme, gönderme, bilgisayar, para ve okunan yazıya göre seçilen işler (ajan döngüsü) hep sorulur.
import { esc, plain } from "./logic.js";

export const IZIN_KEY = "izin";   // { tarih?: true, adim?: true }
export const IZINLER = {
  tarih: "Mail ve duyurularda bulduğum tarihlere hatırlatma kurmak",
  adim: "Günüm'deki görev adımına hatırlatma kurmak",
};

async function load(kv) {
  try { return JSON.parse((await kv.get(IZIN_KEY)) ?? "null") ?? {}; } catch { return {}; }
}
export const izinli = async (kv, tur) => (await load(kv))[tur] === true;   // okunamazsa sorulur

export async function izinVer(kv, tur) {
  await kv.put(IZIN_KEY, JSON.stringify({ ...(await load(kv)), [tur]: true }));
  return `\n\n🔓 Bunu artık sormadan yapacağım: ${esc(IZINLER[tur])}. Geri almak için: <code>/izin kaldir ${tur}</code>`;
}

export const HEP = /^(?:evet,? )?(?:buna )?(?:hep|her zaman|surekli) (?:izin ver|izin veriyorum|yap|kur|evet)$/;
export function izinTuru(pending) {
  if (!/^hatirlat /.test(pending?.args ?? "")) return null;
  return pending.command === "tarihler" ? "tarih" : pending.command === "gorev" ? "adim" : null;
}

export async function cmdIzin(args, ctx) {
  const [verb, tur] = plain(args).trim().split(/\s+/);
  if (["kaldir", "sil", "kapat"].includes(verb)) {
    if (!Object.hasOwn(IZINLER, tur ?? "")) return `Hangi izin? <code>/izin kaldir tarih</code> ya da <code>/izin kaldir adim</code>`;
    const { [tur]: _, ...rest } = await load(ctx.kv);
    await ctx.kv.put(IZIN_KEY, JSON.stringify(rest));
    return `🔒 Bunu yeniden soracağım: ${esc(IZINLER[tur])}.`;
  }
  const s = await load(ctx.kv);
  return ["🔐 <b>Sürekli izinler</b>", ...Object.entries(IZINLER).map(([k, ad]) => `${s[k] === true ? "🔓 sormadan" : "🔒 soruyorum"}: ${esc(ad)} (<code>${k}</code>)`),
    "", "Vermek için ilgili soruya <b>hep izin ver</b> yaz. Silme, gönderme, bilgisayar ve para işleri hep sorulur."].join("\n");
}
