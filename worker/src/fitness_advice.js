// Öneri üretmek randevu değiştirmez ve bekleyen onayı değiştirmez.
import { INISIYATIF_KEY, dateKey, esc, fmtDateTime, isQuiet, lessonsFor, trParts, trToMs } from "./logic.js";

const MIN = 60000;
const DAY = 1440 * MIN;
const GAP = 15 * MIN;
const SENT = "fit:advice";
const two = n => String(n).padStart(2, "0");
const clock = ms => {
  const p = trParts(ms);
  return two(p.hh) + ":" + two(p.mm);
};
const overlap = (a, b, gap = 0) => a.startMs < b.endMs + gap && b.startMs < a.endMs + gap;

export function alternatives(slot, lessons, reminders, now) {
  const duration = slot.endMs - slot.startMs;
  if (duration <= 0 || duration % MIN) return [];
  const { y, m, d } = trParts(slot.startMs);
  const day = trToMs(y, m, d);
  const options = [];
  for (let t = day + 8 * 60 * MIN; t + duration <= day + 22 * 60 * MIN; t += GAP) {
    const candidate = { startMs: t, endMs: t + duration };
    // Eski seans salon sorgusunda kendi kendini dolu göstermesin.
    if (t < now + 30 * MIN || overlap(candidate, slot)) continue;
    if (lessons.some(l => overlap(candidate, l, GAP))) continue;
    if (reminders.some(r => r.at >= t && r.at < candidate.endMs)) continue;
    options.push({ ...candidate, date: dateKey(day), start: clock(t), end: clock(candidate.endMs) });
  }
  // Önce her iki yöndeki en yakın aralığa bak.
  const before = options.filter(c => c.startMs < slot.startMs).reverse();
  const after = options.filter(c => c.startMs > slot.startMs);
  return [before[0], after[0]].filter(Boolean).sort((a, b) =>
    Math.abs(a.startMs - slot.startMs) - Math.abs(b.startMs - slot.startMs));
}

export async function fitnessAdvice(ctx, list, session, automatic = false) {
  if (automatic && isQuiet(ctx.now)) return null;
  if (!Object.keys(ctx.schedule ?? {}).length) return automatic ? null : { text: "Ders programı kayıtlı değil. Çakışmaları kontrol edemiyorum." };
  const days = automatic ? 2 : 7;
  const conflicts = [];
  for (const slot of list) {
    if (slot.startMs <= ctx.now || slot.startMs > ctx.now + days * DAY || slot.estimated) continue;
    const lessons = lessonsFor(ctx.schedule, slot.startMs);
    const matches = lessons.filter(l => overlap(slot, l));
    if (matches.length) conflicts.push({ slot, lessons, matches });
  }
  if (!conflicts.length) return automatic ? null : { text: "Önümüzdeki 7 gün için kayıtlı derslerle çakışan fitness seansı görünmüyor." };

  let sent = {};
  if (automatic) {
    const prefs = JSON.parse(await ctx.kv.get(INISIYATIF_KEY) ?? "null");
    if (prefs?.off) return null;
    const stored = JSON.parse(await ctx.kv.get(SENT) ?? "{}");
    sent = Object.fromEntries(Object.entries(stored).filter(([, until]) => until > ctx.now));
  }
  for (const { slot, lessons, matches } of conflicts) {
    const id = slot.startMs + "-" + slot.endMs;
    if (sent[id]) continue;
    const lines = [
      "⚠️ <b>Fitness ve ders çakışıyor</b>",
      fmtDateTime(slot.startMs) + "–" + clock(slot.endMs) + " · Fitness",
      ...matches.map(l => l.start + "–" + l.end + " · " + esc(l.code)),
    ];
    const sameDay = list.filter(s => dateKey(s.startMs) === dateKey(slot.startMs));
    if (sameDay.length !== 1) {
      lines.push("Aynı gün birden fazla seans var. Saatleri /fitness ile kontrol et.");
    } else {
      const reminders = await Promise.resolve().then(() => ctx.reminders?.pending?.()).catch(() => null);
      const candidates = alternatives(slot, lessons, reminders ?? [], ctx.now);
      const checked = await Promise.all(candidates.map(async c => ({
        ...c, free: await session.available(c).catch(() => null),
      })));
      const options = checked.filter(c => c.free !== false);
      if (options.length) {
        lines.push("", "Derslere 15 dakika pay bırakan seçenekler");
        const p = trParts(slot.startMs);
        for (const c of options) {
          const status = c.free === true ? "salon takviminde açık" : "salon uygunluğu doğrulanamadı";
          lines.push(`${c.start}–${c.end} · ${status}`, `<code>/fitness taşı ${two(p.d)}.${two(p.m)}.${p.y} ${c.start}</code>`);
        }
        if (!reminders) lines.push("Hatırlatmalar kontrol edilemedi.");
        lines.push("Kontenjanı site belirler. Değişikliği incelemek için seçtiğin komutu gönder. Son adımda onay isteyeceğim.");
      } else {
        lines.push("Kontrol ettiğim aralıklarda alternatif bulamadım.");
      }
    }
    lines.push("Randevunu değiştirmedim.");
    return { text: lines.join("\n"), sent: { ...sent, [id]: slot.startMs } };
  }
  return null;
}

export async function sendAdvice(ctx, advice) {
  if (advice && await ctx.send(advice.text) === true) {
    await ctx.kv.put(SENT, JSON.stringify(advice.sent), { expirationTtl: 3 * 86400 });
  }
}
