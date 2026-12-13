import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { trToMs } from "../src/logic.js";
import { checkNotifications } from "../src/durum.js";
import { selfCheck } from "../src/saglik.js";
import { crawlTram, TRAM_KEY } from "../src/tram.js";

const at = (hh, mm) => trToMs(2026, 12, 12, hh, mm);
const done = (time, conclusion = "success") => ({ run: { at: time, conclusion } });

function setup() {
  const data = new Map();
  const sent = [], calls = [];
  return {
    now: at(13, 8), sent, calls, data,
    kv: {
      get: async k => data.get(k) ?? null,
      put: async (k, v) => data.set(k, v),
      delete: async k => data.delete(k),
    },
    runs: async file => { calls.push(file); return done(at(13, 0)); },
    send: async text => { sent.push(text); return true; },
  };
}

test("gerçek cron ile bir saatte bir site denemesi, altı tramvay ve altı iş akışı kontrolü", async () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const step = Number(toml.match(/^crons\s*=\s*\["\*\/(\d+) \* \* \* \*"/m)?.[1]);
  assert.ok(step > 0);
  const ctx = setup();
  let probes = 0, trams = 0;
  ctx.data.set(TRAM_KEY, JSON.stringify({ at: at(11, 0), stops: { x: {} } }));
  for (let m = 0; m < 60; m += step) {
    ctx.now = at(11, m);
    await selfCheck(ctx, [{ name: "Test", run: async () => { probes++; } }]);
    if (!(await crawlTram(ctx)).skipped) trams++;
    await checkNotifications(ctx);
  }
  assert.deepEqual([probes, trams, ctx.calls.length], [1, 6, 6]);
  assert.ok(ctx.calls.every(file => file === "canvas.yml"));
});

test("gece ve sabah başlangıcında, ayrıca erişim yokken sorgu yapılmaz", async () => {
  const ctx = setup();
  for (const now of [at(1, 8), at(7, 8), at(7, 18)]) await checkNotifications({ ...ctx, now });
  await checkNotifications({ ...ctx, runs: null });
  assert.deepEqual(ctx.calls, []);
  assert.deepEqual(ctx.sent, []);
});

test("gecikme tek uyarı üretir, API hatası iyileşme sayılmaz, başarı bir kez bildirilir", async () => {
  const ctx = setup();
  const results = [done(at(12, 43)), done(at(12, 42)), done(at(12, 42)), { error: 503 },
    { run: null }, done(at(13, 0), "cancelled"), done(at(13, 0)), done(at(13, 0))];
  for (const result of results) await checkNotifications({ ...ctx, runs: async () => result });
  assert.equal(ctx.sent.length, 2);
  assert.match(ctx.sent[0], /gecik/i);
  assert.match(ctx.sent[1], /✅/);
});

test("başarısız iş bildirilir, Telegram reddettiyse tekrar denenir", async () => {
  const ctx = setup();
  ctx.runs = async () => done(at(13, 0), "failure");
  await checkNotifications({ ...ctx, send: async () => false });
  await checkNotifications(ctx);
  await checkNotifications(ctx);
  assert.equal(ctx.sent.length, 1);
  assert.match(ctx.sent[0], /hata/i);
});

test("07:28'de gece öncesinden kalan sonuç gecikme sayılır, reddedilen düzelme yeniden gönderilir", async () => {
  const ctx = setup();
  ctx.now = at(7, 28);
  ctx.runs = async () => done(at(7, 28) - 8 * 3600000);
  await checkNotifications(ctx);
  assert.match(ctx.sent[0], /gecik/i);
  ctx.runs = async () => done(at(7, 27));
  await checkNotifications({ ...ctx, send: async () => false });
  await checkNotifications(ctx);
  assert.equal(ctx.sent.length, 2);
  assert.match(ctx.sent[1], /✅/);
});

test("sağlıklı veya okunamayan bir sonuç yeni uyarı ve KV kaydı oluşturmaz", async () => {
  const ctx = setup();
  for (const result of [done(at(13, 0)), { error: 403 }, { run: null }, done(NaN), done(at(14, 0))]) {
    await checkNotifications({ ...ctx, runs: async () => result });
  }
  assert.deepEqual(ctx.sent, []);
  assert.equal(ctx.data.size, 0);
});
