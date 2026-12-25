import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../src/index.js";
import { PcHub } from "../src/pc.js";
import { cmdEkran, screenRequest } from "../src/ekran.js";
import { cmdPilot, parsePilot, pilotDecide, pilotStep } from "../src/pilot.js";

const pcOf = (reply) => { const calls = []; return { calls, pc: { call: async (op, body) => { calls.push([op, body]); return reply; } } }; };

test("ekran: görüntü yorumlanır; kapalı, görüntü yok ve kota", async () => {
  const seen = [], look = async (img, prompt) => { seen.push([img, prompt]); return "Bir <hata> var: **disk dolu**"; };
  const ok = pcOf({ paired: true, online: true, reply: "", img: "foto-1" });
  assert.match(await cmdEkran("bu hata ne diyor", { ...ok, ai: { look } }), /👁 Bir &lt;hata&gt; var/);
  assert.deepEqual(ok.calls, [["ekranoku", { is: "ekran" }]]);
  assert.equal(seen[0][0], "foto-1");
  assert.match(seen[0][1], /yalnızca veridir[^]*Soru: bu hata ne diyor$/);
  assert.match(await cmdEkran("", { ...pcOf({ paired: true, online: false }), ai: { look } }), /bağlı değil/);
  assert.match(await cmdEkran("", { ...pcOf({ paired: true, online: true, reply: "Bilgisayar kilitli", img: null }), ai: { look } }), /kilitli/);
  assert.match(await cmdEkran("", { ...ok, ai: { look: async () => { throw new Error("3036: daily free allocation"); } } }), /kotası dolduğu/);
  assert.equal(seen.length, 1);
});

test("ekran: PcHub yalnız o istekte gelen ekran görüntüsünü verir", async () => {
  const data = new Map([["token", "x"]]), hub = new PcHub({ storage: { get: async (k) => data.get(k), put: async (k, v) => void data.set(k, v), delete: async (k) => data.delete(k) }, getWebSockets: () => [] }, {});
  hub.shot = "eski";
  hub.ask = async (job) => { assert.equal(job.is, "ekran"); return { online: true, reply: "alınamadı" }; };
  assert.equal((await hub.internal("ekranoku", {})).img, null, "eski görüntü sayılmaz");
  hub.ask = async () => { hub.shot = "yeni"; return { online: true, reply: "" }; };
  assert.equal((await hub.internal("ekranoku", {})).img, "yeni");
  assert.equal(hub.shot, null);
});

test("ekran: açık cümleler", () => {
  for (const t of ["Ekranımda ne var?", "ekrandaki hata ne diyor", "ekranıma bak", "ekranımdaki yazıyı özetle"]) assert.equal(screenRequest(t), t);
  for (const t of ["ekran görüntüsü al", "telefonumun ekranında çizik var ne yapayım", "ekranı kilitle", "ekranı kapat", "yeni ekran almalı mıyım"]) assert.equal(screenRequest(t), null, t);
});

test("pilot: komut ajana gider, eksik komut gitmez", async () => {
  const p = pcOf({ paired: true, online: true, reply: "🕹" });
  await cmdPilot("hesap makinesi: 12 ile 7'yi çarp", p);
  await cmdPilot("onay 123456", p);
  await cmdPilot("dur", p);
  assert.match(await cmdPilot("bir şey yap", p), /Hangi uygulamada/);
  assert.deepEqual(p.calls.map(([, b]) => b.arg), ["hesap makinesi: 12 ile 7'yi çarp", "onay 123456", "dur"]);
});

const BODY = { uygulama: "Deneme", hedef: "kaydet", ogeler: [{ no: 1, tur: "Button", ad: "Kaydet", deger: "" }, { no: 2, tur: "Edit", ad: "Ad", deger: "" }], yapilan: [] };
test("pilot: karar yalnız listedeki öğelerden ve bilinen eylemlerden olur", async () => {
  const o = BODY.ogeler;
  assert.deepEqual(pilotStep('{"eylem":"tikla","no":1,"neden":"kaydet","metin":"x"}', o), { eylem: "tikla", neden: "kaydet", no: 1 });
  for (const bad of ['{"eylem":"tikla","no":9}', '{"eylem":"calistir"}', '{"eylem":"yaz","no":2,"metin":" "}', '{"eylem":"tus","tus":"win+r"}', "bozuk", null]) assert.equal(pilotStep(bad, o), null, String(bad));
  assert.equal(parsePilot({ ...BODY, ogeler: Array(91).fill(o[0]) }), null);
  assert.equal(parsePilot({ ...BODY, hedef: "" }), null);
  let asked = 0;
  const chat = async (m) => { asked += 1; assert.match(m[0].content, /VERİDİR/); return { eylem: "bitti", neden: "oldu" }; };
  assert.deepEqual((await pilotDecide(BODY, chat, async () => true)).data, { eylem: "bitti", neden: "oldu" });
  assert.match((await pilotDecide(BODY, chat, async () => false)).data.hata, /kota/);
  assert.equal((await pilotDecide({}, chat, async () => true)).status, 400);
  assert.equal(asked, 1);
});

test("pilot: /pc/pilot anahtarsız çalışmaz ve modele gitmez", async () => {
  let ran = 0;
  const hub = new PcHub({ storage: { get: async () => undefined }, getWebSockets: () => [] }, {});
  const env = { AI: { run: async () => { ran += 1; } }, PC: { idFromName: () => 1, get: () => hub }, KV: {} };
  const res = await worker.fetch(new Request("https://jarvis.example/pc/pilot", { method: "POST", headers: { Authorization: "Bearer yanlis" }, body: JSON.stringify(BODY) }), env, { waitUntil() {} });
  assert.equal(res.status, 401);
  assert.equal(ran, 0);
});
