import test from "node:test";
import assert from "node:assert/strict";
import { cmdGunum, cmdSimdi, hourQuestion, lessonQuestion, nowQuestion, studyWindow } from "../src/gunum.js";
import { worldReader } from "../src/dunya.js";
import { handleMessage } from "../src/index.js";
import { trToMs } from "../src/logic.js";

const at = (h, m = 0) => trToMs(2026, 12, 31, h, m);
function make() {
  return {
    now: at(13, 5), chatId: 4, canvas: true, booked: {},
    schedule: { 4: [{ code: "EE<1>", start: "14:00", end: "15:00", room: "A" }] },
    // Görev kaydı yok (her anahtara aynı fitness kaydı döner; görev kaydında bu biçim bozuk sayılırdı)
    kv: { get: async (k) => k === "gorev" ? null : JSON.stringify({ site: { at: at(13), list: [
      { ref: "r", startMs: at(13), endMs: at(14, 30) },
    ] } }) },
    homework: async () => [{ due: at(18), course: "EE", name: "Rapor" }],
    reminders: { pending: async () => [{ at: at(15, 20), text: "Arama" }, { at: at(24), text: "Yılbaşı" }] },
  };
}

test("günüm: devam eden randevu, çakışma ve ilk uygun 45 dakika", async () => {
  const text = await cmdGunum("", make());
  assert.match(text, /13:00–14:30.*Fitness.*sürüyor[^]*14:00–15:00.*EE&lt;1&gt;.*Çakışma[^]*15:20.*Arama[^]*18:00.*Teslim/);
  assert.match(text, /15:25–16:10.*Rapor/);
  assert.doesNotMatch(text, /Yılbaşı/);
});

test("günüm: gece yarısı ve yıl geçişi, komut ve cümle aynı sonucu verir", async () => {
  const sent = [], ctx = { ...make(), send: async t => sent.push(t) };
  for (const text of ["/günüm yarın", "Yarın beni ne bekliyor?"]) await handleMessage({ chat: { id: 4 }, text }, ctx);
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  assert.match(sent[0], /01.01.2027[^]*00:00.*Yılbaşı/);
  assert.doesNotMatch(sent[0], /Rapor|Fitness/);
});

test("günüm: eksik kaynaklar bildirilir ve boş zaman varsayılmaz", async () => {
  const ctx = make();
  ctx.homework = async () => { throw new Error("ağ"); };
  ctx.kv.get = async () => null;
  const text = await cmdGunum("bugün", ctx);
  assert.match(text, /Arama/);
  assert.match(text, /Eksik kaynaklar.*Canvas.*fitness/);
  assert.doesNotMatch(text, /💡/);
});

test("günüm: iç içe aralıklar, tam 45 dakika, erken teslim ve uzun gün", async () => {
  const busy = [{ at: at(9), end: at(12) }, { at: at(10), end: at(11) }];
  assert.equal(studyWindow(busy, at(9), at(12, 45)), at(12));
  assert.equal(studyWindow(busy, at(9), at(12, 44)), null);
  const ctx = make();
  ctx.reminders.pending = async () => Array.from({ length: 100 }, () => ({ at: at(16), text: "<".repeat(90) }));
  const text = await cmdGunum("", ctx);
  assert.ok(text.length < 4000);
  assert.match(text, /kayıt daha/);
});

test("eksik ders listesi bilinen teslimleri saklamaz ve boş zaman önermez", async () => {
  const ctx = make();
  ctx.homeworkSnapshot = async () => ({ items: await ctx.homework(), missing: 1 });
  const text = await cmdGunum("", ctx);
  assert.match(text, /Rapor/);
  assert.match(text, /Eksik kaynaklar · Canvas/);
  assert.doesNotMatch(text, /💡/);
});

test("şimdi: çakışmada yeni iş vermez, devam eden dersi ve sporu gösterir", async () => {
  const text = await cmdSimdi("", { ...make(), now: at(14, 5) });
  assert.match(text, /çakışma[^]*Fitness[^]*EE&lt;1&gt;[^]*15:20/);
  assert.doesNotMatch(text, /💡/);
});

