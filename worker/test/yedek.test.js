import test from "node:test";
import assert from "node:assert/strict";
import { YEDEK_KEY, buildBackup, cmdYedek, monthKeys, weeklyBackup } from "../src/yedek.js";
import { handleMessage } from "../src/index.js";
import { HELP, trToMs } from "../src/logic.js";
import { readFileSync } from "node:fs";

const SUNDAY = trToMs(2026, 12, 27, 21, 32);   // Pazar
const SECRET = "GIZLI-DEGER-1234";

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init)), lists = [];
  return {
    values, lists,
    async get(k) { return values.get(k) ?? null; },
    async put(k, v) { values.set(k, v); },
    async delete(k) { values.delete(k); },
    async list({ prefix }) { lists.push(prefix); return { keys: [...values.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
  };
}

// Her izinli kayıttan biri, yanında gerçek gibi görünen yasaklı anahtarlar
const full = () => fakeKv({
  "mem:notes": JSON.stringify({ notes: [{ id: 1, text: "not" }] }),
  aklimda: JSON.stringify({ items: [{ id: "a", text: "kitap" }] }),
  devam: JSON.stringify({ courses: { XX101: { days: [{ day: "2026-12-07", hours: 2 }] } } }),
  cikis: JSON.stringify({ durak: "1" }),
  "fit:state": JSON.stringify({ rules: [{ day: 1 }], site: { list: [SECRET] }, slots: [SECRET] }),
  "ai:tanima": JSON.stringify({ note: "tanıma" }),
  takip: JSON.stringify({ items: [] }),
  ani: JSON.stringify({ pages: [{ day: "2026-12-01", text: "anı" }] }),
  "mail:mute": JSON.stringify({ from: [], subject: [] }),
  kargo: JSON.stringify({ items: [] }),
  otobus: JSON.stringify({ stops: [{ id: "1" }] }),
  "harcama:2026-12": JSON.stringify({ next: 2, items: [{ id: 1, kurus: 100 }] }),
  "harcama:2025-12": JSON.stringify({ next: 2, items: [] }),
  "harcama:2025-11": JSON.stringify({ next: 1, items: [SECRET] }),   // 13 aydan eski: girmez
  "final:agirlik:77": JSON.stringify({ vize: 40, final: 60 }),
  "panel:key": SECRET, "kestirme:key": SECRET, "wake:model": SECRET, "ai:history": SECRET, "ai:pending": SECRET,
  "cache:data": SECRET, "sched:canvas": SECRET, "otobus:gecis": SECRET, "ani:img:2026-12-01": SECRET, "mail:recent": SECRET, "panel:inbox": SECRET,
});

test("yedek: yalnız izin listesindeki kişisel kayıtlar girer, gizli anahtarlar ve önbellekler girmez", async () => {
  const kv = full();
  const backup = await buildBackup(kv, SUNDAY, async () => [{ key: "rem:1", at: 1, text: "ilaç", ev: null }]);
  const text = JSON.stringify(backup);
  assert.doesNotMatch(text, new RegExp(SECRET));
  assert.deepEqual(Object.keys(backup.veriler).sort(), ["aklimda", "ani_defteri", "cikis", "devamsizlik", "duraklar", "final_agirliklari", "fitness",
    "hafiza", "harcama", "hatirlatmalar", "kargo", "susturulan_mailler", "takip", "tanima"]);
  assert.deepEqual(backup.veriler.fitness, { rules: [{ day: 1 }] });
  assert.deepEqual(Object.keys(backup.veriler.harcama), ["2026-12", "2025-12"]);
  assert.deepEqual(backup.veriler.final_agirliklari, { 77: { vize: 40, final: 60 } });
  assert.deepEqual(backup.veriler.hatirlatmalar, [{ at: 1, text: "ilaç" }]);
  assert.equal(backup.surum, 1);
  assert.deepEqual(kv.lists, ["final:agirlik:"], "harcama listelenmez; hatırlatmaların tek list'i listReminders'ta");
});

test("yedek: boş kayıtlar atlanır, son 13 ayın anahtarları yıl dönümünü aşar", async () => {
  assert.deepEqual((await buildBackup(fakeKv(), SUNDAY)).veriler, {});
  const keys = monthKeys(trToMs(2027, 1, 3, 12, 0));
  assert.equal(keys.length, 13);
  assert.deepEqual([keys[0], keys[1], keys[12]], ["harcama:2027-01", "harcama:2026-12", "harcama:2026-01"]);
});

function sendCtx(kv, now = SUNDAY, ok = true) {
  const docs = [];
  return { docs, ctx: { kv, now, sendDocument: async (...a) => { docs.push(a); return ok; } } };
}

test("yedek: /yedek JSON dosyası gönderir, açıklamada içerik yazmaz", async () => {
  const { docs, ctx } = sendCtx(full());
  const sent = [];
  await handleMessage({ chat: { id: 1 }, text: "/yedek" }, { ...ctx, chatId: 1, send: async (t) => sent.push(t) });
  assert.match(sent[0], /Yedek dosyası yukarıda/);
  const [name, body, caption, type] = docs[0];
  assert.equal(name, "jarvis-yedek-2026-12-27.json");
  assert.equal(type, "application/json");
  assert.equal(JSON.parse(body).veriler.aklimda.items[0].text, "kitap");
  assert.match(caption, /^💾 Jarvis yedeği · 2026-12-27\n/);
  assert.doesNotMatch(caption, /kitap|not|ilaç/);
  assert.match(await cmdYedek("", { ...ctx, panelChat: true }), /Telegram'a gönderildi/);
  assert.match(await cmdYedek("", { ...sendCtx(full(), SUNDAY, false).ctx }), /gönderemedim/);
  assert.match(await cmdYedek("", { kv: fakeKv(), now: SUNDAY }), /Telegram bağlantısı yok/);
});

test("yedek: haftalık yedek pazar 21:30'dan sonra bir kez gider, başarısızsa yeniden denenir", async () => {
  const kv = full();
  const fail = sendCtx(kv, SUNDAY, false);
  assert.deepEqual(await weeklyBackup(fail.ctx), { skipped: "gönderilemedi" });
  assert.equal(kv.values.get(YEDEK_KEY), undefined);
  const { docs, ctx } = sendCtx(kv, SUNDAY + 2 * 60000);
  assert.deepEqual(await weeklyBackup(ctx), { sent: true });
  assert.equal(kv.values.get(YEDEK_KEY), "2026-12-27");
  assert.deepEqual(await weeklyBackup({ ...ctx, now: SUNDAY + 4 * 60000 }), { skipped: "gönderildi" });
  assert.equal(docs.length, 1);
  for (const now of [trToMs(2026, 12, 27, 21, 40), trToMs(2026, 12, 27, 21, 28), trToMs(2026, 12, 27, 22, 2), trToMs(2026, 12, 26, 21, 32)]) {
    const other = sendCtx(fakeKv(), now);
    assert.deepEqual(await weeklyBackup(other.ctx), { skipped: "zamanı değil" });
    assert.equal(other.docs.length, 0);
  }
});

test("yedek: yardımda ve komut menüsünde", () => {
  assert.match(HELP, /\/yedek/);
  assert.match(readFileSync(new URL("../../scripts/deploy_worker.sh", import.meta.url), "utf8"), /"command":"yedek"/);
});
