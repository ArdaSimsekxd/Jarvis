import assert from "node:assert/strict";
import { test } from "node:test";
import { DEVAM_KEY } from "../src/devam.js";
import { readWorld, worldSummary } from "../src/dunya.js";
import { STATE_KEY } from "../src/fitness.js";
import { cmdGunum, formatAgenda } from "../src/gunum.js";
import { BUTCE_KEY } from "../src/harcama.js";
import { gather, snapshot } from "../src/inisiyatif.js";
import { risks } from "../src/kurallar.js";
import { parseSchedule, trToMs } from "../src/logic.js";
import { MEMORY_KEY } from "../src/memory.js";
import { ODEME_KEY } from "../src/odeme.js";

// 07.12.2026 pazartesi. XX101 bugün 2 saat (haftada 2), YY202 bugün 2 saat (haftada 4), ZZ303 yarın.
const at = (d, hh, mm = 0, mo = 12, y = 2026) => trToMs(y, mo, d, hh, mm);
const SCHEDULE = parseSchedule([
  "Pazartesi 10:00-11:45 XX101 A1", "Pazartesi 13:00-14:45 YY202 B2", "Çarşamba 13:00-14:45 YY202 B2", "Salı 10:00-11:45 ZZ303 C3",
].join("\n"));
// Sınır: haftalık saat × 14 hafta × %30 → XX101 8 saat, YY202 16 saat
const devam = (xx, yy = 0, extra = []) => ({ courses: {
  XX101: { days: [{ day: "2026-11-02", hours: xx }, ...extra] }, ...(yy ? { YY202: { days: [{ day: "2026-11-04", hours: yy }] } } : {}),
} });

function setup({ now = at(7, 12), rows = {}, homework = [], pendingFails = false } = {}) {
  const data = { [MEMORY_KEY]: { notes: [] }, [STATE_KEY]: { rules: [], site: { at: now, list: [] } }, [DEVAM_KEY]: { courses: {} }, ...rows };
  const reads = [];
  const kv = {
    async get(key) { reads.push(key); const v = data[key]; return v == null ? null : typeof v === "string" ? v : JSON.stringify(v); },
    async list() { return { keys: [], list_complete: true }; },
    async put() { throw new Error("yazma yok"); }, async delete() { throw new Error("silme yok"); },
  };
  const outside = () => { throw new Error("dış istek yok"); };
  const ctx = {
    now, kv, schedule: SCHEDULE, booked: {}, canvas: {},
    cache: { get: async (name) => (name === "homework" ? { ok: true, homework, at: now } : null) },
    homeworkSnapshot: async () => ({ items: homework, missing: 0 }),
    reminders: { pending: async () => { if (pendingFails) throw new Error("okunamadı"); return []; } },
    homework: outside, webFetch: null,
  };
  return { ctx, reads, find: async (parca) => risks(await readWorld(ctx, parca ? { parca } : {}), SCHEDULE, now) };
}
const kinds = (list) => list.map((r) => `${r.tur}:${r.ref}`);

test("kural: devamsızlık son hakkı yalnız bugün girilmezse sınır aşılacaksa", async () => {
  // XX101: sınır 8, bugün 2 saat
  assert.deepEqual(kinds(await setup({ rows: { [DEVAM_KEY]: devam(7) } }).find()), ["devam_son:XX101"], "1 saat kaldı < 2 saat ders");
  const [r] = await setup({ rows: { [DEVAM_KEY]: devam(7) } }).find();
  assert.equal(r.metin, "XX101: bugün girmezsen devamsızlık sınırı aşılır (1 saat hakkın kaldı, bugün 2 saat ders var).");
  assert.deepEqual(await setup({ rows: { [DEVAM_KEY]: devam(6) } }).find(), [], "2 saat kaldı = ders saati: girmese de sınırda kalır");
  assert.deepEqual(await setup({ rows: { [DEVAM_KEY]: devam(9) } }).find(), [], "sınır zaten aşıldı: mevcut satır söyler");
  const marked = devam(5, 0, [{ day: "2026-12-07", hours: 2 }]);
  assert.deepEqual(await setup({ rows: { [DEVAM_KEY]: marked } }).find(), [], "bugün zaten girmedim denmiş");
  assert.deepEqual(await setup({ rows: { [DEVAM_KEY]: "{bozuk" } }).find(), [], "devamsızlık okunamazsa susar");
  assert.deepEqual(await setup({ now: at(8, 9), rows: { [DEVAM_KEY]: devam(7) } }).find(), [], "dersi olmayan gün");
});