test("şimdi: kullanıcı süresi ve hazırlık paylarından en kısa olanını uygular", async () => {
  const ctx = { ...make(), now: at(12), kv: { get: async () => JSON.stringify({ site: { at: at(12), list: [] } }) } };
  ctx.reminders.pending = async () => [{ at: at(13, 58), text: "Ara" }];
  assert.match(await cmdSimdi("30", ctx), /12:00–12:30/);
  ctx.now = at(13, 25);
  assert.match(await cmdSimdi("", ctx), /13:58.*Ara[^]*13:25–13:50/);
  ctx.now = at(13, 45);
  assert.doesNotMatch(await cmdSimdi("30", ctx), /💡/);
  assert.match(await cmdSimdi("181", ctx), /1–180/);
});

test("şimdi: kısa zaman, yakın teslim, yıl geçişi ve Aklımda", async () => {
  const ctx = { ...make(), now: at(17), booked: null, kv: { get: async k => k === "aklimda" ? JSON.stringify({ items: [{ text: "Kitap <al>" }] }) : null } };
  ctx.homework = async () => [{ due: at(28), course: "Sonra", name: "Lab" }, { due: at(17, 20), course: "EE", name: "Rapor" }];
  const text = await cmdSimdi("", ctx);
  assert.match(text, /17:20.*EE Rapor[^]*17:00–17:15.*ilk adım/);
  assert.equal(text.match(/Rapor/g).length, 1);
  ctx.homework = async () => [];
  assert.match(await cmdSimdi("", ctx), /17:00–17:45.*Kitap &lt;al&gt;/);
  ctx.now = at(23, 54);
  assert.doesNotMatch(await cmdSimdi("30", ctx), /💡/);
});

test("şimdi: kaynağı eksik veya eski veriler boş zaman sayılmaz", async () => {
  const ctx = { ...make(), now: at(16) };
  assert.match(await cmdSimdi("", ctx), /Eksik kaynaklar · güncel fitness/);
  ctx.kv.get = async () => JSON.stringify({ site: { at: ctx.now, list: [{}] } });
  ctx.homeworkSnapshot = async () => ({ missing: 1, items: await ctx.homework() });
  const text = await cmdSimdi("", ctx);
  assert.match(text, /Rapor[^]*Canvas, güncel fitness/);
  assert.doesNotMatch(text, /💡/);
});

test("şimdi: açık sorular ve komut aynı yanıtı verir, model veya kayıt işlemi gerekmez", async () => {
  const sent = [], ctx = { ...make(), send: async t => sent.push(t), ai: { chat: assert.fail } };
  for (const text of ["/şimdi 30", "30 dakikam var, ne önerirsin?", "30 dk var şimdi ne yapayım?"]) {
    await handleMessage({ chat: { id: 4 }, text }, ctx);
  }
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent).size, 1);
  assert.equal(nowQuestion("Şu an ne yapmalıyım?"), "");
  assert.equal(nowQuestion("Şimdi ne yapayım?"), "");
  assert.equal(nowQuestion("Ne önerirsin?"), null);
  assert.equal(nowQuestion("Şimdi ne yapayım? Yarın fitness al"), null);
});

