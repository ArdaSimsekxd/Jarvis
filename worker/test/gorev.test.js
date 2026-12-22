import assert from "node:assert/strict";
import { test } from "node:test";
import { GOREV_KEY, KEEP_DONE, MAX_OPEN, MAX_STEPS, cmdGorev, loadTasks } from "../src/gorev.js";
import { HELP, trToMs } from "../src/logic.js";
import { buildBackup, parseBackup } from "../src/yedek.js";

// Bütün değerler uydurmadır (repo herkese açık).
const NOW = trToMs(2026, 12, 22, 10, 0);   // 22.12.2026 salı
function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
}
const ctxAt = (now = NOW, kv = fakeKv()) => ({ now, kv });
const stored = (ctx) => JSON.parse(ctx.kv.values.get(GOREV_KEY));

test("görev: ekle, adım ekle, ayrıntı ve liste; yapay zekâ gerekmez", async () => {
  const ctx = ctxAt();
  assert.match(await cmdGorev("", ctx), /^Açık görev yok\./);
  assert.equal(await cmdGorev("ekle EE452 projesi | cuma", ctx),
    "🎯 #1 <b>EE452 projesi</b> · son gün 25.12.\nAdımları ekle: <code>/gorev adim 1 İlk adım | 30</code>");
  assert.equal(await cmdGorev("adim 1 Literatür tara | 60", ctx), "➕ #1 <b>EE452 projesi</b>\n▫️ 1. Literatür tara · 60 dk");
  assert.equal(await cmdGorev("adım 1 Raporu yaz", ctx), "➕ #1 <b>EE452 projesi</b>\n▫️ 2. Raporu yaz");
  assert.equal(await cmdGorev("1", ctx), "#1 <b>EE452 projesi</b> · son gün 25.12 (3 gün) · 0/2 adım\n▫️ 1. Literatür tara · 60 dk\n▫️ 2. Raporu yaz");
  await cmdGorev("ekle Burs başvurusu | yarın", ctx);
  // Son güne göre sıralı; sıradaki adım gösterilir
  assert.equal(await cmdGorev("", ctx), [
    "🎯 <b>Görevler</b>",
    "#2 <b>Burs başvurusu</b> · son gün yarın · adım yok",
    "#1 <b>EE452 projesi</b> · son gün 25.12 (3 gün) · 0/2 adım\n   Sıradaki: Literatür tara",
    "Ayrıntı: <code>/gorev 2</code>",
  ].join("\n"));
  assert.deepEqual(stored(ctx).items[0], { id: 1, hedef: "EE452 projesi", son: "2026-12-25", bas: "2026-12-22",
    adimlar: [{ n: 1, metin: "Literatür tara", dk: 60 }, { n: 2, metin: "Raporu yaz" }] });
});

test("görev: hatalı girdiler hiçbir şey yazmaz", async () => {
  const ctx = ctxAt();
  for (const bad of ["ekle EE452 projesi", "ekle | cuma", "ekle X | dün", "ekle X | 30.02", "ekle X | 2028-01-05", "ekle X | cuma | fazla", `ekle ${"a".repeat(101)} | cuma`]) {
    await cmdGorev(bad, ctx);
    assert.equal(ctx.kv.values.has(GOREV_KEY), false, bad);
  }
  await cmdGorev("ekle X | bugün", ctx);
  const before = ctx.kv.values.get(GOREV_KEY);
  for (const bad of ["adim 9 Bir şey", "adim 1", "adim 1 Bir şey | 3", "adim 1 Bir şey | 601", "adim 1 Bir şey | yarım saat", "tamam 1 5", "tamam 1", "bitti", "sil 7", "sil 1 evet", "uçur 1"]) {
    await cmdGorev(bad, ctx);
    assert.equal(ctx.kv.values.get(GOREV_KEY), before, bad);
  }
  assert.match(await cmdGorev("ekle x | cuma", ctx), /zaten açık bir görev/);
  assert.match(await cmdGorev("ekle X | 05.01", ctx), /zaten açık/, "adı aynı, tarihi farklı da olsa");
});

