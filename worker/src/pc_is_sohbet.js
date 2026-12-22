// PcHub.internal işleri: Panel sohbetinin ortak geçmişi, bildirim kutusu (inbox, feed) ve bildirim listesi.
// Her iş (hub, body) alır; hub PcHub'ın kendisidir (depo hub.state.storage). pc.js bu tabloyu OPS'a ekler; bu dosya pc.js'i içe almaz.
import { noticeSection } from "./logic.js";
import { PHOTO_ID } from "./panel.js";

const CHAT_LOG_MAX = 60;      // panel sohbetinde saklanan en fazla mesaj
const CHAT_TEXT_MAX = 4000;

// Aynı işlemde kayıt ve okuma imleci. Gecikmiş bir kaynağın mesajını başka bir kaynak tüketemez.
async function addNotices(hub, op, body) {
  const storage = hub.state.storage;
  const sources = [];   // inbox: her yeni mesajın kaynağı (akıllı teslimde türü olur)
  const added = await storage.transaction(async tx => {
    let fresh;
    if (op === "inbox") {
      const seen = (await tx.get("inboxSources")) ?? {legacy:Number(await tx.get("inbox")) || 0};
      fresh = [];
      for (const x of body.items.slice().sort((a,b)=>a.at-b.at)) {
        const source = x.source || "legacy";
        if (x.at <= (seen[source] || 0)) continue;
        seen[source] = x.at;
        fresh.push(x.t);
        sources.push(x.source || "diger");
      }
      if (!fresh.length) return [];
      await tx.put("inboxSources",seen);
    } else fresh = body.texts.filter(t=>typeof t==="string" && t);
    const previous = (await tx.get("notices")) ?? [];
    const at = Math.max(Date.now(), (previous.at(-1)?.at || 0)+1);
    // s: bildirimin paneldeki bölümü (bildirim merkezindeki "git" tuşu)
    const items = fresh.map((t,i)=>{ const x = {w:"bot", t:t.slice(0,CHAT_TEXT_MAX), at:at+i}, s = noticeSection(t); return s ? {...x, s} : x; });
    const log = (await tx.get("chatlog")) ?? [];
    await tx.put("chatlog",[...log,...items].slice(-CHAT_LOG_MAX));
    await tx.put("notices",[...previous,...items].slice(-CHAT_LOG_MAX));
    await tx.delete("cache:data");
    // Yeni not ya da ödev: panelin Canvas önbelleği beklemesin, kutu hemen yenisini göstersin
    if (items.some(x=>x.s==="s-notlar" || x.s==="s-odev")) await tx.delete("cache:canvas");
    return items.map(x=>x.t);
  });
  if (added.length) hub.broadcast({ tip:"yenile" });
  return op === "inbox" ? {added, sources: sources.slice(0, added.length)} : {added};
}

export const SOHBET_OPS = {
  // Panel sohbetinin ortak geçmişi: telefondaki ve bilgisayardaki panel aynı konuşmayı görür
  async chatget(hub, body) {
    const storage = hub.state.storage;
    return { log: (await storage.get("chatlog")) ?? [] };
  },
  async chatadd(hub, body) {
    const storage = hub.state.storage;
    const items = (Array.isArray(body.items) ? body.items : [])
      .filter((x) => (x?.w === "me" || x?.w === "bot") && typeof x.t === "string" && x.t)
      .map((x) => ({ w: x.w, t: x.t.slice(0, CHAT_TEXT_MAX), at: Date.now() }));
    const log = [...((await storage.get("chatlog")) ?? []), ...items].slice(-CHAT_LOG_MAX);
    await storage.put("chatlog", log);
    return { ok: true, count: log.length };
  },
  // Bilgisayardan gelen fotoğraf (ekran görüntüsü, kamera) sohbete Jarvis satırı olarak düşer. Resim saklanmaz:
  // Telegram'ın verdiği kimlikle panel onu /panel/foto üzerinden Telegram'dan okur.
  async chatphoto(hub, body) {
    if (typeof body.img !== "string" || !PHOTO_ID.test(body.img)) return { error: "fotoğraf kimliği yok" };
    const storage = hub.state.storage;
    const line = { w: "bot", t: String(body.t || "🖥 Bilgisayardan fotoğraf").slice(0, CHAT_TEXT_MAX), at: Date.now(), img: body.img };
    await storage.put("chatlog", [...((await storage.get("chatlog")) ?? []), line].slice(-CHAT_LOG_MAX));
    await storage.delete("cache:data");
    hub.broadcast({ tip: "yenile" });
    return { ok: true };
  },
  inbox: (hub, body) => addNotices(hub, "inbox", body),
  feed: (hub, body) => addNotices(hub, "feed", body),
  async notices(hub, body) {
    const storage = hub.state.storage;
    return {items:(await storage.get("notices")) ?? []};
  },
  async chatclear(hub, body) {
    const storage = hub.state.storage;
    await storage.delete("chatlog");
    await storage.delete("notices");
    return { ok: true };
  },
};
