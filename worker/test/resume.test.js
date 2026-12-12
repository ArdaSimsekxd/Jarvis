import test from "node:test";
import assert from "node:assert/strict";
import { PcHub } from "../src/pc.js";
import { handleMessage } from "../src/index.js";
import { PANEL_KEY, handlePanel } from "../src/panel.js";
import { cmdSimdi } from "../src/gunum.js";
import { trToMs } from "../src/logic.js";
import { RESUME_KEY, resumeRequest } from "../src/resume.js";

function setup() {
  const db = new Map(), updates = [], replies = [];
  let queue = Promise.resolve();
  const storage = {
    get: async key => db.get(key), put: async (key, value) => db.set(key, value), delete: async key => db.delete(key),
    transaction: fn => queue = queue.then(() => fn(storage)),
  };
  const hub = new PcHub({ storage, getWebSockets: tag => tag === "app" ? [{ send: s => updates.push(JSON.parse(s)) }] : [] }, {});
  const ctx = {
    pc: { call: (op, body) => hub.internal(op, body) }, now: trToMs(2026, 12, 14, 10), chatId: 42,
    kv: { get: async k => k === PANEL_KEY ? "test" : null },
    ai: { chat: assert.fail }, send: async t => replies.push(t),
    schedule: { 2: [] }, canvas: true, homework: async () => [], reminders: { pending: async () => [] },
  };
  const ask = async text => {
    await handleMessage({ chat: { id: 42 }, text }, ctx);
    return replies.at(-1);
  };
  const panel = (body, key = "test") => handlePanel(new Request("https://j.example/panel/resume", {
    method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body),
  }), ctx, {});
  return { ctx, db, updates, ask, panel };
}

test("sonraki adım yalnız kullanıcı söyleyince kaydedilir, genel konuşma ve sorular yakalanmaz", async () => {
  const { ask, db, updates } = setup();
  assert.match(await ask("Burada bırakıyorum, yarın devam ederiz."), /Hangi adım/);
  assert.equal(db.size, 0);
  await ask("Sonraki adımım Rapor <1> yazmak");
  assert.equal(db.get(RESUME_KEY).text, "Rapor <1> yazmak");
  assert.match(await ask("Nerede kalmıştık?"), /Rapor &lt;1&gt;/);
  assert.match(await ask("Burada bırakıyorum: ikinci iş"), /Zaten/);
  assert.deepEqual(updates, [{ tip: "yenile" }]);
  for (const text of ["Devam edelim", "Tamamlandı", "Sonraki adımım ne?", "Burada bırakıyorum demedim"]) {
    assert.equal(resumeRequest(text), null);
  }
});

test("panel ve sohbet aynı adıma erişir, eski cihaz yeni kaydı silemez", async () => {
  const { ctx, panel, ask, db } = setup();
  await ask("/devam kaydet Devre şeması");
  const status = await ctx.pc.call("status", { resume: true });
  assert.equal(status.online, false);
  const stale = status.resume.id;
  assert.equal((await panel({ action: "done", expected: stale }, "baska")).status, 401);
  await ask("/devam güncelle Devre testi");
  const conflict = await panel({ action: "done", expected: stale });
  assert.equal(conflict.status, 409);
  const { item } = await conflict.json();
  assert.equal(item.text, "Devre testi");
  const next = await (await panel({ action: "save", expected: item.id, text: "Son kontrol" })).json();
  assert.match(await ask("/devam"), /Son kontrol/);
  assert.match(await cmdSimdi("", ctx), /Son kontrol/);
  ctx.homework = async () => [{ due: ctx.now + 3600000, course: "EE", name: "Rapor" }];
  assert.doesNotMatch(await cmdSimdi("", ctx), /Son kontrol/);
  ctx.homework = async () => [];
  assert.equal((await panel({ action: "done", expected: next.item.id })).status, 200);
  assert.equal(db.has(RESUME_KEY), false);
  assert.doesNotMatch(await cmdSimdi("", ctx), /Son kontrol/);
});

test("eşzamanlı eklemede tek kayıt, uzun ve boş metinde değişiklik yok", async () => {
  const { ask, panel, db } = setup();
  const add = text => panel({ action: "save", expected: null, text });
  for (const text of ["  ", "x".repeat(301)]) assert.equal((await add(text)).status, 400);
  const result = await Promise.all([add("İlk"), add("İkinci")]);
  assert.deepEqual(result.map(r => r.status).sort(), [200, 409]);
  assert.match(await ask("Kaldığım iş tamamlandı."), /artık önermeyeceğim/);
  assert.equal(db.size, 0);
});

test("kayıt başarısızsa tamamlandı denmez", async () => {
  const { ask, ctx } = setup();
  ctx.pc.call = async (_, body) => {
    if (body.action === "get") return { item: { id: "a", text: "test" } };
    throw new Error("offline");
  };
  assert.match(await ask("/devam bitti"), /doğrulayamadım/);
});
