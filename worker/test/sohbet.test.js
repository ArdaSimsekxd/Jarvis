import assert from "node:assert/strict";
import { test } from "node:test";
import { aiChat, aiTalk, handleMessage } from "../src/index.js";
import { HISTORY_KEY, plannerPrompt } from "../src/brain.js";
import { aiText } from "../src/ai.js";
import { AKLIMDA_KEY } from "../src/aklimda.js";
import { MEMORY_KEY } from "../src/memory.js";
import { aboutUser, chatHtml, chatParts, chatPrompt, pastTurns, resultPrompt, sinceLast } from "../src/sohbet.js";
import { trToMs } from "../src/logic.js";

const NOW = trToMs(2026, 11, 16, 8, 30);   // Pazartesi 16.11.2026 08:30

function fakeKv() {
  const values = new Map();
  return {
    values,
    ttl: new Map(),
    async put(key, value, opts) { values.set(key, value); this.ttl.set(key, opts?.expirationTtl); },
    async get(key) { return values.get(key) ?? null; },
    async delete(key) { values.delete(key); },
    async list() { return { keys: [], list_complete: true }; },
  };
}

// plans: planlayıcının sırayla vereceği cevaplar. talk: sohbet modelinin cevabı (metin, Error ya da null = yok)
function fakeCtx(plans = [], talk = "Uzun ve açıklayıcı cevap.") {
  const sent = [], talked = [];
  return {
    now: NOW, chatId: "42", kv: fakeKv(), sent, talked,
    send: async (t) => { sent.push(t); return true; },
    schedule: { 1: [{ start: "09:00", end: "10:50", code: "EE452", room: "B201", note: "" }] },
    id: () => "id1",
    ai: {
      chat: async () => {
        const next = plans.shift();
        if (next instanceof Error) throw next;
        return next;
      },
      ...(talk === null ? {} : {
        talk: async (messages, options) => {
          talked.push({ messages, options });
          if (talk instanceof Error) throw talk;
          return talk;
        },
      }),
    },
  };
}
const msg = (text) => ({ chat: { id: 42 }, text });
const chat = (cevap = "Kısa cevap.") => ({ islemler: [], yorum: "", cevap, sohbet: "evet" });

test("sohbet: asıl cevabı sohbet modeli yazar, geçmiş ve bağlam ona gider", async () => {
  const ctx = fakeCtx([chat("Türev bir eğimdir.")], "**Türev**, bir fonksiyonun anlık değişim hızıdır.\n\n- Örnek: `x²` için `2x`");
  await ctx.kv.put(HISTORY_KEY, JSON.stringify([{ u: "selam", a: "Merhaba efendim." }]));
  await handleMessage(msg("türev nedir?"), ctx);
  assert.deepEqual(ctx.sent, ["<b>Türev</b>, bir fonksiyonun anlık değişim hızıdır.\n\n• Örnek: <code>x²</code> için <code>2x</code>"]);
  const [{ messages, options }] = ctx.talked;
  assert.equal(messages[0].role, "system");
  assert.match(messages[0].content, /Şu an: Pazartesi 2026-11-16 08:30/);
  assert.match(messages[0].content, /Bugünkü dersler: 09:00 EE452 \(B201\)/);
  assert.match(messages[0].content, /Asla komut önerme/);
  assert.doesNotMatch(messages[0].content, /\/hava|\/ara|\/hatirlat/, "sohbet modeline komut önermesi söylenmez");
  assert.deepEqual(messages.slice(1), [
    { role: "user", content: "selam" }, { role: "assistant", content: "Merhaba efendim." }, { role: "user", content: "türev nedir?" },
  ]);
  assert.equal(options.maxTokens > 500, true);
  const history = JSON.parse(ctx.kv.values.get(HISTORY_KEY));
  assert.equal(history.length, 2);
  assert.match(history[1].a, /^\*\*Türev\*\*, bir fonksiyonun anlık değişim hızıdır\.\n\n- Örnek/);   // modelin kendi yazısı, paragraflarıyla
});

