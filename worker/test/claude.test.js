import assert from "node:assert/strict";
import test from "node:test";
import { VAKALAR, denetle, mesajlar, puanla, rapor } from "../eval/sohbet.js";
import { AYLIK_USD, CLAUDE_MODEL, addClaude, askClaude, ayKey, claudeLine, claudeSuresi } from "../src/claude.js";
import { cmdDurum } from "../src/durum.js";
import { strongTalk } from "../src/index.js";
import { cmdKota } from "../src/kota.js";
import { trToMs } from "../src/logic.js";
import { chatAnswer, speakResults } from "../src/sohbet.js";

const cevap = (text, extra = {}) => Response.json({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text }], usage: { input_tokens: 1000, output_tokens: 100 }, ...extra });
const MSG = [{ role: "system", content: "yönerge" }, { role: "assistant", content: "eski" }, { role: "user", content: "GIZLI soru" }];

// PcHub yerine sayaç; oku: false → sayaç okunamıyor
function ortam({ usd = 0, oku = true } = {}) {
  let state = { ay: ayKey(Date.now()), usd, n: 1 };
  const gemma = [];
  const PC = { idFromName: () => "id", get: () => ({ fetch: async (url, init) => {
    if (url.split("/").pop() !== "claudeuse") return Response.json({});
    if (!oku) return Response.json({ error: "bozuk" });
    const r = addClaude(state, JSON.parse(init.body));
    state = r.state;
    return Response.json({ state });
  } }) };
  const env = { PC, ANTHROPIC_API_KEY: "test-anahtar", AI: { run: async (m, input) => { gemma.push(input); return { response: "gemma" }; } } };
  return { env, gemma, get usd() { return state.usd; } };
}

test("claude: istek biçimi, ücret; hata metni ve adres gizli bilgi taşımaz", async () => {
  let got;
  const r = await askClaude(async (url, init) => { got = { url, init }; return cevap(" selam "); }, "test-anahtar", MSG, { maxTokens: 700 });
  assert.equal(r.text, "selam");
  assert.ok(Math.abs(r.usd - 0.003) < 1e-9);
  assert.doesNotMatch(got.url, /test-anahtar/);
  assert.equal(got.init.headers["x-api-key"], "test-anahtar");
  assert.deepEqual(JSON.parse(got.init.body), { model: CLAUDE_MODEL, max_tokens: 4000, system: "yönerge", messages: [{ role: "user", content: "GIZLI soru" }], output_config: { effort: "low" } });
  await assert.rejects(askClaude(async () => new Response("GIZLI", { status: 400 }), "k", MSG), (e) => e.message === "Claude 400" && !e.usd);
  await assert.rejects(askClaude(async () => { throw new TypeError("GIZLI"); }, "k", MSG), (e) => !/GIZLI/.test(e.message) && e.usd > 0.04);
  const red = await askClaude(async () => cevap("yarım", { stop_reason: "refusal" }), "k", MSG);
  assert.equal(red.text, "");
  assert.ok(red.usd > 0, "reddedilen cevap da sayılır");
});

test("claude: cevap verirse Gemma'ya sorulmaz, harcama sayılır", async () => {
  const o = ortam();
  assert.equal(await strongTalk(o.env, MSG, {}, async () => cevap("claude")), "claude");
  assert.equal(o.gemma.length, 0);
  assert.equal(o.usd, 0.003);
});

test("claude: hata, ret ve kredi bitişinde aynı mesajı Gemma yazar", async () => {
  for (const f of [async () => new Response("", { status: 400 }), async () => cevap("", { stop_reason: "refusal" }), async () => { throw new Error("ağ"); }]) {
    const o = ortam();
    assert.equal(await strongTalk(o.env, MSG, {}, f), "gemma");
    assert.equal(o.gemma[0].messages.at(-1).content, "GIZLI soru");
  }
});