test("kural: yarın sınav varken bu akşam 45 dakikalık boş blok yoksa", async () => {
  const notes = { notes: [{ id: 4, kind: "tarih", title: "ZZ303 final", day: "2026-12-08", time: "10:00" }] };
  const busy = (end) => ({ [MEMORY_KEY]: notes, [STATE_KEY]: { rules: [], site: { at: at(7, 12), list: [{ ref: "f", startMs: at(7, 17, 30), endMs: end }] } } });
  assert.deepEqual(await setup({ rows: busy(at(7, 21, 15)) }).find(), [], "21:15–22:00 tam 45 dakika boş");
  const [r] = await setup({ rows: busy(at(7, 21, 16)) }).find();
  assert.deepEqual(kinds([r]), ["sinav_hazirlik:4"], "21:20'den sonra 40 dakika kalır");
  assert.equal(r.metin, "Yarın sınav: ZZ303 final. Bu akşam 18–22 arasında 45 dakikalık boş vaktin görünmüyor.");
  // Sınavdan önce teslim
  const due = await setup({ rows: busy(at(7, 21, 16)), homework: [{ due: at(7, 23, 59), course: "XX101", name: "Lab" }] }).find();
  assert.match(due[0].metin, /Sınavdan önce 1 teslim de var; önce onu bitir\.$/);
  // Boş vakit bilinmiyor (hatırlatmalar okunamadı) ya da akşamdan 45 dakika kalmadı: susar
  assert.deepEqual(await setup({ rows: busy(at(7, 21, 16)), pendingFails: true }).find(), []);
  assert.deepEqual(await setup({ now: at(7, 21, 20), rows: busy(at(7, 21, 16)) }).find(), []);
  // Sınav iki gün sonraysa kural yok
  const later = { [MEMORY_KEY]: { notes: [{ ...notes.notes[0], day: "2026-12-09" }] }, [STATE_KEY]: busy(at(7, 21, 16))[STATE_KEY] };
  assert.deepEqual(await setup({ rows: later }).find(), []);
});

test("kural: yarın ödeme ve bütçe %90; yarın yeni ayın 1'iyse biten ayın bütçesiyle uyarmaz", async () => {
  const pay = (gun, kat = "kira") => ({ next: 2, items: [{ id: 1, ad: "kira", kurus: 50000, kat, gun, paid: [], bas: "2026-11-01" }] });
  const spent = (month, kurus, cat = "yemek") => ({ [`harcama:${month}`]: { next: 2, items: [{ id: 1, kurus, cat, day: `${month}-02` }] } });
  const monthly = { aylik: 100000, kat: {} };
  const run = (now, rows) => setup({ now, rows: { [ODEME_KEY]: pay(rows.gun ?? 15), [BUTCE_KEY]: rows.budget ?? monthly, ...spent(rows.month ?? "2026-12", rows.kurus, rows.cat) } }).find();

  const [r] = await run(at(14, 12), { kurus: 90000 });
  assert.deepEqual(kinds([r]), ["odeme_butce:1"]);
  assert.equal(r.metin, "Yarın ödeme: kira 500 TL. Bu ay aylık bütçe: %90 harcandı (kalan 100 TL).");
  assert.deepEqual(await run(at(14, 12), { kurus: 89000 }), [], "%89");
  // Kategori bütçesi (aylık yok)
  const cat = await run(at(14, 12), { kurus: 9500, cat: "kira", budget: { kat: { kira: { ad: "kira", kurus: 10000 } } } });
  assert.match(cat[0].metin, /Bu ay kira bütçesi: %95 harcandı \(kalan 5 TL\)\.$/);
  // Ay geçişi: 31 Aralık'ta yarın 1 Ocak; Aralık bütçesi %95 olsa da uyarı yok
  assert.deepEqual(await run(at(31, 12), { gun: 1, kurus: 95000 }), [], "yeni ayın ödemesi biten ayın bütçesiyle karşılaştırılmaz");
  // Aynı ay içinde ayın son günü (30 Aralık'ta 31'i) uyarır
  assert.deepEqual(kinds(await run(at(30, 12), { gun: 31, kurus: 95000 })), ["odeme_butce:1"]);
  // Bütçe okunamazsa susar
  assert.deepEqual(await setup({ now: at(14, 12), rows: { [ODEME_KEY]: pay(15), [BUTCE_KEY]: "{bozuk", ...spent("2026-12", 95000) } }).find(), []);
});

