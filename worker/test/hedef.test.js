import test from "node:test";
import assert from "node:assert/strict";
import { PcHub } from "../src/pc.js";
import { handleMessage } from "../src/index.js";
import { trToMs } from "../src/logic.js";
import { goalRequest, getGoal } from "../src/hedef.js";

function setup() {
  const data = new Map(), replies = [];
  let queue = Promise.resolve();
  const storage = {
    get: async key => data.get(key), put: async (k,v) => data.set(k,v), delete: async k => data.delete(k),
    transaction: fn => queue = queue.then(() => fn(storage)),
  };
  const hub = new PcHub({ storage, getWebSockets: () => [] }, {});
  const ctx = {
    pc: { call: (op, body) => hub.internal(op, body) }, now: trToMs(2026, 12, 14, 10), chatId: 42,
    kv: { get: async () => null }, send: async t => replies.push(t),
    schedule: { 2: [] }, canvas: true, homework: async () => [], reminders: { pending: async () => [] },
  };
  const ask = async text => {
    await handleMessage({ chat: { id: 42 }, text }, ctx);
    return replies.at(-1);
  };
  return { ctx, ask };
}

test("proje açıkça seçilir, tamamlanan ilk adım ertesi gün de önerilmez", async () => {
  const { ctx, ask } = setup();
  assert.match(await ask("Bu haftaki hedefim ne?"), /seçilmiş bir hedef yok/);
  await ask("Haftalık hedefim Cüzdan yapmak, ilk adımım Kalıbı çiz");
  assert.match(await ask("30 dakikam var, ne yapayım?"), /10:00–10:30[\s\S]*Kalıbı çiz/);
  assert.match(await ask("/hedef kaydet A | B"), /zaten/);
  await ask("/devam kaydet Kalıbı çiz");
  assert.match(await ask("Hedef adımımı tamamladım."), /İlk adım tamamlandı/);
  assert.doesNotMatch(await ask("/simdi"), /Kalıbı/);
  ctx.now += 86400000;
  assert.doesNotMatch(await ask("/simdi"), /Kalıbı/);
  assert.match(await ask("/hedef kapat"), /kapattım/);
  assert.equal(await getGoal(ctx), null);
});

test("alışkanlık aynı gün bir kez sayılır, Türkiye gece yarısında açılır, pazartesi yenilenmez", async () => {
  const { ctx, ask } = setup();
  ctx.now = trToMs(2027, 1, 2, 23, 59);
  assert.match(await ask("Haftalık hedefim 70 sayfa okumak, her gün 10 sayfa oku"), /Her gün · 10 sayfa/);
  await ask("/hedef bitti");
  assert.match(await ask("/hedef bitti"), /gün sayısı · 1/);
  ctx.now += 60000;
  assert.match(await ask("/simdi"), /10 sayfa/);
  assert.match(await ask("/hedef bitti"), /gün sayısı · 2/);
  assert.doesNotMatch(await ask("/simdi"), /10 sayfa/);
  ctx.now += 86400000;
  assert.equal(await getGoal(ctx), null);
  assert.doesNotMatch(await ask("/simdi"), /10 sayfa/);
  assert.match(await ask("/hedef kaydet Yeni | Bir deneme"), /Bir deneme/);
});

test("teslim, eksik takvim ve kısa süre kişisel hedefin önündedir", async () => {
  const { ctx, ask } = setup();
  await ask("/hedef günlük Okuma | Kitap oku");
  assert.doesNotMatch(await ask("/simdi 5"), /Kitap/);
  ctx.canvas = false;
  assert.match(await ask("/simdi"), /doğrulayamadım/);
  ctx.canvas = true;
  ctx.homework = async () => [{ due: ctx.now + 3600000, course: "EE", name: "Rapor" }];
  assert.match(await ask("/simdi"), /Rapor/);
  assert.doesNotMatch(await ask("/simdi"), /Kitap/);
});

test("yanlış biçim ve sorular kayıt oluşturmaz, HTML korunur", async () => {
  const { ctx, ask } = setup();
  for (const q of ["Hedefim ne olsun?", "Haftalık hedefim spor, ilk adımım koşmak mı?", "Bitti"]) assert.equal(goalRequest(q), null);
  await ask("/hedef kaydet Sadece başlık");
  await ask("/hedef kaydet A | " + "x".repeat(101));
  assert.equal(await getGoal(ctx), null);
  assert.match(await ask("/hedef kaydet A&B | <B>"), /A&amp;B[\s\S]*&lt;B&gt;/);
});

