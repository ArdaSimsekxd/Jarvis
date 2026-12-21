import test from "node:test";
import assert from "node:assert/strict";
import { RESTORE_KEY, YEDEK_KEY, applyRestore, buildBackup, cmdYedek, isBackupFile, monthKeys, parseBackup, previewRestore, weeklyBackup } from "../src/yedek.js";
import { PENDING_KEY } from "../src/logic.js";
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

// ---- Geri yükleme ----
const LATER = SUNDAY + 3600000;
function restoreCtx(kv, now = SUNDAY, reminders = []) {
  const list = [...reminders];
  return {
    list,
    ctx: {
      kv, now, maxReminders: 100,
      reminders: async () => list,
      saveReminder: async (at, text, ev) => { list.push({ at, text, ev }); },
    },
  };
}
const fileOf = async (kv) => JSON.stringify(await buildBackup(kv, SUNDAY, async () => [{ at: LATER, text: "ilaç", ev: null }, { at: 5, text: "eski" }]));

test("geri yükleme: yedek alınıp boş KV'ye yüklenince aynı kayıtlar döner, onaysız hiçbir şey yazılmaz", async () => {
  const src = full();
  const file = await fileOf(src);
  const kv = fakeKv();
  const { list, ctx } = restoreCtx(kv);
  const summary = await previewRestore(file, ctx);
  assert.match(summary, /Hafıza: şu an boş, eklenir/);
  assert.match(summary, /Harcama: 2 ay/);
  assert.match(summary, /Hatırlatmalar: 1 eklenir, atlanan: 1 geçmiş/);
  assert.doesNotMatch(summary, /kitap|ilaç|100|kurus/);
  assert.deepEqual([...kv.values.keys()].sort(), [PENDING_KEY, RESTORE_KEY].sort(), "onaydan önce yalnız bekleyen iş");
  assert.match(await applyRestore(ctx), /Yedek geri yüklendi: 14 kayıt yazıldı, 1 hatırlatma eklendi/);
  for (const key of ["mem:notes", "aklimda", "devam", "harcama:2026-12", "final:agirlik:77", "otobus"]) assert.equal(kv.values.get(key), src.values.get(key), key);
  assert.deepEqual(JSON.parse(kv.values.get("fit:state")), { rules: [{ day: 1 }] });
  assert.equal(kv.values.get("panel:key"), undefined);
  assert.deepEqual(list, [{ at: LATER, text: "ilaç", ev: null }]);
  assert.equal(kv.values.get(RESTORE_KEY), undefined);
  assert.match(await applyRestore(ctx), /Onay bekleyen bir yedek yok/);
});

test("geri yükleme: bilinmeyen ad, yanlış sürüm, bozuk JSON ve biçimsiz kayıt bütün dosyayı reddeder", async () => {
  const ok = { surum: 1, tarih: "x", veriler: { aklimda: { items: [] } } };
  const bad = [
    "{bozuk", JSON.stringify({ ...ok, surum: 2 }), JSON.stringify({ surum: 1 }),
    JSON.stringify({ ...ok, veriler: { aklimda: {}, "panel:key": "x" } }),
    JSON.stringify({ ...ok, veriler: { harcama: { "2026-13": {} } } }),
    JSON.stringify({ ...ok, veriler: { final_agirliklari: { abc: {} } } }),
    JSON.stringify({ ...ok, veriler: { hatirlatmalar: [{ at: "yarın", text: "x" }] } }),
    JSON.stringify({ ...ok, veriler: { fitness: { rules: [], site: {} } } }),
    JSON.stringify({ ...ok, veriler: { aklimda: null } }),
  ];
  for (const text of bad) {
    assert.ok(parseBackup(text).error, text);
    const kv = fakeKv({ aklimda: "eski" });
    assert.match(await previewRestore(text, restoreCtx(kv).ctx), /Geri yüklemedim/);
    assert.deepEqual([...kv.values.keys()], ["aklimda"]);
  }
  assert.ok(parseBackup(JSON.stringify(ok)).data);
});

