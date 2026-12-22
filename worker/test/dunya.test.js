import assert from "node:assert/strict";
import { test } from "node:test";
import { freeBlocks, readWorld, worldReader, worldState, worldSummary } from "../src/dunya.js";
import { DEVAM_KEY } from "../src/devam.js";
import { cmdDurum } from "../src/durum.js";
import { STATE_KEY, loadState } from "../src/fitness.js";
import { agendaEvents, studyWindow } from "../src/gunum.js";
import { BUTCE_KEY } from "../src/harcama.js";
import { snapshot } from "../src/inisiyatif.js";
import { dateKey, lessonsFor, parseSchedule, trToMs } from "../src/logic.js";
import { MEMORY_KEY } from "../src/memory.js";
import { ODEME_KEY } from "../src/odeme.js";
import { upcomingExams } from "../src/sinav.js";

const MIN = 60000;
const at = (d, hh, mm = 0) => trToMs(2026, 12, d, hh, mm);   // 05.12.2026 cumartesi
const NOW = at(5, 9);
const SCHEDULE = parseSchedule("Cumartesi 10:00-11:45 XX101 A1\nCumartesi 15:00-16:45 YY202 B2\nPazar 08:00-09:45 ZZ303 C3");
const HOMEWORK = [
  { due: at(3, 23, 59), overdue: true, course: "XX101", name: "Gizli odev" },
  { due: at(5, 18), overdue: false, course: "YY202", name: "Rapor" },
];
const REMINDERS = [{ key: "rem:1", at: at(5, 13), text: "Gizli arama" }, { key: "rem:2", at: at(6, 0), text: "Gece" }, { key: "rem:3", at: at(9, 9), text: "Uzak" }];
const FITNESS = [{ ref: "r1", startMs: at(5, 17), endMs: at(5, 18, 30) }];
const NOTES = [
  { id: 1, kind: "tarih", title: "XX101 vize", day: "2026-12-05", time: "19:00" },
  { id: 2, kind: "tarih", title: "YY202 quiz", day: "2026-12-06" },
];
const DEVAM = { courses: { XX101: { days: [{ day: "2026-11-07", hours: 8 }] } } };
const BUDGET = { aylik: 10000, kat: {} };

function world(rows = {}, over = {}) {
  const data = {
    [MEMORY_KEY]: { notes: NOTES }, [STATE_KEY]: { rules: [], site: { at: NOW, list: FITNESS } }, [DEVAM_KEY]: DEVAM, [BUTCE_KEY]: BUDGET,
    "harcama:2026-12": { next: 2, items: [{ id: 1, kurus: 9000, cat: "yemek", day: "2026-12-02" }] },
    [ODEME_KEY]: { next: 3, items: [
      { id: 1, ad: "Gizli kira", kurus: 5000, kat: "kira", gun: 6, paid: [] },
      { id: 2, ad: "Internet", kurus: 3000, kat: "fatura", gun: 2, paid: [] },
    ] },
    ...rows,
  };
  const reads = [], writes = [], cached = [];
  const kv = {
    async get(key) {
      reads.push(key);
      const v = data[key];
      if (v instanceof Error) throw v;
      return v == null ? null : typeof v === "string" ? v : JSON.stringify(v);
    },
    async list() { return { keys: [], list_complete: true }; },
    async put(key) { writes.push(key); }, async delete(key) { writes.push(key); },
  };
  const outside = (name) => () => { throw new Error(`dış istek: ${name}`); };
  return {
    reads, writes, cached,
    ctx: {
      now: NOW, kv, schedule: SCHEDULE, booked: {},
      cache: { get: async (name) => { cached.push(name); return name === "homework" ? { ok: true, homework: HOMEWORK, at: at(5, 6) } : null; } },
      reminders: { pending: async (k) => { await k.list({ prefix: "rem:" }); return REMINDERS; } },
      canvas: outside("canvas"), homework: outside("homework"), homeworkSnapshot: outside("homeworkSnapshot"), webFetch: outside("webFetch"),
      ...over,
    },
  };
}

test("dünya: bugünün olayları Günüm ile aynı", async () => {
  const w = await readWorld(world().ctx);
  const agenda = agendaEvents({ day: at(5, 0), now: NOW, lessons: lessonsFor(SCHEDULE, NOW), fitness: FITNESS, reminders: REMINDERS, homework: HOMEWORK, exams: upcomingExams(NOTES, NOW, 7) });
  const today = w.siradaki.filter((e) => !e.tumGun && dateKey(e.at) === "2026-12-05");
  assert.equal(agenda.length, 6);
  assert.deepEqual(today.map((e) => [e.at, e.end]), agenda.map((e) => [e.at, e.end]));
  assert.deepEqual(w.siradaki.map((e) => e.at), w.siradaki.map((e) => e.at).toSorted((a, b) => a - b));
  assert.ok(!w.siradaki.some((e) => e.ad === "Uzak"));
});

