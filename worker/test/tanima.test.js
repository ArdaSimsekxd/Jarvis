import test from "node:test";
import assert from "node:assert/strict";
import { trToMs } from "../src/logic.js";
import { TANIMA_KEY, cmdTanima, learnUser, loadTanima, noteTurn } from "../src/tanima.js";
import { aboutUser } from "../src/sohbet.js";

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}

const at = (hh, mm) => trToMs(2026, 12, 12, hh, mm);

test("tanıma: konuşma turları günlüğe yazılır, gece nota işlenir", async () => {
  const kv = fakeKv();
  await noteTurn(kv, "robotik kulübüne girdim", "Harika, ne yapıyorsunuz?");
  await noteTurn(kv, "drone yapıyoruz", "Güzel.");
  assert.equal((await loadTanima(kv)).log.length, 2);

  const asked = [];
  const ctx = (now, answer = "- Robotik kulübünde, drone yapıyor.\nGözlemlerim: mühendisliğe meraklı.") => ({
    kv, now, ai: { talk: async (messages) => { asked.push(messages); return answer; } },
  });
  assert.equal(await learnUser(ctx(at(3, 30))), false, "04:00'ten önce değil");
  assert.equal(await learnUser(ctx(at(4, 0))), false, "bölünebilen dakikada otobüs taraması var");
  assert.equal(await learnUser(ctx(at(9, 2))), false, "gündüz değil");
  assert.equal(asked.length, 0);

  assert.equal(await learnUser(ctx(at(4, 2))), true);
  assert.match(asked[0][1].content, /\(henüz yok\)[^]*Kullanıcı: robotik kulübüne girdim\nJarvis: Harika/);
  assert.match(asked[0][0].content, /Şifre, kart numarası/);
  const s = await loadTanima(kv);
  assert.match(s.text, /drone/);
  assert.deepEqual(s.log, [], "günlük boşaltılır");
  assert.equal(await learnUser(ctx(at(4, 4))), false, "gecede bir kez");

  // Not sohbet modelinin bağlamına girer
  assert.match(await aboutUser({ kv, now: at(12, 0) }, "selam"), /^Onu tanıdığın kadarıyla[^]*drone/);
});

test("tanıma: model cevap vermezse günlük kalır, gece bir daha denenmez", async () => {
  const kv = fakeKv();
  await noteTurn(kv, "sınavım kötü geçti", "Üzüldüm.");
  const ctx = { kv, now: at(4, 2), ai: { talk: async () => { throw new Error("kota"); } } };
  assert.equal(await learnUser(ctx), false);
  const s = await loadTanima(kv);
  assert.equal(s.log.length, 1);
  assert.equal(s.text, "");
  assert.equal(await learnUser({ ...ctx, now: at(4, 4) }), false);
});

test("tanıma: /tanima gösterir ve siler; not HTML olarak kaçırılır", async () => {
  const kv = fakeKv();
  assert.match(await cmdTanima("", { kv }), /Henüz seni tanıdığım bir not yok/);
  kv.values.set(TANIMA_KEY, JSON.stringify({ text: "<b>kahve</b> sever", day: "", log: [] }));
  assert.match(await cmdTanima("", { kv }), /&lt;b&gt;kahve&lt;\/b&gt; sever/);
  assert.match(await cmdTanima("sil", { kv }), /sildim/);
  assert.equal(kv.values.has(TANIMA_KEY), false);
  kv.values.set(TANIMA_KEY, "bozuk");
  assert.deepEqual(await loadTanima(kv), { text: "", day: "", log: [] });
});
