import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DAILY_NEURONS, MESSAGE_NEURONS, PRICES, addUse, callNeurons, cmdKota, isQuotaError, quotaDay, quotaLine, quotaWarning,
} from "../src/kota.js";
import { MODEL, VISION_FALLBACK, VISION_MODEL } from "../src/brain.js";
import { aiChat, aiTalk } from "../src/index.js";
import { cmdDurum } from "../src/durum.js";
import { HELP, trToMs } from "../src/logic.js";

const LLAMA = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const GEMMA = "@cf/google/gemma-4-26b-a4b-it";
const DAY = "2026-12-05";
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} ≈ ${expected}`);

test("kota: maliyet modelin bildirdiği token sayısından hesaplanır", () => {
  close(callNeurons(LLAMA, {}, { response: "x", usage: { prompt_tokens: 4000, completion_tokens: 80 } }), 123.06);
  close(callNeurons(GEMMA, {}, { choices: [{ message: { content: "x" } }], usage: { prompt_tokens: 3000, completion_tokens: 500 } }), 40.91);
  close(callNeurons("@cf/bilinmeyen/model", {}, { usage: { prompt_tokens: 1e6, completion_tokens: 0 } }), 26668);   // en pahalıyla sayılır
});

test("kota: token sayısı yoksa yazının uzunluğundan tahmin edilir", () => {
  const input = { messages: [{ role: "system", content: "a".repeat(3000) }, { role: "user", content: "b".repeat(300) }] };
  close(callNeurons(LLAMA, input, { response: "c".repeat(300) }), (1100 * 26668 + 100 * 204805) / 1e6);
  const photo = { messages: [{ role: "user", content: [{ type: "text", text: "a".repeat(30) }, { type: "image_url", image_url: { url: "data:..." } }] }] };
  close(callNeurons(VISION_MODEL, photo, { response: "" }), (1610 * PRICES[VISION_MODEL][0]) / 1e6);   // fotoğrafın base64'ü sayılmaz
  close(callNeurons(LLAMA, { messages: [] }, { response: { islemler: [] } }), (15 / 3) * 204805 / 1e6);   // JSON kalıbında cevap nesne
});

test("kota: ses kaydı dakikayla sayılır", () => {
  close(callNeurons("@cf/openai/whisper-large-v3-turbo", { audio: "x" }, { text: "merhaba", transcription_info: { duration: 30 } }), 23.315);
  close(callNeurons("@cf/openai/whisper-large-v3-turbo", { audio: "x".repeat(320000) }, { text: "" }), 46.63);   // ~240 KB, ~60 sn
});

test("kota: sayaç gün içinde birikir, %80'de bir kez uyarır, yeni günde sıfırlanır", () => {
  let r = addUse(null, { day: DAY, n: 100 });
  assert.deepEqual(r, { state: { day: DAY, n: 100, calls: 1, warned: false, full: false }, warn: false });
  r = addUse(r.state, { day: DAY, n: 7899.94 });
  assert.equal(r.warn, false);
  r = addUse(r.state, { day: DAY, n: 1 });
  assert.equal(r.warn, true);
  assert.equal(r.state.n, 8000.9);
  r = addUse(r.state, { day: DAY, n: 500 });
  assert.equal(r.warn, false);   // günde bir kez
  r = addUse(r.state, { day: "2026-12-06", n: 5 });
  assert.deepEqual(r.state, { day: "2026-12-06", n: 5, calls: 1, warned: false, full: false });
  r = addUse(r.state, { day: "2026-12-06", n: -50 });
  assert.equal(r.state.n, 5);
});

test("kota: Cloudflare 'bitti' derse sayaç dolu sayılır, ayrıca uyarılmaz", () => {
  const r = addUse({ day: DAY, n: 3000, calls: 20, warned: false, full: false }, { day: DAY, full: true });
  assert.deepEqual(r, { state: { day: DAY, n: 3000, calls: 20, warned: true, full: true }, warn: false });
  assert.equal(isQuotaError(new Error("AiError: 3036: You have used up your daily free allocation of 10,000 neurons.")), true);
  assert.equal(isQuotaError(new Error("3040: Capacity temporarily exceeded, please try again.")), false);
  assert.equal(isQuotaError(new Error("zaman aşımı")), false);
});

test("kota: gün UTC'ye göre değişir (Türkiye'de 03:00)", () => {
  assert.equal(quotaDay(trToMs(2026, 12, 5, 2, 59)), "2026-12-04");
  assert.equal(quotaDay(trToMs(2026, 12, 5, 3, 0)), "2026-12-05");
});

test("kota: /durum satırı ve uyarı metni", () => {
  const now = trToMs(2026, 12, 5, 14, 0);
  assert.match(quotaLine(null, now), /henüz harcanmadı \(günde 10\.000 neuron, gece 03:00'te yenilenir\)/);
  assert.match(quotaLine({ day: "2026-12-04", n: 9000, calls: 80 }, now), /henüz harcanmadı/);   // dünkü sayaç
  assert.equal(quotaLine({ day: DAY, n: 3412.6, calls: 27 }, now),
    "📊 Bugünkü kota: yaklaşık %34 kullanıldı (3.413 / 10.000 neuron, 27 çağrı). Kalan: ~109 mesaj. Gece 03:00'te yenilenir.");
  assert.match(quotaLine({ day: DAY, n: 12000, calls: 90 }, now), /%100 kullanıldı \(10\.000 \/ 10\.000 neuron, 90 çağrı\)\. Kalan: ~0 mesaj/);
  assert.match(quotaLine({ day: DAY, n: 10, calls: 1, full: true }, now), /doldu\. Gece 03:00'te yenilenir; komutlar yine çalışıyor/);
  assert.equal(quotaWarning({ day: DAY, n: 8050, calls: 70 }),
    "⚠️ <b>Yapay zekâ kotası azalıyor</b>: bugünkü ücretsiz hakkından yaklaşık %81 kullanıldı. Kalan: ~32 mesaj. Gece 03:00'te yenilenir; dolarsa komutlar yine çalışır. Ayrıntı: /durum");
});

test("kota: kullanılan her modelin fiyatı tabloda var", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const models = [...toml.matchAll(/^(?:AI_MODEL|CHAT_MODEL|VISION_MODEL)\s*=\s*"([^"]+)"/gm)].map((m) => m[1]);
  assert.equal(models.length, 3);
  for (const model of [...models, MODEL, VISION_MODEL, VISION_FALLBACK]) assert.ok(PRICES[model], `fiyatı yok: ${model}`);
});

// PcHub'ın kota sayacını taklit eden sahte Durable Object
function fakePc() {
  let state = null;
  const calls = [];
  return {
    calls, get state() { return state; },
    idFromName: () => "id",
    get: () => ({
      fetch: async (url, init) => {
        const op = url.split("/").pop();
        const body = JSON.parse(init.body);
        calls.push({ op, body });
        if (op !== "aiuse") return Response.json({});
        const r = addUse(state, body);
        state = r.state;
        return Response.json(r);
      },
    }),
  };
}

test("kota: her yapay zekâ çağrısı sayılır, kota bitti hatası da", async () => {
  const PC = fakePc();
  const env = {
    PC, CHAT_MODEL: GEMMA, AI_MODEL: LLAMA,
    AI: { run: async () => ({ choices: [{ message: { content: "cevap" } }], usage: { prompt_tokens: 3000, completion_tokens: 500 } }) },
  };
  assert.equal(await aiTalk(env, [{ role: "user", content: "selam" }]), "cevap");
  assert.equal(PC.calls[0].op, "aiuse");
  assert.equal(PC.calls[0].body.day, quotaDay(Date.now()));
  close(PC.state.n, 40.9);

  env.AI.run = async () => { throw new Error("AiError: 3036: You have used up your daily free allocation of 10,000 neurons."); };
  await assert.rejects(aiTalk({ ...env, CHAT_MODEL: LLAMA }, []), /3036/);
  assert.equal(PC.state.full, true);

  const noPc = { CHAT_MODEL: GEMMA, AI: { run: async () => ({ response: "tamam" }) } };   // sayaç yoksa çağrı yine çalışır
  assert.equal(await aiTalk(noPc, []), "tamam");
});

test("kota: /durum bugünkü harcamayı gösterir", async () => {
  const ctx = {
    now: trToMs(2026, 12, 5, 14, 0), ai: { chat: async () => "tamam" }, runs: null,
    quota: async () => ({ day: DAY, n: 2000, calls: 15, warned: false, full: false }),
  };
  assert.match(await cmdDurum("", ctx), /🧠 Yapay zekâ: çalışıyor \([\d,]+ sn\)\n📊 Bugünkü kota: yaklaşık %20 kullanıldı/);
  const broken = await cmdDurum("", { ...ctx, quota: async () => { throw new Error("yok"); } });
  assert.doesNotMatch(broken, /📊/);
  assert.equal(DAILY_NEURONS, 10000);
  assert.equal(MESSAGE_NEURONS, 60, "kısa planlayıcı istemiyle bir mesaj ~60 neuron");
});

test("kota: /kota yalnızca bugünkü harcamayı gösterir, yapay zekâya sormaz", async () => {
  const now = trToMs(2026, 12, 5, 14, 0);
  const ctx = { now, ai: { chat: async () => { throw new Error("sorulmamalı"); } }, quota: async () => ({ day: DAY, n: 2000, calls: 15 }) };
  assert.match(await cmdKota("", ctx), /^📊 Bugünkü kota: yaklaşık %20 kullanıldı .* Kalan: ~133 mesaj/);
  assert.match(await cmdKota("", { ...ctx, quota: async () => { throw new Error("yok"); } }), /okunamadı/);
  assert.match(await cmdKota("", { now, quota: null }), /kurulu değil/);
});

test("kota: /kota yardımda, komut menüsünde ve README'de", () => {
  assert.match(HELP, /\/kota — /);
  const root = new URL("../../", import.meta.url);
  const menu = /setMyCommands" -H "Content-Type: application\/json" -d '([^']*)'/.exec(readFileSync(new URL("scripts/deploy_worker.sh", root), "utf8"));
  assert.ok(JSON.parse(menu[1]).commands.some((c) => c.command === "kota"));
  assert.match(readFileSync(new URL("README.md", root), "utf8"), /\| `\/kota` \|/);
});

test("model: Gemma hata verirse Llama denenir; kotada ve zaman aşımında denenmez", async () => {
  const calls = [];
  const env = (fail) => ({ AI_MODEL: GEMMA, AI: { run: async (model, input) => {
    calls.push({ model, input });
    if (model === GEMMA) throw new Error(fail);
    return { response: "yedek" };
  } } });
  assert.equal(await aiChat(env("3040: kapasite yok"), [], { schema: {} }), "yedek");
  assert.deepEqual(calls.map((c) => c.model), [GEMMA, LLAMA]);
  assert.equal(calls[0].input.response_format, undefined);   // Gemma'ya JSON kalıbı gönderilmez
  assert.equal(calls[1].input.response_format.type, "json_schema");
  await assert.rejects(aiChat(env("4006: you have used up your daily free allocation"), []), /4006/);
  assert.equal(calls.length, 3);
  // Sohbet modeli de planlayıcı da Gemma iken yedek yine Llama'dır
  assert.equal(await aiTalk({ ...env("5007"), CHAT_MODEL: GEMMA }, []), "yedek");
});