test("dünya: inisiyatifin gördüğü ders, teslim, hatırlatma ve fitness dünyada da var", async () => {
  const w = await readWorld(world().ctx);
  const text = snapshot({ now: NOW, schedule: SCHEDULE, homework: HOMEWORK, reminders: REMINDERS, notes: NOTES, aklimda: [], followups: [], fitness: FITNESS, weather: null, history: [], log: [] });
  for (const e of w.siradaki.filter((x) => ["ders", "teslim", "hatirlatma"].includes(x.tur))) assert.ok(text.includes(e.ad), e.ad);
  assert.match(text, /Fitness randevuları: bugün 17:00/);
  assert.ok(w.siradaki.some((e) => e.tur === "fitness" && e.at === at(5, 17)));
});

test("dünya: sinyaller ve ödeme", async () => {
  const w = await readWorld(world().ctx);
  assert.deepEqual(w.sinyaller.map((x) => x.tur), ["devamsizlik", "butce", "odeme_gecikti", "teslim_gecikti", "sinav_yakin", "sinav_yakin"]);
  assert.deepEqual(w.sinyaller[1], { tur: "butce", kategori: null, yuzde: 90, seviye: 80 });
  assert.equal(w.sinyaller[2].id, 2);
  assert.deepEqual(w.siradaki.filter((e) => e.tur === "odeme").map((e) => [e.id, e.at, e.tumGun]), [[1, at(6, 0), true]]);
  assert.equal(w.odevAt, at(5, 6));
  assert.deepEqual(w.eksik, []);
});

test("dünya: ay ve yıl geçişinde yarının dersi ve ödemesi görünür", async () => {
  const now = trToMs(2026, 12, 31, 23, 30);   // perşembe
  const { ctx } = world({
    [ODEME_KEY]: { next: 2, items: [{ id: 1, ad: "Kira", kurus: 5000, kat: "kira", gun: 1, paid: ["2026-12"] }] },
    [STATE_KEY]: { rules: [], site: { at: now, list: [] } }, [MEMORY_KEY]: { notes: [] },
  }, { now, schedule: parseSchedule("Cuma 00:15-01:00 XX101 A1"), reminders: { pending: async () => [] } });
  const w = await readWorld(ctx);
  assert.deepEqual(w.siradaki.map((e) => [e.tur, dateKey(e.at)]), [["odeme", "2027-01-01"], ["ders", "2027-01-01"]]);
  assert.equal(w.siradaki[0].ay, "2027-01");
  assert.deepEqual(w.bos, []);   // gün bitti: boş liste, bilinmiyor değil
});

test("dünya: boş bloklar studyWindow ile aynı yerde başlar", () => {
  const start = at(5, 8), end = at(5, 22);
  assert.deepEqual(freeBlocks([{ at: at(5, 9), end: at(5, 12) }, { at: at(5, 10), end: at(5, 11) }, { at: at(5, 12, 30) }], at(5, 9), at(5, 14)), [{ at: at(5, 12, 35), end: at(5, 14) }]);
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let i = 0; i < 300; i += 1) {
    const events = Array.from({ length: rnd(9) }, () => {
      const s = start + (rnd(900) - 30) * MIN;
      return rnd(3) ? { at: s, end: s + (1 + rnd(150)) * MIN } : { at: s };
    }).sort((a, b) => a.at - b.at);
    assert.equal(freeBlocks(events, start, end)[0]?.at ?? null, studyWindow(events, start, end));
  }
});

test("dünya: konum önce kestirmeden, sonra programdan; yoksa bilinmiyor", () => {
  const yer = (girdi, now) => worldState({ schedule: SCHEDULE, ...girdi }, now).yer;
  assert.deepEqual(yer({ school: at(5, 9), home: at(5, 8) }, at(5, 10)), { nerede: "okul", kaynak: "kestirme", at: at(5, 9) });
  assert.equal(yer({ school: at(5, 9), home: at(5, 12) }, at(5, 12, 5)).nerede, "ev");
  assert.deepEqual(yer({}, at(5, 10, 30)), { nerede: "okul", kaynak: "program", at: at(5, 10) });
  assert.equal(yer({}, at(5, 9)).nerede, "bilinmiyor");
  assert.equal(yer({}, at(5, 21)).nerede, "bilinmiyor");
  // Girilmeyen ders konum sayılmaz ama listede kalır
  const devam = { courses: { XX101: { days: [{ day: "2026-12-05", hours: 2 }] } } };
  const w = worldState({ schedule: SCHEDULE, devam }, at(5, 10, 30));
  assert.equal(w.yer.nerede, "bilinmiyor");
  assert.equal(w.siradaki[0].atlandi, true);
});

