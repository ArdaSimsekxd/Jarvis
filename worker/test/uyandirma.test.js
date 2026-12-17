import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { WAKE_DETECTOR } from "../src/uyandirma.js";

const fx = JSON.parse(readFileSync(new URL("./fixtures/uyandirma.json", import.meta.url), "utf8"));
const f32 = (b64) => { const s = Buffer.from(b64, "base64"); return new Float32Array(s.buffer.slice(s.byteOffset, s.byteOffset + s.length)); };
const W = vm.runInNewContext(WAKE_DETECTOR + "; ({wakeModel, wakeLogMel, wakeScore, wakeDetector})", { Float32Array, Math, atob });

test("uyandırma: log-mel Python ile aynı", () => {
  const got = W.wakeLogMel(f32(fx.audio)), want = f32(fx.logmel);
  assert.equal(got.length, 3920);
  let max = 0;
  for (let i = 0; i < want.length; i++) max = Math.max(max, Math.abs(got[i] - want[i]));
  assert.ok(max < 1e-3, "en büyük fark " + max);
});

test("uyandırma: skor Python ile aynı", () => {
  const model = W.wakeModel(fx.model);
  const score = W.wakeScore(model, W.wakeLogMel(f32(fx.audio)));
  assert.ok(Math.abs(score - fx.score) < 1e-4, "fark " + Math.abs(score - fx.score));
});

test("uyandırma: sessizlik NaN üretmez", () => {
  const model = W.wakeModel(fx.model);
  for (const v of [0, 1]) {
    const a = new Float32Array(16000).fill(v);
    assert.ok(Number.isFinite(W.wakeScore(model, W.wakeLogMel(a))));
  }
});

test("uyandırma: 2 sn içinde ikinci tetik yok", () => {
  const json = JSON.parse(JSON.stringify(fx.model));
  json.dense.b = 20;
  const det = W.wakeDetector(W.wakeModel(json));
  const hits = [];
  for (let i = 0; i < 40; i++) if (det.push(new Float32Array(1600))) hits.push(i * 1600);
  assert.ok(hits.length >= 1 && hits.length <= 2, "tetik sayısı " + hits.length);
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i] - hits[i - 1] >= 32000);
});

test("uyandırma: bozuk model reddedilir", () => {
  const m = (f) => { const j = JSON.parse(JSON.stringify(fx.model)); f(j); return W.wakeModel(j); };
  assert.equal(m((j) => { j.format = 2; }), null);
  assert.equal(m((j) => { delete j.convs; }), null);
  assert.equal(m((j) => { j.mean = j.mean.slice(1); }), null);
});

test("uyandırma: sayfa kodunda ${ yok", () => {
  assert.ok(!WAKE_DETECTOR.includes("${"));
});
