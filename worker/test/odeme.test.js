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
  assert.equal((await checkOdeme(make(at(2027, 3, 14, 10, 2)).ctx)).skipped, "iş yok", "ödeme yoksa da");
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

// Cron'un KV okumaları: ödeme kaydı her turda, harcama ayı yalnız bu turun bildirim adayı varken
function counted(now, items, extra = {}) {
  const y = make(now, { [ODEME_KEY]: JSON.stringify({ next: 9, items }), ...extra });
  const reads = [], base = y.kv.get.bind(y.kv);
  y.kv.get = async (k) => { reads.push(k); return base(k); };
  y.kv.list = () => assert.fail("list çağrılmamalı");
  return { ...y, reads, harcama: () => reads.filter((k) => k.startsWith("harcama:")) };
}

test("ödeme (cron): bildirim adayı yoksa harcama okunmaz (geciken, uzak, akşamdan önceki bugün)", async () => {
  const item = (o) => ({ id: 1, ad: "kira", kurus: 500000, kat: "kira", paid: [], ...o });
  for (const [now, items, why] of [
    [at(2027, 3, 20, 19, 2), [item({ gun: 5 })], "bu ay günü geçmiş, ödenmemiş"],
    [at(2027, 3, 20, 19, 2), [item({ gun: 25 })], "5 gün sonra"],
    [at(2027, 3, 5, 18, 2), [item({ gun: 5 })], "bugün ama 19:00'dan önce"],
    [at(2027, 3, 20, 19, 2), [item({ gun: 21, paid: ["2027-03"] })], "yarınki ödenmiş"],
  ]) {
    const y = counted(now, items);
    assert.equal((await checkOdeme(y.ctx)).skipped, "iş yok", why);
    assert.deepEqual(y.reads, [ODEME_KEY], why);
  }
  // Panel ve Günüm'ün görünümü aynı kalır: geciken ve 7 gün içindeki ödeme yine görünür
  const v = counted(at(2027, 3, 20, 19, 2), [item({ gun: 5 }), item({ id: 2, ad: "internet", gun: 25 })]);
  assert.deepEqual((await duePayments(v.kv, v.ctx.now, 7)).map((x) => [x.id, x.overdue]), [[1, true], [2, false]]);
});

test("ödeme (cron): aday varken yalnız onun ayı okunur; ay ve yıl geçişinde yarının ayı", async () => {
  const kira = { id: 1, ad: "kira", kurus: 500000, kat: "kira", gun: 1, paid: [] };
  const march = counted(at(2027, 3, 31, 10, 2), [kira, { id: 2, ad: "eski", kurus: 100, kat: "x", gun: 3, paid: [] }]);
  assert.deepEqual(await checkOdeme(march.ctx), { sent: "1:once" });
  assert.deepEqual(march.harcama(), ["harcama:2027-04"], "Mart'ın geciken ödemesi Mart'ı okutmaz");
  const year = counted(at(2027, 12, 31, 10, 2), [kira]);
  assert.deepEqual(await checkOdeme(year.ctx), { sent: "1:once" });
  assert.deepEqual(year.harcama(), ["harcama:2028-01"]);
  // Harcamaya yazılmışsa aday düşer, okunan yine yalnız o ay
  const spentApril = counted(at(2027, 3, 31, 10, 2), [kira], { "harcama:2027-04": JSON.stringify({ next: 2, items: [{ id: 1, day: "2027-04-01", kurus: 500000, cat: "kira" }] }) });
  assert.equal((await checkOdeme(spentApril.ctx)).skipped, "iş yok");
  assert.deepEqual(spentApril.harcama(), ["harcama:2027-04"]);
  const evening = counted(at(2027, 3, 5, 19, 2), [{ ...kira, gun: 5 }]);
  assert.deepEqual(await checkOdeme(evening.ctx), { sent: "1:gun" });
  assert.deepEqual(evening.harcama(), ["harcama:2027-03"]);
});

test("ödeme (cron): harcama ayı okunamazsa ya da bozuksa bildirim gitmez; kayıt yoksa normal çalışır", async () => {
  const kira = { id: 1, ad: "kira", kurus: 500000, kat: "kira", gun: 1, paid: [] };
  for (const [bad, why] of [[new Error("kv"), "okuma hatası"], ["{bozuk", "bozuk JSON"], ['{"x":1}', "biçim dışı"]]) {
    const y = counted(at(2027, 3, 31, 10, 2), [kira]);
    const base = y.kv.get;
    y.kv.get = async (k) => { if (k === "harcama:2027-04") { if (bad instanceof Error) throw bad; return bad; } return base(k); };
    assert.equal((await checkOdeme(y.ctx)).skipped, "harcama okunamadı", why);
    assert.deepEqual([y.sent.length, y.kv.values.has(`${MARK_PREFIX}2027-03-31:1:once`)], [0, false], why);
  }
  const none = counted(at(2027, 3, 31, 10, 2), [kira]);   // harcama:2027-04 hiç yok
  assert.deepEqual(await checkOdeme(none.ctx), { sent: "1:once" });
  assert.deepEqual(none.harcama(), ["harcama:2027-04"]);
  // Günüm ve panel eskisi gibi boş ay sayar
  const view = counted(at(2027, 3, 31, 10, 2), [{ ...kira, paid: ["2027-03"] }]);
  const b = view.kv.get;
  view.kv.get = async (k) => { if (k.startsWith("harcama:")) throw new Error("kv"); return b(k); };
  assert.deepEqual((await duePayments(view.kv, view.ctx.now, 7)).map((x) => x.id), [1]);
});

