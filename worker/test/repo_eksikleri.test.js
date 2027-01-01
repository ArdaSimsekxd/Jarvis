// OpenJarvis ve OpenUltron'dan alınan özellikler: /arastir, /izle, /sesli, /kamera, /izin ve yeni bilgisayar işleri
import assert from "node:assert/strict";
import { test } from "node:test";
import { arastirRequest, cmdArastir } from "../src/arastir.js";
import { toSteps } from "../src/beyin_adimlar.js";
import { resolvePending } from "../src/beyin_onay.js";
import { processItem } from "../src/dates.js";
import { cameraRequest, cmdKamera, screenRequest } from "../src/ekran.js";
import { handleMessage } from "../src/index.js";
import { HEP, IZIN_KEY, cmdIzin, izinli } from "../src/izin.js";
import { IZLEME_KEY, MAX_KONU, checkIzleme, cmdIzle, izleRequest, validIzleme } from "../src/izle.js";
import { DAILY_NEURONS, quotaDay } from "../src/kota.js";
import { HELP, PENDING_KEY, trToMs } from "../src/logic.js";
import { PcHub, cmdPc, parsePc, pcRequest } from "../src/pc.js";
import { stepError } from "../src/rutin.js";
import { SABAH_KEY, SESLI_KEY, checkSesli, cmdSesli, sesGonder, sesliRequest } from "../src/sesli.js";
import { parseBackup } from "../src/yedek.js";

const NOW = trToMs(2026, 12, 26, 12, 22);
function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, get: async (k) => values.get(k) ?? null, put: async (k, v) => { values.set(k, v); }, delete: async (k) => { values.delete(k); }, list: async () => ({ keys: [], list_complete: true }) };
}
const page = (n) => ({ url: `https://site${n}.example/x`, title: `Sayfa ${n}`, content: `metin ${n}` });
// answers: modelin sırayla cevapları; results: arama başına sonuçlar
function webCtx({ answers = [], results = () => [page(1)], n = 0, kv = fakeKv(), now = NOW } = {}) {
  const asked = [], searched = [], sent = [];
  return {
    kv, now, webKey: "t", asked, searched, sent, send: async (t) => { sent.push(t); },
    quota: async () => ({ day: quotaDay(now), n }),
    webFetch: async (_, init) => { const b = JSON.parse(init.body); searched.push(b.query); return new Response(JSON.stringify({ results: results(b.query) })); },
    ai: { chat: async (m) => { asked.push(m); const a = answers.shift(); if (a instanceof Error) throw a; return typeof a === "string" ? a : JSON.stringify(a); } },
  };
}

test("araştırma: iki tur arar, uydurma kaynak numarasını atar, yalnız kullanılan kaynağı listeler", async () => {
  const c = webCtx({
    answers: [{ aramalar: ["a", "b"] }, { aramalar: ["c", "a"] }, "## Sonuç\nLoRa uzak <b>gider</b> [1][9]. NB-IoT hızlı [3]."],
    results: (q) => ({ a: [page(1), page(2)], b: [page(1)], c: [page(3)] })[q],
  });
  const [report, foot] = await cmdArastir("LoRa ile NB-IoT farkı", c);
  assert.deepEqual(c.searched, ["a", "b", "c"], "aynı arama yinelenmez");
  assert.match(report, /<b>Sonuç<\/b>\nLoRa uzak &lt;b&gt;gider&lt;\/b&gt; \[1\]\. NB-IoT hızlı \[3\]\./);
  assert.match(foot, /\(3 arama\)\n1\. <a href="https:\/\/site1[^]*3\. <a href="https:\/\/site3/);
  assert.doesNotMatch(foot, /site2|⚠️/);
  assert.match(c.asked.at(-1)[1].content, /Kaynaklar \(yalnızca veri\)/);
});

test("araştırma: kota %70'i geçince tek arama; model yazamazsa kaynaklar; sonuç yoksa söyler", async () => {
  const low = webCtx({ n: DAILY_NEURONS * 0.8, answers: ["kısa cevap [1]"] });
  assert.match(await cmdArastir("konu", low), /tek arama yaptım[^]*kısa cevap/);
  assert.equal(low.searched.length, 1);
  const broken = webCtx({ answers: [new Error("x"), { aramalar: [] }, new Error("x")] });
  assert.match(await cmdArastir("konu", broken), /raporu yazamadım\.\n1\. <a href/);
  assert.deepEqual(broken.searched, ["konu"], "arama cümlesi yazılamazsa soru aranır");
  assert.match(await cmdArastir("konu", webCtx({ answers: [{ aramalar: ["a"] }], results: () => [] })), /bir şey bulamadım/);
  assert.match(await cmdArastir("konu", { ...webCtx(), webKey: null }), /TAVILY_API_KEY/);
});

