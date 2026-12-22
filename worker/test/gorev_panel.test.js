import assert from "node:assert/strict";
import { test } from "node:test";
import { readWorld } from "../src/dunya.js";
import { GOREV_KEY, ONERI_PREFIX } from "../src/gorev.js";
import { PENDING_KEY, parseSchedule, trToMs } from "../src/logic.js";
import { PANEL_KEY, handlePanel, taskArgs } from "../src/panel.js";
import { PANEL_HTML } from "../src/panel_page.js";

// Bütün değerler uydurmadır (repo herkese açık). 22.12.2026 salı 10:00
const NOW = trToMs(2026, 12, 22, 10);
const TASKS = { next: 3, items: [
  { id: 1, hedef: "EE452 projesi", son: "2026-12-24", bas: "2026-12-20", adimlar: [{ n: 1, metin: "Raporu yaz", dk: 60, gun: "2026-12-22", hat: NOW + 3600e3 }, { n: 2, metin: "Sunum hazırla" }] },
  { id: 2, hedef: "Eski iş", son: "2026-12-21", bas: "2026-12-01", adimlar: [], bitti: "2026-12-21" },
] };

function make({ tasks = TASKS, rows = {}, ai = null } = {}) {
  const values = new Map(Object.entries({ [PANEL_KEY]: "dogru-anahtar", "fit:state": { rules: [], site: { at: NOW, list: [] } }, [GOREV_KEY]: tasks, ...rows })
    .map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const kv = { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
  const notified = [], rems = new Map([["rem:a", { key: "rem:a", at: NOW + 3600e3, text: "🎯 EE452 projesi: Raporu yaz", ev: "gorev:1:1" }]]);
  const ctx = {
    now: NOW, kv, schedule: parseSchedule("Salı 13:00-14:45 XX101 A1"), booked: {}, ai, homework: async () => [],
    reminders: {
      pending: async () => [...rems.values()],
      add: async (at, text, ev) => { rems.set(`rem:${at}`, { key: `rem:${at}`, at, text, ev }); },
      max: 100,
    },
    pc: { call: async (op) => { notified.push(op); return { ok: true }; } },
  };
  kv.delete = async (k) => { values.delete(k); rems.delete(k); };
  ctx.world = (opts) => readWorld(ctx, opts);
  return { ctx, kv, notified, rems };
}
const call = (ctx, method, body, key = "dogru-anahtar") => handlePanel(new Request("https://jarvis.x.workers.dev/panel/gorev", {
  method, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
}), ctx, {});
const stored = (kv) => JSON.parse(kv.values.get(GOREV_KEY)).items;

test("panel görev: anahtar ister; liste yalnız açık görevler; bozuk kayıt 503", async () => {
  const { ctx } = make();
  assert.equal((await call(ctx, "GET", null, "yanlis")).status, 401);
  assert.equal((await call(ctx, "POST", { op: "tamam", id: 1, n: 1 }, "yanlis")).status, 401);
  const d = await (await call(ctx, "GET")).json();
  assert.deepEqual([d.today, d.items.map((x) => x.id), d.done], ["2026-12-22", [1], 1]);
  assert.equal((await call(make({ tasks: "{bozuk" }).ctx, "GET")).status, 503);
});

test("panel görev: girdiler güven sınırında denetlenir", () => {
  const bad = [
    { op: "ekle", hedef: "A | B", son: "2026-12-25" }, { op: "ekle", hedef: "x".repeat(101), son: "2026-12-25" },
    { op: "ekle", hedef: "Staj", son: "cuma" }, { op: "ekle", hedef: "  ", son: "2026-12-25" }, { op: "ekle", hedef: "a\nb", son: "2026-12-25" },
    { op: "adim", id: 1, metin: "Rapor|60" }, { op: "adim", id: 1, metin: "Rapor", dk: "4" }, { op: "adim", id: 1, metin: "Rapor", dk: "1e3" },
    { op: "tamam", id: "1", n: 1 }, { op: "tamam", id: 1 }, { op: "tamam", id: 1.5, n: 1 }, { op: "kaydir", id: 1, n: 1, gun: "yarın" },
    { op: "hatirlat", id: 1, n: 1, saat: "25:00" }, { op: "hatirlat", id: 1, n: 1 }, { op: "sil" }, { op: "yok", id: 1 }, null,
  ];
  for (const b of bad) assert.equal(typeof taskArgs(b), "object", JSON.stringify(b));
  assert.equal(taskArgs({ op: "ekle", hedef: " Staj defteri ", son: "2027-01-05" }), "ekle Staj defteri | 2027-01-05");
  assert.equal(taskArgs({ op: "adim", id: 1, metin: "Kaynakça", dk: "30", gun: "" }), "adim 1 Kaynakça | 30 | ");
  assert.equal(taskArgs({ op: "adim", id: 1, metin: "Kaynakça", dk: "", gun: "" }), "adim 1 Kaynakça");
  assert.equal(taskArgs({ op: "hatirlat", id: 1, n: 2, gun: "2026-12-23", saat: "16:00" }), "hatirlat 1 2 2026-12-23 16:00");
  assert.equal(taskArgs({ op: "sil", id: 1 }), "sil 1 onayla");
});

test("panel görev: ekle, adım, bitti, kaydır komuttan geçer; düz yazı döner", async () => {
  const { ctx, kv } = make();
  const post = async (b) => { const r = await call(ctx, "POST", b); return { status: r.status, ...(await r.json()) }; };
  assert.match((await post({ op: "ekle", hedef: "Staj defteri", son: "2027-01-05" })).text, /^🎯 #3 Staj defteri · son gün 05\.01\.2027\./);
  assert.doesNotMatch((await post({ op: "ekle", hedef: "Burs", son: "2026-12-30" })).text, /\/gorev/, "komut ipuçları atılır");
  assert.match((await post({ op: "adim", id: 1, metin: "Kaynakça", dk: "30", gun: "2026-12-23" })).text, /3\. Kaynakça · 30 dk · yarın/);
  assert.match((await post({ op: "adim", id: 1, metin: "Ek", gun: "2026-12-26" })).text, /son günden .* sonra olamaz/);
  assert.match((await post({ op: "tamam", id: 1, n: 2 })).text, /✅ 2\. Sunum hazırla/);
  assert.match((await post({ op: "kaydir", id: 1, n: 3, gun: "2026-12-24" })).text, /Perşembe 24\.12/);
  assert.equal(stored(kv)[0].adimlar[2].kayma, 1);
});

test("panel görev: hatırlatma kuran ya da kurulu olanı silen işlem panel önbelleğini yeniler; ötekiler yenilemez", async () => {
  const a = make();
  await call(a.ctx, "POST", { op: "tamam", id: 1, n: 2 });   // hatırlatmasız adım
  await call(a.ctx, "POST", { op: "adim", id: 1, metin: "Ek" });
  assert.deepEqual(a.notified, []);
  await call(a.ctx, "POST", { op: "hatirlat", id: 1, n: 3, saat: "16:00" });
  assert.deepEqual(a.notified, ["notify"]);

  const b = make();
  await call(b.ctx, "POST", { op: "tamam", id: 1, n: 1 });
  assert.deepEqual(b.notified, ["notify"]);
  assert.equal(b.rems.size, 0, "adımın hatırlatması silindi");
  const c = make();
  await call(c.ctx, "POST", { op: "sil", id: 1 });
  assert.deepEqual([c.notified, stored(c.kv).map((x) => x.id)], [["notify"], [2]]);
});

test("panel görev: sil onaylı biçimde siler; bitti kapatır", async () => {
  const { ctx, kv } = make();
  assert.match((await (await call(ctx, "POST", { op: "bitti", id: 1 })).json()).text, /🏁 EE452 projesi kapandı/);
  assert.equal(stored(kv)[0].bitti, "2026-12-22");
  assert.match((await (await call(ctx, "POST", { op: "sil", id: 1 })).json()).text, /görevi silindi/);
  assert.deepEqual(stored(kv).map((x) => x.id), [2]);
});

test("panel görev: plan öner → kaydet; Vazgeç öneriyi ve bekleyen onayını siler, başka onaya dokunmaz", async () => {
  const plan = { adimlar: [{ metin: "Literatür tara", dk: 60, gun: "2026-12-23" }] };
  const ai = { chat: async () => plan };
  const { ctx, kv } = make({ ai });
  const r = await (await call(ctx, "POST", { op: "planla", id: 1 })).json();
  assert.equal(r.oneri, true);
  assert.match(r.text, /Literatür tara/);
  assert.deepEqual(JSON.parse(kv.values.get(PENDING_KEY)), { gorev: { id: 1 } });
  assert.match((await (await call(ctx, "POST", { op: "plan_vazgec", id: 1 })).json()).text, /planı kaydetmedim/);
  assert.equal(kv.values.has(ONERI_PREFIX + 1), false);
  assert.equal(kv.values.has(PENDING_KEY), false);

  await call(ctx, "POST", { op: "planla", id: 1 });
  assert.match((await (await call(ctx, "POST", { op: "planla_onayla", id: 1 })).json()).text, /1 adım kaydedildi/);
  assert.equal(kv.values.has(PENDING_KEY), false);
  assert.equal(stored(kv)[0].adimlar.at(-1).metin, "Literatür tara");

  const other = make({ ai, rows: { [PENDING_KEY]: { odeme: { id: 1, ay: "2026-12" } } } });
  await call(other.ctx, "POST", { op: "plan_vazgec", id: 1 });
  assert.deepEqual(JSON.parse(other.kv.values.get(PENDING_KEY)), { odeme: { id: 1, ay: "2026-12" } });
  const none = await (await call(make().ctx, "POST", { op: "planla", id: 1 })).json();
  assert.equal(none.oneri, false, "yapay zekâ yoksa öneri yok");
});

test("panel sayfası: Görevler bölümü ve hızlı düğmesi var; metinler textContent ile", () => {
  for (const id of ["s-gorev", "taskNow", "taskForm", "taskList", "taskPlan", "taskPlanSave", "taskPlanDrop"]) assert.match(PANEL_HTML, new RegExp(`id="${id}"`), id);
  assert.match(PANEL_HTML, /if \(v === "s-gorev"\) loadGorev\(\);/);
});