test("günüm: bugünkü, yarınki ve geciken düzenli ödeme görünür; ödenen görünmez", async () => {
  const ctx = make();
  const base = ctx.kv.get;
  const odeme = { next: 5, items: [
    { id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: 31, paid: [] },
    { id: 2, ad: "internet", kurus: 40000, kat: "fatura", gun: 1, paid: ["2026-12"] },
    { id: 3, ad: "telefon", kurus: 30000, kat: "fatura", gun: 10, paid: [] },
    { id: 4, ad: "spor", kurus: 50000, kat: "spor", gun: 20, paid: ["2026-12"] },
    { id: 5, ad: "dergi", kurus: 9000, kat: "dergi", gun: 5, paid: [], bas: "2026-12-20" },   // eklenmeden önceki gün gecikti sayılmaz
  ] };
  ctx.kv = { get: async (k) => (k === "odeme" ? JSON.stringify(odeme) : k.startsWith("harcama:") ? null : base(k)) };
  const text = await cmdGunum("", ctx);
  assert.match(text, /💳 telefon · 300 TL · gecikti\n💳 kira · 5\.000 TL · bugün\n💳 internet · 400 TL · yarın/);
  assert.doesNotMatch(text, /spor|dergi/);
  ctx.kv = { get: async (k) => (k === "odeme" ? "{bozuk" : base(k)) };
  assert.doesNotMatch(await cmdGunum("", ctx), /💳/, "bozuk kayıt Günüm'ü bozmaz");
});

test("günüm: dünya modelinden Canvas yedeği açık okunur; /simdi her anahtarı bir kez okur", async () => {
  const asked = [], reads = [];
  const ctx = make();
  const base = ctx.kv.get;
  ctx.kv = { get: async k => { reads.push(k); return base(k); } };
  const real = worldReader(ctx);
  ctx.world = (opts) => { asked.push(opts); return real(opts); };
  await cmdSimdi("", ctx);
  await cmdGunum("", ctx);
  assert.deepEqual(asked.map(o => [o.canvas, o.parca.includes("odev"), o.parca.includes("konum")]), [[true, true, false], [true, true, false]]);
  assert.deepEqual(reads.filter((k, i) => reads.indexOf(k) !== i), []);   // aynı ctx: ikinci çağrı yeniden okumaz
});

test("günüm: komuttan sonra dünya sıfırlanır, aynı ctx'teki sonraki okuma yazılanı görür", async () => {
  const sent = [], values = new Map();
  const ctx = { ...make(), send: async t => sent.push(t) };
  const base = ctx.kv.get;
  ctx.kv = { get: async k => (values.has(k) ? values.get(k) : k === "odeme" || k.startsWith("harcama:") ? null : base(k)) };
  ctx.world = worldReader(ctx);
  await handleMessage({ chat: { id: 4 }, text: "/gunum" }, ctx);
  values.set("odeme", JSON.stringify({ next: 2, items: [{ id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: 31, paid: [] }] }));   // araya giren yazma
  await handleMessage({ chat: { id: 4 }, text: "/gunum" }, ctx);
  assert.doesNotMatch(sent[0], /💳/);
  assert.match(sent[1], /💳 kira/);
});

test("günüm ve şimdi: okunamayan hafıza, devamsızlık ve ödeme söylenir ama çalışma önerisini engellemez", async () => {
  const ctx = make(), parts = ["mem:notes", "devam", "odeme"], site = ctx.kv.get;
  const base = async (k) => (parts.includes(k) ? null : site(k));   // kayıt yok: eksik değil
  ctx.kv.get = async (k) => { if (parts.includes(k)) throw new Error("kv"); return base(k); };
  const day = await cmdGunum("bugün", ctx);
  assert.match(day, /Eksik kaynaklar · hafıza \(sınavlar\), devamsızlık, ödemeler/);
  assert.match(day, /💡[^]*15:25–16:10.*Rapor/);
  const fresh = async (k) => (k === "fit:state" ? JSON.stringify({ site: { at: at(16), list: [] } }) : ctx.kv.get(k));   // 16:00'da güncel fitness
  const now = await cmdSimdi("", { ...ctx, now: at(16), kv: { get: fresh } });
  assert.match(now, /Rapor\n💡 <b>16:00–16:45<\/b>/);
  assert.match(now, /Eksik kaynaklar · hafıza \(sınavlar\), devamsızlık, ödemeler/);
  assert.doesNotMatch(now, /Boş vaktini doğrulayamadım/);
  // Biçim dışı kayıt da okunamamış sayılır; kaynaklar sağlamken satır yok
  ctx.kv.get = async (k) => (k === "odeme" ? '{"x":1}' : base(k));
  assert.match(await cmdGunum("bugün", ctx), /Eksik kaynaklar · ödemeler$/m);
  ctx.kv.get = base;
  assert.doesNotMatch(await cmdGunum("bugün", ctx), /Eksik kaynaklar/);
});

