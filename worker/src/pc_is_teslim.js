// PcHub.internal işleri: akıllı teslim kuyruğu, sayaçlar ve ayar (karar kuralları teslim.js'te, saf).
// Her iş (hub, body) alır; hub PcHub'ın kendisidir (depo hub.state.storage). pc.js bu tabloyu OPS'a ekler; bu dosya pc.js'i içe almaz.
import { ayarOf, plan, pushMessage, sayacText, turOf } from "./teslim.js";

const Q = "teslim:kuyruk", ST = "teslim:durum", AYAR = "teslim:ayar";

// Tarayıcıdan gelen yazı güvenilmez: yalnız metin, tür adı ve süre alınır.
function cleanItems(items) {
  return (Array.isArray(items) ? items : []).slice(0, 40)
    .filter((x) => typeof x?.t === "string" && x.t)
    .map((x) => ({ t: x.t.slice(0, 4000), tur: turOf(String(x.tur ?? "")), ...(Number.isSafeInteger(x.onay) && x.onay > 0 ? { onay: x.onay } : {}) }));
}

export const TESLIM_OPS = {
  // Zamanlayıcı turu: yeni bildirimler eklenir, kuyruk karara göre bırakılır; telefona gidecekler buradan gider.
  async teslim(hub, body) {
    const now = Number.isSafeInteger(body.now) ? body.now : Date.now();
    const storage = hub.state.storage;
    const r = await storage.transaction(async (tx) => {
      const r = plan({
        items: cleanItems(body.items), kuyruk: (await tx.get(Q)) ?? [], durum: (await tx.get(ST)) ?? {},
        ayar: await tx.get(AYAR), bag: body.bag ?? {}, gorunur: hub.appVisible(), now,
      });
      await tx.put(Q, r.kuyruk);
      await tx.put(ST, r.durum);
      return r;
    });
    let sent = 0;
    for (const t of r.gonder) sent += (await hub.internal("push", pushMessage(t)).catch(() => null))?.sent ?? 0;
    return { gonder: r.gonder.length, sent, bekleyen: r.kuyruk.length };
  },
  // Panel göründü: kullanıcı sohbeti görüyor, bekleyen bildirimler telefona gitmeden boşalır.
  async gorundu(hub) {
    const storage = hub.state.storage;
    const q = (await storage.get(Q)) ?? [];
    if (!q.length) return { ok: true };
    await storage.transaction(async (tx) => {
      const r = plan({ kuyruk: (await tx.get(Q)) ?? [], durum: (await tx.get(ST)) ?? {}, ayar: await tx.get(AYAR), gorunur: true, now: Date.now() });
      await tx.put(Q, r.kuyruk);
      await tx.put(ST, r.durum);
    });
    return { ok: true };
  },
  // /teslim ve panel ayarı: set verilirse yalnız bilinen alanlar değişir.
  async teslimayar(hub, body) {
    const storage = hub.state.storage;
    let ayar = ayarOf(await storage.get(AYAR));
    if (body.set && typeof body.set === "object") {
      ayar = ayarOf(body.set, ayar);
      await storage.put(AYAR, ayar);
    }
    const [q, st] = await Promise.all([storage.get(Q), storage.get(ST)]);
    return { ayar, bekleyen: (q ?? []).length, bugun: st?.gun === body.gun ? st.sayi ?? 0 : 0, sayac: sayacText(st?.sayac) };
  },
};
