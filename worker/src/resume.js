// Tüm cihazlar tek bir açık adımı paylaşır. Bilgisayarın çevrimiçi olması gerekmez.
import { esc, plain } from "./logic.js";

export const RESUME_KEY = "resume";
const usage = "Hangi adımla devam edeceksin? “Sonraki adımım raporun sonuç bölümünü yazmak” diyebilirsin.";
const unavailable = "Kaldığın yeri doğrulayamadım. Biraz sonra /devam ile kontrol et.";

export async function changeResume(storage, body) {
  const { action, expected, text } = body ?? {};
  if (action === "get") return { item: (await storage.get(RESUME_KEY)) ?? null };
  const value = typeof text === "string" ? text.trim().replace(/\s+/g, " ") : "";
  if (!["save", "done"].includes(action) || (action === "save" && (!value || Array.from(value).length > 300))) {
    return { error: "Sonraki adımı 1–300 karakterle yaz." };
  }
  return storage.transaction(async tx => {
    const current = (await tx.get(RESUME_KEY)) ?? null;
    if (expected !== (current?.id ?? null)) return { conflict: true, item: current, error: "Kayıt değişti. Son halini kontrol et." };
    if (action === "done") {
      if (!current) return { error: "Açık bir adım yok." };
      await tx.delete(RESUME_KEY);
      return { item: null };
    }
    const item = { id: crypto.randomUUID(), text: value };
    await tx.put(RESUME_KEY, item);
    return { item };
  });
}

export function resumeRequest(text) {
  const raw = String(text ?? "").trim().replace(/\s+/g, " ");
  const q = plain(raw);
  if (/^(?:nerede kalmi(?:stim|stik)|kaldigim yer(?:i goster)?|kaldigim yerden devam edelim)[?.!]*$/.test(q)) return "";
  if (/^kaldigim (?:is|adim) (?:bitti|tamamlandi)[.!]*$/.test(q)) return "bitti";
  if (/^burada birakiyorum(?:[., ]+yarin devam (?:ederiz|edelim))?[.!]*$/.test(q)) return "kaydet";
  if (q.endsWith("?")) return null;
  const m = /^(?:burada birakiyorum\s*[:–-]\s*|sonraki adimim(?:\s*[:–-]\s*| ))/.exec(q);
  if (m) return "kaydet " + raw.slice(m[0].length);
  return null;
}

export async function cmdResume(args, ctx) {
  const raw = String(args ?? "").trim().replace(/\s+/g, " ");
  const q = plain(raw);
  const done = ["bitti", "tamamlandi"].includes(q);
  const update = q.startsWith("guncelle ");
  if (q && !done && !update && !q.startsWith("kaydet ")) return usage;
  if (!ctx.pc) return unavailable;
  try {
    const found = await ctx.pc.call("resume", { action: "get" });
    if (!found || !Object.hasOwn(found, "item")) return unavailable;
    const item = found.item;
    if (!q) return item ? "📍 <b>Kaldığın yer</b>\n" + esc(item.text) + "\nBitince /devam bitti yaz." : "Kayıtlı bir adım yok. " + usage;
    if (done && !item) return "Tamamlanacak açık bir adım yok.";
    if (item && !done && !update) return "Zaten bir adım var · " + esc(item.text) + "\nDeğiştirmek için <code>/devam güncelle yeni adım</code> yaz.";
    const result = await ctx.pc.call("resume", {
      action: done ? "done" : "save", expected: item?.id ?? null, text: done ? "" : raw.slice(raw.indexOf(" ") + 1),
    });
    if (result?.error) return result.conflict ? "Kayıt değişti. Önce /devam ile kontrol et." : esc(result.error);
    if (done && result?.item === null) return "✅ Kaldığın işi tamamladın. Bu adımı artık önermeyeceğim.";
    if (!done && result?.item?.text) return "📍 Sonraki adımı kaydettim · " + esc(result.item.text);
  } catch { /* Kayıt içeriğini günlüğe yazma. */ }
  return unavailable;
}
