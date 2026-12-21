import test from "node:test";
import assert from "node:assert/strict";
import { cmdHarcama, dativeStem, fmtTl, harcamaRequest, monthKey, parseAmount, weekSpending } from "../src/harcama.js";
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
