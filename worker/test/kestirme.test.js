import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COOLDOWN_S, KESTIRME_KEY, cmdKestirme, cmdSiri, dueText, handleAsk, handleKestirme, homeText, inText, schoolText, wakeText,
} from "../src/kestirme.js";
import { WEATHER_DAY_KEY, WEATHER_KEY, parseForecast } from "../src/hava.js";
import { PERSONA_KEY, toSteps } from "../src/brain.js";
import { parseSchedule, trToMs } from "../src/logic.js";
import worker from "../src/index.js";

const two = (n) => String(n).padStart(2, "0");
const at = (d, hh, mm = 0) => trToMs(2026, 12, d, hh, mm);   // 05.12.2026 cumartesi
const SCHEDULE = parseSchedule([
  "Cumartesi 10:00-11:45 EE452 F0C04",
  "Cumartesi 13:00-14:45 EE4005 EECAPSLAB",
  "Pazar 08:00-09:45 PHYS101 B101",
].join("\n"));

// Open-Meteo biçiminde sahte tahmin: her saat 3°C, parçalı bulutlu; edit ile saatler değiştirilir
function raw(edit = () => {}) {
  const rows = new Map();
  for (const day of ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"]) {
    for (let h = 0; h < 24; h += 1) {
      rows.set(`${day}T${two(h)}:00`, { temperature_2m: 3, apparent_temperature: 0, precipitation: 0, snowfall: 0, weather_code: 2, wind_gusts_10m: 15 });
    }
  }
  edit((day, from, to, values) => { for (let h = from; h <= to; h += 1) Object.assign(rows.get(`${day}T${two(h)}:00`), values); });
  const hourly = { time: [...rows.keys()] };
  for (const name of Object.keys(rows.values().next().value)) hourly[name] = [...rows.values()].map((r) => r[name]);
  return { current: { temperature_2m: 1.2, apparent_temperature: -2.6, weather_code: 2 }, hourly };
}
const WINDY = raw((set) => {
  set("2026-12-05", 15, 16, { wind_gusts_10m: 70 });
  set("2026-12-06", 6, 8, { snowfall: 0.5, precipitation: 0.4, weather_code: 73, temperature_2m: -2 });
});

const HOMEWORK = [
  { due: at(5, 23, 59), overdue: false, course: "EE452", name: "Lab 3" },
  { due: at(6, 17), overdue: false, course: "EE4005", name: "Rapor" },
  { due: at(3, 23, 59), overdue: true, course: "MATH101", name: "HW 4" },
];
const REMINDERS = [{ at: at(5, 15), text: "kütüphane" }, { at: at(5, 21), text: "annemi ara" }, { at: at(6, 9), text: "fatura" }];
const AKLIMDA = ["Süt al", "Kitabı iade et", "Saç kestir", "Fatura öde"].map((text, i) => ({ id: String(i + 1), text, at: 0 }));
const MENU = { days: { "2026-12-05": ["Mercimek çorbası", "Tas kebabı", "Pilav"] } };

const data = (now, over = {}) => ({
  now, schedule: SCHEDULE, persona: true, weather: parseForecast(WINDY), reminders: REMINDERS, homework: HOMEWORK,
  menu: MENU, aklimda: AKLIMDA, fitness: [{ date: "2026-12-05", start: "16:00", end: "17:30" }, { date: "2026-12-06", start: "10:00", end: "11:30" }], ...over,
});

test("kestirme: süreler ve teslim zamanı okunur biçimde", () => {
  assert.equal(inText(25 * 60000), "25 dk sonra");
  assert.equal(inText(90 * 60000), "1 sa 30 dk sonra");
  assert.equal(inText(120 * 60000), "2 sa sonra");
  assert.equal(inText(10000), "1 dk sonra");
  const now = at(5, 8);
  assert.equal(dueText(at(5, 23, 59), now), "bugün 23:59");
  assert.equal(dueText(at(6, 17), now), "yarın 17:00");
  assert.equal(dueText(at(8, 9), now), "Salı 09:00");
});