test("ödeme listesi: geciken satır gerçek vadeyi yazar; 31'i kısa ayda ayın son günü; ödenmiş ve yaklaşan satırlar aynen; ek okuma yok", async () => {
  const items = [
    { id: 1, ad: "kira", kurus: 500000, kat: "kira", gun: 1, paid: [], bas: "2026-12-01" },
    { id: 2, ad: "netflix", kurus: 19999, kat: "abonelik", gun: 31, paid: [], bas: "2026-12-01" },
    { id: 3, ad: "spotify", kurus: 5900, kat: "abonelik", gun: 15, paid: ["2027-02"], bas: "2026-12-01" },
    { id: 4, ad: "aidat", kurus: 30000, kat: "ev", gun: 30, paid: [], bas: "2026-12-01" },
  ];
  const list = async (now) => {
    const { kv, ctx } = make(now, { [ODEME_KEY]: JSON.stringify({ next: 5, items }) });
    const reads = [];
    const get = kv.get.bind(kv);
    kv.get = async (k) => { reads.push(k); return get(k); };
    const text = await cmdOdeme("", ctx);
    assert.deepEqual(reads, [ODEME_KEY], "yalnız ödeme kaydı okunur");
    return text.split("\n").slice(1, 5);
  };
  // 10 Şubat 2027: kira 01.02 gecikti; 31'i ve 30'u Şubat'ta 28.02; spotify ödendi
  assert.deepEqual(await list(at(2027, 2, 10)), [
    "1. <b>kira</b> · 5.000 TL · ayın 1. günü · ⚠️ 01.02 ödenmedi",
    "2. <b>netflix</b> · 199,99 TL · ayın 31. günü · sıradaki 28.02",
    "3. <b>spotify</b> · 59 TL · ayın 15. günü · ✅ ödendi · sıradaki 15.03",
    "4. <b>aidat</b> · 300 TL · ayın 30. günü · sıradaki 28.02",
  ]);
  // Vade günü (28.02) henüz gecikme değil; 2028 artık yıl 29.02
  assert.match((await list(at(2027, 2, 28, 23, 0)))[1], /sıradaki 28\.02$/);
  assert.match((await list(at(2028, 2, 10)))[1], /sıradaki 29\.02$/);
  // Nisan'da 31'i → 30.04; ayın ortasında geciken satır kendi vadesini yazar
  const april = await list(at(2027, 4, 20));
  assert.equal(april[1], "2. <b>netflix</b> · 199,99 TL · ayın 31. günü · sıradaki 30.04");
  assert.equal(april[2], "3. <b>spotify</b> · 59 TL · ayın 15. günü · ⚠️ 15.04 ödenmedi");
  assert.equal(april[0], "1. <b>kira</b> · 5.000 TL · ayın 1. günü · ⚠️ 01.04 ödenmedi");
});

