// Sadece izin verilen işlem ve sonuç kodları, zaman ve fitness seansının başlangıcı.
// Mesaj metni, komut parametreleri, hata ayrıntıları ve rezervasyon numarası kaydedilmez.
import { dateKey, fmtDateTime, plain } from "./logic.js";

const PREFIX = "activity:";
const TTL = 7 * 86400;
const KINDS = {
  remind: "Hatırlatma kurma", unremind: "Hatırlatma silme", note: "Not ekleme",
  forget: "Not silme", todo: "Aklımda listesine ekleme", done: "Aklımda listesinden çıkarma",
  move: "Fitness saat değişikliği", book: "Fitness randevusu", cancel: "Fitness iptali", rule: "Fitness isteğini kaldırma",
  auto: "Otomatik fitness denemesi", fitness: "Fitness işlemi",
};
const RESULTS = {
  ok: "✅ Tamamlandı", failed: "❌ Başarısız", unknown: "⚠️ Doğrulanamadı",
  queued: "⏳ İstek kaydedildi", pending: "⏳ Site onayı bekleniyor", existing: "📋 Zaten vardı",
  cached: "📋 Önceki kayıt", conflict: "⚠️ Seans çakıştı", empty: "➖ Randevu bulunmadı",
  skip: "⏭ Bu gün atlanacak", rejected: "⛔ Uygulanmadı",
  asked: "❔ Onay istendi",   // silme sorusu soruldu; sonucu "evet" sonrası ayrı satır (sorun sayılmaz)
};
const problems = new Set(["failed", "unknown", "conflict", "rejected"]);
const known = (kind, status) => typeof kind === "string" && typeof status === "string"
  && Object.hasOwn(KINDS, kind) && Object.hasOwn(RESULTS, status);
const validTime = n => Number.isSafeInteger(n) && n > 0 && n < 1e13;

// Aynı saniyedeki iki isteğin birbirini ezmemesi için ortak bir listeyi güncelleme.
// En fazla 16 kısa satır tek yazmada, KV'nin 1024 baytlık metadata sınırının altında.
export async function withJournal(ctx, execute) {
  if (ctx.record) return execute(ctx);
  const rows = [];
  const record = (kind, status, slot) => {
    if (!known(kind, status)) return;
    rows.push(validTime(slot) && ["cancel", "book", "auto", "move"].includes(kind) ? [kind, status, slot] : [kind, status]);
  };
  try {
    return await execute({ ...ctx, record });
  } finally {
    if (rows.length && validTime(ctx.now)) {
      try {
        const id = crypto.randomUUID();
        const stamp = String(9999999999999 - ctx.now).padStart(13, "0");
        rows.reverse();
        for (let i = 0; i < rows.length; i += 16) {
          const key = PREFIX + stamp + ":" + id + ":" + String(i).padStart(4, "0");
          await ctx.kv.put(key, "1", { expirationTtl: TTL, metadata: { at: ctx.now, rows: rows.slice(i, i + 16) } });
        }
      } catch {
        // Asıl komutun sonucunu değiştirme veya işlemi tekrarlama.
        console.error("İşlem geçmişi kaydedilemedi");
      }
    }
  }
}

export function historyQuestion(input) {
  const s = plain(input).replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  if (/^bugun (?:benim icin )?(?:ne|neler) yaptin$/.test(s)) return "bugun";
  if (/^(?:hangi islemler basarisiz oldu|basarisiz islemleri goster)$/.test(s)) return "hata";
  if (/^son (?:yaptigin )?islemi(?:mi)? goster$/.test(s)) return "son";
  if (/^islem gecmisimi goster$/.test(s)) return "";
  return null;
}

export async function cmdIslemler(args, ctx) {
  const mode = plain(args);
  if (!["", "bugun", "son", "hata", "basarisiz"].includes(mode)) return "/islemler · /islemler bugün · /islemler son · /islemler hata";
  const title = { bugun: "Bugünkü işlemler", son: "Son işlem", hata: "Sorunlu işlemler", basarisiz: "Sorunlu işlemler" }[mode] || "İşlem geçmişi";
  const limit = mode === "son" ? 1 : 20;
  const lines = [];
  let more = false;
  try {
    const page = await ctx.kv.list({ prefix: PREFIX, limit: 100 });
    more = !page.list_complete;
    for (const { metadata } of page.keys) {
      const { at, rows } = metadata ?? {};
      if (!validTime(at) || at > ctx.now || ctx.now - at >= TTL * 1000 || !Array.isArray(rows)) continue;
      if (mode === "bugun" && dateKey(at) !== dateKey(ctx.now)) continue;
      for (const row of rows) {
        if (!Array.isArray(row)) continue;
        const [kind, status, slot] = row;
        if (!known(kind, status) || (["hata", "basarisiz"].includes(mode) && !problems.has(status))) continue;
        const when = validTime(slot) ? fmtDateTime(slot) : "";
        const target = when ? " (" + when.replace(/ 00:00$/, "") + ")" : "";
        lines.push(`${fmtDateTime(at)} · ${KINDS[kind]}${target}\n${RESULTS[status]}`);
      }
    }
  } catch {
    return "İşlem geçmişini şu an okuyamadım. Biraz sonra /islemler ile tekrar dene.";
  }
  const result = lines.slice(0, limit);
  if (!result.length) result.push("Bu filtreye uyan kayıt bulunamadı.");
  if (mode !== "son" && (more || lines.length > limit)) result.push("Yalnızca en yeni kayıtlar gösteriliyor.");
  return ["🗂 <b>" + title + "</b>", ...result].join("\n\n");
}

// Bildirim merkezi, aynı toplu işlemdeki bütün seansları ayrı gösterir.
export async function panelActivity(ctx) {
  const page = await ctx.kv.list({ prefix: PREFIX, limit: 25 });
  const events = [];
  for (const {metadata} of page.keys) {
    const {at,rows} = metadata ?? {};
    if (!validTime(at) || at>ctx.now || ctx.now-at>=86400000 || !Array.isArray(rows)) continue;
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      const [kind,status,slot] = row;
      if (!known(kind,status)) continue;
      events.push({at,title:KINDS[kind],result:RESULTS[status],ok:status==="ok",problem:problems.has(status),
        ...(validTime(slot) ? {slot} : {})});
    }
  }
  return events.slice(0,25);
}