test("günüm: akışta saatli satırı olan sınav üstte tekrarlanmaz; saatsiz ve başka günün geri sayımı kalır; öneri ve /simdi aynı", async () => {
  const notes = { notes: [
    { id: 1, kind: "tarih", day: "2026-12-31", time: "14:00", text: "EE vize" },
    { id: 2, kind: "tarih", day: "2027-01-01", text: "MAT final" },
    { id: 3, kind: "tarih", day: "2027-01-01", time: "10:00", text: "FIZ vize" },
  ] };
  const ctx = (h) => ({ now: at(h), chatId: 1, canvas: true, booked: null, homework: async () => [],
    schedule: { 4: [{ code: "EE1", start: "11:00", end: "12:00" }] },
    kv: { get: async (k) => (k === "mem:notes" ? JSON.stringify(notes) : null) }, reminders: { pending: async () => [] } });
  assert.equal(await cmdGunum("", ctx(9)), [
    "<b>Günün kalanı · Perşembe, 31.12.2026</b>",
    "🎓 MAT final · yarın",
    "🎓 FIZ vize · yarın 10:00",
    "11:00–12:00  📚 EE1",
    "14:00  🎓 EE vize",
    "",
    "💡 09:00–09:45 · EE vize için çalışabilirsin.",
  ].join("\n"));
  assert.equal(await cmdGunum("yarın", ctx(9)), [
    "<b>Yarın · Cuma, 01.01.2027</b>",
    "🎓 EE vize · bugün 14:00",
    "🎓 MAT final · yarın",
    "10:00  🎓 FIZ vize",
  ].join("\n"), "yarının akışındaki FIZ üstte yok; bugünkü EE ve saatsiz MAT kalır");
  // /simdi kendi satırlarını yazar, değişmez
  assert.equal(await cmdSimdi("", ctx(9)), "Sırada 11:00 · 📚 EE1\n🎓 EE vize · bugün 14:00\n💡 <b>09:00–09:45</b> arası bu sınava çalışabilirsin.");
  assert.equal(await cmdSimdi("", ctx(13)), "🎓 EE vize · bugün 14:00\n💡 <b>13:00–13:45</b> arası bu sınava çalışabilirsin.");
});

test("günüm: hedefsiz boş blok bunu açıkça söyler; ödevli, sınavlı ve eksik kaynaklı öneri aynı kalır", async () => {
  const ctx = ({ notes = [], homework = [], canvas = true } = {}) => ({ now: at(9), chatId: 1, canvas, booked: null,
    homework: async () => homework, schedule: { 4: [{ code: "EE1", start: "11:00", end: "12:00" }] },
    kv: { get: async (k) => (k === "mem:notes" ? JSON.stringify({ notes }) : null) }, reminders: { pending: async () => [] } });
  const tip = async (c) => (await cmdGunum("", c)).split("\n").filter((l) => l.startsWith("💡"));
  assert.deepEqual(await tip(ctx()), ["💡 09:00–09:45 boş · bekleyen teslim ya da 3 gün içinde sınav görünmüyor."]);
  // 5 gün sonraki sınav hedef olmaz: geri sayım üstte, blok yine hedefsiz
  const far = await cmdGunum("", ctx({ notes: [{ id: 1, kind: "tarih", day: "2027-01-05", text: "MAT vize" }] }));
  assert.match(far, /🎓 MAT vize · 5 gün sonra/);
  assert.match(far, /💡 09:00–09:45 boş · bekleyen teslim ya da 3 gün içinde sınav görünmüyor\.$/);
  assert.deepEqual(await tip(ctx({ homework: [{ due: at(18), course: "EE", name: "Rapor" }] })), ["💡 09:00–09:45 · EE Rapor için çalışabilirsin."]);
  assert.deepEqual(await tip(ctx({ notes: [{ id: 1, kind: "tarih", day: "2027-01-02", text: "FIZ vize" }] })), ["💡 09:00–09:45 · FIZ vize için çalışabilirsin."]);
  // Eksik kaynakta öneri yok
  assert.deepEqual(await tip(ctx({ canvas: false })), []);
  assert.deepEqual(await tip({ ...ctx(), schedule: {} }), []);
});