test("dünya: bozuk ya da okunamayan kaynak eksik yazılır, hata atılmaz", async () => {
  const { ctx } = world({ [MEMORY_KEY]: "{bozuk", [STATE_KEY]: new Error("kv"), [DEVAM_KEY]: { courses: [] }, [ODEME_KEY]: "[]", [BUTCE_KEY]: "3", "kestirme:son:ev": new Error("kv") },
    { cache: { get: async () => { throw new Error("önbellek"); } }, schedule: {}, reminders: { pending: async () => { throw new Error("kv"); } } });
  const w = await readWorld(ctx);
  assert.deepEqual([...w.eksik].sort(), ["ders programı", "hatırlatmalar", "hafıza", "fitness", "devamsızlık", "ödemeler", "bütçe", "ödevler", "konum"].sort());
  assert.equal(w.bos, null);
  assert.deepEqual(w.siradaki, []);
  assert.equal(w.yer.nerede, "bilinmiyor");
  // Hiç kayıt yokken (yeni kurulum) kişisel kayıtlar eksik sayılmaz
  const empty = await readWorld(world({ [MEMORY_KEY]: null, [DEVAM_KEY]: null, [ODEME_KEY]: null, [BUTCE_KEY]: null }).ctx);
  assert.deepEqual(empty.eksik, []);
  assert.deepEqual((await readWorld({ now: NOW, kv: world().ctx.kv })).eksik.sort(), ["ders programı", "hatırlatmalar", "ödevler"].sort());
});

test("dünya: dış istek ve yazma yok, her anahtar bir kez okunur", async (t) => {
  const fetches = t.mock.method(globalThis, "fetch", async () => { throw new Error("ağ"); });
  const { ctx, reads, writes, cached } = world();
  const w = await readWorld(ctx);
  assert.deepEqual(w.eksik, []);   // dış kaynaklardan biri çağrılsaydı hata eksik olarak görünürdü
  assert.equal(fetches.mock.callCount(), 0);
  assert.deepEqual(writes, []);
  assert.equal(new Set(reads).size, reads.length);
  assert.deepEqual(w.maliyet, { get: reads.length, list: 1, onbellek: cached.length });
  assert.equal(reads.length, 9);   // görev anahtarı da (gorev parçası)
});

test("/durum dunya: yalnız sayılar, kişisel içerik yok", async () => {
  const { ctx } = world({ "kestirme:son:okul": String(at(5, 8)) });
  const text = await cmdDurum("dünya", ctx);
  assert.equal(text, await worldSummary(ctx));
  assert.equal(text.split("\n")[0], "🌍 <b>Dünya modeli</b> · Günüm, panel, inisiyatif, çıkış uyarısı ve yoklama bu ortak okumayı kullanır");
  assert.match(text, /3 ders, 2 sınav, 1 teslim, 1 fitness, 2 hatırlatma, 1 ödeme/);
  assert.match(text, /Okuma: 9 KV get · 1 KV list · 2 önbellek · dış istek yok/);
  assert.match(text, /Konum: biliniyor \(kestirme\)/);
  assert.doesNotMatch(text, /Gizli|XX101|YY202|Rapor|okul|TL|90/);
});

test("dünya: Canvas yedeği yalnız canvas: true ile, okuma çağrı başına bir kez", async () => {
  const calls = [];
  const { ctx, reads } = world({}, {
    homeworkSnapshot: async () => { calls.push("snap"); return { items: [HOMEWORK[1]], missing: 0 }; },
  });
  const read = worldReader(ctx);
  const plain = await read();
  assert.deepEqual(calls, []);   // varsayılan: yalnız önbellek
  assert.deepEqual(plain.kaynak.odev.items, HOMEWORK);
  assert.equal(await read(), plain);   // aynı promise: ikinci okuma yok
  const n = reads.length;
  const live = await read({ canvas: true });
  assert.deepEqual(calls, ["snap"]);
  assert.deepEqual(live.kaynak.odev.items, [HOMEWORK[1]]);
  assert.equal(await read({ canvas: true }), live);
  assert.equal(calls.length, 1);
  assert.equal(reads.length, n);   // iki ayrı seçenek KV anahtarlarını paylaşır
  // Canvas okunamazsa ya da eksik döndüyse ödev eksik yazılır
  const broken = world({}, { homeworkSnapshot: async () => { throw new Error("ağ"); } }).ctx;
  assert.ok((await readWorld(broken, { canvas: true })).eksik.includes("ödevler"));
  const partial = world({}, { homeworkSnapshot: async () => ({ items: [], missing: 2 }) }).ctx;
  assert.ok((await readWorld(partial, { canvas: true })).eksik.includes("ödevler"));
});