test("ödeme listesi: ödenmiş satır sıradaki vadeyi yazar; yıl geçişi, kısa ay ve önceden ödenmiş aylar atlanır; ek okuma yok", async () => {
  const pay = (id, ad, gun, paid) => ({ id, ad, kurus: 10000, kat: ad, gun, paid, bas: "2026-11-01" });
  const list = async (now, items) => {
    const { kv, ctx } = make(now, { [ODEME_KEY]: JSON.stringify({ next: 6, items }) });
    const reads = [];
    const get = kv.get.bind(kv);
    kv.get = async (k) => { reads.push(k); return get(k); };
    const text = await cmdOdeme("", ctx);
    assert.deepEqual(reads, [ODEME_KEY], "yalnız ödeme kaydı okunur");
    return text.split("\n").slice(1, 1 + items.length).map((l) => l.slice(l.indexOf("günü · ") + 7));
  };
  assert.deepEqual(await list(at(2026, 12, 22), [
    pay(1, "spotify", 22, ["2026-12"]),                  // Aralık ödendi → Ocak (yıl geçişi)
    pay(2, "kira", 1, ["2026-12", "2027-01"]),           // Ocak da önceden ödendi → Şubat
    pay(3, "netflix", 31, ["2026-12", "2027-01"]),       // 31'i, Şubat'ta 28.02
    pay(4, "aidat", 10, []),                             // ödenmemiş ve geciken satır aynı
    pay(5, "fatura", 28, []),                            // ödenmemiş ve yaklaşan satır aynı
  ]), [
    "✅ ödendi · sıradaki 22.01.2027",
    "✅ ödendi · sıradaki 01.02.2027",
    "✅ ödendi · sıradaki 28.02.2027",
    "⚠️ 10.12 ödenmedi",
    "sıradaki 28.12",
  ]);
  // Ocak'ta ödenen 31'i: Şubat'ın son günü; 2028 artık yıl 29.02
  assert.deepEqual(await list(at(2027, 1, 31), [pay(3, "netflix", 31, ["2027-01"])]), ["✅ ödendi · sıradaki 28.02"]);
  assert.deepEqual(await list(at(2028, 1, 31), [pay(3, "netflix", 31, ["2028-01"])]), ["✅ ödendi · sıradaki 29.02"]);
  // Şubat ve Mart önceden ödendiyse Nisan'ın son günü
  assert.deepEqual(await list(at(2027, 1, 31), [pay(3, "netflix", 31, ["2027-01", "2027-02", "2027-03"])]), ["✅ ödendi · sıradaki 30.04"]);
});

test("ödeme listesi: sıradaki vade başka yıldaysa yıl da yazılır, aynı yılda kısa tarih kalır; ek okuma yok", async () => {
  const pay = (gun, paid) => ({ id: 1, ad: "kira", kurus: 10000, kat: "kira", gun, paid, bas: "2026-01-01" });
  const row = async (now, item) => {
    const { kv, ctx } = make(now, { [ODEME_KEY]: JSON.stringify({ next: 2, items: [item] }) });
    const reads = [];
    const get = kv.get.bind(kv);
    kv.get = async (k) => { reads.push(k); return get(k); };
    const line = (await cmdOdeme("", ctx)).split("\n")[1];
    assert.deepEqual(reads, [ODEME_KEY], "yalnız ödeme kaydı okunur");
    return line.slice(line.indexOf("günü · ") + 7);
  };
  // Aralık ödendi: Ocak vadesi gelecek yıl
  assert.equal(await row(at(2026, 12, 5), pay(1, ["2026-12"])), "✅ ödendi · sıradaki 01.01.2027");
  // Kasım ödendi: Aralık vadesi aynı yıl, kısa tarih
  assert.equal(await row(at(2026, 11, 5), pay(31, ["2026-11"])), "✅ ödendi · sıradaki 31.12");
  // Kasım ve Aralık önceden işaretli: Ocak'a, yani gelecek yıla atlar
  assert.equal(await row(at(2026, 11, 5), pay(31, ["2026-11", "2026-12"])), "✅ ödendi · sıradaki 31.01.2027");
  // Ocak'ta: Şubat aynı yıl; Şubat–Aralık önceden işaretliyse gelecek yılın Ocak'ı
  assert.equal(await row(at(2027, 1, 10), pay(15, ["2027-01"])), "✅ ödendi · sıradaki 15.02");
  const all = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}`);
  assert.equal(await row(at(2027, 1, 10), pay(15, all)), "✅ ödendi · sıradaki 15.01.2028");
  // Bu ayın ödenmemiş ve geciken satırları kısa kalır
  assert.equal(await row(at(2026, 12, 5), pay(28, [])), "sıradaki 28.12");
  assert.equal(await row(at(2026, 12, 5), pay(1, [])), "⚠️ 01.12 ödenmedi");
});

test("düzenli ödeme cümleleri: ekleme, kayıtlı ödemeyi kapatma; olumsuz ve bilinmeyen null", async () => {
  const { odemeRequest } = await import("../src/odeme.js");
  const kv = { get: async () => JSON.stringify({ next: 3, items: [{ id: 1, ad: "yurt", kat: "yurt", kurus: 620000, gun: 5, paid: [] }, { id: 2, ad: "internet", kat: "internet", kurus: 30000, gun: 9, paid: [] }] }) };
  const cases = {
    "her ayin 5inde 6200 lira yurt kirasi var ekle": "ekle yurt 6200 5", "ayın 31inde 189 tl müzik aboneliği var eğlence kategorisine yaz": "ekle müzik 189 31 eğlence",
    "yurt kirasini odedim bu ay": "odedim 1", "bu ay odenmemis faturam ya da düzenli odemem var mi": "",
    "internet faturasini daha odemedim odedim yazma sakın": null, "su faturasını ödedim": null, "yurt kirasını ödedim mi?": null,
  };
  for (const [text, args] of Object.entries(cases)) assert.equal(await odemeRequest(text, async () => JSON.parse(await kv.get())), args, text);
});
