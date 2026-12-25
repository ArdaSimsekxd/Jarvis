// Onay bekleyen işler: evet/hayır cevabı (resolvePending), silinecek hatırlatma, not ve fitness isteğinin bulunması.
// brain.js'ten taşındı; brain.js dışa aktarımlarını aynen sürdürür. Bu dosya brain.js'i içe almaz.
import { HISTORY_KEY, PENDING_TTL, MAX_ACTIONS } from "./beyin_sabit.js";
import { dayArg, clock } from "./beyin_adimlar.js";
import { readJson, remember } from "./beyin_gecmis.js";
import { PENDING_KEY, WEEKDAYS, dateKey, esc, fmtDateTime, listNumber, plain, trParts } from "./logic.js";
import { confirmMove, cancelDays, loadState } from "./fitness.js";
import { loadMemory, matchNotes, noteData, noteLine } from "./memory.js";
import { dropPlan } from "./gorev.js";
import { partialAnswer } from "./gorev_dil.js";
import { HEP, izinTuru, izinVer } from "./izin.js";

export const cancelQuestion = /^(?:iptal ettin mi|iptal edildi mi|iptal oldu mu|iptal ettin mi acaba)[.!?]*$/;
export const cancelHelp = "İptal işlemi başlatmadım. Günleri açıkça yazar mısın? Örneğin “Pazartesi ve salı fitness randevularımı iptal et”.";

