import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MARK_PREFIX, ODEME_KEY, checkOdeme, cmdOdeme, dueDay, dueKey, duePayments } from "../src/odeme.js";
import { BUTCE_KEY, cmdHarcama } from "../src/harcama.js";
import { handleMessage } from "../src/index.js";
import { HELP, PENDING_KEY, trToMs } from "../src/logic.js";

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}
const at = (y, m, d, hh = 12, mm = 3) => trToMs(y, m, d, hh, mm);
function make(now, init) {
  const kv = fakeKv(init), sent = [];
  return { kv, sent, ctx: { now, kv, chatId: 1, send: async (t) => { sent.push(t); return true; } } };
}
const saved = (kv) => JSON.parse(kv.values.get(ODEME_KEY));
const month = (kv, ym) => JSON.parse(kv.values.get(`harcama:${ym}`) ?? "null");

test("ödeme: kısa ayda ayın son günü (31 → Şubat 28/29, Nisan 30)", () => {
  assert.equal(dueDay(31, 2027, 2), 28);
  assert.equal(dueDay(31, 2028, 2), 29);
  assert.equal(dueDay(30, 2027, 2), 28);
  assert.equal(dueDay(31, 2027, 4), 30);
  assert.equal(dueDay(15, 2027, 2), 15);
  assert.equal(dueKey({ gun: 31 }, "2027-02"), "2027-02-28");
});

