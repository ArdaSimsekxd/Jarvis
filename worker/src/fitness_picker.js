import { dateKey, plain, trParts, trToMs, WEEKDAYS, WEEKDAY_KEYS } from "./logic.js";
import { withJournal } from "./islemler.js";
import { confirmMove, loadState, openSession, saveState, slotAt, slotLabel, syncSite, WINDOW_DAYS } from "./fitness.js";

const DAY = 86400000, MIN = 60000;
const changed = "Randevu listesi değişti veya seçim süresi doldu. Kartı yeniden aç.";
const unknown = "Sonucu doğrulayamadım. Tekrar denemeden önce sitedeki randevularını kontrol et.";

// Saatli ve tekrarlı komutları mevcut akışa bırak.
export function pickerIntent(text) {
  const s = plain(text).replace(/^jarvis[, ]+/, "").replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  if (s === "/fitness sec" || /^fitness randevu(su)?$/.test(s)) return { mode: "book" };
  if (s.startsWith("/") || /\d|\bher\b|\bhaftalik\b/.test(s)) return null;
  const named = WEEKDAY_KEYS.filter(k => s.split(/[^a-z]+/).includes(k));
  const day = named.length === 1 ? WEEKDAY_KEYS.indexOf(named[0]) : -1;
  const fitness = /\b(fitness|fitnes|spor salonu)\b/.test(s) || /\bspor\b.*randevu/.test(s);
  if (!fitness && (!named.length || !/randevu/.test(s))) return null;
  if (!fitness && /doktor|disci|hastane|kuafor|konsolosluk|banka/.test(s)) return null;
  const match = /\b(iptal (?:et|etmek istiyorum|eder misin|edecegim)|degistir(?:mek istiyorum|ir misin|ecegim)?|tasi|al(?:acagim|mak istiyorum|ir misin|icam)?|ayarla|sec(?:mek istiyorum)?)$/.exec(s);
  if (!match || (!fitness && !/^(iptal|degistir|tasi)/.test(match[1]))) return null;
  return { mode: match[1].startsWith("iptal") ? "cancel" : /^(degistir|tasi)/.test(match[1]) ? "move" : "book", day };
}

export function pickerPrompt({mode, day}) {
  const title = {book: "Randevu al", cancel: "İptal et", move: "Saati değiştir"}[mode];
  return "🏋️ Fitness · " + title + (day >= 0 ? " · " + WEEKDAYS[day] : "");
}

// Aynı anda açık iki panelden yalnız son kart bir kez işleme girebilir.
export async function pickerState(storage, body) {
  return storage.transaction(async tx => {
    const state = await tx.get("fitnessPicker");
    if (body.action === "finish") {
      if (state?.busy === body.token) await tx.delete("fitnessPicker");
      return {};
    }
    if (state?.busy && state.until > Date.now()) return { error: "Önceki işlem devam ediyor." };
    if (body.action === "open") {
      const token = crypto.randomUUID();
      await tx.put("fitnessPicker", { token, list: body.list, until: Date.now() + 600000 });
      return { token };
    }
    if (!state?.token || state.token !== body.token || state.until <= Date.now()) return { error: changed };
    await tx.put("fitnessPicker", { busy: body.token, until: Date.now() + 180000 });
    return { list: state.list };
  });
}

function dates(now) {
  const { y, m, d } = trParts(now);
  return Array.from({ length: WINDOW_DAYS + 1 }, (_, i) => {
    const ms = trToMs(y, m, d + i);
    const date = dateKey(ms), day = trParts(ms).wd;
    return { date, day, label: WEEKDAYS[day] + " " + date.slice(5).split("-").reverse().join(".") };
  });
}

async function read(session, now) {
  const rows = await session.list(now, now + (WINDOW_DAYS + 1) * DAY, true);
  return rows.filter(r => r.startMs > now && r.startMs <= now + WINDOW_DAYS * DAY);
}

function targets(body, list, now) {
  const { mode, picks } = body;
  if (!["book","move","cancel"].includes(mode) || !Array.isArray(picks) || !picks.length || picks.length > 3 ||
      (mode === "move" && picks.length !== 1) || (mode === "book" && picks.length + list.length > 3)) return null;
  const out = [];
  for (const p of picks) {
    if (!p || typeof p !== "object") return null;
    const old = mode !== "book" && Number.isInteger(p.index) ? list[p.index] : null;
    if (mode !== "book" && (!old || old.startMs <= now || out.some(x => x.old === old))) return null;
    if (mode === "cancel") { out.push({ old, slot: slotAt(old.startMs, old.endMs) }); continue; }
    if (!dates(now).some(x => x.date === p.date) || typeof p.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)) return null;
    const start = trToMs(...p.date.split("-").map(Number), ...p.time.split(":").map(Number));
    const end = start + (old ? old.endMs - old.startMs : 90 * MIN);
    if (start <= now || start > now + WINDOW_DAYS * DAY || dateKey(end) !== p.date ||
        (old && (dateKey(old.startMs) !== p.date || old.startMs === start || (end - start) % MIN)) ||
        out.some(x => x.slot.date === p.date) || list.some(x => x !== old && dateKey(x.startMs) === p.date)) return null;
    out.push({ old, slot: slotAt(start, end) });
  }
  return out;
}

