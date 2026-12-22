import assert from "node:assert/strict";
import { test } from "node:test";
import { handleMessage, runSchedule, sendDueReminders } from "../src/index.js";
import {
  dateKey, dueJobs, firstWord, fmtDateTime, formatGrades, formatMenu, formatPending, formatSchedule,
  parseCommand, parseDay, parseReminder, pastDay, parseSchedule, sameKey, trToMs,
  HELP, HELP_PARTS, PENDING_KEY,
} from "../src/logic.js";
import { cmdHarcama } from "../src/harcama.js";
import { DEVAM_KEY, cmdDevamsizlik } from "../src/devam.js";

// Cuma 13.11.2026 10:00 Türkiye saati
const NOW = trToMs(2026, 11, 13, 10, 0);
const at = (r) => fmtDateTime(r.at);

test("komut ayrıştırma", () => {
  assert.deepEqual(parseCommand("/yemek"), { command: "yemek", args: "" });
  assert.deepEqual(parseCommand("/Yemek@guns0911bot  yarın "), { command: "yemek", args: "yarın" });
  assert.deepEqual(parseCommand("/hatırlat 15:00 x"), { command: "hatirlat", args: "15:00 x" });
  assert.equal(parseCommand("merhaba"), null);
});

test("gün ifadeleri", () => {
  assert.equal(dateKey(parseDay("", NOW)), "2026-11-13");
  assert.equal(dateKey(parseDay("Yarın", NOW)), "2026-11-14");
  assert.equal(dateKey(parseDay("cuma", NOW)), "2026-11-13");
  assert.equal(dateKey(parseDay("ÇARŞAMBA", NOW)), "2026-11-18");
  assert.equal(dateKey(parseDay("17.11", NOW)), "2026-11-17");
  assert.equal(parseDay("bilmem", NOW), null);
  // gece yarısından hemen sonra da doğru gün (UTC'de hâlâ önceki gün)
  assert.equal(dateKey(parseDay("", trToMs(2026, 11, 14, 0, 30))), "2026-11-14");
});

test("hatırlatma zamanları", () => {
  assert.equal(at(parseReminder("15:00 kütüphane", NOW)), "Cuma 13.11 15:00");
  assert.equal(at(parseReminder("09:00 erken", NOW)), "Cumartesi 14.11 09:00"); // saat geçmiş: yarın
  assert.equal(at(parseReminder("yarın 09.30 mail", NOW)), "Cumartesi 14.11 09:30");
  assert.equal(at(parseReminder("pazartesi 14:00 toplantı", NOW)), "Pazartesi 16.11 14:00");
  assert.equal(at(parseReminder("cuma 09:00 x", NOW)), "Cuma 20.11 09:00"); // bugün cuma ama saat geçmiş
  assert.equal(at(parseReminder("20.11 18:00 kira", NOW)), "Cuma 20.11 18:00");
  assert.equal(at(parseReminder("30 dk çay", NOW)), "Cuma 13.11 10:30");
  assert.equal(at(parseReminder("2 saat ara", NOW)), "Cuma 13.11 12:00");
  assert.equal(at(parseReminder("3 gün kontrol", NOW)), "Pazartesi 16.11 10:00");
  assert.equal(parseReminder("yarın 09:30 hocaya mail at", NOW).text, "hocaya mail at");
  assert.equal(parseReminder("bugün 09:00 x", NOW).error, "past");
  assert.equal(parseReminder("25:00 x", NOW).error, "format");
  assert.equal(parseReminder("bir şeyler", NOW).error, "format");
  assert.equal(parseReminder("15:00", NOW).error, "format"); // metin yok
  assert.equal(parseReminder("", NOW).error, "empty");
});

test("menü metni", () => {
  const menu = { days: { "2026-11-13": ["Mercimek <çorbası>", "Tavuk sote"], "2026-11-14": { "Öğle": ["Pilav"], "Akşam": ["Makarna"] } } };
  assert.equal(formatMenu(menu, NOW), "🍽 <b>Cuma, 13.11.2026</b>\n\n• Mercimek &lt;çorbası&gt;\n• Tavuk sote");
  assert.match(formatMenu(menu, parseDay("yarın", NOW)), /<b>Öğle<\/b>\n• Pilav\n\n<b>Akşam<\/b>\n• Makarna/);
  assert.equal(formatMenu(menu, parseDay("pazar", NOW)), null);
  const labeled = { days: { "2026-11-13": { "Çorba": "Yayla Çorba", "Ana yemek": "Tas Kebabı", "Kalori": 942, "Vejetaryen kalori": 810 } } };
  assert.equal(formatMenu(labeled, NOW),
    "🍽 <b>Cuma, 13.11.2026</b>\n\n• <b>Çorba:</b> Yayla Çorba\n• <b>Ana yemek:</b> Tas Kebabı\n\n<i>942 kcal · vejetaryen menü 810 kcal</i>");
});

test("gerçek menü dosyası okunabiliyor", async () => {
  const { readFile } = await import("node:fs/promises");
  const menu = JSON.parse(await readFile(new URL("../../data/menu.json", import.meta.url), "utf8"));
  for (const key of Object.keys(menu.days)) {
    const [y, m, d] = key.split("-").map(Number);
    assert.match(formatMenu(menu, trToMs(y, m, d, 12)), /Ana yemek/, key);
  }
});

// Sahte KV: liste anahtar sırasıyla döner, metadata taşır.
function fakeKv() {
  const store = new Map();
  const values = new Map();
  return {
    store,
    async put(key, value, opts) { store.set(key, opts?.metadata); values.set(key, value); },
    async get(key) { return values.get(key) ?? null; },
    async delete(key) { store.delete(key); values.delete(key); },
    async list({ prefix }) {
      const keys = [...store.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name, metadata: store.get(name) }));
      return { keys, list_complete: true };
    },
  };
}

const reminderMetadata = ctx => [...ctx.kv.store].filter(([k]) => k.startsWith("rem:")).map(([, value]) => value);

function fakeCtx(now = NOW) {
  const sent = [];
  let n = 0;
  const ctx = {
    now, chatId: "42", kv: fakeKv(), sent,
    send: async (t) => { sent.push(t); return true; },
    fetchMenu: async () => ({ days: { "2026-11-13": ["Kuru fasulye", "Pilav"] } }),
    id: () => `id${n++}`,
  };
  return ctx;
}
const msg = (text, chat = 42) => ({ chat: { id: chat }, text });

test("uçtan uca: yemek, hatırlatma ekle, listele, sil, gönder", async () => {
  const ctx = fakeCtx();

  await handleMessage(msg("/yemek"), ctx);
  assert.match(ctx.sent.pop(), /Cuma, 13\.11\.2026[\s\S]*Kuru fasulye/);
  await handleMessage(msg("/yemek yarın"), ctx);
  assert.match(ctx.sent.pop(), /Menü şimdilik 13\.11 tarihine kadar yüklü; bu gün için henüz gelmedi\./);

  await handleMessage(msg("/hatirlat 15:00 kütüphane <kitabı>"), ctx);
  assert.match(ctx.sent.pop(), /Cuma 13\.11 15:00<\/b> için hatırlatacağım:\nkütüphane &lt;kitabı&gt;/);
  await handleMessage(msg("/hatirlat 30 dk çay"), ctx);
  await handleMessage(msg("/hatirlat yarın 09:00 mail"), ctx);
  ctx.sent.length = 0;

  await handleMessage(msg("/hatirlatmalar"), ctx);
  const list = ctx.sent.pop();
  assert.ok(list.indexOf("çay") < list.indexOf("kütüphane") && list.indexOf("kütüphane") < list.indexOf("mail"));

  await handleMessage(msg("/sil 2"), ctx);
  assert.match(ctx.sent.pop(), /Hatırlatmayı sil: Cuma 13\.11 15:00 kütüphane &lt;kitabı&gt;/);
  await handleMessage(msg("evet"), ctx);
  assert.match(ctx.sent.pop(), /Silindi[\s\S]*kütüphane/);
  await handleMessage(msg("/sil 9"), ctx);
  assert.match(ctx.sent.pop(), /1 ile 3 arasında/);   // numaralar görülen 3 satırlık listeye göre

  // 10:20'de hiçbiri gelmez; 10:31'de sadece çay; ertesi gün mail
  assert.equal(await sendDueReminders({ ...ctx, now: NOW + 20 * 60000 }), 0);
  assert.equal(await sendDueReminders({ ...ctx, now: NOW + 31 * 60000 }), 1);
  assert.equal(ctx.sent.pop(), "⏰ <b>Hatırlatma</b>\nçay");
  assert.equal(await sendDueReminders({ ...ctx, now: NOW + 31 * 60000 }), 0); // tekrar gönderilmez
  assert.equal(await sendDueReminders({ ...ctx, now: NOW + 24 * 3600000 }), 1);
  assert.equal(reminderMetadata(ctx).length, 0);
});

test("gönderilemeyen hatırlatma silinmez", async () => {
  const ctx = fakeCtx();
  await handleMessage(msg("/hatirlat 5 dk x"), ctx);
  assert.equal(await sendDueReminders({ ...ctx, now: NOW + 6 * 60000, send: async () => false }), 0);
  assert.equal(reminderMetadata(ctx).length, 1);
});

