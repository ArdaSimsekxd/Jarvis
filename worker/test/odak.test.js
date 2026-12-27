import assert from "node:assert/strict";
import { test } from "node:test";
import { PENDING_KEY } from "../src/brain.js";
import { cmdWeek } from "../src/hafta.js";
import { GOREV_KEY } from "../src/gorev.js";
import { deliverRound, handleMessage } from "../src/index.js";
import { trToMs } from "../src/logic.js";
import { ODAK_KEY, checkOdak, cmdOdak, odakRequest } from "../src/odak.js";
import { plan } from "../src/teslim.js";
import { buildBackup, parseBackup } from "../src/yedek.js";

// Bütün değerler uydurmadır (repo herkese açık). 22.12.2026 salı.
const at = (hh, mm = 0, d = 22) => trToMs(2026, 12, d, hh, mm);
function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
}
const TASKS = JSON.stringify({ next: 3, items: [{ id: 2, hedef: "EE452 projesi", son: "2026-12-28", bas: "2026-12-20", adimlar: [{ n: 1, metin: "Literatür tara" }, { n: 2, metin: "Raporu yaz", dk: 60 }] }] });
// Bilgisayar: answer(job) cevabı; null: bağlı değil. Gelen işler jobs'ta.
function pcOf(answer) {
  const jobs = [];
  return { jobs, call: async (op, body) => { jobs.push({ op, ...body }); const r = answer(body); return r === null ? { paired: true, online: false } : { paired: true, online: true, reply: r }; } };
}
const ctxAt = (now, kv = fakeKv(), pc = null) => ({ now, kv, pc });
const stored = (kv) => JSON.parse(kv.values.get(ODAK_KEY));

test("odak: bilgisayar yokken başlar, durum gösterir, süre dolunca biter ve /hafta'ya geçer", async () => {
  const kv = fakeKv();
  let out = await cmdOdak("50 EE452", ctxAt(at(14), kv));
  assert.match(out, /Odak başladı: <b>50 dk<\/b> · EE452\. Bitiş 14:50\./);
  assert.doesNotMatch(out, /Bilgisayarda/);
  assert.deepEqual(stored(kv).aktif, { bas: at(14), bit: at(14, 50), dk: 50, konu: "EE452" });
  assert.match(await cmdOdak("", ctxAt(at(14, 20), kv)), /Odaktasın: EE452\. 30 dk kaldı \(bitiş 14:50\)/);
  assert.match(await cmdOdak("25", ctxAt(at(14, 20), kv)), /Zaten odaktasın/);
  // Süresi dolmadan zamanlayıcı bir şey yapmaz
  const sent = [];
  assert.equal(await checkOdak({ now: at(14, 48), kv, send: async (t) => sent.push(t) }), false);
  assert.equal(await checkOdak({ now: at(14, 52), kv, send: async (t) => sent.push(t) }), true);
  assert.match(sent[0], /✅ Odak süresi doldu: <b>50 dk<\/b> · EE452\./);
  assert.equal(stored(kv).aktif, null);
  assert.deepEqual(stored(kv).gecmis, [{ gun: "2026-12-22", bas: at(14), dk: 50, plan: 50, konu: "EE452", tamam: true }]);
  // Erken bitirilen oturum gerçek süresiyle; iptal kayda geçmez
  await cmdOdak("30", ctxAt(at(16), kv));
  assert.match(await cmdOdak("bitir", ctxAt(at(16, 12), kv)), /⏹ Odak oturumunu bitirdim: <b>12 dk<\/b>/);
  await cmdOdak("30", ctxAt(at(17), kv));
  assert.match(await cmdOdak("iptal", ctxAt(at(17, 5), kv)), /kayda geçmedi/);
  assert.equal(stored(kv).gecmis.length, 2);
  assert.match(await cmdWeek({ kv, now: at(20) }), /⏱ <b>Odak oturumları<\/b>\n2 oturum · 62 dk \(1 tanesi erken bitti\)/);
  assert.doesNotMatch(await cmdWeek({ kv, now: at(20, 0, 29) }), /Odak/);   // gelecek hafta
  assert.match(await cmdOdak("3", ctxAt(at(18), kv)), /5–180 dakika/);
  assert.match(await cmdOdak("", ctxAt(at(18), fakeKv({ [ODAK_KEY]: "{bozuk" }))), /okuyamadım; hiçbir şeyi değiştirmedim/);
});

