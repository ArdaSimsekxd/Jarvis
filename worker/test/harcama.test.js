import test from "node:test";
import assert from "node:assert/strict";
import { cmdHarcama, dativeStem, fmtTl, harcamaRequest, monthKey, panelMonths, parseAmount, weekSpending } from "../src/harcama.js";
import { handleMessage } from "../src/index.js";
import { cmdWeek } from "../src/hafta.js";
import { HELP, trToMs } from "../src/logic.js";
import { readFileSync } from "node:fs";

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}
const NOW = trToMs(2027, 1, 6, 12, 0);   // Çarşamba
const ctx = (kv = fakeKv(), now = NOW) => ({ kv, now });
const month = async (kv, key) => JSON.parse(await kv.get(key));

test("harcama: tutar biçimleri kuruşa çevrilir", () => {
  assert.equal(parseAmount("85"), 8500);
  assert.equal(parseAmount("85,5"), 8550);
  assert.equal(parseAmount("85.50"), 8550);
  assert.equal(parseAmount("1.250"), 125000);
  assert.equal(parseAmount("1.250,75"), 125075);
  assert.equal(parseAmount("₺85"), 8500);
  assert.equal(parseAmount("85TL"), 8500);
  for (const w of ["kahve", "85,555", "1,2,3", "", "-5"]) assert.equal(parseAmount(w), null, w);
  assert.equal(fmtTl(125075), "1.250,75 TL");
  assert.equal(fmtTl(8500), "85 TL");
});

