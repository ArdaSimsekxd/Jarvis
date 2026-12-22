// Anlamsal bellek (kurulumsuz): hafıza notları, Aklımda maddeleri ve anı açıklamaları için Workers AI gömmeleri.
// Vectorize gerekmez: gömmeler PcHub deposunda "anlam:<tür>:<kimlik>" anahtarlarında durur (pc_is_anlam.js).
// Gömmeler türetilmiş önbellektir: KV'ye ve yedeğe girmez; her biri kaydın metninin özetiyle (h) saklanır, metin değişince
// ya da kayıt silinince aramada ve gece eşitlemesinde düşer. Kelime araması bir şey bulamazsa devreye girer; yapay zekâ
// yoksa, kota okunamazsa ya da %70'i geçtiyse, süre dolarsa ya da bir hata olursa null döner ve kelime araması aynen sürer.
// Bütün gömme çağrıları ctx.anlam.embed üzerinden index.js'teki aiRun'dan geçer (kota muhasebesi).
// Bu dosya memory/aklimda/ani'yi içe almaz (memory.js bunu içe alır): kayıtlar çağırandan gelir.
import { DAILY_NEURONS, quotaDay } from "./kota.js";
import { trParts } from "./logic.js";

export const EMBED_MODEL = "@cf/baai/bge-m3";   // çok dilli (Türkçe dahil), 1024 boyut
export const TURLER = ["not", "aklimda", "ani"];
export const QUOTA_SHARE = 0.7;       // günlük kotanın bu kadarı harcandıysa gömme çağrılmaz
export const ESIK = 0.5;              // bu benzerliğin altı "ilgisiz" sayılır (kosinüs)
export const MAX_GOMME = 20;          // bir aramada gömülecek en fazla eksik kayıt (en yeniler önce)
export const GECE_GOMME = 100;        // gece eşitlemesinde gömülecek en fazla kayıt
export const ANLAM_MS = 3000;         // bir anlamsal aramanın üst süresi; dolunca kelime aramasına düşülür
const BATCH = 50;
const MAX_METIN = 1000;
const ANAHTAR = /^(not|aklimda|ani):[A-Za-z0-9_-]{1,40}$/;

// Gömülecek kayıtlar: [{ k, t, tur, kayit }]. Boş metinli kayıt (açıklamasız anı) atlanır.
export function kayitlar({ notes = [], items = [], ani = null } = {}, turler = TURLER) {
  const out = [];
  const add = (tur, id, t, kayit) => {
    const text = String(t ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_METIN);
    const k = `${tur}:${id}`;
    if (text && ANAHTAR.test(k)) out.push({ k, t: text, tur, kayit });
  };
  if (turler.includes("not")) for (const n of notes) add("not", n.id, [n.text, n.title, n.desc, n.read].filter(Boolean).join(" "), n);
  if (turler.includes("aklimda")) for (const i of items) add("aklimda", i.id, i.text, i);
  if (turler.includes("ani")) for (const [d, x] of Object.entries(ani?.days ?? {})) add("ani", d, x?.cap, { d, cap: x?.cap });
  return out;
}

// Metnin özeti (FNV-1a, 32 bit): model de katılır, model değişince bütün gömmeler yenilenir
export function ozet(text) {
  let h = 0x811c9dc5;
  for (const ch of `${EMBED_MODEL}\n${text}`) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

const normal = (v) => {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
};

// Depoda yer kaplamasın diye vektör 8 bite sıkıştırılır (1024 bayt, base64 ~1,4 KB)
export function sikistir(v) {
  const u = normal(v);
  const b = new Int8Array(u.length);
  for (let i = 0; i < u.length; i += 1) b[i] = Math.max(-127, Math.min(127, Math.round(u[i] * 127)));
  let s = "";
  for (const x of new Uint8Array(b.buffer)) s += String.fromCharCode(x);
  return btoa(s);
}

export function ac(s) {
  const raw = atob(s);
  const b = new Int8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) b[i] = (raw.charCodeAt(i) << 24) >> 24;
  return b;
}

// Kosinüs benzerliği: sorgu birim vektör, kayıt 8 bitlik birim vektör
export function benzerlik(q, b) {
  if (!b || b.length !== q.length) return 0;
  let dot = 0, nb = 0;
  for (let i = 0; i < q.length; i += 1) { dot += q[i] * b[i]; nb += b[i] * b[i]; }
  return nb ? dot / Math.sqrt(nb) : 0;
}

// Kota %70'in altında mı. Okunamazsa ya da yoksa hayır (kelime aramasına düşülür).
export async function kotaUygun(ctx) {
  if (!ctx.anlam || !ctx.quota) return false;
  const use = await ctx.quota().catch(() => undefined);
  if (use === undefined) return false;
  return !(use?.day === quotaDay(ctx.now) && (use.full || use.n >= DAILY_NEURONS * QUOTA_SHARE));
}

