import assert from "node:assert/strict";
import { test } from "node:test";
import { cmdDosya, dosyaGeldi, dosyaRequest, kelimeler } from "../src/dosya.js";
import { handleMessage } from "../src/index.js";
import { quotaDay } from "../src/kota.js";
import { HELP, trToMs } from "../src/logic.js";
import { DOSYA_OPS, MAX_PARCA, PARCA_HARF, parcala } from "../src/pc_is_dosya.js";

const NOW = trToMs(2026, 11, 26, 15, 0);
const PDF = "# a.pdf\n## Contents\n### Page 1\nThe Laplace transform converts an equation. e^(-st)\n\n\n\n### Page 2\n\n\n### Page 3\nA capacitor charges with time constant RC.\n";
const SLAYT = "# b.pptx\n\n<!-- Slide number: 1 -->\n\nMidterm exam counts for 30 percent.\n\n<!-- Slide number: 2 -->\n\nLate reports lose 10 points.";

// Kavram vektörü: Türkçe soru ile İngilizce metin aynı yöne düşer (gerçek model yerine)
const KAVRAM = [/laplace|dönüşüm/i, /capacitor|kondansatör/i, /midterm|vize/i];
const vektor = (t) => [...KAVRAM.map((re) => (re.test(t) ? 1 : 0)), 0.1];

function make({ use = { n: 0 }, metin = PDF, talk = async () => "Tanım budur [1].", run, canvas = null, indir } = {}) {
  const data = new Map(), sorulan = [], cache = new Map();
  const storage = {
    async get(k) { return structuredClone(data.get(k)); },
    async put(k, v) { assert.ok(JSON.stringify(v).length < 2e6); data.set(k, structuredClone(v)); },
    async delete(k) { assert.ok([k].flat().length <= 128); for (const x of [k].flat()) data.delete(x); },
  };
  const hub = { state: { storage }, env: { AI: { run: run ?? (async (_, { text }) => ({ data: text.map(vektor) })) } } };
  const call = async (op, body = {}) => DOSYA_OPS[op](hub, JSON.parse(JSON.stringify(body)));
  return {
    now: NOW, data, sorulan, hub, chatId: "1", canvas, kota: [],
    quota: async () => ({ day: quotaDay(NOW), ...use }),
    anlam: { embed: async (texts) => texts.map(vektor), call },
    ai: { talk: async (m) => { sorulan.push(m); return talk(m); } },
    tgFile: async () => new Uint8Array([1]),
    cache: { get: async (k) => cache.get(k) ?? null, put: async (k, v) => void cache.set(k, v) },
    dosya: { call, gom: () => call("dosyagom"), oku: async () => (typeof metin === "function" ? metin() : metin), indir: indir ?? (async () => new Uint8Array([1])) },
  };
}
const gonder = (ctx, ad = "a.pdf", caption = "") => dosyaGeldi({ file_id: "f", file_name: ad, file_size: 10 }, caption, ctx);

test("dosya: metin sayfa ve slayta bölünür, uzun sayfa hiçbir şey kaybetmeden parçalanır", () => {
  assert.deepEqual(parcala(PDF).map((p) => p.s), [1, 3]);
  assert.match(parcala(PDF)[0].m, /e\^\(-st\)/);
  assert.deepEqual(parcala(SLAYT).map((p) => p.s), [1, 2]);
  assert.equal(parcala("Sayfasız düz bir metin dosyası")[0].s, null);
  const uzun = Array.from({ length: 900 }, (_, i) => `kelime${i}${i % 9 ? "" : "."}`).join(" ");
  const p = parcala(`### Page 4\n${uzun}`);
  assert.ok(p.length > 5 && p.every((x) => x.s === 4 && x.m.length <= PARCA_HARF));
  assert.equal(p.map((x) => x.m).join(" "), uzun);
  assert.equal(parcala("x".repeat(2500)).map((x) => x.m).join(""), "x".repeat(2500));
});

test("dosya: Türkçe soru İngilizce sayfayı bulur, cevap dosya ve sayfayla kaynak gösterir", async () => {
  const ctx = make();
  assert.match(await gonder(ctx, "a.pdf", "EE201"), /EE201 · a\.pdf \(3 sayfa\)/);
  const r = await cmdDosya("dönüşüm neye yarar", ctx);
  assert.match(r, /Tanım budur \[1\]\.[\s\S]*<b>Kaynak<\/b>\n\[1\] EE201 · a\.pdf, s\. 1$/);
  assert.match(ctx.sorulan[0][1].content, /\[1\] EE201, a\.pdf, s\. 1\nThe Laplace/);
});

