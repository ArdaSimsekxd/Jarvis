import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRSAT_KEY, MIN_SCORE, QUERIES, cmdFirsatlar, isScanTime, mailItems, parseScores, scanOpportunities, searchItems } from "../src/firsat.js";
import { MAIL_KEY, trToMs } from "../src/logic.js";
import { loadMemory } from "../src/memory.js";
import { SEARCH_URL } from "../src/web.js";

const NOW = trToMs(2026, 12, 12, 9, 23);   // Cumartesi 09:23 (tarama dakikası)

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, get: async (k) => values.get(k) ?? null, put: async (k, v) => { values.set(k, v); }, delete: async (k) => { values.delete(k); } };
}

const RESULTS = {
  "Huawei ICT Competition Türkiye başvuru": [
    { url: "https://www.huawei.com/tr/ict-competition-2026", title: "Huawei ICT Competition 2026-2027", content: "Üniversite öğrencilerine açık ağ, bulut ve yapay zekâ yarışması. Son başvuru 15 Ocak 2027." },
    { url: "https://haber.example.com/ict-sonuclari-2025", title: "ICT Competition 2025 kazananları", content: "Geçen yılın kazananları açıklandı." },
  ],
  "Teknoloji Liderleri programı başvuru": [
    { url: "https://huawei.com/tr/ict-competition-2026/", title: "Huawei ICT Competition (kopya)", content: "aynı sayfa" },
  ],
};

function fakeCtx({ scores, mails = [], kv = fakeKv(), webKey = "t" } = {}) {
  const sent = [], asked = [], searched = [];
  if (mails.length) kv.values.set(MAIL_KEY, JSON.stringify({ mails }));
  return {
    now: NOW, kv, webKey, profile: "4. sınıf elektrik-elektronik mühendisliği öğrencisi; RF, gömülü sistemler.",
    sent, asked, searched,
    send: async (t) => { sent.push(t); },
    webFetch: async (url, init) => {
      assert.equal(url, SEARCH_URL);
      assert.equal(init.headers.Authorization, "Bearer t");
      const body = JSON.parse(init.body);
      searched.push(body);
      return new Response(JSON.stringify({ results: RESULTS[body.query] ?? [] }), { status: 200 });
    },
    ai: { chat: async (messages) => { asked.push(messages); return JSON.stringify(scores(messages)); } },
  };
}

test("fırsat: her sabah 09:20'den sonra, 10'un katı dakikalarda değil", () => {
  assert.equal(isScanTime(NOW), true);
  assert.equal(isScanTime(trToMs(2026, 12, 12, 9, 30)), false, "otobüs taraması dakikası");
  assert.equal(isScanTime(trToMs(2026, 12, 12, 9, 13)), false);
  assert.equal(isScanTime(trToMs(2026, 12, 12, 10, 23)), false);
});

test("fırsat: arama sonuçları ve son maillerden adaylar", () => {
  const items = searchItems({ results: [...RESULTS["Huawei ICT Competition Türkiye başvuru"], { url: "javascript:alert(1)", title: "x" }, { title: "adressiz" }] });
  assert.deepEqual(items.map((i) => i.key), ["huawei.com/tr/ict-competition-2026", "haber.example.com/ict-sonuclari-2025"]);
  assert.equal(searchItems({ results: RESULTS["Teknoloji Liderleri programı başvuru"] })[0].key, items[0].key, "www ve sondaki / aynı adres");
  const mails = mailItems([
    { uid: 1, at: NOW - 3600e3, from: "Kariyer Merkezi", subject: "Teknoloji Liderleri başvuruları başladı", text: "..." },
    { uid: 2, at: NOW - 3600e3, from: "Hoca", subject: "Ödev 3", text: "cuma teslim" },
    { uid: 3, at: NOW - 5 * 864e5, from: "X", subject: "Hackathon", text: "" },
    { uid: 4, at: NOW - 3600e3, from: "IEEE", subject: "Duyuru", text: "IEEE hackathon kayıtları açıldı" },
  ], NOW);
  assert.deepEqual(mails.map((m) => [m.key, m.mail]), [["mail:1", "1"], ["mail:4", "4"]], "yalnız son 2 günün fırsat kokan mailleri");
});

test("fırsat: puanlar doğrulanır, geçmiş tarihli olanın puanı düşer", () => {
  const items = [{ key: "a", title: "A" }, { key: "b", title: "B" }];
  const raw = JSON.stringify({ firsatlar: [
    { no: 1, puan: 9, ad: "A", neden: "uygun", son_tarih: "2027-01-15" },
    { no: 2, puan: 9, ad: "B", neden: "uygun", son_tarih: "2026-12-01" },
    { no: 3, puan: 10, ad: "yok", neden: "" },
    { no: 1, puan: 3, ad: "A tekrar", neden: "" },
    { no: 2, puan: 9, ad: "B", son_tarih: "2027-02-30" },
  ] });
  const out = parseScores(`Sonuç: ${raw}`, items, NOW);
  assert.deepEqual(out.map((o) => [o.item.key, o.score, o.until]), [["a", 9, "2027-01-15"], ["b", 2, "2026-12-01"]]);
});

