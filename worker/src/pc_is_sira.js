// PcHub.internal işi: harcama, ödeme ve Aklımda yazmaları. KV'de kilit yok: iki istek aynı eski kaydı okursa biri kaybolur.
// Tek olan PcHub bu işleri sırayla çalıştırır. Bu dosya pc.js'i içe almaz.
// shortcut: yalnız bu üç kayıt sıralı; hafıza, görev gibi ötekiler gerekirse buraya eklenir.
import { addItem, cmdAklimda, doneById } from "./aklimda.js";
import { addSpending, cmdButce, cmdHarcama, removeSpending } from "./harcama.js";
import { ReadFail } from "./logic.js";
import { cmdOdeme, loadPayments } from "./odeme.js";

const JOBS = {
  harcama: (args, c) => cmdHarcama(args, c),
  butce: (words, c) => cmdButce(words, c),
  odeme: (args, c) => cmdOdeme(args, c),
  odemeler: (_, c) => loadPayments(c.kv, true),
  aklimda: (args, c) => cmdAklimda(args, c),
  harcamaEkle: (x, c) => addSpending(c.kv, x),
  harcamaSil: (id, c) => removeSpending(c.kv, c.now, id),
  aklimdaEkle: (text, c) => addItem(c.kv, text, c.now, c.id()),
  aklimdaBitti: (id, c) => doneById(c.kv, id),
};

// PcHub varsa işi orada sırayla, yoksa burada çalıştırır. ReadFail iki yolda da ReadFail olarak çıkar.
export async function sirali(ctx, is, arg) {
  if (!ctx.siraCall) return JOBS[is](arg, { ...ctx, id: ctx.id ?? (() => crypto.randomUUID().slice(0, 8)) });
  const r = await ctx.siraCall({ is, arg, now: ctx.now });
  if (r?.okunamadi) throw new ReadFail();
  if (!r || !("sonuc" in r)) throw new Error("kayıt işi sonuçlanmadı");
  for (const [kind, status] of r.kayit ?? []) ctx.record?.(kind, status);
  return r.sonuc;
}

// KV yeni yazılanı bir süre (en çok 60 sn) eski gösterebilir: art arda iki işin ikincisi birincisini ezmesin diye
// bu işlerin yazdıkları kısa süre bellekten okunur.
const FRESH_MS = 90 * 1000;
function freshKv(hub) {
  const kv = hub.env.KV, seen = (hub.siraYazilan ??= new Map());
  const keep = (key, value) => seen.set(key, { value, until: Date.now() + FRESH_MS });
  return {
    async get(key) {
      const x = seen.get(key);
      if (x && x.until > Date.now()) return x.value;
      seen.delete(key);
      return kv.get(key);
    },
    async put(key, value, options) { await kv.put(key, value, options); keep(key, value); },
    async delete(key) { await kv.delete(key); keep(key, null); },
  };
}

export const SIRA_OPS = {
  async sira(hub, { is, arg, now }) {
    // Yedek geri yüklendi. shortcut: geri yükleme bu sıradan geçmez; o anda ya da sonraki 60 sn içinde eklenen harcama eski kaydı
    // geri getirebilir. Geri yükleme sıklaşırsa onu da bir iş yap.
    if (is === "unut") { await hub.sira; hub.siraYazilan = new Map(); return { sonuc: null }; }
    if (!Object.hasOwn(JOBS, is)) return { error: "bilinmeyen iş" };
    const kayit = [];
    const work = (hub.sira ?? Promise.resolve()).then(() => JOBS[is](arg, {
      kv: freshKv(hub), now, id: () => crypto.randomUUID().slice(0, 8), record: (kind, status) => kayit.push([kind, status]),
    }));
    hub.sira = work.catch(() => {});   // hata sıradakini durdurmasın
    try {
      return { sonuc: (await work) ?? null, kayit };
    } catch (err) {
      if (err instanceof ReadFail) return { okunamadi: true };
      throw err;
    }
  },
};