test("kestirme: alarm kapanınca günaydın, hava, dersler, teslimler, hatırlatmalar, Aklımda", () => {
  assert.equal(wakeText(data(at(5, 6, 30))), [
    "☀️ <b>Günaydın efendim</b> · Cumartesi 05.12",
    "🌡 Şu an 1°C (hissedilen -3°C), parçalı bulutlu. Bugün: 3°C / 3°C, parçalı bulutlu",
    "💨 <b>Kuvvetli rüzgâr</b>: 15:00–17:00 arası, hamlelerde 70 km/sa",
    "📚 Bugün 2 ders: 10:00 EE452 (F0C04), 13:00 EE4005 (EECAPSLAB)",
    "🏋️ Fitness: 16:00–17:30",
    "📝 Bugün teslim: EE452 Lab 3 (bugün 23:59)",
    "⚠️ Geciken 1 ödev var: /odevler",
    "⏰ 15:00 kütüphane",
    "⏰ 21:00 annemi ara",
    "🧠 Aklımda: Süt al, Kitabı iade et, Saç kestir (+1)",
  ].join("\n"));
  // Kişilik kapalı, ders yok, hava okunamadı, liste boş
  assert.equal(wakeText(data(at(7, 7), { persona: false, weather: null, reminders: [], homework: [], aklimda: [], fitness: [] })),
    "☀️ <b>Günaydın</b> · Pazartesi 07.12\n📚 Bugün ders yok.");
});

test("kestirme: okula varınca sıradaki ders, menü ve günün kalanındaki uyarılar", () => {
  assert.equal(schoolText(data(at(5, 8, 30), { reminders: [] })), [
    "🏫 <b>Kampüse hoş geldin efendim</b>",
    "📚 Sıradaki ders: 10:00 EE452 (F0C04), 1 sa 30 dk sonra",
    "Sonra: 13:00 EE4005 (EECAPSLAB)",
    "🏋️ Fitness: 16:00–17:30",
    "🍽 Öğle: Mercimek çorbası · Tas kebabı · Pilav",
    "💨 <b>Kuvvetli rüzgâr</b>: 15:00–17:00 arası, hamlelerde 70 km/sa",
  ].join("\n"));
  const during = schoolText(data(at(5, 10, 15), { weather: null, fitness: [], reminders: [] }));
  assert.match(during, /\n📚 Şu an dersin var: 10:00 EE452 \(F0C04\), bitiş 11:45\n📚 Sıradaki ders: 13:00 EE4005 \(EECAPSLAB\), 2 sa 45 dk sonra\n🍽/);
  const late = schoolText(data(at(5, 15), { weather: null, fitness: [], reminders: [] }));
  assert.equal(late, "🏫 <b>Kampüse hoş geldin efendim</b>\n📚 Bugün başka dersin yok.");   // 14:00'ten sonra menü yok
  assert.match(schoolText(data(at(7, 9), { weather: null, menu: null })), /📚 Bugün dersin yok\./);
});

test("kestirme: eve varınca teslimler, akşamın hatırlatmaları, yarın ve yarının havası", () => {
  assert.equal(homeText(data(at(5, 18))), [
    "🏠 <b>Hoş geldin efendim</b>",
    "📝 Yaklaşan teslim: EE452 Lab 3 (bugün 23:59); EE4005 Rapor (yarın 17:00)",
    "⚠️ Geciken 1 ödev var: /odevler",
    "⏰ 21:00 annemi ara",
    "📚 Yarın ilk ders: 08:00 PHYS101 (B101)",
    "🏋️ Yarın fitness: 10:00–11:30",
    "🌦 Yarın: -2°C / 3°C, parçalı bulutlu; 06:00–09:00 arası kar",
    "❄️ <b>Kar</b>: 06:00–09:00 arası, toplam ~1,5 cm",
    "🧠 Aklımda: Süt al, Kitabı iade et, Saç kestir (+1)",
  ].join("\n"));
  // Öğlen eve uğrayınca: bugünün kalan dersi ve bugünün kalan uyarıları
  const noon = homeText(data(at(5, 12), { homework: [], reminders: [], aklimda: [] }));
  assert.equal(noon, "🏠 <b>Hoş geldin efendim</b>\n📚 Bugün sırada: 13:00 EE4005 (EECAPSLAB)\n💨 <b>Kuvvetli rüzgâr</b>: 15:00–17:00 arası, hamlelerde 70 km/sa");
});

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init)), opts = new Map();
  return {
    values, opts,
    async get(k) { return values.get(k) ?? null; },
    async put(k, v, o) { values.set(k, v); opts.set(k, o); },
    async delete(k) { values.delete(k); },
  };
}