test("yabancı sohbetlere cevap verilmez; bilinmeyen komut ve düz yazı yönlendirilir", async () => {
  const ctx = fakeCtx();
  await handleMessage(msg("/yemek", 999), ctx);
  assert.equal(ctx.sent.length, 0);
  await handleMessage(msg("selam"), ctx);
  assert.match(ctx.sent.pop(), /\/yardim/);
  await handleMessage(msg("/falan"), ctx);
  assert.match(ctx.sent.pop(), /bilmiyorum/);
  await handleMessage(msg("/yardim"), ctx);
  assert.match(ctx.sent.splice(-HELP_PARTS.length).join("\n"), /<b>Komutlar<\/b>[\s\S]*\/odevler/);
  await handleMessage(msg("/hatirlat dün 10:00 x"), ctx);
  assert.match(ctx.sent.pop(), /geçmişte/);
});

test("zamanlayıcı: hangi işin zamanı geldi", () => {
  assert.deepEqual(dueJobs(trToMs(2026, 11, 13, 7, 50)), ["canvas"]);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 13, 7, 52)), []);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 13, 8, 0)), ["canvas", "morning"]);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 13, 9, 4)), ["morning"]);   // 08:00 kaçtıysa sonradan yakalanır
  assert.deepEqual(dueJobs(trToMs(2026, 11, 13, 12, 4)), []);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 13, 21, 0)), ["canvas", "evening"]);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 13, 23, 58)), ["evening"]);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 14, 0, 2)), []);
  // sessiz saatler: 00:00–07:00 arasında kontrol başlatılmaz
  assert.deepEqual(dueJobs(trToMs(2026, 11, 13, 23, 50)), ["canvas", "evening"]);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 14, 0, 0)), []);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 14, 3, 30)), []);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 14, 6, 50)), []);
  assert.deepEqual(dueJobs(trToMs(2026, 11, 14, 7, 0)), ["canvas"]);
});

test("zamanlayıcı: işleri başlatır, sabah özeti günde bir kez", async () => {
  const calls = [];
  const at = (hh, mm, day = 13) => {
    ctx.now = trToMs(2026, 11, day, hh, mm);
    return runSchedule(ctx);
  };
  const ctx = fakeCtx();
  assert.deepEqual(await runSchedule(ctx), []);   // anahtar yoksa (dispatch yok) hiçbir şey yapmaz

  ctx.dispatch = async (job) => { calls.push(job); return 204; };
  assert.deepEqual(await at(7, 50), ["canvas"]);
  assert.deepEqual(await at(8, 0), ["canvas", "morning"]);
  assert.deepEqual(await at(8, 2), []);
  assert.deepEqual(await at(8, 10), ["canvas"]);
  assert.deepEqual(await at(8, 0, 14), ["canvas", "morning"]);   // ertesi gün yeniden
  assert.deepEqual(calls, ["canvas", "canvas", "morning", "canvas", "canvas", "morning"]);
  assert.deepEqual(ctx.sent, []);
});

test("zamanlayıcı: başlatamazsa yeniden dener, anahtar bozuksa günde bir kez uyarır", async () => {
  const ctx = fakeCtx();
  let status = 500;
  ctx.dispatch = async () => status;
  const at = (hh, mm) => {
    ctx.now = trToMs(2026, 11, 13, hh, mm);
    return runSchedule(ctx);
  };
  assert.deepEqual(await at(8, 0), []);
  assert.deepEqual(ctx.sent, []);                 // geçici hata: uyarı yok
  status = 401;
  assert.deepEqual(await at(8, 2), []);
  assert.deepEqual(await at(8, 4), []);
  assert.equal(ctx.sent.length, 1);               // tek uyarı
  assert.match(ctx.sent[0], /DISPATCH_TOKEN/);
  status = 204;
  assert.deepEqual(await at(8, 6), ["morning"]);  // özet kaçmadı, sonraki turda gitti
});

test("zamanlayıcı: akşam önizlemesi günde bir kez; iş akışı henüz yoksa (404) uyarı yok", async () => {
  const ctx = fakeCtx();
  const calls = [];
  let eveningStatus = 404;
  ctx.dispatch = async (job) => { calls.push(job); return job === "evening" ? eveningStatus : 204; };
  const at = (hh, mm) => { ctx.now = trToMs(2026, 11, 13, hh, mm); return runSchedule(ctx); };
  assert.deepEqual(await at(21, 0), ["canvas"]);
  assert.deepEqual(ctx.sent, []);
  eveningStatus = 204;
  assert.deepEqual(await at(21, 2), ["evening"]);
  assert.deepEqual(await at(21, 4), []);
  assert.deepEqual(await at(21, 10), ["canvas"]);
});

const PROGRAM = `
# örnek
Pazartesi 10:00-11:45 EE452 F0C04
Cuma 14:00-15:45 OHS401 A/S13
Cuma 9.00 - 11.45 GLB300 A/S22
cuma 14:00-15:45 EE454 F0C04 uygulama
bozuk satır
`;

test("ders programı", () => {
  const s = parseSchedule(PROGRAM);
  assert.deepEqual(Object.keys(s), ["1", "5"]);
  assert.equal(formatSchedule(s, NOW),
    "📚 <b>Cuma, 13.11.2026</b>\n\n• <b>09:00–11:45</b> GLB300 · A/S22\n• <b>14:00–15:45</b> EE454 · F0C04 (uygulama)\n• <b>14:00–15:45</b> OHS401 · A/S13");
  assert.equal(formatSchedule(s, NOW + 24 * 3600000), null);
  assert.deepEqual(parseSchedule(undefined), {});
});

// Canvas'ın verdiği biçimde örnek veri
const COURSES = [
  { id: 1, course_code: "EE452", enrollments: [{ type: "student", computed_current_score: 87.456, computed_current_grade: "BA" }] },
  { id: 2, name: "Fizik <2>", enrollments: [{ type: "student", computed_current_score: null }] },
];
const asg = (name, due, extra = {}) => ({ id: name, name, due_at: due, published: true, html_url: `https://c/${name}`, ...extra });
const ASSIGNMENTS = new Map([
  [1, [
    asg("Bugün", "2026-11-13T20:59:00Z"),                                               // Cuma 23:59
    asg("Yarın", "2026-11-14T09:00:00Z"),
    asg("Teslim edildi", "2026-11-15T09:00:00Z", { submission: { submitted_at: "2026-11-12T10:00:00Z" } }),
    asg("Gecikti", "2026-11-11T20:59:00Z", { submission: { missing: true } }),
    asg("Kağıt ödev", "2026-11-11T20:59:00Z", { submission_types: ["on_paper"] }),      // internetten teslim yok: gecikmiş sayılmaz
    asg("Çok eski", "2026-10-01T20:59:00Z", { submission: { missing: true } }),
    asg("Taslak", "2026-11-14T09:00:00Z", { published: false }),
    asg("Tarihsiz", null),
    asg("Lab 1", "2026-11-05T20:59:00Z", { points_possible: 100, submission: { workflow_state: "graded", score: 85, grade: "85", graded_at: "2026-11-10T09:00:00Z" } }),
  ]],
  [2, [
    asg("Haftaya", "2026-11-18T14:00:00Z"),
    asg("Çok uzak", "2027-02-01T14:00:00Z"),
    asg("Quiz", "2026-11-06T20:59:00Z", { points_possible: 20, submission: { workflow_state: "graded", score: 17.5, grade: "B+", graded_at: "2026-11-12T09:00:00Z" } }),
    asg("Muaf", "2026-11-06T20:59:00Z", { submission: { excused: true, grade: "EX" } }),
  ]],
]);

test("bekleyen ödevler", () => {
  const text = formatPending(COURSES, ASSIGNMENTS, NOW);
  assert.equal(text, [
    "📝 <b>Bekleyen ödevler</b>",
    "",
    "⚠️ <b>Gecikenler</b> (teslim edilmemiş)",
    '• <b>Çarşamba 11.11 23:59</b> EE452: <a href="https://c/Gecikti">Gecikti</a>',
    "",
    "📅 <b>Yaklaşanlar</b>",
    '• <b>Bugün 23:59</b> EE452: <a href="https://c/Bugün">Bugün</a>',
    '• <b>Yarın 12:00</b> EE452: <a href="https://c/Yarın">Yarın</a>',
    '• <b>Çarşamba 18.11 17:00</b> Fizik &lt;2&gt;: <a href="https://c/Haftaya">Haftaya</a>',
    "",
    "⚠️ 14 günden eski 1 gecikmiş ödev listelenmedi · Canvas'ta bak.",   // "Çok eski"
  ].join("\n"));
  assert.match(formatPending(COURSES, new Map(), NOW), /Bekleyen ödev yok/);
});

test("notlar", () => {
  assert.equal(formatGrades(COURSES, ASSIGNMENTS), [
    "📊 <b>Son notlar</b>",
    '• Fizik &lt;2&gt;: <a href="https://c/Quiz">Quiz</a> → <b>B+ (17.5/20)</b> <i>12.11</i>',
    '• EE452: <a href="https://c/Lab 1">Lab 1</a> → <b>85/100</b> <i>10.11</i>',
    "",
    "🎓 <b>Derslerde güncel durum</b>",
    "• EE452: <b>%87.46 (BA)</b>",
  ].join("\n"));
  assert.match(formatGrades([{ id: 9, name: "X" }], new Map()), /Henüz girilmiş bir not görünmüyor/);
});

