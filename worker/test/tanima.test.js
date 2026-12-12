import { handleMessage } from "../src/index.js";
import test from "node:test";
import assert from "node:assert/strict";
import { trToMs } from "../src/logic.js";
import { TANIMA_KEY, cmdTanima, learnUser, loadTanima, noteTurn, profileRequest } from "../src/tanima.js";
import { aboutUser } from "../src/sohbet.js";

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}

const at = (hh, mm) => trToMs(2026, 12, 12, hh, mm);

test("tanıma: konuşma turları günlüğe yazılır, gece nota işlenir", async () => {
  const kv = fakeKv();
  await noteTurn(kv, "robotik kulübüne girdim", "Harika, ne yapıyorsunuz?");
  await noteTurn(kv, "drone yapıyoruz", "Güzel.");
  assert.equal((await loadTanima(kv)).log.length, 2);

  const asked = [];
  const ctx = (now, answer = "- Robotik kulübünde, drone yapıyor.\nGözlemlerim: mühendisliğe meraklı.") => ({
    kv, now, ai: { talk: async (messages) => { asked.push(messages); return answer; } },
  });
  assert.equal(await learnUser(ctx(at(3, 30))), false, "04:00'ten önce değil");
  assert.equal(await learnUser(ctx(at(4, 0))), false, "bölünebilen dakikada otobüs taraması var");
  assert.equal(await learnUser(ctx(at(9, 2))), false, "gündüz değil");
  assert.equal(asked.length, 0);

  assert.equal(await learnUser(ctx(at(4, 2))), true);
  assert.match(asked[0][1].content, /\(henüz yok\)[^]*Kullanıcı: robotik kulübüne girdim\nJarvis: Harika/);
  assert.match(asked[0][0].content, /Şifre, kart numarası/);
  const s = await loadTanima(kv);
  assert.match(s.text, /drone/);
  assert.deepEqual(s.log, [], "günlük boşaltılır");
  assert.equal(await learnUser(ctx(at(4, 4))), false, "gecede bir kez");

  // Not sohbet modelinin bağlamına girer
  assert.match(await aboutUser({ kv, now: at(12, 0) }, "selam"), /^Onu tanıdığın kadarıyla[^]*drone/);
});

test("tanıma: model cevap vermezse günlük kalır, gece bir daha denenmez", async () => {
  const kv = fakeKv();
  await noteTurn(kv, "sınavım kötü geçti", "Üzüldüm.");
  const ctx = { kv, now: at(4, 2), ai: { talk: async () => { throw new Error("kota"); } } };
  assert.equal(await learnUser(ctx), false);
  const s = await loadTanima(kv);
  assert.equal(s.log.length, 1);
  assert.equal(s.text, "");
  assert.equal(await learnUser({ ...ctx, now: at(4, 4) }), false);
});

test("tanıma: /tanima gösterir ve siler; not HTML olarak kaçırılır", async () => {
  const kv = fakeKv();
  assert.match(await cmdTanima("", { kv }), /Henüz seni tanıdığım bir not yok/);
  kv.values.set(TANIMA_KEY, JSON.stringify({ text: "<b>kahve</b> sever", day: "", log: [] }));
  assert.match(await cmdTanima("", { kv }), /&lt;b&gt;kahve&lt;\/b&gt; sever/);
  assert.match(await cmdTanima("sil", { kv }), /sildim/);
  assert.equal(kv.values.has(TANIMA_KEY), false);
  kv.values.set(TANIMA_KEY, "bozuk");
  assert.deepEqual(await loadTanima(kv), { text: "", day: "", log: [] });
});

test("tek madde silme diğer satırları ve günlüğü korur, geçersiz silme komutu zararsızdır", async () => {
  const kv = fakeKv({ [TANIMA_KEY]: JSON.stringify({ text: "- Robotik\n- Eski bölüm\n- Fotoğraf", log: [{ u: "test", a: "ok" }] }) });
  const before = kv.values.get(TANIMA_KEY);
  for (const args of ["sil 0", "sil 12", "sil iki", "silme", "temizle 1 2", "unutma"]) {
    await cmdTanima(args, { kv });
    assert.equal(kv.values.get(TANIMA_KEY), before);
  }
  await cmdTanima("sil 2", { kv });
  const s = await loadTanima(kv);
  assert.equal(s.text, "- Robotik\n- Fotoğraf");
  assert.equal(s.log.length, 1);
});

test("kullanıcının düzelttiği ve eklediği bilgiler anında kullanılabilir ve gece korunur", async () => {
  const kv = fakeKv({ [TANIMA_KEY]: JSON.stringify({ text: "- Tarih okuyor.\n- Kitap sever." }) });
  await cmdTanima("düzelt 1 Elektrik elektronik okuyorum.", { kv });
  await cmdTanima("ekle Kısa <yanıt> seviyorum.", { kv });
  await cmdTanima("ekle Kısa <yanıt> seviyorum.", { kv });
  const view = await cmdTanima("", { kv });
  assert.match(view, /1\. Elektrik elektronik/);
  assert.match(view, /2\. Kısa &lt;yanıt&gt; seviyorum/);
  assert.match(view, /3\. Kitap sever/);
  assert.doesNotMatch(view, /Tarih okuyor/);
  assert.match(await aboutUser({ kv, now: at(13, 0) }, "selam"), /Elektrik elektronik/);
  await noteTurn(kv, "Yürümeyi severim", "Peki.");
  await learnUser({ kv, now: at(4, 2), ai: { talk: async () => "- Yürüyüş sever." } });
  assert.match(await cmdTanima("", { kv }), /Elektrik elektronik[^]*Yürüyüş/);
  await cmdTanima("sil 1", { kv });
  assert.doesNotMatch(await aboutUser({ kv, now: at(13, 0) }, "selam"), /Elektrik elektronik/);
});