test("Günüm: Dikkat bloğu; kuralın söylediği ders devamsızlık satırında tekrar çıkmaz, öteki dersin uyarısı kalır", async () => {
  const s = setup({ rows: { [DEVAM_KEY]: devam(7, 13) } });   // XX101 son hak, YY202 3 saat kaldı (haftada 4) ama bugün 2 saat
  const text = await cmdGunum("", s.ctx);
  assert.match(text, /\n⚠️ <b>Dikkat<\/b>\n• XX101: bugün girmezsen devamsızlık sınırı aşılır/);
  assert.doesNotMatch(text, /⚠️ XX101 devamsızlık/);
  assert.match(text, /⚠️ YY202 devamsızlık: 3 saat hakkın kaldı/);
  // Yarının Günüm'ü kural çalıştırmaz
  assert.doesNotMatch(await cmdGunum("yarın", s.ctx), /Dikkat/);
  // Risk yoksa blok yok; en fazla 3 satır
  assert.doesNotMatch(await cmdGunum("", setup({ rows: { [DEVAM_KEY]: devam(1, 13) } }).ctx), /Dikkat/);
  const many = formatAgenda({ day: at(7, 0), now: at(7, 12), lessons: [], fitness: [], reminders: [], homework: [],
    risks: [1, 2, 3, 4].map((n) => ({ tur: "devam_son", ref: `K${n}`, metin: `<K${n}>` })) });
  assert.equal(many.split("\n").filter((l) => l.startsWith("• ")).length, 3);
  assert.match(many, /• &lt;K1&gt;/);
});

test("inisiyatif ve /durum dunya: riskler; inisiyatif yeni kaynak okumaz", async () => {
  const notes = { notes: [{ id: 4, kind: "tarih", title: "ZZ303 final", day: "2026-12-08", time: "10:00" }] };
  const rows = { [MEMORY_KEY]: notes, [DEVAM_KEY]: devam(7), [STATE_KEY]: { rules: [], site: { at: at(7, 12), list: [{ ref: "f", startMs: at(7, 17, 30), endMs: at(7, 21, 30) }] } } };
  const s = setup({ rows });
  const d = await gather(s.ctx);
  assert.deepEqual(kinds(d.risks), ["sinav_hazirlik:4"], "devamsızlık okunmadığı için yalnız sınav kuralı");
  assert.ok(!s.reads.includes(DEVAM_KEY) && !s.reads.includes(BUTCE_KEY) && !s.reads.includes(ODEME_KEY));
  assert.match(snapshot(d), /\nRiskler \(kurallarla bulunan\): Yarın sınav: ZZ303 final\./);
  assert.doesNotMatch(snapshot({ ...d, risks: [] }), /Riskler/);
  const summary = await worldSummary(setup({ rows }).ctx);
  assert.match(summary, /\nRiskler: 1 devamsızlıkta son hak, 1 sınava hazırlık\n/);
  assert.doesNotMatch(summary, /XX101|ZZ303/);
});