test("uçtan uca: /odevler, /notlar, /dersler", async () => {
  const ctx = fakeCtx();
  await handleMessage(msg("/odevler"), ctx);
  assert.match(ctx.sent.pop(), /Canvas bağlantısı henüz kurulmamış/);
  await handleMessage(msg("/dersler"), ctx);
  assert.match(ctx.sent.pop(), /Ders programı henüz girilmemiş/);

  const asked = [];
  ctx.canvas = async (path) => {
    asked.push(path);
    if (path.startsWith("courses?")) return [...COURSES, { id: 3, name: "Kapalı", access_restricted_by_date: true }];
    if (path.startsWith("courses/2/")) throw new Error("canvas 403");   // bir derse erişilemese de diğeri gösterilir
    return ASSIGNMENTS.get(1);
  };
  ctx.schedule = parseSchedule(PROGRAM);
  const kept = new Map();
  ctx.cache = { get: async (name) => kept.get(name)?.value ?? null, put: async (name, value, ttl) => { kept.set(name, { value, ttl }); } };

  await handleMessage(msg("/odevler"), ctx);
  const pending = ctx.sent.pop();
  // sohbet de bilsin diye okunan ödevler saklanır
  assert.equal(kept.get("homework").ttl, 12 * 60 * 60);
  assert.equal(kept.get("homework").value.at, ctx.now);
  assert.ok(kept.get("homework").value.homework.some((h) => h.course === "EE452"));
  assert.match(pending, /Bugün 23:59<\/b> EE452/);
  assert.doesNotMatch(pending, /Haftaya/);
  assert.equal(asked.length, 3);   // dersler + erişilebilen 2 dersin ödevleri (kapalı ders sorulmaz)

  await handleMessage(msg("/notlar"), ctx);
  assert.match(ctx.sent.pop(), /Lab 1<\/a> → <b>85\/100<\/b>/);

  await handleMessage(msg("/dersler"), ctx);
  assert.match(ctx.sent.pop(), /Cuma, 13\.11\.2026[\s\S]*GLB300/);
  await handleMessage(msg("/dersler pazartesi"), ctx);
  assert.match(ctx.sent.pop(), /Pazartesi, 16\.11\.2026[\s\S]*EE452 · F0C04/);
  await handleMessage(msg("/dersler yarın"), ctx);
  assert.match(ctx.sent.pop(), /Bu gün ders yok/);

  ctx.canvas = async () => { throw new Error("canvas 500"); };
  await handleMessage(msg("/odevler"), ctx);
  assert.match(ctx.sent.pop(), /Canvas'a şu an ulaşamadım/);
});

test("ders adının ilk kelimesi Canvas'tan bulunur", async () => {
  const courses = [
    { id: 1, course_code: "EE452", name: "EE452 - Digital Signal Processing" },
    { id: 2, course_code: "EE 4005 - 01", name: "2026-2027 Güz EE 4005 Capstone Design I" },
    { id: 3, course_code: "GLB300", name: "Küresel Sorunlar (GLB300)" },
    { id: 4, course_code: "2026F-OHS", name: "OHS401 İş Sağlığı ve Güvenliği" },
    { id: 5, course_code: "EE454", name: "EE454" },
    null,
  ];
  assert.equal(firstWord("EE452", courses), "Digital");
  assert.equal(firstWord("EE4005", courses), "Capstone");   // dönem ve yıl atlanır
  assert.equal(firstWord("GLB300", courses), "Küresel");
  assert.equal(firstWord("OHS401", courses), "İş");         // kod sadece adda geçiyor
  assert.equal(firstWord("EE454", courses), "");            // adı koddan ibaret
  assert.equal(firstWord("MATH101", courses), "");          // Canvas'ta yok
  assert.equal(firstWord("EE45", [{ course_code: "EE452", name: "Yanlış" }, { course_code: "EE45", name: "Doğru Ders" }]), "Doğru");

  // /dersler: ad kodun önüne yazılır, Canvas'a günde bir kez sorulur
  const ctx = fakeCtx();
  ctx.schedule = parseSchedule(PROGRAM);
  let asked = 0;
  ctx.canvas = async () => { asked += 1; return courses; };
  await handleMessage(msg("/dersler"), ctx);
  assert.match(ctx.sent.pop(), /• <b>09:00–11:45<\/b> Küresel GLB300 · A\/S22\n• <b>14:00–15:45<\/b> EE454 · F0C04 \(uygulama\)\n• <b>14:00–15:45<\/b> İş OHS401 · A\/S13/);
  await handleMessage(msg("/dersler pazartesi"), ctx);
  assert.match(ctx.sent.pop(), /Digital EE452 · F0C04/);
  assert.equal(asked, 1);

  // Canvas'a ulaşılamazsa sadece kod gösterilir
  const offline = fakeCtx();
  offline.schedule = parseSchedule(PROGRAM);
  offline.canvas = async () => { throw new Error("canvas 500"); };
  await handleMessage(msg("/dersler pazartesi"), offline);
  assert.match(offline.sent.pop(), /<\/b> EE452 · F0C04/);
});

test("uzun hatırlatma KV sınırını aşmadan listelenir ve bir kez gönderilir", async () => {
  const ctx = fakeCtx();
  const text = '€ş"📅'.repeat(100) + "€".repeat(100);
  await handleMessage(msg("/hatirlat 30 dk " + text), ctx);
  const [meta] = reminderMetadata(ctx);
  assert.ok(Buffer.byteLength(JSON.stringify(meta)) <= 1024);
  await handleMessage(msg("/hatirlatmalar"), ctx);
  assert.ok(ctx.sent.pop().includes(text));
  ctx.now += 31 * 60000;
  assert.equal(await sendDueReminders(ctx), 1);
  assert.equal(ctx.sent.pop(), "⏰ <b>Hatırlatma</b>\n" + text);
  assert.equal(await sendDueReminders(ctx), 0);
});

test("500. karakterdeki emoji bölünmez ve kısa kayıtlar eski biçimde kalır", async () => {
  const ctx = fakeCtx();
  const text = "a".repeat(499) + "📅";
  await handleMessage(msg("/hatirlat 30 dk " + text + "x"), ctx);
  assert.deepEqual(reminderMetadata(ctx), [{ text }]);
});

test("uzun metin geçici olarak okunamadığında boş bildirim gitmez, kayıt korunur", async () => {
  const ctx = fakeCtx();
  await handleMessage(msg("/hatirlat 5 dk " + "€".repeat(500)), ctx);
  ctx.now += 6 * 60000;
  const kv = { ...ctx.kv, get: async () => null };
  assert.equal(await sendDueReminders({ ...ctx, kv }), 0);
  assert.equal(reminderMetadata(ctx).length, 1);
  assert.equal(await sendDueReminders(ctx), 1);
});

test("işlem geçmişi yalnız işlem türünü ve sonucu saklar, yapay zekâya gitmez", async () => {
  const ctx = fakeCtx();
  await handleMessage(msg("/hatirlat 30 dk ÖZEL_METİN"), ctx);
  ctx.now += 1000;
  await handleMessage(msg("/not ÖZEL_NOT"), ctx);
  ctx.now += 1000;
  await handleMessage(msg("/aklimda ÖZEL_GÖREV"), ctx);
  const saved = [...ctx.kv.store].filter(([k]) => k.startsWith("activity:"));
  assert.equal(saved.length, 3);
  assert.doesNotMatch(JSON.stringify(saved), /ÖZEL/);
  await handleMessage(msg("Bugün benim için neler yaptın?"), ctx);
  const all = ctx.sent.pop();
  assert.match(all, /Aklımda[\s\S]*Not ekleme[\s\S]*Hatırlatma kurma/);
  assert.doesNotMatch(all, /ÖZEL/);
  await handleMessage(msg("Son yaptığın işlemi göster."), ctx);
  const last = ctx.sent.pop();
  assert.match(last, /Aklımda/);
  assert.doesNotMatch(last, /Not ekleme|Hatırlatma/);
  await handleMessage(msg("/işlemler hata"), ctx);
  assert.match(ctx.sent.pop(), /kayıt bulunamadı/);
  assert.equal([...ctx.kv.store.keys()].filter(k => k.startsWith("activity:")).length, 3);
  ctx.sent.length = 0;
  await handleMessage(msg("/islemler", 999), ctx);
  assert.deepEqual(ctx.sent, []);
});

test("işlem geçmişi Türkiye gece yarısı, sorunlu sonuçlar ve yedi günlük sınır", async () => {
  const ctx = fakeCtx(trToMs(2026, 12, 31, 23, 59));
  await handleMessage(msg("/hatirlat 30 dk ders"), ctx);
  ctx.now += 2 * 60000;
  await handleMessage(msg("/sil 9"), ctx);
  await handleMessage(msg("/islemler bugün"), ctx);
  const today = ctx.sent.pop();
  assert.match(today, /01\.01 00:01 · Hatırlatma silme\n⛔ Uygulanmadı/);
  assert.doesNotMatch(today, /Hatırlatma kurma/);
  await handleMessage(msg("Hangi işlemler başarısız oldu?"), ctx);
  assert.match(ctx.sent.pop(), /Uygulanmadı/);
  ctx.now += 7 * 86400000;
  await handleMessage(msg("/islemler"), ctx);
  assert.match(ctx.sent.pop(), /kayıt bulunamadı/);
});

test("geçmişe yazma veya okuma sorunu asıl işlemi yinelemez ve hatayı sızdırmaz", async () => {
  const ctx = fakeCtx();
  const put = ctx.kv.put;
  ctx.kv.put = async (key, ...rest) => {
    if (key.startsWith("activity:")) throw Error("GİZLİ");
    await put(key, ...rest);
  };
  await handleMessage(msg("/hatirlat 10 dk çay"), ctx);
  assert.match(ctx.sent.pop(), /✅ Tamam/);
  assert.equal(reminderMetadata(ctx).length, 1);
  ctx.kv.list = async () => { throw Error("GİZLİ"); };
  await handleMessage(msg("/islemler son"), ctx);
  const answer = ctx.sent.pop();
  assert.match(answer, /okuyamadım/);
  assert.doesNotMatch(answer, /GİZLİ/);
});

test("eşzamanlı kayıtlar birbirini ezmez, sahte geçmiş satırı işlenmez", async () => {
  const ctx = fakeCtx();
  await Promise.all(["/hatirlat 10 dk ders", "/hatirlat 20 dk kitap"].map(s => handleMessage(msg(s), ctx)));
  ctx.kv.store.set("activity:0", { at: ctx.now, rows: [["<b>GİZLİ</b>", "ok"], ["constructor", "ok"], null] });
  await handleMessage(msg("/islemler"), ctx);
  const text = ctx.sent.pop();
  assert.equal(text.match(/Tamamlandı/g).length, 2);
  assert.doesNotMatch(text, /GİZLİ|function/);
});

test("sameKey: aynı anahtar eşleşir, farklısı eşleşmez", async () => {
  assert.equal(await sameKey("gizli-anahtar", "gizli-anahtar"), true);
  assert.equal(await sameKey("gizli-anahtar", "gizli-anahtaR"), false);
  assert.equal(await sameKey("kisa", "cok-daha-uzun-anahtar"), false);
});

test("sameKey: boş ya da metin olmayan değer hiç eşleşmez", async () => {
  assert.equal(await sameKey("", ""), false);
  assert.equal(await sameKey("", "anahtar"), false);
  assert.equal(await sameKey("anahtar", ""), false);
  assert.equal(await sameKey(null, null), false);
  assert.equal(await sameKey(undefined, "anahtar"), false);
  assert.equal(await sameKey("anahtar", null), false);
  assert.equal(await sameKey(123, 123), false);
});

// İnceleme düzeltmesi: yardım Telegram'ın 4096 sınırına sığan parçalar halinde gider, hiçbir komut kaybolmaz
test("yardım: parçalar 4000 karakterin altında, birleşince bütün metin, etiketler parça içinde kapanır", () => {
  assert.ok(HELP_PARTS.length >= 2);
  assert.equal(HELP_PARTS.join("\n\n"), HELP);
  for (const p of HELP_PARTS) {
    assert.ok(p.length < 4000, String(p.length));
    for (const tag of ["b", "i", "code"]) assert.equal((p.match(new RegExp(`<${tag}>`, "g")) ?? []).length, (p.match(new RegExp(`</${tag}>`, "g")) ?? []).length, tag);
  }
});

test("yardım: /yardim Telegram'a da panele de her parçayı ayrı mesaj olarak gönderir", async () => {
  const sent = [];
  await handleMessage({ chat: { id: 1 }, text: "/yardim" }, { chatId: 1, kv: { get: async () => null, put: async () => {}, delete: async () => {} }, now: Date.now(), send: async (t) => { sent.push(t); return true; } });
  assert.deepEqual(sent, HELP_PARTS);
  assert.match(sent.at(-1), /\/sil 2 — /);
  assert.match(sent.join("\n"), /\/cikis — .*\n[\s\S]*\/otobus 7548 — /);
});

test("hatırlatma: aynı saate aynı metin ikinci kez kurulmaz (harf ve boşluk farkı yok sayılır), ek KV okuması yok", async () => {
  const ctx = fakeCtx();
  const calls = { get: 0, list: 0 }, kv = ctx.kv, get = kv.get.bind(kv), list = kv.list.bind(kv);
  kv.get = async (k) => { calls.get++; return get(k); };
  kv.list = async (o) => { calls.list++; return list(o); };
  await handleMessage(msg("/hatirlat 15:00 Kütüphane kitabı"), ctx);
  const one = { ...calls };
  await handleMessage(msg("/hatirlat 15:00   kütüphane   KİTABI "), ctx);
  assert.match(ctx.sent.pop(), /Cuma 13\.11 15:00<\/b> için bu hatırlatma zaten kurulu:\nkütüphane   KİTABI/);
  assert.deepEqual(calls, { get: one.get * 2, list: one.list * 2 }, "ikinci komut ilkiyle aynı okumayı yapar");
  assert.equal(reminderMetadata(ctx).length, 1);
  // Farklı saat ya da metin ayrı kurulur
  await handleMessage(msg("/hatirlat 15:30 kütüphane kitabı"), ctx);
  await handleMessage(msg("/hatirlat 15:00 kütüphane kitapları"), ctx);
  assert.equal(reminderMetadata(ctx).length, 3);
  ctx.sent.length = 0;
  assert.equal(await sendDueReminders({ ...ctx, now: trToMs(2026, 11, 13, 15, 45) }), 3, "15:00'te kütüphane kitabı bir kez gider");
  assert.equal(ctx.sent.filter((t) => /Kütüphane kitabı/.test(t)).length, 1);
});

test("hatırlatma: 10 dakikadan fazla geciken mesaj kurulduğu saati, gün değiştiyse tarihi söyler; zamanında giden aynı kalır", async () => {
  const at = trToMs(2026, 11, 13, 14, 0);
  const send = async (now) => {
    const ctx = fakeCtx(trToMs(2026, 11, 13, 9, 0));
    await handleMessage(msg("/hatirlat 14:00 toplantı"), ctx);
    ctx.sent.length = 0;
    assert.equal(await sendDueReminders({ ...ctx, now }), 1);
    return ctx.sent[0];
  };
  assert.equal(await send(at + 2 * 60000), "⏰ <b>Hatırlatma</b>\ntoplantı", "zamanında: eski metin");
  assert.equal(await send(at + 10 * 60000), "⏰ <b>Hatırlatma</b>\ntoplantı", "tam 10 dakika gecikme sayılmaz");
  assert.equal(await send(at + 11 * 60000), "⏰ <b>Hatırlatma</b> (14:00 içindi, gecikti)\ntoplantı");
  assert.equal(await send(at + 2 * 3600000), "⏰ <b>Hatırlatma</b> (14:00 içindi, gecikti)\ntoplantı");
  assert.equal(await send(trToMs(2026, 11, 14, 0, 30)), "⏰ <b>Hatırlatma</b> (Cuma 13.11 14:00 içindi, gecikti)\ntoplantı", "gece yarısından sonra tarih");
});

test("bekleyen ödevler: 14 günden eski teslim edilmemişler sayılır, sınır günü listede kalır, teslim edilen sayılmaz", () => {
  const c = [{ id: 1, course_code: "EE201" }];
  const ago = (days, extra = {}) => asg(`Lab ${days}`, new Date(NOW - days * 86400000).toISOString(), { submission: { missing: true }, ...extra });
  const run = (list, missing = 0) => formatPending(c, new Map([[1, list]]), NOW, missing);
  const note = (n) => `⚠️ 14 günden eski ${n} gecikmiş ödev listelenmedi · Canvas'ta bak.`;
  assert.equal(run([ago(20)]), "Önümüzdeki 30 günde teslim görünmüyor.\n" + note(1), "yalnız eski gecikme: ✅ yok");
  const edge = run([ago(14), ago(14.01), ago(30)]);
  assert.match(edge, /Gecikenler[^]*Lab 14<\/a>/, "tam 14 gün listede");
  assert.doesNotMatch(edge, /Lab 14\.01|Lab 30/);
  assert.ok(edge.endsWith("\n\n" + note(2)));
  // Teslim edilen, notlanan ya da internetten teslimi olmayan eski ödev sayılmaz
  const quiet = run([ago(20, { submission: { submitted_at: "2026-10-20T10:00:00Z" } }), ago(25, { submission: { workflow_state: "graded", score: 5 } }),
    asg("Kağıt", new Date(NOW - 20 * 86400000).toISOString(), { submission_types: ["on_paper"] })]);
  assert.equal(quiet, "✅ Bekleyen ödev yok. Önümüzdeki 30 günde teslim görünmüyor.");
  assert.equal(run([ago(20)], 1), "Okunabilen kayıtlarda bekleyen ödev görünmüyor.\n" + note(1));
  assert.equal(run([], 1), "Okunabilen kayıtlarda bekleyen ödev görünmüyor.");
});

test("/yemek: yüklü menünün son gününden sonrası 'henüz gelmedi', aralıktaki boş gün ve boş menü eski mesaj; ek okuma yok", async () => {
  const menu = { days: { "2026-12-21": { "Çorba": "Mercimek" }, "2026-12-22": ["Ezogelin", "Pilav <sade>"], "2026-12-24": [], "2026-12-28": { "Çorba": "" } } };
  let reads = 0;
  const ask = async (text, m = menu) => {
    const ctx = { ...fakeCtx(trToMs(2026, 12, 22, 9)), fetchMenu: async () => { reads++; return m; } };
    ctx.kv.get = async () => { throw new Error("KV okunmamalı"); };
    await handleMessage(msg(text), ctx);
    return ctx.sent.pop();
  };
  const none = (d) => `🍽 <b>${d}</b>\n\nBu gün için menü bilgisi yok.`;
  // Menüsü olan gün aynen
  assert.equal(await ask("/yemek"), "🍽 <b>Salı, 22.12.2026</b>\n\n• Ezogelin\n• Pilav &lt;sade&gt;");
  // Aralıktaki menüsüz günler (anahtarı olmayan 23.12 ve boş liste 24.12, hafta sonu 26.12): eski mesaj
  assert.equal(await ask("/yemek yarın"), none("Çarşamba, 23.12.2026"));
  assert.equal(await ask("/yemek 24.12"), none("Perşembe, 24.12.2026"));
  assert.equal(await ask("/yemek cumartesi"), none("Cumartesi, 26.12.2026"));
  // Son kayıtlı gün (28.12, içi boş) aralığın içinde; sonrası henüz gelmedi
  assert.equal(await ask("/yemek 28.12"), none("Pazartesi, 28.12.2026"));
  assert.equal(await ask("/yemek 29.12"), "🍽 <b>Salı, 29.12.2026</b>\n\nMenü şimdilik 28.12 tarihine kadar yüklü; bu gün için henüz gelmedi.");
  assert.equal(await ask("/yemek 31.12"), "🍽 <b>Perşembe, 31.12.2026</b>\n\nMenü şimdilik 28.12 tarihine kadar yüklü; bu gün için henüz gelmedi.");
  // Tamamen boş menü: eski mesaj
  assert.equal(await ask("/yemek 29.12", { days: {} }), none("Salı, 29.12.2026"));
  assert.equal(await ask("/yemek 29.12", {}), none("Salı, 29.12.2026"));
  assert.equal(reads, 9, "her yanıtta tek menü okuması");
});

test("/dersler: bugünün biten dersleri 'bitti' diye işaretlenir; devam eden, yaklaşan ve başka gün aynen", async () => {
  const schedule = parseSchedule("Salı 09:00-10:45 EE201 B101\nSalı 13:00-14:45 MATH101 A12 lab\nSalı 16:00-16:45 FIZ102\nÇarşamba 09:00-09:45 KIM101 C1");
  const ask = async (text, h, m) => {
    const ctx = { ...fakeCtx(trToMs(2026, 12, 22, h, m)), schedule };
    await handleMessage(msg(text), ctx);
    return ctx.sent.pop();
  };
  const day = (a, b, c) => ["📚 <b>Salı, 22.12.2026</b>", "", `• <b>09:00–10:45</b> EE201 · B101${a}`,
    `• <b>13:00–14:45</b> MATH101 · A12 (lab)${b}`, `• <b>16:00–16:45</b> FIZ102${c}`].join("\n");
  assert.equal(await ask("/dersler", 8, 0), day("", "", ""), "dersten önce");
  assert.equal(await ask("/dersler", 10, 44), day("", "", ""), "devam eden ders, bitişten bir dakika önce");
  assert.equal(await ask("/dersler", 10, 45), day(" · bitti", "", ""), "bitiş saati geldi");
  assert.equal(await ask("/dersler bugün", 13, 30), day(" · bitti", "", ""), "biri bitti, biri sürüyor");
  assert.equal(await ask("/dersler salı", 15, 10), day(" · bitti", " · bitti", ""), "aynı gün adıyla");
  assert.equal(await ask("/dersler", 23, 59), day(" · bitti", " · bitti", " · bitti"));
  // Başka gün: hiçbir ders işaretlenmez
  assert.equal(await ask("/dersler yarın", 23, 59), "📚 <b>Çarşamba, 23.12.2026</b>\n\n• <b>09:00–09:45</b> KIM101 · C1");
  assert.doesNotMatch(await ask("/dersler 29.12", 23, 59), /bitti/, "gelecek haftanın salısı");
  assert.doesNotMatch(await ask("/dersler dün", 10, 0), /bitti/);
});

test("yıl dönümü: yıl yazılmayan tarih Aralık'ta gelecek Ocak'a, Ocak'ta geçen Aralık'a; açık yıl ve diğer aylar aynen", async () => {
  const dec = trToMs(2026, 12, 22, 10), jan = trToMs(2027, 1, 2, 10), nov = trToMs(2026, 11, 20, 10), feb = trToMs(2027, 2, 3, 10);
  const key = (ms) => (ms == null ? ms : dateKey(ms));
  assert.equal(key(parseDay("05.01", dec)), "2027-01-05");
  assert.equal(key(parseDay("30.12", jan)), "2026-12-30");
  assert.equal(key(parseDay("20.12", dec)), "2026-12-20", "Aralık içi aynı yıl");
  assert.equal(key(parseDay("05.01", jan)), "2027-01-05", "Ocak içi aynı yıl");
  assert.equal(key(parseDay("05.01.2026", dec)), "2026-01-05", "açık yıl");
  assert.equal(key(parseDay("30.12.2027", jan)), "2027-12-30", "açık yıl");
  assert.equal(key(parseDay("05.01", nov)), "2026-01-05", "Kasım'da eskisi gibi");
  assert.equal(key(parseDay("30.12", feb)), "2027-12-30", "Şubat'ta eskisi gibi");
  assert.equal(key(parseDay("15.11", dec)), "2026-11-15");

  // Menü: iki yön
  const menu = { days: { "2026-01-05": ["Eski"], "2027-01-05": ["Yeni yıl çorbası"], "2026-12-30": ["Aralık pilavı"], "2027-12-30": ["Gelecek"] } };
  const yemek = async (text, now) => {
    const ctx = { ...fakeCtx(now), fetchMenu: async () => menu };
    await handleMessage(msg(text), ctx);
    return ctx.sent.pop();
  };
  assert.equal(await yemek("/yemek 05.01", dec), "🍽 <b>Salı, 05.01.2027</b>\n\n• Yeni yıl çorbası");
  assert.equal(await yemek("/yemek 30.12", jan), "🍽 <b>Çarşamba, 30.12.2026</b>\n\n• Aralık pilavı");
  assert.equal(await yemek("/yemek 05.01.2026", dec), "🍽 <b>Pazartesi, 05.01.2026</b>\n\n• Eski");

  // Geçmiş kayıt: Ocak'ta geçen Aralık'a yazılır, Aralık'ta gelecek Ocak reddedilir (eskiden geçen yılın Ocak'ına yazılıyordu)
  const kv = fakeKv();
  let n = 0;
  const harc = (text, now) => cmdHarcama(text, { kv, now, id: () => `h${n++}` });
  assert.match(await harc("120 yemek 30.12", jan), /^✅/);
  assert.equal(JSON.parse(await kv.get("harcama:2026-12")).items.length, 1);
  assert.equal(await kv.get("harcama:2027-12"), null);
  assert.match(await harc("50 yemek 05.01", dec), /kaydedemem/);
  assert.equal(await kv.get("harcama:2026-01"), null, "geçen yılın Ocak'ına yazılmaz");
  assert.match(await harc("40 yemek 05.01.2026", dec), /^✅/, "açık yıl eskisi gibi");
  assert.equal(JSON.parse(await kv.get("harcama:2026-01")).items.length, 1);

  const schedule = parseSchedule("Çarşamba 09:00-10:45 EE201");
  const devamKv = fakeKv();
  assert.doesNotMatch(await cmdDevamsizlik("EE201 30.12", { kv: devamKv, now: jan, schedule }), /anlayamadım/);
  assert.match(await devamKv.get(DEVAM_KEY), /2026-12-30/);
  assert.doesNotMatch(await devamKv.get(DEVAM_KEY), /2027-12-30/);
  assert.match(await cmdDevamsizlik("EE201 06.01", { kv: fakeKv(), now: dec, schedule }), /anlayamadım ya da ileri bir tarih/);
});

test("geçersiz gün (31.02, artık olmayan yılda 29.02) başka güne kaydırılmaz: menü, geçmiş kayıt ve hatırlatma reddeder", async () => {
  const dec = trToMs(2026, 12, 22, 10);
  // Menü
  const menu = { days: { "2026-03-03": ["Mart çorbası"], "2028-02-29": ["Artık gün"], "2026-12-01": ["Aralık"] } };
  const yemek = async (text, now = dec) => {
    const ctx = { ...fakeCtx(now), fetchMenu: async () => menu };
    await handleMessage(msg(text), ctx);
    return ctx.sent.pop();
  };
  for (const d of ["31.02", "30.02", "31.04", "31.11", "29.02.2027", "31.02.2026"]) {
    assert.match(await yemek(`/yemek ${d}`), /^Günü anlayamadım/, d);
  }
  assert.equal(await yemek("/yemek 29.02.2028"), "🍽 <b>Salı, 29.02.2028</b>\n\n• Artık gün");
  assert.equal(await yemek("/yemek 01.12"), "🍽 <b>Salı, 01.12.2026</b>\n\n• Aralık");

  // Geçmiş kayıt: harcama ve devamsızlık, GG.AA ve ISO
  const kv = fakeKv();
  let n = 0;
  const harc = (text, now = dec) => cmdHarcama(text, { kv, now, id: () => `h${n++}` });
  assert.match(await harc("120 yemek 31.11"), /kaydedemem/);
  assert.match(await harc("120 yemek 2026-11-31"), /kaydedemem/);
  assert.match(await harc("120 yemek 2026-02-29"), /kaydedemem/);
  assert.equal(await kv.get("harcama:2026-12"), null, "01.12'ye kaydırılmadı");
  assert.equal(await kv.get("harcama:2026-03"), null);
  assert.match(await harc("50 yemek 29.02", trToMs(2027, 3, 1, 10)), /kaydedemem/, "2027'de 29 Şubat yok");
  assert.equal(await kv.get("harcama:2027-03"), null);
  assert.match(await harc("50 yemek 29.02", trToMs(2028, 3, 1, 10)), /^✅/, "2028 artık yıl");
  assert.equal(JSON.parse(await kv.get("harcama:2028-02")).items[0].day, "2028-02-29");
  assert.match(await harc("70 yemek 2026-12-05"), /^✅/, "geçerli ISO geçmiş kayıt eskisi gibi");
  assert.match(await harc("80 yemek 2024-02-29"), /^✅/, "geçerli ISO 29 Şubat");
  assert.equal(JSON.parse(await kv.get("harcama:2026-12")).items[0].day, "2026-12-05");

  const schedule = parseSchedule("Pazartesi 09:00-10:45 EE201\nÇarşamba 09:00-10:45 EE201\nSalı 09:00-10:45 EE201");
  const devKv = fakeKv();
  const devam = (text, now = dec) => cmdDevamsizlik(text, { kv: devKv, now, schedule });
  assert.match(await devam("EE201 2026-02-31"), /anlayamadım/);
  assert.match(await devam("EE201 31.11"), /anlayamadım/);
  assert.equal(await devKv.get(DEVAM_KEY), null, "hiçbir gün yazılmadı");
  assert.doesNotMatch(await devam("EE201 2026-12-07"), /anlayamadım/, "geçerli ISO (Pazartesi)");
  assert.match(await devKv.get(DEVAM_KEY), /2026-12-07/);
  assert.doesNotMatch(await devam("EE201 29.02", trToMs(2028, 3, 1, 10)), /anlayamadım/, "2028-02-29 Salı");
  assert.match(await devKv.get(DEVAM_KEY), /2028-02-29/);

  // Hatırlatma
  for (const t of ["31.02 10:00 x", "31.11 10:00 x", "29.02.2027 10:00 x", "29.02 10:00 x", "31.04.2027 09:00 x"]) {
    assert.deepEqual(parseReminder(t, dec), { error: "date", date: t.split(" ")[0] }, t);
  }
  assert.equal(dateKey(parseReminder("29.02.2028 10:00 x", dec).at), "2028-02-29");
  assert.equal(dateKey(parseReminder("29.02 10:00 x", trToMs(2028, 1, 10, 9)).at), "2028-02-29");
  assert.equal(dateKey(parseReminder("05.01 10:00 x", dec).at), "2027-01-05", "geçerli tarih eskisi gibi seneye");
  const ctx = fakeCtx(dec);
  await handleMessage(msg("/hatirlat 31.02 10:00 su iç"), ctx);
  assert.match(ctx.sent.pop(), /Şöyle yazabilirsin/);
  assert.deepEqual([...ctx.kv.store.keys()].filter((k) => k.startsWith("rem:")), [], "hatırlatma kurulmadı");
});

test("ISO tarih: /yemek, /dersler ve /hatirlat YYYY-AA-GG okur; yıl aynen, geçersiz tarih reddedilir, eski biçimler aynı", async () => {
  const dec = trToMs(2026, 12, 22, 10);
  const menu = { days: { "2027-01-05": ["Yeni yıl"], "2026-01-05": ["Eski yıl"], "2028-02-29": ["Artık gün"] } };
  const schedule = parseSchedule("Salı 09:00-10:45 EE201\nPazartesi 13:00-14:45 MATH101");
  const ask = async (text, now = dec) => {
    const ctx = { ...fakeCtx(now), fetchMenu: async () => menu, schedule };
    await handleMessage(msg(text), ctx);
    return { reply: ctx.sent.pop(), ctx };
  };
  const say = async (text, now) => (await ask(text, now)).reply;
  // Menü: açık yıl aynen (Aralık'ta 2026-01-05 geçen yıl kalır), ISO ve GG.AA.YYYY aynı sonucu verir
  assert.equal(await say("/yemek 2027-01-05"), "🍽 <b>Salı, 05.01.2027</b>\n\n• Yeni yıl");
  assert.equal(await say("/yemek 2026-01-05"), "🍽 <b>Pazartesi, 05.01.2026</b>\n\n• Eski yıl");
  assert.equal(await say("/yemek 2028-02-29"), await say("/yemek 29.02.2028"));
  assert.equal(await say("/yemek 05.01"), "🍽 <b>Salı, 05.01.2027</b>\n\n• Yeni yıl", "eski biçim ve yıl dönümü aynen");
  for (const d of ["2027-02-29", "2026-11-31", "2026-13-05", "2026-00-10", "2026-1-5", "2026-01-05x"]) {
    assert.match(await say(`/yemek ${d}`), /^Günü anlayamadım/, d);
  }
  // Dersler
  assert.equal(await say("/dersler 2027-01-05"), "📚 <b>Salı, 05.01.2027</b>\n\n• <b>09:00–10:45</b> EE201");
  assert.equal(await say("/dersler 2026-01-05"), "📚 <b>Pazartesi, 05.01.2026</b>\n\n• <b>13:00–14:45</b> MATH101");
  assert.match(await say("/dersler 2026-02-30"), /^Günü anlayamadım/);
  assert.equal(await say("/dersler yarın"), "📚 <b>Çarşamba, 23.12.2026</b>\n\nBu gün ders yok.");
  // Hatırlatma
  assert.equal(dateKey(parseReminder("2027-01-05 10:00 x", dec).at), "2027-01-05");
  assert.equal(fmtDateTime(parseReminder("2027-01-05 10:00 x", dec).at), fmtDateTime(parseReminder("05.01.2027 10:00 x", dec).at));
  assert.deepEqual(parseReminder("2026-01-05 10:00 x", dec), { error: "past" }, "açık yıl seneye taşınmaz");
  assert.deepEqual(parseReminder("2026-12-22 09:00 x", dec), { error: "past" });
  assert.equal(parseReminder("2026-12-22 10:30 su iç", dec).text, "su iç");
  for (const t of ["2027-02-29 10:00 x", "2027-04-31 10:00 x", "2027-13-01 10:00 x"]) {
    assert.deepEqual(parseReminder(t, dec), { error: "date", date: t.split(" ")[0] }, t);
  }
  assert.deepEqual(parseReminder("2027-01-05 24:00 x", dec), { error: "format" }, "saat hatası");
  assert.equal(dateKey(parseReminder("2028-02-29 08:15 x", dec).at), "2028-02-29");
  const { reply, ctx } = await ask("/hatirlat 2027-01-05 10:00 kayıt yenile");
  assert.equal(reply, "✅ Tamam, <b>Salı 05.01.2027 10:00</b> için hatırlatacağım:\nkayıt yenile");
  assert.equal([...ctx.kv.store.keys()].filter((k) => k.startsWith("rem:")).length, 1);
  assert.match(await say("/hatirlat 2027-02-30 10:00 x"), /Şöyle yazabilirsin/);
  assert.match(await say("/hatirlat 2026-01-05 10:00 x"), /geçmişte kalıyor/);
  // Eski biçimler
  assert.equal(dateKey(parseReminder("05.01 10:00 x", dec).at), "2027-01-05");
  assert.equal(dateKey(parseReminder("yarın 09:30 x", dec).at), "2026-12-23");
  assert.equal(parseReminder("30 dk x", dec).at, dec + 30 * 60000);
});

test("Date.UTC'nin 0–99 yılını 1900'e taşıması: açık yıl değişirse tarih reddedilir; geçerli yıllar ve yıl dönümü aynen", async () => {
  const dec = trToMs(2026, 12, 22, 10), jan = trToMs(2027, 1, 2, 10);
  for (const w of ["05.01.0099", "0099-01-05", "01.01.0000", "0000-01-01", "15.06.0050", "0050-06-15"]) {
    assert.equal(parseDay(w, dec), null, w);
    assert.equal(pastDay(w, dec), null, w);
  }
  for (const t of ["05.01.0099 10:00 x", "0099-01-05 10:00 x", "29.02.0096 10:00 x", "0096-02-29 10:00 x"]) {
    assert.deepEqual(parseReminder(t, dec), { error: "date", date: t.split(" ")[0] }, t);
  }
  // Komutlar: menü, geçmiş kayıt ve hatırlatma 1999'a kaymaz
  const menu = { days: { "1999-01-05": ["1999 menüsü"], "2027-01-05": ["Yeni yıl"] } };
  const ctx = { ...fakeCtx(dec), fetchMenu: async () => menu };
  await handleMessage(msg("/yemek 0099-01-05"), ctx);
  assert.match(ctx.sent.pop(), /^Günü anlayamadım/);
  await handleMessage(msg("/yemek 05.01.0099"), ctx);
  assert.match(ctx.sent.pop(), /^Günü anlayamadım/);
  await handleMessage(msg("/hatirlat 0099-01-05 10:00 x"), ctx);
  assert.match(ctx.sent.pop(), /Şöyle yazabilirsin/);
  const kv = fakeKv();
  assert.match(await cmdHarcama("120 yemek 05.01.0099", { kv, now: dec, id: () => "h" }), /kaydedemem/);
  assert.match(await cmdHarcama("120 yemek 0099-01-05", { kv, now: dec, id: () => "h" }), /kaydedemem/);
  assert.equal(await kv.get("harcama:1999-01"), null);
  // Geçerli açık yıllar ve yıl dönümü kuralı aynen
  assert.equal(dateKey(parseDay("05.01.1999", dec)), "1999-01-05");
  assert.equal(dateKey(parseDay("1999-01-05", dec)), "1999-01-05");
  assert.equal(dateKey(parseDay("05.01.2027", dec)), "2027-01-05");
  assert.equal(dateKey(parseDay("05.01", dec)), "2027-01-05");
  assert.equal(dateKey(parseDay("30.12", jan)), "2026-12-30");
  assert.equal(dateKey(parseReminder("05.01 10:00 x", dec).at), "2027-01-05");
  assert.equal(dateKey(parseReminder("29.02 10:00 x", trToMs(2028, 1, 10, 9)).at), "2028-02-29");
  assert.equal(dateKey(parseReminder("2099-01-05 10:00 x", dec).at), "2099-01-05");
  assert.equal(dateKey(pastDay("2024-02-29", dec)), "2024-02-29");
});

test("/hatirlat: takvimde olmayan gün açıkça söylenir ve tarihli örnek gösterilir; saat hatasında eski mesaj; hatalı girdide kayıt yok", async () => {
  const dec = trToMs(2026, 12, 22, 10);
  const ctx = fakeCtx(dec);
  const ask = async (text) => { await handleMessage(msg(text), ctx); return ctx.sent.pop(); };
  const examples = "Şöyle yazabilirsin:\n<code>/hatirlat 15:00 kütüphane</code>\n<code>/hatirlat yarın 09:30 hocaya mail</code>\n" +
    "<code>/hatirlat 20.11 09:00 kayıt yenile</code>\n<code>/hatirlat 30 dk çay</code>\n\nHepsi için: /yardim";
  for (const d of ["31.02", "29.02.2027", "2027-02-29", "32.01", "15.13", "31/04", "05.01.0099"]) {
    assert.equal(await ask(`/hatirlat ${d} 10:00 su iç`), `<b>${d}</b> takvimde yok.\n` + examples, d);
  }
  // Saat hatası ya da tarihsiz biçim hatası: takvim cümlesi yok, yalnız örnekler
  for (const t of ["20.11 25:00 su iç", "2027-01-05 24:00 x", "31.12 10:61 x", "yarın 24:30 x", "abc", "15:00"]) {
    assert.equal(await ask(`/hatirlat ${t}`), examples, t);
  }
  assert.equal(await ask("/hatirlat 31.02 25:00 x"), "<b>31.02</b> takvimde yok.\n" + examples, "ikisi birden bozuksa önce gün");
  // Geçmiş tarih kendi mesajını korur
  assert.match(await ask("/hatirlat 2026-01-05 10:00 x"), /geçmişte kalıyor/);
  assert.deepEqual([...ctx.kv.store.keys()].filter((k) => k.startsWith("rem:")), [], "hiçbir hatalı girdi kayıt yazmadı");
  // Geçerli tarihli örnek gerçekten kurulur
  assert.match(await ask("/hatirlat 20.11 09:00 kayıt yenile"), /^✅ Tamam, <b>.*20\.11.* 09:00<\/b> için hatırlatacağım:\nkayıt yenile$/);
  assert.equal([...ctx.kv.store.keys()].filter((k) => k.startsWith("rem:")).length, 1);
});

test("hatırlatma: başka yıla düşen tarih onayda, zaten kurulu yanıtında ve listede yılıyla; aynı yıl kısa kalır", async () => {
  const ctx = fakeCtx(trToMs(2026, 12, 31, 23, 0));
  const say = async (text) => { await handleMessage(msg(text), ctx); return ctx.sent.pop(); };
  // Yıl dönümü: aynı yılın son günü kısa, ertesi gün yeni yıl
  assert.match(await say("/hatirlat 23:30 yılbaşı"), /<b>Perşembe 31\.12 23:30<\/b> için hatırlatacağım/);
  assert.match(await say("/hatirlat yarın 09:00 kahvaltı"), /<b>Cuma 01\.01\.2027 09:00<\/b> için hatırlatacağım/);
  assert.match(await say("/hatirlat 60 dk havai fişek"), /<b>Cuma 01\.01\.2027 00:00<\/b> için hatırlatacağım/);
  assert.match(await say("/hatirlat 22.12.2027 09:00 vize kaydı"), /<b>Çarşamba 22\.12\.2027 09:00<\/b>/);
  // Zaten kurulu: aynı biçim, ikinci kayıt yok
  assert.match(await say("/hatirlat 22.12.2027 09:00 Vize  kaydı"), /✅ <b>Çarşamba 22\.12\.2027 09:00<\/b> için bu hatırlatma zaten kurulu/);
  assert.match(await say("/hatirlat 23:30 YILBAŞI"), /✅ <b>Perşembe 31\.12 23:30<\/b> için bu hatırlatma zaten kurulu/);
  assert.equal(reminderMetadata(ctx).length, 4);
  assert.deepEqual((await say("/hatirlatmalar")).split("\n").slice(1, 5), [
    "1. <b>Perşembe 31.12 23:30</b> yılbaşı",
    "2. <b>Cuma 01.01.2027 00:00</b> havai fişek",
    "3. <b>Cuma 01.01.2027 09:00</b> kahvaltı",
    "4. <b>Çarşamba 22.12.2027 09:00</b> vize kaydı",
  ]);
  // Yeni yıla geçince aynı kayıtlar kısa yazılır; yalnız ertesi yıl yılıyla kalır
  ctx.now = trToMs(2027, 1, 1, 0, 30);
  ctx.kv.store.delete([...ctx.kv.store.keys()].find((k) => k.startsWith("rem:")));
  assert.deepEqual((await say("/hatirlatmalar")).split("\n").slice(1, 4), [
    "1. <b>Cuma 01.01 00:00</b> havai fişek",
    "2. <b>Cuma 01.01 09:00</b> kahvaltı",
    "3. <b>Çarşamba 22.12 09:00</b> vize kaydı",
  ]);
});

test("/sil numarayı son görülen listeden çözer: arada gönderilen ya da araya giren kayıt başka hatırlatmayı sildirmez", async () => {
  const t = (h, m) => trToMs(2026, 12, 22, h, m);
  const ctx = fakeCtx(t(14, 50));
  const say = async (text, now) => { ctx.now = now; await handleMessage(msg(text), ctx); return ctx.sent.pop(); };
  const texts = () => reminderMetadata(ctx).map((m) => m.text);
  await say("/hatirlat 15:00 kütüphane", t(14, 50));
  await say("/hatirlat 18:00 ilaç", t(14, 50));
  await say("/hatirlat 20:00 yürüyüş", t(14, 50));
  assert.match(await say("/hatirlatmalar", t(14, 58)), /1\. <b>Salı 22\.12 15:00<\/b> kütüphane\n2\. <b>Salı 22\.12 18:00<\/b> ilaç/);
  // Sıra değişti (1. kayıt gönderildi): 1 artık yok, ilaca dokunulmaz
  assert.equal(await sendDueReminders({ ...ctx, now: t(15, 0) }), 1);
  ctx.sent.length = 0;
  assert.equal(await say("/sil 1", t(15, 1)),
    "1 numaralı hatırlatma listeyi gördüğünden beri gönderildi ya da silindi; hiçbir şeyi silmedim. Güncel liste için: /hatirlatmalar");
  assert.deepEqual(texts(), ["ilaç", "yürüyüş"]);
  // Görülen 2. ve 3. hâlâ duruyor: numaraları kaymadan doğru kaydı siler
  assert.match(await say("/sil 3", t(15, 2)), /Hatırlatmayı sil: Salı 22\.12 20:00 yürüyüş<\/b>/);
  assert.equal(await say("evet", t(15, 2)), "🗑 Silindi: Salı 22.12 20:00 yürüyüş");
  assert.deepEqual(texts(), ["ilaç"]);
  // Araya yeni kayıt girdi (16:00, ilaçtan önce): görülen 2. yine ilaç
  await say("/hatirlat 16:00 kargo", t(15, 3));
  assert.match(await say("/sil 2", t(15, 4)), /Hatırlatmayı sil: Salı 22\.12 18:00 ilaç<\/b>/);
  assert.equal(await say("evet", t(15, 4)), "🗑 Silindi: Salı 22.12 18:00 ilaç");
  assert.deepEqual(texts(), ["kargo"]);
  // Yeni liste: sıra değişmediyse numara bugünkü gibi
  assert.match(await say("/hatirlatmalar", t(15, 5)), /1\. <b>Salı 22\.12 16:00<\/b> kargo/);
  assert.match(await say("/sil 1", t(15, 6)), /Hatırlatmayı sil: Salı 22\.12 16:00 kargo<\/b>/);
  assert.equal(await say("evet", t(15, 6)), "🗑 Silindi: Salı 22.12 16:00 kargo");
  assert.equal(await say("/sil 1", t(15, 7)), "Silinecek hatırlatma yok.");
  // Boş liste görüldükten sonra yeni kayıt: görülmemiş numara silinmez
  await say("/hatirlatmalar", t(15, 8));
  await say("/hatirlat 19:00 ders", t(15, 9));
  assert.equal(await say("/sil 1", t(15, 10)), "Liste değişti. Güncel liste için: /hatirlatmalar");
  assert.deepEqual(texts(), ["ders"]);
  // Görülen sıra bilinmiyorsa (süresi doldu, bozuk, okunamadı) numarayla silinmez, güncel liste istenir
  const ask = "Hangi listeyi gördüğünü bilemiyorum; hiçbir şeyi silmedim. Önce güncel listeye bak: /hatirlatmalar";
  await say("/hatirlat 21:00 kitap", t(15, 11));
  await ctx.kv.delete("hatirlatma:liste");   // KV'de TTL dolunca anahtar yok
  assert.equal(await say("/sil 1", t(15, 12)), ask);
  for (const bad of ["{bozuk", "{}", "[1, 2]", "null"]) {
    await ctx.kv.put("hatirlatma:liste", bad);
    assert.equal(await say("/sil 1", t(15, 13)), ask, bad);
  }
  const get = ctx.kv.get;
  ctx.kv.get = async (k) => { if (k === "hatirlatma:liste") throw new Error("KV"); return get.call(ctx.kv, k); };
  assert.equal(await say("/sil 2", t(15, 14)), ask, "okuma hatası");
  ctx.kv.get = get;
  assert.deepEqual(texts(), ["ders", "kitap"], "hiçbir kayıt silinmedi");
  // Güncel liste görülünce numarayla silme çalışır
  assert.match(await say("/hatirlatmalar", t(15, 15)), /1\. <b>Salı 22\.12 19:00<\/b> ders\n2\. <b>Salı 22\.12 21:00<\/b> kitap/);
  assert.match(await say("/sil 2", t(15, 16)), /Hatırlatmayı sil: Salı 22\.12 21:00 kitap<\/b>/);
  assert.equal(await say("evet", t(15, 16)), "🗑 Silindi: Salı 22.12 21:00 kitap");
  assert.deepEqual(texts(), ["ders"]);
});

test("/hatirlatmalar: sıra kaydedilemezse numarasız gösterir, yeniden açmayı söyler; eski sıra /sil'e kalmaz", async () => {
  const t = (h, m) => trToMs(2026, 12, 22, h, m);
  const ctx = fakeCtx(t(14, 0));
  const say = async (text, now) => { ctx.now = now; await handleMessage(msg(text), ctx); return ctx.sent.pop(); };
  const texts = () => reminderMetadata(ctx).map((m) => m.text);
  await say("/hatirlat 15:00 kütüphane", t(14, 0));
  await say("/hatirlat 2027-01-05 09:00 kayıt", t(14, 0));
  // Normal akış: numaralı liste, sıra kaydedilir
  const numbered = "⏰ <b>Bekleyen hatırlatmalar</b>\n1. <b>Salı 22.12 15:00</b> kütüphane\n2. <b>Salı 05.01.2027 09:00</b> kayıt\n\nSilmek için: <code>/sil 1</code>";
  assert.equal(await say("/hatirlatmalar", t(14, 1)), numbered);
  assert.ok(await ctx.kv.get("hatirlatma:liste"));
  // Yazma hatası: kayıtlar numarasız, eski sıra silinir; /sil numarayla silmez
  const put = ctx.kv.put;
  ctx.kv.put = async (k, ...rest) => { if (k === "hatirlatma:liste") throw new Error("KV"); return put.call(ctx.kv, k, ...rest); };
  assert.equal(await say("/hatirlatmalar", t(14, 2)),
    "⏰ <b>Bekleyen hatırlatmalar</b>\n• <b>Salı 22.12 15:00</b> kütüphane\n• <b>Salı 05.01.2027 09:00</b> kayıt\n\n" +
    "Liste sırasını kaydedemedim. Numarayla silmek için listeyi yeniden aç: /hatirlatmalar");
  assert.equal(await ctx.kv.get("hatirlatma:liste"), null, "eski sıra kalmaz");
  assert.match(await say("/sil 1", t(14, 3)), /hiçbir şeyi silmedim/);
  assert.deepEqual(texts(), ["kütüphane", "kayıt"]);
  // Yazma düzelince numaralı akış döner ve silme çalışır
  ctx.kv.put = put;
  assert.equal(await say("/hatirlatmalar", t(14, 4)), numbered);
  assert.match(await say("/sil 2", t(14, 5)), /Hatırlatmayı sil: Salı 05\.01\.2027 09:00 kayıt<\/b>/);
  assert.equal(await say("evet", t(14, 5)), "🗑 Silindi: Salı 05.01 09:00 kayıt");
  assert.deepEqual(texts(), ["kütüphane"]);
});

test("/sil onay ister: gösterilen kaydı yalnız evet siler; hayır, arada değişen liste ve bekleyen başka onay silmez", async () => {
  const t = (h, m) => trToMs(2026, 12, 22, h, m);
  const ctx = fakeCtx(t(14, 0));
  const say = async (text, now) => { ctx.now = now; await handleMessage(msg(text), ctx); return ctx.sent.pop(); };
  const texts = () => reminderMetadata(ctx).map((m) => m.text);
  for (const r of ["15:00 kütüphane", "18:00 ilaç", "20:00 yürüyüş"]) await say(`/hatirlat ${r}`, t(14, 0));
  await say("/hatirlatmalar", t(14, 1));
  const asked = "Şunu yapayım mı?\n<b>Hatırlatmayı sil: Salı 22.12 18:00 ilaç</b>\n\nOnaylıyorsan <b>evet</b>, vazgeçtiysen <b>hayır</b> yaz.";
  // İptal: hiçbir şey silinmez, onay düşer
  assert.equal(await say("/sil 2", t(14, 2)), asked);
  assert.deepEqual(texts(), ["kütüphane", "ilaç", "yürüyüş"], "soru sırasında silinmez");
  assert.equal(await say("hayır", t(14, 3)), "Tamam, vazgeçtim.");
  assert.equal(await ctx.kv.get(PENDING_KEY), null);
  assert.deepEqual(texts(), ["kütüphane", "ilaç", "yürüyüş"]);
  // Onay: yalnız gösterilen kayıt silinir
  assert.equal(await say("/sil 2", t(14, 4)), asked);
  assert.equal(await say("evet", t(14, 5)), "🗑 Silindi: Salı 22.12 18:00 ilaç");
  assert.deepEqual(texts(), ["kütüphane", "yürüyüş"]);
  // Arada liste değişti: gösterilen kayıt gönderildi; evet başka kayda dokunmaz
  assert.match(await say("/sil 1", t(14, 6)), /Hatırlatmayı sil: Salı 22\.12 15:00 kütüphane/);
  assert.equal(await sendDueReminders({ ...ctx, now: t(15, 0) }), 1);
  ctx.sent.length = 0;
  assert.match(await say("evet", t(15, 1)), /Seçilen hatırlatmalardan biri değişti veya süresi doldu\. Hiçbirini silmedim/);
  assert.deepEqual(texts(), ["yürüyüş"]);
  // Arada araya yeni kayıt girdi: onay yine gösterilen kaydı siler
  assert.match(await say("/sil 3", t(15, 2)), /Hatırlatmayı sil: Salı 22\.12 20:00 yürüyüş/);
  await say("/hatirlat 19:00 kargo", t(15, 3));
  assert.equal(await say("evet", t(15, 4)), "🗑 Silindi: Salı 22.12 20:00 yürüyüş");
  assert.deepEqual(texts(), ["kargo"]);
  // Başka bir onay beklerken: üstüne yazılmaz, silinmez; o soru yanıtlanınca /sil çalışır
  await say("/hatirlatmalar", t(15, 5));
  const other = { command: "tarihler", args: "hatirlat 4", label: "Vize için hatırlatma kur" };
  await ctx.kv.put(PENDING_KEY, JSON.stringify(other));
  assert.equal(await say("/sil 1", t(15, 6)),
    "Yanıtını beklediğim başka bir soru var:\n<b>Vize için hatırlatma kur</b>\nÖnce ona <b>evet</b> ya da <b>hayır</b> yaz. Hatırlatmayı silmedim.");
  assert.deepEqual(JSON.parse(await ctx.kv.get(PENDING_KEY)), other, "bekleyen onay aynen kalır");
  await ctx.kv.put(PENDING_KEY, JSON.stringify({ odeme: { id: 1, ay: "2026-12" } }));   // etiketsiz soru
  assert.match(await say("/sil 1", t(15, 7)), /^Yanıtını beklediğim başka bir soru var:\nÖnce ona/);
  assert.deepEqual(texts(), ["kargo"]);
  await ctx.kv.delete(PENDING_KEY);
  assert.match(await say("/sil 1", t(15, 8)), /Hatırlatmayı sil: Salı 22\.12 19:00 kargo/);
  assert.equal(await say("evet", t(15, 9)), "🗑 Silindi: Salı 22.12 19:00 kargo");
  assert.deepEqual(texts(), []);
});

test("işlem geçmişi: /sil sorusu «Onay istendi», evet «Tamamlandı», gerçek ret «Uygulanmadı»; eski kayıtlar aynı", async () => {
  const t = (h, m) => trToMs(2026, 12, 22, h, m);
  const ctx = fakeCtx(t(14, 0));
  const say = async (text, now) => { ctx.now = now; await handleMessage(msg(text), ctx); return ctx.sent.pop(); };
  // Yeni akıştan önce yazılmış kayıtlar (eski "rejected" ve "ok") olduğu gibi gösterilir
  await ctx.kv.put("activity:9999", "1", { metadata: { at: t(13, 0), rows: [["unremind", "rejected"], ["unremind", "ok"]] } });
  await say("/hatirlat 18:00 ilaç", t(14, 0));
  await say("/hatirlat 20:00 yürüyüş", t(14, 0));
  await say("/sil 1", t(14, 1));                    // liste görülmedi: gerçek ret
  await say("/hatirlatmalar", t(14, 2));
  await say("/sil 1", t(14, 3));                    // soru
  await say("hayır", t(14, 4));                     // vazgeçme: kayıt yazmaz
  await say("/sil 2", t(14, 5));                    // soru
  await say("evet", t(14, 6));                      // silindi
  await ctx.kv.put(PENDING_KEY, JSON.stringify({ odeme: { id: 1, ay: "2026-12" } }));
  await say("/sil 1", t(14, 7));                    // başka soru bekliyor: gerçek ret
  await ctx.kv.delete(PENDING_KEY);
  const rows = (text) => [...text.matchAll(/(\d\d:\d\d) · (.+)\n(.+)/g)].map((m) => `${m[1]} ${m[2]} ${m[3]}`);
  assert.deepEqual(rows(await say("/islemler", t(14, 8))), [
    "14:07 Hatırlatma silme ⛔ Uygulanmadı",
    "14:06 Hatırlatma silme ✅ Tamamlandı",
    "14:05 Hatırlatma silme ❔ Onay istendi",
    "14:03 Hatırlatma silme ❔ Onay istendi",
    "14:01 Hatırlatma silme ⛔ Uygulanmadı",
    "14:00 Hatırlatma kurma ✅ Tamamlandı",
    "14:00 Hatırlatma kurma ✅ Tamamlandı",
    "13:00 Hatırlatma silme ⛔ Uygulanmadı",
    "13:00 Hatırlatma silme ✅ Tamamlandı",
  ]);
  // Onay sorusu sorun sayılmaz; gerçek retler sayılır
  const problems = rows(await say("/islemler hata", t(14, 9)));
  assert.deepEqual(problems, ["14:07 Hatırlatma silme ⛔ Uygulanmadı", "14:01 Hatırlatma silme ⛔ Uygulanmadı", "13:00 Hatırlatma silme ⛔ Uygulanmadı"]);
  assert.deepEqual(reminderMetadata(ctx).map((m) => m.text), ["ilaç"]);
});