test("sohbet: sohbet modeli cevap veremezse planlayıcının kısa cevabı gider", async () => {
  const broken = fakeCtx([chat("Türev bir eğimdir.")], new Error("model yok"));
  await handleMessage(msg("türev nedir?"), broken);
  assert.deepEqual(broken.sent, ["Türev bir eğimdir."]);

  const empty = fakeCtx([chat("Kısa.")], "");
  await handleMessage(msg("türev nedir?"), empty);
  assert.deepEqual(empty.sent, ["Kısa."]);

  const none = fakeCtx([chat("Kısa.")], null);   // sohbet modeli kurulmamış
  await handleMessage(msg("türev nedir?"), none);
  assert.deepEqual(none.sent, ["Kısa."]);
});

test("sohbet: planlayıcı sohbet demese de cevabı sohbet modeli yazar, kısa cevap taslak olur", async () => {
  const ctx = fakeCtx([{ islemler: [], yorum: "", cevap: "Hangi gün?" }], "Olur, hangi gün için hatırlatayım?");
  await handleMessage(msg("hatırlat"), ctx);
  assert.deepEqual(ctx.sent, ["Olur, hangi gün için hatırlatayım?"]);
  assert.match(ctx.talked[0].messages[0].content, /kısa bir taslak cevap var: "Hangi gün\?"/);

  const none = fakeCtx([{ islemler: [], yorum: "", cevap: "Hangi gün?" }], null);   // sohbet modeli yoksa kısa cevap gider
  await handleMessage(msg("hatırlat"), none);
  assert.deepEqual(none.sent, ["Hangi gün?"]);

  const talk = fakeCtx([chat("Kısa.")]);   // sohbetse planlayıcının tek cümlesi taslak olmaz
  await handleMessage(msg("canım sıkılıyor"), talk);
  assert.doesNotMatch(talk.talked[0].messages[0].content, /taslak/);
});

