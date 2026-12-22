import { handleMessage, sendDueReminders } from "../src/index.js";
import { muted, muteRequest, muteToday } from "../src/rehber.js";
import { sendFollowups } from "../src/takip.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  INISIYATIF_KEY, THINK_SCHEMA, cmdInisiyatif, currentSlot, gather, loadThinking, parseThought, snapshot, think, thinkPrompt,
} from "../src/inisiyatif.js";
import { TAKIP_KEY } from "../src/takip.js";
import { worldReader } from "../src/dunya.js";
import { STATE_KEY } from "../src/fitness.js";
import { AKLIMDA_KEY } from "../src/aklimda.js";
import { HISTORY_KEY, PERSONA_KEY, toSteps } from "../src/brain.js";
import { parseForecast } from "../src/hava.js";
import { parseSchedule, trToMs } from "../src/logic.js";

const two = (n) => String(n).padStart(2, "0");
const at = (d, hh, mm = 0) => trToMs(2026, 12, d, hh, mm);   // 05.12.2026 cumartesi
const SCHEDULE = parseSchedule([
  "Cumartesi 10:00-11:45 EE452 F0C04",
  "Cumartesi 15:00-16:45 EE4005 EECAPSLAB",
  "Pazar 08:00-09:45 PHYS101 B101",
].join("\n"));

function raw(edit = () => {}) {
  const rows = new Map();
  for (const day of ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"]) {
    for (let h = 0; h < 24; h += 1) {
      rows.set(`${day}T${two(h)}:00`, { temperature_2m: 3, apparent_temperature: 0, precipitation: 0, snowfall: 0, weather_code: 2, wind_gusts_10m: 15 });
    }
  }
  edit((day, from, to, values) => { for (let h = from; h <= to; h += 1) Object.assign(rows.get(`${day}T${two(h)}:00`), values); });
  const hourly = { time: [...rows.keys()] };
  for (const name of Object.keys(rows.values().next().value)) hourly[name] = [...rows.values()].map((r) => r[name]);
  return { current: { temperature_2m: 2, apparent_temperature: 0, weather_code: 2 }, hourly };
}
const SNOWY = raw((set) => set("2026-12-06", 6, 8, { snowfall: 0.5, precipitation: 0.4, weather_code: 73, temperature_2m: -2 }));

const HOMEWORK = [
  { due: at(5, 23, 59), overdue: false, course: "EE452", name: "Lab 3" },
  { due: at(20, 17), overdue: false, course: "EE4005", name: "Final raporu" },   // 7 günden uzak: yazılmaz
  { due: at(3, 23, 59), overdue: true, course: "MATH101", name: "HW 4" },
];

test("inisiyatif: düşünme turları", () => {
  assert.equal(currentSlot(at(5, 9, 0)), null);
  assert.equal(currentSlot(at(5, 10, 30)), "2026-12-05 10:30");
  assert.equal(currentSlot(at(5, 11, 58)), "2026-12-05 10:30");
  assert.equal(currentSlot(at(5, 12, 0)), null);
  assert.equal(currentSlot(at(5, 14, 2)), "2026-12-05 14:00");
  assert.equal(currentSlot(at(5, 23, 20)), "2026-12-05 22:00");
});