test("geri yükleme: üstüne yazma uyarısı, fit:state önbelleği korunur, kopya ve 100 sınırı", async () => {
  const kv = fakeKv({ aklimda: "{}", "fit:state": JSON.stringify({ rules: [], site: { list: [1] } }) });
  const many = Array.from({ length: 3 }, (_, i) => ({ at: LATER + i, text: `h${i}` }));
  const file = JSON.stringify({ surum: 1, tarih: new Date(SUNDAY).toISOString(), veriler: { aklimda: { items: [] }, fitness: { rules: [{ day: 2 }] }, hatirlatmalar: many } });
  const existing = [{ at: LATER, text: "h0" }, ...Array.from({ length: 98 }, (_, i) => ({ at: LATER + 100 + i, text: `x${i}` }))];
  const { list, ctx } = restoreCtx(kv, SUNDAY, existing);
  const summary = await previewRestore(file, ctx);
  assert.match(summary, /Aklımda: mevcut kaydın üzerine yazılır/);
  assert.match(summary, /Hatırlatmalar: 1 eklenir, atlanan: 1 zaten var, 1 sınır \(100\) yüzünden/);
  assert.match(await applyRestore(ctx), /1 hatırlatma eklendi\.\n1 hatırlatma 100 sınırı yüzünden eklenmedi/);
  assert.equal(list.length, 100);
  assert.deepEqual(JSON.parse(kv.values.get("fit:state")), { rules: [{ day: 2 }], site: { list: [1] } });
});

test("geri yükleme: evet yazar, hayır bekleyen yedeği siler", async () => {
  const file = JSON.stringify({ surum: 1, tarih: "", veriler: { aklimda: { items: [1] } } });
  const kv = fakeKv();
  const sent = [];
  const base = { kv, now: SUNDAY, chatId: 1, send: async (t) => sent.push(t), id: () => "a1" };
  await previewRestore(file, restoreCtx(kv).ctx);
  await handleMessage({ chat: { id: 1 }, text: "hayır" }, base);
  assert.match(sent.at(-1), /vazgeçtim/);
  assert.equal(kv.values.get(RESTORE_KEY), undefined);
  assert.equal(kv.values.get("aklimda"), undefined);
  await previewRestore(file, restoreCtx(kv).ctx);
  await handleMessage({ chat: { id: 1 }, text: "evet" }, base);
  assert.match(sent.at(-1), /Yedek geri yüklendi: 1 kayıt/);
  assert.equal(kv.values.get("aklimda"), JSON.stringify({ items: [1] }));
});

test("geri yükleme: Telegram'daki yedek dosyası özet alır, başka belge eski cevabı alır", async () => {
  const kv = fakeKv(), sent = [], files = [];
  const file = JSON.stringify({ surum: 1, tarih: "", veriler: { aklimda: { items: [] } } });
  const ctx = { kv, now: SUNDAY, chatId: 1, telegram: true, send: async (t) => sent.push(t), tgFile: async (id, max) => { files.push([id, max]); return new TextEncoder().encode(file); } };
  await handleMessage({ chat: { id: 1 }, document: { file_id: "f1", file_name: "jarvis-yedek-2026-12-27.json", mime_type: "application/json" } }, ctx);
  assert.match(sent[0], /Yedek geri yükleme/);
  assert.deepEqual(files, [["f1", 1024 * 1024]]);
  await handleMessage({ chat: { id: 1 }, document: { file_id: "f2", file_name: "rapor.pdf", mime_type: "application/pdf" } }, ctx);
  assert.match(sent[1], /Dosyaları henüz saklayamıyorum/);
  assert.equal(files.length, 1);
});

// İnceleme düzeltmeleri: tanıma günlüğü yedeğe girmez, harcama ayları ömrünü korur, yeniden adlandırılan dosya tanınır
test("yedek: tanıma günlüğü (sohbet cümleleri) yedeğe girmez, geri yüklemede mevcut günlük kalır", async () => {
  const src = fakeKv({ "ai:tanima": JSON.stringify({ text: "not", fixed: ["a"], log: [{ u: "SOHBET CÜMLESİ", a: "cevap" }] }) });
  const file = JSON.stringify(await buildBackup(src, SUNDAY, async () => []));
  assert.doesNotMatch(file, /SOHBET CÜMLESİ/);
  assert.deepEqual(JSON.parse(file).veriler.tanima, { text: "not", fixed: ["a"] });
  const kv = fakeKv({ "ai:tanima": JSON.stringify({ text: "eski", log: [{ u: "yeni tur", a: "x" }] }) });
  const { ctx } = restoreCtx(kv);
  await previewRestore(file, ctx);
  await applyRestore(ctx);
  assert.deepEqual(JSON.parse(kv.values.get("ai:tanima")), { text: "not", fixed: ["a"], log: [{ u: "yeni tur", a: "x" }] });
});