test("sohbet: sesli konuşmada (konuşma modu, Siri) cevap kısa ve işaretsiz istenir", async () => {
  for (const prompt of [chatPrompt(NOW, "", "", "", true), resultPrompt(NOW, "", true)]) {
    assert.match(prompt, /Bu konuşma sesli: cevabın yüksek sesle okunacak\. Kısa tut/);
    assert.doesNotMatch(prompt, /Telegram'da gösterilir/);
  }
  assert.doesNotMatch(chatPrompt(NOW, "", ""), /Bu konuşma sesli/);
  assert.doesNotMatch(resultPrompt(NOW, ""), /Bu konuşma sesli/);
  const ctx = { ...fakeCtx([chat("Kısa.")]), voice: true };
  await handleMessage(msg("canım sıkılıyor"), ctx);
  assert.match(ctx.talked[0].messages[0].content, /Bu konuşma sesli/);
});

test("sohbet: planlayıcı işi yapmadan söz verirse 'anlayamadım' yerine Jarvis kendisi konuşur", async () => {
  const ctx = fakeCtx([
    { islemler: [], yorum: "", cevap: "Hemen kontrol edeyim." },
    { islemler: [], yorum: "", cevap: "Bakıyorum efendim." },
  ], "Tam neyi merak ettiğini çıkaramadım: derslerini mi, ödevlerini mi?");
  await handleMessage(msg("durumum nasıl"), ctx);
  assert.deepEqual(ctx.sent, ["Tam neyi merak ettiğini çıkaramadım: derslerini mi, ödevlerini mi?"]);
  assert.doesNotMatch(ctx.talked[0].messages[0].content, /taslak/, "söz veren cevap taslak olmaz");
});

test("sohbet: Jarvis fikrini söyleyen bir konuşma arkadaşı gibi konuşur, sonuçlara da yorum katar", () => {
  const prompt = chatPrompt(NOW, "", "");
  assert.match(prompt, /konuşma arkadaşısın/);
  // Yapabildiklerinin hepsini bilir: "sistemimde yüklü değil" gibi bir uydurma yapmaz
  for (const what of ["otobüsleri ve tramvayı", "nöbetçi eczane", "son depremlere", "kargolara", "bilgisayarı kilitlemek", "telefonu çaldırmak",
    "hafızaya not", "son başvuru tarihlerine", "anı defterini", "\"9. durak\" 9 numaralı duraktır"]) assert.ok(prompt.includes(what), what);
  assert.match(prompt, /"sistemimde yüklü değil" ya da "bunu yapamam" deme/);
  assert.match(prompt, /Bir komut botu değilsin/);
  assert.match(prompt, /mesajın altındaki duyguya ve ihtiyaca da karşılık ver/);
  assert.match(prompt, /kendi görüşünü açıkça söyle/);
  assert.match(prompt, /"Bir yapay zekâ olarak..."/);
  assert.doesNotMatch(prompt, /yardımcı olabilirim/, "Jarvis cümleleri yasak değil");
  assert.match(prompt, /Bakıyormuş gibi de yapma/);
  const result = resultPrompt(NOW, "");
  assert.match(result, /kısa bir yorum ya da öneri ekle/);
  assert.match(result, /Yorumun bilgiyi değiştirmesin/);
  assert.match(result, /"bu size kalmış" deyip geçme/);
});

test("sohbet: planlayıcı son 4 mesajı kısaltılmış görür, sohbet modeli son 8'i", async () => {
  const history = Array.from({ length: 10 }, (_, i) => ({ u: `soru ${i}`, a: `cevap ${i} ${"uzun ".repeat(100)}` }));
  const prompt = plannerPrompt(NOW, history);
  assert.doesNotMatch(prompt, /soru 5\n/);
  assert.match(prompt, /Kullanıcı: soru 6\n/);
  assert.match(prompt, /Kullanıcı: soru 9\n/);
  assert.equal(prompt.includes("uzun ".repeat(70)), false);
  const turns = pastTurns(history);
  assert.equal(turns.length, 16);
  assert.equal(turns[0].content, "soru 2");
  assert.deepEqual(pastTurns("bozuk"), []);
});

test("sohbet: geçmişe en fazla 8 mesaj ve uzun cevabın 1200 harfi yazılır", async () => {
  const ctx = fakeCtx([chat()], "a".repeat(5000));
  await ctx.kv.put(HISTORY_KEY, JSON.stringify(Array.from({ length: 8 }, (_, i) => ({ u: `s${i}`, a: `c${i}` }))));
  await handleMessage(msg("anlat"), ctx);
  const history = JSON.parse(ctx.kv.values.get(HISTORY_KEY));
  assert.equal(history.length, 8);
  assert.equal(history[0].u, "s1");
  assert.equal(history[7].a.length, 1200);
  assert.equal(ctx.sent.length, 2);   // 5000 harf iki mesaja bölünür
});

test("sohbet: konuşma bir gün saklanır; uzun bir aradan sonra modeller yeni konu olabileceğini bilir", async () => {
  const ctx = fakeCtx([chat()]);
  await ctx.kv.put(HISTORY_KEY, JSON.stringify([{ u: "sabah sınavım var", a: "Başarılar efendim.", t: NOW - 5 * 3600000 }]));
  await handleMessage(msg("selam"), ctx);
  assert.match(ctx.talked[0].messages[0].content, /Son konuşmanız 5 saat önceydi: yeni mesaj büyük ihtimalle yeni bir konu/);
  assert.deepEqual(ctx.talked[0].messages.slice(1, 3).map((m) => m.content), ["sabah sınavım var", "Başarılar efendim."]);
  const history = JSON.parse(ctx.kv.values.get(HISTORY_KEY));
  assert.equal(history.at(-1).t, NOW);
  assert.equal(ctx.kv.ttl.get(HISTORY_KEY), 24 * 60 * 60);

  const recent = [{ u: "a", a: "b", t: NOW - 10 * 60000 }];
  assert.doesNotMatch(chatPrompt(NOW, "", "", "", sinceLast(recent, NOW)), /Son konuşmanız/);
  assert.match(plannerPrompt(NOW, [{ u: "a", a: "b", t: NOW - 5 * 3600000 }]),
    /Önceki konuşma \(son mesaj 5 saat önceydi, yeni mesaj yeni bir konu olabilir; yalnızca bağlam için\)/);
  assert.match(plannerPrompt(NOW, recent), /Önceki konuşma \(yalnızca bağlam için\)/);
  assert.match(plannerPrompt(NOW, [{ u: "a", a: "b" }]), /Önceki konuşma \(yalnızca bağlam için\)/, "saati olmayan eski geçmiş");
  assert.equal(sinceLast("bozuk", NOW), 0);
});

test("sohbet: /yeni geçmişi siler, 'yeni sohbet' cümlesi de", async () => {
  const ctx = fakeCtx([{ islemler: [{ ad: "sohbet_sifirla" }], yorum: "", cevap: "" }]);
  await ctx.kv.put(HISTORY_KEY, JSON.stringify([{ u: "eski", a: "konu" }]));
  await handleMessage(msg("/yeni"), ctx);
  assert.equal(ctx.kv.values.has(HISTORY_KEY), false);
  assert.match(ctx.sent[0], /Yeni sohbet/);

  await ctx.kv.put(HISTORY_KEY, JSON.stringify([{ u: "eski", a: "konu" }]));
  await handleMessage(msg("yeni bir sohbete başlayalım"), ctx);
  const history = JSON.parse(ctx.kv.values.get(HISTORY_KEY));
  assert.deepEqual(history.map((h) => h.u), ["yeni bir sohbete başlayalım"]);   // eski konuşma geri yazılmaz
});

test("sohbet: kullanıcı bağlamı dersler, ödevler, aklımda ve ilgili notlardan oluşur", async () => {
  const ctx = fakeCtx();
  await ctx.kv.put(AKLIMDA_KEY, JSON.stringify({ items: [{ id: "a", text: "süt al", at: NOW }] }));
  await ctx.kv.put(MEMORY_KEY, JSON.stringify({ notes: [
    { id: 1, kind: "not", at: NOW, text: "Wifi şifresi kütüphane: 1234" },
    { id: 2, kind: "not", at: NOW, text: "Annemin doğum günü mart" },
  ] }));
  ctx.cache = { get: async (name) => (name === "canvas" ? { ok: true, homework: [{ due: trToMs(2026, 11, 18, 23, 59), overdue: false, course: "EE452", name: "Lab 3" }] } : null) };
  const about = await aboutUser(ctx, "kütüphane wifi şifresi neydi");
  assert.match(about, /Bugünkü dersler: 09:00 EE452 \(B201\)/);
  assert.match(about, /Bekleyen ödevler: EE452 Lab 3 \(teslim Çarşamba 18\.11 23:59\)/);
  assert.match(about, /Aklımda listesi: süt al/);
  assert.match(about, /Wifi şifresi kütüphane: 1234/);
  assert.doesNotMatch(about, /doğum günü/);

  const bare = fakeCtx();
  bare.schedule = {};
  bare.cache = { get: async () => { throw new Error("yok"); } };
  assert.equal(await aboutUser(bare, "merhaba"), "");
  assert.doesNotMatch(chatPrompt(NOW, "", ""), /Kullanıcı hakkında:\n/);
  assert.match(chatPrompt(NOW, "- x", "KİŞİLİK"), /KİŞİLİK\n\nKullanıcı hakkında:\n- x$/);
});

test("sohbet: panel kapalıyken Jarvis'in Canvas'tan en son okuduğu ödevleri bilir, yaşını da söyler", async () => {
  const ctx = fakeCtx();
  const saved = { ok: true, at: NOW - 3 * 3600000, homework: [
    { due: NOW - 3600000, overdue: false, course: "EE452", name: "Lab 3" },
    { due: NOW + 86400000, overdue: false, course: "MATH201", name: "Ödev 2" },
  ] };
  ctx.cache = { get: async (name) => (name === "homework" ? saved : null) };
  const about = await aboutUser(ctx, "bu hafta yoğun muyum");
  assert.match(about, /Bekleyen ödevler \(Canvas'a 3 saat önce bakıldı; o zamandan beri teslim edilmiş olabilir\): EE452 Lab 3 \(gecikti, teslim/);
  assert.match(about, /MATH201 Ödev 2 \(teslim/);

  ctx.cache = { get: async (name) => (name === "homework" ? { ok: true, at: NOW, homework: [] } : null) };
  assert.match(await aboutUser(ctx, "ödevim var mı"), /- Bekleyen ödev yok$/m);
  ctx.cache = { get: async () => null };
  assert.doesNotMatch(await aboutUser(ctx, "selam"), /ödev/);
});

test("sohbet: modelin yazdığı biçim güvenli Telegram HTML'ine çevrilir", () => {
  assert.equal(chatHtml("<script>alert(1)</script> & **kalın** *eğik*"), "&lt;script&gt;alert(1)&lt;/script&gt; &amp; <b>kalın</b> <i>eğik</i>");
  assert.equal(chatHtml("## Başlık\n* madde\n2 * 3 * 4"), "<b>Başlık</b>\n• madde\n2 * 3 * 4");
  assert.equal(chatHtml("Kod:\n```js\nif (a < b) **x**\n```\nbitti"), "Kod:\n<pre>if (a &lt; b) **x**</pre>\nbitti");
});

test("sohbet: uzun cevap paragraflardan bölünür, kod bloğu bölünmez", () => {
  const para = "x".repeat(2000);
  assert.equal(chatParts(`${para}\n\n${para}`).length, 2);
  const code = `\`\`\`\n${"satır\n\n".repeat(400)}\`\`\``;
  const parts = chatParts(`Giriş\n\n${code}\n\nSon`, 3000);
  assert.equal(parts.filter((p) => p.includes("<pre>")).length, 1);
  assert.equal(parts.every((p) => (p.match(/<pre>/g) ?? []).length === (p.match(/<\/pre>/g) ?? []).length), true);
  assert.deepEqual(chatParts("y".repeat(7000), 3000).map((p) => p.length), [3000, 3000, 1000]);
});

test("sohbet: fotoğrafa dayanan cevap geçmişe yazılmaz", async () => {
  const ctx = fakeCtx([chat()], "Fotoğrafta bir devre şeması var.");
  ctx.ai.see = async () => "AÇIKLAMA: devre şeması\nYAZI: R1 10k";
  ctx.tgFile = async () => new Uint8Array([0xff, 0xd8, 0xff]);
  const { converse } = await import("../src/brain.js");
  const out = await converse("bu ne?", ctx, async () => "", { context: "devre şeması R1 10k" });
  assert.deepEqual(out, ["Fotoğrafta bir devre şeması var."]);
  assert.match(ctx.talked[0].messages.at(-1).content, /devre şeması R1 10k/);
  assert.equal(JSON.parse(ctx.kv.values.get(HISTORY_KEY))[0].a, "(fotoğraf hakkında cevap verildi)");
});

test("model cevabı: farklı biçimler okunur, düşünme kısmı atılır", () => {
  assert.equal(aiText({ response: "r" }), "r");
  assert.equal(aiText({ choices: [{ message: { content: "c" } }] }), "c");
  assert.equal(aiText({ output_text: "o" }), "o");
  assert.equal(aiText({ output: [{ type: "reasoning", content: [{ text: "düşünce" }] }, { type: "message", content: [{ text: "m" }] }] }), "m");
  assert.equal(aiText("<think>hmm</think>\nCevap"), "Cevap");
  assert.equal(aiText("hmm</think>Cevap"), "Cevap");
  assert.equal(aiText("<|channel>thought\nhmm<channel|>Cevap"), "Cevap");
  assert.equal(aiText("<think>yarım kaldı"), "");
  assert.equal(aiText({ choices: [{ message: { content: null } }] }), "");
  assert.equal(aiText(null), "");
});

test("sohbet modeli: hata ya da boş cevapta planlayıcının modeli denenir", async () => {
  const calls = [];
  const env = (first) => ({
    CHAT_MODEL: "@cf/google/gemma-4-26b-a4b-it", AI_MODEL: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    AI: { run: async (model, input) => { calls.push({ model, input }); return model.includes("gemma") ? first() : { response: "yedek" }; } },
  });
  assert.equal(await aiTalk(env(() => ({ choices: [{ message: { content: "gemma" } }] })), []), "gemma");
  assert.deepEqual(calls[0].input.chat_template_kwargs, { enable_thinking: false });
  assert.equal(await aiTalk(env(() => { throw new Error("5007: model yok"); }), []), "yedek");
  assert.equal(calls.at(-1).input.chat_template_kwargs, undefined);   // diğer modellere gönderilmez
  assert.equal(await aiTalk(env(() => ({ choices: [{ message: { content: "" } }] })), []), "yedek");

  const same = { AI_MODEL: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", AI: { run: async () => { throw new Error("kota"); } } };
  await assert.rejects(aiTalk(same, []), /kota/);
});

test("planlayıcı: OpenAI biçiminde dönen modelin cevabı okunur", async () => {
  const plan = '{"islemler":[{"ad":"yemek","tarih":"2026-11-16"}],"cevap":""}';
  const calls = [];
  const env = (model, out) => ({ AI_MODEL: model, AI: { run: async (m, input) => { calls.push(input); return out; } } });
  // gpt-oss, Gemma, GLM: { choices: [{ message: { content, reasoning } }] }; eskiden yalnız response okunuyordu
  const choices = { choices: [{ message: { content: plan, reasoning: "düşünme" } }] };
  assert.equal(await aiChat(env("@cf/openai/gpt-oss-20b", choices), [], { schema: {} }), plan);
  // Llama JSON kipinde response'u hazır nesne olarak döner; nesne olduğu gibi geçer
  const obj = { islemler: [] };
  assert.equal(await aiChat(env("@cf/meta/llama-3.3-70b-instruct-fp8-fast", { response: obj }), []), obj);
  assert.equal(await aiChat(env("@cf/meta/llama-3.3-70b-instruct-fp8-fast", { response: "tamam" }), []), "tamam");
  // Gemma planlayıcıda da düşünmeden cevap verir (zaman aşımına düşmesin); diğerlerine gönderilmez
  await aiChat(env("@cf/google/gemma-4-26b-a4b-it", choices), []);
  assert.deepEqual(calls.at(-1).chat_template_kwargs, { enable_thinking: false });
  assert.equal(calls[0].chat_template_kwargs, undefined);
});

test("sohbet: yapılmayan işe 'yaptım' denmez; planlayıcının dürüst cevabı ya da sabit cümle gider", async () => {
  const { converse, falseDeed } = await import("../src/brain.js");
  assert.equal(falseDeed("ışığı kapat", "Işıkları kapattım efendim."), true);
  assert.equal(falseDeed("Işığı açar mısın?", "Açtım efendim."), true);
  assert.equal(falseDeed("annemi arar mısın", "Aradım."), true);
  assert.equal(falseDeed("müziği durdurur musun?", "Müziği durdurdum."), true);
  assert.equal(falseDeed("onu biraz aç", "Tabii, biraz daha açtım: ..."), false);
  assert.equal(falseDeed("bu konuyu biraz daha açar mısın?", "Konuyu kısaca açtım: ..."), false);
  assert.equal(falseDeed("iki ders ara var, notlarıma bakar mısın?", "Notlarında aradım ama yok."), false);
  assert.equal(falseDeed("hesap yap 5+5", "Hesabı yaptım: 10"), false);
  assert.equal(falseDeed("bana şiir yaz", "Yazdım: ..."), false);
  assert.equal(falseDeed("annemi aradım", "İyi ki aradın."), false);
  assert.equal(falseDeed("ışığı kapat", "Işığı kapatamam, bağlı değilim."), false);
  const kv = { get: async () => null, put: async () => {}, delete: async () => {} };
  const ask = (cevap) => converse("ışığı kapat", { kv, now: Date.parse("2026-12-28T10:30+03:00"), schedule: {}, reminders: async () => [],
    ai: { chat: async () => ({ islemler: [], cevap, sohbet: "evet" }), talk: async () => "Işıkları kapattım efendim." } }, assert.fail);
  assert.deepEqual(await ask("Işıklara bağlı değilim."), ["Işıklara bağlı değilim."]);
  for (const lie of ["Işığı kapattım.", "Tamam, hallettim."]) assert.match((await ask(lie))[0], /bir şey yapmadım/);
});

test("sohbet: ders sürüyorsa bağlamda sürüyor yazar", async () => {
  const { aboutUser } = await import("../src/sohbet.js");
  const schedule = { 1: [{ code: "EE452", start: "09:00", end: "10:50" }, { code: "ME304", start: "13:00", end: "14:45" }] };
  const kv = { get: async () => null }, at = (t) => aboutUser({ kv, schedule, now: Date.parse(`2026-12-28T${t}+03:00`) }, "x");
  assert.match(await at("10:30"), /EE452 09:00–10:50, şu an sürüyor.*ME304 13:00–14:45, henüz başlamadı/);
  assert.match(await at("11:00"), /EE452 09:00–10:50, bitti/);
});

test("sohbet yönergesi: sen hitabı, taraf seçme ve fiyat belirsizliği", async () => {
  const { PERSONA } = await import("../src/brain.js");
  for (const prompt of [chatPrompt(NOW, "", PERSONA), resultPrompt(NOW, PERSONA)]) assert.match(prompt, /her cümlede "sen" diye hitap et/);
  assert.match(PERSONA, /"siz" deme/);
  assert.match(chatPrompt(NOW), /ilk cümlede birini seç/);
  assert.match(chatPrompt(NOW), /fiyatın değişmiş olabileceğini aynı cevapta belirt/);
});

test("sohbet: 24 saatten yakın teslimin kalan süresi bağlamda yazar", async () => {
  const { aboutUser } = await import("../src/sohbet.js");
  const now = Date.parse("2026-12-28T10:30+03:00"), h = (due) => ({ due: Date.parse(due), overdue: false, course: "EE452", name: "Rapor" });
  const homework = [h("2026-12-29T04:00+03:00"), h("2027-01-01T23:00+03:00"), h("2026-12-28T11:00+03:00"), h("2026-12-28T09:00+03:00")];
  const about = await aboutUser({ kv: { get: async () => null }, schedule: {}, now, cache: { get: async () => ({ ok: true, at: now, homework }) } }, "x");
  assert.equal((about.match(/kaldı/g) ?? []).length, 2);
  assert.match(about, /04:00, 17 saat kaldı\)/);
  assert.match(about, /11:00, 1 saatten az kaldı\)/);
});

test("sohbet: alışveriş tavsiyesine fiyat uyarısı eklenir, zaten varsa ya da konu alışveriş değilse eklenmez", async () => {
  const { withPriceNote } = await import("../src/sohbet.js");
  const q = "laptop alıcam 40 bin tl bütçem var ne önerirsin";
  assert.match(withPriceNote(q, "RTX 4060'lı bir model bulursun."), /Fiyatlara canlı bakmadım/);
  for (const [m, a] of [[q, "Fiyatlar değişmiş olabilir, istersen bakayım."], [q, ""], ["bana film öner", "Yıldızlararası."], ["ders mi çalışayım", "Çalış."]]) assert.equal(withPriceNote(m, a), a);
});
