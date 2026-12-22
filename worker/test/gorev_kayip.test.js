import assert from "node:assert/strict";
import { test } from "node:test";
import { GOREV_KEY, READ_FAIL, cmdGorev } from "../src/gorev.js";
import { taskRequest } from "../src/gorev_dil.js";
import { trToMs } from "../src/logic.js";
import { PANEL_KEY, handlePanel } from "../src/panel.js";

// Bütün değerler uydurmadır (repo herkese açık). 22.12.2026 salı 10:00
const NOW = trToMs(2026, 12, 22, 10);
const TASKS = { next: 3, items: [
  { id: 1, hedef: "EE452 projesi", son: "2026-12-24", bas: "2026-12-20", adimlar: [{ n: 1, metin: "Raporu yaz", dk: 60 }] },
  { id: 2, hedef: "Burs başvurusu", son: "2026-12-30", bas: "2026-12-21", adimlar: [] },
] };

function make(raw, { failGet = false } = {}) {
  const values = new Map([[PANEL_KEY, "k"]]);
  if (raw !== undefined) values.set(GOREV_KEY, typeof raw === "string" ? raw : JSON.stringify(raw));
  const puts = [];
  const kv = {
    values, puts,
    async get(k) { if (failGet && k === GOREV_KEY) throw new Error("KV geçici hata"); return values.get(k) ?? null; },
    async put(k, v) { puts.push(k); values.set(k, v); },
    async delete(k) { values.delete(k); rems.delete(k); },
  };
  const rems = new Map();
  const ctx = {
    now: NOW, kv,
    reminders: {
      pending: async () => [...rems.values()],
      add: async (at, text, ev) => { rems.set(`rem:${at}`, { key: `rem:${at}`, at, text, ev }); },
      max: 100,
    },
    pc: { call: async () => ({ ok: true }) },
  };
  return { ctx, kv, rems };
}

// Regresyon: okunamayan ya da bozuk kayıt boş sanılıp üstüne yazılınca bütün görevler siliniyordu
test("görev kaydı okunamaz ya da bozuksa hiçbir yazma yolu üstüne yazmaz", async () => {
  const broken = [
    ["okuma hatası", TASKS, { failGet: true }],
    ["bozuk JSON", "{bozuk", {}],
    ["bozuk görev", { next: 3, items: [TASKS.items[0], { id: "2", hedef: "Burs" }] }, {}],
    ["bozuk adım", { next: 3, items: [{ ...TASKS.items[0], adimlar: [{ n: 1, metin: "Raporu yaz" }, { metin: 5 }] }] }, {}],
  ];
  for (const [name, raw, opt] of broken) {
    for (const args of ["ekle Staj defteri | 05.01", "adim 1 Kaynakça | 30", "tamam 1 1", "bitti 1", "sil 1 onayla", ""]) {
      const { ctx, kv } = make(raw, opt);
      const before = kv.values.get(GOREV_KEY);
      assert.equal(await cmdGorev(args, ctx), READ_FAIL, `${name}: /gorev ${args}`);
      assert.deepEqual([kv.puts, kv.values.get(GOREV_KEY)], [[], before], `${name}: /gorev ${args} yazmadı`);
    }
    // Düz cümle: görev sözü varsa aynı cevap, yoksa planlayıcıya geçer; panel 503 verir
    const { ctx, kv } = make(raw, opt);
    assert.deepEqual(await taskRequest("yeni görev: Staj defteri, son gün cuma", ctx), { reply: READ_FAIL }, name);
    assert.equal(await taskRequest("raporu bitirdim", ctx), null, name);
    const r = await handlePanel(new Request("https://jarvis.x.workers.dev/panel/gorev", {
      method: "POST", headers: { Authorization: "Bearer k", "Content-Type": "application/json" }, body: JSON.stringify({ op: "tamam", id: 1, n: 1 }),
    }), ctx, {});
    assert.equal(r.status, 503, name);
    assert.deepEqual(kv.puts, [], `${name}: panel yazmadı`);
  }
});

test("kayıt hiç yoksa görev eklenir; next eski numaraların altına inmez", async () => {
  const empty = make();
  assert.match(await cmdGorev("ekle Staj defteri | 05.01", empty.ctx), /^🎯 #1 /);
  const low = make({ ...TASKS, next: 1 });
  assert.match(await cmdGorev("ekle Staj defteri | 05.01", low.ctx), /^🎯 #3 /, "1 ve 2 dolu: yeni numara 3");
});

// Regresyon: aynı adıma başka saatte hatırlatma kurunca eskisi de kalıyor, ikisi de çalıyordu
test("adımın hatırlatma saati değişince eskisi kalkar; aynı saat ikinci kez kurulmaz", async () => {
  const { ctx, kv, rems } = make(TASKS);
  assert.match(await cmdGorev("hatirlat 1 1 16:00", ctx), /16:00/);
  assert.equal(rems.size, 1);
  const moved = await cmdGorev("hatirlat 1 1 17:30", ctx);
  assert.match(moved, /17:30<\/b> için hatırlatacağım[\s\S]*16:00 hatırlatmasını da kaldırdım/);
  assert.deepEqual([...rems.values()].map((r) => [r.at, r.ev]), [[trToMs(2026, 12, 22, 17, 30), "gorev:1:1"]]);
  assert.equal(JSON.parse(kv.values.get(GOREV_KEY)).items[0].adimlar[0].hat, trToMs(2026, 12, 22, 17, 30));
  assert.match(await cmdGorev("hatirlat 1 1 17:30", ctx), /zaten kurulu/);
  assert.equal(rems.size, 1);
  // Başka bir adımın hatırlatmasına dokunulmaz
  await cmdGorev("adim 1 Sunum", ctx);
  await cmdGorev("hatirlat 1 2 18:00", ctx);
  await cmdGorev("hatirlat 1 1 19:00", ctx);
  assert.deepEqual([...rems.values()].map((r) => r.ev).sort(), ["gorev:1:1", "gorev:1:2"]);
});