test("odak: görev adımına bağlanır, bitince 'adım bitti mi?' sorulur ve evet adımı işaretler", async () => {
  const kv = fakeKv({ [GOREV_KEY]: TASKS });
  let out = await cmdOdak("45 raporu yaz", ctxAt(at(14), kv));
  assert.match(out, /Görev adımına bağladım: <b>EE452 projesi: Raporu yaz<\/b>/);
  assert.deepEqual(stored(kv).aktif.ref, [2, 2]);
  out = await cmdOdak("bitir", ctxAt(at(14, 45), kv));
  assert.match(out, /<b>EE452 projesi: Raporu yaz<\/b> adımı bitti mi\? Bittiyse <b>evet<\/b> yaz/);
  assert.deepEqual(JSON.parse(kv.values.get(PENDING_KEY)), { command: "gorev", args: "tamam 2 2", label: "Adım bitti: EE452 projesi: Raporu yaz" });
  // Açık görev numarası verilirse doğrulanır; başka bir onay bekliyorsa üstüne yazılmaz
  assert.match(await cmdOdak("30 gorev 2 9", ctxAt(at(15), kv)), /açık bir görev adımı bulamadım/);
  kv.values.set(PENDING_KEY, JSON.stringify({ odeme: { id: 1, ay: "2026-12" } }));
  await cmdOdak("30 gorev 2 1", ctxAt(at(15), kv));
  out = await cmdOdak("bitir", ctxAt(at(15, 30), kv));
  assert.match(out, /<code>\/gorev tamam 2 1<\/code>/);
  assert.deepEqual(JSON.parse(kv.values.get(PENDING_KEY)), { odeme: { id: 1, ay: "2026-12" } });
  // Konu birden çok adıma ya da hiçbirine uymuyorsa bağlanmaz
  assert.doesNotMatch(await cmdOdak("20 kitap oku", ctxAt(at(16), kv)), /bağladım/);
});

test("odak: bilgisayar bağlıysa yalnız süre gider, yalnız geçiş sayısı gelir; eski ajan ya da cevapsız bilgisayar oturumu bozmaz", async () => {
  let pc = pcOf((j) => (j.is === "odak" ? "ok" : "3"));
  let kv = fakeKv();
  assert.match(await cmdOdak("50 EE452", ctxAt(at(14), kv, pc)), /💻 Bilgisayarda dikkat dağıtan/);
  assert.deepEqual(pc.jobs[0], { op: "send", is: "odak", arg: '{"dk":50}' });   // konu bilgisayara gitmez
  assert.match(await cmdOdak("bitir", ctxAt(at(14, 50), kv, pc)), /Bilgisayarda 3 kez dikkat dağıtan bir uygulamaya geçtin/);
  assert.equal(stored(kv).gecmis[0].dagilma, 3);
  for (const answer of [() => "Bu işi bilmiyorum. Programın yeni sürümü gerekebilir", () => null]) {
    pc = pcOf(answer); kv = fakeKv();
    const out = await cmdOdak("50", ctxAt(at(14), kv, pc));
    assert.match(out, /Odak başladı/);
    assert.doesNotMatch(out, /💻/);
    assert.doesNotMatch(await cmdOdak("bitir", ctxAt(at(14, 30), kv, pc)), /kez dikkat/);
    assert.equal(stored(kv).gecmis[0].dagilma, undefined);
  }
  // Hiç cevap vermeyen bilgisayar başlatmayı en çok birkaç saniye bekletir
  kv = fakeKv();
  const t0 = Date.now();
  assert.match(await cmdOdak("50", ctxAt(at(14), kv, { call: () => new Promise(() => {}) })), /Odak başladı/);
  assert.ok(Date.now() - t0 < 6000);
});

test("teslim: odak sürerken kritik olmayanlar bitişe kadar bekler, kritikler geçer, bitince bırakılır", () => {
  const n = (t, tur) => ({ t, tur });
  const bag = { odakBitis: at(14, 50) };
  let r = plan({ items: [n("⏰ İlaç", "hatirlatma"), n("📦 Kargo dağıtımda", "kargo"), n("💡 Fırsat", "firsat"), n("✅ Odak süresi doldu", "odak")], bag, now: at(14, 10) });
  assert.deepEqual(r.gonder, ["⏰ İlaç", "✅ Odak süresi doldu"]);
  assert.deepEqual(r.kuyruk.map((x) => x.t), ["📦 Kargo dağıtımda", "💡 Fırsat"]);
  // Derste bekletme kapalı olsa da odak bekletir
  r = plan({ items: [n("📦 Kargo", "kargo")], ayar: { derste: false }, bag, now: at(14, 10) });
  assert.equal(r.gonder.length, 0);
  r = plan({ kuyruk: plan({ items: [n("📦 Kargo dağıtımda", "kargo")], bag, now: at(14, 10) }).kuyruk, bag: { odakBitis: 0 }, now: at(14, 52) });
  assert.deepEqual(r.gonder, ["📦 Kargo dağıtımda"]);
});

