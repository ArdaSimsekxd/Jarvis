import assert from "node:assert/strict";
import test from "node:test";
import { HISTORY_KEY, converse } from "../src/brain.js";
import { cmdDurum } from "../src/durum.js";
import { GROQ_CHAT_MODEL, GROQ_MODEL, askGroq } from "../src/groq.js";
import { trToMs } from "../src/logic.js";
import { OWN_TURN, ownTurns } from "../src/sohbet.js";

const NOW = trToMs(2026, 11, 14, 11, 0);
const QUOTA = "AiError: 3036: You have used up your daily free allocation of 10,000 neurons.";
const HISTORY = [
  { u: "dolabım kaçtı", a: "GIZLI-CEVAP dolabın 45", t: NOW - 120000 },
  { u: OWN_TURN, a: "GIZLI-MAIL konusu", t: NOW - 60000 },
];

function fakeCtx({ yedek, chat, talk } = {}) {
  const values = new Map([
    [HISTORY_KEY, JSON.stringify(HISTORY)],
    ["mem:notes", JSON.stringify({ next: 2, notes: [{ id: 1, kind: "not", text: "GIZLI-NOT kuantum", at: NOW }] })],
    ["ai:tanima", JSON.stringify({ text: "GIZLI-PROFIL" })],
  ]);
  const asked = [], options = [], fail = async () => { throw new Error(QUOTA); };
  return {
    now: NOW, asked, options, schedule: { 6: [{ start: "09:00", end: "10:50", code: "GIZLI101", room: "", note: "" }] },
    kv: { values, get: async (k) => values.get(k) ?? null, put: async (k, v) => { values.set(k, v); }, delete: async (k) => { values.delete(k); }, list: async () => ({ keys: [], list_complete: true }) },
    ai: {
      chat: chat ?? fail, talk: talk ?? fail,
      ...(yedek ? { yedek: async (messages, o) => { asked.push(messages); options.push(o); return yedek[asked.length - 1]; } } : {}),
    },
  };
}
const plan = (islemler, rest = {}) => JSON.stringify({ islemler, cevap: "", ...rest });

test("groq: istek biçimi, anahtar adreste değil başlıkta, hata metni gövdeyi taşımaz", async () => {
  let got;
  const ok = async (url, init) => { got = { url, init }; return Response.json({ choices: [{ message: { content: " selam " } }] }); };
  assert.equal(await askGroq(ok, "test-anahtar", GROQ_MODEL, [{ role: "user", content: "x" }], { maxTokens: 700 }), "selam");
  assert.doesNotMatch(got.url, /test-anahtar/);
  assert.equal(got.init.headers.Authorization, "Bearer test-anahtar");
  assert.deepEqual(JSON.parse(got.init.body), { model: GROQ_MODEL, messages: [{ role: "user", content: "x" }], max_completion_tokens: 1500, reasoning_effort: "low", include_reasoning: false });
  await askGroq(ok, "k", GROQ_CHAT_MODEL, []);
  assert.equal(JSON.parse(got.init.body).reasoning_effort, "none");
  await assert.rejects(askGroq(async () => new Response("GIZLI", { status: 429 }), "k", "", []), (e) => e.message === "Groq 429");
  await assert.rejects(askGroq(async () => Response.json({ choices: [] }), "k", "", []), /boş/);
});

test("groq: kota dolunca iş de sohbet de yedekle sürer, özel veri gitmez", async () => {
  const work = fakeCtx({ yedek: [plan([{ ad: "yemek", tarih: "2026-11-14" }])] }), ran = [];
  await converse("bugün yemekte ne var", work, async (s) => { ran.push(s.command); return "Çorba"; });
  assert.deepEqual(ran, ["yemek"]);

  const chat = fakeCtx({ yedek: [plan([], { sohbet: "evet" }), "Kuantum **güzel** konu."] });
  assert.match((await converse("kuantum hakkında ne düşünüyorsun", chat, async () => "")).join(), /Kuantum <b>güzel<\/b> konu/);
  assert.deepEqual(chat.options.map((o) => Boolean(o.sohbet)), [false, true], "sohbet ayrı modele gider");
  for (const messages of [...work.asked, ...chat.asked]) {
    const sent = JSON.stringify(messages);
    assert.doesNotMatch(sent, /GIZLI/);
    assert.match(sent, /dolabım kaçtı/, "kullanıcının kendi mesajı bağlam olarak gider");
  }
  assert.deepEqual(ownTurns(HISTORY).map((h) => [h.u, h.a]), [["dolabım kaçtı", ""]]);
});

test("groq: okunan bilgi, fotoğraf ve taslak yedeğe gitmez; asıl model çalışıyorsa yedek hiç sorulmaz", async () => {
  const read = fakeCtx({ yedek: [plan([{ ad: "odevler" }])] });
  assert.match((await converse("ödevlerim ne", read, async () => "GIZLI ödev")).join(), /GIZLI ödev/, "çıktı olduğu gibi gösterilir");
  assert.equal(read.asked.length, 1, "sonucu yedek anlatmaz");

  const photo = fakeCtx({ yedek: [plan([])] });
  await converse("buna bak", photo, async () => "", { context: "GIZLI fotoğraf", quiet: true });
  assert.equal(photo.asked.length, 0);

  const drafted = fakeCtx({ yedek: [plan([], { cevap: "Saat kaçta?" })] });
  assert.match((await converse("rapor işini ayarla", drafted, async () => "")).join(), /Saat kaçta\?/);
  assert.equal(drafted.asked.length, 1);

  const fine = fakeCtx({ yedek: [], chat: async () => plan([], { sohbet: "evet" }), talk: async () => "selam" });
  await converse("nasılsın", fine, async () => "");
  assert.equal(fine.asked.length, 0);
});

test("groq: yedek de yoksa ya da bozuksa eski mesaj gider", async () => {
  for (const ctx of [fakeCtx(), fakeCtx({ yedek: [] })]) {
    if (ctx.ai.yedek) ctx.ai.yedek = async () => { throw new Error("Groq 429"); };
    assert.match((await converse("nasılsın", ctx, async () => "")).join(), /Şu an düşünemiyorum/);
  }
});

test("groq: /durum yedeği dener", async () => {
  const base = { now: NOW, runs: null };
  assert.match(await cmdDurum("", { ...base, ai: { chat: async () => "tamam", yedek: async () => "tamam" } }), /🛟 Yedek \(Groq\): çalışıyor/);
  assert.match(await cmdDurum("", { ...base, ai: { chat: async () => "tamam", yedek: async () => { throw new Error("Groq 400"); } } }), /🛟 Yedek \(Groq\): cevap vermedi/);
  assert.doesNotMatch(await cmdDurum("", { ...base, ai: { chat: async () => "tamam" } }), /Yedek/);
});
