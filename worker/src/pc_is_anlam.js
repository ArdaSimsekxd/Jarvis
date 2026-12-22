// PcHub.internal işleri: anlamsal belleğin gömme deposu (anlam.js). Anahtar "anlam:<tür>:<kimlik>", değer { h, v }:
// h kaydın metninin özeti, v 8 bitlik birim vektör (base64). Türetilmiş önbellektir; yedeğe girmez.
// Bu dosya pc.js'i içe almaz.
import { TURLER, ac, benzerlik } from "./anlam.js";

const PREFIX = "anlam:";
const KEY = /^(not|aklimda|ani):[A-Za-z0-9_-]{1,40}$/;
const MAX_V = 4000;
const MAX_HITS = 20;
const CHUNK = 128;   // depo tek put/delete'te en fazla 128 anahtar alır

const chunks = (list) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

export const ANLAM_OPS = {
  // kayitlar: bu türlerin şu anki kayıtları [{ k, h }]. Listede olmayan ya da özeti değişmiş gömmeler silinir.
  // yaz: yeni gömmeler [{ k, h, v }] (yalnız listedeki özetle eşleşenler yazılır). q: birim sorgu vektörü (isteğe bağlı).
  // Döner: { eksik: [k], hits: [{ k, s }], silinen }
  async anlamara(hub, body) {
    const storage = hub.state.storage;
    const turler = (Array.isArray(body.turler) ? body.turler : []).filter((t) => TURLER.includes(t));
    const current = new Map((Array.isArray(body.kayitlar) ? body.kayitlar : [])
      .filter((x) => KEY.test(String(x?.k)) && typeof x.h === "string" && turler.includes(x.k.split(":")[0]))
      .map((x) => [x.k, x.h]));
    const yaz = (Array.isArray(body.yaz) ? body.yaz : [])
      .filter((x) => current.has(x?.k) && current.get(x.k) === x.h && typeof x.v === "string" && x.v.length <= MAX_V);
    for (const part of chunks(yaz)) await storage.put(Object.fromEntries(part.map((x) => [PREFIX + x.k, { h: x.h, v: x.v }])));
    const q = Array.isArray(body.q) && body.q.length && body.q.every(Number.isFinite) ? body.q : null;
    const stored = await storage.list({ prefix: PREFIX });
    const sil = [], hits = [], have = new Set();
    for (const [key, val] of stored) {
      const k = key.slice(PREFIX.length);
      if (!turler.includes(k.split(":")[0])) continue;
      if (current.get(k) !== val?.h || typeof val?.v !== "string") { sil.push(key); continue; }
      have.add(k);
      if (q) hits.push({ k, s: Math.round(benzerlik(q, ac(val.v)) * 1000) / 1000 });
    }
    for (const part of chunks(sil)) await storage.delete(part);
    hits.sort((a, b) => b.s - a.s);
    return { eksik: [...current.keys()].filter((k) => !have.has(k)), hits: hits.slice(0, MAX_HITS), silinen: sil.length };
  },
  async anlamsil(hub, body) {
    const keys = (Array.isArray(body.k) ? body.k : []).filter((k) => KEY.test(String(k))).map((k) => PREFIX + k);
    for (const part of chunks(keys)) await hub.state.storage.delete(part);
    return { ok: true, n: keys.length };
  },
};
