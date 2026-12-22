// Kişisel hedefler yalnızca açık seçimle etkinleşir. Hafta Türkiye'de pazartesi başlar.
import { dateKey, esc, plain, trParts, trToMs } from "./logic.js";

const KEY = "weeklyGoal";
const usage = "Örnek · /hedef kaydet Cüzdan yap | Kalıbı çiz\nAlışkanlık için /hedef günlük 70 sayfa oku | 10 sayfa oku";
const unavailable = "Hedef kaydını doğrulayamadım. /hedef ile tekrar kontrol et.";

// Haftanın pazartesisi; back: kaç hafta önce
function week(now, back = 0) {
  const { y, m, d, wd } = trParts(now);
  return dateKey(trToMs(y, m, d - (wd + 6) % 7 - 7 * back));
}

export async function changeGoal(storage, body) {
  const { action, now, title, step, daily, expected } = body ?? {};
  if (!Number.isFinite(now)) return { error: unavailable };
  const start = week(now), today = dateKey(now);
  const current = async tx => {
    const item = await tx.get(KEY);
    return item?.week === start ? item : null;
  };
  if (action === "get") {
    // Kayıt tek: hafta dönünce yalnız bir önceki haftanınki "previous" olarak okunur (kapatılan silinmiştir, daha eskisi yok
    // sayılır). Yeni hafta için hiçbir şey kendiliğinden kurulmaz.
    const raw = await storage.get(KEY);
    return { item: raw?.week === start ? raw : null, previous: raw?.week === week(now, 1) ? raw : null };
  }
  return storage.transaction(async tx => {
    const item = await current(tx);
    if ((item?.id ?? null) !== expected) return { error: "Hedef değişti. /hedef ile son halini kontrol et." };
    if (action === "save") {
      if (item) return { error: "Bu hafta zaten bir hedefin var. Değiştirmek için önce /hedef kapat yaz." };
      if (![title, step].every(s => typeof s === "string" && s.trim() && Array.from(s).length <= 100)) {
        return { error: "Hedefi ve adımı ayrı ayrı 1–100 karakterle yaz." };
      }
      const next = { id: crypto.randomUUID(), week: start, title, step, daily: daily === true, days: [] };
      await tx.put(KEY, next);
      return { item: next };
    }
    if (!item) return { error: "Bu hafta seçilmiş bir hedef yok." };
    if (action === "close") {
      await tx.delete(KEY);
      return { item: null };
    }
    if (action !== "done") return { error: "Geçersiz hedef işlemi." };
    if (goalDone(item, now)) return { item };
    const next = { ...item, id: crypto.randomUUID(), days: [...item.days, today] };
    await tx.put(KEY, next);
    return { item: next };
  });
}

export function goalDone(item, now) {
  return item.daily ? item.days.includes(dateKey(now)) : item.days.length > 0;
}

export function goalRequest(text) {
  const raw = String(text ?? "").trim().replace(/\s+/g, " ");
  const q = plain(raw);
  if (/^(?:bu haftaki hedefim ne|haftalik hedefimi goster)[?.!]*$/.test(q)) return "";
  if (/^hedef adimimi tamamladim[.!]*$/.test(q)) return "bitti";
  if (q.endsWith("?") || raw.length > 300) return null;
  const m = /^(haftalik hedefim[ :]+)(.+?)[ ,.:]+(ilk adimim|her gun)[ :]+(.+)$/.exec(q);
  if (!m) return null;
  return (m[3] === "her gun" ? "günlük " : "kaydet ") + raw.slice(m[1].length, m[1].length + m[2].length) + " | " + raw.slice(-m[4].length);
}

async function readGoal(ctx) {
  const result = await ctx.pc.call("goal", { action: "get", now: ctx.now });
  if (!result || result.error || !Object.hasOwn(result, "item")) throw new Error(unavailable);
  return result;
}

export const getGoal = async (ctx) => (await readGoal(ctx)).item;

// Bu hafta hedef yokken geçen haftanınki: ilerlemesi ve aynı hedefle devam etmenin açık komutu
function previousLines(p) {
  const progress = p.daily ? `${p.days.length} gün tamamlandı` : p.days.length ? "ilk adım tamamlandı" : "ilk adım tamamlanmadı";
  return [`Geçen haftanın hedefi · ${esc(p.title)} · ${p.daily ? "her gün" : "ilk adım"} ${esc(p.step)} (${progress}).`,
    `Aynı hedefle devam: <code>/hedef ${p.daily ? "günlük" : "kaydet"} ${esc(p.title)} | ${esc(p.step)}</code>`];
}

export async function cmdGoal(args, ctx) {
  const raw = String(args ?? "").trim().replace(/\s+/g, " ");
  const q = plain(raw);
  const save = /^(kaydet|gunluk) /.test(q);
  if (!save && !["", "bitti", "kapat"].includes(q)) return usage;
  const fields = raw.slice(raw.indexOf(" ") + 1).split("|").map(s => s.trim());
  if (save && (fields.length !== 2 || fields.some(s => !s))) return usage;
  try {
    const read = await readGoal(ctx);
    let item = read.item;
    if (q) {
      const action = save ? "save" : q === "bitti" ? "done" : "close";
      const result = await ctx.pc.call("goal", {
        action, now: ctx.now, expected: item?.id ?? null,
        ...(save ? { title: fields[0], step: fields[1], daily: q.startsWith("gunluk ") } : {}),
      });
      if (result?.error) return esc(result.error);
      if (action === "close") return result?.item === null ? "Haftalık hedefi kapattım." : unavailable;
      item = result?.item;
      if (!item || (action === "done" && !goalDone(item, ctx.now))) return unavailable;
    }
    if (!item) return ["Bu hafta seçilmiş bir hedef yok.", ...(read.previous && !q ? previousLines(read.previous) : [usage])].join("\n");
    const done = goalDone(item, ctx.now);
    const status = done ? (item.daily ? "✅ Bugünkü adım tamamlandı." : "✅ İlk adım tamamlandı.") : "Tamamlayınca /hedef bitti yaz.";
    return ["🎯 Bu hafta · " + esc(item.title), (item.daily ? "Her gün" : "İlk adım") + " · " + esc(item.step),
      item.daily ? "Bu hafta tamamlanan gün sayısı · " + item.days.length : "", status, "Hedefi kaldırmak için /hedef kapat."].filter(Boolean).join("\n");
  } catch {
    return unavailable;
  }
}
