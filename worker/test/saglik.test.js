import test from "node:test";
import assert from "node:assert/strict";
import { trToMs } from "../src/logic.js";
import { PROBES, SAGLIK_KEY, healthLines, runProbes, selfCheck } from "../src/saglik.js";

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}

const day = (d, hh = 11, mm = 2) => trToMs(2026, 12, d, hh, mm);

test("kendini deneme: günde bir kez, yalnız bozulunca ve düzelince haber verir", async () => {
  const kv = fakeKv();
  const sent = [];
  let busOk = true;
  const probes = [
    { name: "Otobüs", run: async () => { if (!busOk) throw new Error("HTTP 302"); } },
    { name: "Eczane", run: async () => {} },
  ];
  const ctx = (now) => ({ kv, now, send: async (t) => { sent.push(t); } });

  assert.equal(await selfCheck(ctx(day(12, 11, 8)), probes), null, "deneme dakikası dışında");
  assert.deepEqual(await selfCheck(ctx(day(12)), probes), { Otobüs: null, Eczane: null });
  assert.equal(sent.length, 0, "hepsi çalışıyorsa sessiz");
  assert.match((await healthLines(kv)).join("\n"), /hepsi çalışıyor/);

  busOk = false;
  assert.equal(await selfCheck(ctx(day(12)), probes), null, "aynı gün ikinci kez denenmez");
  await selfCheck(ctx(day(13)), probes);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /⚠️ Otobüs bozuk: HTTP 302/);
  assert.match((await healthLines(kv)).join("\n"), /❌ Otobüs: HTTP 302/);

  await selfCheck(ctx(day(14)), probes);
  assert.equal(sent.length, 1, "aynı bozukluk her gün tekrarlanmaz");

  busOk = true;
  await selfCheck(ctx(day(15)), probes);
  assert.match(sent[1], /✅ Otobüs yeniden çalışıyor/);
  assert.doesNotMatch(sent[1], /bozuk/);
});

test("kendini deneme: gerçek denemeler önbelleğe bakmadan siteye gider, HTTP hatasını sebep olarak yazar", async () => {
  const urls = [];
  const ctx = {
    now: day(12),
    cache: { get: async () => { throw new Error("önbellek kullanılmamalı"); }, put: async () => {} },
    webFetch: async (url) => { urls.push(url); return new Response("", { status: 500 }); },
  };
  const results = await runProbes(ctx);
  assert.deepEqual(Object.keys(results), PROBES.map((p) => p.name));
  assert.equal(results["Otobüs durak arama"], "HTTP 500");
  assert.equal(results["Tramvay durakları"], "HTTP 500");
  assert.equal(results["Nöbetçi eczane"], "hiçbir kaynak okunamadı");
  assert.ok(urls.length <= 12, "ücretsiz plandaki istek sınırına uzak");
});

test("kendini deneme: /durum satırı henüz denenmediyse saati söyler; bozuk kayıt çökertmez", async () => {
  assert.match((await healthLines(fakeKv())).join(""), /henüz denenmedi \(her gün 11:02/);
  assert.match((await healthLines(fakeKv({ [SAGLIK_KEY]: "bozuk" }))).join(""), /henüz denenmedi/);
});

test("ilk tur kaçarsa 11:12'de dener, mesaj reddedilirse sonraki turda tekrar yollar", async () => {
  const kv = fakeKv();
  const probes = [{ name: "Durak", run: async () => { throw new Error("HTTP 500"); } }];
  let attempts = 0;
  for (const mm of [12, 22, 32]) {
    await selfCheck({ kv, now: day(12, 11, mm), send: async () => ++attempts > 1 }, probes);
  }
  assert.equal(attempts, 2);
  assert.match((await healthLines(kv)).join(""), /Durak: HTTP 500/);
});
