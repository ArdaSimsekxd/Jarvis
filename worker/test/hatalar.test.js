import test from "node:test";
import assert from "node:assert/strict";
import { MAX_MISSES, MISS_KEY, cmdHatalar, loadMisses, noteMiss } from "../src/hatalar.js";

const fakeKv = () => {
  const m = new Map();
  return { m, get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } };
};
const history = [{ u: "1. duraktan 250 ne zaman geçiyor?", a: "Sistemimde veri yok." }];

test("hatalar: 'yanlış anladın' önceki turu kaydeder, sıradan mesaj kaydetmez", async () => {
  const kv = fakeKv();
  assert.equal(await noteMiss(kv, "teşekkürler", history, 1), false);
  assert.equal(await noteMiss(kv, "Yanlış anladın, otobüsü sordum", [], 1), false, "önceki tur yoksa kayıt yok");
  assert.equal(await noteMiss(kv, "Yanlış anladın, otobüsü sordum", history, 1), true);
  assert.equal(await noteMiss(kv, "onu sormadım ki", history, 2), true);
  const list = await loadMisses(kv);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], { at: 1, u: history[0].u, a: history[0].a, why: "Yanlış anladın, otobüsü sordum" });
});

test("hatalar: liste sınırlı, /hatalar gösterir ve siler", async () => {
  const kv = fakeKv();
  for (let i = 0; i < MAX_MISSES + 5; i++) await noteMiss(kv, "alakasız", history, i);
  assert.equal((await loadMisses(kv)).length, MAX_MISSES);
  const shown = await cmdHatalar("", { kv });
  assert.match(shown, /Yanlış anladığım mesajlar<\/b> \(50, son 10\)/);
  assert.match(shown, /Sen: 1\. duraktan 250/);
  assert.match(await cmdHatalar("sil", { kv }), /silindi/);
  assert.equal(kv.m.has(MISS_KEY), false);
  assert.match(await cmdHatalar("", { kv }), /Kayıtlı bir yanlış anlama yok/);
});

test("öğretilen soru yeniden sorulunca model çağırmadan güncel veriyi alır", async () => {
  const { converse, HISTORY_KEY } = await import("../src/brain.js");
  const kv = fakeKv();
  const ctx = { kv, now: Date.now(), ai: { chat: assert.fail } };
  await noteMiss(kv, "yanlış anladın", [{ u: "Yarın okul kaçta?", a: "Bilmiyorum" }], ctx.now);
  assert.match(await cmdHatalar("öğret 1 /dersler yarın", ctx), /✅/);
  const run = async c => {
    assert.deepEqual(c, { command: "dersler", args: "yarin" });
    return "özel sonuç";
  };
  assert.deepEqual(await converse("YARIN   OKUL KACTA!", ctx, run), ["özel sonuç"]);
  assert.doesNotMatch(kv.m.get(HISTORY_KEY), /özel sonuç/);
  assert.match(await cmdHatalar("", ctx), /Öğretilen/);
});

test("talep oluşturma, iptal ve bozuk KV eşlemeleri çalıştırılamaz", async () => {
  const { learnedRead } = await import("../src/hatalar.js");
  const kv = fakeKv(), ctx = { kv };
  await noteMiss(kv, "alakasız", history, 1);
  for (const target of ["/fitness salı 13:00", "/fitness iptal yarın", "/aklimda sil 1", "/tanima sil", "/dersler yarın /sil 1"]) {
    assert.doesNotMatch(await cmdHatalar("öğret 1 " + target, ctx), /✅/);
  }
  kv.m.set(MISS_KEY, JSON.stringify([{ ...history[0], route: "/fitness dene" }]));
  assert.equal(await learnedRead(kv, history[0].u), null);
});

test("öğretilen eşleşme başka soruya uygulanmaz, güncellenir ve unutulur", async () => {
  const { learnedRead } = await import("../src/hatalar.js");
  const kv = fakeKv(), ctx = { kv };
  const q = [{ u: "Spor planım?", a: "x" }];
  await noteMiss(kv, "yanlış anladın", q, 1);
  await cmdHatalar("ogret 1 /fitness", ctx);
  assert.equal((await learnedRead(kv, q[0].u)).command, "fitness");
  assert.equal(await learnedRead(kv, "Spor planım yarın?"), null);
  await noteMiss(kv, "alakasız", q, 2);
  await cmdHatalar("öğret 1 /hatirlatmalar", ctx);
  assert.equal((await learnedRead(kv, q[0].u)).command, "hatirlatmalar");
  await cmdHatalar("unut 1", ctx);
  assert.equal(await learnedRead(kv, q[0].u), null);
});

test("okuma hatasında geçmişin üzerine yazılmaz", async () => {
  const kv = fakeKv();
  kv.get = async () => { throw new Error("offline"); };
  assert.match(await cmdHatalar("öğret 1 /fitness", { kv }), /erişemedim/);
  assert.equal(kv.m.size, 0);
});