test("gece özetlenirken silinen profil eski model yanıtıyla geri gelmez", async () => {
  const kv = fakeKv();
  await noteTurn(kv, "eski bilgi", "tamam");
  const saved = await learnUser({ kv, now: at(4, 2), ai: { talk: async () => {
    await cmdTanima("sil", { kv });
    return "Eski bilgi";
  } } });
  assert.equal(saved, false);
  assert.equal(kv.values.has(TANIMA_KEY), false);
});

test("dolu günlükte özet sırasında gelen son mesaj ertesi geceye kalır", async () => {
  const kv = fakeKv();
  for (let i = 0; i < 40; i++) await noteTurn(kv, String(i), "ok");
  const saved = await learnUser({ kv, now: at(4, 2), ai: { talk: async () => {
    await noteTurn(kv, "yeni", "ok");
    return "Özet";
  } } });
  assert.equal(saved, true);
  assert.deepEqual((await loadTanima(kv)).log.map(t => t.u), ["yeni"]);
});

test("okuma hatası boş profil gibi işlenip eski bilgiler ezilmez", async () => {
  const kv = fakeKv({ [TANIMA_KEY]: "orijinal" });
  kv.get = async () => { throw new Error("ağ"); };
  await assert.rejects(noteTurn(kv, "yeni", "ok"));
  assert.match(await cmdTanima("ekle kısa cevap", { kv }), /okuyamadım/i);
  assert.equal(kv.values.get(TANIMA_KEY), "orijinal");
});

test("profil komutları ve doğrudan profil sorusu model çağırmadan çalışır", async () => {
  const kv = fakeKv(), sent = [];
  const ctx = { kv, chatId: 1, send: async t => sent.push(t), ai: { chat: assert.fail } };
  const ask = (text, id = 1) => handleMessage({ chat: { id }, text }, ctx);
  await ask("/tanıma ekle Kısa cevapları severim.");
  await ask("/tanima sil", 2);
  await ask("Beni nasıl tanıyorsun?");
  assert.match(sent.at(-1), /1\. Kısa cevapları severim/);
  await ask("/tanima düzelt 1 Uzun cevapları severim.");
  await ask("/yeni");
  await ask("Benim hakkımda neler biliyorsun?");
  assert.match(sent.at(-1), /Uzun cevapları severim/);
  assert.deepEqual((await loadTanima(kv)).log, []);
  await ask("/tanima sil");
  assert.equal(kv.values.has(TANIMA_KEY), false);
});

test("model beklerken düzeltilen bilgiyi eski özete geri koymaz", async () => {
  const kv = fakeKv({ [TANIMA_KEY]: JSON.stringify({ text: "- Eski bilgi" }) });
  await noteTurn(kv, "selam", "selam");
  assert.equal(await learnUser({ kv, now: at(4, 2), ai: { talk: async () => {
    await cmdTanima("düzelt 1 Yeni bilgi", { kv });
    return "Eski bilgi";
  } } }), false);
  const view = await cmdTanima("", { kv });
  assert.match(view, /Yeni bilgi/);
  assert.doesNotMatch(view, /Eski bilgi/);
});

test("uzun veya fazla sabit bilgi daha önce eklenenleri düşürmez", async () => {
  const kv = fakeKv();
  for (let i = 1; i <= 8; i++) await cmdTanima("ekle Bilgi " + i, { kv });
  const before = kv.values.get(TANIMA_KEY);
  await cmdTanima("ekle Bilgi 9", { kv });
  await cmdTanima("düzelt 3 " + "x".repeat(141), { kv });
  assert.equal(kv.values.get(TANIMA_KEY), before);
});

test("önceki sürümün kimliksiz günlüğü işlenirken yeni sabit bilgi ve mesaj korunur", async () => {
  const kv = fakeKv({ [TANIMA_KEY]: JSON.stringify({ text: "Eski", log: [{ u: "Soru", a: "Yanıt" }] }) });
  const saved = await learnUser({ kv, now: at(4, 2), ai: { talk: async () => {
    await cmdTanima("ekle Düzenli yürürüm.", { kv });
    await noteTurn(kv, "son", "ok");
    return "Özet";
  } } });
  assert.equal(saved, true);
  const profile = await loadTanima(kv);
  assert.deepEqual(profile.fixed, ["Düzenli yürürüm."]);
  assert.deepEqual(profile.log.map(t => t.u), ["son"]);
});

