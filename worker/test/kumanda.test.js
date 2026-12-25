import assert from "node:assert/strict";
import { test } from "node:test";
import { handleMessage } from "../src/index.js";
import { cmdKumanda, kumandaRequest } from "../src/kumanda.js";
import { PENDING_KEY } from "../src/logic.js";
import { stepError } from "../src/rutin.js";

test("kumanda: cümleler adımlara çevrilir", () => {
  for (const [text, ...steps] of [
    ["Kaydet'e tıkla.", ["tikla", "Kaydet'e"]], ["Jarvis, kaydet düğmesine bas", ["tikla", "kaydet düğmesine"]], ["7'ye tıkla", ["tikla", "7'ye"]], ["7'ye bas", ["tikla", "7'ye"]],
    ["ikinci videoya tıklar mısın?", ["tikla", "ikinci videoya"]], ["Numaraları göster", ["numara"]], ["aşağı kaydır", ["kaydir", "asagi"]], ["en üste çık", ["kaydir", "bas"]],
    ["Full ekran yap", ["tamekran", "ac"]], ["tam ekrandan çık", ["tamekran", "kapat"]], ["videoyu 1.5 hıza al", ["hiz", "1.5"]], ["Videoyu bir buçuk hıza al", ["hiz", "1.5"]], ["videoyu 1,25 hıza al", ["hiz", "1.25"]],
    ["hızı 2x yap", ["hiz", "2"]], ["videoyu normal hıza al", ["hiz", "1"]], ["30 saniye ileri sar", ["sar", "30"]], ["videoyu 1 dakika geri sar", ["sar", "-60"]],
    ["sesi 0'a al", ["ses", "0"]], ["sesi sıfıra al", ["ses", "0"]], ["sesi 40'a çıkart", ["ses", "40"]], ["sesi %30 yap", ["ses", "30"]], ["yeni sekme aç", ["tus", "yeni_sekme"]], ["geri git", ["tus", "geri"]],
    ["Google'a gir", ["ac", "google"]], ["Google'da Kayseri hava durumu ara", ["ara", "google", "Kayseri hava durumu"]], ["youtube'da İbrahim Tatlıses ara", ["ara", "youtube", "İbrahim Tatlıses"]],
    ["arama kutusuna Çığ & Şelale yaz", ["yaz", "Çığ & Şelale", "arama kutusuna"]], ["buraya merhaba dünya yaz", ["yaz", "merhaba dünya", ""]],
    ["arama kutusuna elma ve armut yaz ve enter'a bas", ["yaz", "elma ve armut", "arama kutusuna"], ["tus", "enter"]],
    ["Google'a gir, kedi videoları yaz ve ara", ["ac", "google"], ["yaz", "kedi videoları", "arama kutusuna"], ["tus", "enter"]],
    ["youtube'u aç sonra barış manço ara", ["ac", "youtube"], ["ara", "youtube", "barış manço"]],
    ["tam ekran yap, sesi 50 yap ve videoyu 1.5 hıza al", ["tamekran", "ac"], ["ses", "50"], ["hiz", "1.5"]],
    ["spotify'ı aç ve sesi 20 yap", ["ac", "spotify"], ["ses", "20"]],
  ]) assert.deepEqual(kumandaRequest(text), steps, text);
});

test("kumanda: başka istekler ve yarım anlaşılan cümle bırakılır", () => {
  for (const text of ["bana bir şiir yaz", "annemi ara", "yarın 9'da beni ara", "Spotify'ı aç", "ödevi yarına yaz", "gmail'deki 2. maile teşekkür yaz", "50 TL harcadım yaz", "geri al", "ekranı kilitle", "bilgisayarı kapat",
    "videoyu 7 hıza al", "sesi 500 yap", "kaydete tıkla ve bilgisayarı kapat", "tıkla", "düğmeye nasıl tıklanır?", "aşağı kaydır\nsil", "/pc ses 3", "", "spotify'ı aç ve annemi ara", "notlarıma süt al yaz", "2 dakika sonra haber ver", "film zamanı deyince netflixi aç, sesi 40 yap", "hızlı bir yemek yap"])
    assert.equal(kumandaRequest(text), null, text);
});

const fakeKv = () => { const data = new Map(); return { data, get: async (k) => data.get(k) ?? null, put: async (k, v) => void data.set(k, v), delete: async (k) => void data.delete(k), list: async () => ({ keys: [], list_complete: true }) }; };
function make(reply, extra = {}) {
  const jobs = [], sent = [], kv = fakeKv();
  const ctx = { chatId: 1, now: Date.UTC(2026, 11, 26, 9), kv, send: async (t) => { sent.push(t); return true; }, pc: { call: async (op, b) => { if (op === "send") jobs.push(b); return { paired: true, online: true, reply: typeof reply === "function" ? reply(b) : reply }; } }, ...extra };
  return { jobs, sent, kv, ctx, say: (text) => handleMessage({ chat: { id: 1 }, text }, ctx) };
}

test("kumanda: yapay zekâsız çalışır, ekrandaki yazı kaçışlanır", async () => {
  const m = make(JSON.stringify({ metin: "Bastım: <b>x</b>." }));
  await m.say("kaydete tıkla");
  assert.deepEqual(m.jobs, [{ is: "kumanda", arg: '{"adimlar":[["tikla","kaydete"]]}' }]);
  assert.equal(m.sent[0], "🖱 Bastım: &lt;b&gt;x&lt;/b&gt;.");
});

test("kumanda: riskli adım ancak evetle ve bir kez onaylanır", async () => {
  const m = make((b) => JSON.stringify(b.arg.includes("onayla") ? { metin: "Bastım: Sil." } : { metin: "“Sil” düğmesine basacağım. Yapayım mı?", kod: "123456" }));
  await m.say("sil düğmesine bas");
  assert.match(m.sent[0], /evet \/ hayır/);
  await m.say("evet");
  await m.say("evet");
  assert.deepEqual(m.jobs.map((j) => j.arg), ['{"adimlar":[["tikla","sil düğmesine"]]}', '{"onayla":"123456"}']);
  await m.say("sil düğmesine bas"); await m.say("hayır");
  assert.equal(m.jobs.length, 3);
});

test("kumanda: bekleyen başka sorunun yerine geçmez", async () => {
  const m = make(JSON.stringify({ metin: "Yapayım mı?", kod: "123456" }));
  await m.kv.put(PENDING_KEY, '{"command":"pc","args":"kapat"}');
  assert.match(await cmdKumanda("sil düğmesine bas", m.ctx), /\/kumanda onayla 123456/);
  assert.equal(m.kv.data.get(PENDING_KEY), '{"command":"pc","args":"kapat"}');
});

test("kumanda: eski program, kapalı bilgisayar ve rutin", async () => {
  assert.match(await cmdKumanda("aşağı kaydır", make("Bu işi bilmiyorum.").ctx), /bilmiyorum/);
  assert.match(await cmdKumanda("bir şeyler", make("").ctx), /anlamadım/);
  const off = make(""); off.ctx.pc = { call: async () => ({ paired: true, online: false }) };
  assert.match(await cmdKumanda("aşağı kaydır", off.ctx), /bağlı değil/);
  await off.say("google'da hava durumu ara");
  assert.match(off.sent[0], /yardim/, "bilgisayar kapalıyken arama normal yoldan gider");
  assert.equal(stepError("/kumanda tam ekran yap"), "");
  assert.notEqual(stepError("/kumanda onayla 123456"), "");
});