test("görev: sınırlar; yıl dönümünde son gün yılıyla yazılır", async () => {
  const ctx = ctxAt();
  for (let i = 1; i <= MAX_OPEN; i += 1) await cmdGorev(`ekle Görev ${i} | 05.01`, ctx);
  assert.match(await cmdGorev("1", ctx), /son gün 05\.01\.2027 \(14 gün\)/);
  assert.match(await cmdGorev("ekle Fazla | cuma", ctx), /En fazla 5 açık görev/);
  for (let i = 1; i <= MAX_STEPS; i += 1) await cmdGorev(`adim 1 Adım ${i}`, ctx);
  assert.match(await cmdGorev("adim 1 Bir fazla", ctx), /en fazla 12 adım/);
  assert.equal(stored(ctx).items[0].adimlar.length, MAX_STEPS);
});

test("görev: adım tamamlama, kapatma ve onaylı silme", async () => {
  const ctx = ctxAt();
  await cmdGorev("ekle EE452 projesi | cuma", ctx);
  await cmdGorev("adim 1 Literatür tara", ctx);
  await cmdGorev("adim 1 Raporu yaz", ctx);
  assert.equal(await cmdGorev("tamam 1 1", ctx), "✅ 1. Literatür tara\nSıradaki: Raporu yaz");
  assert.match(await cmdGorev("tamam 1 1", ctx), /zaten bitmiş/);
  assert.equal(await cmdGorev("tamam 1 2", ctx), "✅ 2. Raporu yaz\nBütün adımlar bitti. Görevi kapat: <code>/gorev bitti 1</code>");
  assert.equal(await cmdGorev("bitti 1", ctx), "🏁 <b>EE452 projesi</b> kapandı.");
  assert.match(await cmdGorev("", ctx), /^Açık görev yok/, "biten görev listede yok");
  assert.match(await cmdGorev("1", ctx), /Kapandı: bugün/, "ayrıntısı duruyor");
  assert.match(await cmdGorev("adim 1 Yeni", ctx), /kapandı/);

  await cmdGorev("ekle Burs | cuma", ctx);
  await cmdGorev("adim 2 Form doldur", ctx);
  assert.equal(await cmdGorev("bitti 2", ctx), "🏁 <b>Burs</b> kapandı (1 adım işaretlenmeden).");
  await cmdGorev("ekle Staj | cuma", ctx);
  assert.match(await cmdGorev("sil 3", ctx), /geri alınamaz\. Onay: <code>\/gorev sil 3 onayla<\/code>$/);
  assert.equal(stored(ctx).items.length, 3, "onaysız silinmez");
  assert.equal(await cmdGorev("sil 3 onayla", ctx), "🗑 <b>Staj</b> görevi silindi.");
  assert.deepEqual(stored(ctx).items.map((x) => x.id), [1, 2]);
  await cmdGorev("ekle Yeni | cuma", ctx);
  assert.equal(stored(ctx).items.at(-1).id, 4, "numara yeniden kullanılmaz");
});

test("görev: süresi geçen açık görev işaretlenir; biten görevlerden son 10'u kalır", async () => {
  const ctx = ctxAt();
  await cmdGorev("ekle Eski | yarın", ctx);
  assert.match(await cmdGorev("", { ...ctx, now: NOW + 3 * 86400000 }), /son gün 23\.12, süresi geçti/);
  for (let i = 0; i < KEEP_DONE + 2; i += 1) {
    await cmdGorev(`ekle İş ${i} | cuma`, ctx);
    await cmdGorev(`bitti ${i + 2}`, { ...ctx, now: NOW + i * 60000 });
  }
  const s = await loadTasks(ctx.kv);
  assert.equal(s.items.filter((x) => x.bitti).length, KEEP_DONE);
  assert.ok(s.items.some((x) => x.id === 1 && !x.bitti), "açık görev budanmaz");
});

test("görev: bozuk kayıt boş sayılır; yardım ve yedek", async () => {
  assert.deepEqual(await loadTasks(fakeKv({ [GOREV_KEY]: "{bozuk" })), { next: 1, items: [] });
  assert.match(HELP, /\/gorev — son tarihli/);
  const kv = fakeKv();
  await cmdGorev("ekle EE452 projesi | cuma", ctxAt(NOW, kv));
  const backup = await buildBackup(kv, NOW, async () => []);
  assert.deepEqual(backup.veriler.gorevler.items.map((x) => x.hedef), ["EE452 projesi"]);
  assert.ok(parseBackup(JSON.stringify(backup)).data);
  const broken = structuredClone(backup);
  broken.veriler.gorevler.items[0].son = "cuma";
  assert.match(parseBackup(JSON.stringify(broken)).error, /Görevler/);
});