test("inisiyatif: yapay zekâya giden durum özeti", () => {
  const d = {
    now: at(5, 14, 2), schedule: SCHEDULE, homework: HOMEWORK,
    reminders: [{ at: at(5, 21), text: "annemi ara" }, { at: at(9, 9), text: "uzak" }],
    notes: [{ kind: "tarih", day: "2026-12-09", text: "EE452 vize sınavı: 09.12 10:00. Kaynak: mail" }, { kind: "not", text: "dolap 45" }],
    aklimda: [{ text: "Kitabı iade et", at: at(1, 12) }],
    followups: [{ q: "Hocaya mail atabildin mi?", at: at(6, 19) }],
    fitness: [{ startMs: at(6, 10) }],
    weather: parseForecast(SNOWY),
    history: [{ u: "yarın hocaya mail atacağım", a: "Kolay gelsin." }],
    log: [{ at: at(5, 10, 32), said: true, text: "Bu akşam Lab 3 için vaktin dar." }, { at: at(4, 18, 2), said: true, text: "dünkü" }],
  };
  assert.equal(snapshot(d), [
    "Şu an: Cumartesi 05.12.2026 14:02",
    "Bugünkü dersler: 10:00–11:45 EE452 (F0C04) [bitti], 15:00–16:45 EE4005 (EECAPSLAB)",
    "Yarın: 08:00–09:45 PHYS101 (B101)",
    "Teslimi bekleyen ödevler (7 gün): EE452 Lab 3 — bugün 23:59",
    "Geciken ödevler: MATH101 HW 4 — 2 gün önce",
    "Hatırlatmalar (48 saat): bugün 21:00 annemi ara",
    "Mail ve duyurulardan bulunan tarihler (14 gün): EE452 vize sınavı: 09.12 10:00",
    "Fitness randevuları: yarın 10:00",
    "Aklımda (saatsiz yapılacaklar): Kitabı iade et (4 gündür)",
    "Kullanıcının söylediği planlar (Jarvis akşam soracak): Hocaya mail atabildin mi? (yarın 19:00)",
    "Hava (Kayseri): bugün kalan 3°C / 3°C, parçalı bulutlu; yarın -2°C / 3°C, parçalı bulutlu; 06:00–09:00 arası kar; uyarılar: ❄️ Kar: 06:00–09:00 arası, toplam ~1,5 cm",
    "Son konuşma: Kullanıcı: yarın hocaya mail atacağım / Jarvis: Kolay gelsin.",
    "Bugün kendiliğinden söylediklerin: 10:32 \"Bu akşam Lab 3 için vaktin dar.\"",
  ].join("\n"));
  const empty = snapshot({ now: at(7, 10, 32), schedule: {}, homework: [], reminders: [], notes: [], aklimda: [], followups: [], fitness: [], weather: null, history: [], log: [] });
  assert.equal(empty, "Şu an: Pazartesi 07.12.2026 10:32\nBugünkü dersler: yok\nTeslimi bekleyen ödevler (7 gün): yok\nHatırlatmalar (48 saat): yok\nBugün kendiliğinden söylediklerin: yok");
});

test("inisiyatif: modelin kararı okunur; bağlantı atılır, boş mesaj susmaktır", () => {
  assert.deepEqual(parseThought({ soyle: "evet", mesaj: "Yarın sınavın var. Bak: https://kotu.example/x", neden: "sınav" }),
    { speak: true, text: "Yarın sınavın var. Bak:", why: "sınav" });
  assert.deepEqual(parseThought('{"soyle":"hayir","mesaj":"","neden":"Her şey yolunda."}'), { speak: false, text: "", why: "Her şey yolunda." });
  assert.equal(parseThought({ soyle: "evet", mesaj: "  " }).speak, false);
  assert.equal(parseThought("bozuk").speak, false);
  assert.match(thinkPrompt(true), /Kendi görüşlerin var/);
  assert.doesNotMatch(thinkPrompt(false), /Kendi görüşlerin var/);
  assert.deepEqual(THINK_SCHEMA.required, ["soyle", "mesaj", "neden", "konu"]);
});

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}

// answers: yapay zekânın sırayla vereceği kararlar (nesne ya da fırlatılacak Error)
function thinkCtx(now, answers = [], { kv = fakeKv(), quota = null } = {}) {
  const sent = [], asked = [];
  return {
    now, kv, sent, asked, schedule: SCHEDULE,
    send: async (t) => { sent.push(t); return true; },
    ai: {
      chat: async (messages, options) => {
        asked.push({ messages, options });
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return next;
      },
    },
    quota: async () => quota,
    homework: async () => HOMEWORK,
    reminders: { pending: async () => [{ at: at(5, 21), text: "annemi ara" }] },
    webFetch: async () => ({ ok: true, status: 200, json: async () => SNOWY }),
  };
}
const SPEAK = { soyle: "evet", mesaj: "Lab 3 bu gece 23:59'da bitiyor ve 15:00-16:45 dersin var; 17:00'ye çalışma hatırlatması kurayım mı?", neden: "Teslim ile ders aynı gün." };

