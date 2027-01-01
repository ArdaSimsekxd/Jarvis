import assert from "node:assert/strict";
import { test } from "node:test";
import { readWorld, worldSummary } from "../src/dunya.js";
import { ASKED_PREFIX, GOREV_KEY, checkTaskFollowup, cmdGorev } from "../src/gorev.js";
import { handleMessage } from "../src/index.js";
import { checkRisks, riskKey, risks } from "../src/kurallar.js";
import { PENDING_KEY, parseSchedule, trToMs } from "../src/logic.js";
import { ODEME_KEY, checkOdeme } from "../src/odeme.js";
import { buildBackup, parseBackup } from "../src/yedek.js";

// Bütün değerler uydurmadır (repo herkese açık). 22.12.2026 salı
const at = (d, hh = 0, mm = 0) => trToMs(2026, 12, d, hh, mm);
const SCHEDULE = parseSchedule("Salı 13:00-14:45 XX101 A1");
const task = (over = {}) => ({ id: 1, hedef: "EE452 projesi", son: "2026-12-24", bas: "2026-12-20",
  adimlar: [{ n: 1, metin: "Raporu yaz", dk: 60, gun: "2026-12-22" }, { n: 2, metin: "Kaynakları oku", gun: "2026-12-22" }], ...over });

// Hatırlatmalar KV'de rem: anahtarlarında; pending her çağrıda sayılır (KV list yerine)
function make({ now = at(22, 10), tasks = { next: 2, items: [task()] }, rows = {} } = {}) {
  const values = new Map(Object.entries({ "fit:state": { rules: [], site: { at: now, list: [] } }, [GOREV_KEY]: tasks, ...rows })
    .map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const reads = [];
  const kv = { values, reads, async get(k) { reads.push(k); return values.get(k) ?? null; }, async list() { return { keys: [], list_complete: true }; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
  const ctx = {
    now, kv, schedule: SCHEDULE, booked: {}, chatId: 1, sent: [], lists: 0, remembered: [],
    homework: async () => [],
    reminders: {
      pending: async () => { ctx.lists += 1; return [...values].filter(([k]) => k.startsWith("rem:")).map(([key, v]) => ({ key, ...JSON.parse(v) })); },
      add: async (a, text, ev) => { values.set(`rem:${a}:${values.size}`, JSON.stringify({ at: a, text, ...(ev ? { ev } : {}) })); },
      max: 100,
    },
    send: async (t) => { ctx.sent.push(t); return true; },
  };
  ctx.world = (opts) => readWorld(ctx, opts);
  return ctx;
}
const stored = (ctx) => JSON.parse(ctx.kv.values.get(GOREV_KEY)).items[0];
const rems = (ctx) => [...ctx.kv.values.keys()].filter((k) => k.startsWith("rem:"));

test("temizlik: adım bitince, görev kapanınca ya da silinince zamanı gelmemiş hatırlatma silinir; ev'siz eski kayıt da", async () => {
  const ctx = make();
  await cmdGorev("hatirlat 1 1 16:00", ctx);
  assert.match(ctx.kv.values.get(rems(ctx)[0]), /"ev":"gorev:1:1"/);
  assert.equal(await cmdGorev("tamam 1 1", ctx), "✅ 1. Raporu yaz · 60 dk · bugün\n16:00 hatırlatmasını da kaldırdım.\nSıradaki: Kaynakları oku");
  assert.deepEqual(rems(ctx), []);
  assert.equal(stored(ctx).adimlar[0].hat, undefined);

  // 3. aşamada ev olmadan kurulmuş kayıt: hat anı ve metinle bulunur
  const old = make({ tasks: { next: 2, items: [task({ adimlar: [{ n: 1, metin: "Raporu yaz", hat: at(22, 17) }] })] },
    rows: { "rem:1": { at: at(22, 17), text: "🎯 EE452 projesi: Raporu yaz" }, "rem:2": { at: at(22, 17), text: "Başka iş" } } });
  assert.match(await cmdGorev("sil 1 onayla", old), /görevi silindi\.\n17:00 hatırlatmasını da kaldırdım\.$/);
  assert.deepEqual(rems(old), ["rem:2"], "başka hatırlatmaya dokunulmaz");

  const closed = make({ tasks: { next: 2, items: [task({ adimlar: [{ n: 1, metin: "Raporu yaz", hat: at(22, 17) }] })] }, rows: { "rem:1": { at: at(22, 17), text: "🎯 EE452 projesi: Raporu yaz", ev: "gorev:1:1" } } });
  assert.match(await cmdGorev("bitti 1", closed), /kapandı \(1 adım işaretlenmeden\)\.\n17:00 hatırlatmasını da kaldırdım\.$/);
  assert.deepEqual(rems(closed), []);
});

test("temizlik: hat'ı olmayan ya da geçmiş adımda hatırlatma listesi okunmaz", async () => {
  const plain = make();
  await cmdGorev("tamam 1 1", plain);
  assert.equal(plain.lists, 0);
  const past = make({ tasks: { next: 2, items: [task({ adimlar: [{ n: 1, metin: "Raporu yaz", hat: at(22, 9) }] })] }, rows: { "rem:1": { at: at(22, 9), text: "🎯 EE452 projesi: Raporu yaz" } } });
  assert.doesNotMatch(await cmdGorev("tamam 1 1", past), /kaldırdım/);
  assert.equal(past.lists, 0);
  assert.equal(stored(past).adimlar[0].hat, undefined);
});

test("kaydırma: dolu günü atlar, ileri günlü adım kendi gününden sonraya kayar, son güne kadar yer yoksa değişmez", async () => {
  // Çarşamba 08-22 boş (840 dk) ama başka adım 800 dk tutuyor: 60 dk'lık adım perşembeye kayar
  const busy = { n: 3, metin: "Uzun iş", dk: 800, gun: "2026-12-23" };
  const ctx = make({ tasks: { next: 2, items: [task({ adimlar: [...task().adimlar, busy] })] } });
  ctx.reminders.add(at(22, 16), "🎯 EE452 projesi: Raporu yaz", "gorev:1:1");
  const s0 = JSON.parse(ctx.kv.values.get(GOREV_KEY)); s0.items[0].adimlar[0].hat = at(22, 16); ctx.kv.values.set(GOREV_KEY, JSON.stringify(s0));
  assert.equal(await cmdGorev("kaydir 1 1", ctx), "↪️ ▫️ 1. Raporu yaz · 60 dk · Perşembe 24.12\n16:00 hatırlatmasını da kaldırdım.");
  assert.deepEqual([stored(ctx).adimlar[0].gun, stored(ctx).adimlar[0].kayma], ["2026-12-24", 1]);
  assert.deepEqual(rems(ctx), []);
  assert.match(await cmdGorev("kaydır 1 1", ctx), /Son güne \(24\.12\) kadar bu adıma yetecek boş vakit yok; gününü değiştirmedim\.$/);
  assert.deepEqual([stored(ctx).adimlar[0].gun, stored(ctx).adimlar[0].kayma], ["2026-12-24", 1]);
  // Süresiz adım (45 dk) çarşambaya sığmaz (800 dk dolu, 40 dk kalır): perşembeye
  assert.match(await cmdGorev("kaydir 1 2", ctx), /2\. Kaynakları oku · Perşembe 24\.12$/);

  const unknown = make();
  unknown.reminders.pending = async () => { throw new Error("kv"); };
  assert.match(await cmdGorev("kaydir 1 1", unknown), /hesaplayamadım; adımın gününü değiştirmedim/);
  assert.match(await cmdGorev("kaydir 1", unknown), /Hangi adım/);
});

test("akşam sorusu: 19:15'ten önce, otobüs turunda ve susturulmuşken hiçbir şey okunmaz; günde bir kez", async () => {
  for (const [now, why] of [[at(22, 19, 14), "saat erken"], [at(22, 2, 2), "saat erken"], [at(22, 19, 20), "otobüs taraması turu"]]) {
    const ctx = make({ now });
    assert.equal((await checkTaskFollowup(ctx)).skipped, why);
    assert.deepEqual(ctx.kv.reads, [], why);
  }
  const quiet = make({ now: at(22, 19, 22), rows: { "rehber:sessiz": "2026-12-22" } });
  const muteKey = (await import("../src/rehber.js")).muteToday;
  await muteKey(quiet);
  assert.equal((await checkTaskFollowup(quiet)).skipped, "susturuldu");
  assert.equal(quiet.kv.values.has(ASKED_PREFIX + "2026-12-22"), false);

  const ctx = make({ now: at(22, 19, 22) });
  assert.deepEqual(await checkTaskFollowup(ctx, (t) => ctx.remembered.push(t)), { sent: 2, asked: true });
  assert.equal(ctx.sent[0], [
    "🎯 <b>Bugünkü görev adımları</b>",
    "1) EE452 projesi: Raporu yaz",
    "2) EE452 projesi: Kaynakları oku",
    "Bitirdin mi? <b>evet</b> hepsini bitti işaretler, <b>hayır</b> boş vaktine kaydırır.",
    "Tek tek: <code>/gorev tamam 1 1</code> · <code>/gorev kaydir 1 1</code>",
  ].join("\n"));
  assert.deepEqual(ctx.remembered, ctx.sent);
  assert.deepEqual(JSON.parse(ctx.kv.values.get(PENDING_KEY)), { gorev_takip: { day: "2026-12-22", refs: [[1, 1], [1, 2]] } });
  ctx.now = at(22, 20, 4);
  assert.equal((await checkTaskFollowup(ctx)).skipped, "soruldu");
  assert.equal(ctx.sent.length, 1);
});

test("akşam sorusu: adım yoksa mesaj yok ama bakıldı; gönderim başarısızsa işaret yok; bozuk kayıtta yeniden dener", async () => {
  const none = make({ now: at(22, 19, 22), tasks: { next: 2, items: [task({ adimlar: [{ n: 1, metin: "Yarın", gun: "2026-12-23" }] })] } });
  assert.equal((await checkTaskFollowup(none)).skipped, "adım yok");
  assert.equal(none.sent.length, 0);
  assert.ok(none.kv.values.has(ASKED_PREFIX + "2026-12-22"));

  const fail = make({ now: at(22, 19, 22) });
  fail.send = async () => false;
  assert.equal((await checkTaskFollowup(fail)).skipped, "gönderilemedi");
  assert.equal(fail.kv.values.has(ASKED_PREFIX + "2026-12-22"), false);
  assert.equal(fail.kv.values.has(PENDING_KEY), false);

  const broken = make({ now: at(22, 19, 22), tasks: "{bozuk" });
  await assert.rejects(checkTaskFollowup(broken));
  assert.equal(broken.kv.values.has(ASKED_PREFIX + "2026-12-22"), false);
});

test("akşam sorusu: evet bitti işaretler, hayır kaydırır (yapay zekâsız); aynı turdaki ödeme sorusunu ezmez", async () => {
  const yes = make({ now: at(22, 19, 22) });
  await checkTaskFollowup(yes);
  await handleMessage({ chat: { id: 1 }, text: "Evet." }, yes);
  assert.deepEqual(stored(yes).adimlar.map((a) => a.bitti), ["2026-12-22", "2026-12-22"]);
  assert.match(yes.sent.at(-1), /Bütün adımlar bitti/);

  const no = make({ now: at(22, 19, 22) });
  await checkTaskFollowup(no);
  await handleMessage({ chat: { id: 1 }, text: "hayır" }, no);
  assert.deepEqual(stored(no).adimlar.map((a) => [a.gun, a.kayma]), [["2026-12-23", 1], ["2026-12-23", 1]]);

  // Zamanlayıcıdaki sıra: önce ödeme sorusu, sonra görev; görev sorusu onu ezmez, komut örnekleriyle gider
  const both = make({ now: at(22, 19, 22), rows: { [ODEME_KEY]: { next: 2, items: [{ id: 1, ad: "kira", kurus: 50000, kat: "kira", gun: 22, paid: [], bas: "2026-11-01" }] } } });
  await checkOdeme(both);
  assert.deepEqual(await checkTaskFollowup(both), { sent: 2, asked: false });
  assert.deepEqual(JSON.parse(both.kv.values.get(PENDING_KEY)), { odeme: { id: 1, ay: "2026-12" } });
  assert.match(both.sent.at(-1), /Bitirdiklerini işaretle, kalanları kaydır:\nTek tek:/);
});

test("gecikme kuralı: son güne kadar boş vakit yetmiyor ya da adım iki kez kaydı; bilinmiyorsa susar", async () => {
  const heavy = task({ son: "2026-12-23", adimlar: [1, 2, 3].map((n) => ({ n, metin: `Bölüm ${n}`, dk: 600 })) });
  const shifted = task({ id: 2, hedef: "Burs", son: "2027-01-20", adimlar: [{ n: 1, metin: "Form", kayma: 2 }] });
  const ctx = make({ tasks: { next: 3, items: [heavy, shifted] } });
  const w = await readWorld(ctx);
  assert.deepEqual(w.gorevBos, { 1: 1425 }, "bugün 10:00'dan (585) + çarşamba (840); uzak görev hesaplanmaz");
  assert.deepEqual(risks(w, SCHEDULE, ctx.now).map((r) => [r.tur, r.ref, r.metin]), [
    ["gorev_gecikme", "1", "EE452 projesi: son güne (23.12) kadar 3 adım ~1800 dk, boş vaktin ~1425 dk."],
    ["gorev_gecikme", "2:1", "Burs: «Form» 2 kez ertelendi."],
  ]);
  assert.match(await worldSummary(ctx), /Riskler: 2 görev gecikmesi/);

  const unknown = make({ tasks: { next: 3, items: [heavy, shifted] } });
  unknown.reminders.pending = async () => { throw new Error("kv"); };
  assert.deepEqual(risks(await readWorld(unknown), SCHEDULE, unknown.now).map((r) => r.ref), ["2:1"], "boş vakit bilinmiyor: yalnız kayma");
  assert.deepEqual(risks(await readWorld(make({ tasks: "{bozuk" })), SCHEDULE, at(22, 10)), []);
  const light = make({ tasks: { next: 2, items: [task()] } });
  assert.deepEqual(risks(await readWorld(light), SCHEDULE, light.now), []);
});

test("gecikme teslimi: 16:30-18:00 arasında bir kez; Dikkat mesajında", async () => {
  const shifted = task({ id: 2, hedef: "Burs", son: "2027-01-20", adimlar: [{ n: 1, metin: "Form", kayma: 3 }] });
  const ctx = make({ now: at(22, 16, 32), tasks: { next: 3, items: [shifted] } });
  assert.deepEqual(await checkRisks(ctx), { sent: ["gorev_gecikme:2:1"] });
  assert.equal(ctx.sent[0], "⚠️ <b>Dikkat</b>\n• Burs: «Form» 3 kez ertelendi.");
  assert.equal(ctx.kv.values.get(riskKey("2026-12-22", "gorev_gecikme")), '["2:1"]');
  ctx.now = at(22, 16, 34);
  assert.equal((await checkRisks(ctx)).skipped, "bugün bakıldı");
});

test("yedek: kayma alanı doğrulanır", async () => {
  const ctx = make({ tasks: { next: 2, items: [task({ adimlar: [{ n: 1, metin: "Form", kayma: 2 }] })] } });
  const backup = await buildBackup(ctx.kv, ctx.now, async () => []);
  assert.ok(parseBackup(JSON.stringify(backup)).data);
  backup.veriler.gorevler.items[0].adimlar[0].kayma = -1;
  assert.match(parseBackup(JSON.stringify(backup)).error, /Görevler/);
});

// Regresyon: görevler aynı boş vakti ayrı ayrı tartılıyordu; tek tek sığıp birlikte sığmayanlar uyarı üretmiyordu
test("gecikme kuralı: görevler boş vakti paylaşır, son günü erken olanın işi sonrakinin hesabına girer", async () => {
  const steps = (k, dk) => Array.from({ length: k }, (_, i) => ({ n: i + 1, metin: `Bölüm ${i + 1}`, dk }));
  const first = task({ id: 1, hedef: "Rapor", son: "2026-12-23", adimlar: steps(2, 450) });
  const second = task({ id: 2, hedef: "Sunum", son: "2026-12-24", adimlar: steps(3, 500) });
  const ctx = make({ tasks: { next: 3, items: [first, second] } });
  const w = await readWorld(ctx);
  assert.ok(900 <= w.gorevBos[1] && 1500 <= w.gorevBos[2] && 2400 > w.gorevBos[2], JSON.stringify(w.gorevBos));
  assert.deepEqual(risks(w, SCHEDULE, ctx.now).map((r) => [r.ref, r.metin]), [
    ["2", `Sunum: tek başına sığıyor ama son günü daha erken ya da aynı olan görevlerle birlikte 24.12'e kadar ~2400 dk iş var, boş vaktin ~${w.gorevBos[2]} dk.`],
  ]);
  // Sonraki görevin işi öncekinin hesabına girmez; biri kapanınca öteki sığar
  const alone = make({ tasks: { next: 3, items: [first, { ...second, bitti: "2026-12-22" }] } });
  assert.deepEqual(risks(await readWorld(alone), SCHEDULE, alone.now), []);
});

// Regresyon: günü geçmiş adım Günüm'de "geç" diye kalıyor, akşam takibinde bir daha hiç sorulmuyordu
test("akşam sorusu: günü geçmiş adım da sorulur (bugünküler önce); son günü geçmiş görevinki sorulmaz", async () => {
  const live = task({ adimlar: [{ n: 1, metin: "Dünkü taslak", gun: "2026-12-21" }, { n: 2, metin: "Raporu yaz", gun: "2026-12-22" }, { n: 3, metin: "Biten", gun: "2026-12-20", bitti: "2026-12-20" }] });
  const gone = task({ id: 2, hedef: "Eski iş", son: "2026-12-21", adimlar: [{ n: 1, metin: "Form", gun: "2026-12-20" }] });
  const ctx = make({ now: at(22, 19, 22), tasks: { next: 3, items: [live, gone] } });
  assert.deepEqual(await checkTaskFollowup(ctx), { sent: 2, asked: true });
  assert.match(ctx.sent[0], /^🎯 <b>Görev adımları<\/b>\n1\) EE452 projesi: Raporu yaz\n2\) EE452 projesi: Dünkü taslak · 21\.12'den kaldı\n/);
  assert.deepEqual(JSON.parse(ctx.kv.values.get(PENDING_KEY)).gorev_takip.refs, [[1, 2], [1, 1]]);
  await handleMessage({ chat: { id: 1 }, text: "evet" }, ctx);
  assert.deepEqual(stored(ctx).adimlar.map((a) => Boolean(a.bitti)), [true, true, true]);
  // Yalnız bugünkü adım varsa başlık eskisi gibi
  const today = make({ now: at(22, 19, 22) });
  await checkTaskFollowup(today);
  assert.match(today.sent[0], /^🎯 <b>Bugünkü görev adımları<\/b>/);
});
