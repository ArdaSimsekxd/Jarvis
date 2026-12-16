// Nemlendirici hatırlatması: her gün 09:00 ve 23:00'te. Salı ve cuma akşamı "1", çarşamba akşamı "2" de eklenir.
// Sabit bir program; komutu ya da panel bölümü yok. Zamanlayıcı 2 dakikada bir çağırır, KV işaretiyle her tur günde bir kez gider.
import { dateKey, trParts } from "./logic.js";

export const NEM_KEY = "nem:son";                 // en son gönderilen tur: "2026-12-16:23"
export const NEM_HOURS = [9, 23];
const EXTRA = { 2: "1", 3: "2", 5: "1" };          // haftanın günü (0 = pazar) → akşama eklenen hatırlatma

export function nemMessage(now) {
  const { hh, wd } = trParts(now);
  const extra = hh === 23 && EXTRA[wd];
  return "🧴 Nemlendirici zamanı" + (extra ? ` + <b>${extra}</b>` : "");
}

export async function sendNem(ctx) {
  const hh = trParts(ctx.now).hh;
  if (!NEM_HOURS.includes(hh)) return false;
  const mark = `${dateKey(ctx.now)}:${hh}`;
  if ((await ctx.kv.get(NEM_KEY)) === mark) return false;
  if ((await ctx.send(nemMessage(ctx.now))) === false) return false;   // panele yazılamadıysa sonraki turda yeniden dener
  await ctx.kv.put(NEM_KEY, mark, { expirationTtl: 2 * 24 * 60 * 60 });
  return true;
}