test("ödeme: ekle, listele, sil; bozuk girdi ve çift ad reddedilir", async () => {
  const { ctx, kv } = make(at(2027, 3, 10));
  assert.match(await cmdOdeme("", ctx), /Düzenli ödeme yok/);
  assert.match(await cmdOdeme("ekle kira 5000 1", ctx), /#1 <b>kira<\/b> · 5\.000 TL · her ayın 1\. günü/);
  assert.match(await cmdOdeme("ekle 230 Netflix 31 eglence", ctx), /kısa aylarda ayın son günü/);
  assert.deepEqual(saved(kv).items[1], { id: 2, ad: "netflix", kurus: 23000, kat: "eglence", gun: 31, paid: [], bas: "2027-03-10" });
  for (const bad of ["ekle kira 100 2", "ekle su 0 1", "ekle su 50 32", "ekle su 50", "ekle 12 50 3", "ekle su abc 3"]) {
    assert.doesNotMatch(await cmdOdeme(bad, ctx), /💳 #/, bad);
  }
  assert.equal(saved(kv).items.length, 2);
  const list = await cmdOdeme("", ctx);
  assert.match(list, /1\. <b>kira<\/b> · 5\.000 TL · ayın 1\. günü · eklenmeden önceydi/, "10 Mart'ta eklenen 1'i ödemesi gecikmiş sayılmaz");
  assert.match(list, /2\. <b>netflix<\/b> · 230 TL · ayın 31\. günü · sıradaki 31\.03/);
  assert.match(await cmdOdeme("sil netflix", ctx), /kaldırıldı/);
  assert.deepEqual(saved(kv).items.map((x) => x.id), [1]);
});

test("ödeme: ödedim harcamaya yazar, bütçe uyarısını ekler, aynı ay ikinci kez yazmaz", async () => {
  const { ctx, kv } = make(at(2027, 3, 10), { [BUTCE_KEY]: JSON.stringify({ aylik: 600000 }) });
  await cmdOdeme("ekle kira 5000 1 ev", ctx);
  const r = await cmdOdeme("odedim kira 2027-03", ctx);
  assert.match(r, /✅ <b>kira<\/b> 2027-03 ödendi · 5\.000 TL harcamaya yazıldı \(#1, ev\)/);
  assert.match(r, /⚠️ Aylık bütçe %83 doldu/);
  assert.deepEqual(month(kv, "2027-03").items, [{ id: 1, day: "2027-03-10", kurus: 500000, cat: "ev", note: "kira" }]);
  assert.match(await cmdOdeme("odedim 1", ctx), /2027-03 için zaten ödendi; yeniden yazmadım. Gelecek ayınki için: <code>\/odeme odedim 1 2027-04<\/code>/, "ikinci kez yazmak gelecek ayı ödemez");
  assert.equal(month(kv, "2027-03").items.length, 1);
  assert.match(await cmdOdeme("odedim 1 2027-01", ctx), /Yalnız geçen ayın, bu ayın ya da gelecek ayın/);
  assert.match(await cmdOdeme("", ctx), /✅ ödendi/);
});

test("ödeme (cron): bir gün önce 10:00'dan sonra bir kez hatırlatır; ödendiyse hatırlatmaz", async () => {
  const init = { [ODEME_KEY]: JSON.stringify({ next: 2, items: [{ id: 1, ad: "telefon", kurus: 30000, kat: "fatura", gun: 15, paid: [] }] }) };
  const y = make(at(2027, 3, 14, 9, 55), init);
  assert.equal((await checkOdeme(y.ctx)).skipped, "saat");
  y.ctx.now = at(2027, 3, 14, 10, 0);
  assert.equal((await checkOdeme(y.ctx)).skipped, "otobüs taraması turu");
  y.ctx.now = at(2027, 3, 14, 10, 2);
  assert.deepEqual(await checkOdeme(y.ctx), { sent: "1:once" });
  assert.equal(y.sent[0], "💳 Yarın <b>telefon</b> ödemesi: 300 TL.");
  y.ctx.now = at(2027, 3, 14, 15, 2);
  assert.equal((await checkOdeme(y.ctx)).skipped, "iş yok");
  assert.equal(y.kv.values.has(PENDING_KEY), false, "hatırlatma onay beklemez");
  const paid = make(at(2027, 3, 14, 10, 2), { [ODEME_KEY]: JSON.stringify({ next: 2, items: [{ id: 1, ad: "telefon", kurus: 30000, kat: "fatura", gun: 15, paid: ["2027-03"] }] }) });
  assert.equal((await checkOdeme(paid.ctx)).skipped, "iş yok");
  assert.equal((await checkOdeme(make(at(2027, 3, 14, 10, 2)).ctx)).skipped, "ödeme yok");
});

test("ödeme (cron): ayın 1'indeki ödeme önceki ayın son günü hatırlatılır, yarının ayına bakılır", async () => {
  const item = (paid) => ({ [ODEME_KEY]: JSON.stringify({ next: 2, items: [{ id: 1, ad: "kira", kurus: 500000, kat: "kira", gun: 1, paid }] }) });
  const march = make(at(2027, 3, 31, 10, 2), item(["2027-03"]));   // Mart ödendi, Nisan ödenmedi
  assert.deepEqual(await checkOdeme(march.ctx), { sent: "1:once" });
  const april = make(at(2027, 3, 31, 10, 2), item(["2027-04"]));   // Nisan peşin ödenmiş
  assert.equal((await checkOdeme(april.ctx)).skipped, "iş yok");
  // 31'ine kurulu ödeme Şubat'ta 28'inde: 27 Şubat hatırlatma, 28 Şubat soru
  const feb = make(at(2027, 2, 27, 10, 2), { [ODEME_KEY]: JSON.stringify({ next: 2, items: [{ id: 1, ad: "netflix", kurus: 23000, kat: "eglence", gun: 31, paid: [] }] }) });
  assert.deepEqual(await checkOdeme(feb.ctx), { sent: "1:once" });
  feb.ctx.now = at(2027, 2, 28, 19, 4);
  assert.deepEqual(await checkOdeme(feb.ctx), { sent: "1:gun" });
});

test("ödeme (cron): o gün 19:00'dan sonra sorar, bekleyen onayı ezmez", async () => {
  const init = { [ODEME_KEY]: JSON.stringify({ next: 2, items: [{ id: 1, ad: "kira", kurus: 500000, kat: "kira", gun: 5, paid: [] }] }) };
  const y = make(at(2027, 3, 5, 18, 58), init);
  assert.equal((await checkOdeme(y.ctx)).skipped, "iş yok", "19:00'dan önce sorulmaz");
  y.ctx.now = at(2027, 3, 5, 19, 2);
  assert.deepEqual(await checkOdeme(y.ctx), { sent: "1:gun" });
  assert.match(y.sent[0], /💳 <b>kira<\/b> \(5\.000 TL\) bugün\. Ödedin mi\?/);
  assert.deepEqual(JSON.parse(y.kv.values.get(PENDING_KEY)), { odeme: { id: 1, ay: "2027-03" } });
  assert.ok(y.kv.values.has(`${MARK_PREFIX}2027-03-05:1:gun`));
  y.kv.values.delete(PENDING_KEY);
  y.ctx.now = at(2027, 3, 5, 19, 32);
  assert.equal((await checkOdeme(y.ctx)).skipped, "iş yok", "aynı gün ikinci soru yok");
  const busy = make(at(2027, 3, 5, 19, 2), { ...init, [PENDING_KEY]: JSON.stringify({ command: "yedek", args: "onayla" }) });
  assert.equal((await checkOdeme(busy.ctx)).skipped, "başka onay bekliyor");
  assert.equal(JSON.parse(busy.kv.values.get(PENDING_KEY)).command, "yedek");
  assert.equal(busy.sent.length, 0);
});

test("ödeme: 'ödedim' yapay zekâ olmadan sorunun ayına yazar (gece yarısından sonra da), 'hayır' yazmaz", async () => {
  const init = () => ({ [ODEME_KEY]: JSON.stringify({ next: 2, items: [{ id: 1, ad: "kira", kurus: 500000, kat: "kira", gun: 31, paid: [] }] }) });
  const y = make(at(2027, 3, 31, 23, 2), init());
  await checkOdeme(y.ctx);
  y.ctx.now = at(2027, 4, 1, 0, 30);
  await handleMessage({ chat: { id: 1 }, text: "Ödedim." }, y.ctx);
  assert.deepEqual(saved(y.kv).items[0].paid, ["2027-03"]);
  assert.match(y.sent.at(-1), /kira<\/b> 2027-03 ödendi/);
  assert.equal(month(y.kv, "2027-04").items[0].kurus, 500000, "harcama ödendiği güne yazılır");
  const n = make(at(2027, 3, 31, 19, 2), init());
  await checkOdeme(n.ctx);
  await handleMessage({ chat: { id: 1 }, text: "hayır" }, n.ctx);
  assert.match(n.sent.at(-1), /ödenmedi olarak kaldı/);
  assert.deepEqual(saved(n.kv).items[0].paid, []);
  assert.equal(n.kv.values.has("harcama:2027-03"), false);
});

test("ödeme: yardımda, komut menüsünde ve README'de", () => {
  assert.match(HELP, /\/odeme — /);
  const root = new URL("../../", import.meta.url);
  assert.match(readFileSync(new URL("scripts/deploy_worker.sh", root), "utf8"), /"command":"odeme"/);
  assert.match(readFileSync(new URL("README.md", root), "utf8"), /`\/odeme ekle kira 5000 1`/);
});

test("ödeme: harcamaya elle yazılmış kira ikinci kez yazılmaz, hatırlatılmaz, sorulmaz", async () => {
  const init = () => ({ [ODEME_KEY]: JSON.stringify({ next: 2, items: [{ id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: 5, paid: [] }] }) });
  const y = make(at(2027, 3, 4, 9, 3), init());
  await handleMessage({ chat: { id: 1 }, text: "5000 TL kira ödedim" }, y.ctx);   // yapay zekâsız kayıt cümlesi
  assert.deepEqual(month(y.kv, "2027-03").items.map((i) => [i.kurus, i.cat]), [[500000, "kira"]]);
  y.ctx.now = at(2027, 3, 4, 10, 2);
  assert.equal((await checkOdeme(y.ctx)).skipped, "iş yok", "yarınki kira hatırlatılmaz");
  y.ctx.now = at(2027, 3, 5, 19, 2);
  assert.equal((await checkOdeme(y.ctx)).skipped, "iş yok", "akşam sorulmaz");
  assert.equal(y.kv.values.has(PENDING_KEY), false);
  assert.match(await cmdOdeme("odedim kira", y.ctx), /zaten vardı; yeniden yazmadım/);
  assert.equal(month(y.kv, "2027-03").items.length, 1);
  assert.deepEqual(saved(y.kv).items[0].paid, ["2027-03"]);
  // Başka tutar ya da kategori eşleşme sayılmaz
  const z = make(at(2027, 3, 5, 19, 2), { ...init(), "harcama:2027-03": JSON.stringify({ next: 2, items: [{ id: 1, day: "2027-03-01", kurus: 450000, cat: "kira" }] }) });
  assert.deepEqual(await checkOdeme(z.ctx), { sent: "1:gun" });
});

test("ödeme: yaklaşanlar ay geçişini, kısa ayı ve gecikeni verir; ödenen ya da harcamada olan düşer", async () => {
  const items = [
    { id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: 1, paid: ["2027-03"] },
    { id: 2, ad: "netflix", kurus: 23000, kat: "eglence", gun: 31, paid: [] },
    { id: 3, ad: "telefon", kurus: 30000, kat: "fatura", gun: 10, paid: [] },
    { id: 4, ad: "spor", kurus: 40000, kat: "spor", gun: 12, paid: [] },
  ];
  const { ctx } = make(at(2027, 3, 29), { [ODEME_KEY]: JSON.stringify({ next: 5, items }),
    "harcama:2027-03": JSON.stringify({ next: 2, items: [{ id: 1, day: "2027-03-12", kurus: 40000, cat: "spor" }] }) });
  const rows = (list) => list.map((x) => [x.id, x.ay, x.day, x.overdue]);
  assert.deepEqual(rows(await duePayments(ctx.kv, ctx.now, 7)), [
    [3, "2027-03", "2027-03-10", true],    // bu ay günü geçti, ödenmedi
    [2, "2027-03", "2027-03-31", false],
    [1, "2027-04", "2027-04-01", false],   // Mart ödendi; Nisan kirası pencereye girer
  ]);
  const feb = rows(await duePayments(ctx.kv, at(2027, 2, 27), 1));
  assert.deepEqual(feb.at(-1), [2, "2027-02", "2027-02-28", false], "31'i Şubat'ta 28'inde");
  assert.deepEqual(await duePayments(make(at(2027, 3, 29)).ctx.kv, at(2027, 3, 29), 7), [], "ödeme yoksa boş");
});

test("ödeme: gelecek ayın ödemesi erken işaretlenir; bu ayın aynı tutarlı harcaması eşleşme sayılmaz", async () => {
  const { ctx, kv } = make(at(2027, 3, 29));
  await cmdOdeme("ekle kira 5000 1", ctx);   // 29 Mart'ta eklendi: 1 Mart gecikmiş sayılmaz, sıradaki 1 Nisan
  await kv.put("harcama:2027-03", JSON.stringify({ next: 2, items: [{ id: 1, day: "2027-03-01", kurus: 500000, cat: "kira" }] }));
  assert.match(await cmdOdeme("odedim kira", ctx), /kira<\/b> 2027-04 ödendi · 5\.000 TL harcamaya yazıldı \(#2, kira\)/);
  assert.deepEqual(saved(kv).items[0].paid, ["2027-04"]);
  assert.deepEqual(saved(kv).items[0].harc, { "2027-04": "2027-03:2" });
  ctx.now = at(2027, 3, 31, 10, 2);
  assert.equal((await checkOdeme(ctx)).skipped, "iş yok", "erken ödenen Nisan kirası hatırlatılmaz");
  assert.deepEqual(await duePayments(kv, ctx.now, 7), []);
  // Panel satırı ayı açıkça gönderir; gelecek ay kabul, iki ay sonrası değil
  assert.match(await cmdOdeme("odedim kira 2027-05", ctx), /Yalnız geçen ayın, bu ayın ya da gelecek ayın/);
});

test("ödeme: yazdığı harcama silinince o ay yeniden ödenmemiş olur; başka harcama silmek dokunmaz", async () => {
  const { ctx, kv } = make(at(2027, 3, 3));
  await cmdOdeme("ekle kira 5000 5", ctx);
  await cmdHarcama("50 yemek", ctx);
  assert.match(await cmdOdeme("odedim kira", ctx), /2027-03 ödendi/);
  assert.match(await cmdHarcama("sil 1", ctx), /^🗑 #1 silindi/);
  assert.doesNotMatch(await cmdHarcama("", ctx), /artık ödenmemiş/);
  assert.deepEqual(saved(kv).items[0].paid, ["2027-03"], "yemek kaydını silmek ödemeye dokunmaz");
  const r = await cmdHarcama("sil", ctx);   // son kayıt: kira
  assert.match(r, /5\.000 TL · kira[\s\S]*💳 kira ödemesi artık ödenmemiş görünüyor/);
  assert.deepEqual(saved(kv).items[0].paid, []);
  assert.deepEqual(saved(kv).items[0].harc, {});
  ctx.now = at(2027, 3, 4, 10, 2);
  assert.deepEqual(await checkOdeme(ctx), { sent: "1:once" }, "hatırlatma yeniden gelir");
});