test("yedek: geri yüklenen harcama ayı 400 günlük ömürle yazılır", async () => {
  const file = JSON.stringify(await buildBackup(full(), SUNDAY, async () => []));
  const kv = fakeKv(), puts = [];
  const put = kv.put;
  kv.put = async (k, v, o) => { puts.push([k, o]); return put(k, v); };
  const { ctx } = restoreCtx(kv);
  await previewRestore(file, ctx);
  await applyRestore(ctx);
  assert.deepEqual(puts.filter(([k]) => k.startsWith("harcama:")).map(([, o]) => o), [{ expirationTtl: 400 * 24 * 3600 }, { expirationTtl: 400 * 24 * 3600 }]);
});

test("yedek: tarayıcının '(1)' eklediği dosya adı da yedek sayılır", () => {
  assert.equal(isBackupFile({ file_name: "jarvis-yedek-2026-12-27 (1).json" }), true);
  assert.equal(isBackupFile({ file_name: "jarvis-yedek-2026-12-27.json" }), true);
  assert.equal(isBackupFile({ file_name: "baska (1).json" }), false);
});

test("yedek: harcama bütçesi yedeğe girer, geri yüklenir; bozuk bütçe bütün dosyayı reddeder", async () => {
  const b = { aylik: 300000, kat: { yemek: { ad: "yemek", kurus: 120000 } } };
  const file = JSON.stringify(await buildBackup(fakeKv({ butce: JSON.stringify(b) }), SUNDAY, async () => []));
  assert.deepEqual(JSON.parse(file).veriler.harcama_butce, b);
  const kv = fakeKv();
  const { ctx } = restoreCtx(kv);
  assert.match(await previewRestore(file, ctx), /Harcama bütçesi: şu an boş, eklenir/);
  await applyRestore(ctx);
  assert.deepEqual(JSON.parse(kv.values.get("butce")), b);
  for (const bad of [{ aylik: -5 }, { aylik: 1.5 }, { kat: { x: { ad: "x", kurus: 0 } } }, { kat: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, { ad: "k", kurus: 1 }])) }, "3000"]) {
    assert.match(parseBackup(JSON.stringify({ surum: 1, veriler: { harcama_butce: bad } })).error, /Harcama bütçesi beklenen biçimde değil/, JSON.stringify(bad));
  }
});

test("yedek: düzenli ödemeler yedeğe girer, geri yüklenir; bozuk kayıt bütün dosyayı reddeder", async () => {
  const o = { next: 2, items: [{ id: 1, ad: "kira", kurus: 500000, kat: "kira", gun: 31, paid: ["2026-12"] }] };
  const file = JSON.stringify(await buildBackup(fakeKv({ odeme: JSON.stringify(o) }), SUNDAY, async () => []));
  assert.deepEqual(JSON.parse(file).veriler.duzenli_odemeler, o);
  const kv = fakeKv();
  const { ctx } = restoreCtx(kv);
  assert.match(await previewRestore(file, ctx), /Düzenli ödemeler: şu an boş, eklenir/);
  await applyRestore(ctx);
  assert.deepEqual(JSON.parse(kv.values.get("odeme")), o);
  const item = o.items[0];
  // Eski biçim (bas ve harc yok) ve yeni biçim ikisi de geçer
  const yeni = { next: 2, items: [{ ...item, bas: "2026-11-20", harc: { "2026-12": "2026-12:4" } }] };
  assert.equal(parseBackup(JSON.stringify({ surum: 1, veriler: { duzenli_odemeler: yeni } })).error, undefined);
  for (const bad of [{ ...item, gun: 32 }, { ...item, gun: 0 }, { ...item, kurus: -1 }, { ...item, ad: 5 }, { ...item, paid: ["2026-13"] },
    { ...item, bas: "dün" }, { ...item, harc: "2026-12:4" }, { ...item, harc: ["2026-12:4"] }, { ...item, harc: { "2026-12": "x" } }, { ...item, harc: { "2026-13": "2026-12:4" } }]) {
    assert.match(parseBackup(JSON.stringify({ surum: 1, veriler: { duzenli_odemeler: { next: 2, items: [bad] } } })).error, /Düzenli ödemeler beklenen biçimde değil/, JSON.stringify(bad));
  }
  const many = { next: 22, items: Array.from({ length: 21 }, (_, i) => ({ ...item, id: i + 1 })) };
  assert.match(parseBackup(JSON.stringify({ surum: 1, veriler: { duzenli_odemeler: many } })).error, /Düzenli ödemeler/);
});