test("dosya: listede olmayan kaynak numarası silinir, metin ve ad kaçırılır", async () => {
  const ctx = make({ talk: async () => "<b>x</b> [1, 9] [7]" });
  await gonder(ctx, "<i>.pdf");
  const r = await cmdDosya("laplace", ctx);
  assert.match(r, /&lt;b&gt;x&lt;\/b&gt; \[1\] \n/);
  assert.doesNotMatch(r, /\[7\]|\[9\]|<i>/);
});

test("dosya: kota doluyken gömme yok, kelimeyle bulur; model susarsa bölümler gösterilir", async () => {
  const ctx = make({ use: { n: 9000 }, talk: async () => { throw new Error("kota"); }, run: () => assert.fail("gömülmemeli") });
  ctx.anlam.embed = () => assert.fail("gömülmemeli");
  await gonder(ctx);
  assert.match(await cmdDosya("capacitor nedir", ctx), /Cevabı yazamadım[\s\S]*a\.pdf, s\. 3<\/b>\nA capacitor/);
  assert.match(await cmdDosya("fotosentez", ctx), /bulamadım.*kelimeyle/);
});

test("dosya: ders adı ve numara aramayı daraltır", async () => {
  const ctx = make({ metin: PDF });
  await gonder(ctx, "a.pdf", "EE201");
  await gonder(ctx, "b.pdf", "EE305");
  await cmdDosya("EE 305 laplace nedir", ctx);
  await cmdDosya("1: laplace nedir", ctx);
  assert.doesNotMatch(ctx.sorulan[0][1].content, /a\.pdf/);
  assert.doesNotMatch(ctx.sorulan[1][1].content, /b\.pdf/);
  assert.match(await cmdDosya("9: laplace", ctx), /Bu numarada dosya yok/);
});

test("dosya: yeniden gelen dosya eskisinin yerine geçer, silinenin hiçbir kaydı kalmaz", async () => {
  const ctx = make();
  await gonder(ctx);
  assert.match(await gonder(ctx), /<b>2\.<\/b>.*eskisi yenilendi/);
  assert.deepEqual([...ctx.data.keys()].sort(), ["dosya:liste", "dosya:m:2:0", "dosya:v:2:0"]);
  assert.match(await cmdDosya("sil 2", ctx), /silindi/);
  assert.deepEqual([...ctx.data.keys()], ["dosya:liste"]);
  assert.match(await cmdDosya("sil", ctx), /Bu numarada/);
});

test("dosya: gömülürken silinen dosyanın vektörü yazılmaz", async () => {
  let ctx;
  ctx = make({ run: async (_, { text }) => { await DOSYA_OPS.dosyasil(ctx.hub, { id: 1 }); return { data: text.map(vektor) }; } });
  await gonder(ctx);
  assert.deepEqual([...ctx.data.keys()], ["dosya:liste"]);
});

test("dosya: gömme hatası ve kota bitişi döngüye girmez, kota bildirilir", async () => {
  let n = 0;
  const ctx = make({ run: async () => { n += 1; throw new Error("3036: daily free allocation"); } });
  assert.match(await gonder(ctx), /Dosyayı okudum/);
  assert.equal(n, 1);
  assert.deepEqual((await ctx.dosya.gom()).kota, { full: true });
});

test("dosya: uzun dosya kesilir ve söylenir, taranmış ve bozuk dosya açıkça reddedilir", async () => {
  const uzun = Array.from({ length: MAX_PARCA + 20 }, (_, i) => `### Page ${i + 1}\nsayfa metni ${i}`).join("\n");
  const ctx = make({ metin: uzun });
  assert.match(await gonder(ctx), new RegExp(`ilk ${MAX_PARCA} sayfa; dosya uzun`));
  assert.match(await gonder(make({ metin: "# t.pdf\n## Contents\n### Page 1\n\n\n### Page 2\n" })), /Taranmış/);
  assert.match(await gonder(make({ metin: () => { throw new Error("x"); } })), /okuyamadım/);
  assert.match(await dosyaGeldi({ file_id: "f", file_name: "a.pdf", file_size: 16 * 1024 * 1024 }, "", ctx), /çok büyük/);
});