test("inisiyatif: turda bir kez düşünür, söylemeye değerse yazar ve konuşmaya ekler", async () => {
  const c = thinkCtx(at(5, 14, 2), [SPEAK]);
  const remembered = [];
  const t = await think(c, async (text) => { remembered.push(text); });
  assert.equal(t.speak, true);
  assert.deepEqual(c.sent, ["💭 Lab 3 bu gece 23:59'da bitiyor ve 15:00-16:45 dersin var; 17:00'ye çalışma hatırlatması kurayım mı?"]);
  assert.deepEqual(remembered, [SPEAK.mesaj]);
  assert.equal(c.asked[0].options.schema, THINK_SCHEMA);
  assert.equal(c.asked[0].options.maxTokens, 350);
  assert.match(c.asked[0].messages[1].content, /Teslimi bekleyen ödevler \(7 gün\): EE452 Lab 3 — bugün 23:59/);
  assert.match(c.asked[0].messages[1].content, /Hatırlatmalar \(48 saat\): bugün 21:00 annemi ara/);
  assert.match(c.asked[0].messages[0].content, /Kendi görüşlerin var/);   // kişilik varsayılan açık
  const s = await loadThinking(c.kv);
  assert.equal(s.slot, "2026-12-05 14:00");
  assert.deepEqual(s.log.map((x) => [x.said, x.why]), [[true, "Teslim ile ders aynı gün."]]);

  // Aynı turda yeniden düşünmez
  assert.equal(await think({ ...c, now: at(5, 14, 4) }), null);
  assert.equal(c.asked.length, 1);
  // Sonraki turda aynı sözü tekrar etmez
  const again = thinkCtx(at(5, 18, 2), [SPEAK], { kv: c.kv });
  const t2 = await think(again);
  assert.equal(t2.speak, false);
  assert.equal(again.sent.length, 0);
  assert.match((await loadThinking(c.kv)).log.at(-1).why, /^Aynısını bugün zaten söylemiştim/);
  assert.match(again.asked[0].messages[1].content, /Bugün kendiliğinden söylediklerin: 14:02 "Lab 3 bu gece/);
});

test("inisiyatif: söyleyecek bir şey yoksa susar, nedenini kaydeder", async () => {
  const c = thinkCtx(at(5, 10, 32), [{ soyle: "hayir", mesaj: "", neden: "Bugün sakin, sabah özeti yeterli." }]);
  const t = await think(c);
  assert.equal(t.speak, false);
  assert.equal(c.sent.length, 0);
  assert.equal((await loadThinking(c.kv)).log[0].why, "Bugün sakin, sabah özeti yeterli.");
});

test("inisiyatif: tur dışında, sessiz saatte, durak taraması dakikasında, kapalıyken ya da kota azken düşünmez", async () => {
  for (const now of [at(5, 9, 2), at(5, 14, 0), at(6, 3, 2)]) {
    const c = thinkCtx(now, [SPEAK]);
    assert.equal(await think(c), null);
    assert.equal(c.asked.length, 0);
  }
  const off = thinkCtx(at(5, 14, 2), [SPEAK], { kv: fakeKv({ [INISIYATIF_KEY]: JSON.stringify({ off: true }) }) });
  assert.equal(await think(off), null);
  assert.equal(off.asked.length, 0);

  const low = thinkCtx(at(5, 14, 2), [SPEAK], { quota: { day: "2026-12-05", n: 7200, calls: 60 } });
  assert.equal(await think(low), null);
  assert.equal(low.asked.length, 0);
  const s = await loadThinking(low.kv);
  assert.equal(s.slot, "2026-12-05 14:00");
  assert.match(s.log[0].why, /kotası azaldı/);
  // Dünkü sayaç bugünü etkilemez
  const fresh = thinkCtx(at(5, 14, 2), [SPEAK], { quota: { day: "2026-12-04", n: 9900 } });
  assert.equal((await think(fresh)).speak, true);
  // Kota bitti: düşünmez
  const full = thinkCtx(at(5, 14, 2), [SPEAK], { quota: { day: "2026-12-05", n: 100, full: true } });
  assert.equal(await think(full), null);
});

test("inisiyatif: yapay zekâ cevap vermezse aynı turda yeniden denemez", async () => {
  const c = thinkCtx(at(5, 14, 2), [new Error("3040"), new Error("3040")]);
  await assert.rejects(think(c), /3040/);
  assert.equal((await loadThinking(c.kv)).slot, "2026-12-05 14:00");
  assert.equal(await think({ ...c, now: at(5, 14, 6) }), null);
  assert.equal(c.asked.length, 2);   // ilk deneme kalıplı, ikincisi kalıpsız (askJson); sonra yeniden sorulmaz
});

test("inisiyatif: okunamayan kaynak boş sayılır, düşünme sürer", async () => {
  const c = thinkCtx(at(5, 14, 2), [{ soyle: "hayir", mesaj: "", neden: "-" }],
    { kv: fakeKv({ [AKLIMDA_KEY]: "bozuk", [TAKIP_KEY]: JSON.stringify({ items: [{ q: "Hocaya mail atabildin mi?", at: at(5, 19) }] }), [HISTORY_KEY]: "bozuk", [PERSONA_KEY]: "kapali" }) });
  c.homework = async () => { throw new Error("canvas yok"); };
  c.webFetch = async () => { throw new Error("ağ yok"); };
  await think(c);
  const content = c.asked[0].messages[1].content;
  assert.match(content, /Teslimi bekleyen ödevler \(7 gün\): yok/);
  assert.match(content, /Kullanıcının söylediği planlar \(Jarvis akşam soracak\): Hocaya mail atabildin mi\? \(bugün 19:00\)/);
  assert.doesNotMatch(content, /Hava/);
  assert.doesNotMatch(c.asked[0].messages[0].content, /Kendi görüşlerin var/);   // kişilik kapalı
});

test("inisiyatif: /inisiyatif durum ve son düşünceler, kapat, aç, şimdi", async () => {
  const c = thinkCtx(at(5, 16, 0), [SPEAK, { soyle: "hayir", mesaj: "", neden: "Söylenecek yeni bir şey yok." }, new Error("yok"), new Error("yok")]);
  assert.match(await cmdInisiyatif("", c), /^💭 <b>İnisiyatif açık<\/b>: her gün 10:30, 14:00, 18:00, 22:00'de/);
  assert.equal(await cmdInisiyatif("şimdi", c), `💭 ${SPEAK.mesaj}`);
  assert.equal(c.sent.length, 0);   // komutun cevabı olarak döner, ayrıca gönderilmez
  assert.equal(await cmdInisiyatif("simdi", { ...c, now: at(5, 16, 5) }), "🤫 Şu an söylemeye değer bir şey görmüyorum. <i>(Söylenecek yeni bir şey yok.)</i>");
  assert.match(await cmdInisiyatif("simdi", c), /düşünemedim/);
  const status = await cmdInisiyatif("", c);
  assert.match(status, /<b>Son düşüncelerim<\/b>\n• <b>Cumartesi 16:05<\/b> sustum: <i>Söylenecek yeni bir şey yok\.<\/i>\n• <b>Cumartesi 16:00<\/b> yazdım: Lab 3/);
  assert.match(await cmdInisiyatif("kapat", c), /kendiliğimden yazmayacağım/);
  assert.equal((await loadThinking(c.kv)).off, true);
  assert.match(await cmdInisiyatif("", c), /İnisiyatif kapalı/);
  assert.match(await cmdInisiyatif("aç", c), /İnisiyatif açık/);
  assert.equal((await loadThinking(c.kv)).off, false);
  assert.match(await cmdInisiyatif("simdi", { ...c, ai: null }), /Yapay zekâ bağlı değil/);
  assert.deepEqual(toSteps([{ ad: "inisiyatif", metin: "simdi" }, { ad: "inisiyatif", metin: "açık mı" }, { ad: "inisiyatif", metin: "kapat" }], at(5, 10))
    .map((s) => [s.command, s.args]), [["inisiyatif", "simdi"], ["inisiyatif", ""], ["inisiyatif", "kapat"]]);
});

for (const failure of ["ret", "bağlantı"]) {
  test("inisiyatif: gönderim doğrulanamadığında sonraki tur engellenmez — " + failure, async () => {
    const c = thinkCtx(at(5, 14, 2), [SPEAK]);
    c.send = async () => {
      if (failure === "ret") return false;
      throw new Error("özel ayrıntı");
    };
    const remembered = [];
    const result = await think(c, async text => remembered.push(text));
    assert.equal(result.delivered, false);
    assert.deepEqual(remembered, []);
    const state = await loadThinking(c.kv);
    assert.equal(state.log.at(-1).said, false);
    assert.doesNotMatch(JSON.stringify(state), /özel ayrıntı/);
    assert.match(await cmdInisiyatif("", c), /gönderim doğrulanamadı/);
    assert.equal(await think({ ...c, now: at(5, 14, 4) }), null);
    const next = thinkCtx(at(5, 18, 2), [SPEAK], { kv: c.kv });
    assert.equal((await think(next)).delivered, true);
    assert.equal(next.sent.length, 1);
    assert.doesNotMatch(next.asked[0].messages[1].content, /14:02 "Lab 3/);
  });
}

test("bugün önerme yalnız otomatik önerileri durdurur, Türkiye gece yarısında biter", async () => {
  const c = thinkCtx(at(5, 14, 2), [SPEAK]);
  c.chatId = 42;
  await handleMessage({ chat: { id: 42 }, text: "Jarvis, bugün önerme." }, c);
  assert.match(c.sent.pop(), /gece yarısında/);
  assert.equal(await think(c), null);
  assert.equal(c.asked.length, 0);
  assert.match(await cmdInisiyatif("", c), /ara verildi/);
  assert.match(await cmdInisiyatif("şimdi", c), /Lab 3/);
  c.kv.list = async () => ({ list_complete: true, keys: [{ name: "rem:" + c.now + ":x", metadata: { text: "Ders" } }] });
  assert.equal(await sendDueReminders(c), 1);
  assert.match(c.sent.pop(), /Hatırlatma.*Ders/s);
  assert.equal(await muted({ ...c, now: at(6, 0) - 1 }), true);
  assert.equal(await muted({ ...c, now: at(6, 0) }), false);
  assert.equal(muteRequest("Bugün önerme ne demek?"), false);
});

test("takip sorusu kaybolmaz, kapalı inisiyatif ertesi gün açılmaz", async () => {
  const c = thinkCtx(at(5, 19, 2));
  await cmdInisiyatif("kapat", c);
  await cmdInisiyatif("bugün önerme", c);
  await c.kv.put(TAKIP_KEY, JSON.stringify({ items: [{ id: 1, at: c.now, q: "Kitap bitti mi?" }] }));
  assert.equal(await sendFollowups(c), null);
  assert.equal(c.sent.length, 0);
  c.now = at(6, 19, 2);
  assert.equal((await sendFollowups(c)).due, 1);
  assert.match(c.sent[0], /Kitap bitti/);
  assert.equal((await loadThinking(c.kv)).off, true);
});

test("düşünürken ara verilirse gönderim yapılmaz, yazma hatası başarı sayılmaz", async () => {
  const c = thinkCtx(at(5, 14, 2));
  c.ai.chat = async () => { await muteToday(c); return SPEAK; };
  assert.equal(await think(c), null);
  assert.equal(c.sent.length, 0);
  assert.equal((await loadThinking(c.kv)).log.length, 0);
  c.kv.put = async () => { throw new Error("offline"); };
  assert.match(await muteToday(c), /durduramadım/);
});

test("aynı konu başka cümleyle tekrarlanmaz, farklı ödev ve 24 saat sonrası geçer", async () => {
  const first = { ...SPEAK, konu: "EE452 Lab 3 çalışma" };
  const second = { ...first, konu: "ÇALIŞMA · EE452 lab 3", mesaj: "Laboratuvar raporuna dersten sonra bakmak ister misin?" };
  const c = thinkCtx(at(5, 14, 2), [first, second, { ...first, konu: "EE452 Lab 4 çalışma", mesaj: "Lab 4 için vakit ayıralım mı?" }, second]);
  assert.ok((await think(c)).delivered);
  c.now = at(5, 18, 2);
  assert.equal((await think(c)).speak, false);
  assert.match(c.asked[1].messages[1].content, /EE452 Lab 3 çalışma/);
  c.now = at(5, 22, 2);
  assert.ok((await think(c)).delivered);
  c.now = at(6, 14, 2);
  assert.ok((await think(c)).delivered);
});

test("snapshot: başlamış ama bitmemiş çok günlü tarih listede kalır, biten düşer", () => {
  const base = { now: at(7, 10, 32), schedule: {}, homework: [], reminders: [], aklimda: [], followups: [], fitness: [], weather: null, history: [], log: [] };
  const text = snapshot({ ...base, notes: [
    { kind: "tarih", day: "2026-12-05", until: "2026-12-08", text: "Fuar: Cumartesi 05.12 – Salı 08.12. Kaynak: mail" },
    { kind: "tarih", day: "2026-12-04", until: "2026-12-06", text: "Bitti: Cuma 04.12 – Pazar 06.12. Kaynak: mail" },
    { kind: "tarih", day: "2026-12-05", text: "Dün: Cumartesi 05.12. Kaynak: mail" },
  ] });
  assert.match(text, /Mail ve duyurulardan bulunan tarihler \(14 gün\): Fuar: Cumartesi 05\.12 – Salı 08\.12$/m);
  assert.doesNotMatch(text, /Bitti|Dün/);
});

test("inisiyatif: kaynaklar dünya modelinden, Canvas yedeği açıkça istenir", async () => {
  const c = thinkCtx(at(5, 14, 2), [{ soyle: "hayir", mesaj: "", neden: "-" }]);
  const asked = [], real = worldReader(c);
  c.world = (opts) => { asked.push(opts ?? {}); return real(opts); };
  const d = await gather(c);
  assert.deepEqual(asked, [{ canvas: true, parca: ["odev", "hatirlatma", "hafiza", "fitness", "gorev"] }]);
  assert.deepEqual(d.homework, HOMEWORK);
  assert.deepEqual(d.reminders, [{ at: at(5, 21), text: "annemi ara" }]);
});

test("inisiyatif: fitness penceresi eskisi gibi şu andan 2 gün", async () => {
  const list = [at(5, 9), at(5, 15), at(7, 13), at(7, 15)].map((s, i) => ({ ref: `r${i}`, startMs: s, endMs: s + 3600000 }));
  const c = thinkCtx(at(5, 14, 2), [], { kv: fakeKv({ [STATE_KEY]: JSON.stringify({ rules: [], slots: {}, site: { at: at(5, 14), list } }) }) });
  const d = await gather(c);
  assert.deepEqual(d.fitness.map((s) => s.startMs), [at(5, 15), at(7, 13)]);
});

test("inisiyatif: Canvas yavaşsa öteki kaynaklar önbellekle yine okunur", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const c = thinkCtx(at(5, 14, 2));
  c.homework = () => new Promise(() => {});   // hiç bitmeyen Canvas
  const errors = t.mock.method(console, "error", () => {});
  const pending = gather(c);
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
  t.mock.timers.tick(9000);
  const d = await pending;
  assert.deepEqual(d.homework, []);
  assert.deepEqual(d.reminders, [{ at: at(5, 21), text: "annemi ara" }]);
  assert.ok(errors.mock.calls.some((x) => /ödevler okunamadı/.test(x.arguments[0])));
  assert.ok(!errors.mock.calls.some((x) => /hatırlatmalar|hafıza/.test(x.arguments[0])));
});