async function submit(ctx, mode, list, selected) {
  if (mode === "move") {
    const [{ old, slot }] = selected;
    return { lines: [await confirmMove({ old, target: slot, expires: ctx.now + 60000 }, ctx)] };
  }
  const session = await openSession(ctx.booked);
  try {
    const fresh = await read(session, ctx.now);
    if (fresh.length !== list.length || fresh.some((x,i) => x.ref !== list[i].ref || x.startMs !== list[i].startMs || x.endMs !== list[i].endMs)) return { error: changed };
    const state = await loadState(ctx.kv, true);
    if (mode === "book" && state.accessoryId == null) state.accessoryId = await session.accessoryId();
    const results = [];
    for (const { old, slot } of selected) {
      try {
        results.push(old ? { removed: await session.remove(old.ref) } : await session.create(slot, state.accessoryId));
      } catch (e) {
        results.push({ rejected: e.kind === "rejected" });
      }
    }
    const verified = await syncSite(ctx, state, session, { strict: true });
    const lines = selected.map(({ old, slot }, i) => {
      const r = results[i];
      const same = verified && state.site.list.find(x => x.startMs === slot.startMs && x.endMs === slot.endMs);
      let status = "unknown", message = unknown;
      if (old) {
        if (verified && (same || state.site.list.some(x => x.ref === old.ref))) {
          status = "failed"; message = "Sitede hâlâ görünüyor.";
        } else if (verified && r.removed) {
          state.slots[slot.key] = { skip: true };
          state.rules = state.rules.filter(rule => rule.date !== slot.date || rule.start !== slot.start);
          status = "ok"; message = "İptal edildi.";
        }
      } else if (r.ref && same && same.ref === r.ref) {
        state.slots[slot.key] = { ref: r.ref };
        status = r.pending ? "pending" : "ok";
        message = r.pending ? "Site onayı bekleniyor." : "Sitede doğrulandı.";
      } else if (verified && !same && r.rejected) {
        status = "rejected"; message = "Site kabul etmedi.";
      }
      ctx.record(mode, status, slot.startMs);
      return slotLabel(slot) + " · " + message;
    });
    delete state.lastCancel;
    try { await saveState(ctx.kv, state); } catch { lines.push("Jarvis kaydı güncellenemedi. Siteyi kontrol et."); }
    return { lines };
  } finally { await session.close(); }
}

export async function fitnessPicker(ctx, body) {
  if (!ctx.booked || !ctx.pc) return { error: "Fitness bağlantısı kurulmamış." };
  const call = data => ctx.pc.call("fitnessPicker", data);
  if (body?.action === "open") {
    let session;
    try {
      session = await openSession(ctx.booked);
      const list = await read(session, ctx.now);
      const key = await call({ action: "open", list });
      if (!key?.token) return { error: key?.error || changed };
      return { token: key.token, days: dates(ctx.now), now: ctx.now, until: ctx.now + WINDOW_DAYS * DAY,
        bookings: list.map(r => {
          const slot = slotAt(r.startMs, r.endMs);
          return { date: slot.date, time: slot.start, label: slotLabel(slot), minutes: (r.endMs - r.startMs) / MIN };
        }) };
    } catch { return { error: "Sitedeki listeyi okuyamadım. Randevularına dokunmadım." }; }
    finally { await session?.close(); }
  }
  if (body?.action !== "confirm" || typeof body.token !== "string") return { error: changed };
  const snapshot = await call({ action: "take", token: body.token });
  if (!snapshot?.list) return { error: snapshot?.error || changed };
  try {
    const selected = targets(body, snapshot.list, ctx.now);
    if (!selected) return { error: "Seçim geçersiz. En fazla üç randevu ve her gün için tek seans seç." };
    return await withJournal(ctx, tracked => submit(tracked, body.mode, snapshot.list, selected));
  } catch { return { error: unknown }; }
  finally { await call({ action: "finish", token: body.token }).catch(() => {}); }
}