test("günüm: sınav sonucu, not ilanı ve itiraz tarihleri geri sayıma ve çalışma önerisine girmez; gerçek sınav kalır", async () => {
  const notice = [
    { id: 1, kind: "tarih", day: "2026-12-31", time: "14:00", text: "EE vize sonuçları" },
    { id: 2, kind: "tarih", day: "2027-01-01", text: "MAT final notları ilan" },
    { id: 3, kind: "tarih", day: "2027-01-02", text: "Vize notu itiraz son gün" },
  ];
  const ctx = (h, list) => ({ now: at(h), chatId: 1, canvas: true, booked: null, homework: async () => [],
    schedule: { 4: [{ code: "EE1", start: "11:00", end: "12:00" }] },
    kv: { get: async (k) => (k === "mem:notes" ? JSON.stringify({ notes: list }) : null) }, reminders: { pending: async () => [] } });
  const exam = { id: 4, kind: "tarih", day: "2027-01-01", time: "10:00", text: "FIZ vize" };
  assert.equal(await cmdGunum("", ctx(9, [...notice, exam])), [
    "<b>Günün kalanı · Perşembe, 31.12.2026</b>",
    "🎓 FIZ vize · yarın 10:00",
    "11:00–12:00  📚 EE1",
    "",
    "💡 09:00–09:45 · FIZ vize için çalışabilirsin.",
  ].join("\n"));
  assert.equal(await cmdSimdi("", ctx(9, [...notice, exam])), "Sırada 11:00 · 📚 EE1\n🎓 FIZ vize · yarın 10:00\n💡 <b>09:00–09:45</b> arası bu sınava çalışabilirsin.");
  // Yalnız duyurular: geri sayım yok, öneri hedefsiz
  const only = await cmdGunum("", ctx(9, notice));
  assert.doesNotMatch(only, /🎓|sonuçları|notları|itiraz/);
  assert.match(only, /💡 09:00–09:45 boş · bekleyen teslim ya da 3 gün içinde sınav görünmüyor\./);
  assert.doesNotMatch(await cmdSimdi("", ctx(9, notice)), /🎓|sınava/);
});

test("günüm: tarih ve saatli 'açıklandı' sınav duyurusu geri sayımda ve öneride kalır; sonuç duyurusu girmez", async () => {
  const list = [
    { id: 1, kind: "tarih", day: "2027-01-01", time: "10:00", text: "FIZ vize tarihi açıklandı: 01.01 10:00" },
    { id: 2, kind: "tarih", day: "2027-01-01", text: "EE vize sonuçları açıklandı" },
  ];
  const c = { now: at(9), chatId: 1, canvas: true, booked: null, homework: async () => [],
    schedule: { 4: [{ code: "EE1", start: "11:00", end: "12:00" }] },
    kv: { get: async (k) => (k === "mem:notes" ? JSON.stringify({ notes: list }) : null) }, reminders: { pending: async () => [] } };
  assert.equal(await cmdGunum("", c), [
    "<b>Günün kalanı · Perşembe, 31.12.2026</b>",
    "🎓 FIZ vize tarihi açıklandı: 01.01 10:00 · yarın 10:00",
    "11:00–12:00  📚 EE1",
    "",
    "💡 09:00–09:45 · FIZ vize tarihi açıklandı: 01.01 10:00 için çalışabilirsin.",
  ].join("\n"));
  assert.match(await cmdSimdi("", c), /🎓 FIZ vize tarihi açıklandı: 01\.01 10:00 · yarın 10:00\n💡 <b>09:00–09:45<\/b> arası bu sınava çalışabilirsin\./);
});