function setup({ now = at(5, 6, 30), kv = fakeKv({ [KESTIRME_KEY]: "gizli" }), src = {} } = {}) {
  const sent = [];
  const ctx = {
    now, kv, schedule: SCHEDULE, sent,
    send: async (t) => { sent.push(t); return true; },
    webFetch: async () => ({ ok: true, status: 200, json: async () => WINDY }),
  };
  const sources = { reminders: async () => REMINDERS, homework: async () => HOMEWORK, menu: async () => MENU, ...src };
  return { ctx, sources, sent, kv };
}
const req = (path) => new Request(`https://jarvis.example${path}`);

test("kestirme: bağlantı anahtarsız ya da yanlış anahtarla çalışmaz", async () => {
  const { ctx, sources, sent } = setup({ kv: fakeKv() });
  assert.equal((await handleKestirme(req("/kestirme/uyandim?k="), ctx, sources)).status, 403);   // anahtar hiç üretilmemiş
  const s = setup();
  assert.equal((await handleKestirme(req("/kestirme/uyandim?k=yanlis"), s.ctx, s.sources)).status, 403);
  assert.equal((await handleKestirme(req("/kestirme/uyandim"), s.ctx, s.sources)).status, 403);
  assert.equal((await handleKestirme(req("/kestirme/mutfak?k=gizli"), s.ctx, s.sources)).status, 404);
  assert.equal(sent.length + s.sent.length, 0);
  // Worker da bu yolu buraya yönlendirir
  const res = await worker.fetch(req("/kestirme/uyandim?k=x"), { KV: fakeKv() }, { waitUntil() {} });
  assert.equal(res.status, 403);
});

test("kestirme: alarm tetikleyicisi Jarvis'e yazar, sesli okunacak yazıyı döndürür, 2 saat tekrar etmez", async () => {
  const { ctx, sources, sent, kv } = setup();
  const res = await handleKestirme(req("/kestirme/uyandim?k=gizli"), ctx, sources);
  assert.equal(res.status, 200);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /^☀️ <b>Günaydın efendim<\/b> · Cumartesi 05\.12\n🌡 Şu an 1°C/);
  assert.match(sent[0], /📝 Bugün teslim: EE452 Lab 3/);
  const spoken = await res.text();
  assert.match(spoken, /^Günaydın efendim, Cumartesi 05\.12\nŞu an 1 derece/);
  assert.doesNotMatch(spoken, /<|☀|\/odevler/);
  assert.equal(kv.opts.get("kestirme:son:uyandim").expirationTtl, COOLDOWN_S);
  assert.equal(kv.values.get(WEATHER_KEY), "2026-12-05:sabah");   // 07:00'deki ayrı hava uyarısı gelmesin
  // 07:00 tahmini atlandığı için çıkış hesabının yağış özeti burada saklanır (bugün ve yarın)
  assert.deepEqual(Object.keys(JSON.parse(kv.values.get(WEATHER_DAY_KEY)).gunler), ["2026-12-05", "2026-12-06"]);

  const again = await handleKestirme(req("/kestirme/uyandim?k=gizli"), { ...ctx, now: ctx.now + 10 * 60000 }, sources);
  assert.equal(again.status, 200);
  assert.equal(await again.text(), "");
  assert.equal(sent.length, 1);   // ikinci alarm: mesaj yok

  const school = await handleKestirme(req("/kestirme/okul?k=gizli"), { ...ctx, now: at(5, 9, 40) }, sources);   // başka tetikleyici ayrı sayılır
  assert.match(await school.text(), /^Kampüse hoş geldin efendim\nSıradaki ders: 10:00 EE452 \(F0C04\), 20 dk sonra/);
  assert.equal(sent.length, 2);
});

test("kestirme: bir kaynak okunamasa da mesaj gider; kişilik kapalıysa 'efendim' yok", async () => {
  const kv = fakeKv({ [KESTIRME_KEY]: "gizli", [PERSONA_KEY]: "kapali" });
  const { ctx, sources, sent } = setup({ now: at(5, 9), kv, src: { homework: async () => { throw new Error("canvas yok"); } } });
  ctx.webFetch = async () => { throw new Error("ağ yok"); };
  const res = await handleKestirme(req("/kestirme/uyandim?k=gizli"), ctx, sources);
  assert.equal(res.status, 200);
  assert.match(sent[0], /^☀️ <b>Günaydın<\/b> · Cumartesi 05\.12\n📚 Bugün 2 ders/);
  assert.doesNotMatch(sent[0], /📝|🌡/);
  assert.equal(kv.values.has(WEATHER_KEY), false);   // hava yazılamadı: sabah uyarısı yine gelsin
});

