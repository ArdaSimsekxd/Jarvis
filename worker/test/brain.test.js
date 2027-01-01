import assert from "node:assert/strict";
import { test } from "node:test";
import { handleMessage } from "../src/index.js";
import {
  AI_DOWN, HISTORY_KEY, PENDING_KEY, PLAN_SCHEMA, converse, leakedAction, mailNumber, parsePlan, plannerPrompt, rescueAction, stopRescue, toSteps,
} from "../src/brain.js";
import { reminderRequest } from "../src/beyin_adimlar.js";
import { STATE_KEY } from "../src/fitness.js";
import { MAIL_KEY, formatMails, listNumber, splitText, stems, trToMs } from "../src/logic.js";

const NOW = trToMs(2026, 11, 14, 11, 10);   // Cumartesi 14.11.2026 11:10

function fakeKv() {
  const store = new Map();
  const values = new Map();
  return {
    store, values,
    async put(key, value, opts) { store.set(key, opts?.metadata); values.set(key, value); },
    async get(key) { return values.get(key) ?? null; },
    async delete(key) { store.delete(key); values.delete(key); },
    async list({ prefix }) {
      const keys = [...store.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name, metadata: store.get(name) }));
      return { keys, list_complete: true };
    },
  };
}

// answers: yapay zekânın sırayla vereceği cevaplar (nesne, metin ya da fırlatılacak Error)
// talks: verilirse sohbet modelinin sırayla vereceği cevaplar; verilmezse sohbet modeli yoktur (sonuçlar olduğu gibi gider)
function fakeCtx(answers = [], now = NOW, talks = null) {
  const sent = [], asked = [], talked = [];
  let n = 0;
  return {
    now, chatId: "42", kv: fakeKv(), sent, asked, talked,
    send: async (t) => { sent.push(t); return true; },
    fetchMenu: async () => ({ days: { "2026-11-16": ["Mercimek çorbası", "Tavuk sote"] } }),
    schedule: { 1: [{ start: "09:00", end: "10:50", code: "EE452", room: "B201", note: "" }] },
    id: () => `id${n++}`,
    ai: {
      chat: async (messages, options = {}) => {
        asked.push({ messages, options });
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return next;
      },
      ...(talks ? {
        talk: async (messages, options = {}) => {
          talked.push({ messages, options });
          const next = talks.shift();
          if (next instanceof Error) throw next;
          return next;
        },
      } : {}),
      transcribe: async () => "yarın yemekte ne var",
    },
  };
}
const msg = (text) => ({ chat: { id: 42 }, text });
const plan = (islemler, extra = {}) => ({ islemler, cevap: "", ...extra });