test("saat sorusu: sabah 4, geçmiş saat yarına, gece yarısı günün sonu", () => {
  const now = trToMs(2026, 12, 28, 10, 30), ask = (q, t = now) => hourQuestion(q, t)?.at ?? null;
  assert.equal(ask("sabah 4te ne var"), trToMs(2026, 12, 29, 4));
  assert.equal(ask("Sabah 4'te ne olacak?", trToMs(2026, 12, 28, 2)), trToMs(2026, 12, 28, 4));
  assert.equal(ask("4te ne var"), trToMs(2026, 12, 28, 16));
  assert.equal(ask("akşam 8 de ne var"), trToMs(2026, 12, 28, 20));
  assert.equal(ask("yarın 15:30'da dersim var mı"), trToMs(2026, 12, 29, 15, 30));
  assert.equal(ask("gece yarısı ne var", trToMs(2026, 12, 31, 23)), trToMs(2027, 1, 1));
  assert.equal(ask("Yarın 07:30'da dersim var mı?"), trToMs(2026, 12, 29, 7, 30));
  assert.equal(ask("Yarın 9’da dersim var mı?"), trToMs(2026, 12, 29, 9));
  assert.equal(ask("akşam 12'de ne var"), trToMs(2026, 12, 29));
  assert.equal(ask("bugün gece 1'de ne var"), trToMs(2026, 12, 29, 1));
  assert.equal(ask("bugün gece 7'de ne var"), trToMs(2026, 12, 28, 19));
  assert.equal(ask("yarın gece 1'de ne var"), trToMs(2026, 12, 30, 1));
  assert.equal(ask("gece 00:30'da ne var", trToMs(2026, 12, 28, 0, 10)), trToMs(2026, 12, 28, 0, 30));
  assert.equal(ask("bugün gece 3te ne var", trToMs(2026, 12, 28, 0, 10)), trToMs(2026, 12, 28, 3));
  for (const q of ["3 kişi ne var", "25te ne var", "sabah 4te ne var hatırlat", "sabah 4'te kalktım"]) assert.equal(ask(q), null, q);
});

test("saat sorusu: o saatteki kayıt, sonraki kayıt ve gece yarısından önceki teslim, modele sorulmadan", async () => {
  const sent = [], ctx = { ...make(), send: async t => sent.push(t), ai: { chat: assert.fail } };
  ctx.homework = async () => [{ due: at(23, 59), course: "EE", name: "Rapor" }];
  for (const text of ["saat 14:30'da ne var", "akşam 8de ne var", "gece yarısı ne var", "gece 00:10'da ne var"]) await handleMessage({ chat: { id: 4 }, text }, ctx);
  assert.match(sent[0], /14:00–15:00 · 📚 EE/);
  assert.match(sent[1], /Kayıtlı bir şey yok\.\nSonra 23:59 · 📝 Teslim/);
  assert.match(sent[3], /23:59 · 📝 Teslim/);
  assert.match(sent[2], /23:59 · 📝 Teslim[^]*00:00 · ⏰ Yılbaşı/);
});

test("şimdi sorusu günlük yazımı da anlar", () => {
  assert.equal(nowQuestion("simdi 30 dakikam var ne yapiyim"), "30");
  assert.equal(nowQuestion("bi 5 dakka bosum simdi ne yapayim"), "5");
});

test("ders listesi sorusu programdan cevaplanır, daha dar sorular modele kalır", () => {
  assert.equal(lessonQuestion("Bugün hangi derslerim vardı?"), "bugun");
  assert.equal(lessonQuestion("yarın derslerim ne"), "yarin");
  assert.equal(lessonQuestion("hangi derslerim var"), "");
  for (const q of ["yarın derslerim ne bide yemekhanede ne var", "hangi derslerim zor", "derslerim nasıl gidiyor"]) assert.equal(lessonQuestion(q), null, q);
});
