// PcHub.internal işleri: akıllı teslim kuyruğu, sayaçlar ve ayar (karar kuralları teslim.js'te, saf).
// Her iş (hub, body) alır; hub PcHub'ın kendisidir (depo hub.state.storage). pc.js bu tabloyu OPS'a ekler; bu dosya pc.js'i içe almaz.
import { dateKey } from "./logic.js";
import { MASA_SN, ayarOf, plan, pushMessage, sayacText, turOf } from "./teslim.js";

const Q = "teslim:kuyruk", ST = "teslim:durum", AYAR = "teslim:ayar";
const BOSTA_MS = 3000, BILDIR_MS = 6000;

// Bilgisayar bağlıysa son klavye/fare kullanımından bu yana geçen saniye; bağlı değilse, eski ajansa ya da cevap
// gelmezse null. Ajan yalnız süreyi söyler: pencere ya da uygulama adı hiç istenmez.
export async function deskIdle(hub) {
  if (!hub.sockets("pc").length) return null;
  const a = await hub.ask({ is: "bosta" }, BOSTA_MS).catch(() => null);
  return /^\d{1,9}$/.test(a?.reply ?? "") ? Number(a.reply) : null;
}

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
        ayar: await tx.get(AYAR), bag: body.bag ?? {}, gorunur: hub.appVisible(undefined, "tel"), now,
      });
      await tx.put(Q, r.kuyruk);
      await tx.put(ST, r.durum);
      return r;
    });
    // Telefona her zaman gider. Masa başındaysa (bilgisayar son 5 dk'da kullanıldı) Windows bildirimi de çıkar; o zaman ve
    // masaüstünde panel ekrandayken bilgisayardaki tarayıcıya ayrıca gönderilmez.
    const idle = r.gonder.length ? await deskIdle(hub) : null;
    const panelAcik = hub.appVisible();
    let sent = 0, masada = 0, telegram = 0;
    for (const t of r.gonder) {
      const m = pushMessage(t);
      let toast = false;
      if (idle !== null && idle < MASA_SN) {
        const a = await hub.ask({ is: "bildir", arg: JSON.stringify(m) }, BILDIR_MS).catch(() => null);
        toast = a?.reply === "ok";
        if (toast) masada += 1;
      }
      const p = await hub.internal("push", { ...m, metin: t, yalnizTel: toast || panelAcik }).catch(() => null);
      sent += p?.sent ?? 0;
      if (p?.telegram) telegram += 1;
    }
    if (masada || telegram) {
      await storage.transaction(async (tx) => {
        const st = (await tx.get(ST)) ?? {};
        const g = dateKey(now), day = { ...(st.sayac?.[g] ?? {}) };
        if (masada) day.bilgisayar = { ...(day.bilgisayar ?? {}), masada: (day.bilgisayar?.masada ?? 0) + masada };
        if (telegram) day.telefon = { ...(day.telefon ?? {}), telegram: (day.telefon?.telegram ?? 0) + telegram };
        await tx.put(ST, { ...st, sayac: { ...(st.sayac ?? {}), [g]: day } });
      });
    }
    return { gonder: r.gonder.length, sent, masada, telegram, bekleyen: r.kuyruk.length };
  },
  // Telefondaki panel göründü: kullanıcı sohbeti görüyor, bekleyen bildirimler telefona gitmeden boşalır.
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
  // /varlik: bilgisayar bağlı mı ve ne kadar süredir boşta (yalnız saniye)
  async bosta(hub) {
    return { online: hub.sockets("pc").length > 0, idle: await deskIdle(hub) };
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