test("iki cihaz aynı anda hedef seçerse tek kayıt kalır, eski sürüm kapatamaz", async () => {
  const { ctx } = setup();
  const save = title => ctx.pc.call("goal", { now: ctx.now, action: "save", expected: null, title, step: "oku" });
  const results = await Promise.all([save("A"), save("B")]);
  assert.equal(results.filter(r => r.error).length, 1);
  const expected = (await getGoal(ctx)).id;
  await ctx.pc.call("goal", { action: "done", expected, now: ctx.now });
  assert.ok((await ctx.pc.call("goal", { action: "close", expected, now: ctx.now })).error);
  assert.equal((await getGoal(ctx)).days.length, 1);
});

test("başarısız kayda başarı yanıtı verilmez", async () => {
  const { ctx, ask } = setup();
  ctx.pc.call = async (_, body) => {
    if (body.action === "get") return { item: null };
    throw new Error("offline");
  };
  assert.match(await ask("/hedef kaydet Kitap | Oku"), /doğrulayamadım/);
});

test("hafta dönünce /hedef yalnız geçen haftanın hedefini ve ilerlemesini gösterir; yeni hedef ancak açık komutla", async () => {
  const { ctx, ask } = setup();
  ctx.now = trToMs(2026, 12, 19, 21, 0);   // Cumartesi
  await ask("/hedef günlük 70 sayfa <oku> | 10 sayfa oku");
  await ask("/hedef bitti");
  ctx.now = trToMs(2026, 12, 20, 23, 59);   // Pazar, haftanın son dakikası
  await ask("/hedef bitti");
  assert.match(await ask("/hedef"), /🎯 Bu hafta · 70 sayfa &lt;oku&gt;[\s\S]*gün sayısı · 2/);
  ctx.now = trToMs(2026, 12, 21, 0, 0);   // Pazartesi 00:00
  const monday = [
    "Bu hafta seçilmiş bir hedef yok.",
    "Geçen haftanın hedefi · 70 sayfa &lt;oku&gt; · her gün 10 sayfa oku (2 gün tamamlandı).",
    "Aynı hedefle devam: <code>/hedef günlük 70 sayfa &lt;oku&gt; | 10 sayfa oku</code>",
  ].join("\n");
  assert.equal(await ask("/hedef"), monday);
  assert.equal(await ask("Bu haftaki hedefim ne?"), monday);
  assert.equal(await getGoal(ctx), null, "yeni hafta kendiliğinden kurulmaz");
  assert.equal(await ask("/hedef bitti"), "Bu hafta seçilmiş bir hedef yok.", "geçen haftaya işaret yazılmaz");
  assert.equal(await ask("/hedef"), monday, "kayıt değişmedi");
  assert.match(await ask("/hedef günlük 70 sayfa oku | 10 sayfa oku"), /🎯 Bu hafta · 70 sayfa oku[\s\S]*gün sayısı · 0/);
  assert.equal((await getGoal(ctx)).days.length, 0);
});

test("geçen haftanın proje hedefi, kapatılmış ve daha eski hedef", async () => {
  const { ctx, ask } = setup();
  ctx.now = trToMs(2026, 12, 15, 10, 0);
  await ask("/hedef kaydet Cüzdan | Kalıbı çiz");
  ctx.now = trToMs(2026, 12, 22, 10, 0);   // bir hafta sonra
  assert.match(await ask("/hedef"), /Geçen haftanın hedefi · Cüzdan · ilk adım Kalıbı çiz \(ilk adım tamamlanmadı\)\.\nAynı hedefle devam: <code>\/hedef kaydet Cüzdan \| Kalıbı çiz<\/code>$/);
  ctx.now = trToMs(2026, 12, 29, 10, 0);   // iki hafta sonra: gösterilmez
  assert.match(await ask("/hedef"), /^Bu hafta seçilmiş bir hedef yok\.\nÖrnek · /);
  // Kapatılan hedef ertesi hafta gösterilmez
  const closed = setup();
  closed.ctx.now = trToMs(2026, 12, 18, 10, 0);
  await closed.ask("/hedef kaydet A | B");
  await closed.ask("/hedef bitti");
  await closed.ask("/hedef kapat");
  closed.ctx.now = trToMs(2026, 12, 21, 10, 0);
  assert.match(await closed.ask("/hedef"), /^Bu hafta seçilmiş bir hedef yok\.\nÖrnek · /);
  assert.doesNotMatch(await closed.ask("/hedef"), /Geçen haftanın/);
});