test("açık tercih, alışkanlık ve proje komutları model çağırmadan konuya göre güncellenir", async () => {
  const kv = fakeKv(), sent = [];
  const ctx = { kv, chatId: "1", send: async t => sent.push(t), ai: { chat: assert.fail } };
  const ask = text => handleMessage({ chat: { id: "1" }, text }, ctx);
  await ask("Kahve tercihimi sade olarak kaydet.");
  await ask("Kahve tercihimi sütlü olarak güncelle.");
  assert.match(sent.at(-1), /Güncelledim/);
  await ask("Kahve alışkanlığımı sabah bir fincan olarak kaydet");
  await ask("Jarvis projemi test aşamasında olarak kaydet");
  await ask("/tanima proje JARVIS = <yayında>");
  await ask("/tanima proje Jarvis");
  assert.equal(sent.at(-1), "Proje · JARVIS = &lt;yayında&gt;");
  await ask("/tanima tercih");
  assert.equal(sent.at(-1), "Tercih · Kahve = sütlü");
  await ask("/tanima aliskanlik kahve");
  assert.match(sent.at(-1), /sabah bir fincan/);
  const s = await loadTanima(kv);
  assert.equal(s.fixed.length, 3);
  assert.deepEqual(s.log, []);
  const context = await aboutUser({ kv, now: at(12, 0) }, "kahve");
  assert.match(context, /sütlü/);
  assert.doesNotMatch(context, /sade|test aşamasında/);
});

test("sabit bilgi sınırında da konu ve numarayla güncellenir, başka tür aynı konuyu ezmez", async () => {
  const kv = fakeKv();
  await cmdTanima("alışkanlık Okuma süresi = 15 dakika", { kv });
  for (let i = 1; i < 8; i++) await cmdTanima("ekle Bilgi " + i, { kv });
  await cmdTanima("aliskanlik OKUMA SURESI = 30 dakika", { kv });
  assert.match(await cmdTanima("alışkanlık okuma süresi", { kv }), /30 dakika/);
  await cmdTanima("düzelt 1 45 dakika", { kv });
  assert.match(await cmdTanima("alışkanlık okuma süresi", { kv }), /45 dakika/);
  assert.match(await cmdTanima("proje Okuma süresi = aktif", { kv }), /En fazla/);
  const before = kv.values.get(TANIMA_KEY);
  for (const arg of ["proje = yanlış", "proje Jarvis =", "tercih x = " + "x".repeat(141), "proje Jarvis"]) {
    await cmdTanima(arg, { kv });
  }
  assert.equal(kv.values.get(TANIMA_KEY), before);
});

test("gece özeti düzeltilen, silinen ve sabit başlıkla çelişen bilgileri geri getirmez", async () => {
  const kv = fakeKv({ [TANIMA_KEY]: JSON.stringify({ text: "- Eski şehir\n- Eski bölüm" }) });
  await cmdTanima("düzelt 1 Yeni şehir", { kv });
  await cmdTanima("sil 2", { kv });
  await cmdTanima("proje Jarvis = aktif", { kv });
  assert.doesNotMatch(kv.values.get(TANIMA_KEY), /Eski şehir|Eski bölüm/);
  await noteTurn(kv, "selam", "merhaba");
  let prompt;
  const result = await learnUser({ kv, now: at(4, 2), ai: { talk: async messages => {
    prompt = messages[1].content;
    return "• eski şehir.\n- Eski bölüm!\n- Proje · Jarvis = durdu\n- Yeni şehir\n- Okumayı sever";
  } } });
  assert.equal(result, true);
  assert.match(prompt, /Yeni şehir[^]*Proje · Jarvis = aktif/);
  assert.equal((await loadTanima(kv)).text, "- Okumayı sever");
  await cmdTanima("sil", { kv });
  assert.equal(kv.values.has(TANIMA_KEY), false);
});

test("model beklerken değişen sabit bilgi eski özetle tekrar yazılmaz", async () => {
  const kv = fakeKv();
  await cmdTanima("proje Jarvis = taslak", { kv });
  await noteTurn(kv, "bir mesaj", "ok");
  const saved = await learnUser({ kv, now: at(4, 2), ai: { talk: async () => {
    await cmdTanima("proje Jarvis = yayında", { kv });
    return "Jarvis taslak aşamasında";
  } } });
  assert.equal(saved, false);
  assert.equal((await loadTanima(kv)).log.length, 1);
  assert.doesNotMatch(await cmdTanima("", { kv }), /taslak/);
});

test("profil isteği yalnızca açık kayıt kalıplarını kabul eder", () => {
  assert.equal(profileRequest("Sabah okuma alışkanlığımı Günde 50 sayfa olarak güncelle."), "aliskanlik Sabah okuma = Günde 50 sayfa");
  assert.equal(profileRequest("KAHVE TERCİHİMİ Sade olarak KAYDET"), "tercih KAHVE = Sade");
  for (const text of ["Kahve tercihimi sade olarak kaydet?", "Kahve tercihimi sade olarak kaydetme", "Kitap okuyorum", "Jarvis projemi anlat"]) {
    assert.equal(profileRequest(text), null);
  }
});
