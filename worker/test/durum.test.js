import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { STATUS_JOBS, cmdDurum, lastRun, missingSetup } from "../src/durum.js";
import { PLAN_SCHEMA, plannerPrompt, toSteps } from "../src/brain.js";
import { HELP, trToMs } from "../src/logic.js";

const NOW = trToMs(2026, 12, 5, 14, 46);   // Cumartesi öğleden sonra
const done = (at, conclusion = "success") => ({ run: { at, conclusion } });

// Her şeyi kurulu, her şeyi yolunda bir bot
function healthy(over = {}) {
  const asked = [];
  const runs = {
    "canvas.yml": done(trToMs(2026, 12, 5, 14, 40)),
    "morning.yml": done(trToMs(2026, 12, 5, 8, 0)),
    "evening.yml": done(trToMs(2026, 12, 4, 21, 0)),
    ...over.runs,
  };
  return {
    asked,
    ctx: {
      now: NOW,
      repo: "kisi/Jarvis",
      version: trToMs(2026, 12, 5, 14, 30),
      runs: async (file) => runs[file],
      ai: { chat: async (messages, options) => { asked.push(options); return "tamam"; } },
      pc: { call: async (op) => (op === "status" ? { paired: true, online: true } : {}) },
      canvas: () => {}, schedule: { 1: [{ start: "10:00" }] }, booked: {}, webKey: "k", cargoKey: "k", profile: "p", gmail: {}, calendar: () => {},
      ...over.ctx,
    },
  };
}

test("durum: her şey yolundayken kısa bir özet verir", async () => {
  const { ctx, asked } = healthy();
  const out = await cmdDurum("", ctx);
  assert.match(out, /🤖 Bot çalışıyor · son kurulum bugün 14:30/);
  assert.match(out, /🧠 Yapay zekâ: çalışıyor \(\d+,\d sn\)/);
  assert.match(out, /💻 Bilgisayar: açık ve bağlı/);
  assert.match(out, /✅ Canvas ve mail kontrolü: bugün 14:40 \(6 dk önce\)/);
  assert.match(out, /✅ Sabah özeti: bugün 08:00/);
  assert.match(out, /✅ Akşam önizlemesi: dün 21:00/);
  assert.doesNotMatch(out, /⚠️|❌|Kurulu değil/);
  assert.deepEqual(asked, [{ maxTokens: 5 }], "yapay zekâya tek, çok kısa bir soru sorulur");
});

test("durum: Canvas kontrolü gecikince ve bir iş hata verince söyler", async () => {
  const { ctx } = healthy({ runs: { "canvas.yml": done(trToMs(2026, 12, 5, 13, 50)), "morning.yml": done(trToMs(2026, 12, 5, 8, 0), "failure") } });
  const out = await cmdDurum("", ctx);
  assert.match(out, /⚠️ Canvas ve mail kontrolü: bugün 13:50 \(56 dk önce\) · gecikti/);
  assert.match(out, /Bot işi başlatamamış ya da GitHub geciktiriyor/);
  assert.match(out, /❌ Sabah özeti: bugün 08:00 · hata verdi/);
  assert.match(out, /href="https:\/\/github.com\/kisi\/Jarvis\/actions"/);
});

test("durum: sessiz saatlerde ve hemen sonrasında Canvas'ın durması gecikme sayılmaz", async () => {
  const last = { runs: { "canvas.yml": done(trToMs(2026, 12, 4, 23, 50)) } };
  const night = await cmdDurum("", healthy({ ...last, ctx: { now: trToMs(2026, 12, 5, 3, 0) } }).ctx);
  assert.match(night, /✅ Canvas ve mail kontrolü: dün 23:50 \(3 saat önce\) · gece duruyor, sabah sürer/);
  const morning = await cmdDurum("", healthy({ ...last, ctx: { now: trToMs(2026, 12, 5, 7, 10) } }).ctx);
  assert.doesNotMatch(morning, /⚠️/, "07:00'deki ilk tur henüz gelmemiş olabilir");
  const late = await cmdDurum("", healthy({ ...last, ctx: { now: trToMs(2026, 12, 5, 7, 40) } }).ctx);
  assert.match(late, /⚠️ Canvas ve mail kontrolü/);
});

test("durum: GitHub'a bakılamıyorsa nedenini söyler", async () => {
  const noToken = await cmdDurum("", healthy({ ctx: { runs: null } }).ctx);
  assert.match(noToken, /<code>DISPATCH_TOKEN<\/code> girilmemiş/);

  for (const [error, text] of [[401, /süresi dolmuş olabilir/], [403, /süresi dolmuş olabilir/], [404, /bulamadım/], [0, /ulaşamadım/]]) {
    const out = await cmdDurum("", healthy({ ctx: { runs: async () => ({ error }) } }).ctx);
    assert.match(out, text, String(error));
    assert.equal(out.split("⚠️").length, 2, "aynı hata üç kez yazılmaz");
  }

  const fresh = await cmdDurum("", healthy({ runs: { "evening.yml": { run: null } } }).ctx);
  assert.match(fresh, /▫️ Akşam önizlemesi: henüz hiç çalışmamış/);
});

