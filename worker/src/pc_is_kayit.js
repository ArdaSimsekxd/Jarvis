// PcHub.internal işleri: Kısa süreli panel önbelleği, yapay zekâ kotası sayacı ve sorun kaydı.
// Her iş (hub, body) alır; hub PcHub'ın kendisidir (depo hub.state.storage). pc.js bu tabloyu OPS'a ekler; bu dosya pc.js'i içe almaz.
import { addClaude } from "./claude.js";
import { addUse } from "./kota.js";
import { addProblem, problemsSince } from "./sorunlar.js";

export const KAYIT_OPS = {
  // Panelin verileri için kısa süreli depo (KV'nin günlük yazma ve listeleme sınırlarını harcamasın)
  async cget(hub, body) {
    const storage = hub.state.storage;
    const hit = await storage.get(`cache:${body.name}`);
    return hit && hit.exp > Date.now() ? { value: hit.value } : {};
  },
  async cput(hub, body) {
    const storage = hub.state.storage;
    await storage.put(`cache:${body.name}`, { value: body.value, exp: Date.now() + Number(body.ttl) * 1000 });
    return { ok: true };
  },
  // Yapay zekâ kotasının günlük sayacı (kota.js). Durable Object tek tek işlediği için eş zamanlı çağrılarda sayı kaybolmaz.
  async aiuse(hub, body) {
    const storage = hub.state.storage;
    const { state, warn } = addUse(await storage.get("aiuse"), body);
    await storage.put("aiuse", state);
    return { state, warn };
  },
  async aiget(hub, body) {
    const storage = hub.state.storage;
    return { state: (await storage.get("aiuse")) ?? null };
  },
  // Claude'un aylık harcaması (claude.js). usd yoksa yalnız okur.
  async claudeuse(hub, body) {
    const storage = hub.state.storage;
    const r = addClaude(await storage.get("claudeuse"), body);
    if (body.usd) await storage.put("claudeuse", r.state);
    return r;
  },
  // Sorun kaydı (sorunlar.js): her mesajda yazılabilir, bu yüzden KV'de değil burada durur.
  async sorun(hub, body) {
    const storage = hub.state.storage;
    await storage.put("sorunlar", addProblem(await storage.get("sorunlar"), body, Date.now()));
    return { ok: true };
  },
  async sorunlar(hub, body) {
    const storage = hub.state.storage;
    return { items: problemsSince(await storage.get("sorunlar"), Number(body.since) || 0) };
  },
};