test("harcama: tutar başta da sonda da olur, kalan kelimeler kategori ve not", async () => {
  const kv = fakeKv();
  assert.match(await cmdHarcama("85 kahve okul önü", ctx(kv)), /#1 06\.01 · <b>85 TL<\/b> · kahve · okul önü/);
  assert.match(await cmdHarcama("Kahve 40,50", ctx(kv)), /#2 .*40,50 TL.*Kahve/);
  const s = await month(kv, "harcama:2027-01");
  assert.deepEqual(s.items.map((x) => [x.kurus, x.cat, x.note ?? ""]), [[8500, "kahve", "okul önü"], [4050, "Kahve", ""]]);
  assert.match(await cmdHarcama("", ctx(kv)), /Toplam: <b>125,50 TL<\/b>[\s\S]*• kahve: 125,50 TL/);   // büyük/küçük harf tek kategori
});

test("harcama: geçmiş gün o ayın anahtarına gider, ileri tarih ve geçersiz tutar reddedilir", async () => {
  const kv = fakeKv();
  await cmdHarcama("120 market 2026-12-30", ctx(kv));
  assert.equal((await month(kv, "harcama:2026-12")).items[0].day, "2026-12-30");
  assert.equal(await kv.get("harcama:2027-01"), null);
  await cmdHarcama("dun 30 simit", ctx(kv));
  await cmdHarcama("85 market 4.1", ctx(kv));
  assert.equal((await month(kv, "harcama:2027-01")).items.find((x) => x.cat === "market").day, "2027-01-04");
  assert.equal((await month(kv, "harcama:2027-01")).items[0].day, "2027-01-05");
  assert.match(await cmdHarcama("50 yemek 2027-02-01", ctx(kv)), /ileri bir tarih/);
  assert.match(await cmdHarcama("0 yemek", ctx(kv)), /0'dan büyük/);
  assert.match(await cmdHarcama("200000 araba", ctx(kv)), /100\.000 TL/);
  assert.match(await cmdHarcama("yemek", ctx(kv)), /Tutarı anlayamadım/);
  assert.match(await cmdHarcama("85", ctx(kv)), /Kategori yaz/);
  assert.equal(monthKey(NOW), "harcama:2027-01");
});

test("harcama: sil son kaydı ya da numaralı kaydı kaldırır, numaralar tekrar kullanılmaz", async () => {
  const kv = fakeKv();
  for (const a of ["10 a", "20 b", "30 c"]) await cmdHarcama(a, ctx(kv));
  assert.match(await cmdHarcama("sil", ctx(kv)), /#3 silindi: 30 TL/);
  assert.match(await cmdHarcama("sil 1", ctx(kv)), /#1 silindi/);
  assert.match(await cmdHarcama("sil 9", ctx(kv)), /#9 numaralı kayıt yok/);
  assert.match(await cmdHarcama("15 d", ctx(kv)), /#4 /);
  assert.deepEqual((await month(kv, "harcama:2027-01")).items.map((x) => x.id), [2, 4]);
});

test("harcama: ay gecen ve ay YYYY-AA başka ayın özetini gösterir", async () => {
  const kv = fakeKv();
  await cmdHarcama("120 market 2026-12-30", ctx(kv));
  assert.match(await cmdHarcama("ay gecen", ctx(kv)), /2026-12[\s\S]*120 TL/);
  assert.match(await cmdHarcama("ay 2026-11", ctx(kv)), /Bu ay kayıt yok/);
  assert.match(await cmdHarcama("ay xyz", ctx(kv)), /anlayamadım/);
});

test("hafta: iki aya yayılan haftada iki anahtar okunur, en çok harcanan kategori çıkar", async () => {
  const kv = fakeKv();
  // Pazartesi 2026-12-28 ... Çarşamba 2027-01-06 değil: 2027-01-06 Çarşamba, haftanın pazartesisi 2027-01-04.
  const now = trToMs(2026, 12, 31, 20, 0);   // Perşembe: hafta 2026-12-28 .. 2026-12-31
  await cmdHarcama("100 market 2026-12-28", ctx(kv, now));
  await cmdHarcama("40 kahve 2026-12-29", ctx(kv, now));
  await cmdHarcama("70 kahve 2026-12-30", ctx(kv, now));
  await cmdHarcama("500 kira 2026-12-01", ctx(kv, now));   // haftanın dışında
  const w = await weekSpending(kv, ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]);
  assert.deepEqual([w.total, w.top.cat, w.top.kurus], [21000, "kahve", 11000]);
  const both = await weekSpending(fakeKv({
    "harcama:2026-12": JSON.stringify({ next: 2, items: [{ id: 1, day: "2026-12-31", kurus: 1000, cat: "a" }] }),
    "harcama:2027-01": JSON.stringify({ next: 2, items: [{ id: 1, day: "2027-01-01", kurus: 3000, cat: "b" }] }),
  }), ["2026-12-31", "2027-01-01"]);
  assert.deepEqual([both.total, both.top.cat], [4000, "b"]);
  assert.equal(await weekSpending(fakeKv(), ["2027-01-04"]), null);

  const text = await cmdWeek({ kv, now, schedule: null });
  assert.match(text, /💸 <b>Harcama<\/b>\nToplam · 210 TL\nEn çok · kahve \(110 TL\)/);
  assert.doesNotMatch(await cmdWeek({ kv: fakeKv(), now }), /Harcama/);   // kayıtsız hafta: bölüm yok
});

test("harcama: komut menüde, yardımda ve README'de", () => {
  assert.match(HELP, /\/harcama 85 yemek — /);
  const root = new URL("../../", import.meta.url);
  const menu = /setMyCommands" -H "Content-Type: application\/json" -d '([^']*)'/.exec(readFileSync(new URL("scripts/deploy_worker.sh", root), "utf8"));
  assert.ok(JSON.parse(menu[1]).commands.some((c) => c.command === "harcama"));
  assert.match(readFileSync(new URL("README.md", root), "utf8"), /\| `\/harcama 85 yemek` \|/);
});

test("harcama: yönelme eki ünsüz yumuşamasıyla köke döner", () => {
  const stems = { "yemeğe": "yemek", "kitaba": "kitap", "ilaca": "ilaç", "simide": "simit", "kahveye": "kahve", "çaya": "çay", "suya": "su", "markete": "market", "Spotify'a": "spotify" };
  for (const [word, stem] of Object.entries(stems)) assert.equal(dativeStem(word), stem, word);
  assert.equal(dativeStem("market"), null);
  // Ünlü uyumu tutmayan ya da yalın kalan adlar yönelme sanılmaz: "kira" -> "kir", "kahve" -> "kahv" olmaz
  for (const w of ["kira", "kahve", "pizza", "fatura", "sigorta"]) assert.equal(dativeStem(w), null, w);
});

test("harcama: yalın kategorili kayıt cümlesi adı bozmadan yazılır", () => {
  const cases = { "5000 TL kira ödedim": "5000 kira", "50 TL kahve harcadım": "50 kahve", "300 TL fatura ödedim": "300 fatura", "okula 20 TL verdim": "20 okul" };
  for (const [text, args] of Object.entries(cases)) assert.equal(harcamaRequest(text), args, text);
});

test("harcama: açık cümleler komuta çevrilir", () => {
  const cases = {
    "Yemeğe 150 lira harcadım.": "150 yemek",
    "Jarvis, dün markete 320,50 TL ödedim": "dun 320,50 market",
    "kahve için 45 TL harcadım": "45 kahve",
    "çaya ₺20 verdim": "20 çay",
    "150 TL'yi kitaba harcadım": "150 kitap",
    "Bu ay ne kadar harcadım?": "",
    "harcamalarımı göster": "",
    "Geçen ay ne kadar harcadım?": "ay gecen",
  };
  for (const [text, args] of Object.entries(cases)) assert.equal(harcamaRequest(text), args, text);
});

test("harcama: olumsuz, soru, birimsiz ya da belirsiz cümle kayıt açmaz", () => {
  for (const text of ["yemeğe 150 lira harcamadım", "markete 50 TL ödemedim", "taksiye 80 TL vermedim", "yemeğe 150 lira harcadım mı",
    "yemeğe 150 lira harcadım?", "50 dakika harcadım", "zamanımı boşa harcadım", "pazara 100 TL harcadım", "150 TL harcadım", "annemle yemeğe 150 TL harcadım"]) {
    assert.equal(harcamaRequest(text), null, text);
  }
});

test("harcama: cümleyle kayıt ve özet modelsiz çalışır", async () => {
  const sent = [], kv = fakeKv();
  const c = { chatId: 1, kv, now: NOW, send: async (t) => sent.push(t), ai: { chat: assert.fail } };
  await handleMessage({ chat: { id: 1 }, text: "yemeğe 150 lira harcadım" }, c);
  await handleMessage({ chat: { id: 1 }, text: "yemeğe 150 lira harcamadım" }, c);
  await handleMessage({ chat: { id: 1 }, text: "Bu ay ne kadar harcadım?" }, c);
  assert.match(sent[0], /<b>150 TL<\/b> · yemek/);
  assert.match(sent.at(-1), /Toplam: <b>150 TL/);
  assert.deepEqual((await month(kv, monthKey(NOW))).items.map((x) => x.cat), ["yemek"]);
});

// İnceleme düzeltmesi: noktalı gün tutara karışmaz
test("harcama: '5.12' gerisinde tutar varsa gün, yoksa tutardır; iki noktalı gün sorulur", async () => {
  const now = trToMs(2026, 12, 21, 12, 0);
  const first = async (args) => (await cmdHarcama(args, ctx(fakeKv(), now))).split("\n")[0];
  assert.match(await first("market 120 5.12"), /05\.12 · <b>120 TL<\/b> · market$/);
  assert.match(await first("5.12 30 simit"), /05\.12 · <b>30 TL<\/b> · simit$/);
  assert.match(await first("120 market 5.12"), /05\.12 · <b>120 TL<\/b> · market$/);
  assert.match(await first("5.12 simit"), /21\.12 · <b>5,12 TL<\/b> · simit$/);
  assert.match(await first("85.50 yemek"), /21\.12 · <b>85,50 TL<\/b> · yemek$/, "geçersiz ay: tutar");
  const kv = fakeKv();
  assert.match(await cmdHarcama("5.12 6.12 simit", ctx(kv, now)), /anlayamadım/);
  assert.equal(kv.values.size, 0);
});

// ---- Bütçe ----
import { BUTCE_KEY, monthSummary } from "../src/harcama.js";
const butce = (kv) => JSON.parse(kv.values.get(BUTCE_KEY) ?? "null");

test("bütçe: aylık ve kategori bütçesi ayarlanır, gösterilir, silinir; bozuk tutar reddedilir", async () => {
  const kv = fakeKv(), c = ctx(kv);
  assert.match(await cmdHarcama("butce", c), /Bütçe yok/);
  assert.match(await cmdHarcama("bütçe 3000", c), /Aylık bütçe 3\.000 TL/);
  assert.match(await cmdHarcama("butce Yemek 1.200", c), /yemek<\/b> bütçesi 1\.200 TL/);
  assert.deepEqual(butce(kv), { kat: { yemek: { ad: "yemek", kurus: 120000 } }, aylik: 300000 });
  for (const bad of ["butce 0", "butce abc 12x", "butce yemek 0", "butce bir iki uc"]) {
    assert.doesNotMatch(await cmdHarcama(bad, c), /🎯/, bad);
    assert.equal(butce(kv).aylik, 300000, bad);
  }
  assert.deepEqual(butce(kv).kat, { yemek: { ad: "yemek", kurus: 120000 } });
  await cmdHarcama("300 yemek", c);
  const status = await cmdHarcama("butce", c);
  assert.match(status, /Bütçe 3\.000 TL · kalan 2\.700 TL · günlük 103,84 TL/, "kalan 2.700 TL / 26 gün (6–31 Ocak)");
  assert.match(status, /• yemek: 300 TL \/ 1\.200 TL/);
  assert.match(await cmdHarcama("butce yemek sil", c), /kaldırıldı/);
  assert.match(await cmdHarcama("butce sil", c), /Aylık bütçe kaldırıldı/);
  assert.equal(kv.values.has(BUTCE_KEY), false, "boş bütçe anahtarı kalmaz");
  for (let i = 0; i < 20; i++) await cmdHarcama(`butce k${i} 10`, c);
  assert.match(await cmdHarcama("butce fazla 10", c), /En fazla 20/);
});

test("bütçe: %80 ve %100 uyarısı kaydın altında bir kez gelir; silinip altına inince yeniden gelir", async () => {
  const kv = fakeKv({ [BUTCE_KEY]: JSON.stringify({ aylik: 100000, kat: { yemek: { ad: "yemek", kurus: 30000 } } }) }), c = ctx(kv);
  assert.doesNotMatch(await cmdHarcama("200 yemek", c), /bütçe/i);
  assert.match(await cmdHarcama("50 yemek", c), /⚠️ yemek bütçesi %83 doldu: kalan 50 TL\./);
  assert.doesNotMatch(await cmdHarcama("10 yemek", c), /⚠️/, "aynı eşik ikinci kez söylenmez");
  const over = await cmdHarcama("60 yemek", c);
  assert.match(over, /⛔ yemek bütçesi 20 TL aşıldı\./);
  assert.doesNotMatch(over, /Aylık/, "aylık toplam 320 TL, %32");
  assert.match(await cmdHarcama("500 kira", c), /⚠️ Aylık bütçe %82 doldu: kalan 180 TL\./);
  assert.match(await cmdHarcama("180 kitap", c), /⛔ Aylık bütçe doldu\./);
  assert.doesNotMatch(await cmdHarcama("5 su", c), /⛔/);
  await cmdHarcama("sil", c); await cmdHarcama("sil", c); await cmdHarcama("sil", c);   // 5 su, 180 kitap, 500 kira
  assert.match(await cmdHarcama("600 kira", c), /⚠️ Aylık bütçe %92 doldu/, "silmeyle altına inildi, eşik yeniden");
});

test("bütçe: panel GET bütçe çubuğunu ve kategori sınırını, POST uyarıyı düz yazı olarak verir", async () => {
  const kv = fakeKv({ [BUTCE_KEY]: JSON.stringify({ aylik: 100000, kat: { yemek: { ad: "yemek", kurus: 30000 } } }) });
  await cmdHarcama("270 yemek", ctx(kv));
  const d = await monthSummary(kv, NOW);
  assert.deepEqual(d.budget, { pct: 27, text: "Bütçe 1.000 TL · kalan 730 TL · günlük 28,07 TL", over: false });
  assert.deepEqual(d.cats, [{ cat: "yemek", text: "270 TL", pct: 100, limit: "300 TL", limitPct: 90 }]);
  assert.equal((await monthSummary(fakeKv(), NOW)).budget, null);
});

test("bütçe: ayın son günü günlük hak kalanın tamamı; geçen aya bugünkü bütçe uygulanmaz; aşınca aşım yazılır", async () => {
  const last = trToMs(2027, 1, 31, 12, 0);
  const kv = fakeKv({ [BUTCE_KEY]: JSON.stringify({ aylik: 100000 }) });
  await cmdHarcama("400 market", ctx(kv, last));
  assert.match(await cmdHarcama("", ctx(kv, last)), /Bütçe 1\.000 TL · kalan 600 TL · günlük 600 TL/);
  const jan = await cmdHarcama("ay 2027-01", ctx(kv, trToMs(2027, 2, 3, 12, 0)));
  assert.match(jan, /Toplam: <b>400 TL<\/b>/);
  assert.doesNotMatch(jan, /Bütçe/, "bütçe sonradan değişmiş olabilir");
  await cmdHarcama("700 kira", ctx(kv, last));
  assert.match(await cmdHarcama("", ctx(kv, last)), /Bütçe 1\.000 TL · 100 TL aşıldı/);
});

test("bütçe: /hafta harcama bölümüne bütçe satırı ekler, kayıt yokken de", async () => {
  const kv = fakeKv({ [BUTCE_KEY]: JSON.stringify({ aylik: 300000 }) });
  assert.match(await cmdWeek({ kv, now: NOW }), /💸 <b>Harcama<\/b>\nOcak bütçesi 3\.000 TL · kalan 3\.000 TL · günlük 115,38 TL/);
  await cmdHarcama("100 yemek", ctx(kv));
  assert.match(await cmdWeek({ kv, now: NOW }), /Toplam · 100 TL\nEn çok · yemek \(100 TL\)\nOcak bütçesi 3\.000 TL · kalan 2\.900 TL/);
});

test("harcama: panel ayları bu aydan 12 ay geriye, yıl geçişiyle", () => {
  const m = panelMonths(trToMs(2027, 1, 15, 12));
  assert.equal(m.length, 13);
  assert.deepEqual([m[0], m[1], m[12]], ["2027-01", "2026-12", "2026-01"]);
});

test("bütçe: sonradan düşen bütçe geçmiş ayı 'aşıldı' göstermez; toplamlar ve bu ayın bütçesi kalır", async () => {
  // Kasım'da 3.000 TL bütçeyle 2.800 TL harcandı; Aralık'ta bütçe 2.000 TL'ye, yemek limiti 500 TL'ye indi
  const kv = fakeKv({
    [BUTCE_KEY]: JSON.stringify({ aylik: 200000, kat: { yemek: { ad: "yemek", kurus: 50000 } } }),
    "harcama:2026-11": JSON.stringify({ next: 3, items: [{ id: 1, day: "2026-11-03", kurus: 200000, cat: "kira" }, { id: 2, day: "2026-11-09", kurus: 80000, cat: "yemek" }] }),
    "harcama:2026-12": JSON.stringify({ next: 2, items: [{ id: 1, day: "2026-12-02", kurus: 60000, cat: "yemek" }] }),
  });
  const now = trToMs(2026, 12, 10, 12, 0);
  const past = await monthSummary(kv, now, "2026-11");
  assert.equal(past.budget, null);
  assert.deepEqual(past.cats.map((c) => [c.cat, c.text, c.pct, c.limit]), [["kira", "2.000 TL", 71, undefined], ["yemek", "800 TL", 29, undefined]]);
  assert.equal(past.totalText, "2.800 TL");
  const text = await cmdHarcama("ay gecen", ctx(kv, now));
  assert.match(text, /Toplam: <b>2\.800 TL<\/b>/);
  assert.match(text, /• yemek: 800 TL\n/, "kategori limiti yazılmaz");
  assert.doesNotMatch(text, /Bütçe|aşıldı/);
  // Bu ay değişmez
  const cur = await monthSummary(kv, now);
  assert.deepEqual(cur.budget, { pct: 30, text: "Bütçe 2.000 TL · kalan 1.400 TL · günlük 63,63 TL", over: false });
  assert.deepEqual(cur.cats.map((c) => [c.limit, c.limitPct]), [["500 TL", 120]]);
  assert.match(await cmdHarcama("", ctx(kv, now)), /Bütçe 2\.000 TL · kalan 1\.400 TL/);
});

test("bütçe: /hafta iki aya yayılınca toplam iki ayı, bütçe satırı bu ayı söyler; tutarlar aynı", async () => {
  const kv = fakeKv({ [BUTCE_KEY]: JSON.stringify({ aylik: 300000 }),
    "harcama:2026-11": JSON.stringify({ next: 2, items: [{ id: 1, day: "2026-11-30", kurus: 50000, cat: "market" }, { id: 2, day: "2026-11-29", kurus: 99900, cat: "eski" }] }),
    "harcama:2026-12": JSON.stringify({ next: 2, items: [{ id: 1, day: "2026-12-01", kurus: 2000, cat: "çay" }] }) });
  const text = await cmdWeek({ kv, now: trToMs(2026, 12, 1, 20, 0) });   // hafta 30.11 (Pzt) – 01.12
  assert.match(text, /💸 <b>Harcama<\/b>\nToplam · 520 TL \(Kasım ve Aralık\)\nEn çok · market \(500 TL\)\nAralık bütçesi 3\.000 TL · kalan 2\.980 TL · günlük 96,12 TL/);
  // Yıl geçişi: 28.12.2026 Pazartesi – 03.01.2027
  const y = fakeKv({ [BUTCE_KEY]: JSON.stringify({ aylik: 300000 }), "harcama:2026-12": JSON.stringify({ next: 2, items: [{ id: 1, day: "2026-12-31", kurus: 10000, cat: "yemek" }] }) });
  assert.match(await cmdWeek({ kv: y, now: trToMs(2027, 1, 3, 12, 0) }), /Toplam · 100 TL \(Aralık ve Ocak\)\nEn çok · yemek \(100 TL\)\nOcak bütçesi 3\.000 TL · kalan 3\.000 TL/);
  // Tek aylık hafta (07–09.12, harcama yok): ay eki yok, bütçe ayı yazılır
  const one = await cmdWeek({ kv, now: trToMs(2026, 12, 9, 20, 0) });
  assert.match(one, /💸 <b>Harcama<\/b>\nAralık bütçesi 3\.000 TL · kalan 2\.980 TL · günlük 129,56 TL/);
  assert.doesNotMatch(one, /Kasım/);
});

test("harcama ve bütçe: günlük yazım komuta çevrilir, olumsuz ve sorular çevrilmez", () => {
  const cases = {
    "yemege 145 tl verdim bugun": "bugun 145 yemek", "markete 90 TL ödedim dün": "dun 90 market",
    "bu ay ne kadar harcadim bi baksana": "", "geçen ay ne kadar gitti ya": "ay gecen", "gecen ay ne kadar gitti ya cok mu acildik": "ay gecen",
    "son harcamayi sil yanlis yazmistim": "sil", "bu ayki butcemi 4500 yap": "butce 4500",
    "yemek bütçesi 1500 olsun bu ay": "butce yemek 1500", "eğlence bütçesini kaldır artık": "butce eğlence sil",
    "aylık bütçemi sil": "butce sil", "bütçemden ne kadar kaldı": "butce",
  };
  for (const [text, args] of Object.entries(cases)) assert.equal(harcamaRequest(text), args, text);
  for (const text of ["bugun kahveye 80 lira vermedim hic para harcamadim ya", "bütçe koyma", "son harcamayı silme", "yemek bütçesi 1500 olsun mu?", "ocak bütçesi 5000 olsun", "genel bütçesi 5000 olsun", "Yemek bütçesi 2000 olsun çok mu", "bütçem 5000 TL olsun çok mu"]) assert.equal(harcamaRequest(text), null, text);
});