test("durum: yapay zekâ, bilgisayar ve eksik kurulumlar", async () => {
  const down = await cmdDurum("", healthy({ ctx: { ai: { chat: async () => { throw new Error("kota"); } } } }).ctx);
  assert.match(down, /🧠 Yapay zekâ: cevap vermedi\. Günlük ücretsiz kota dolmuş olabilir/);
  const empty = await cmdDurum("", healthy({ ctx: { ai: { chat: async () => "  " } } }).ctx);
  assert.match(empty, /cevap vermedi/, "boş cevap da çalışmıyor sayılır");
  assert.match(await cmdDurum("", healthy({ ctx: { ai: null } }).ctx), /🧠 Yapay zekâ: kurulu değil/);

  const offline = await cmdDurum("", healthy({ ctx: { pc: { call: async () => ({ paired: true, online: false }) } } }).ctx);
  assert.match(offline, /💻 Bilgisayar: çevrimdışı/);
  assert.match(await cmdDurum("", healthy({ ctx: { pc: { call: async () => ({ paired: false }) } } }).ctx), /bağlı değil \(kurmak için \/pc bağla\)/);
  assert.match(await cmdDurum("", healthy({ ctx: { pc: { call: async () => { throw new Error("x"); } } } }).ctx), /durumu okunamadı/);
  assert.doesNotMatch(await cmdDurum("", healthy({ ctx: { pc: null } }).ctx), /Bilgisayar/);
  assert.match(await cmdDurum("", healthy({ ctx: { version: null } }).ctx), /🤖 Bot çalışıyor\n/);

  const bare = { canvas: null, schedule: {}, booked: null, webKey: null, cargoKey: null, profile: "", gmail: null, calendar: null };
  assert.equal(missingSetup(bare).length, 8);
  const out = await cmdDurum("", healthy({ ctx: bare }).ctx);
  assert.match(out, /⚙️ Kurulu değil: Canvas \(<code>CANVAS_TOKEN<\/code>\), ders programı \(<code>DERS_PROGRAMI<\/code>\), fitness/);
  assert.match(out, /TAVILY_API_KEY.*TRACK17_KEY.*PROFIL/);
});

test("durum: GitHub'dan main dalındaki son biten çalışma okunur", async () => {
  const seen = [];
  const reply = (status, body) => async (url, init) => { seen.push({ url, init }); return new Response(JSON.stringify(body), { status }); };
  const ok = await lastRun(reply(200, { workflow_runs: [{ run_started_at: "2026-12-05T11:40:00Z", created_at: "x", conclusion: "success" }] }), "kisi/Jarvis", "gizli", "canvas.yml");
  assert.deepEqual(ok, { run: { at: Date.parse("2026-12-05T11:40:00Z"), conclusion: "success" } });
  assert.equal(seen[0].url, "https://api.github.com/repos/kisi/Jarvis/actions/workflows/canvas.yml/runs?branch=main&status=completed&per_page=1");
  assert.equal(seen[0].init.headers.Authorization, "Bearer gizli");
  assert.equal(seen[0].init.headers["User-Agent"], "jarvis-worker");
  assert.ok(seen[0].init.signal, "takılırsa süre sınırı var");

  assert.deepEqual(await lastRun(reply(200, { workflow_runs: [] }), "r", "t", "f"), { run: null });
  assert.deepEqual(await lastRun(reply(401, {}), "r", "t", "f"), { error: 401 });
  assert.deepEqual(await lastRun(async () => { throw new TypeError("ağ"); }, "r", "t", "f"), { error: 0 });
  assert.deepEqual(STATUS_JOBS.map((j) => j.file), ["canvas.yml", "morning.yml", "evening.yml"]);
});

test("durum: komut menüde, yardımda ve yapay zekâda", () => {
  assert.deepEqual(toSteps([{ ad: "jarvis_durumu" }], {}).map((s) => [s.type, s.command, s.args]), [["run", "durum", ""]]);
  assert.ok(PLAN_SCHEMA.properties.islemler.items.properties.ad.enum.includes("jarvis_durumu"));
  assert.match(plannerPrompt(NOW, []), /"ad":"jarvis_durumu"/);
  assert.match(HELP, /\/durum — /);
  const root = new URL("../../", import.meta.url);
  // Komut listesi betikte tek tırnak içinde gider: açıklamadaki bir kesme işareti (Jarvis'in) betiği bozar
  const menu = /setMyCommands" -H "Content-Type: application\/json" -d '([^']*)'/.exec(readFileSync(new URL("scripts/deploy_worker.sh", root), "utf8"));
  assert.ok(menu, "komut listesi bulunur");
  assert.ok(JSON.parse(menu[1]).commands.some((c) => c.command === "durum"), "komut listesi bozulmadan okunur ve /durum içinde");
  assert.match(readFileSync(new URL("README.md", root), "utf8"), /\| `\/durum` \|/);
});

test("hızlı durum yalnızca kayıtları okur, eski fitness kaydını bildirir", async () => {
  let calls = 0;
  const live = async () => { calls++; throw Error("çağrılmamalı"); };
  const state = { rules: [], site: { at: NOW - 3 * 3600000, list: [{ ref: "gizli" }] } };
  const kv = { get: async key => key === "fit:state" ? JSON.stringify(state) : key === "saglik:canvas" ? "1" : null };
  const { ctx } = healthy({ ctx: { kv, ai: { chat: live }, quota: live, pc: { call: live }, runs: live, booked: { fetch: live } } });
  const out = await cmdDurum("hızlı", ctx);
  assert.match(out, /bugün 11:46/);
  assert.match(out, /kaydı eski/);
  assert.match(out, /uyarı hâlâ açık/);
  assert.doesNotMatch(out, /gizli/);
  state.site.at = NOW;
  assert.doesNotMatch(await cmdDurum("hizli", ctx), /kaydı eski/);
  assert.equal(calls, 0);
});

test("hızlı durum okunamayan kayıtları sağlıklı saymaz", async () => {
  const { ctx } = healthy({ ctx: { kv: { get: async () => { throw Error("gizli"); } } } });
  const out = await cmdDurum("hızlı", ctx);
  assert.match(out, /doğrulanabilir bir okuma yok/);
  assert.match(out, /uyarı kaydı okunamadı/);
  assert.doesNotMatch(out, /gizli|hepsi çalışıyor|açık uyarı yok/);
});
