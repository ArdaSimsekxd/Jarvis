// PcHub.internal işleri: Bilgisayar: eşleştirme, telefonumu bul, kayıp modu, konum, karşılama, durum ve iş gönderme; plan, hedef ve kaldığın yer.
// Her iş (hub, body) alır; hub PcHub'ın kendisidir (depo hub.state.storage). pc.js bu tabloyu OPS'a ekler; bu dosya pc.js'i içe almaz.
import { isPhone } from "./webpush.js";
import { changePlans, readPlans } from "./plan.js";
import { pickerState } from "./fitness_picker.js";
import { dateKey } from "./logic.js";
import { changeGoal } from "./hedef.js";
import { changeResume, RESUME_KEY } from "./resume.js";

const PAIR_TTL_MS = 60 * 60 * 1000;      // eşleştirme kodu 1 saat geçerli
const SLOW_JOBS = ["ekran", "kamera", "konum", "getir", "kumanda", "temizle"];
const FIND_MS = 3 * 60 * 1000;           // telefonumu bul: 3 dakika boyunca
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 32 harf: karışan 0/O, 1/I yok

// 8 rastgele harf: "ABCD-EFGH"
export function pairCode(bytes = crypto.getRandomValues(new Uint8Array(8))) {
  const s = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}`;
}

export const cleanCode = (code) => String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export const CIHAZ_OPS = {
  async plans(hub, body) {
    const storage = hub.state.storage;
    const result = await changePlans(storage, body, Date.now());
    if (result.planner) hub.broadcast({tip:"yenile"});
    return result;
  },
  async fitnessPicker(hub, body) {
    const storage = hub.state.storage;
    return pickerState(storage, body);
  },
  async goal(hub, body) {
    const storage = hub.state.storage;
    return changeGoal(storage, body);
  },
  async resume(hub, body) {
    const storage = hub.state.storage;
    const result = await changeResume(storage, body);
    if (!result.error && body.action !== "get") hub.broadcast({ tip: "yenile" });
    return result;
  },
  async pair(hub, body) {
    const storage = hub.state.storage;
    const code = pairCode();
    await storage.put("pair", { code: cleanCode(code), exp: Date.now() + PAIR_TTL_MS, tries: 0 });
    return { code };
  },
  async unpair(hub, body) {
    const storage = hub.state.storage;
    const had = Boolean(await storage.get("token"));
    await storage.delete("token");
    await storage.delete("pcStartDay");
    hub.closeAll(4001, "bağlantı kaldırıldı");
    return { paired: had };
  },
  // Telefonumu bul: birkaç dakika boyunca aralıklarla sesli bildirim gönderilir (Durable Object alarmıyla).
  async find(hub, body) {
    const storage = hub.state.storage;
    const subs = (await storage.get("subs")) ?? [];
    if (!subs.length) return { subs: 0, sent: 0 };
    await storage.put("find", { until: Date.now() + FIND_MS, n: 0, next: Date.now() });
    const sent = await hub.findRing();
    return { subs: subs.length, sent };
  },
  async findstop(hub, body) {
    const storage = hub.state.storage;
    const had = Boolean(await storage.get("find"));
    await storage.delete("find");
    await hub.schedule();
    if (had) hub.broadcast({ tip: "bulundu" });
    return { stopped: had };
  },
  // Kayıp/çalıntı modu: bilgisayar bağlı kaldıkça aralıklarla fotoğraf, konum ve kilit
  async lost(hub, body) {
    const storage = hub.state.storage;
    const paired = Boolean(await storage.get("token"));
    if (!body.on) {
      const had = Boolean((await storage.get("lost"))?.on);
      await storage.delete("lost");
      await hub.schedule();
      return { paired, stopped: had };
    }
    if (!paired) return { paired: false };
    const online = hub.sockets().length > 0;
    await storage.put("lost", { on: true, since: Date.now(), n: 0, next: online ? Date.now() + 1000 : null });
    await hub.schedule();
    return { paired, online };
  },
  async where(hub, body) {
    const storage = hub.state.storage;
    return { where: (await storage.get("where")) ?? null, lost: Boolean((await storage.get("lost"))?.on) };
  },
  async welcome(hub, body) {
    const storage = hub.state.storage;
    // Aynı anda iki panel açılsa bile yalnız bir tanesi bugünün kartını alır.
    if (!hub.sockets().length) return { show: false };
    const day = dateKey(Date.now());
    return storage.transaction(async tx => {
      if (!(await tx.get("token")) || await tx.get("pcStartDay") !== day ||
          await tx.get("pcWelcomeDay") === day) return { show: false };
      await tx.put("pcWelcomeDay", day);
      return { show: true };
    });
  },
  async status(hub, body) {
    const storage = hub.state.storage;
    await hub.dropOldFiles();
    const paired = Boolean(await storage.get("token")), online = hub.sockets().length > 0;
    const day = dateKey(Date.now());
    const welcome = paired && online && await storage.get("pcStartDay") === day && await storage.get("pcWelcomeDay") !== day;
    const resume = body?.resume ? { resume: (await storage.get(RESUME_KEY)) ?? null } : {};
    const plans = body?.plans ? {
      planner:await readPlans(storage,Date.now()),
      noticeAt:(await storage.get("notices"))?.at(-1)?.at ?? 0,
    } : {};
    const phones = ((await storage.get("subs")) ?? []).filter(isPhone).length;   // Web Push aboneliği olan telefon sayısı
    return { paired, online, phones, ...plans, ...resume, ...(welcome ? { welcome: true } : {}) };
  },
  // Ekran görüntüsü ya da kamera fotoğrafı aldırır, Telegram'daki kimliğini döndürür (/ekran, /kamera). Yalnız bu istek
  // sırasında gelen, istenen türdeki görüntü sayılır.
  async ekranoku(hub, body) {
    if (!(await hub.state.storage.get("token"))) return { paired: false };
    const is = body?.is === "kamera" ? "kamera" : "ekran";
    hub.shot = null;
    hub.shotFrom = is === "kamera" ? "📷 Kamera" : "🖥 Ekran görüntüsü";
    const r = await hub.ask({ is, arg: "" }, hub.slowWait);
    const img = hub.shot;
    hub.shot = null;
    return { paired: true, ...r, img };
  },
  async send(hub, body) {
    const storage = hub.state.storage;
    if (!(await storage.get("token"))) return { paired: false };
    return { paired: true, ...(await hub.ask(body, SLOW_JOBS.includes(body.is) ? hub.slowWait : hub.wait)) };
  },
};