test("claude: sınır dolunca, sayaç okunamayınca ya da süre yetmeyince hiç sorulmaz", async () => {
  const sorma = async () => { throw new Error("sorulmamalıydı"); };
  for (const [o, ms] of [[ortam({ usd: AYLIK_USD }), 20000], [ortam({ oku: false }), 20000], [ortam(), 8000]]) {
    let n = 0;
    assert.equal(await strongTalk(o.env, MSG, { timeoutMs: ms }, async () => { n += 1; return sorma(); }), "gemma");
    assert.equal(n, 0);
  }
  assert.equal(claudeSuresi(10000), 0);
  assert.equal(claudeSuresi(24000), 14000);
});

test("claude: aylık sayaç ay değişince sıfırlanır, sınır bir kez bildirilir", () => {
  const a = addClaude({ ay: "2026-12", usd: AYLIK_USD - 0.01, n: 5 }, { ay: "2026-12", usd: 0.02 });
  assert.deepEqual([a.doldu, a.state.n], [true, 6]);
  assert.equal(addClaude(a.state, { ay: "2026-12", usd: 0.02 }).doldu, false);
  assert.deepEqual(addClaude(a.state, { ay: "2027-01" }).state, { ay: "2027-01", usd: 0, n: 0 });
  assert.equal(ayKey(trToMs(2027, 1, 1, 0, 30)), "2027-01", "ay Türkiye saatiyle döner");
  assert.match(claudeLine(a.state), /3,01 \$ \/ 3,00 \$, 6 cevap\. Sınır doldu/);
  assert.match(claudeLine(null), /okunamadı/);
});

test("claude: yalnız sohbet cevabı güçlü modeli ister; fotoğraf ve okunan sonuçlar istemez", async () => {
  const istenen = [];
  const ctx = { now: trToMs(2026, 12, 26, 12, 0), schedule: {}, kv: { get: async () => null }, ai: { talk: async (m, o) => { istenen.push(Boolean(o.guclu)); return "x"; } } };
  await chatAnswer(ctx, { message: "selam", history: [] });
  await chatAnswer(ctx, { message: "bu ne", content: "bu ne\nFotoğraf: metin", history: [] });
  await speakResults(ctx, { message: "maillerim", data: ["mail"] });
  assert.deepEqual(istenen, [true, false, false]);
});

test("claude: /kota ve /durum harcamayı gösterir; anahtar yoksa satır yok", async () => {
  const now = trToMs(2026, 12, 26, 12, 0), harcama = async () => ({ ay: "2026-12", usd: 0.42, n: 30 });
  const ctx = { now, runs: null, quota: async () => null, ai: { chat: async () => "tamam", claude: { harcama, dene: async () => false } } };
  assert.match(await cmdKota("", ctx), /Claude \(bu ay\): yaklaşık 0,42 \$/);
  assert.match(await cmdDurum("", ctx), /0,42 \$.*30 cevap\. Cevap vermedi: anahtarı ya da kredisi/);
  assert.doesNotMatch(await cmdKota("", { ...ctx, ai: {} }), /Claude/);
});

test("claude: karşılaştırma dosyası kördür, puanlama tercihi doğru modele yazar", () => {
  assert.equal(new Set(VAKALAR.map((v) => v.id)).size, VAKALAR.length);
  for (const v of VAKALAR) assert.equal(mesajlar(v).at(-1).role, "user");
  const s = [{ id: "a", soru: "s", A: { model: "claude", cevap: "bir" }, B: { model: "gemma", cevap: "iki" } }, { id: "b", soru: "s", A: { model: "gemma", cevap: "x" }, B: { model: "claude", cevap: "" } }, { id: "c", soru: "s", A: { model: "gemma", cevap: "x" }, B: { model: "claude", cevap: "y" } }];
  const md = rapor(s);
  assert.doesNotMatch(md, /claude|gemma/i);
  const secim = ["A", "=", ""];
  assert.deepEqual(puanla(md.replace(/B ya da =\): $/gm, () => `B ya da =): ${secim.shift()}`), s), { claude: 1, gemma: 0, esit: 1, bos: 1 });
  const bilmez = VAKALAR.find((v) => v.id === "bilmez");
  assert.equal(denetle(bilmez, "Şu an bilmiyorum, bakayım mı?"), true);
  assert.equal(denetle(bilmez, "42,50 lira"), false);
  assert.equal(denetle({}, "/ara yazabilirsin"), false);
});