test("kestirme: /kestirme kurulum adımlarını ve kişiye özel bağlantıları verir, yenile anahtarı değiştirir", async () => {
  const kv = fakeKv();
  assert.match(await cmdKestirme("", { kv, origin: null }), /hazırlayamadım/);
  const first = await cmdKestirme("", { kv, origin: "https://jarvis.example" });
  const key = kv.values.get(KESTIRME_KEY);
  assert.ok(key && key.length >= 30);
  for (const event of ["uyandim", "okul", "ev"]) assert.ok(first.includes(`<code>https://jarvis.example/kestirme/${event}?k=${key}</code>`), event);
  assert.match(first, /^📱 <b>iPhone tetikleyicileri<\/b>/);
  assert.match(first, /URL'nin İçeriğini Al/);
  await cmdKestirme("", { kv, origin: "https://jarvis.example" });
  assert.equal(kv.values.get(KESTIRME_KEY), key);   // aynı anahtar kalır
  const renewed = await cmdKestirme("yenile", { kv, origin: "https://jarvis.example" });
  assert.notEqual(kv.values.get(KESTIRME_KEY), key);
  assert.match(renewed, /^🛡 Bağlantıları yeniledim/);
});

// ---------- "Hey Siri, Jarvis" ----------

const ask = (path, init) => new Request(`https://jarvis.example${path}`, init);
const post = (body, type = "application/json") => ({ method: "POST", headers: { "Content-Type": type }, body });

// answers: sorulara sırayla verilecek cevaplar (HTML listesi ya da fırlatılacak Error)
function siri(answers = [], kv = fakeKv({ [KESTIRME_KEY]: "gizli" })) {
  const asked = [], sent = [];
  const ctx = { now: at(5, 20), kv, send: async (t) => { sent.push(t); return true; } };
  const fn = async (q) => {
    asked.push(q);
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { ctx, fn, asked, sent };
}

test("siri: soru JSON, form, düz yazı ya da adres olarak gelir; cevap Siri'nin okuyacağı düz yazıdır", async () => {
  const s = siri([["📚 <b>Yarın</b> 2 ders"], ["Tamam."], ["Tamam."], ["Tamam."]]);
  const res = await handleAsk(ask("/kestirme/sor?k=gizli", post(JSON.stringify({ metin: "  yarın   derslerim ne " }))), s.ctx, s.fn);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Content-Type"), "text/plain; charset=utf-8");
  assert.equal(await res.text(), "Yarın 2 ders");
  const form = new FormData();
  form.append("metin", "süt al");
  await handleAsk(ask("/kestirme/sor?k=gizli", { method: "POST", body: form }), s.ctx, s.fn);
  await handleAsk(ask("/kestirme/sor?k=gizli", post("hava nasıl", "text/plain")), s.ctx, s.fn);
  await handleAsk(ask("/kestirme/sor?k=gizli&metin=saat%20ka%C3%A7"), s.ctx, s.fn);
  assert.deepEqual(s.asked, ["yarın derslerim ne", "süt al", "hava nasıl", "saat kaç"]);
  assert.equal(s.sent.length, 0, "kısa cevap Telegram'a yazılmaz");
});

test("siri: yanlış anahtarla soru dinlenmez; boş soru, vedalaşma ve hata yapay zekâya gitmez", async () => {
  const s = siri();
  assert.equal((await handleAsk(ask("/kestirme/sor?k=yanlis", post('{"metin":"selam"}')), s.ctx, s.fn)).status, 403);
  assert.equal((await handleAsk(ask("/kestirme/sor", post('{"metin":"selam"}')), s.ctx, s.fn)).status, 403);
  assert.equal(await (await handleAsk(ask("/kestirme/sor?k=gizli", post('{"metin":""}')), s.ctx, s.fn)).text(), "Seni duyamadım efendim.");
  assert.equal(await (await handleAsk(ask("/kestirme/sor?k=gizli", post("bozuk{")), s.ctx, s.fn)).text(), "Seni duyamadım efendim.");
  assert.equal(await (await handleAsk(ask("/kestirme/sor?k=gizli", post('{"metin":"Teşekkürler Jarvis"}')), s.ctx, s.fn)).text(), "Rica ederim efendim.");
  assert.deepEqual(s.asked, []);
  const broken = siri([new Error("ai yok")]);
  const res = await handleAsk(ask("/kestirme/sor?k=gizli", post('{"metin":"selam"}')), broken.ctx, broken.fn);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /cevap veremedim/);
  // Kişilik kapalıysa "efendim" yok
  const flat = siri([], fakeKv({ [KESTIRME_KEY]: "gizli", [PERSONA_KEY]: "kapali" }));
  assert.equal(await (await handleAsk(ask("/kestirme/sor?k=gizli", post('{"metin":"iyi geceler"}')), flat.ctx, flat.fn)).text(), "İyi geceler.");
});

test("siri: uzun cevabın başı okunur, tamamı panelde kalır", async () => {
  const list = Array.from({ length: 30 }, (_, i) => `• ${i + 1}. ödev: yeterince uzun bir ödev adı burada`).join("\n");
  const s = siri([[`📝 <b>Ödevler</b>\n${list}`]]);
  const text = await (await handleAsk(ask("/kestirme/sor?k=gizli", post('{"metin":"ödevlerim"}')), s.ctx, s.fn)).text();
  assert.match(text, /^Ödevler\n1\. ödev/);
  assert.match(text, /\nTamamını Jarvis sohbetinde görebilirsin\.$/);
  assert.ok(text.length < 700);
  assert.deepEqual(s.sent, []);
});

test("siri: worker /kestirme/sor yolunu soruyu cevaplayan sohbete bağlar", async () => {
  const kv = fakeKv({ [KESTIRME_KEY]: "gizli" });
  assert.equal((await worker.fetch(ask("/kestirme/sor?k=yanlis", post('{"metin":"/yeni"}')), { KV: kv }, { waitUntil() {} })).status, 403);
  const res = await worker.fetch(ask("/kestirme/sor?k=gizli", post('{"metin":"/yeni"}')), { KV: kv }, { waitUntil() {} });
  assert.equal(res.status, 200);
  assert.match(await res.text(), /^Yeni sohbet: önceki konuşmayı unuttum\./);
});

test("siri: /siri kurulum adımlarını ve kestirmelerle aynı anahtarlı bağlantıyı verir", async () => {
  const kv = fakeKv();
  assert.match(await cmdSiri("", { kv, origin: null }), /hazırlayamadım/);
  const text = await cmdSiri("", { kv, origin: "https://jarvis.example" });
  const key = kv.values.get(KESTIRME_KEY);
  assert.ok(text.includes(`<code>https://jarvis.example/kestirme/sor?k=${key}</code>`));
  assert.match(text, /^🗣 <b>Hey Siri, Jarvis<\/b>/);
  assert.match(text, /Girdi İste/);
  assert.match(text, /anahtar <b>metin<\/b>/);
  assert.match(text, /Metni Seslendir/);
  assert.match(text, /<b>Sürekli konuşma<\/b>[^\n]*<b>Yinele<\/b>[^\n]*<b>Bu Kestirmeyi Durdur<\/b>/);
  assert.match(await cmdKestirme("", { kv, origin: "https://jarvis.example" }), /\/siri$/);
  assert.equal(kv.values.get(KESTIRME_KEY), key, "aynı anahtar");
  assert.deepEqual(toSteps([{ ad: "siri" }], at(5, 10)).map((x) => [x.command, x.args]), [["siri", ""]]);
});

test("kestirme: okula varınca yoklama için varış anı 2 gün saklanır, başka tetikleyicide yazılmaz", async () => {
  const { ctx, sources, kv } = setup({ now: at(7, 8, 30) });
  await handleKestirme(req("/kestirme/okul?k=gizli"), ctx, sources);
  assert.equal(kv.values.get("kestirme:okul:gun"), String(at(7, 8, 30)));
  assert.equal(kv.opts.get("kestirme:okul:gun").expirationTtl, 2 * 24 * 3600);
  const s = setup();
  await handleKestirme(req("/kestirme/uyandim?k=gizli"), s.ctx, s.sources);
  assert.equal(s.kv.values.has("kestirme:okul:gun"), false);
});
