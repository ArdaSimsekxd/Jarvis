import test from "node:test";
import assert from "node:assert/strict";
import { handleMessage } from "../src/index.js";
import { HISTORY_KEY, PENDING_KEY } from "../src/brain.js";
import { decisionRequest } from "../src/karar.js";

const result = {
  hedef: "Deneyim", olcut: "Süre < 2 ay", soru: "", yeniBilgi: "",
  secenekler: [
    { ad: "Staj", fayda: "Uygulama", sakinca: "Ulaşım" },
    { ad: "Yaz okulu", fayda: "Kredi", sakinca: "Ücret" },
  ], tercih: 1, gerekce: "Uygulama deneyimi öncelikli.",
};
function bot(...answers) {
  const db = new Map(), sent = [], calls = [];
  const ctx = {
    chatId: 42, now: Date.now(),
    kv: { get: async k => db.get(k) ?? null, put: async (k,v) => db.set(k,v), delete: async k => db.delete(k) },
    ai: { chat: async messages => { calls.push(messages); return answers.shift(); } },
    send: async t => sent.push(t),
  };
  return { db, calls, async ask(text) {
    await handleMessage({ chat: { id: 42 }, text }, ctx);
    return sent.at(-1);
  } };
}

test("karar hedef, ölçüt ve her seçeneğin artı ve eksilerini gösterir", async () => {
  const { ask } = bot(result);
  const text = await ask("/karar Staj mı yaz okulu mu?");
  for (const part of ["Önerim · Staj", result.gerekce, "Deneyim", "&lt;", "Uygulama", "Ulaşım", "Yaz okulu", "Kredi", "Ücret"]) {
    assert.ok(text.includes(part), text);
  }
});

test("eksik bilgi sorulur, cevap önceki seçeneklerle değerlendirilir", async () => {
  const { ask, calls } = bot({ soru: "Önceliğin ne?" }, result);
  assert.match(await ask("Birlikte karar verelim"), /Karar için/);
  assert.match(await ask("Karar için staj mı yaz okulu mu?"), /Önceliğin ne/);
  assert.match(await ask("Karar için deneyim öncelikli"), /Önerim · Staj/);
  assert.ok(calls[1].some(m => m.content.includes("staj mı yaz okulu mu")));
});

test("itiraz gerekçeyi değiştirmez, yalnız son mesajdaki yeni bilgi değişikliği destekler", async () => {
  const changed = { ...result, tercih: 2, gerekce: "Zorunlu krediyi tamamla.", yeniBilgi: "kredi eksik" };
  const { ask, calls, db } = bot(result, changed, changed);
  await ask("İkinci görüş istiyorum. Staj mı yaz okulu mu?");
  for (const q of ["Ama bence yaz okulu daha iyi.", "/karar devam Katılmıyorum"]) {
    assert.match(await ask(q), /Uygulama deneyimi öncelikli/);
  }
  assert.equal(calls.length, 1);
  assert.match(await ask("Karar için tekrar düşün"), /hâlâ Staj/);
  assert.match(await ask("Karar için mezuniyette kredi eksik"), /Önerim · Yaz okulu[\s\S]*yeni bilgi · kredi eksik/);
  await ask("/yeni");
  assert.ok(!db.has(HISTORY_KEY));
  assert.match(await ask("/karar devam başka ölçüt"), /bulamadım/);
});

test("fitness danışması bekleyen onayı düşürür ve işlem iddiasını engeller", async () => {
  for (const prefix of ["", "Birlikte karar verelim: "]) {
    const { ask, db, calls } = bot({ soru: "İptal ettim." });
    db.set(PENDING_KEY, JSON.stringify({ command: "fitness", args: "iptal 2" }));
    assert.match(await ask(prefix + "Salı günkü fitness randevumu iptal etsem mi?"), /Hiçbir işlem yapmadım/);
    assert.equal(calls.length, 1);
    assert.ok(!db.has(PENDING_KEY) && !db.has(HISTORY_KEY));
  }
});

test("bozuk karşılaştırmayı reddeder, diğer komutları üstlenmez", async () => {
  const { ask } = bot({ ...result, tercih: 4 }, { ...result, secenekler: Array(2).fill(result.secenekler[0]) });
  for (let i = 0; i < 2; i++) assert.match(await ask("/karar A mı B mi"), /karşılaştırma oluşturamadım/);
  assert.equal(decisionRequest("Fitness randevumu iptal et"), null);
  assert.equal(decisionRequest("/devam", { command: "devam" }), null);
});
