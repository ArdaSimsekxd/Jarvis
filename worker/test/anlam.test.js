import assert from "node:assert/strict";
import { test } from "node:test";
import { handleMessage, aiEmbed } from "../src/index.js";
import { EMBED_MODEL, anlamAra, anlamGece, benzerlik, ac, kayitlar, ozet, sikistir } from "../src/anlam.js";
import { ANLAM_OPS } from "../src/pc_is_anlam.js";
import { AKLIMDA_KEY } from "../src/aklimda.js";
import { ANI_KEY } from "../src/ani.js";
import { MEMORY_KEY, cmdHafiza } from "../src/memory.js";
import { PRICES, addUse, callNeurons, quotaDay } from "../src/kota.js";
import { aboutUser } from "../src/sohbet.js";
import { buildBackup } from "../src/yedek.js";
import { trToMs } from "../src/logic.js";

const NOW = trToMs(2026, 12, 23, 15, 0);

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return {
    values,
    async get(k) { return values.get(k) ?? null; },
    async put(k, v) { values.set(k, v); },
    async delete(k) { values.delete(k); },
    async list({ prefix }) { return { keys: [...values.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
  };
}

function fakeHub() {
  const data = new Map();
  const storage = {
    async get(k) { return data.get(k); },
    async put(k, v) {
      if (typeof k === "object") { assert.ok(Object.keys(k).length <= 128); for (const [a, b] of Object.entries(k)) data.set(a, structuredClone(b)); } else data.set(k, structuredClone(v));
    },
    async delete(k) { for (const x of [k].flat()) data.delete(x); },
    async list({ prefix }) { return new Map([...data].filter(([k]) => k.startsWith(prefix)).sort()); },
  };
  return { data, state: { storage } };
}

// Kavram vektörleri: aynı kavramdaki kelimeler aynı yöne düşer (gerçek model yerine)
const KAVRAM = [/kar|kış|soğuk|buz/, /doğum|pasta|kutla/, /kitap|kütüphane|iade/, /para|ödeme|fatura/];
// Kavramı olmayan metin: metne göre rastgele yönde (birbirine benzemez)
const vektor = (t) => {
  const v = KAVRAM.map((re) => (re.test(t.toLocaleLowerCase("tr")) ? 4 : 0));
  let h = 7;
  for (const ch of t) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const noise = Array.from({ length: 16 }, (_, i) => ((h >>> i) & 1 ? 1 : -1) * (v.some(Boolean) ? 0.1 : 1));
  return [...v, ...noise];
};

function make({ notes = [], items = [], ani = {}, use = { n: 0 }, embed, kv } = {}) {
  const hub = fakeHub();
  const embeds = [];
  const store = kv ?? fakeKv({
    [MEMORY_KEY]: JSON.stringify({ notes: notes.map((text, i) => ({ id: i + 1, at: NOW - (notes.length - i) * 1000, kind: "not", text })) }),
    [AKLIMDA_KEY]: JSON.stringify({ items: items.map((text, i) => ({ id: `a${i}`, text, at: NOW })) }),
    [ANI_KEY]: JSON.stringify({ days: ani }),
  });
  const ctx = {
    now: NOW, kv: store, hub, embeds,
    quota: async () => (use instanceof Error ? Promise.reject(use) : use && { day: quotaDay(NOW), ...use }),
    anlam: {
      embed: embed ?? (async (texts) => { embeds.push(texts); return texts.map(vektor); }),
      call: async (op, body) => ANLAM_OPS[op](hub, JSON.parse(JSON.stringify(body))),
    },
  };
  return ctx;
}

const NOTES = ["Ahmet'in doğum günü 3 Mart", "Kampüste ilk kar yağdı, çok soğuktu", "Wi-Fi şifresi ağ adı AGU"];

test("anlam: sıkıştırma, özet ve kayıt listesi", () => {
  const v = sikistir([3, 4]);
  close(benzerlik([0.6, 0.8], ac(v)), 1);
  assert.ok(Math.abs(benzerlik([0.8, -0.6], ac(v))) < 0.02);
  assert.notEqual(ozet("a"), ozet("b"));
  assert.equal(ozet("a"), ozet("a"));
  const list = kayitlar({ notes: [{ id: 1, text: "x", desc: "y" }], items: [{ id: "ab12", text: "süt al" }],
    ani: { days: { "2026-12-01": { cap: "kar" }, "2026-12-02": { cap: "" } } } });
  assert.deepEqual(list.map((x) => [x.k, x.t]), [["not:1", "x y"], ["aklimda:ab12", "süt al"], ["ani:2026-12-01", "kar"]]);
  assert.deepEqual(kayitlar({ notes: [{ id: 1, text: "x" }], items: [{ id: "a", text: "y" }] }, ["aklimda"]).map((x) => x.k), ["aklimda:a"]);
});

function close(a, b) { assert.ok(Math.abs(a - b) < 0.02, `${a} ≈ ${b}`); }

test("anlam: kelime tutmayınca /hafiza notları, Aklımda'yı ve anıları anlamca bulur; gömmeler bir kez yapılır", async () => {
  const ctx = make({ notes: NOTES, items: ["kütüphaneye kitabı götür"], ani: { "2026-12-01": { cap: "Buz tuttu her yer", at: NOW, v: "1" } } });
  const kis = await cmdHafiza("kış günleri", ctx);
  assert.match(kis, /anlamca yakın/);
  assert.match(kis, /#2[\s\S]*kar yağdı/);
  assert.match(kis, /Anı · 1 Aralık 2026<\/b>\nBuz tuttu/);
  assert.doesNotMatch(kis, /doğum|Wi-Fi|kitab/);
  assert.equal(ctx.embeds.length, 1);
  assert.equal(ctx.embeds[0][0], "kış günleri");
  assert.equal(ctx.embeds[0].length, 1 + 5);   // sorgu + 5 kayıt
  assert.equal(ctx.hub.data.size, 5);

  const kitap = await cmdHafiza("ödünç aldığım kitap", ctx);
  assert.match(kitap, /Aklımda<\/b>\nkütüphaneye kitabı götür/);
  assert.deepEqual(ctx.embeds[1], ["ödünç aldığım kitap"], "kayıtlar yeniden gömülmez, yalnız sorgu");

  assert.match(await cmdHafiza("Ahmet", ctx), /"Ahmet" ile ilgili/);   // kelime tutunca gömme çağrılmaz
  assert.equal(ctx.embeds.length, 2);
  assert.match(await cmdHafiza("uzay gemisi", ctx), /bir şey bulamadım/);   // yakın bir şey yoksa eski cevap
});

test("anlam: yapay zekâ yoksa, kota %70 üstü ya da okunamazsa, hata ya da süre dolarsa sessizce kelime aramasına düşer", async () => {
  const old = /Hafızada "kış günleri" ile ilgili bir şey bulamadım/;
  assert.match(await cmdHafiza("kış günleri", { ...make({ notes: NOTES }), anlam: null }), old);
  for (const use of [{ n: 7000 }, { n: 10, full: true }, new Error("yok")]) {
    const ctx = make({ notes: NOTES, use });
    assert.match(await cmdHafiza("kış günleri", ctx), old);
    assert.equal(ctx.embeds.length, 0, "kota uygun değilken gömme çağrılmaz");
  }
  assert.match(await cmdHafiza("kış günleri", { ...make({ notes: NOTES }), quota: null }), old);
  assert.match(await cmdHafiza("kış günleri", make({ notes: NOTES, use: { n: 6900 } })), /anlamca yakın/);
  assert.match(await cmdHafiza("kış günleri", make({ notes: NOTES, embed: async () => { throw new Error("3036"); } })), old);
  assert.match(await cmdHafiza("kış günleri", make({ notes: NOTES, embed: async (t) => t.map(() => [NaN]) })), old);
  const slow = make({ notes: NOTES, embed: () => new Promise(() => {}) });
  assert.equal(await anlamAra(slow, "kış", kayitlar({ notes: [{ id: 1, text: "kar" }] }), { ms: 20 }), null);
  const broken = make({ notes: NOTES });
  broken.anlam.call = async () => ({ error: "bilinmeyen iş" });
  assert.match(await cmdHafiza("kış günleri", broken), old);
});

test("anlam: silinen ve değişen kayıtların gömmesi temizlenir", async () => {
  const ctx = make({ notes: NOTES, items: ["kütüphaneye kitabı götür"] });
  await cmdHafiza("kış günleri", ctx);
  assert.ok(ctx.hub.data.has("anlam:not:2"));

  assert.match(await cmdHafiza("sil 2", ctx), /silindi/);
  assert.equal(ctx.hub.data.has("anlam:not:2"), false, "/hafiza sil gömmeyi hemen siler");

  // Aklımda maddesi değişti: eski gömme aramada düşer, yenisi gömülür, eski metin bulunmaz
  await ctx.kv.put(AKLIMDA_KEY, JSON.stringify({ items: [{ id: "a0", text: "faturayı öde", at: NOW }] }));
  const before = ctx.hub.data.get("anlam:aklimda:a0").h;
  assert.match(await cmdHafiza("ödünç kitap", ctx), /bir şey bulamadım/);
  assert.notEqual(ctx.hub.data.get("anlam:aklimda:a0").h, before);
  // Madde listeden çıktı: gömmesi bir sonraki aramada silinir
  await ctx.kv.put(AKLIMDA_KEY, JSON.stringify({ items: [] }));
  await cmdHafiza("para işleri", ctx);
  assert.equal(ctx.hub.data.has("anlam:aklimda:a0"), false);
  assert.ok(ctx.hub.data.has("anlam:not:1"));

  // Depo yalnız listedeki özetle eşleşen gömmeyi yazar, bozuk anahtarı yazmaz
  const r = await ANLAM_OPS.anlamara(ctx.hub, { turler: ["not"], kayitlar: [{ k: "not:9", h: "x" }],
    yaz: [{ k: "not:9", h: "y", v: "AA==" }, { k: "../x", h: "x", v: "AA==" }] });
  assert.deepEqual(r.eksik, ["not:9"]);
  assert.equal([...ctx.hub.data.keys()].some((k) => k.includes("..") || k === "anlam:not:9"), false);
});

test("anlam: gece eşitlemesi yalnız 04:42'de çalışır, siler ve eksikleri gömer", async () => {
  const ctx = make({ notes: NOTES });
  const load = async () => ({ notes: [{ id: 1, text: "kar" }, { id: 3, text: "pasta" }], items: [], ani: null });
  await ctx.hub.state.storage.put("anlam:not:2", { h: "eski", v: sikistir([1, 0]) });
  assert.equal(await anlamGece(ctx, load), null);
  const night = { ...ctx, now: trToMs(2026, 12, 24, 4, 42) };
  assert.deepEqual(await anlamGece(night, load), { silinen: 1, gomulen: 2 });
  assert.deepEqual([...ctx.hub.data.keys()].sort(), ["anlam:not:1", "anlam:not:3"]);
  assert.deepEqual(await anlamGece(night, load), { silinen: 0, gomulen: 0 });
  assert.equal(ctx.embeds.length, 1);
  const busy = make({ notes: NOTES });
  busy.quota = async () => ({ day: quotaDay(night.now), n: 8000 });
  assert.deepEqual(await anlamGece({ ...busy, now: night.now }, load), { silinen: 0, gomulen: 0 });
  assert.equal(busy.embeds.length, 0);
});

test("anlam: gömme kota sayacından geçer; fiyatı tabloda", async () => {
  assert.ok(PRICES[EMBED_MODEL]);
  assert.ok(callNeurons(EMBED_MODEL, { text: ["a".repeat(3000)] }, { data: [[0.1]] }) > 0);
  let state = null;
  const calls = [];
  const env = {
    AI: { run: async (model, input) => { calls.push(model); return { data: input.text.map(() => [0.1, 0.2]) }; } },
    PC: { idFromName: () => "id", get: () => ({ fetch: async (url, init) => {
      const r = addUse(state, JSON.parse(init.body)); state = r.state; return Response.json(r);
    } }) },
  };
  assert.deepEqual(await aiEmbed(env, ["x", "y"]), [[0.1, 0.2], [0.1, 0.2]]);
  assert.deepEqual(calls, [EMBED_MODEL]);
  assert.equal(state.calls, 1);
});

test("anlam: hafıza sorusu ve sohbet bağlamı anlamca yakın kayıtları kullanır", async () => {
  const ctx = make({ notes: NOTES, items: ["kütüphaneye kitabı götür"], ani: { "2026-12-01": { cap: "Buz tuttu her yer", at: NOW, v: "1" } } });
  const asked = [];
  const answers = [{ islemler: [{ ad: "hafiza_ara", metin: "kış mevsimi" }], yorum: "", cevap: "" }, { cevap: "İlk kar 1 Aralık'taydı.", fotograflar: [] }];
  Object.assign(ctx, {
    chatId: "42", sent: [], send: async (t) => { ctx.sent.push(t); return true; },
    ai: { chat: async (messages, options) => { asked.push(messages); return answers.shift(); } },
  });
  await handleMessage({ chat: { id: 42 }, text: "kışın neler yaşamıştım" }, ctx);
  const content = asked[1][1].content;
  assert.match(content, /kar yağdı/);
  assert.match(content, /Anı defteri, 1 Aralık 2026\) Buz tuttu/);

  const about = await aboutUser({ ...make({ notes: NOTES, ani: { "2026-12-01": { cap: "Buz tuttu", at: NOW, v: "1" } } }), schedule: {} }, "kışın geçen günler");
  assert.match(about, /anlamca ilgili[\s\S]*kar yağdı[\s\S]*Buz tuttu/);
  assert.doesNotMatch(await aboutUser({ ...make({ notes: NOTES }), anlam: null, schedule: {} }, "kışın geçen günler"), /anlamca/);
});

test("anlam: gömmeler yedeğe girmez; geri yüklemeden sonra değişen not eski gömmeyle bulunmaz", async () => {
  const ctx = make({ notes: NOTES });
  await cmdHafiza("kış günleri", ctx);
  const backup = await buildBackup(ctx.kv, NOW, async () => []);
  assert.doesNotMatch(JSON.stringify(backup), /anlam|"v":/);
  // Aynı kimlikle başka metin: özet tutmaz, yeniden gömülür
  await ctx.kv.put(MEMORY_KEY, JSON.stringify({ notes: [{ id: 2, at: NOW, kind: "not", text: "Fatura son günü 5'i" }] }));
  assert.match(await cmdHafiza("kış günleri", ctx), /bir şey bulamadım/);
  assert.match(await cmdHafiza("ödeme zamanı", ctx), /Fatura son günü/);
});
