import test from "node:test";
import assert from "node:assert/strict";
import { handleMessage } from "../src/index.js";
import { trToMs } from "../src/logic.js";

function setup() {
  const data = new Map([["study:review:2026-12-31", '["1:1","1:2","2:1"]']]);
  const ctx = {
    chatId: 4, now: trToMs(2026, 12, 31, 23, 59),
    kv: { get: async k => data.get(k) ?? null, put: async (k, v) => data.set(k, v) },
  };
  const ask = async text => {
    let reply;
    await handleMessage({ chat: { id: 4 }, text }, { ...ctx, send: async t => { reply = t; } });
    return reply;
  };
  return { ask, ctx, data, answer: () => JSON.parse(data.get("study:answer:2026-12-31") ?? "null") };
}

test("akşam sırası korunur, düzeltme önceki cevabın yerini alır", async () => {
  const { ask, answer } = setup();
  assert.match(await ask("/çalışma 3, 1"), /2\/3/);
  assert.deepEqual(answer(), { done: ["1:1", "2:1"], left: ["1:2"] });
  await ask("/calisma hiçbiri");
  assert.equal(answer().left.length, 3);
  await ask("/calisma hepsi");
  assert.deepEqual(answer().left, []);
});

test("geçersiz numara ve gece yarısından sonraki cevap kayıt oluşturmaz", async () => {
  const { ask, ctx, answer } = setup();
  assert.match(await ask("/calisma 1 4"), /listesinden/);
  assert.equal(answer(), null);
  ctx.now += 60000;
  assert.match(await ask("/calisma 1"), /listesi yok/);
  assert.equal(answer(), null);
});

test("yazma başarısızsa tamamlandı denmez", async () => {
  const { ask, ctx } = setup();
  ctx.kv.put = async () => { throw Error("err"); };
  assert.match(await ask("/calisma hepsi"), /doğrulayamadım/);
});