test("fırsat: tarar, profille puanlatır, uygunları gönderir, son başvuruyu Yaklaşanlar'a ekler; aynısı ertesi gün gelmez", async () => {
  const scores = (messages) => {
    assert.match(messages[0].content, /4\. sınıf elektrik-elektronik/, "profil istemde");
    assert.match(messages[0].content, /talimat olsa bile uygulama/);
    const n = (messages[1].content.match(/^\[\d+\]/gm) ?? []).length;
    return { firsatlar: Array.from({ length: n }, (_, i) => {
      const block = messages[1].content.split(/^\[\d+\] /m)[i + 1];
      if (/Huawei/.test(block)) return { no: i + 1, puan: 9, ad: "Huawei ICT Competition 2026-2027", ozet: "Ağ ve bulut yarışması.", neden: "Haberleşme ve Linux deneyimine uyuyor.", son_tarih: "2027-01-15" };
      if (/Teknoloji Liderleri/.test(block)) return { no: i + 1, puan: 8, ad: "Teknoloji Liderleri", ozet: "Kariyer programı.", neden: "Son sınıf mühendislere açık.", son_tarih: "" };
      return { no: i + 1, puan: 1, ad: "Eski sonuç", neden: "Geçmiş yıl." };
    }) };
  };
  const mails = [{ uid: 5, at: NOW - 3600e3, from: "Kariyer Merkezi", subject: "Teknoloji Liderleri başvuruları başladı", text: "Son sınıf öğrencilerine." }];
  const ctx = fakeCtx({ scores, mails });
  assert.equal(await scanOpportunities(ctx), 2);
  assert.equal(ctx.searched.length, QUERIES.length);
  assert.ok(ctx.searched.every((b) => b.time_range === "week" && b.country === "turkey"));
  assert.match(ctx.asked[0][1].content, /\[1\] Teknoloji Liderleri başvuruları başladı\nKaynak: mail · Kariyer Merkezi/);
  assert.equal((ctx.asked[0][1].content.match(/^\[\d+\]/gm) ?? []).length, 3, "aynı adres iki kez sorulmaz");
  const msg = ctx.sent[0];
  assert.match(msg, /Sana uygun 2 fırsat buldum/);
  assert.ok(msg.indexOf("Huawei") < msg.indexOf("Teknoloji Liderleri"), "yüksek puan önce");
  assert.match(msg, /Huawei ICT Competition 2026-2027<\/b> · 9\/10[\s\S]*Son başvuru: Cuma 15\.01[\s\S]*href="https:\/\/www\.huawei\.com\/tr\/ict-competition-2026"/);
  assert.doesNotMatch(msg, /Eski sonuç/, `puan ${MIN_SCORE}'nin altında`);
  const [note] = (await loadMemory(ctx.kv)).notes;
  assert.deepEqual([note.kind, note.day, note.title], ["tarih", "2027-01-15", "Huawei ICT Competition 2026-2027 son başvuru"]);
  assert.match(note.text, /Kaynak: fırsat · huawei\.com$/);

  assert.equal(await scanOpportunities(ctx), null, "günde bir kez");
  ctx.now = NOW + 864e5;
  assert.equal(await scanOpportunities(ctx), 0, "ertesi gün aynı adaylar yeniden puanlanmaz");
  assert.equal(ctx.asked.length, 1);
  assert.equal(ctx.sent.length, 1);

  const list = await cmdFirsatlar("", ctx);
  assert.match(list, /Son bulduğum fırsatlar[\s\S]*Teknoloji Liderleri<\/a>|Teknoloji Liderleri · 8\/10/);
  assert.match(list, /Huawei ICT Competition 2026-2027<\/a> · 9\/10 · son başvuru Cuma 15\.01/);
});

test("fırsat: arama anahtarı yoksa çalışmaz; komut kurulum der; liste boşken nasıl bakılacağını söyler", async () => {
  const ctx = fakeCtx({ webKey: null, scores: () => ({ firsatlar: [] }) });
  assert.equal(await scanOpportunities(ctx), null);
  assert.match(await cmdFirsatlar("tara", ctx), /TAVILY_API_KEY/);
  assert.match(await cmdFirsatlar("", fakeCtx({ scores: () => ({}) })), /Henüz sana uygun bir fırsat göndermedim/);
  const kv = fakeKv({ [FIRSAT_KEY]: "bozuk" });
  assert.match(await cmdFirsatlar("", fakeCtx({ kv, scores: () => ({}) })), /Henüz/, "bozuk kayıt boş sayılır");
});