test("dosya: açıklaması soru olan dosya kaydedilir ve hemen cevaplanır", async () => {
  const ctx = make();
  const r = await gonder(ctx, "a.pdf", "bunu özetle");
  assert.match(r, /✓ <b>1\.<\/b> a\.pdf[\s\S]*Tanım budur/);
});

test("dosya: özet aramayla değil dosyanın başından sonuna bakar, uzun dosyada bunu söyler", async () => {
  const ctx = make({ metin: Array.from({ length: 40 }, (_, i) => `### Page ${i + 1}\nsayfa metni ${i}`).join("\n") });
  await gonder(ctx);
  assert.match(await cmdDosya("1: özetini çıkar", ctx), /40 bölümün baştan sona seçilmiş 14 tanesine/);
  const icerik = ctx.sorulan[0][1].content;
  assert.match(icerik, /s\. 1\n[\s\S]*s\. 38\n/);
  assert.doesNotMatch(await cmdDosya("1: metni özetle", ctx), /baştan sona/);
});

test("dosya: Canvas listesi, dosyalar kapalıysa modüller, numarayla alma", async () => {
  const yollar = [];
  const canvas = async (p) => {
    yollar.push(p);
    if (p.startsWith("courses?")) return [{ id: 5, course_code: "EE201" }];
    if (p.includes("/files?")) throw new Error("canvas 403");
    if (p.includes("/modules")) return [{ items: [{ type: "File", content_id: 77, title: "hafta1.pdf" }, { type: "Page", title: "x" }, { type: "File", content_id: 78, title: "film.mp4" }] }];
    return { id: 77, size: 10, url: "https://ornek.test/f" };
  };
  const ctx = make({ canvas });
  assert.match(await cmdDosya("al 1", ctx), /Önce dersin/);
  const liste = await cmdDosya("canvas ee201", ctx);
  assert.match(liste, /1\. hafta1\.pdf/);
  assert.doesNotMatch(liste, /film/);
  assert.match(await cmdDosya("al 2", ctx), /1 ile 1 arasında/);
  assert.match(await cmdDosya("al 1", ctx), /EE201 · hafta1\.pdf/);
  assert.equal(yollar.at(-1), "courses/5/files/77");
  assert.match(await cmdDosya("al 1", { ...ctx, dosya: { ...ctx.dosya, indir: async () => { throw new Error("x"); } } }), /indiremedim/);
});

test("dosya: cümleler yalnız dosya varken ve açık soruyken tanınır", async () => {
  const ctx = make(), soru = "Ders notlarımda laplace nerede geçiyor?";
  assert.equal(await dosyaRequest(soru, ctx), null);   // dosya yok: sohbete gider
  await gonder(ctx);
  for (const t of [soru, "slaytlarda vize yüzdesi kaç", "pdf'te kondansatör nasıl anlatılmış"]) assert.equal(await dosyaRequest(t, ctx), t);
  assert.equal(await dosyaRequest("ders dosyalarım neler", ctx), "liste");
  assert.equal(await dosyaRequest("Canvas'taki EE201 dosyalarını listele", ctx), "canvas EE201");
  for (const t of ["notlarım nasıl", "yarın slaytlara bak diye hatırlat", "ders notlarımda düşüş var mı", "slaytlarda eksik var, hatırlat olur mu?", "bilgisayardaki pdf'te ne var", "slaytlarda çalıştım"]) {
    assert.equal(await dosyaRequest(t, ctx), null, t);
  }
  assert.deepEqual(kelimeler("Ders notlarımda Laplace dönüşümü nerede?"), ["laplace", "donusumu"]);
});

test("dosya: Telegram'dan gelen belge kaydedilir, bağlı değilse komut kurulu değil der", async () => {
  const ctx = make(), sent = [];
  Object.assign(ctx, { send: async (t) => { sent.push(t); return true; }, telegram: true, kv: { get: async () => null, put: async () => {}, delete: async () => {} } });
  await handleMessage({ chat: { id: 1 }, document: { file_id: "f", file_name: "Ders.PDF", mime_type: "application/pdf" }, caption: "EE201" }, ctx);
  assert.match(sent.join("\n"), /EE201 · Ders\.PDF/);
  assert.match(await cmdDosya("", { ...ctx, dosya: null }), /bu kurulumda yok/);
  assert.match(HELP, /\/dosya/);
});