test("soru metni: bugünün tarihi, takvim ve önceki konuşma var", () => {
  const prompt = plannerPrompt(NOW, [{ u: "selam", a: "Merhaba" }]);
  assert.match(prompt, /Şu an: Cumartesi 2026-11-14 11:10/);
  assert.match(prompt, /Bilgiyi her istendiğinde yeniden göster[\s\S]*Asla "zaten gösterildi"/);
  assert.match(prompt, /2026-11-14 Cumartesi \(bugün\)\n2026-11-15 Pazar \(yarın\)\n2026-11-16 Pazartesi\n/);
  assert.match(prompt, /2026-11-28 Cumartesi/);
  assert.match(prompt, /Kullanıcı: selam\nJarvis: Merhaba/);
  assert.equal(PLAN_SCHEMA.properties.islemler.items.properties.ad.enum.includes("fitness_ekle"), true);
  assert.match(prompt, /asla komut \("\/" ile başlayan bir şey\) ya da işlem adı \(fitness_liste/);
  // Uzun cevabın başı ve sonu görünür: sondaki teklife verilen kısa "evet" anlaşılır
  const long = plannerPrompt(NOW, [{ u: "kar yağar mı?", a: `Bilemiyorum. ${"bla ".repeat(200)}İstersen internete bakayım mı?` }]);
  assert.match(long, /Jarvis: Bilemiyorum\. bla[^\n]* … [^\n]*İstersen internete bakayım mı\?/);
});

test("modelin cevabı: nesne, metin içinde JSON ve düz yazı", () => {
  assert.deepEqual(parsePlan({ islemler: [{ ad: "yemek", tarih: "2026-11-15" }, { ad: "uydurma" }, null], cevap: "" }),
    { actions: [{ ad: "yemek", tarih: "2026-11-15" }], reply: "", chat: false });
  assert.deepEqual(parsePlan('Tabii:\n```json\n{"islemler":[{"ad":"odevler"}],"cevap":""}\n```'),
    { actions: [{ ad: "odevler" }], reply: "", chat: false });
  assert.deepEqual(parsePlan("Merhaba, nasılsın?"), { actions: [], reply: "Merhaba, nasılsın?", chat: false });
  assert.deepEqual(parsePlan('{"islemler": "yok", "cevap": 5}'), { actions: [], reply: "5", chat: false });
  assert.deepEqual(parsePlan("{bozuk"), { actions: [], reply: "", chat: false });
  assert.deepEqual(parsePlan(null), { actions: [], reply: "", chat: false });
  assert.equal(parsePlan({ islemler: [], cevap: "Kısaca: bir eğimdir.", sohbet: "Evet" }).chat, true);
  assert.equal(parsePlan({ islemler: Array(20).fill({ ad: "notlar" }), cevap: "" }).actions.length, 6);
});

test("işlemler botun komutlarına çevrilir", () => {
  const steps = (a) => toSteps([a], NOW);
  assert.deepEqual(steps({ ad: "yemek", tarih: "2026-11-16" }), [{ type: "run", read: true, command: "yemek", args: "16.11.2026" }]);
  assert.deepEqual(steps({ ad: "yemek" }), [{ type: "run", read: true, command: "yemek", args: "14.11.2026" }]);
  assert.deepEqual(steps({ ad: "dersler", tarih: "2026-11-30", gun_sayisi: "3" }).map((s) => s.args), ["30.11.2026", "01.12.2026", "02.12.2026"]);
  assert.equal(steps({ ad: "dersler", gun_sayisi: "99" }).length, 7);
  assert.deepEqual(steps({ ad: "hatirlatma_ekle", tarih: "2026-11-15", saat: "14:00", metin: "dişçi\nrandevusu" }),
    [{ type: "run", command: "hatirlat", args: "15.11.2026 14:00 dişçi randevusu" }]);
  assert.deepEqual(steps({ ad: "hatirlatma_ekle", saat: "9.30", metin: "ilaç" }), [{ type: "run", command: "hatirlat", args: "09:30 ilaç" }]);
  assert.deepEqual(steps({ ad: "hatirlatma_ekle", dakika: "30", metin: "çay" }), [{ type: "run", command: "hatirlat", args: "30 dk çay" }]);
  assert.equal(steps({ ad: "hatirlatma_ekle", tarih: "2026-11-15", metin: "dişçi" })[0].type, "say");   // saat yok: sorar
  assert.equal(steps({ ad: "hatirlatma_ekle", saat: "25:00", metin: "x" })[0].type, "say");
  assert.equal(steps({ ad: "hatirlatma_ekle", saat: "10:00" })[0].type, "say");
  assert.deepEqual(steps({ ad: "fitness_ekle", tarih: "2026-11-17", saat: "13:00", bitis: "14:30", haftalik: "evet" }),
    [{ type: "run", command: "fitness", args: "her sali 13:00-14:30" }]);
  assert.deepEqual(steps({ ad: "fitness_ekle", tarih: "2026-11-17", saat: "13:00", haftalik: "hayir" }),
    [{ type: "run", command: "fitness", args: "tek 17.11.2026 13:00" }]);
  assert.equal(steps({ ad: "fitness_ekle", saat: "13:00" })[0].type, "say");
  assert.deepEqual(steps({ ad: "fitness_iptal", tarih: "2026-11-17" }),
    [{ type: "confirm", command: "fitness", args: "iptal 17.11.2026", label: "Salı 17.11.2026 fitness randevusunu iptal et" }]);
  assert.equal(steps({ ad: "yemek", tarih: "2026-02-31" })[0].type, "say");     // olmayan tarih
  assert.equal(steps({ ad: "yemek", tarih: "yarın" })[0].type, "say");
});

test("tek bilgi isteği: komutun cevabı olduğu gibi gelir, kalıp modele verilir", async () => {
  const ctx = fakeCtx([plan([{ ad: "yemek", tarih: "2026-11-16" }])]);
  await handleMessage(msg("pazartesi yemekte ne var?"), ctx);
  assert.equal(ctx.sent.length, 1);
  assert.match(ctx.sent[0], /Pazartesi, 16\.11\.2026[\s\S]*Tavuk sote/);
  assert.equal(ctx.asked.length, 1);
  assert.equal(ctx.asked[0].options.schema, PLAN_SCHEMA);
  assert.equal(ctx.asked[0].messages[1].content, "pazartesi yemekte ne var?");
  assert.deepEqual(JSON.parse(ctx.kv.values.get(HISTORY_KEY)), [{ u: "pazartesi yemekte ne var?", a: "(yemek bilgisi gösterildi)", t: ctx.now }]);
});

test("saat cevabı ilk mesajdaki tarihi gece yarısından sonra da korur", async () => {
  const ctx = fakeCtx([plan([{ ad: "hatirlatma_ekle", tarih: "2026-11-15", metin: "rapor <son>" }])], trToMs(2026, 11, 14, 23, 58));
  await handleMessage(msg("yarın raporu hatırlat"), ctx);
  assert.match(ctx.sent.pop(), /15\.11\.2026.*&lt;son&gt;.*saat kaçta/);
  ctx.now += 4 * 60000;
  await handleMessage(msg("25:60"), ctx);
  assert.match(ctx.sent.pop(), /Geçerli bir saat/);
  await handleMessage(msg("saat 18.30 olsun"), ctx);
  assert.match(ctx.sent.pop(), /Pazar 15\.11 18:30.*\nrapor &lt;son&gt;/);
  assert.equal(ctx.asked.length, 1);
  assert.equal(ctx.kv.values.has(PENDING_KEY), false);
  assert.match(JSON.parse(ctx.kv.values.get(HISTORY_KEY)).at(-1).a, /18:30/);
});

test("saat bekleyen istek iptal, zaman aşımı ve yeni sohbetten sonra çalışmaz", async () => {
  for (const answer of ["vazgeçtim", "/yeni", "süre"]) {
    const ctx = fakeCtx([plan([{ ad: "hatirlatma_ekle", metin: "rapor" }])]);
    await handleMessage(msg("raporu hatırlat"), ctx);
    assert.ok(ctx.kv.values.has(PENDING_KEY));
    if (answer === "süre") ctx.now += 11 * 60000;
    await handleMessage(msg(answer === "süre" ? "18:30" : answer), ctx);
    assert.equal(ctx.kv.values.has(PENDING_KEY), false);
    assert.equal([...ctx.kv.store.keys()].some(k => k.startsWith("rem:")), false);
  }
});

test("başka bir konu saat bekleyen hatırlatmayı düşürür", async () => {
  const ctx = fakeCtx([plan([{ ad: "hatirlatma_ekle", metin: "ders" }]), plan([], { cevap: "Merhaba" })]);
  await handleMessage(msg("dersi hatırlat"), ctx);
  await handleMessage(msg("selam"), ctx);
  assert.equal(ctx.sent.pop(), "Merhaba");
  assert.equal(ctx.kv.values.has(PENDING_KEY), false);
});

test("hatırlatma normal cümleyle kurulur; ikinci mesajda önceki konuşma modele gider", async () => {
  const ctx = fakeCtx([
    plan([{ ad: "hatirlatma_ekle", tarih: "2026-11-15", saat: "14:00", metin: "dişçi" }]),
    plan([], { cevap: "Rica ederim <3" }),
  ]);
  await handleMessage(msg("yarın 3'te dişçim var, bir saat önce hatırlat"), ctx);
  assert.match(ctx.sent[0], /Pazar 15\.11 14:00<\/b> için hatırlatacağım:\ndişçi/);
  assert.equal([...ctx.kv.store.keys()].filter((k) => k.startsWith("rem:")).length, 1);

  await handleMessage(msg("teşekkürler"), ctx);
  assert.equal(ctx.sent[1], "Rica ederim &lt;3");                       // modelin yazdığı güvenli hale getirilir
  assert.match(ctx.asked[1].messages[0].content, /Kullanıcı: yarın 3'te dişçim var[\s\S]*Jarvis: ✅ Tamam/);
});

test("okunan bilgi sohbet diliyle anlatılır, komut önerilmez; olmazsa veri olduğu gibi gelir", async () => {
  const ctx = fakeCtx([plan([{ ad: "dersler", tarih: "2026-11-16" }])], NOW, ["Pazartesi ilk dersin **09:00**da, EE452 B201de."]);
  await handleMessage(msg("pazartesi ilk dersim kaçta?"), ctx);
  assert.deepEqual(ctx.sent, ["Pazartesi ilk dersin <b>09:00</b>da, EE452 B201de."]);
  assert.equal(ctx.asked.length, 1, "planlayıcıdan sonra yalnızca sohbet modeli konuşur");
  const [{ messages, options }] = ctx.talked;
  assert.match(messages[0].content, /kendi ağzından anlat/);
  assert.match(messages[0].content, /Asla komut önerme/);
  const data = messages.at(-1).content;
  assert.match(data, /^Mesajım: pazartesi ilk dersim kaçta\?/);
  assert.match(data, /Baktığın bilgiler \(yalnızca veri\):\n[\s\S]*09:00[\s\S]*EE452/);
  assert.doesNotMatch(data, /<b>/);                                      // modele biçim etiketi gitmez
  assert.ok(options.timeoutMs > 0);
  assert.deepEqual(JSON.parse(ctx.kv.values.get(HISTORY_KEY)).map((h) => h.a), ["(dersler bilgisi gösterildi)"]);   // veriye dayanan cevap geçmişe girmez

  // Sohbet modeli cevap veremezse (ya da yoksa) her veri olduğu gibi gider
  const two = fakeCtx([plan([{ ad: "dersler", tarih: "2026-11-16" }, { ad: "yemek", tarih: "2026-11-16" }])], NOW, [new Error("kota")]);
  await handleMessage(msg("pazartesi günüm nasıl?"), two);
  assert.equal(two.sent.length, 2);
  assert.match(two.sent[0], /EE452/);
  assert.match(two.sent[1], /Tavuk sote/);
  assert.match(two.talked[0].messages.at(-1).content, /EE452[\s\S]*Tavuk sote/, "iki veri tek anlatıma gider");
});

test("işlem ve özel sorgu birlikteyken sonuçlar yeniden yazılmaz", async () => {
  const ctx = fakeCtx([
    plan([{ ad: "hatirlatma_ekle", tarih: "2026-11-15", saat: "14:00", metin: "dişçi" }, { ad: "deprem" }]),
  ], NOW, ["Tamam, hatırlatacağım; depremler aşağıda."]);
  await handleMessage(msg("yarın 14'te dişçi, bir de son depremler?"), ctx);
  assert.equal(ctx.talked.length, 0);
  assert.match(ctx.sent[0], /14:00.*hatırlatacağım/);
  assert.equal(ctx.sent.length, 2);
});

test("işlem sonucu ve geçmiş doğrudan komuttan gelir", async () => {
  // saati açık ilk istek kural yolundan kurulur, modele sorulmaz
  const ctx = fakeCtx([
    plan([{ ad: "hatirlatma_ekle", tarih: "2026-11-15", metin: "dişçi" }]),
  ], NOW, ["Tamamdır, yarın **15:00**te dişçiyi hatırlatacağım."]);
  await handleMessage(msg("yarın 14'te dişçim var, hatırlat"), ctx);
  assert.equal(ctx.asked.length, 0);
  assert.match(ctx.sent[0], /14:00.*hatırlatacağım/);
  assert.equal(ctx.talked.length, 0);
  assert.equal([...ctx.kv.store.keys()].filter((k) => k.startsWith("rem:")).length, 1);
  assert.match(JSON.parse(ctx.kv.values.get(HISTORY_KEY))[0].a, /14:00.*hatırlatacağım/);
  await handleMessage(msg("yarın dişçiyi hatırlat"), ctx);
  assert.match(ctx.sent.pop(), /saat kaçta hatırlatayım\?/);
  assert.equal(ctx.talked.length, 0);
});

test("silme ve iptal önce onay ister", async () => {
  const ctx = fakeCtx([
    plan([{ ad: "hatirlatma_sil", metin: "Dişçi" }]),
    plan([{ ad: "hatirlatma_sil", metin: "dişçi" }]),
    plan([{ ad: "hatirlatma_sil", metin: "olmayan" }]),
  ]);
  await handleMessage(msg("/hatirlat yarın 14:00 dişçi randevusu"), ctx);
  await handleMessage(msg("/hatirlat yarın 18:00 market"), ctx);
  ctx.sent.length = 0;

  await handleMessage(msg("dişçi hatırlatmasını sil"), ctx);
  assert.match(ctx.sent.pop(), /Şunu yapayım mı\?\n<b>Hatırlatmayı sil: Pazar 15\.11 14:00 dişçi randevusu<\/b>/);
  assert.equal([...ctx.kv.store.keys()].filter((k) => k.startsWith("rem:")).length, 2);   // henüz silinmedi
  await handleMessage(msg("hayır"), ctx);
  assert.equal(ctx.sent.pop(), "Tamam, vazgeçtim.");
  assert.equal(ctx.kv.values.has(PENDING_KEY), false);

  await handleMessage(msg("dişçi hatırlatmasını sil"), ctx);
  ctx.sent.length = 0;
  await handleMessage(msg("Evet lütfen"), ctx);
  assert.equal(ctx.sent.pop(), "🗑 Silindi: Pazar 15.11 14:00 dişçi randevusu");
  const left = [...ctx.kv.store.entries()].filter(([k]) => k.startsWith("rem:"));
  assert.deepEqual(left.map(([, meta]) => meta.text), ["market"]);
  assert.equal(ctx.asked.length, 2);                                     // "hayır" ve "evet" modele sorulmadı

  await handleMessage(msg("olmayan hatırlatmayı sil"), ctx);
  assert.match(ctx.sent.pop(), /Buna uyan bir hatırlatma bulamadım/);
});

test("onay beklerken başka bir şey yazılırsa bekleyen iş düşer", async () => {
  const ctx = fakeCtx([plan([], { cevap: "İyiyim" }), plan([], { cevap: "Neye evet?" })]);
  await handleMessage(msg("salı fitness'ı iptal et"), ctx);
  assert.match(ctx.sent.pop(), /Salı 17\.11\.2026 fitness randevusunu iptal et/);
  await handleMessage(msg("nasılsın"), ctx);
  assert.equal(ctx.sent.pop(), "İyiyim");
  await handleMessage(msg("evet"), ctx);
  assert.equal(ctx.sent.pop(), "Neye evet?");                            // artık onaylanacak bir şey yok
});

test("planlayıcı işlem adı ya da komut önerirse cevap gönderilmez; okuma işiyse iş yapılır", async () => {
  const leak = (cevap) => plan([], { cevap });
  const ctx = fakeCtx([
    leak("Fitness_liste yazıp durumunuzu kontrol edebilirsiniz, efendim."),
    leak("hatirlatma_ekle yazarak kurabilirsin."),
    leak("Bunun için /hatirlat yazabilirsin."),
  ]);
  await handleMessage(msg("Fitness listemi göster."), ctx);
  assert.doesNotMatch(ctx.sent.at(-1), /Fitness_liste/i);
  assert.match(ctx.sent.at(-1), /Fitness randevusu henüz kurulmamış/, "fitness komutu çalıştı (bu testte site bağlı değil)");
  assert.deepEqual(JSON.parse(ctx.kv.values.get(HISTORY_KEY)).map((h) => h.a), ["(fitness bilgisi gösterildi)"]);

  await handleMessage(msg("hatırlatma kur"), ctx);
  await handleMessage(msg("nasıl hatırlatma kurarım?"), ctx);
  assert.deepEqual(ctx.sent.slice(-2), ["Bunu tam anlayamadım. Biraz daha açık anlatır mısın?", "Bunu tam anlayamadım. Biraz daha açık anlatır mısın?"]);
  assert.equal(JSON.parse(ctx.kv.values.get(HISTORY_KEY)).some((h) => /hatirlatma_ekle|\/hatirlat/.test(h.a)), false, "geçmişe girmez");
});

test("işi yapmadan 'zaten gösterildi' ya da 'kontrol edeyim' derse bir kez daha sorulur, iş yapılır", async () => {
  const ctx = fakeCtx([
    plan([], { cevap: "Hatırlatmalarınız zaten gösterildi efendim." }),
    plan([{ ad: "hatirlatmalar" }]),
    plan([], { cevap: ":) Durumunuzu öğrenmek için kontrol edeyim efendim." }),
    plan([], { cevap: "Hemen bakıyorum." }),
    plan([], { cevap: "Hangi günün yemeğini göstereyim?" }),
    plan([], { cevap: "Hangi günün yemeğini göstereyim?" }),
    plan([], { cevap: "Rica ederim!" }),
  ]);
  await handleMessage(msg("onları tekrar göster"), ctx);   // kelimeden anlaşılmayan bir istek: planlayıcıya yeniden sorulur
  assert.match(ctx.sent.at(-1), /hatırlatma/i);
  assert.doesNotMatch(ctx.sent.at(-1), /zaten/);
  const retry = ctx.asked[1].messages;
  assert.equal(ctx.asked[1].options.schema, PLAN_SCHEMA);
  assert.deepEqual(retry.at(-2), { role: "assistant", content: JSON.stringify({ islemler: [], cevap: "Hatırlatmalarınız zaten gösterildi efendim." }) });
  assert.match(retry.at(-1).content, /islemler boş kaldı[\s\S]*daha önce gösterilmiş olsa bile yeniden göster/);

  await handleMessage(msg("durumumu göster"), ctx);   // ikinci kez de yalnızca söz verirse gönderilmez
  assert.equal(ctx.sent.at(-1), "Bunu tam anlayamadım. Biraz daha açık anlatır mısın?");
  await handleMessage(msg("yemeği göster"), ctx);    // gerçekten eksik bilgi soruluyorsa soru gider
  assert.equal(ctx.sent.at(-1), "Hangi günün yemeğini göstereyim?");
  await handleMessage(msg("teşekkürler"), ctx);      // sıradan cevapta yeniden sorulmaz
  assert.equal(ctx.sent.at(-1), "Rica ederim!");
  assert.equal(ctx.asked.length, 7);
});

test("kota sorusu: planlayıcı işlem seçmese de kota gösterilir, yeniden sorulmaz", async () => {
  const ctx = fakeCtx([
    plan([], { cevap: "" }),
    plan([], { cevap: "Kotanızın ne kadar kaldığını öğrenmek için kontrol edeyim efendim." }),
    plan([{ ad: "kota" }]),
    plan([], { cevap: "Elbette.", sohbet: "evet" }),
  ]);
  ctx.quota = async () => ({ day: "2026-11-14", n: 2000, calls: 15 });
  for (const text of ["Kota ne durumda", "Kullanım kotam ne durumda?", "kaç mesaj hakkım kaldı", "kotamı göster"]) {
    await handleMessage(msg(text), ctx);
    assert.match(ctx.sent.at(-1), /Bugünkü kota: yaklaşık %20 kullanıldı/, text);
  }
  assert.equal(ctx.asked.length, 4, "her mesaj için planlayıcıya bir kez sorulur");
  assert.deepEqual(toSteps([{ ad: "kota" }], NOW), [{ type: "run", command: "kota", args: "" }]);
  assert.match(plannerPrompt(NOW, []), /\{"ad":"kota"\} bugünkü yapay zekâ kullanım kotası/);
  assert.match(plannerPrompt(NOW, []), /Yalnızca kota soruluyorsa bu değil, kota'dır/);
});

test("okuma isteği mesajdaki kelimeden anlaşılır; değiştirme istekleri tahmin edilmez", () => {
  const ad = (text, history) => rescueAction(text, NOW, history)?.ad ?? null;
  const cases = {
    kota: ["Kota ne durumda", "KOTAM?"],
    fitness_liste: ["Fitness listemi göster.", "fitness randevum var mı?"],
    aklimda_liste: ["Aklımda neler var?"],
    jarvis_durumu: ["sistem durumu nasıl", "her şey yolunda mı?"],
    hatirlatmalar: ["hatırlatmalarımı göster", "hatırlatmalarım neler"],
    odevler: ["ödevlerim neler?", "bu hafta ödevim var mı", "geciken ödevim var mı"],
    tarihler: ["yaklaşan sınavlarım ne zaman?", "son başvuru tarihleri neler"],
    kargo: ["kargom nerede?", "kargolarım ne durumda"],
    nobetci_eczane: ["nöbetçi eczane var mı?", "açık eczane nerede"],
    deprem: ["deprem mi oldu?", "az önce sallandı mı", "son depremleri göster"],
    yemek: ["yemekte ne var?", "yarın yemekhanede ne var", "bugünkü menü ne"],
    dersler: ["bugün dersim var mı?", "yarın ilk dersim kaçta", "ders programımı göster"],
    mailler: ["son mailleri göster", "yeni mail var mı", "3. maili oku"],
    tramvay: ["ildem tramvay ne zaman gelir"],
  };
  for (const [want, texts] of Object.entries(cases)) for (const text of texts) assert.equal(ad(text), want, text);
  for (const text of [
    "fitness randevumu iptal et", "aklımdakilere süt ekle", "fitness bugün çok yorucuydu", "nasılsın?", "internet kotam ne kadar kaldı?",
    "türev nedir?", "ödevime yardım eder misin", "ödevimi bitirdim", "sınava nasıl çalışayım", "sınav notum açıklandı mı", "kargo ekle 123456789012",
    "deprem çantası nasıl hazırlanır", "istanbulda deprem riski nedir", "deprem uyarısını kapat", "yemek tarifi önerir misin",
    "matematik dersinde türev nedir", "hocaya mail atacağım", "mail yazar mısın hocaya", "tramvay bugün çalışıyor mu", "telefonumu bulamıyorum",
    "cuma yemekte ne var", "haftaya derslerim neler", "evet",
  ]) assert.equal(ad(text), null, text);

  // Gün, ilçe, mail numarası ve durak adı da mesajdan alınır
  assert.deepEqual(rescueAction("yarın yemekhanede ne var", NOW), { ad: "yemek", tarih: "2026-11-15" });
  assert.deepEqual(rescueAction("bugün dersim var mı", NOW), { ad: "dersler", tarih: "2026-11-14" });
  assert.deepEqual(rescueAction("talasta nöbetçi eczane hangisi", NOW), { ad: "nobetci_eczane", metin: "Talas" });
  assert.deepEqual(rescueAction("bütün nöbetçi eczaneleri göster", NOW), { ad: "nobetci_eczane", metin: "hepsi" });
  assert.deepEqual(rescueAction("üçüncü maili aç", NOW), { ad: "mailler", metin: "oku", sayi: "3" });
  assert.deepEqual(rescueAction("son maili oku", NOW), { ad: "mailler", metin: "oku", sayi: "1" });
  assert.deepEqual(rescueAction("cumhuriyet meydanına tramvay kaç dakikada gelir", NOW), { ad: "tramvay", metin: "cumhuriyet meydanina" });

  // Jarvis bir şeye bakmayı teklif ettiyse kısa "evet" o işi yapar; teklif yoksa ya da veri gösterildiyse yapmaz
  assert.equal(ad("evet", [{ u: "ödevlerim neler", a: "Ödevlerine bakmamı ister misin efendim?" }]), "odevler");
  assert.equal(ad("olur", [{ u: "kargom nerede", a: "İstersen kargolarına bakayım mı?" }]), "kargo");
  assert.equal(ad("evet", [{ u: "ödevlerim neler", a: "(ödevler bilgisi gösterildi)" }]), null);
  assert.equal(ad("evet", [{ u: "ödevlerim neler", a: "Başka bir arzunuz var mı efendim?" }]), null);
});

test("sıra numarası her biçimde anlaşılır: '2.', 'ikinci', '2. madde'", () => {
  for (const [text, n] of [["2", 2], ["2.", 2], ["#2", 2], ["2'yi", 2], ["2. madde", 2], ["2. hatırlatma", 2], ["ikinci", 2], ["ikincisini", 2],
    ["üçüncü", 3], ["ilk", 1], ["ilkini", 1], ["onuncu", 10]]) assert.equal(listNumber(text), n, text);
  for (const text of ["", "süt", "2 litre süt", "123456789012", "ikiz", "2 kitap"]) assert.equal(listNumber(text), null, text);
  assert.equal(stems("okuldaki")[0], "okuldaki");
  assert.ok(stems("okuldaki").includes("okul"));
  assert.ok(stems("okula").includes("okul"));
  assert.ok(stems("cumhuriyetmeydanina").includes("cumhuriyetmeydani"));
  assert.ok(stems("selimiyeden").includes("selimiye"));
  assert.equal(mailNumber("3. maili oku"), 3);
  assert.equal(mailNumber("üçüncü maili aç"), 3);
  assert.equal(mailNumber("son maili oku"), 1);
  assert.equal(mailNumber("maili oku"), null);

  const args = (a, message = "") => toSteps([a], NOW, message).map((s) => s.args);
  assert.deepEqual(args({ ad: "mailler", metin: "oku" }, "3. maili oku"), ["oku 3"]);
  assert.deepEqual(args({ ad: "mailler", metin: "oku 3" }), ["oku 3"]);
  assert.deepEqual(args({ ad: "mailler", metin: "oku", sayi: "üçüncü" }), ["oku 3"]);
  assert.deepEqual(args({ ad: "mailler", metin: "oku" }, "maili oku"), ["oku 1"]);
  assert.deepEqual(args({ ad: "kargo", metin: "sil 2." }), ["sil 2"]);
  assert.deepEqual(args({ ad: "kargo", metin: "2. kargoyu sil" }), ["sil 2"]);
  assert.deepEqual(args({ ad: "kargo", metin: "kulaklık kargosunu çıkar" }), ["sil kulaklik"]);
  assert.deepEqual(args({ ad: "takip", metin: "sil 2." }), ["sil 2"]);
  assert.deepEqual(args({ ad: "takip", metin: "2. planı sil" }), ["sil 2"]);
});

async function reminderSet() {
  const ctx = fakeCtx();
  for (const item of ["09:00 ders", "10:00 market", "11:00 rapor"]) await handleMessage(msg("/hatirlat yarın " + item), ctx);
  ctx.sent.length = 0;
  return ctx;
}
const remaining = ctx => [...ctx.kv.store].filter(([k]) => k.startsWith("rem:")).map(([, v]) => v.text);

test("iki hatırlatmayı tek onayda gösterir, sadece ikincisini seçmek yeni onay ister", async () => {
  const ctx = await reminderSet();
  await handleMessage(msg("1 ve 3 numaralı hatırlatmaları sil"), ctx);
  assert.match(ctx.sent.pop(), /1\. .*ders\n2\. .*rapor/);
  await handleMessage(msg("sadece ikincisini"), ctx);
  assert.match(ctx.sent.pop(), /Hatırlatmayı sil: .*rapor/);
  assert.equal(remaining(ctx).length, 3);
  await handleMessage(msg("evet"), ctx);
  assert.deepEqual(remaining(ctx), ["ders", "market"]);
  assert.equal(ctx.asked.length, 0);
});

test("/sil yapay zekâ açıkken de onay sorar; evet yalnız gösterilen kaydı siler", async () => {
  const ctx = await reminderSet();
  await handleMessage(msg("/hatirlatmalar"), ctx);
  await handleMessage(msg("/sil 2"), ctx);
  assert.match(ctx.sent.pop(), /Hatırlatmayı sil: .*market/);
  assert.equal(remaining(ctx).length, 3);
  await handleMessage(msg("evet"), ctx);
  assert.match(ctx.sent.pop(), /Silindi: .*market/);
  assert.deepEqual(remaining(ctx), ["ders", "rapor"]);
});

test("silme onayından önce liste değişirse başka kaydı silmez", async () => {
  const ctx = await reminderSet();
  await handleMessage(msg("1 ve 3 numaralı hatırlatmaları sil"), ctx);
  // Onaydan önce ilk kayıt gönderildi (cron siler)
  await ctx.kv.delete([...ctx.kv.store.keys()].find((k) => k.startsWith("rem:")));
  await handleMessage(msg("evet"), ctx);
  assert.match(ctx.sent.pop(), /Hiçbirini silmedim/);
  assert.deepEqual(remaining(ctx), ["market", "rapor"]);
});

test("aynı hatırlatma iki defa silinmez, başarısız silme ayrıca bildirilir", async () => {
  const ctx = await reminderSet();
  ctx.ai.chat = async () => plan(["ders", "market", "ders"].map(metin => ({ ad: "hatirlatma_sil", metin })));
  await handleMessage(msg("ders ve market hatırlatmalarını sil"), ctx);
  const remove = ctx.kv.delete;
  ctx.kv.delete = async k => { if (k.endsWith(":id1")) throw Error("offline"); await remove(k); };
  await handleMessage(msg("evet"), ctx);
  const reply = ctx.sent.pop();
  assert.match(reply, /Silindi: .*ders\n.*doğrulanamadı: .*market/);
  assert.equal(reply.match(/Silindi/g).length, 1);
  assert.deepEqual(remaining(ctx), ["market", "rapor"]);
});

test("koşullu evet, geçersiz sıra veya vazgeçme silme yapmaz", async () => {
  const ctx = await reminderSet();
  for (const answer of ["evet ama sadece ders", "hayır", "sadece 9"]) {
    await handleMessage(msg("1 ve 3 numaralı hatırlatmaları sil"), ctx);
    await handleMessage(msg(answer), ctx);
    assert.equal(remaining(ctx).length, 3);
    assert.equal(ctx.kv.values.has(PENDING_KEY), false);
  }
});

test("hatırlatma grubunda listeye yeni kayıt girmesi seçimi kaydırmaz", async () => {
  const ctx = await reminderSet();
  await handleMessage(msg("1 ve 3 numaralı hatırlatmaları sil"), ctx);
  await handleMessage(msg("/hatirlat yarın 08:00 yeni"), ctx);
  await handleMessage(msg("evet"), ctx);
  assert.deepEqual(remaining(ctx), ["market", "yeni"]);
});

test("numarayla silme: '2. maddeyi bitirdim', 'ikinci hatırlatmayı sil', '2. kargoyu sil'", async () => {
  const ctx = fakeCtx([
    plan([{ ad: "aklimda_bitti", metin: "2." }]),
    plan([{ ad: "hatirlatma_sil", metin: "ikinci" }]),
    plan([{ ad: "kargo", metin: "2. kargoyu sil" }]),
  ]);
  for (const c of ["/aklimda süt al", "/aklimda kitabı iade et", "/hatirlat yarın 09:00 hocaya mail", "/hatirlat yarın 10:00 kütüphane",
    "/kargo 123456789012 kulaklık", "/kargo 987654321098 kitap"]) await handleMessage(msg(c), ctx);

  await handleMessage(msg("2. maddeyi bitirdim"), ctx);
  assert.match(ctx.sent.at(-1), /<s>kitabı iade et<\/s>/);
  await handleMessage(msg("ikinci hatırlatmayı sil"), ctx);
  assert.match(ctx.sent.at(-1), /Hatırlatmayı sil: .*10:00 kütüphane/);
  await handleMessage(msg("evet"), ctx);
  await handleMessage(msg("2. kargoyu sil"), ctx);
  assert.match(ctx.sent.at(-1), /Kargoyu takipten çıkar: listedeki 2\. kargo/);
  await handleMessage(msg("evet"), ctx);
  assert.match(ctx.sent.at(-1), /Listeden çıkarıldı: .*kitap/);
});

test("geçmişteki sızmış cevap planlayıcıya gitmez; sıradan kelime ve adresler sızıntı sayılmaz", () => {
  const prompt = plannerPrompt(NOW, [
    { u: "Fitness listemi göster.", a: "Fitness_liste yazıp durumunuzu kontrol edebilirsiniz, efendim." },
    { u: "yarın 9'da hatırlat", a: "✅ Tamam. Silmek için /sil 3" },
  ]);
  assert.doesNotMatch(prompt, /Fitness_liste yazıp/);
  assert.match(prompt, /Kullanıcı: Fitness listemi göster\.\nJarvis: \(cevap verildi\)/);
  assert.match(prompt, /Silmek için \/sil 3/, "komut çıktısı geçmişte kalır");

  assert.deepEqual(leakedAction("FITNESS_LISTE yaz"), { name: "fitness_liste", safe: true });
  assert.deepEqual(leakedAction("telefonu_bul de"), { name: "telefonu_bul", safe: false });
  for (const ok of ["Hava güzel, deprem yok, yemekte mercimek var.", "ve/veya", "https://agu.edu.tr/duyuru", "Saat 13:00/14:30 arası"]) {
    assert.equal(leakedAction(ok, { commands: true }), null, ok);
  }
  assert.deepEqual(leakedAction("/fitness yaz", { commands: true }), { name: null, safe: false });
  assert.equal(leakedAction("/fitness yaz"), null);
});

test("fitness isteği normal cümleyle eklenir ve kaldırılır", async () => {
  const ctx = fakeCtx([
    plan([{ ad: "fitness_ekle", tarih: "2026-11-17", saat: "13:00", bitis: "14:30", haftalik: "evet" }]),
    plan([{ ad: "fitness_istek_sil", tarih: "2026-11-17", haftalik: "evet" }]),
  ]);
  await handleMessage(msg("her salı 1 buçuğa kadar spora yaz beni"), ctx);
  assert.match(ctx.sent.pop(), /Fitness randevusu henüz kurulmamış/);    // bu testte site bağlı değil: komuta doğru gitti

  await ctx.kv.put(STATE_KEY, JSON.stringify({ rules: [{ wd: 2, start: "13:00", end: "14:30" }, { wd: 4, start: "10:00", end: "11:30" }], slots: {} }));
  await handleMessage(msg("artık salıları gitmeyeceğim"), ctx);
  assert.match(ctx.sent.pop(), /Fitness isteğini kaldır: Her Salı 13:00-14:30/);
  assert.deepEqual(JSON.parse(ctx.kv.values.get(PENDING_KEY)), { command: "fitness", args: "sil 1", label: "Fitness isteğini kaldır: Her Salı 13:00-14:30" });
});

test("model kalıbı tutturamazsa kalıpsız yeniden sorulur; hiç cevap vermezse komutlar önerilir", async () => {
  const ctx = fakeCtx([new Error("JSON Mode couldn't be met"), '{"islemler":[],"cevap":"Merhaba!"}']);
  await handleMessage(msg("selam"), ctx);
  assert.deepEqual(ctx.sent, ["Merhaba!"]);
  assert.equal(ctx.asked[1].options.schema, undefined);

  const down = fakeCtx([new Error("kota"), new Error("kota")]);
  await handleMessage(msg("selam"), down);
  assert.deepEqual(down.sent, [AI_DOWN]);

  const empty = fakeCtx([plan([])]);
  await handleMessage(msg("???"), empty);
  assert.match(empty.sent[0], /tam anlayamadım/);
});

test("sesli mesaj yazıya çevrilir, duyulan gösterilir ve işlenir", async () => {
  const ctx = fakeCtx([plan([{ ad: "yemek", tarih: "2026-11-16" }])]);
  await handleMessage({ chat: { id: 42 }, voice: { file_id: "f1", duration: 4, file_size: 9000 } }, ctx);
  assert.equal(ctx.sent[0], "🎙 <i>yarın yemekte ne var</i>");
  assert.match(ctx.sent[1], /Tavuk sote/);

  await handleMessage({ chat: { id: 42 }, voice: { file_id: "f2", duration: 600 } }, ctx);
  assert.match(ctx.sent.pop(), /çok uzun/);

  ctx.ai.transcribe = async () => { throw new Error("indirilemedi"); };
  await handleMessage({ chat: { id: 42 }, voice: { file_id: "f3", duration: 4 } }, ctx);
  assert.match(ctx.sent.pop(), /yazıya çeviremedim/);

  const off = fakeCtx();
  off.ai = null;
  await handleMessage({ chat: { id: 42 }, voice: { file_id: "f4", duration: 4 } }, off);
  assert.match(off.sent.pop(), /henüz anlayamıyorum/);
  await handleMessage(msg("selam"), off);
  assert.equal(off.sent.pop(), "Komutları görmek için /yardim yaz.");   // yapay zekâ yoksa eskisi gibi
});

test("komutlar yapay zekâya sorulmaz; yabancı sohbet hiçbir şey tetiklemez", async () => {
  const ctx = fakeCtx([]);
  await handleMessage(msg("/hatirlatmalar"), ctx);
  await handleMessage({ chat: { id: 7 }, text: "selam" }, ctx);
  assert.equal(ctx.asked.length, 0);
  assert.equal(ctx.sent.length, 1);
});

const MAILS = [
  { uid: 1, from: "Öğrenci İşleri", subject: "Burs <başvuruları>", at: trToMs(2026, 11, 12, 9, 30), text: "Burs başvuruları 20 Kasım'a kadar. ".repeat(12).trim(), files: ["form.pdf"] },
  { uid: 2, from: "Ahmet Hoca", subject: "Yarın ders yok", at: trToMs(2026, 11, 13, 16, 5), text: "Yarınki EE452 dersi iptal edildi.", files: [] },
  { uid: 3, from: "Kütüphane", subject: "(konusuz)", at: null, text: "", files: [] },
];

test("mail listesi: son mailler, sayı, arama ve boş depo", () => {
  const list = formatMails(MAILS);
  assert.match(list, /^📧 <b>Son mailler<\/b>\n\n1\. <b>Kütüphane<\/b>\n\(konusuz\)\n\n2\. <b>Ahmet Hoca<\/b> · Cuma 13\.11 16:05\nYarın ders yok/);
  assert.match(list, /3\. <b>Öğrenci İşleri<\/b> · Perşembe 12\.11 09:30\nBurs &lt;başvuruları&gt;\n<i>Burs başvuruları[^<]{100,160}…<\/i>\n📎 form\.pdf\n\n<i>Bir mailin tamamı: <code>\/mailler oku 1<\/code><\/i>$/);

  const last = formatMails(MAILS, "2");
  assert.match(last, /^📧 <b>Son 2 mail<\/b>/);
  assert.doesNotMatch(last, /Öğrenci/);
  assert.match(formatMails(MAILS, "1"), /^📧 <b>Son mail<\/b>\n\n<b>Kütüphane<\/b>\n\(konusuz\)$/);

  const found = formatMails(MAILS, "BURS");
  assert.match(found, /"BURS" geçen mailler/);
  assert.equal(found.split("Burs başvuruları 20").length - 1, 12);       // tek mail: metnin tamamı
  assert.match(formatMails(MAILS, "ee452"), /Ahmet Hoca/);                // metnin içinde de arar
  assert.match(formatMails(MAILS, "<yok>"), /Son 3 mail içinde "&lt;yok&gt;" geçen bir mail yok/);

  assert.match(formatMails([]), /Henüz mail bilgisi yok/);
  assert.match(formatMails(null), /Henüz mail bilgisi yok/);
  const many = Array.from({ length: 15 }, (_, i) => ({ uid: i, from: "A", subject: `Konu ${i}`, at: null, text: "x".repeat(1500), files: [] }));
  assert.equal((formatMails(many).match(/<b>A<\/b>/g) ?? []).length, 8);
  assert.ok(formatMails(many, "15").length <= 4000);
  // Uzun mail Telegram'a sığacak kadar gösterilir, devamı /mailler oku ile okunur; paragraflar korunur
  const long = [{ uid: 1, from: "A", subject: "Uzun", at: null, text: `Paragraf bir.\n\n${"kelime ".repeat(900)}`, files: [] }];
  const one = formatMails(long, "1");
  assert.ok(one.length <= 3600);
  assert.match(one, /<i>Paragraf bir\.\n\nkelime/);
  assert.match(one, /Devamı: <code>\/mailler oku 1<\/code>/);
  assert.doesNotMatch(one, /panel/);
  assert.doesNotMatch(formatMails([{ ...long[0], text: "Kısa mail" }], "1"), /Devamı/);
  // Aramada numara, mailin listedeki yeri olur (oku aynı numarayı kullanır)
  const three = [{ uid: 1, from: "X", subject: "burs", text: "", files: [] }, { uid: 2, from: "Y", subject: "ders", text: "", files: [] }, { uid: 3, from: "Z", subject: "burs 2", text: "", files: [] }];
  assert.match(formatMails(three, "burs"), /^📧 <b>"burs" geçen mailler<\/b>\n\n1\. <b>Z<\/b>\nburs 2\n\n3\. <b>X<\/b>\nburs$/);
  assert.match(formatMails([...long, { ...long[0], uid: 2 }, { ...long[0], uid: 3 }]), /<i>Paragraf bir\. kelime kelime/, "listede önizleme tek satır");
});

test("mailin tamamı: /mailler oku N, uzunsa sayfa sayfa", () => {
  const text = Array.from({ length: 60 }, (_, i) => `Paragraf ${i + 1}: ${"söz ".repeat(20)}`.trim()).join("\n\n");   // ~5.900 karakter
  const mails = [
    { uid: 1, from: "Öğrenci İşleri", subject: "Burs <ilanı>", at: null, text, files: ["form.pdf"] },
    { uid: 2, from: "Ahmet Hoca", subject: "Kısa", at: null, text: "Yarın ders yok.", files: [] },
  ];
  const first = formatMails(mails, "oku 2");   // en yeniden sayınca 2. mail: eski olan, uzun olan
  assert.match(first, /^📧 <b>Öğrenci İşleri<\/b> · 1\/2\nBurs &lt;ilanı&gt;\n\nParagraf 1:/);
  assert.match(first, /\(Devamı: <code>\/mailler oku 2 2<\/code>\)<\/i>$/);
  assert.doesNotMatch(first, /form\.pdf/, "ek, son sayfada yazılır");
  const second = formatMails(mails, "OKU 2 2");
  assert.match(second, /^📧 <b>Öğrenci İşleri<\/b> · 2\/2/);
  assert.match(second, /Paragraf 60: söz/);
  assert.match(second, /📎 form\.pdf$/);
  assert.ok(first.length < 4000 && second.length < 4000, "her sayfa tek Telegram mesajına sığar");
  // Hiçbir paragraf iki sayfaya bölünmez ve metnin tamamı okunur
  const body = (page) => page.split("\n\n").filter((p) => p.startsWith("Paragraf"));
  assert.deepEqual([...body(first), ...body(second)], text.split("\n\n"));

  assert.equal(formatMails(mails, "oku"), "📧 <b>Ahmet Hoca</b>\nKısa\n\nYarın ders yok.", "numara yoksa en yeni mail");
  assert.match(formatMails(mails, "oku 9"), /Son 2 mail içinde 9\. mail yok/);
  assert.match(formatMails(mails, "oku 2 7"), /· 2\/2/, "olmayan sayfa sona çekilir");
});

test("uzun yazı paragraf, satır ya da boşluktan bölünür", () => {
  assert.deepEqual(splitText("kısa", 10), ["kısa"]);
  assert.deepEqual(splitText("", 10), []);
  assert.deepEqual(splitText("aaaa bbbb\n\ncccc dddd", 12), ["aaaa bbbb", "cccc dddd"]);
  assert.deepEqual(splitText("aaaa bbbb cccc", 10), ["aaaa bbbb", "cccc"]);
  assert.deepEqual(splitText("x".repeat(25), 10), ["x".repeat(10), "x".repeat(10), "x".repeat(5)]);
});

test("mailler normal cümleyle sorulur", async () => {
  assert.deepEqual(toSteps([{ ad: "mailler" }, { ad: "mailler", sayi: "1" }, { ad: "mailler", sayi: "99" }, { ad: "mailler", metin: " burs " }], NOW)
    .map((s) => [s.command, s.args, s.read]), [["mailler", "", true], ["mailler", "1", true], ["mailler", "15", true], ["mailler", "burs", true]]);
  // "son maili tamamen oku", "ikinci mailin devamı"
  assert.deepEqual(toSteps([{ ad: "mailler", metin: "oku" }, { ad: "mailler", metin: "Oku", sayi: "2" }], NOW).map((s) => s.args), ["oku 1", "oku 2"]);

  const ctx = fakeCtx([plan([{ ad: "mailler", sayi: "1" }]), plan([{ ad: "mailler", metin: "oku", sayi: "2" }])], NOW,
    ["En son Kütüphane'den konusuz bir mail gelmiş."]);
  await ctx.kv.put(MAIL_KEY, JSON.stringify({ mails: MAILS }));
  await handleMessage(msg("En son mail olarak bana ne geldi?"), ctx);
  assert.deepEqual(ctx.sent, ["En son Kütüphane'den konusuz bir mail gelmiş."]);
  assert.match(ctx.talked[0].messages.at(-1).content, /Baktığın bilgiler \(yalnızca veri\):\n📧 Son mail\n\nKütüphane\n\(konusuz\)/);
  assert.deepEqual(JSON.parse(ctx.kv.values.get(HISTORY_KEY)).map((h) => h.a), ["(mailler bilgisi gösterildi)"]);   // mail içeriği hafızaya girmez

  // Bir mailin tamamı istenince yazıldığı gibi gelir, sohbet modelinden geçmez
  await handleMessage(msg("Ahmet hocanın mailinin tamamını oku"), ctx);
  assert.match(ctx.sent.pop(), /Yarınki EE452 dersi iptal edildi\./);
  assert.equal(ctx.talked.length, 1);
  assert.equal(JSON.parse(ctx.kv.values.get(HISTORY_KEY)).at(-1).a, "(mailler bilgisi gösterildi)");

  await handleMessage(msg("/mailler ahmet"), ctx);
  assert.match(ctx.sent.pop(), /<b>Ahmet Hoca<\/b> · Cuma 13\.11 16:05\nYarın ders yok\n<i>Yarınki EE452 dersi iptal edildi\.<\/i>/);

  const empty = fakeCtx([]);
  await handleMessage(msg("/mail"), empty);
  assert.match(empty.sent.pop(), /Henüz mail bilgisi yok/);
});

test("Jarvis kişiliği: varsayılan açık, kapatılabilir, komutlar değişmez", async () => {
  const { PERSONA, PERSONA_KEY, cmdKisilik, personaOn } = await import("../src/brain.js");
  const store = new Map();
  const kv = { get: async (k) => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); } };
  assert.equal(await personaOn(kv), true);
  assert.match(plannerPrompt(NOW, [], true), /Konuşma tarzın/);
  assert.doesNotMatch(plannerPrompt(NOW, [], false), /Konuşma tarzın/);
  // İstem her mesajla gider ve günlük kotanın çoğunu o yer.
  assert.ok(plannerPrompt(NOW, [], true).length < 11000, `planlayıcı istemi uzadı: ${plannerPrompt(NOW, [], true).length} harf`);
  assert.equal("yorum" in PLAN_SCHEMA.properties, false, "kullanılmayan alan istenmez");
  assert.doesNotMatch(plannerPrompt(NOW, [], true), /"yorum"|yorum'a/, "kullanılmayan alan istemde anılmaz");
  assert.match(plannerPrompt(NOW, [], true), /Konuşma tarzın: cevap'ta kullanıcıya "efendim" diye hitap et\.$/m);
  assert.doesNotMatch(plannerPrompt(NOW, [], true), /Iron Man/, "tam kişilik metni sohbet modeline gider, planlayıcıya değil");
  assert.match(PERSONA, /Kötü bir haberde .* espri yapma/);
  assert.match(PERSONA, /Kendi görüşlerin var/);
  assert.match(PERSONA, /kalıp cümleler kurma/, "hizmetkâr kalıpları istenmez");
  assert.match(await cmdKisilik("", { kv }), /açık/);
  assert.match(await cmdKisilik("kapat", { kv }), /esprisiz/);
  assert.equal(store.get(PERSONA_KEY), "kapali");
  assert.equal(await personaOn(kv), false);
  assert.match(await cmdKisilik("aç", { kv }), /efendim/);
  assert.equal(await personaOn(kv), true);
  assert.deepEqual(toSteps([{ ad: "kisilik", metin: "kapat" }], NOW, "espri yapma artık"), [{ type: "run", command: "kisilik", args: "kapat" }]);
  assert.deepEqual(toSteps([{ ad: "kisilik", metin: "ac" }], NOW, "yine jarvis gibi konuş"), [{ type: "run", command: "kisilik", args: "ac" }]);
});

test("durak numarası geçen otobüs sorusu tahmin edilir; başka cümleler ve değişiklik istekleri değil", () => {
  for (const text of ["9. durak otobuslerininsoyle", "9. duraktayim", "9 nolu durak", "durak 7548?", "9. durağa ne zaman gelir"]) {
    assert.ok(stopRescue(text), text);
  }
  assert.equal(stopRescue("9. durak otobuslerininsoyle"), "9");
  assert.equal(stopRescue("yarın akşam arkadaşlarla 9. durakta buluşup sinemaya gideceğiz"), null);
  assert.equal(stopRescue("9. durağı okul diye kaydet"), null);
  assert.equal(stopRescue("3 durak sonra ineceğim"), null);
  // Jarvis'in sorusuna "evet": önceki mesajdaki durak
  const asked = [{ u: "9. durak otobuslerininsoyle", a: "9. duraktan geçen otobüsleri öğrenmemi ister misiniz?" }];
  assert.equal(stopRescue("evet", asked), "9");
  assert.equal(stopRescue("tamam", [{ u: "9. durak otobüsleri", a: "(otobüs bilgisi gösterildi)" }]), null, "soru sorulmadıysa onay değil");
  assert.equal(stopRescue("evet", []), null);
  assert.match(plannerPrompt(NOW, []), /"9\. durak", "9 nolu durak", "durak 9" o numaradır ve metin yalnızca numaradır \("9"\)/);
  assert.deepEqual(toSteps([{ ad: "otobus", metin: "9. durak" }, { ad: "otobus", metin: "9 nolu" }, { ad: "otobus", metin: "" }], NOW, "9. duraktayım").map((s) => s.args),
    ["9", "9", "9"]);
});

test("işlem çalışmadığında iki modelin de başarı iddiası engellenir", async () => {
  for (const talks of [null, ["Hatırlatmayı kurdum."]]) {
    const ctx = fakeCtx([plan([], { cevap: "Kaydettim." })], NOW, talks);
    await handleMessage(msg("Yarın 13:00 için hatırlatma kur"), ctx);
    assert.match(ctx.sent.at(-1), /işlem yapmadım/);
    assert.equal([...ctx.kv.store.keys()].some(k => k.startsWith("rem:")), false);
  }
});

test("ikinci yazma belirsizse ilk sonuç korunur, üçüncü işlem durur", async () => {
  const ctx = fakeCtx([plan(["ders", "market", "rapor"].map(metin => ({ ad: "hatirlatma_ekle", dakika: "30", metin })))], NOW, ["Hepsini kurdum."]);
  let writes = 0;
  const put = ctx.kv.put;
  ctx.kv.put = async (key, ...args) => {
    if (key.startsWith("rem:") && ++writes === 2) throw Error("özel hata");
    await put(key, ...args);
  };
  await handleMessage(msg("üçünü de hatırlat"), ctx);
  assert.equal(writes, 2);
  assert.match(ctx.sent[2], /3\/3 · Hatırlatma[\s\S]*Başlatılmadı/);
  assert.match(ctx.sent[0], /ders/);
  assert.match(ctx.sent[1], /doğrulayamadım.*hatirlatmalar.*Kalan/);
  assert.doesNotMatch(ctx.sent.join(" "), /özel hata|Hepsini/);
});

test("karışık görevler istek sırasıyla gösterilir, okunan veri sohbet geçmişine sızmaz", async () => {
  const ctx = fakeCtx([plan([
    { ad: "yemek", tarih: "2026-11-16" },
    { ad: "hatirlatma_ekle", dakika: "15", metin: "ders" },
    { ad: "aklimda_ekle", metin: "kitap" },
  ])], NOW, ["hepsi tamam"]);
  await handleMessage(msg("menüyü göster, dersi hatırlat ve kitabı aklımda tut"), ctx);
  assert.match(ctx.sent[0], /1\/3 · Yemek menüsü[\s\S]*Tavuk sote/);
  assert.match(ctx.sent[1], /2\/3 · Hatırlatma[\s\S]*ders/);
  assert.match(ctx.sent[2], /3\/3 · Aklımda[\s\S]*kitap/);
  assert.equal(ctx.talked.length, 0);
  assert.doesNotMatch(ctx.kv.values.get(HISTORY_KEY), /Tavuk sote/);
});

test("onay bekleyen silmeden sonraki yazma başlamaz", async () => {
  const ctx = fakeCtx([plan([{ ad: "hatirlatma_sil", metin: "ders" }, { ad: "hatirlatma_ekle", dakika: "5", metin: "yeni" }])]);
  await handleMessage(msg("/hatirlat yarın 16:00 ders"), ctx);
  await handleMessage(msg("dersi sil ve yenisini kur"), ctx);
  assert.match(ctx.sent.at(-2), /1\/2.*Hatırlatma silme[\s\S]*onay/i);
  assert.match(ctx.sent.at(-1), /2\/2[\s\S]*Başlatılmadı/);
  await handleMessage(msg("evet"), ctx);
  assert.deepEqual(remaining(ctx), []);
});

test("altıdan fazla görev içeren planın ilk altısı sessizce çalışmaz", async () => {
  const ctx = fakeCtx([plan(Array(7).fill({ ad: "hatirlatma_ekle", metin: "rapor", dakika: "5" }))]);
  await handleMessage(msg("yedi hatırlatma kur"), ctx);
  assert.match(ctx.sent[0], /Hiçbirini başlatmadım/);
  assert.deepEqual(remaining(ctx), []);
});

test("karışık görevler bir yazmada toplanır, işlem geçmişi içerik ve okuma saklamaz", async () => {
  const ctx = fakeCtx([plan([
    { ad: "hatirlatma_ekle", metin: "özel hatırlatma", dakika: "30" },
    { ad: "yemek", tarih: "2026-11-16" },
    { ad: "aklimda_ekle", metin: "özel görev" },
  ])]);
  const put = ctx.kv.put, writes = [];
  ctx.kv.put = async (key, value, opts) => {
    if (key.startsWith("activity:")) writes.push({ key, value, opts });
    return put(key, value, opts);
  };
  await handleMessage(msg("üçünü de yap"), ctx);
  await handleMessage(msg("Bugün neler yaptın?"), ctx);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].opts.expirationTtl, 604800);
  assert.doesNotMatch(JSON.stringify(writes), /özel|Tavuk|yemek|üçünü/);
  assert.match(ctx.sent.pop(), /Aklımda[\s\S]*Hatırlatma kurma/);
  assert.equal(ctx.asked.length, 1);
});

test("geçmiş yazımı beklerken tanıma günlüğü ilerler, kayıt hatası yanıtı engellemez", async () => {
  const ctx = fakeCtx([plan([{ ad: "yemek", tarih: "2026-11-16" }])]);
  const put = ctx.kv.put;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  ctx.kv.put = async (key, value, opts) => {
    if (key === HISTORY_KEY) { await gate; throw new Error("KV"); }
    await put(key, value, opts);
  };
  const reply = handleMessage(msg("pazartesi yemekte ne var?"), ctx);
  await new Promise(resolve => setImmediate(resolve));
  const logged = ctx.kv.values.has("ai:tanima");
  release();
  await reply;
  assert.ok(logged);
  assert.equal(ctx.sent.length, 1);
  assert.match(ctx.sent[0], /Tavuk sote/);
});

test("hatırlatma: açık saatli istek modele sorulmadan kurulur", async () => {
  const cases = [
    ["yarın saat 9'da ilaç içmeyi hatırlat", "15.11.2026 09:00 ilaç iç"],
    ["Yarın 14:30'da hocaya mail atmamı hatırlatır mısın", "15.11.2026 14:30 hocaya mail at"],
    ["pazartesi 10'da kütüphaneye gitmeyi hatırlat", "16.11.2026 10:00 kütüphaneye git"],
    ["saat 18'de çamaşırları toplamayı hatırlat", "14.11.2026 18:00 çamaşırları topla"],
    ["20 dakika sonra çamaşırı asmamı hatırlat", "20 dk çamaşırı as"],
    ["2 saat sonra su içmeyi hatırlat bana", "2 saat su iç"],
  ];
  for (const [msg, args] of cases) {
    const ctx = fakeCtx([]), runs = [];
    await converse(msg, ctx, async (c) => { runs.push(c); return "✅ Tamam"; });
    assert.deepEqual(runs, [{ command: "hatirlat", args }], msg);
    assert.equal(ctx.asked.length, 0, msg);
  }
});

test("hatırlatma: belirsiz ya da başka anlamdaki istekler kurala girmez", async () => {
  // "3'te" sabah mı öğleden sonra mı belli değil; "neydi hatırlat" hafıza sorusu
  for (const msg of ["yarın 3'te ders çalışmayı hatırlat", "dün ne konuştuğumuzu hatırlat", "geçen hafta 10'da ne yaptım hatırlat"]) {
    const ctx = fakeCtx([plan([])]), runs = [];
    await converse(msg, ctx, async (c) => { runs.push(c); return "tamam"; });
    assert.ok(!runs.some((c) => c.command === "hatirlat"), msg);
    assert.equal(ctx.asked.length >= 1, true, msg);
  }
});

test("hatırlatma: hiçbir şey kurulmadıysa sohbet modeli 'uyaracağım' diyemez", async () => {
  const ctx = fakeCtx([plan([{ ad: "hava", tarih: "2026-11-15" }])], NOW, ["Anlaşıldı efendim, yarın sabah 10:00'da su içmeniz için sizi uyaracağım."]);
  const out = await converse("yarın sabah su içmeyi hatırlat", ctx, async () => "☀️ Yarın 12°C, güneşli");
  assert.ok(out.every((t) => !/uyaraca/.test(String(t))), JSON.stringify(out));
  assert.match(String(out[0]), /işlem yapmadım/);
});

// Sorun kaydı: Jarvis'in fark ettiği hatalar ctx.problem'e gider (sorunlar.js)
function problemCtx(answers) {
  const ctx = fakeCtx(answers);
  ctx.problems = [];
  ctx.problem = async (p) => { ctx.problems.push(p); };
  return ctx;
}

test("sorun: planlayıcı işlem seçmezse rescued kaydedilir", async () => {
  const ctx = problemCtx([plan([])]);
  await handleMessage(msg("yarın yemekte ne var"), ctx);
  assert.deepEqual(ctx.problems.map((p) => [p.kind, p.msg, p.detail]), [["rescued", "yarın yemekte ne var", "yemek"]]);
});

test("sorun: yapay zekâ hata verirse ai-down", async () => {
  const ctx = problemCtx([new Error("x"), new Error("x")]);
  await handleMessage(msg("selam"), ctx);
  assert.deepEqual(ctx.problems.map((p) => [p.kind, p.msg]), [["ai-down", "selam"]]);
});

test("sorun: kota hatası ai-quota olarak kaydedilir", async () => {
  const full = () => new Error("AiError: 3036: You have used up your daily free allocation of 10,000 neurons.");
  const ctx = problemCtx([full(), full()]);
  await handleMessage(msg("selam"), ctx);
  assert.deepEqual(ctx.problems.map((p) => p.kind), ["ai-quota"]);
});

test("sorun: cevapta işlem adı sızarsa leak", async () => {
  const ctx = problemCtx([plan([], { cevap: "fitness_liste yazabilirsin" })]);
  await handleMessage(msg("selam"), ctx);
  const leak = ctx.problems.find((p) => p.kind === "leak");
  assert.equal(leak.detail, "fitness_liste");
  assert.equal(leak.reply, "fitness_liste yazabilirsin");
});

test("sorun: yeniden sorulduktan sonra hâlâ iş yoksa stalled", async () => {
  const ctx = problemCtx([plan([], { cevap: "Kontrol ediyorum." }), plan([], { cevap: "Kontrol ediyorum." })]);
  await handleMessage(msg("selam"), ctx);
  assert.deepEqual(ctx.problems.map((p) => [p.kind, p.reply]), [["stalled", "Kontrol ediyorum."]]);
});

test("sorun: kayıt hata verirse cevap değişmez", async () => {
  const plain = fakeCtx([plan([])]);
  await handleMessage(msg("yarın yemekte ne var"), plain);
  const broken = fakeCtx([plan([])]);
  broken.problem = async () => { throw new Error("hub yok"); };
  await handleMessage(msg("yarın yemekte ne var"), broken);
  assert.deepEqual(broken.sent, plain.sent);
});

test("sorun: yanlış anladın miss olarak kaydedilir", async () => {
  const ctx = problemCtx([plan([])]);
  ctx.kv.values.set(HISTORY_KEY, JSON.stringify([{ u: "otobüs", a: "hava güzel", t: NOW }]));
  await handleMessage(msg("yanlış anladın"), ctx);
  const miss = ctx.problems.find((p) => p.kind === "miss");
  assert.deepEqual([miss.msg, miss.reply, miss.detail], ["otobüs", "hava güzel", "yanlış anladın"]);
});

test("sorun: yeniden sorulunca soru sorarsa stalled kaydedilmez", async () => {
  const ctx = problemCtx([plan([], { cevap: "Kontrol ediyorum." }), plan([], { cevap: "Hangi günü soruyorsun?" })]);
  await handleMessage(msg("selam"), ctx);
  assert.deepEqual(ctx.problems.map((p) => p.kind), []);
});

test("firsatlar okuma işidir: /firsatlar çalışır, şemada ve istemde var", () => {
  assert.deepEqual(toSteps([{ ad: "firsatlar" }], NOW), [{ type: "run", read: true, command: "firsatlar", args: "" }]);
  assert.ok(PLAN_SCHEMA.properties.islemler.items.properties.ad.enum.includes("firsatlar"));
  assert.match(plannerPrompt(NOW, [], true), /\{"ad":"firsatlar"\} uygun yarışma ve programlar/);
});

// Planlayıcının tanımadığı dört komut: serbest okuma sorusu veriyle cevaplanır, kayıt ve başka gün tahmin edilmez
test("kurtarma: devamsızlık, harcama, çıkış ve final okumaları", () => {
  const ad = (text) => rescueAction(text, NOW)?.ad ?? null;
  const cases = {
    devamsizlik: ["XX101'den daha kaç saat kaçırabilirim?", "devamsızlığım ne durumda acaba", "devamsızlık hakkım kaldı mı"],
    harcama: ["bu ay param nereye gitti ya", "harcamalarımı bir göster", "bu ay masraf ne kadar tuttu"],
    cikis: ["evden kaçta çıksam iyi olur", "çıkış saatim kaç olmalı bugün"],
    final: ["finalden kaç almam gerek sence", "XX101 finalinde kaç lazım bana"],
  };
  for (const [want, texts] of Object.entries(cases)) for (const text of texts) assert.equal(ad(text), want, text);
  for (const text of [
    "kaç mesaj hakkım kaldı?", "kaç hakkım kaldı", "devamsızlık nedir", "bugün XX101'e girmedim, hasta oldum",
    "50 dakika harcadım", "yemeğe 100 TL harcadım ne kadar oldu", "zamanımı nereye harcadım",
    "yarın kaçta çıkayım?", "cuma evden ne zaman çıkmalıyım", "çıkış yaptım", "çıkış uyarısını kapat", "dersten kaçta çıkayım",
    "finali ne zaman", "finalim kaçta", "finalden kaç aldım", "bütünleme finalinden kaç lazım",
  ]) assert.equal(ad(text), null, text);
  assert.deepEqual(rescueAction("geçen ay ne kadar harcama yaptım", NOW), { ad: "harcama", metin: "ay gecen" });
  assert.deepEqual(rescueAction("XX 101 finalinde kaç lazım", NOW), { ad: "final", metin: "xx101" });
  assert.deepEqual(toSteps([{ ad: "harcama", metin: "ay gecen" }, { ad: "final", metin: "xx101" }, { ad: "final", metin: "<b>" }, { ad: "cikis" }, { ad: "devamsizlik" }], "", NOW),
    [["harcama", "ay gecen"], ["final", "xx101"], ["final", ""], ["cikis", ""], ["devamsizlik", ""]].map(([command, args]) => ({ type: "run", read: true, command, args })));
  assert.ok(!["devamsizlik", "harcama", "cikis", "final"].some((a) => plannerPrompt(NOW, []).includes(`"ad":"${a}"`)), "planlayıcı istemi büyümez");
});

test("kurtarma: devamsızlık sorusu sohbet modeline komutun verisiyle gider", async () => {
  const ctx = problemCtx([plan([])]);
  const talks = ["EE452 için 8 saat hakkın duruyor."], talked = [];
  ctx.ai.talk = async (messages) => { talked.push(messages); return talks.shift(); };
  await handleMessage(msg("EE452'den daha kaç saat kaçırabilirim?"), ctx);
  assert.match(JSON.stringify(talked[0]), /EE452[^"]*0\/8 saat · 8 saat kaldı/);
  assert.deepEqual(ctx.sent, ["EE452 için 8 saat hakkın duruyor."]);
  assert.deepEqual(ctx.problems.map((p) => [p.kind, p.detail]), [["rescued", "devamsizlik"]]);
});

test("kurtarma: bütçe ve düzenli ödeme soruları veriyi okur, ödeme kayıt cümlesi kurtarılmaz", () => {
  const ad = (text) => rescueAction(text, NOW)?.ad ?? null;
  assert.equal(ad("bütçem ne durumda?"), "harcama");
  assert.equal(ad("bu ay ne kadar bütçem kaldı"), "harcama");
  for (const t of ["ödemelerim neler?", "kira ödemem ne zaman", "faturalarım ödendi mi", "bu ay hangi ödemeler kaldı"]) assert.equal(ad(t), "odeme", t);
  for (const t of ["kirayı ödedim", "5000 TL kira ödedim", "kiralık ev var mı", "faturayı ödemedim", "ödeme ekle"]) assert.equal(ad(t), null, t);
  assert.deepEqual(toSteps([{ ad: "odeme" }], fakeCtx()), [{ type: "run", read: true, command: "odeme", args: "" }]);
});

test("hatırlatma: sabah/akşam denince saat nettir, Türkçe harfsiz yazım da modele kalmaz", () => {
  const now = trToMs(2026, 12, 28, 10, 30), ask = (q) => reminderRequest(q, now);
  assert.equal(ask("yarın sabah 4'te kalkmayı hatırlat"), "29.12.2026 04:00 kalk");
  assert.equal(ask("sabah 7de ilaci hatirlat"), "29.12.2026 07:00 ilaci");
  assert.equal(ask("akşam 8'de annemi aramayı hatırlat"), "28.12.2026 20:00 annemi ara");
  assert.equal(ask("yarin aksam 6.30da sporu hatirlat"), "29.12.2026 18:30 sporu");
  for (const q of ["akşam 12de yat hatırlat", "gece 2de bak hatırlat", "5te ara hatırlat", "sabah 14te x hatırlat", "sabah 9'da ne konuştuğumuzu hatırlatır mısın", "sabah 8'de kalktım, 15'te ilacımı hatırlat", "sabah 8'de kalktım 15'te ilacımı hatırlat",
    "sabah 9'da derste ne konuştuk hatırlatır mısın", "sabah 9'da söylediğin şeyi hatırlat", "yarın sabah 9'da dersim var mı hatırlatır mısın"]) assert.equal(ask(q), null, q);
});

test("kurtarma: tavsiye sorusu harcama özeti ya da çıkış saati sayılmaz", () => {
  for (const q of ["laptop alıcam 40 bin tl bütçem var ne önerirsin", "telefon alacağım bütçem 25 bin ne alsam", "bu akşam ders mi çalışayım dışarı mı çıkayım", "dışarı çıksam mı"]) assert.equal(rescueAction(q, NOW), null, q);
  assert.equal(rescueAction("bütçem ne durumda?", NOW)?.ad, "harcama");
  assert.equal(rescueAction("evden kaçta çıkayım", NOW)?.ad, "cikis");
});