// Günleri modelin tek bir tarihe indirmesine izin verme. Onayda tarihleri sabitle.
export function fitnessCancellation(text, now) {
  const s = text.replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(/^lutfen /, "");
  if (!/\b(?:fitness|spor salonu)\b/.test(s) || !/\biptal\b/.test(s)) return null;
  const match = /^(.+?) (?:fitness(?:['’]i)?|spor salonu)(?: (?:randevu|rezervasyon)\w*)? iptal (?:et|eder misin|edebilir misin)(?: lutfen)?$/.exec(s);
  if (!match) return { error: cancelHelp };
  const input = match[1].replace(/\bgun(?:u|ku|undeki|lerini|unu)\b|\bolan\b/g, " ")
    .replace(/\s+/g, " ").trim();
  const days = cancelDays(input, now);
  if (!days || days.some(day => dateKey(day) < dateKey(now))) return { error: cancelHelp };
  return {
    command: "fitness", args: "iptal " + days.map(dayArg).join(" "),
    label: days.map(day => WEEKDAYS[trParts(day).wd] + " " + dayArg(day) + " fitness randevusunu iptal et").join("\n")
      + "\nSeçilen günlerdeki tüm fitness randevuları ve bekleyen istekler kapsamda.",
  };
}

// Tarihi ilk mesajda sabitle. Gece yarısı geçse de "yarın" yeniden hesaplanmaz.
async function completeTime(message, ctx, run, draft) {
  const text = plain(message).replace(/[.!]+$/, "");
  const match = /^(?:saat )?(\d{1,2}[:.]\d{2})(?:['’]?(?:da|de|ta|te))?(?: olsun)?$/.exec(text);
  const expired = ctx.now >= draft.until;
  const time = match && clock(match[1]);
  if (match && !expired && !time) return "Geçerli bir saat yaz, örneğin 18:30. Henüz hatırlatma kurmadım.";
  await ctx.kv.delete(PENDING_KEY);
  if (/^(?:hayir|iptal|vazgectim|vazgec|bosver)$/.test(text)) return "Tamam, hatırlatma kurmadım.";
  if (!match) return null;
  if (expired) return "Saat bekleyen isteğin süresi doldu. Hatırlatmayı günü ve saatiyle yeniden yazar mısın?";
  const args = (draft.date ? draft.date + " " : "") + time + " " + draft.note;
  try {
    const result = await run({ command: "hatirlat", args });
    const history = await readJson(ctx.kv, HISTORY_KEY);
    await remember(ctx, Array.isArray(history) ? history : [], message, result);
    return result;
  } catch {
    return "Hatırlatmanın kaydını doğrulayamadım. Tekrar denemeden önce /hatirlatmalar ile kontrol et.";
  }
}

// Onay bekleyen bir iş varsa ve mesaj "evet"/"hayır" ise sonucu döndürür; yoksa null (mesaj normal işlenir).
export async function resolvePending(message, ctx, run, moveOnly = false) {
  const pending = await readJson(ctx.kv, PENDING_KEY);
  if (moveOnly && !pending?.move && !pending?.yoklama && !pending?.odeme && !pending?.gorev && !pending?.gorev_takip && !pending?.reminder && pending?.command !== "yedek" && pending?.command !== "gorev" && pending?.command !== "kumanda" && pending?.command !== "cevre") return null;   // AI yokken de: randevu taşıma, yoklama, ödeme, görev planı ve adım hatırlatması, tek hatırlatma silme (/sil), kişi kaydı ve yedek onayı
  if (!pending) return null;
  if (pending.timeDraft) return completeTime(message, ctx, run, pending.timeDraft);
  await ctx.kv.delete(PENDING_KEY);   // başka bir şey yazıldıysa da bekleyen iş düşer
  if (pending.yoklama) {
    // Ders sonu sorusu: "hayır" devamsızlık yazar (sorunun gününe), "evet" yazmaz, "sorma" yoklamayı kapatır
    const s = plain(message).replace(/[.!?]+$/, "").trim();
    const { code, day } = pending.yoklama;
    if (/^(?:hayir|girmedim|gitmedim|katilmadim)$/.test(s)) return run({ command: "devamsizlik", args: `${code} ${day}` });
    if (/^(?:evet|girdim|gittim|katildim)$/.test(s)) return "Tamam, devamsızlık yazmadım.";
    if (/^(?:sorma|bir daha sorma|artik sorma)$/.test(s)) return run({ command: "devamsizlik", args: "yoklama kapat" });
    return null;
  }
  if (pending.odeme) {
    // Düzenli ödeme sorusu: "ödedim" sorunun ayına işaretler ve harcamaya yazar (gece yarısından sonra da), "hayır" yazmaz
    const s = plain(message).replace(/[.!?]+$/, "").trim();
    const { id, ay } = pending.odeme;
    if (/^(?:odedim|evet|odendi|evet odedim)$/.test(s)) return run({ command: "odeme", args: `odedim ${id} ${ay}` });
    if (/^(?:hayir|odemedim|henuz odemedim|daha odemedim|hayir odemedim)$/.test(s)) return "Tamam, ödenmedi olarak kaldı; ödeyince <b>/odeme odedim</b> yazabilirsin.";
    return null;
  }
  if (pending.gorev_takip) {
    // Akşam görev sorusu: "evet" bugünkü adımları bitti işaretler, "hayır" boş vakte kaydırır (yapay zekâsız da)
    const s = plain(message).replace(/[.!?]+$/, "").trim();
    const refs = (pending.gorev_takip.refs ?? []).filter((r) => Array.isArray(r) && r.every(Number.isInteger));
    const each = async (verb) => {   // sırayla: hepsi aynı görev kaydını yazar
      const out = [];
      for (const [id, n] of refs) out.push(await run({ command: "gorev", args: `${verb} ${id} ${n}` }));
      return out.join("\n\n");
    };
    if (/^(?:evet|bitirdim|bitti|hepsi bitti|tamam)$/.test(s)) return each("tamam");
    if (/^(?:hayir|bitirmedim|bitmedi|kaydir|ertele)$/.test(s)) return each("kaydir");
    // Kısmi cevap: "1 ve 3 bitti", "sadece 2'yi kaydır": yalnız o adımlar; ötekilere dokunulmaz
    const part = partialAnswer(s, refs.length);
    if (part) {
      const out = [];
      for (const i of part.picks) out.push(await run({ command: "gorev", args: `${part.verb} ${refs[i - 1][0]} ${refs[i - 1][1]}` }));
      return out.join("\n\n");
    }
    return null;
  }
  if (pending.gorev) {
    // Görev planı önerisi: "evet" kaydeder (görev arada değiştiyse komut kaydetmez), "hayır" öneriyi siler
    const s = plain(message).replace(/[.!?]+$/, "").trim();
    const id = Number(pending.gorev.id);
    if (/^(?:evet|onayla|onayliyorum|kaydet|olur|tamam)(?: lutfen)?$/.test(s)) return run({ command: "gorev", args: `planla ${id} onayla` });
    if (/^(?:hayir|vazgec|vazgectim|iptal|kaydetme)$/.test(s)) return dropPlan(ctx.kv, id);
    return null;
  }
  if (pending.move) {
    const s = plain(message).replace(/[.!?]+$/, "");
    if (/^(?:evet|onayla|onayliyorum)(?: lutfen)?$/.test(s)) return confirmMove(pending.move, ctx);
    if (/^(?:hayir|vazgec|vazgectim|iptal|evet|tamam|olur|onayla|onayliyorum)\b/.test(s)) return "Randevunu değiştirmedim.";
    return null;
  }
  if (pending.command === "fitness" && /^iptal /.test(pending.args)) {
    const s = plain(message).replace(/[.!?]+$/, "");
    if (cancelQuestion.test(s)) return "Henüz iptal etmedim. Onay bekliyorum.\n" + await askConfirm(ctx, pending);
    if (/^(?:evet|onay|onayla|onayliyorum|tamam|olur|yap|aynen)(?: lutfen)?$/.test(s)) {
      return run({ command: "fitness", args: pending.args });
    }
    if (/^(?:hayir|iptal|vazgec|vazgectim|bosver|yok)$/.test(s)) return "Tamam, iptal işlemi yapmadım.";
    if (/^(?:evet|onay|onayla|onayliyorum|tamam|olur|yap|aynen)\b/.test(s)) return cancelHelp;
    return null;
  }
  if (pending.reminders || pending.reminder) {
    const items = pending.reminders ?? [{ reminder: pending.reminder, what: pending.what }];
    const reply = plain(message).replace(/[.!?]+$/, "");
    const choice = /^sadece (.+?)(?: sil)?$/.exec(reply);
    if (choice && items.length > 1) {
      const n = listNumber(choice[1]);
      if (!n || !items[n - 1]) return "Bu sıra numarası yok. Hiçbir hatırlatmayı silmedim.";
      const item = items[n - 1];
      return askConfirm(ctx, { ...item, label: "Hatırlatmayı sil: " + item.what });
    }
    if (/^(?:evet|onay|onayla|onayliyorum|tamam|olur|yap|aynen)(?: lutfen)?$/.test(reply)) {
      return deleteReminders(ctx, items);
    }
    if (/^(?:evet|onay|onayla|onayliyorum|tamam|olur|yap|aynen)\b/.test(reply)) {
      return "Koşullu onay aldım. Hiçbir hatırlatmayı silmedim. Lütfen silinecekleri yeniden belirt.";
    }
    if (/^(hayir|vazgec|vazgectim|iptal|bosver|yok)$/.test(reply)) return "Tamam, vazgeçtim.";
    return null;
  }
  if (pending.fitnessDays) {
    const s = plain(message).replace(/[.,!?]/g, "").replace(/\s+/g, " ");
    const same = /^(\w+) gunu ?de (\w+) ile ayni (?:olacak sekilde |olsun )?simdi al (?:2|iki) randevuyu ?da$/.exec(s);
    const both = same && pending.fitnessDays.length === 2 && same[1] !== same[2]
      && pending.fitnessDays.every(d => d === same[1] || d === same[2]);
    if (both || /^(?:evet|olur|onayla|onayliyorum|tamam|simdi al)(?: lutfen)?$/.test(s)) {
      return run({ command: "fitness", args: pending.args });
    }
    if (/^(hayir|iptal|vazgec|vazgectim|simdi alma)$/.test(s)) return "Tamam, randevu almadım.";
    if (/^(evet|olur|onayla|tamam|simdi al)\b/.test(s)) return "Önceki randevu isteğini uygulamadım. Yeni gün ve saatleri belirtir misin?";
    return null;
  }
  if (HEP.test(plain(message).replace(/[.!?]+$/, "").trim())) {   // "hep izin ver": yapar ve bir daha sormaz (yalnız iki hatırlatma işi)
    const tur = izinTuru(pending);
    if (!tur) return "Bunun için sürekli izin almıyorum, her seferinde sorarım. Şimdi yapmadım; istersen yeniden iste.";
    return await run({ command: pending.command, args: pending.args }) + await izinVer(ctx.kv, tur);
  }
  const word = message.length <= 30 ? plain(message).split(/[\s,.!?]+/)[0] : "";   // "evet lütfen" de olur
  if (["evet", "onay", "onayla", "onayliyorum", "tamam", "olur", "yap", "aynen"].includes(word)) {
    return run({ command: pending.command, args: pending.args });
  }
  if (["hayir", "vazgec", "vazgectim", "iptal", "bosver", "yok"].includes(word)) {
    return pending.command === "yedek" ? run({ command: "yedek", args: "vazgec" }) : "Tamam, vazgeçtim.";   // bekleyen yedek de silinir
  }
  return null;
}

export async function askConfirm(ctx, pending) {
  await ctx.kv.put(PENDING_KEY, JSON.stringify(pending), { expirationTtl: PENDING_TTL });
  return `Şunu yapayım mı?\n<b>${esc(pending.label)}</b>\n\nOnaylıyorsan <b>evet</b>, vazgeçtiysen <b>hayır</b> yaz.`;
}

async function deleteReminders(ctx, items) {
  const current = await ctx.reminders().catch(() => null);
  if (!current) return "Hatırlatmaları kontrol edemedim. Hiçbirini silmedim.";
  // Numaralar değişebilir. Onayda gösterilen kimliği ve içeriği birlikte kontrol et.
  if (!items.every(item => current.some(r => r.key === item.reminder && r.at > ctx.now &&
    `${fmtDateTime(r.at)} ${r.text}` === item.what))) {
    return "Seçilen hatırlatmalardan biri değişti veya süresi doldu. Hiçbirini silmedim. /hatirlatmalar ile kontrol et.";
  }
  const results = [];
  for (const item of items) {
    try {
      await ctx.kv.delete(item.reminder);
      ctx.record?.("unremind", "ok");
      results.push("🗑 Silindi: " + esc(item.what));
    } catch {
      ctx.record?.("unremind", "unknown");
      results.push("⚠️ Silme doğrulanamadı: " + esc(item.what) + ". /hatirlatmalar ile kontrol et.");
    }
  }
  return results.join("\n");
}

export async function confirmReminders(ctx, names) {
  if (names.length > MAX_ACTIONS) return "Tek seferde en fazla altı hatırlatma seç. Hiçbirini silmedim.";
  const all = await ctx.reminders();
  const unique = new Map();
  for (const name of names) {
    const found = await findReminder(ctx, name, all);
    if (found.say) return "Hiçbirini silmedim. " + found.say;
    const { reminder, what } = found.pending;
    unique.set(reminder, { reminder, what });
  }
  const reminders = [...unique.values()];
  const label = "Silinecek hatırlatmalar\n" + reminders.map((x, i) => (i + 1) + ". " + x.what).join("\n");
  if (esc(label).length > 3400) return "Liste çok uzun. Daha az hatırlatma seç. Hiçbirini silmedim.";
  return askConfirm(ctx, { reminders, label });
}

export async function findReminder(ctx, needle, snapshot) {
  const want = plain(needle);
  const all = snapshot ?? await ctx.reminders();
  const n = listNumber(want);   // "2. hatırlatmayı sil": listedeki sıra
  const hits = n ? all.slice(n - 1, n) : want ? all.filter((r) => plain(r.text).includes(want)) : [];
  if (hits.length !== 1) {
    if (!all.length) return { say: "Silinecek hatırlatma yok." };
    const list = (hits.length ? hits : all).slice(0, 5).map((r) => `• ${esc(fmtDateTime(r.at))} ${esc(r.text)}`).join("\n");
    return { say: hits.length
      ? `Buna uyan birden çok hatırlatma var:\n${list}\n\nHangisini sileyim?`
      : `Buna uyan bir hatırlatma bulamadım. Kurulu olanlar şunlar:\n${list}\n\nHangisini kastettin?` };
  }
  const what = `${fmtDateTime(hits[0].at)} ${hits[0].text}`;
  return { pending: { reminder: hits[0].key, what, label: `Hatırlatmayı sil: ${what}` } };
}

export async function findNote(ctx, needle) {
  const mem = await loadMemory(ctx.kv);
  if (!mem.notes.length) return { say: "Hafızan boş, silinecek bir şey yok." };
  const hits = matchNotes(mem.notes, needle);
  if (hits.length !== 1) {
    if (!hits.length) return { say: "Hafızada buna uyan bir not bulamadım. Neyi silmemi istediğini biraz daha açık anlatır mısın?" };
    return { say: `Buna uyan birden çok not var:\n\n${hits.slice(0, 3).map((n) => noteLine(n, ctx.now)).join("\n\n")}\n\nHangisini sileyim?` };
  }
  const note = hits[0];
  const what = noteData(note).split("\n").slice(1).join(" ").slice(0, 120);
  return { pending: { command: "hafiza", args: `sil ${note.id}`, label: `Hafızadan sil: #${note.id} ${what}` } };
}

export async function findRule(ctx, step) {
  const state = await loadState(ctx.kv);
  const wd = trParts(step.day).wd, date = dateKey(step.day);
  const matches = state.rules
    .map((r, i) => ({ r, n: i + 1 }))
    .filter(({ r }) => (step.weekly ? !r.date && r.wd === wd : r.date === date) || (!step.weekly && !r.date && r.wd === wd));
  if (matches.length !== 1) {
    const rule = ({ r }) => `• ${r.date ? r.date.split("-").reverse().join(".") : `Her ${WEEKDAYS[r.wd]}`} ${r.start}-${r.end}`;
    const all = state.rules.map((r, i) => ({ r, n: i + 1 }));
    if (!all.length) return { say: "Kayıtlı bir fitness isteğin yok." };
    const list = (matches.length ? matches : all).slice(0, 5).map(rule).join("\n");
    return { say: matches.length
      ? `O güne uyan birden çok fitness isteği var:\n${list}\n\nHangisini kaldırayım?`
      : `O güne ait bir fitness isteği bulamadım. Kayıtlı olanlar şunlar:\n${list}\n\nHangisini kastettin?` };
  }
  const { r, n } = matches[0];
  const name = r.date ? r.date.split("-").reverse().join(".") : `Her ${WEEKDAYS[r.wd]}`;
  return { pending: { command: "fitness", args: `sil ${n}`, label: `Fitness isteğini kaldır: ${name} ${r.start}-${r.end}` } };
}