test("dünya: kaynak ham ve geniş pencerede, worldState 48 saate süzer", async () => {
  const { ctx } = world({ [ODEME_KEY]: { next: 2, items: [{ id: 1, ad: "Kira", kurus: 5000, kat: "kira", gun: 10, paid: [] }] } });
  const w = await readWorld(ctx);
  assert.deepEqual(w.kaynak.payments.map((x) => x.day), ["2026-12-10"]);
  assert.ok(!w.siradaki.some((e) => e.tur === "odeme"));
  assert.deepEqual(w.kaynak.notes, NOTES);
  assert.equal(w.kaynak.reminders.length, 3);
});

test("dünya: fitState loadState ile aynı, ödev istenmezse okunmaz ve eksik sayılmaz", async () => {
  const raws = [null, "{bozuk", "[]", JSON.stringify({ site: { at: NOW, list: FITNESS } }), JSON.stringify({ rules: [{ day: 1 }], slots: { a: { ref: 1 } }, site: { at: NOW, list: "x" } }),
    JSON.stringify({ rules: [], site: { at: NOW, list: FITNESS }, accessoryId: 3, syncNext: 9 })];
  for (const raw of raws) {
    const kv = { get: async (k) => (k === STATE_KEY ? raw : null), list: async () => ({ keys: [], list_complete: true }) };
    const w = await readWorld({ now: NOW, kv, schedule: SCHEDULE, reminders: { pending: async () => [] } }, { parca: ["fitness"] });
    assert.deepEqual(w.kaynak.fitState, await loadState(kv), String(raw));
    assert.equal(w.kaynak.odev, null);
    assert.ok(!w.eksik.includes("ödevler"));
  }
  const { ctx, cached } = world();
  const read = worldReader(ctx);
  await read({ parca: ["hatirlatma", "fitness"] });
  assert.deepEqual(cached, []);
  assert.notEqual(await read({ parca: ["fitness", "hatirlatma"] }), await read());
  assert.equal(await read({ parca: ["fitness", "hatirlatma"] }), await read({ parca: ["hatirlatma", "fitness"] }), "sıra fark etmez");
});

test("dünya: parca yalnız istenen anahtarları okur; hatırlatma istenmezse list yok", async () => {
  const { ctx, reads, cached } = world();
  let lists = 0;
  const pending = ctx.reminders.pending;
  ctx.reminders.pending = async (k) => { lists += 1; return pending(k); };
  const w = await readWorld(ctx, { parca: ["devam"] });
  assert.deepEqual(reads, [DEVAM_KEY]);
  assert.deepEqual([lists, cached.length], [0, 0]);
  assert.deepEqual(w.maliyet, { get: 1, list: 0, onbellek: 0 });
  assert.deepEqual(w.eksik, [], "istenmeyen kaynak eksik sayılmaz (fitness eski olsa bile)");
  assert.deepEqual(w.kaynak.reminders, []);
  assert.ok(w.sinyaller.some((x) => x.tur === "devamsizlik"));
});

test("dünya: aynı çağrıda farklı parçalar anahtarı paylaşır, bozukluk her okumaya yazılır, reset tazeler", async () => {
  const { ctx, reads } = world({ [DEVAM_KEY]: { courses: [] } });
  const read = worldReader(ctx);
  const [a, b] = await Promise.all([read({ parca: ["devam", "fitness"] }), read({ parca: ["devam", "odeme"] })]);
  assert.equal(reads.filter((k) => k === DEVAM_KEY).length, 1);
  assert.ok(a.eksik.includes("devamsızlık") && b.eksik.includes("devamsızlık"));
  assert.equal(b.maliyet.get, reads.length);
  read.reset();
  await read({ parca: ["devam", "fitness"] });
  assert.equal(reads.filter((k) => k === DEVAM_KEY).length, 2, "reset sonrası yeniden okunur");
});
