import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CEVRE_KEY, MARK_PREFIX, askCevre, checkCevre, cmdCevre, loadCevre, parseSentence, validCevre } from "../src/cevre.js";
import worker, { handleMessage } from "../src/index.js";
import { HELP, PENDING_KEY, trToMs } from "../src/logic.js";
import { TURLER } from "../src/teslim.js";
import { applyRestore, backupCaption, buildBackup, parseBackup, previewRestore } from "../src/yedek.js";

// Bütün adlar ve notlar uydurmadır (repo herkese açık). 24.12.2026 perşembe
const at = (d, hh = 12, mm = 2) => trToMs(2026, 12, d, hh, mm);
const NOW = at(24);
function make({ now = NOW, rows = {}, ai = null } = {}) {
  const values = new Map(Object.entries(rows).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const ctx = {
    now, sent: [], calls: [], chatId: 1, ai,
    kv: {
      values,
      get: async (k) => { ctx.calls.push(`get ${k}`); return values.get(k) ?? null; },
      put: async (k, v) => { ctx.calls.push(`put ${k}`); values.set(k, v); },
      delete: async (k) => { values.delete(k); },
      list: async () => { ctx.calls.push("list"); return { keys: [], list_complete: true }; },
    },
    send: async (t) => { ctx.sent.push(t); return true; },
  };
  return ctx;
}
const say = async (ctx, text) => { ctx.sent.length = 0; await handleMessage({ chat: { id: 1 }, text }, ctx); return ctx.sent.join("\n---\n"); };
const stored = (ctx) => JSON.parse(ctx.kv.values.get(CEVRE_KEY) ?? "null");
const person = (over = {}) => ({ id: 1, ad: "Ahmet", sozler: [], konusma: [], ...over });
const record = (...kisiler) => ({ next: 50, kisiler });

test("çevre: söz cümleleri kesme işareti, unvan ya da yakınlık sözüyle tanınır", () => {
  for (const [text, ask] of [
    ["Ahmet'e cuma kitabı götüreceğim dedim", "soz Ahmet | kitabı götüreceğim | 2026-12-25"],
    ["hocaya yarın ödevi atacağım dedim", "soz Hoca | ödevi atacağım | 2026-12-25"],
    ["kardeşime cuma kitabı götüreceğim dedim.", "soz Kardeşim | kitabı götüreceğim | 2026-12-25"],
    ["ali beye yarın uğrayacağım dedim", "soz Ali Bey | uğrayacağım | 2026-12-25"],
    ["Ahmet’e cuma günü kitabı götüreceğime söz verdim", "soz Ahmet | kitabı götüreceğim | 2026-12-25"],
    ["Ayşe'ye yarın ararım dedim", "soz Ayşe | ararım | 2026-12-25"],
    ["Koray'a 26.12'de notları atacağım dedim", "soz Koray | notları atacağım | 2026-12-26"],
    ["yarın anneme markete uğrayacağım diye söz verdim", "soz Annem | markete uğrayacağım | 2026-12-25"],
    ["Ahmet'e söz verdim, 3 ocakta taşınmasına yardım edeceğim", "soz Ahmet | taşınmasına yardım edeceğim | 2027-01-03"],
    ["Elif ablaya haftaya salı uğrayacağım dedim", "soz Elif Abla | uğrayacağım | 2026-12-29"],
    ["Ahmet Yılmaz'a cuma dosyayı yollarım dedim", "soz Ahmet Yılmaz | dosyayı yollarım | 2026-12-25"],
    ["Kitabı Ahmet'e yarın götüreceğim dedim", "soz Ahmet | Kitabı götüreceğim | 2026-12-25"],
    ["Ahmet'e kitabı götürmeye söz verdim", "soz Ahmet | kitabı götürmek"],
    ["Ahmet'e geç kalmayacağıma söz verdim", "soz Ahmet | geç kalmayacağım"],
  ]) assert.deepEqual(parseSentence(text, [], NOW), { ask }, text);
});

test("çevre: konuşma ve doğum günü cümleleri", () => {
  for (const [text, want] of [
    ["Ahmet'le dün staj hakkında konuştuk", { ask: "konusma Ahmet | staj hakkında | 2026-12-23" }],
    ["babamla tatil planını konuştuk", { ask: "konusma Babam | tatil planını | 2026-12-24" }],
    ["bugün Ahmet ile projeyi konuştum", { ask: "konusma Ahmet | projeyi | 2026-12-24" }],
    ["Selin'le geçen cuma sinemayı konuştuk", { ask: "konusma Selin | sinemayı | 2026-12-18" }],
    ["Ahmet'le en son ne konuştuk?", { run: "son Ahmet" }],
    ["Ahmet'le en son ne zaman görüştük", { run: "son Ahmet" }],
    ["kime ne söz verdim?", { run: "sozler" }],
    ["Ahmet'e ne söz verdim?", { run: "sozler Ahmet" }],
    ["Ahmet'e verdiğim sözü tuttum", { run: "tamam Ahmet" }],
    ["Ahmet'in doğum günü 3 Mart", { ask: "dogum Ahmet | 3 Mart" }],
    ["annemin doğum günü 3 martta", { ask: "dogum Annem | 3 Mart" }],
    ["Ayşe'nin doğum günü 29.02", { ask: "dogum Ayşe | 29 Şubat" }],
    ["yarın Ahmet'in doğum günü", { ask: "dogum Ahmet | 25 Aralık" }],
    ["Ahmet'in doğum günü 3 Mart, kaydet", { run: "dogum Ahmet | 3 Mart" }],
    ["Ahmet'in doğum günü ne zamandı?", { birthday: "Ahmet" }],
    ["doğum günleri", { run: "dogumlar" }],
  ]) assert.deepEqual(parseSentence(text, [], NOW), want, text);
  // Kayıtlı kişi, ekin belirsiz olduğu yerde de doğru bulunur
  assert.deepEqual(parseSentence("mirayla dün işi konuştuk", ["Miray"], NOW), { ask: "konusma Miray | işi | 2026-12-23" });
  assert.deepEqual(parseSentence("ahmete cuma kitabı götüreceğim dedim", ["Ahmet"], NOW), { ask: "soz Ahmet | kitabı götüreceğim | 2026-12-25" });
  assert.deepEqual(parseSentence("ahmet ile işi konuştuk", ["Ahmet"], NOW), { ask: "konusma Ahmet | işi | 2026-12-24" });
});

test("çevre: başka cümleler yutulmaz", () => {
  for (const text of [
    "yarın hocaya mail atacağım", "eve erken geleceğim dedim", "kendime söz verdim, spor yapacağım", "sana yarın yazarım dedim", "ona cuma getiririm dedim",
    "Ahmet'e cuma kitabı götüreceğim dedim mi?", "Ahmet'e söz vermedim", "Ahmet'e gelmeyeceğim dedim", "Ahmet'e yarın kitabı götürmemi hatırlat", "ne dedim ben",
    "seninle en son ne konuştuk?", "Ahmet'le konuşmadık", "Ahmet'le konuştuk", "doğum günüm 3 mart", "Ahmet'in doğum günü için ne alsam", "Ahmet'in doğum günü 31 şubat",
    "EE452'ye yarın çalışacağım dedim", "okula yarın gideceğim dedim", "telefonla konuştuk", "söz", "bugün çok yoruldum", "/cevre", "Ahmet'e a | b yapacağım dedim",
    "kahveye gideceğim dedim", "Partiye geleceğim dedim", "Yarın denize gideceğim dedim", "diyete başlayacağım dedim", "köpeğe mama alacağım dedim",
    "grupla projeyi konuştuk", "Arkadaşımla tatili konuştuk", "tatil planı ile ilgili konuştuk", "Tatil ile ilgili planı konuştuk", "ahmete cuma kitabı götüreceğim dedim", "filmin doğum günü 3 Mart",
  ]) assert.equal(parseSentence(text, [], NOW), null, text);
});

test("çevre: cümle sorar, evet kaydeder, hayır kaydetmez (yapay zekâsız da)", async () => {
  const ctx = make();
  assert.match(await say(ctx, "Ahmet'e cuma kitabı götüreceğim dedim"), /kaydedeyim mi\?\n<b>Ahmet<\/b> · kitabı götüreceğim · yarın/);
  assert.equal(stored(ctx), null, "evet demeden yazılmaz");
  assert.match(await say(ctx, "evet"), /Kaydettim: #2 <b>Ahmet<\/b> · kitabı götüreceğim · yarın/);
  assert.deepEqual(stored(ctx).kisiler, [person({ sozler: [{ id: 2, metin: "kitabı götüreceğim", gun: "2026-12-25" }] })]);
  assert.equal(ctx.kv.values.has(PENDING_KEY), false);
  await say(ctx, "Ahmet'le bugün staj konuştuk");
  assert.match(await say(ctx, "hayır"), /vazgeçtim/);
  assert.deepEqual(stored(ctx).kisiler[0].konusma, []);
  await say(ctx, "Ahmet'le dün staj konuştuk");
  await say(ctx, "evet");
  assert.match(await say(ctx, "ahmetle en son ne konuştuk?"), /<b>Ahmet<\/b> ile en son:\n💬 dün: staj/);
  assert.match(await say(ctx, "kime ne söz verdim?"), /#2 <b>Ahmet<\/b> · kitabı götüreceğim · yarın/);
  assert.match(await say(ctx, "Ahmet'e verdiğim sözü tuttum"), /✅ Sözünü tuttun/);
  assert.match(await say(ctx, "kime ne söz verdim?"), /Açık sözün yok/);
});

test("çevre: bekleyen başka onay ezilmez", async () => {
  const waiting = JSON.stringify({ gorev: { id: 3 } });
  const ctx = make({ rows: { [PENDING_KEY]: waiting } });
  assert.match(await say(ctx, "Ahmet'e cuma kitabı götüreceğim dedim"), /Başka bir sorum cevap beklediği için.*\/cevre soz Ahmet \| kitabı götüreceğim \| 2026-12-25/s);
  assert.equal(ctx.kv.values.get(PENDING_KEY), waiting);
  assert.equal(await askCevre(ctx, { ask: "soz Ahmet | x", alone: false }), null);
  assert.equal(ctx.kv.values.get(PENDING_KEY), waiting);
});

test("çevre: uzun mesajda önce sohbet cevabı, sonra soru gelir; kayıtlar modele gitmez", async () => {
  const seen = [];
  const model = async (_, body) => { seen.push(JSON.stringify(body ?? _)); return { response: JSON.stringify({ islemler: [], cevap: "Geçmiş olsun.", sohbet: "" }) }; };
  const ctx = make({ ai: { chat: async (...a) => { seen.push(JSON.stringify(a)); return { response: JSON.stringify({ islemler: [], cevap: "Geçmiş olsun.", sohbet: "" }) }; }, talk: async (...a) => { seen.push(JSON.stringify(a)); return { response: "Geçmiş olsun, dinlen." }; }, run: model },
    rows: { [CEVRE_KEY]: record(person({ ad: "Gizliad", sozler: [{ id: 2, metin: "gizlinot" }] })) } });
  await handleMessage({ chat: { id: 1 }, text: "Bugün çok yoruldum. Ahmet'e cuma kitabı götüreceğim dedim." }, ctx);
  assert.equal(ctx.sent.length, 2);
  assert.match(ctx.sent[1], /kaydedeyim mi\?/);
  assert.ok(seen.length > 0);
  assert.doesNotMatch(seen.join(), /Gizliad|gizlinot/);
  await say(ctx, "evet");
  assert.equal(stored(ctx).kisiler.length, 2);
});

test("çevre: doğum günü kayıtta yoksa soru hafızaya kalır", async () => {
  const ctx = make({ rows: { [CEVRE_KEY]: record(person({ dogum: "03-03" })) } });
  assert.match(await say(ctx, "Ahmet'in doğum günü ne zaman?"), /3 Mart \(Çarşamba 03\.03\.2027\)/);
  assert.match(await say(ctx, "Ayşe'nin doğum günü ne zaman?"), /yardim yaz/);   // burada yapay zekâ yok: sohbet yolu
});

test("çevre: komutla yönetim, sınırlar ve aynı adlar", async () => {
  const ctx = make(), run = (a) => cmdCevre(a, ctx);
  assert.match(await run(""), /Henüz kayıtlı kimse yok/);
  assert.match(await run("soz Ahmet Yılmaz | kitap | dün"), /anlayamadım ya da geçmiş/);
  assert.equal(stored(ctx), null);
  assert.match(await run("soz Ahmet Yılmaz | <b>kitap</b> | cuma"), /&lt;b&gt;kitap/);
  await run("soz ahmet | <b>kitap</b> | 26.12");
  assert.deepEqual(stored(ctx).kisiler.map((k) => k.sozler), [[{ id: 2, metin: "<b>kitap</b>", gun: "2026-12-26" }]], "aynı söz: yalnız günü değişir");
  await run("dogum Ahmet | 29 Şubat");
  assert.match(await run("dogumlar"), /29 Şubat \(Pazar 28\.02\.2027\)/);
  await run("konusma Ahmet Kaya | staj");
  assert.match(await run("soz Ahmet | defter"), /Birden çok kişi var/);
  assert.match(await run("konusma Ahmet Kaya | x | yarın"), /gelecekte/);
  for (let i = 0; i < 7; i += 1) await run(`konusma Ahmet Kaya | konu ${i}`);
  assert.equal(stored(ctx).kisiler[1].konusma.length, 5);
  assert.match(await run("sil Ahmet Kaya"), /Eminsen: <code>\/cevre sil Ahmet Kaya onayla/);
  assert.equal(stored(ctx).kisiler.length, 2);
  assert.match(await run("sil Ahmet Kaya onayla"), /silindi/);
  assert.match(await run("ahmet"), /👤 <b>Ahmet Yılmaz<\/b>\n🎂 29 Şubat.*\n🤝 #2/);
  assert.match(await run("tamam 2"), /✅/);
  assert.match(await run("tamam 2"), /#2 numaralı söz yok/);
  await run("soz Ayşe | defter");
  assert.ok(stored(ctx).kisiler[1].sozler[0].id > 3, "numara yeniden kullanılmaz");
  assert.ok(validCevre(stored(ctx)));
});

test("çevre: okunamayan kayıt üstüne yazılmaz, hata metni içerik taşımaz", async () => {
  for (const raw of ["Ahmet{", JSON.stringify({ next: 5, kisiler: [{ id: 1, ad: "Ahmet" }] })]) {
    const ctx = make({ rows: { [CEVRE_KEY]: raw } });
    assert.match(await cmdCevre("soz Ali | x", ctx), /okuyamadım/);
    assert.equal(ctx.kv.values.get(CEVRE_KEY), raw);
    await assert.rejects(loadCevre(ctx.kv), (e) => e.message === "kişi kaydı bozuk");
  }
});

const PEOPLE = record(
  person({ dogum: "12-24", sozler: [{ id: 2, metin: "kitap", gun: "2026-12-24" }, { id: 3, metin: "eski", gun: "2026-12-23" }, { id: 4, metin: "çok eski", gun: "2026-12-20" }, { id: 5, metin: "günsüz" }] }),
  person({ id: 6, ad: "Ayşe", dogum: "12-25", sozler: [{ id: 7, metin: "ileri", gun: "2026-12-26" }] }));

test("çevre hatırlatma: sabah ve akşam birer kez, list yok", async () => {
  const ctx = make({ now: at(24, 9, 2), rows: { [CEVRE_KEY]: PEOPLE } });
  assert.deepEqual(await checkCevre(ctx), { sent: 4 });
  assert.match(ctx.sent[0], /Bugün <b>Ahmet<\/b>.*\n.*Yarın <b>Ayşe<\/b>.*\n.*#3 .*eski · dün \(günü geçti\)\n.*#2 .*kitap · bugün/);
  assert.doesNotMatch(ctx.sent[0], /çok eski|günsüz|ileri/);
  assert.deepEqual(await checkCevre({ ...ctx, now: at(24, 9, 4) }), { skipped: "gönderildi" });
  assert.deepEqual(await checkCevre({ ...ctx, now: at(24, 18, 2) }), { sent: 1 });
  assert.match(ctx.sent[1], /hâlâ açık.*\n.*#2 .*kitap/);
  assert.equal(ctx.calls.includes("list"), false);
  assert.equal(ctx.sent.length, 2);
});

test("çevre hatırlatma: sabah kaçtıysa akşam tamamı gider; gönderilemezse yeniden denenir", async () => {
  const ctx = make({ now: at(24, 18, 2), rows: { [CEVRE_KEY]: PEOPLE } });
  assert.deepEqual(await checkCevre({ ...ctx, send: async () => false }), { skipped: "gönderilemedi" });
  assert.equal([...ctx.kv.values.keys()].some((k) => k.startsWith(MARK_PREFIX)), false);
  assert.deepEqual(await checkCevre(ctx), { sent: 4 });
  for (const [hh, mm] of [[3, 2], [8, 58], [9, 10], [22, 2]]) {
    const idle = make({ now: at(24, hh, mm), rows: { [CEVRE_KEY]: PEOPLE } });
    await checkCevre(idle);
    assert.deepEqual(idle.calls, [], `${hh}:${mm} hiçbir şey okunmaz`);
  }
  assert.equal(TURLER.cevre.oncelik, "normal");
});

test("çevre: zamanlayıcı bozuk kayıtta kişi adını loglamaz", async () => {
  const logs = [], old = console.error, waits = [];
  console.error = (...a) => logs.push(a.join(" "));
  const fetchOld = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("ağ yok"); };
  try {
    const { kv } = make({ rows: { [CEVRE_KEY]: 'Gizliad"{' } });
    await worker.scheduled({ scheduledTime: at(24, 9, 2) }, { KV: kv }, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  } finally { console.error = old; globalThis.fetch = fetchOld; }
  assert.ok(logs.includes("çevre hatırlatması çalışmadı"));
  assert.doesNotMatch(logs.join("\n"), /Gizliad/);
  assert.doesNotMatch(readFileSync(new URL("../src/cevre.js", import.meta.url), "utf8"), /console\./);
});

test("çevre: yedeğe girer, geri yüklenir; bozuk kayıt bütün dosyayı reddeder; özet ad yazmaz", async () => {
  const src = make({ rows: { [CEVRE_KEY]: PEOPLE } });
  const backup = await buildBackup(src.kv, NOW, async () => []);
  assert.doesNotMatch(backupCaption(backup, NOW), /Ahmet|kitap/);
  const to = make(), ctx = { ...to, reminders: async () => [], maxReminders: 100 };
  const summary = await previewRestore(JSON.stringify(backup), ctx);
  assert.match(summary, /Çevrem: şu an boş, eklenir/);
  assert.doesNotMatch(summary, /Ahmet|kitap/);
  assert.equal(stored(to), null);
  await applyRestore(ctx);
  assert.deepEqual(stored(to), PEOPLE);
  for (const spoil of [
    (c) => { c.kisiler[0].dogum = "02-30"; }, (c) => { c.kisiler[0].sozler[0].gun = "cuma"; }, (c) => { c.kisiler[1].id = 1; }, (c) => { c.next = 3; },
    (c) => { c.kisiler[0].ad = ""; }, (c) => { c.kisiler[0].konusma = null; }, (c) => { c.kisiler[0].sozler[0].metin = "a\nb"; }, (c) => { c.kisiler = {}; },
  ]) {
    const b = structuredClone(backup);
    spoil(b.veriler.cevre);
    assert.deepEqual(parseBackup(JSON.stringify(b)), { error: "Kişi kayıtları beklenen biçimde değil." }, String(spoil));
  }
});

test("çevre: yardım, komut menüsü ve README güncel", () => {
  const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  assert.match(HELP, /\/cevre/);
  assert.match(read("scripts/deploy_worker.sh"), /"command":"cevre"/);
  assert.match(read("README.md"), /\| `\/cevre`/);
});