test("teslim turu odak kaydını okur: oturum sürerken kargo bildirimi telefona gitmez", async () => {
  const pushes = [];
  let teslimBody = null;
  const PC = { idFromName: (x) => x, get: () => ({ fetch: async (url, init) => { if (url.endsWith("/teslim")) teslimBody = JSON.parse(init.body); return Response.json({ gonder: 0 }); } }) };
  const kv = fakeKv({ [ODAK_KEY]: JSON.stringify({ aktif: { bas: at(14), bit: at(14, 50), dk: 50, konu: "" }, gecmis: [] }) });
  await deliverRound({ PC, KV: kv }, { now: at(14, 11), schedule: {}, kv }, [{ t: "📦 Kargo", tur: "kargo" }]);
  assert.equal(teslimBody.bag.odakBitis, at(14, 50));
  await deliverRound({ PC, KV: kv }, { now: at(14, 51), schedule: {}, kv }, [{ t: "📦 Kargo", tur: "kargo" }]);
  assert.equal(teslimBody.bag.odakBitis, 0);
  assert.equal(pushes.length, 0);
});

test("odak cümleleri: başlat, bitir, iptal; soru ve olumsuz cümle eşleşmez", async () => {
  assert.equal(odakRequest("50 dakika EE452 çalışıyorum"), "50 EE452");
  assert.equal(odakRequest("Jarvis, 30 dk türkçe ödevine çalışacağım."), "30 türkçe ödevine");
  assert.equal(odakRequest("45 dakika ee 452 dersine çalışıyorum"), "45 EE452");
  assert.equal(odakRequest("50 dakika boyunca çalışıyorum"), "50");
  assert.equal(odakRequest("odak modunu aç"), "basla");
  assert.equal(odakRequest("odak modunu aç 25 dk"), "basla 25");
  assert.equal(odakRequest("odağı bitir"), "bitir");
  assert.equal(odakRequest("odaktan çıkıyorum"), "bitir");
  assert.equal(odakRequest("odağı iptal et"), "iptal");
  for (const t of ["50 dakika çalıştım mı?", "bugün çalışmayacağım", "odak nedir", "dün 50 dakika çalıştım", "raporu bitirdim"]) assert.equal(odakRequest(t), null, t);
  // Mesaj yolu: yapay zekâ olmadan komuta gider
  const kv = fakeKv(), out = [];
  await handleMessage({ chat: { id: 1 }, text: "40 dakika EE452 çalışıyorum" }, { chatId: 1, now: at(14), kv, pc: null, send: async (t) => out.push(t), ai: { chat: assert.fail } });
  assert.match(out.join("\n"), /Odak başladı: <b>40 dk<\/b> · EE452/);
});

test("yedek: odak geçmişi girer, açık oturum girmez; geri yüklemede açık oturum kalır", async () => {
  const kv = fakeKv({ [ODAK_KEY]: JSON.stringify({ aktif: { bas: at(14), bit: at(14, 50), dk: 50, konu: "x" }, gecmis: [{ gun: "2026-12-21", bas: at(10, 0, 21), dk: 50, plan: 50, konu: "EE452", tamam: true }] }) });
  const backup = await buildBackup(kv, at(15), async () => []);
  const v = backup.veriler;
  assert.deepEqual(Object.keys(v.odak_oturumlari), ["gecmis"]);
  assert.ok(parseBackup(JSON.stringify({ surum: 1, veriler: { odak_oturumlari: v.odak_oturumlari } })).data);
  assert.match(parseBackup(JSON.stringify({ surum: 1, veriler: { odak_oturumlari: { gecmis: [{ gun: "x" }] } } })).error, /Odak oturumları/);
  assert.match(parseBackup(JSON.stringify({ surum: 1, veriler: { odak_oturumlari: { aktif: {}, gecmis: [] } } })).error, /Odak oturumları/);
});

test("odak: günlük yazım", async () => {
  const { odakRequest } = await import("../src/odak.js");
  const cases = { "45 dk CS212 calisicam odak modunu ac": "45 CS212", "2 dakika odak ac": "basla 2", "odak oturumumda kac dakikam kaldi": "durum", "Odakta kaç dakika kaldı?": "durum",
    "odagi iptal et kayda gecmesin": "iptal", "odak modunu ac": "basla", "odak acma sakin": null };
  for (const [text, args] of Object.entries(cases)) assert.equal(odakRequest(text), args, text);
});