test("araştırma: yalnız açık cümleler", () => {
  assert.equal(arastirRequest("LoRa ile NB-IoT farkını derinlemesine araştır"), "LoRa ile NB-IoT farkını");
  assert.equal(arastirRequest("Jarvis, perovskit güneş pilleri hakkında detaylı bir araştırma yap"), "perovskit güneş pilleri");
  assert.equal(arastirRequest("5G antenleri araştırıp rapor yaz"), "5G antenleri");
  for (const t of ["bunu derinlemesine araştır", "RTX 5070 fiyatını araştır", "maillerimi detaylı araştır", "yarın bunu detaylı araştırayım mı?", "araştır"]) assert.equal(arastirRequest(t), null, t);
});

test("izleme: eklerken bulunanlar görülmüş sayılır; yeni sayfa gelişmeyse bir kez haber verilir", async () => {
  const c = webCtx();
  assert.match(await cmdIzle("TEKNOFEST 2027 başvuruları", c), /İzliyorum[^]*Sayfa 1/);
  assert.match(await cmdIzle("teknofest 2027 başvuruları", c), /zaten izliyorum/);
  assert.equal(await checkIzleme(c), null, "bugün zaten bakıldı");
  const day2 = webCtx({ kv: c.kv, now: NOW + 864e5, results: () => [page(1), page(2), page(3)], answers: [{ yeni: [{ no: 1, ozet: "Başvurular <açıldı>" }, { no: 9, ozet: "yok" }] }] });
  assert.equal(await checkIzleme(day2), 1);
  assert.doesNotMatch(day2.asked[0][1].content, /Sayfa 1/, "görülen sayfa modele gitmez");
  assert.match(day2.sent[0], /TEKNOFEST 2027 başvuruları<\/b>\n• Başvurular &lt;açıldı&gt;\n  <a href="https:\/\/site2/);
  assert.equal(await checkIzleme(day2), null, "günde bir kez");
  const day3 = webCtx({ kv: c.kv, now: NOW + 2 * 864e5, results: () => [page(2), page(3)] });
  assert.equal(await checkIzleme(day3), 0);
  assert.equal(day3.asked.length, 0);
});

test("izleme: saat penceresi, sınır, silme, bozuk kayıt ve hatada gün içinde yeniden denememe", async () => {
  const items = Array.from({ length: MAX_KONU }, (_, i) => ({ id: i + 1, konu: `konu ${i}`, gun: "", gorulen: [] }));
  const kv = fakeKv({ [IZLEME_KEY]: JSON.stringify({ next: MAX_KONU + 1, items }) });
  for (const now of [trToMs(2026, 12, 26, 12, 30), trToMs(2026, 12, 26, 11, 22), trToMs(2026, 12, 26, 3, 22)]) assert.equal(await checkIzleme(webCtx({ kv, now })), null);
  assert.match(await cmdIzle("altıncı konu", webCtx({ kv })), /En fazla 5/);
  await assert.rejects(checkIzleme(webCtx({ kv, answers: [new Error("kota")] })));
  assert.equal(JSON.parse(kv.values.get(IZLEME_KEY)).items[0].gun, "2026-12-26");
  assert.match(await cmdIzle("sil 2", webCtx({ kv })), /Artık izlemiyorum: konu 1/);
  const bad = fakeKv({ [IZLEME_KEY]: '{"next":1,"items":[{}]}' });
  assert.match(await cmdIzle("yeni konu", webCtx({ kv: bad })), /okuyamadım/);
  assert.equal(bad.values.get(IZLEME_KEY), '{"next":1,"items":[{}]}');
});

test("izleme: cümleler ve yedek", () => {
  assert.equal(izleRequest("TEKNOFEST hakkında yeni bir şey çıkınca haber ver"), "TEKNOFEST");
  assert.equal(izleRequest("Gemma 4 ile ilgili yeni gelişme olursa bana yaz"), "Gemma 4");
  for (const t of ["hocadan yeni mail gelince haber ver", "kargom hakkında yeni bir şey olunca haber ver", "yeni bir şey çıkınca haber ver"]) assert.equal(izleRequest(t), null, t);
  const ok = { next: 2, items: [{ id: 1, konu: "x konusu", gun: "", gorulen: [] }] };
  assert.ok(validIzleme(ok));
  const file = (v) => JSON.stringify({ surum: 1, tarih: "", veriler: { izlenen_konular: v } });
  assert.ok(!parseBackup(file(ok)).error);
  assert.match(parseBackup(file({ next: 1, items: ok.items })).error, /İzlenen konular/);
});

const voiceCtx = (over = {}) => {
  const spoken = [], sent = [];
  return { kv: fakeKv(), now: NOW, chatId: 1, telegram: true, schedule: {}, spoken, sent, typing: async () => {}, send: async (t) => { sent.push(t); return true; },
    tts: async (t) => { spoken.push(t); return "QUJD"; }, sendVoice: async () => true, id: () => "i1", ai: { transcribe: async () => "/aklimda süt al" }, ...over };
};
const voiceMessage = { chat: { id: 1 }, voice: { file_id: "f", duration: 2 } };

test("sesli: Telegram'daki sesli mesaja yazı ve ses gider; kapalıyken ve yazılı mesajda yalnız yazı", async () => {
  const c = voiceCtx();
  await handleMessage(voiceMessage, c);
  assert.match(c.sent[0], /🎙/);
  assert.equal(c.sent.length, 2);
  assert.equal(c.spoken.length, 1);
  assert.match(c.spoken[0], /süt al/);
  assert.doesNotMatch(c.spoken[0], /🎙|</);
  await handleMessage({ chat: { id: 1 }, text: "/aklimda ekmek al" }, c);
  await cmdSesli("kapat", c);
  await handleMessage(voiceMessage, c);
  assert.equal(c.spoken.length, 1);
  const broken = voiceCtx({ tts: async () => { throw new Error("x"); } });
  await handleMessage(voiceMessage, broken);
  assert.equal(broken.sent.length, 2, "ses üretilemezse yazı yine gider");
});

test("sesli: giriş kodu ve pano sese çevrilmez", async () => {
  const c = voiceCtx();
  for (const t of ["🔑 Giriş kodu: ABCD", "https://x/panel#gizli", "📋 Panoda:\nparola"]) assert.equal(await sesGonder(c, [t]), false);
  assert.equal(c.spoken.length, 0);
});

test("sesli: sabah özeti yalnız açıksa ve günde bir kez", async () => {
  const at = trToMs(2026, 12, 28, 8, 2);
  const c = voiceCtx({ now: at, webFetch: async () => { throw new Error("yok"); }, reminders: { pending: async () => [] } });
  assert.equal(await checkSesli(c), null);
  await cmdSesli("sabah ac", c);
  assert.equal(await checkSesli({ ...c, now: at - 3600e3 }), null);
  assert.equal(await checkSesli(c), true);
  assert.match(c.spoken[0], /Bugün ders yok/);
  assert.equal(c.kv.values.get(SABAH_KEY), "2026-12-28");
  assert.equal(await checkSesli(c), null);
  assert.deepEqual(JSON.parse(c.kv.values.get(SESLI_KEY)), { sabah: true });
  assert.match(await cmdSesli("ozet", { ...c, tts: null }), /GOOGLE_TTS_KEY/);
  assert.equal(sesliRequest("Günümü sesli anlat"), "ozet");
  assert.equal(sesliRequest("günüm nasıl"), null);
});

test("kamera: tek fotoğraf ister ve yorumlar; ekran görüntüsü kamera yerine sayılmaz", async () => {
  const calls = [];
  const c = { pc: { call: async (...a) => { calls.push(a); return { paired: true, online: true, reply: "", img: "k1" }; } }, ai: { look: async (img, p) => { assert.match(p, /kim olduğunu tahmin etme[^]*Soru: elimdeki ne$/); return "Bir kalem"; } } };
  assert.match(await cmdKamera("elimdeki ne", c), /👁 Bir kalem/);
  assert.deepEqual(calls, [["ekranoku", { is: "kamera" }]]);
  const data = new Map([["token", "x"]]), hub = new PcHub({ storage: { get: async (k) => data.get(k) }, getWebSockets: () => [] }, {});
  hub.ask = async (job) => { assert.equal(job.is, "kamera"); assert.ok("📷 Kamera 12:00".startsWith(hub.shotFrom)); assert.ok(!"🖥 Ekran görüntüsü 12:00".startsWith(hub.shotFrom)); hub.shot = "k2"; return { online: true, reply: "" }; };
  assert.equal((await hub.internal("ekranoku", { is: "kamera" })).img, "k2");
  for (const t of ["Kameraya bak, elimdeki ne?", "kamerada ne görüyorsun", "kameradan bak masada kaç kitap var"]) { assert.equal(cameraRequest(t), t); assert.equal(screenRequest(t), null); }
  for (const t of ["kameradan fotoğraf çek", "telefonumun kamerasına bak", "hangi kamera iyi", "kamerayı kapat"]) assert.equal(cameraRequest(t), null, t);
});

test("bilgisayar: parlaklık, pano, temizlik", async () => {
  assert.deepEqual(parsePc("parlaklık 40"), { job: { is: "parlaklik", arg: "40" } });
  assert.deepEqual(parsePc("parlaklık kıs"), { job: { is: "parlaklik", arg: "kis" } });
  assert.ok(parsePc("parlaklık 400").say);
  assert.deepEqual(parsePc("pano Merhaba\n  Dünya"), { job: { is: "pano", arg: "Merhaba\n  Dünya" } });
  assert.deepEqual(parsePc("pano"), { job: { is: "pano", arg: "" } });
  assert.ok(parsePc("pano " + "a".repeat(2001)).say);
  assert.deepEqual(parsePc("temizle"), { job: { is: "temizle", arg: "" } });
  assert.deepEqual(parsePc("temizle onayla"), { job: { is: "temizle", arg: "onayla" } });
  assert.equal(await cmdPc("pano", { pc: { call: async () => ({ paired: true, online: true, reply: "📋 Panoda:\n<b>" }) } }), "📋 Panoda:\n&lt;b&gt;");
  assert.equal(pcRequest("Ekran parlaklığını %40 yap"), "parlaklik 40");
  assert.equal(pcRequest("parlaklığı kıs"), "parlaklik kis");
  assert.equal(pcRequest("panoya Toplantı 15:00 kopyala"), "pano Toplantı 15:00");
  for (const t of ["panoda ne var", "panomu oku", "parlaklık ne demek", "bilgisayarı temizle"]) assert.equal(pcRequest(t), null, t);
});

test("bilgisayar: planlayıcı ve rutin panoyu okuyamaz, dosya silemez", () => {
  for (const metin of ["pano", "panoyu oku", "temizle onayla"]) assert.deepEqual(toSteps([{ ad: "bilgisayar", metin }], NOW).map((s) => s.type), ["say"], metin);
  assert.ok(stepError("/pc pano"));
  assert.ok(stepError("/pc temizle onayla"));
  assert.equal(stepError("/pc parlaklık 30"), "");
});

test("izin: yalnız hatırlatma tekliflerinde verilir, geri alınır", async () => {
  const kv = fakeKv({ [PENDING_KEY]: JSON.stringify({ command: "tarihler", args: "hatirlat 3" }) }), ran = [];
  const run = async (c) => { ran.push(c); return "kurdum"; };
  assert.match(await resolvePending("Hep izin ver.", { kv, now: NOW }, run), /^kurdum\n\n🔓/);
  assert.deepEqual(ran, [{ command: "tarihler", args: "hatirlat 3" }]);
  assert.equal(await izinli(kv, "tarih"), true);
  assert.equal(await izinli(kv, "adim"), false);
  for (const p of [{ command: "pc", args: "kapat" }, { command: "kumanda", args: "onayla x" }, { command: "gorev", args: "bitti 1" }, { command: "yedek", args: "onayla" }]) {
    kv.values.set(PENDING_KEY, JSON.stringify(p));
    assert.match(await resolvePending("hep izin ver", { kv, now: NOW }, run), /sürekli izin almıyorum/);
  }
  assert.equal(ran.length, 1, "izin verilemeyen iş çalışmaz");
  assert.match(await cmdIzin("", { kv }), /🔓 sormadan: Mail[^]*🔒 soruyorum: Günüm/);
  assert.match(await cmdIzin("kaldir tarih", { kv }), /yeniden soracağım/);
  assert.equal(await izinli(kv, "tarih"), false);
  assert.equal(await izinli({ get: async () => { throw new Error("x"); } }, "tarih"), false);
  assert.ok(HEP.test("her zaman izin ver") && !HEP.test("evet"));
});

test("izin: verilince bulunan tarihin hatırlatmaları sorulmadan kurulur", async () => {
  const kv = fakeKv({ [IZIN_KEY]: '{"tarih":true}' }), added = [], sent = [];
  const c = { kv, now: NOW, send: async (t) => { sent.push(t); }, reminders: { add: async (at, text) => { added.push([at, text]); }, room: async () => 50 },
    ai: { chat: async () => JSON.stringify({ olaylar: [{ ne: "Proje teslimi", tarih: "2027-01-05", saat: "10:00" }] }) } };
  assert.equal(await processItem({ source: "mail", id: "m1", at: NOW, title: "Duyuru", from: "x", text: "Proje teslimi 5 Ocak 10:00" }, c), 1);
  assert.equal(added.length, 3);
  assert.match(sent[0], /🔔 <b>Proje teslimi<\/b> için hatırlatma kurdum/);
  assert.doesNotMatch(sent[0], /hatırlatayım mı/);
  assert.equal(kv.values.has(PENDING_KEY), false);
});

test("yeni komutlar yardımda", () => {
  for (const k of ["arastir", "izle", "sesli", "izin", "kamera"]) assert.match(HELP, new RegExp(`/${k} —`.replace(" —", "\\b")));
});
