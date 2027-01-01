// PcHub.internal işleri: Panel yenileme ve giriş kodu denetimi, Web Push abonelikleri ve gönderimi.
// Her iş (hub, body) alır; hub PcHub'ın kendisidir (depo hub.state.storage). pc.js bu tabloyu OPS'a ekler; bu dosya pc.js'i içe almaz.
import { noticeUrl, sameKey } from "./logic.js";
import { sendPush, trustedEndpoint } from "./webpush.js";
import { cleanCode } from "./pc_is_cihaz.js";

const LOGIN_TRIES = 10;                  // panele bu kadar yanlış kod girilince giriş kilitlenir
const LOGIN_LOCK_MS = 15 * 60 * 1000;    // kilit 15 dakika sürer
const MAX_SUBS = 5;                      // bildirim alabilecek en fazla cihaz
export const PUSH_SUBJECT = "https://github.com/ArdaSimsekxd/Jarvis";   // bildirim servislerine verilen iletişim adresi

export const BILDIRIM_OPS = {
  // Bir şey değişti (yeni mesaj, hatırlatma): panelin önbelleği silinir, açık uygulamalar yenilenir.
  async notify(hub, body) {
    const storage = hub.state.storage;
    await storage.delete("cache:data");
    hub.broadcast({ tip: "yenile" });
    return { ok: true };
  },
  // Panele giriş kodu. Kod bağlantının anahtarından türetilir (panel.js loginCode) ve /panel yenile yazılana kadar
  // değişmez; burada yalnızca yanlış denemeler sayılır. 10 yanlıştan sonra giriş 15 dakika kilitlenir ve Jarvis'e
  // haber gider: kod tahminle bulunamaz, girişi deneyen biri varsa fark edilir.
  async lcheck(hub, body) {
    const storage = hub.state.storage;
    const now = Date.now();
    const guard = (await storage.get("login")) ?? {};
    if ((guard.until ?? 0) > now) return { ok: false, locked: true };
    if (!(await sameKey(cleanCode(body.code), cleanCode(body.expect)))) {
      const tries = (guard.tries ?? 0) + 1;
      if (tries < LOGIN_TRIES) {
        await storage.put("login", { tries });
        return { ok: false };
      }
      await storage.put("login", { tries: 0, until: now + LOGIN_LOCK_MS });
      await hub.notice("🛡 Panele art arda 10 kez yanlış kod girildi; panel girişini 15 dakika kilitledim. Giriş yapmış cihazların etkilenmez. Sen değilsen <code>/panel yenile</code> yaz.", "Panel girişinde art arda 10 yanlış kod denemesi.");
      return { ok: false, locked: true };
    }
    await storage.delete("login");
    return { ok: true };
  },
  // /panel yenile: yanlış deneme sayacı ve kilit sıfırlanır (yeni kod hemen girilebilsin)
  async lreset(hub, body) {
    const storage = hub.state.storage;
    await storage.delete("login");
    return { ok: true };
  },
  async vapid(hub, body) {
    return { publicKey: (await hub.vapid()).publicKey };
  },
  async pushsub(hub, body) {
    const storage = hub.state.storage;
    const sub = body.sub;
    if (!sub || !trustedEndpoint(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return { ok: false };
    const entry = { endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) } };
    // Deneme yalnızca isteği yapan tarayıcıya gider. Başka bir cihazın başarısı sonucu değiştirmesin.
    let status;
    if (body.test) {
      const message = { title: "Jarvis", body: "Bu cihaz deneme bildirimini aldı.", url: "/panel?bildirim=1" };
      status = await sendPush(entry, message, await hub.vapid(), PUSH_SUBJECT, hub.pushFetch ?? fetch).catch(() => 0);
      if (status === 404 || status === 410) {
        await hub.internal("pushunsub", { endpoint: entry.endpoint });
        return { ok: true, sent: false, expired: true, status };
      }
      if (!(status >= 200 && status < 300)) return { ok: true, sent: false, status };
    }
    const subs = ((await storage.get("subs")) ?? []).filter((x) => x.endpoint !== entry.endpoint);
    subs.push(entry);
    await storage.put("subs", subs.slice(-MAX_SUBS));
    return body.test ? { ok: true, sent: true } : { ok: true };
  },
  async pushclear(hub, body) {
    const storage = hub.state.storage;
    await storage.delete("subs");
    hub.closeAll(4001, "bağlantı yenilendi", "app");
    return { ok: true };
  },
  async pushunsub(hub, body) {
    const storage = hub.state.storage;
    const subs = (await storage.get("subs")) ?? [];
    await storage.put("subs", subs.filter((x) => x.endpoint !== body.endpoint));
    return { ok: true };
  },
  async push(hub, body) {
    const title = String(body.title ?? "Jarvis").slice(0, 80), text = String(body.body ?? "").slice(0, 400);
    const metin = typeof body.metin === "string" ? body.metin.slice(0, 4000) : undefined;
    return hub.pushAll({ title, body: text, url: noticeUrl(title === "Jarvis" ? text : title) }, { metin, yalnizTel: body.yalnizTel === true });
  },
};
