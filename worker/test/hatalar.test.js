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
