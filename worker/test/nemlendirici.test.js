import assert from "node:assert/strict";
import { test } from "node:test";
import { trToMs } from "../src/logic.js";
import { nemMessage, sendNem } from "../src/nemlendirici.js";

const fakeKv = () => {
  const m = new Map();
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v) };
};

test("nemlendirici: akşam salı ve cuma 1, çarşamba 2 eklenir; sabah eklenmez", () => {
  // 15.12.2026 salı, 16 çarşamba, 17 perşembe, 18 cuma
  assert.equal(nemMessage(trToMs(2026, 12, 15, 23, 0)), "🧴 Nemlendirici zamanı + <b>1</b>");
  assert.equal(nemMessage(trToMs(2026, 12, 16, 23, 0)), "🧴 Nemlendirici zamanı + <b>2</b>");
  assert.equal(nemMessage(trToMs(2026, 12, 17, 23, 0)), "🧴 Nemlendirici zamanı");
  assert.equal(nemMessage(trToMs(2026, 12, 18, 23, 0)), "🧴 Nemlendirici zamanı + <b>1</b>");
  assert.equal(nemMessage(trToMs(2026, 12, 15, 9, 0)), "🧴 Nemlendirici zamanı");
});

test("nemlendirici: 09 ve 23'te turda bir kez gider, başka saatte gitmez", async () => {
  const sent = [];
  const ctx = { kv: fakeKv(), send: async (t) => void sent.push(t) };
  const at = (hh, mm) => sendNem({ ...ctx, now: trToMs(2026, 12, 16, hh, mm) });
  assert.equal(await at(8, 58), false);
  assert.equal(await at(9, 0), true);
  assert.equal(await at(9, 2), false);
  assert.equal(await at(22, 58), false);
  assert.equal(await at(23, 0), true);
  assert.equal(await at(23, 30), false);
  assert.equal(sent.length, 2);
  assert.equal(await sendNem({ ...ctx, now: trToMs(2026, 12, 17, 9, 0) }), true);
});

test("nemlendirici: panele yazılamazsa işaret konmaz, sonraki turda yeniden dener", async () => {
  const kv = fakeKv();
  let ok = false;
  const ctx = { kv, send: async () => ok };
  assert.equal(await sendNem({ ...ctx, now: trToMs(2026, 12, 16, 23, 0) }), false);
  ok = true;
  assert.equal(await sendNem({ ...ctx, now: trToMs(2026, 12, 16, 23, 2) }), true);
});