async function gom(ctx, texts) {
  const out = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const part = await ctx.anlam.embed(texts.slice(i, i + BATCH));
    if (!Array.isArray(part) || part.length !== Math.min(BATCH, texts.length - i)) throw new Error("gömme sonucu eksik");
    out.push(...part);
  }
  if (out.some((v) => !Array.isArray(v) || !v.length || v.some((x) => !Number.isFinite(x)))) throw new Error("gömme bozuk");
  return out;
}

function sureli(promise, ms) {
  let timer;
  const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error("anlamsal arama süresi doldu")), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// Anlamca en yakın kayıtlar: [{ tur, kayit, s }] (en yakın önce, ESIK üstü, en fazla n). Kullanılamazsa null.
// liste: kayitlar() çıktısı. Bu türlerin depodaki fazlalık ve eski gömmeleri bu sırada silinir.
export async function anlamAra(ctx, sorgu, liste, { turler = TURLER, n = 5, esik = ESIK, ms = ANLAM_MS } = {}) {
  const q = String(sorgu ?? "").trim().slice(0, MAX_METIN);
  if (!q || !liste.length || !(await kotaUygun(ctx).catch(() => false))) return null;
  try {
    return await sureli((async () => {
      const ozetli = liste.map((x) => ({ ...x, h: ozet(x.t) }));
      const ilk = await ctx.anlam.call("anlamara", { turler, kayitlar: ozetli.map(({ k, h }) => ({ k, h })) });
      if (!ilk || ilk.error || !Array.isArray(ilk.eksik)) throw new Error("anlam deposu okunamadı");
      const eksikSet = new Set(ilk.eksik);
      const yeni = ozetli.filter((x) => eksikSet.has(x.k)).reverse().slice(0, MAX_GOMME);   // en yeniler (listenin sonu) önce
      const [qv, ...vs] = await gom(ctx, [q, ...yeni.map((x) => x.t)]);
      const yaz = yeni.map((x, i) => ({ k: x.k, h: x.h, v: sikistir(vs[i]) }));
      const r = await ctx.anlam.call("anlamara", { turler, kayitlar: ozetli.map(({ k, h }) => ({ k, h })), q: normal(qv), yaz });
      if (!r || r.error || !Array.isArray(r.hits)) throw new Error("anlam deposu okunamadı");
      const byKey = new Map(ozetli.map((x) => [x.k, x]));
      return r.hits
        .filter((h) => byKey.has(h.k) && h.s >= esik)
        .sort((a, b) => b.s - a.s)
        .slice(0, n)
        .map((h) => ({ tur: byKey.get(h.k).tur, kayit: byKey.get(h.k).kayit, s: h.s }));
    })(), ms);
  } catch (err) {
    console.error("anlamsal arama kullanılamadı", err?.message);
    return null;
  }
}

// Bir kaydın gömmesini hemen siler (ör. /hafiza sil). Hata yutulur: aramada ve gece eşitlemesinde yine düşer.
export async function anlamUnut(ctx, keys) {
  if (!ctx.anlam || !keys.length) return;
  await ctx.anlam.call("anlamsil", { k: keys }).catch(() => {});
}

// Gece eşitlemesi (04:42, otobüs taramasının dakikası değil): silinen/değişen kayıtların gömmesi düşer, eksikler (en fazla GECE_GOMME) gömülür.
// load(): { notes, items, ani } (index.js verir). Okunamayan kaynak boş sayılır: gömmeler türetilmiş olduğu için sonra yeniden gömülür.
export async function anlamGece(ctx, load) {
  const p = trParts(ctx.now);
  if (!ctx.anlam || p.hh !== 4 || p.mm < 42 || p.mm > 43) return null;
  const kaynak = await load();
  const liste = kayitlar(kaynak).map((x) => ({ ...x, h: ozet(x.t) }));
  const ilk = await ctx.anlam.call("anlamara", { turler: TURLER, kayitlar: liste.map(({ k, h }) => ({ k, h })) });
  if (!ilk || ilk.error || !Array.isArray(ilk.eksik)) return null;
  const eksikSet = new Set(ilk.eksik);
  const yeni = liste.filter((x) => eksikSet.has(x.k)).reverse().slice(0, GECE_GOMME);
  if (!yeni.length || !(await kotaUygun(ctx))) return { silinen: ilk.silinen ?? 0, gomulen: 0 };
  const vs = await gom(ctx, yeni.map((x) => x.t));
  await ctx.anlam.call("anlamara", { turler: TURLER, kayitlar: liste.map(({ k, h }) => ({ k, h })),
    yaz: yeni.map((x, i) => ({ k: x.k, h: x.h, v: sikistir(vs[i]) })) });
  return { silinen: ilk.silinen ?? 0, gomulen: yeni.length };
}
