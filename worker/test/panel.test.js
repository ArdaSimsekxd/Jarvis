import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import {
  MAX_PANEL_AUDIO, MUTE_KEY, PANEL_KEY, announcementCards, buildPanel, cmdPanel, isWav, greeting, handlePanel, homeworkItems, lessonDays, mailList, mailOf, menuItems, senderKey, subjectKey, upcomingItems,
} from "../src/panel.js";
import { PANEL_HTML, PANEL_VERSION } from "../src/panel_page.js";
import { parseSchedule, trToMs } from "../src/logic.js";

const NOW = trToMs(2026, 11, 22, 1, 40);   // Pazar gecesi
const H = 3600e3;

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return {
    values,
    async get(k) { return values.get(k) ?? null; },
    async put(k, v) { values.set(k, v); },
  };
}

const schedule = parseSchedule("Pazartesi 10:00-11:45 EE452 F0C04\nPazartesi 13:00-14:45 EE301\nPazar 00:30-01:00 GEC");

test("dersler: bugün bittiyse sıradaki dersli gün gelir", () => {
  const d = lessonDays(schedule, NOW, { EE452: "Digital" });
  assert.equal(d.today.length, 1);
  assert.equal(d.next.label, "Yarın");
  assert.deepEqual(d.next.lessons.map((x) => [x.start, x.name, x.code, x.room]), [["10:00", "Digital", "EE452", "F0C04"], ["13:00", "", "EE301", ""]]);
  assert.equal(lessonDays(schedule, trToMs(2026, 11, 23, 9, 0)).next, null, "pazartesi sabahı: bugünün dersleri yeter");
});

test("ödevler: teslim edilenler gizlenir, gecikenler işaretlenir", () => {
  const courses = [{ id: 1, course_code: "EE452" }];
  const list = [
    { name: "Geç", due_at: new Date(NOW - 5 * H).toISOString(), submission: { missing: true }, html_url: "https://c/1" },
    { name: "Yakın", due_at: new Date(NOW + 5 * H).toISOString(), submission: {}, html_url: "javascript:alert(1)" },
    { name: "Teslim", due_at: new Date(NOW + 5 * H).toISOString(), submission: { submitted_at: "x" } },
    { name: "Çok ileri", due_at: new Date(NOW + 40 * 24 * H).toISOString(), submission: {} },
  ];
  const items = homeworkItems(courses, new Map([[1, list]]), NOW);
  assert.deepEqual(items.map((i) => [i.name, i.overdue, i.url]), [["Geç", true, "https://c/1"], ["Yakın", false, ""]]);
});

test("yaklaşanlar: tarih notları, hatırlatmalar ve fitness birlikte sıralanır", () => {
  const items = upcomingItems({
    notes: [{ id: 5, kind: "tarih", day: "2026-11-24", text: "Staj başvurusu: Salı 24.11. Kaynak: mail" }, { kind: "tarih", day: "2026-11-01", text: "eski" }, { kind: "not", text: "x" }],
    reminders: [{ key: "rem:1", at: NOW + H, text: "Hocaya mail at" }, { at: NOW + 2 * H, text: "📅 Staj (1 gün önce)", ev: 5 }, { at: NOW - H, text: "geçmiş" }],
    fitness: [{ startMs: NOW + 30 * H, start: "13:00", end: "14:30" }],
  }, NOW);
  assert.deepEqual(items.map((i) => [i.kind, i.text]), [
    ["hatirlatma", "Hocaya mail at"], ["fitness", "Fitness 13:00–14:30"], ["tarih", "Staj başvurusu: Salı 24.11"],
  ]);
  assert.deepEqual(items.map((i) => i.key ?? i.id ?? null), ["rem:1", null, 5], "hatırlatma ve tarih silinebilsin diye kimliğiyle gelir");
  assert.equal(upcomingItems({ fitness: [{ date: "2026-11-24", startMs: NOW + H, start: "13:00", end: "14:30" }] }, NOW)[0].date, "2026-11-24");
  // Birden çok gün süren olay son gününe kadar görünür, başladıysa bugünün satırında
  const going = upcomingItems({ notes: [
    { id: 1, kind: "tarih", day: "2026-11-21", until: "2026-11-22", text: "Kongre: Cumartesi 21.11 – Pazar 22.11. Kaynak: mail" },
    { id: 2, kind: "tarih", day: "2026-11-20", until: "2026-11-21", text: "Bitti: Cuma 20.11 – Cumartesi 21.11" },
  ] }, NOW);
  assert.deepEqual(going.map((u) => [u.id, u.at, u.text]), [[1, trToMs(2026, 11, 22, 12, 0), "Kongre: Cumartesi 21.11 – Pazar 22.11"]]);
});

test("yaklaşanlar: tarih panelden silinir, hatırlatmaları da gider; başka not bu yoldan silinmez", async () => {
  const { ctx, sent } = panelCtx();
  await ctx.kv.put("mem:notes", JSON.stringify({ notes: [{ id: 5, kind: "tarih", day: "2026-11-24", text: "Staj" }, { id: 6, kind: "not", text: "kitap" }] }));
  const dropped = [];
  ctx.dropReminders = async (id) => { dropped.push(id); return 1; };
  const del = (body, key = "dogru-anahtar") => handlePanel(req("/panel/date", { method: "DELETE", key, body }), ctx, SRC);
  assert.equal((await del({ id: 5 }, "yanlis")).status, 401);
  assert.equal((await del({ id: 6 })).status, 404, "tarih olmayan not silinmez");
  assert.equal((await del({ id: 5 })).status, 200);
  assert.deepEqual(JSON.parse(await ctx.kv.get("mem:notes")).notes.map((n) => n.id), [6]);
  assert.deepEqual(dropped, [5]);
  assert.ok(sent.some(([op]) => op === "notify"), "açık paneller yenilenir");
  assert.equal((await del({ id: 5 })).status, 404, "ikinci kez silinmez");
  const { PANEL_HTML: page } = await import("../src/panel_page.js");
  const up = page.slice(page.indexOf("function renderUpcoming("), page.indexOf("function agoDays("));
  assert.match(up, /delButton\("\/panel\/reminder", \{ key: u\.key \}\)/);
  assert.match(up, /delButton\("\/panel\/date", \{ id: u\.id \}\)/);
  assert.match(up, /delButton\("\/panel\/fitness", \{ date: u\.date \}\)/);
});

test("yaklaşanlar: fitness randevusu panelden sitede iptal edilir, sonuç yazı olarak döner", async () => {
  const { ctx, sent } = panelCtx();
  const del = (body, key = "dogru-anahtar") => handlePanel(req("/panel/fitness", { method: "DELETE", key, body }), ctx, SRC);
  assert.equal((await del({ date: "2026-11-24" }, "yanlis")).status, 401);
  assert.equal((await del({ date: "yarın" })).status, 400);
  // Gün yılıyla birlikte komuta çevrilir (aralıkta ocak günü geçmiş sayılmasın)
  const asked = [];
  ctx.booked = { url: "https://fitness.example", fetch: async (url) => { asked.push(url); return new Response("", { status: 503 }); } };
  ctx.now = Date.UTC(2026, 11, 28, 9);
  const jan = (await (await del({ date: "2027-01-05" })).json()).text;
  assert.doesNotMatch(jan, /geçmişte/, "ocak günü gelecek yıl sayılır");
  assert.match(jan, /ulaşamadım/);
  assert.ok(asked.length, "siteye soruldu");
  ctx.booked = null;
  ctx.now = NOW;
  // Fitness kurulmamışsa Telegram'daki gibi kurulum notu döner, hiçbir şey iptal edilmez
  const r = await (await del({ date: "2026-11-24" })).json();
  assert.equal(r.ok, true);
  assert.match(r.text, /henüz kurulmamış/);
  assert.doesNotMatch(r.text, /</, "panelde düz yazı");
  assert.ok(sent.some(([op]) => op === "notify"));
});

test("mail ve menü özetleri", () => {
  const long = "Merhaba,\n\n" + "uzun yazı ".repeat(40);
  const mails = mailList([
    { uid: 1, from: "A", subject: "eski", at: 1 }, { uid: 2, from: "B", subject: "yeni", at: 2, text: "Kısa\niçerik", files: [] },
    { uid: 3, from: "C", subject: "uzun", at: 3, text: long }, { from: "kimliksiz" },
  ]);
  assert.deepEqual(mails.map((m) => [m.id, m.subject, m.more]), [["3", "uzun", true], ["2", "yeni", true], ["1", "eski", false]]);
  assert.equal(mails[1].preview, "Kısa içerik", "önizleme tek satır");
  assert.ok(mails[0].preview.length <= 141 && mails[0].preview.endsWith("…"), "panel verisine yalnızca kısa önizleme girer");
  assert.equal(mailList(Array.from({ length: 20 }, (_, i) => ({ uid: i, subject: String(i) }))).length, 15);

  assert.deepEqual(menuItems({ days: { "2026-11-22": { "Çorba": "Mercimek", "Öğle": ["Pilav"], Kalori: 900 } } }, NOW), ["Çorba: Mercimek", "Öğle: Pilav", "Kalori: 900 kcal"]);
  assert.deepEqual(menuItems({ days: { "2026-11-22": { "Çorba": "Mercimek", Kalori: 1030, "Vejetaryen kalori": 1025 } } }, NOW).at(-1), "Kalori: 1030 kcal · vejetaryen menü 1025 kcal");
  assert.deepEqual(menuItems({ days: { "2026-11-22": { "Çorba": "Mercimek" } } }, NOW), ["Çorba: Mercimek"], "kalorisiz gün");
  assert.deepEqual(menuItems(null, NOW), []);
  assert.equal(greeting(NOW), "İyi geceler efendim");
  assert.equal(greeting(trToMs(2026, 11, 22, 9, 0)), "Günaydın efendim");
});

test("/panel kişiye özel bağlantı verir, yenileyince eskisi geçersiz olur", async () => {
  const kv = fakeKv();
  const ctx = { kv, origin: "https://jarvis.x.workers.dev" };
  const first = await cmdPanel("", ctx);
  const key = kv.values.get(PANEL_KEY);
  assert.match(key, /^[\w-]{30,}$/);
  assert.ok(first.includes(`https://jarvis.x.workers.dev/panel#${key}`));
  await cmdPanel("", ctx);
  assert.equal(kv.values.get(PANEL_KEY), key, "aynı bağlantı");
  await cmdPanel("yenile", ctx);
  assert.notEqual(kv.values.get(PANEL_KEY), key);
});

const req = (path, { method = "GET", key, body } = {}) => new Request(`https://jarvis.x.workers.dev${path}`, {
  method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
});

function panelCtx() {
  const store = new Map();
  const sent = [];
  return {
    sent, store,
    ctx: {
      now: NOW, kv: fakeKv({ [PANEL_KEY]: "dogru-anahtar", "mail:recent": JSON.stringify({ mails: [{ uid: 7, from: "B", subject: "S", at: 1, text: "Selam\n\nTamamı burada.", files: ["a.pdf"] }] }) }),
      schedule, canvas: () => {},
      cache: { get: async (n) => store.get(n) ?? null, put: async (n, v) => { store.set(n, v); } },
      pc: { call: async (op, body) => { sent.push([op, body]); return op === "status" ? { paired: true, online: true } : { paired: true, online: true, reply: "🔒 Kilitlendi" }; } },
    },
  };
}

const SRC = {
  canvas: async () => ({ courses: [{ id: 1, course_code: "EE452" }], assignments: new Map([[1, [{ name: "Ödev", due_at: new Date(NOW + H).toISOString(), submission: {} }]]]) }),
  reminders: async () => [{ at: NOW + H, text: "Not" }],
  names: async () => ({}),
  menu: async () => null,
};

test("panel sayfası boş gelir, veriler anahtarsız okunamaz", async () => {
  const { ctx } = panelCtx();
  const page = await handlePanel(req("/panel"), ctx, SRC);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("X-Robots-Tag"), "noindex");
  assert.equal(await page.text(), PANEL_HTML);
  assert.doesNotMatch(PANEL_HTML, /innerHTML/, "dışarıdan gelen yazı HTML olarak basılmaz");

  assert.equal((await handlePanel(req("/panel/api"), ctx, SRC)).status, 401);
  assert.equal((await handlePanel(req("/panel/api", { key: "yanlis" }), ctx, SRC)).status, 401);
  assert.equal(await handlePanel(req("/baska"), ctx, SRC), null);
});

// Sayfanın betiğini sahte bir DOM'da çalıştırır. Yalnızca giriş/bağlantı davranışına bakılır;
// testin ilgilenmediği tarayıcı çağrıları her şeye "evet" diyen `anything` ile geçiştirilir.
const anything = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === "length" ? 0 : anything),
  apply: () => anything,
  construct: () => anything,
});

function runPage({ stored = null, fetch, extra = {} }) {
  const initial = new Map();
  for (const m of PANEL_HTML.matchAll(/<[a-z]+\b[^>]*>/g)) {
    const id = /\sid="([^"]+)"/.exec(m[0])?.[1];
    if (id) initial.set(id, (/\sclass="([^"]*)"/.exec(m[0])?.[1] ?? "").split(/\s+/).filter(Boolean));
  }
  const fakeEl = (id) => {
    const classes = new Set(initial.get(id) ?? []);
    const el = {
      textContent: "",
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        toggle: (c, on) => { const v = on === undefined ? !classes.has(c) : Boolean(on); if (v) classes.add(c); else classes.delete(c); return v; },
        contains: (c) => classes.has(c),
      },
      listeners: {},
      addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
    };
    return new Proxy(el, { get: (t, k) => (k in t ? t[k] : anything), set: (t, k, v) => { t[k] = v; return true; } });
  };
  const els = new Map();
  const el = (id) => { if (!els.has(id)) els.set(id, fakeEl(id)); return els.get(id); };
  const store = new Map(stored ? [["jarvis-panel-key", stored]] : []);
  const storage = (m) => ({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
  const timers = [];
  const sandbox = {
    document: new Proxy({
      getElementById: el, body: el("body"), hidden: false, title: "Jarvis",
      querySelectorAll: () => [], addEventListener() {},
    }, { get: (t, k) => (k in t ? t[k] : anything) }),
    localStorage: storage(store), sessionStorage: storage(new Map()),
    location: { hash: "", search: "", protocol: "https:", host: "jarvis.x.workers.dev", reload() {} },
    history: { replaceState() {}, pushState() {} },
    navigator: anything, DOMParser: anything, requestAnimationFrame: () => 0,
    fetch,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {}, setInterval: () => 0, clearInterval() {}, addEventListener() {},
    Intl, Date, Math, JSON, Promise, console, Array, Object, String, Number, RegExp, Error, encodeURIComponent,
    ...extra,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(PANEL_HTML)[1], sandbox);
  return { el, store, timers, doc: sandbox.document };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

test("panel: bağlantı düşünce kod sorulmaz, kayıtlı girişle kendiliğinden yeniden denenir", async () => {
  const { ctx } = panelCtx();
  let fail = true;
  const page = runPage({
    stored: "dogru-anahtar",
    // iPhone uygulaması arka plandan dönerken ilk istek düşer, sonraki gerçek panel verisini alır
    fetch: async (url, opts) => {
      if (fail) throw new TypeError("Load failed");
      return handlePanel(new Request(`https://jarvis.x.workers.dev${url}`, opts), ctx, SRC);
    },
  });
  await settle();
  const gate = page.el("gate");
  assert.ok(!gate.classList.contains("hidden") && gate.classList.contains("wait"), "kod kutusu değil, 'bağlanıyor' ekranı");
  assert.equal(page.store.get("jarvis-panel-key"), "dogru-anahtar", "giriş silinmez");
  const retry = page.timers.find((t) => t.ms === 2000);
  assert.ok(retry, "2 saniye sonra yeniden denenir");

  fail = false;
  retry.fn();
  await settle();
  assert.ok(gate.classList.contains("hidden"), "bağlanınca giriş ekranı kapanır");
  assert.ok(!page.el("app").classList.contains("hidden"), "panel açılır");
});

test("panel: kod kutusu yalnızca anahtar yoksa ya da /panel yenile ile geçersizse çıkar", async () => {
  const asked = [];
  const none = runPage({ fetch: async (url) => { asked.push(url); return new Response("{}", { status: 401 }); } });
  await settle();
  assert.deepEqual(asked, ["/panel/session"], "anahtarsız yalnızca giriş çerezi sorulur");
  assert.ok(!none.el("gate").classList.contains("hidden") && !none.el("gate").classList.contains("wait"));

  const { ctx } = panelCtx();
  const old = runPage({ stored: "eski-anahtar", fetch: async (url, opts) => handlePanel(new Request(`https://jarvis.x.workers.dev${url}`, opts), ctx, SRC) });
  await settle();
  assert.ok(!old.el("gate").classList.contains("hidden") && !old.el("gate").classList.contains("wait"), "yenilenmiş anahtar: kod kutusu");
  assert.equal(old.store.get("jarvis-panel-key"), undefined, "geçersiz anahtar silinir");
  assert.match(old.el("gateText").textContent, /artık geçerli değil/);
});

test("panel: sayfanın hafızası silinse de giriş çerezinden geri gelir, kod sorulmaz", async () => {
  const { ctx } = panelCtx();
  // Tarayıcı çerezi kendisi ekler; burada her isteğe elle eklenir
  const page = runPage({
    fetch: async (url, opts = {}) => handlePanel(new Request(`https://jarvis.x.workers.dev${url}`, { ...opts, headers: { ...(opts.headers ?? {}), Cookie: "jarvis_giris=dogru-anahtar" } }), ctx, SRC),
  });
  await settle();
  assert.ok(page.el("gate").classList.contains("hidden"), "kod kutusu çıkmaz");
  assert.ok(!page.el("app").classList.contains("hidden"), "panel açılır");
  assert.equal(page.store.get("jarvis-panel-key"), "dogru-anahtar", "anahtar yeniden kaydedilir");
});

test("panel sayfası kendi sürümünü taşır; harcama ve dosyalar bölümü yok", () => {
  assert.match(PANEL_VERSION, /^[0-9a-z]+$/);
  assert.ok(PANEL_HTML.includes(`var BUILD = "${PANEL_VERSION}";`), "sürüm sayfaya yazılır");
  assert.ok(!PANEL_HTML.includes("__SURUM__"));
  for (const gone of ["HARCAMA", "DOSYALAR", "renderFiles", "/panel/file/"]) assert.ok(!PANEL_HTML.includes(gone), gone);
  assert.ok(PANEL_HTML.includes("if (stale(data.v)) return;"));
});

test("panel verisi toplanır ve kısa süre saklanır", async () => {
  const { ctx, store } = panelCtx();
  let canvasCalls = 0;
  const src = { ...SRC, canvas: async () => { canvasCalls += 1; return SRC.canvas(); } };
  const res = await handlePanel(req("/panel/api", { key: "dogru-anahtar" }), ctx, src);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  const data = await res.json();
  assert.equal(data.greeting, "İyi geceler efendim");
  assert.deepEqual(data.homework.map((h) => h.name), ["Ödev"]);
  assert.equal(data.canvas, true);
  assert.deepEqual(data.upcoming.map((u) => u.text), ["Not"]);
  assert.deepEqual(data.mails, [{ id: "7", from: "B", subject: "S", at: 1, preview: "Selam Tamamı burada.", more: true }]);
  assert.deepEqual(data.pc, { paired: true, online: true });
  assert.equal(data.files, undefined, "Dosyalar bölümü kaldırıldı");
  assert.equal(data.v, PANEL_VERSION, "açık kalmış eski sayfa sürümü karşılaştırır");
  assert.ok(store.has("canvas") && store.has("data"));

  await buildPanel(ctx, src);
  assert.equal(canvasCalls, 1, "ikinci açılışta Canvas'a yeniden gidilmez");
});

test("panel: mailin tamamı yalnızca anahtarla okunur", async () => {
  const { ctx } = panelCtx();
  const ok = await handlePanel(req("/panel/mail?id=7", { key: "dogru-anahtar" }), ctx, SRC);
  assert.deepEqual(await ok.json(), { mail: { id: "7", from: "B", subject: "S", at: 1, text: "Selam\n\nTamamı burada.", files: ["a.pdf"] } });
  assert.equal((await handlePanel(req("/panel/mail?id=7"), ctx, SRC)).status, 401);
  assert.equal((await handlePanel(req("/panel/mail?id=8", { key: "dogru-anahtar" }), ctx, SRC)).status, 404);
  assert.equal((await handlePanel(req("/panel/mail?id=../x", { key: "dogru-anahtar" }), ctx, SRC)).status, 404);
});

test("panel: Canvas duyuruları Son mailler kartında maillerle birlikte durur ve tamamı okunur", async () => {
  const stream = [
    { type: "Announcement", id: 900, announcement_id: 55, course_id: 1, title: "Project Materials", message: "<p>Dear All,</p><p>For the 1st project ...</p>", created_at: "2026-11-21T09:41:00Z" },
    { type: "Announcement", id: 901, course_id: 1, title: "Eski", message: "kısa", created_at: "1970-01-01T00:00:00.000Z" },
    { type: "Submission", id: 902, course_id: 1, title: "Not" },
    { type: "Announcement", id: 903, course_id: "x", title: "Bozuk kimlik" },
  ];
  assert.deepEqual(announcementCards(stream, [{ id: 1, course_code: "EE4005-S1" }]).map((m) => [m.id, m.from, m.subject]),
    [["c1-55", "EE4005-S1", "📢 Project Materials"], ["c1-901", "EE4005-S1", "📢 Eski"]]);

  const { ctx } = panelCtx();
  const asked = [];
  ctx.canvas = async (path) => {
    asked.push(path);
    if (path === "courses/1/discussion_topics/55") return { title: "Project Materials", message: "<p>Dear All,</p><p>Tamamı burada.</p>", posted_at: "2026-11-21T09:41:00Z", author: { display_name: "Müzeyyen" }, attachments: [{ display_name: "liste.pdf" }] };
    throw new Error("canvas 404");
  };
  const src = { ...SRC, stream: async () => stream };
  const data = await (await handlePanel(req("/panel/api", { key: "dogru-anahtar" }), ctx, src)).json();
  assert.deepEqual(data.mails.map((m) => m.id), ["c1-55", "7", "c1-901"], "mailler ve duyurular yeniden eskiye");

  const res = await handlePanel(req("/panel/mail?id=c1-55", { key: "dogru-anahtar" }), ctx, src);
  assert.equal(res.status, 200);
  const { mail } = await res.json();
  assert.equal(mail.text, "Dear All,\nTamamı burada.");
  assert.equal(mail.from, "Müzeyyen");
  assert.deepEqual(mail.files, ["liste.pdf"]);
  assert.deepEqual(asked, ["courses/1/discussion_topics/55"]);
  assert.equal((await handlePanel(req("/panel/mail?id=c1-99", { key: "dogru-anahtar" }), ctx, src)).status, 404);
  assert.equal((await handlePanel(req("/panel/mail?id=c1-55"), ctx, src)).status, 401);

  // Duyurular okunamasa da ödevler ve mailler gelir
  const { ctx: ctx2 } = panelCtx();
  const data2 = await (await handlePanel(req("/panel/api", { key: "dogru-anahtar" }), ctx2, { ...SRC, stream: async () => { throw new Error("x"); } })).json();
  assert.equal(data2.canvas, true);
  assert.deepEqual(data2.mails.map((m) => m.id), ["7"]);
});

test("panel: maillerde bulunan tarihe 🔔 ile hatırlatma kurulur, kendiliğinden kurulmaz", async () => {
  const { ctx, store, sent } = panelCtx();
  const added = [];
  ctx.reminders = { add: async (at, text, ev) => { added.push({ at, text, ev }); }, room: async () => 100 };
  await ctx.kv.put("mem:notes", JSON.stringify({ notes: [
    { id: 3, kind: "tarih", day: "2026-11-27", time: "10:30", title: "EE452 ara sınavı", text: "EE452 ara sınavı: Cuma 27.11 10:30. Kaynak: mail · Hoca" },
  ] }));
  const data = await (await handlePanel(req("/panel/api", { key: "dogru-anahtar" }), ctx, SRC)).json();
  assert.deepEqual(data.dates.map((d) => [d.id, d.text, d.source]), [[3, "EE452 ara sınavı: Cuma 27.11 10:30", "mail · Hoca"]]);
  assert.equal(added.length, 0, "panel açılınca hatırlatma kurulmaz");

  assert.equal((await handlePanel(req("/panel/date", { method: "POST", body: { id: 3 } }), ctx, SRC)).status, 401);
  const res = await handlePanel(req("/panel/date", { method: "POST", key: "dogru-anahtar", body: { id: 3 } }), ctx, SRC);
  assert.equal(res.status, 200);
  assert.deepEqual(added.map((r) => r.ev), [3, 3, 3]);
  assert.match(added[0].text, /EE452 ara sınavı: Cuma 27\.11 10:30 \(3 gün kaldı\)/);
  assert.ok(sent.some(([op]) => op === "notify"), "açık paneller yenilenir");

  const src = { ...SRC, reminders: async () => added.map((r) => ({ ...r, key: "rem:x" })) };
  store.clear();
  const again = await handlePanel(req("/panel/date", { method: "POST", key: "dogru-anahtar", body: { id: 3 } }), ctx, src);
  assert.equal(again.status, 409, "ikinci kez kurulmaz");
  assert.deepEqual((await (await handlePanel(req("/panel/api", { key: "dogru-anahtar" }), ctx, src)).json()).dates, [], "kurulunca listeden düşer");
  assert.equal((await handlePanel(req("/panel/date", { method: "POST", key: "dogru-anahtar", body: { id: 99 } }), ctx, SRC)).status, 400);
});

test("panel: tarih satırına bulunduğu mail gelir, mail artık listede yoksa gelmez", async () => {
  assert.equal(mailOf({ src: "7" }, [{ uid: 7 }]), "7");
  assert.equal(mailOf({ src: "8" }, [{ uid: 7 }]), null, "mail ajanının listesinden düşmüş");
  assert.equal(mailOf({ src: "c1-55" }, []), "c1-55", "duyuru Canvas'tan okunur");
  const old = "Genç Akademi: Cumartesi 12.12. Kaynak: mail · Öğrenci Dekanlığı · 22. Genç Akademi Etkinliği / 22nd Genç Akademi Event";
  assert.equal(mailOf({ text: old }, [{ uid: 3, subject: "Başka" }, { uid: 9, subject: "22. Genç Akademi Etkinliği / 22nd Genç Akademi Event" }]), "9", "eski not: konudan bulunur");
  assert.equal(mailOf({ text: "X: Cuma. Kaynak: Canvas duyurusu · S" }, [{ uid: 7, subject: "S" }]), null);
  assert.equal(mailOf({ text: "X: Cuma. Kaynak: mail · B · " }, [{ uid: 7, subject: "" }]), null, "konusuz mail her şeye uymaz");

  const { ctx } = panelCtx();   // mail ajanının listesinde 7 numaralı mail var (konu "S")
  await ctx.kv.put("mem:notes", JSON.stringify({ notes: [
    { id: 3, kind: "tarih", day: "2026-11-27", title: "Etkinlik", text: "Etkinlik: Cuma 27.11. Kaynak: mail · B · S", src: "7" },
    { id: 4, kind: "tarih", day: "2026-11-28", title: "Başka", text: "Başka: Cumartesi 28.11. Kaynak: mail · C · Eski konu" },
  ] }));
  const data = await (await handlePanel(req("/panel/api", { key: "dogru-anahtar" }), ctx, SRC)).json();
  assert.deepEqual(data.dates.map((d) => [d.id, d.mail]), [[3, "7"], [4, undefined]]);
  assert.deepEqual(data.upcoming.filter((u) => u.kind === "tarih").map((u) => [u.id, u.mail]), [[3, "7"], [4, undefined]]);
});

test("panel: İLGİLENMİYORUM gönderen ya da konuyu susturur, maili listeden çıkarır; GERİ AL kaldırır", async () => {
  // tests/test_mail_notifier.py'de aynı örnekler: iki taraf aynı anahtarı üretmeli
  for (const [subject, k] of [["RE: Fwd: Haftalık  Bülten!", "haftalik bulten"], ["YNT: İLT: Öğrenci Dekanlığı Duyurusu", "ogrenci dekanligi duyurusu"],
    ["(konusuz)", "konusuz"], ["Şenlik ÇAĞRISI 2027", "senlik cagrisi 2027"]]) assert.equal(subjectKey(subject), k);
  assert.equal(senderKey({ addr: "Kulup@AGU.edu.tr", from: "Kulüp" }), "kulup@agu.edu.tr");
  assert.equal(senderKey({ from: "Öğrenci Dekanlığı" }), "ogrenci dekanligi");

  const { ctx, sent } = panelCtx();
  await ctx.kv.put("mail:recent", JSON.stringify({ mails: [
    { uid: 7, from: "Kulüp", addr: "kulup@agu.edu.tr", subject: "Etkinlik", at: 1, text: "a" },
    { uid: 8, from: "Kulüp", addr: "kulup@agu.edu.tr", subject: "Yeni etkinlik", at: 2, text: "b" },
    { uid: 9, from: "Kütüphane", subject: "RE: Haftalık bülten", at: 3, text: "c" },
    { uid: 10, from: "Hoca", addr: "hoca@agu.edu.tr", subject: "Haftalık Bülten", at: 4, text: "d" },
  ] }));
  const K = { key: "dogru-anahtar" };
  const mute = (body) => handlePanel(req("/panel/mute", { ...K, method: "POST", body }), ctx, SRC);
  assert.equal((await mute({ id: 7, by: "from" })).status, 200);
  assert.equal((await mute({ id: 9, by: "subject" })).status, 200);
  assert.equal((await mute({ id: 9, by: "subject" })).status, 400, "susturulan mail listeden çıktı");
  assert.equal((await mute({ id: 8, by: "kimse" })).status, 400);
  assert.equal((await handlePanel(req("/panel/mute", { method: "POST", body: { id: 8, by: "from" } }), ctx, SRC)).status, 401);
  assert.deepEqual(JSON.parse(await ctx.kv.get("mail:recent")).mails, [], "Jarvis'in listesinden de hemen çıkar: aynı gönderen ve aynı konu");
  assert.deepEqual(JSON.parse(await ctx.kv.get(MUTE_KEY)), {
    from: [{ k: "kulup@agu.edu.tr", n: "kulup", label: "Kulüp" }], subject: [{ k: "haftalik bulten", label: "RE: Haftalık bülten" }],
  });
  assert.ok(sent.some(([op]) => op === "notify"), "açık paneller yenilenir");

  // Mail ajanı susturmadan önce yazmış olsa da panel göstermez
  await ctx.kv.put("mail:recent", JSON.stringify({ mails: [{ uid: 11, from: "Kulüp", subject: "X", at: 5 }, { uid: 12, from: "Hoca", subject: "Y", at: 6 }] }));
  ctx.cache = null;
  const data = await (await handlePanel(req("/panel/api", K), ctx, SRC)).json();
  assert.deepEqual(data.mails.filter((m) => !m.id.startsWith("c")).map((m) => m.id), ["12"], "adresi saklanmamış eski kayıt adıyla eşleşir");
  assert.deepEqual(data.muted, [{ by: "from", k: "kulup@agu.edu.tr", label: "Kulüp" }, { by: "subject", k: "haftalik bulten", label: "RE: Haftalık bülten" }]);

  const unmute = (body) => handlePanel(req("/panel/mute", { ...K, method: "DELETE", body }), ctx, SRC);
  assert.equal((await unmute({ by: "from", k: "kulup@agu.edu.tr" })).status, 200);
  assert.equal((await unmute({ by: "from", k: "kulup@agu.edu.tr" })).status, 404);
  assert.deepEqual(JSON.parse(await ctx.kv.get(MUTE_KEY)).from, []);
});

test("panel: sohbetteki ekran görüntüsü yalnızca anahtarla ve sohbette varsa Telegram'dan okunur", async () => {
  const { ctx } = panelCtx();
  const asked = [];
  ctx.tgFile = async (f) => { asked.push(f); if (f === "bozuk_AAAAAAAAAA") throw new Error("x"); return new Uint8Array([0xff, 0xd8, 0xff, 1]); };
  const src = { ...SRC, chatLog: async () => [{ w: "bot", t: "🖥", at: 1, img: "ekran_AAAAAAAAAA" }, { w: "bot", t: "🖥", at: 2, img: "bozuk_AAAAAAAAAA" }] };
  const get = (f, key = "dogru-anahtar") => handlePanel(req(`/panel/foto?f=${encodeURIComponent(f)}`, { key }), ctx, src);
  const ok = await get("ekran_AAAAAAAAAA");
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("Content-Type"), "image/jpeg");
  assert.deepEqual([...new Uint8Array(await ok.arrayBuffer())], [0xff, 0xd8, 0xff, 1]);
  assert.equal((await get("ekran_AAAAAAAAAA", "yanlis")).status, 401);
  assert.equal((await get("baskasi_AAAAAAAAAA")).status, 404, "sohbette olmayan bir Telegram dosyası okunmaz");
  assert.equal((await get("../x")).status, 404);
  assert.equal((await get("bozuk_AAAAAAAAAA")).status, 502);
  assert.deepEqual(asked, ["ekran_AAAAAAAAAA", "bozuk_AAAAAAAAAA"]);
});

test("panelden yalnızca güvenli bilgisayar işleri yapılır", async () => {
  const { ctx, sent } = panelCtx();
  const ok = await handlePanel(req("/panel/pc", { method: "POST", key: "dogru-anahtar", body: { is: "kilitle" } }), ctx, SRC);
  assert.deepEqual(await ok.json(), { text: "🔒 Kilitlendi" });
  assert.deepEqual(sent.at(-1), ["send", { is: "kilitle", arg: "" }]);

  const off = await handlePanel(req("/panel/pc", { method: "POST", key: "dogru-anahtar", body: { is: "kapat" } }), ctx, SRC);
  assert.equal(off.status, 400);
  const anon = await handlePanel(req("/panel/pc", { method: "POST", body: { is: "kilitle" } }), ctx, SRC);
  assert.equal(anon.status, 401);
  assert.equal(sent.length, 1);
});

function wavBytes(samples = 1600) {
  const b = new Uint8Array(44 + samples * 2);
  b.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
  b.set([..."WAVE"].map((c) => c.charCodeAt(0)), 8);
  return b;
}
const voiceReq = (body, key = "dogru-anahtar") => new Request("https://j.example/panel/voice", {
  method: "POST", headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "audio/wav" }, body,
});

test("panelde sesli komut: kayıt yazıya çevrilir ve sohbet gibi cevaplanır", async () => {
  const { ctx } = panelCtx();
  const heard = [];
  const src = { ...SRC, voice: async (bytes) => { heard.push(bytes.length); return { text: "yarın derslerim ne", replies: ["📚 Yarın 2 ders"] }; } };
  assert.equal(isWav(wavBytes()), true);
  assert.equal(isWav(new TextEncoder().encode("x".repeat(100))), false);
  assert.equal((await handlePanel(voiceReq(wavBytes(), null), ctx, src)).status, 401);
  assert.equal((await handlePanel(voiceReq(wavBytes(), "yanlis"), ctx, src)).status, 401);
  assert.equal(heard.length, 0, "anahtarsız ses dinlenmez");
  const ok = await handlePanel(voiceReq(wavBytes()), ctx, src);
  assert.deepEqual(await ok.json(), { text: "yarın derslerim ne", replies: ["📚 Yarın 2 ders"] });
  assert.equal((await handlePanel(voiceReq("ogg değil wav"), ctx, src)).status, 400);
  assert.equal((await handlePanel(voiceReq(new Uint8Array(MAX_PANEL_AUDIO + 10)), ctx, src)).status, 413);
  const silent = await handlePanel(voiceReq(wavBytes()), ctx, { ...src, voice: async () => ({ text: "", replies: [] }) });
  assert.match((await silent.json()).replies[0], /bir şey duyamadım/);
  const broken = await handlePanel(voiceReq(wavBytes()), ctx, { ...src, voice: async () => { throw new Error("x"); } });
  assert.match((await broken.json()).replies[0], /yazıya çeviremedim/);
  const none = await handlePanel(voiceReq(wavBytes()), ctx, { ...src, voice: null });
  assert.match((await none.json()).replies[0], /açık değil/);
});

test("panelde mikrofon düğmesinin kaydı yalnızca yazıya çevrilir; sohbet sesli istenirse cevabın okunacak hâli döner", async () => {
  const { ctx } = panelCtx();
  const ran = [], heard = [];
  const src = { ...SRC, voice: async () => { ran.push("voice"); return { text: "x", replies: [] }; }, transcribe: async (bytes) => { heard.push(bytes.length); return "yarın derslerim ne"; } };
  const only = (s, body = wavBytes()) => handlePanel(new Request("https://j.example/panel/voice?yazi=1", {
    method: "POST", headers: { Authorization: "Bearer dogru-anahtar", "Content-Type": "audio/wav" }, body,
  }), ctx, s);
  assert.deepEqual(await (await only(src)).json(), { text: "yarın derslerim ne" });
  assert.deepEqual(ran, [], "sohbet çalışmadı");
  assert.equal(heard.length, 1);
  assert.match((await (await only({ ...src, transcribe: async () => "" })).json()).error, /bir şey duyamadım/);
  assert.match((await (await only({ ...src, transcribe: async () => { throw new Error("x"); } })).json()).error, /yazıya çeviremedim/);
  assert.match((await (await only({ ...src, transcribe: null })).json()).error, /açık değil/);
  assert.equal((await only(src, "ogg değil wav")).status, 400);

  const chat = (body) => handlePanel(req("/panel/chat", { method: "POST", key: "dogru-anahtar", body }), ctx, { ...SRC, chat: async () => ["📚 <b>Yarın</b> 2 ders: /dersler"] });
  assert.deepEqual(await (await chat({ text: "yarın derslerim ne", sesli: true })).json(), { replies: ["📚 <b>Yarın</b> 2 ders: /dersler"], say: "Yarın 2 ders" });
  assert.equal("say" in (await (await chat({ text: "yarın derslerim ne" })).json()), false);
});

test("panel: Google sesi istenirse cevabın sesi aynı yanıtta gelir; ses çıkmazsa cevap sessiz gider", async () => {
  const { ctx } = panelCtx();
  const calls = [];
  let broken = false;
  ctx.tts = async (text, voice) => { calls.push({ text, voice }); if (broken) throw new Error("x"); return "TVAz"; };
  const src = { ...SRC, voice: async () => ({ text: "saat kaç", replies: ["14:02"], say: "14:02" }), chat: async () => ["Tamam."] };
  const voice = (q) => handlePanel(new Request(`https://j.example/panel/voice${q}`, {
    method: "POST", headers: { Authorization: "Bearer dogru-anahtar", "Content-Type": "audio/wav" }, body: wavBytes(),
  }), ctx, src);
  assert.deepEqual(await (await voice("?ses=Algieba")).json(), { text: "saat kaç", replies: ["14:02"], say: "14:02", audio: "TVAz" });
  assert.deepEqual(calls, [{ text: "14:02", voice: "Algieba" }]);
  assert.equal("audio" in (await (await voice("")).json()), false, "ses istenmediyse üretilmez");
  assert.equal(calls.length, 1);
  const chat = (body) => handlePanel(req("/panel/chat", { method: "POST", key: "dogru-anahtar", body }), ctx, src);
  assert.equal((await (await chat({ text: "x", sesli: true, ses: "Kore" })).json()).audio, "TVAz");
  assert.equal("audio" in (await (await chat({ text: "x", ses: "Kore" })).json()), false, "sesli değilse ses yok");
  broken = true;
  assert.deepEqual(await (await voice("?ses=Algieba")).json(), { text: "saat kaç", replies: ["14:02"], say: "14:02" });
});

test("panel: Google sesi yalnızca anahtarla ve Jarvis'te kuruluysa; ses listesi panel verisinde gelir", async () => {
  const { ctx } = panelCtx();
  const said = (body, key = "dogru-anahtar") => handlePanel(req("/panel/say", { method: "POST", key, body }), ctx, SRC);
  assert.equal((await said({ text: "Merhaba" })).status, 404, "anahtar yoksa yok");
  assert.deepEqual((await (await handlePanel(req("/panel/api", { key: "dogru-anahtar" }), ctx, SRC)).json()).voices, []);
  const calls = [];
  ctx.tts = async (text, voice) => { calls.push({ text, voice }); if (voice === "bozuk") throw new Error("x"); return "TVAz"; };
  assert.equal((await said({ text: "Merhaba" }, null)).status, 401);
  assert.equal((await said({ text: "Merhaba" }, "yanlis")).status, 401);
  assert.equal(calls.length, 0, "anahtarsız ses üretilmez");
  assert.deepEqual(await (await said({ text: " Merhaba ", voice: "Orus" })).json(), { audio: "TVAz" });
  assert.deepEqual(calls, [{ text: "Merhaba", voice: "Orus" }]);
  assert.equal((await said({ text: "   " })).status, 400);
  assert.equal((await said({ text: "a", voice: "bozuk" })).status, 502);
  await said({ text: "x".repeat(5000) });
  assert.ok(calls.at(-1).text.length < 700, "uzun yazı kısaltılır");
  const data = await (await handlePanel(req("/panel/api", { key: "dogru-anahtar" }), ctx, SRC)).json();
  assert.equal(data.voices[0], "Algieba");
});

test("panel: Jarvis kendiliğinden yazınca zil çalar, arka plandaysa sekmede sayı çıkar; sorunun cevabı ve açılış çalmaz", async () => {
  const { ctx } = panelCtx();
  const t0 = Date.now() - 60000;
  const log = [{ w: "me", t: "selam", at: t0 }, { w: "bot", t: "Merhaba", at: t0 + 1 }];
  const audios = [];
  class Audio { constructor(src) { this.src = src; this.plays = 0; audios.push(this); } play() { this.plays += 1; return Promise.resolve(); } pause() {} }
  const page = runPage({
    stored: "dogru-anahtar",
    extra: { Audio, URL: { createObjectURL: () => "blob:zil" }, Blob, Float32Array, Int16Array, DataView, ArrayBuffer },
    fetch: async (url, opts) => {
      if (url === "/panel/chat" && !opts?.method) return new Response(JSON.stringify({ log }));
      return handlePanel(new Request(`https://jarvis.x.workers.dev${url}`, opts), ctx, SRC);
    },
  });
  const rings = () => audios.filter((a) => a.src === "blob:zil").reduce((n, a) => n + a.plays, 0);
  const refresh = async () => { page.el("refresh").listeners.click.forEach((fn) => fn({})); await settle(); };
  await settle();
  assert.equal(rings(), 0, "açılışta eski konuşma çalmaz");
  assert.equal(page.el("ringBtn").textContent, "Zil sesi: açık");
  log.push({ w: "bot", t: "⏰ <b>Hatırlatma</b>\nKütüphane", at: Date.now() });
  await refresh();
  assert.equal(rings(), 1, "kendiliğinden gelen satır çalar");
  log.push({ w: "me", t: "saat kaç", at: Date.now() + 1 }, { w: "bot", t: "14:02", at: Date.now() + 2 });
  await refresh();
  assert.equal(rings(), 1, "başka cihazdaki sorunun cevabı çalmaz");
  page.doc.hidden = true;
  log.push({ w: "bot", t: "📧 Yeni mail", at: Date.now() + 3 }, { w: "bot", t: "📅 Tarih buldum", at: Date.now() + 4 });
  await refresh();
  assert.equal(rings(), 2);
  assert.equal(page.doc.title, "(2) Jarvis", "arka plandayken sekmede kaç tane geldiği yazar");
  page.el("ringBtn").listeners.click.forEach((fn) => fn({}));
  assert.equal(page.el("ringBtn").textContent, "Zil sesi: kapalı");
  assert.equal(page.store.get("jarvis-zil"), "0");
  log.push({ w: "bot", t: "🌧 Yarın yağmur", at: Date.now() + 5 });
  await refresh();
  assert.equal(rings(), 2, "zil kapalıyken çalmaz");
  assert.equal(page.doc.title, "(3) Jarvis", "sayı yine artar");
});

test("panelde mikrofon düğmesi var, kayıt WAV olarak gider", async () => {
  const { PANEL_HTML } = await import("../src/panel_page.js");
  assert.match(PANEL_HTML, /id="mic"/);
  assert.match(PANEL_HTML, /"\/panel\/voice"/);
  assert.match(PANEL_HTML, /str\(8, "WAVE"\)/);
});

// ---------- sesli cevap ve konuşma modu (sahte mikrofon ve sahte iPhone sesiyle) ----------

// ua: tarayıcının kimliği (varsayılan iPhone: sesle araya girme orada kendiliğinden kapalı)
function voicePage(answers, { chatAnswers = [], tts = null, ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" } = {}) {
  const { ctx } = panelCtx();
  if (tts) ctx.tts = tts;
  const spoken = [], utters = [], contexts = [], streams = [], sent = [], urls = [], chats = [], players = [];
  let cancels = 0;
  class Utter { constructor(text) { this.text = text; utters.push(this); } }
  const speechSynthesis = {
    speak: (u) => { if (u.text.trim()) spoken.push({ text: u.text, voice: u.voice?.name, lang: u.lang }); },
    cancel: () => { cancels += 1; },
    getVoices: () => [{ name: "Samantha", lang: "en-US" }, { name: "Yelda", lang: "tr-TR" }, { name: "Yelda (Gelişmiş)", lang: "tr-TR" }],
    addEventListener() {},
  };
  class AudioContext {
    constructor() { this.sampleRate = 48000; this.closed = false; this.nodes = []; this.destination = {}; contexts.push(this); }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createScriptProcessor() { const n = { connect() {}, disconnect() {}, onaudioprocess: null }; this.nodes.push(n); return n; }
    resume() {}
    close() { this.closed = true; }
  }
  const navigator = { userAgent: ua, mediaDevices: { getUserMedia: async () => { const s = { stopped: false, getTracks: () => [{ stop: () => { s.stopped = true; } }] }; streams.push(s); return s; } } };
  // Google sesini çalan ses öğesi (yalnızca Jarvis'te Google sesi varken verilir)
  class Audio {
    constructor() { this.played = []; this.paused = true; players.push(this); }
    play() { this.played.push(this.src); this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const media = tts ? { Audio, URL: { createObjectURL: () => "blob:sessizlik" } } : {};
  const page = runPage({
    stored: "dogru-anahtar",
    extra: { speechSynthesis, SpeechSynthesisUtterance: Utter, AudioContext, navigator, Blob, Float32Array, Int16Array, DataView, ArrayBuffer, ...media },
    fetch: async (url, opts) => {
      if (url.startsWith("/panel/voice")) { urls.push(url); sent.push(opts.body); return new Response(JSON.stringify(answers.shift())); }
      if (url === "/panel/chat" && opts?.method === "POST") { chats.push(JSON.parse(opts.body)); return new Response(JSON.stringify(chatAnswers.shift())); }
      return handlePanel(new Request(`https://jarvis.x.workers.dev${url}`, opts), ctx, SRC);
    },
  });
  const fire = (id, type) => page.el(id).listeners[type].forEach((fn) => fn({ preventDefault() {}, key: "Enter" }));
  // Mikrofona ses verir: her parça 4096 örnek (48 kHz'te ~85 ms), a: ses yüksekliği
  const feed = (a, n = 1) => {
    for (let i = 0; i < n; i += 1) {
      const node = contexts.at(-1).nodes.at(-1);
      node.onaudioprocess?.({ inputBuffer: { duration: 4096 / 48000, getChannelData: () => new Float32Array(4096).fill(a) } });
    }
  };
  // Konuşma: önce oda sessizliği, sonra konuşma, sonra 1 saniyeyi aşan sessizlik
  const sentence = () => { feed(0.001, 3); feed(0.2, 3); feed(0.001, 16); };
  const runTimer = (ms) => { const t = page.timers.filter((x) => x.ms === ms).at(-1); assert.ok(t, `${ms} ms sayacı`); t.fn(); };
  // Mikrofona dokun, konuş, yeniden dokun (kayıt en az 0,6 saniye sürmeli)
  const dictate = async () => {
    fire("mic", "pointerdown");
    await settle();
    feed(0.2, 8);
    await new Promise((r) => setTimeout(r, 650));
    fire("mic", "pointerdown");
    await settle();
  };
  return { page, spoken, utters, contexts, streams, sent, urls, chats, players, fire, feed, sentence, runTimer, dictate, cancels: () => cancels };
}

test("panel: mikrofona dokun, konuş, yeniden dokun: söylenen yazma çubuğuna yazılır, kendiliğinden gönderilmez", async () => {
  const v = voicePage([
    { text: "yarın derslerim ne" },
    { text: "ve sınavım var mı" },
    { text: "", error: "Ses kaydında bir şey duyamadım." },
  ], { chatAnswers: [{ replies: ["📚 <b>Yarın</b> 2 ders"], say: "Yarın 2 ders. İlki 08:00'de." }] });
  await settle();
  const input = v.page.el("chatInput");
  input.value = "";
  assert.equal(v.page.el("voicePick").textContent, "Ses: Yelda (Gelişmiş)");
  await v.dictate();
  assert.deepEqual(v.urls, ["/panel/voice?yazi=1"], "yalnızca yazıya çevrilir");
  assert.equal(input.value, "yarın derslerim ne");
  assert.match(v.page.el("micState").textContent, /Söylediğini yazdım/);
  assert.ok(v.streams[0].stopped, "ikinci dokunuşta mikrofon kapanır");
  assert.ok(v.contexts[0].closed);
  assert.equal(v.chats.length, 0, "gönder'e basılmadan Jarvis'e gitmez");
  assert.equal(v.spoken.length, 0);
  assert.ok(!v.page.el("body").classList.contains("talking"), "mikrofon konuşma modunu açmaz");
  // Bir kez daha söylenen yazının sonuna eklenir
  await v.dictate();
  assert.equal(input.value, "yarın derslerim ne ve sınavım var mı");
  // Duyulmadıysa yazı değişmez, nedeni görünür
  await v.dictate();
  assert.equal(input.value, "yarın derslerim ne ve sınavım var mı");
  assert.match(v.page.el("micState").textContent, /bir şey duyamadım/);
  // Çok kısa dokunuş: kayıt gitmez
  v.fire("mic", "pointerdown");
  await settle();
  v.fire("mic", "pointerdown");
  await settle();
  assert.equal(v.urls.length, 3);
  assert.match(v.page.el("micState").textContent, /Çok kısa/);
  assert.equal(v.chats.length, 0);
});

test("panel: mikrofonla yazılan mesaj gönderilince cevap en iyi Türkçe sesle okunur; Sesli cevap kapalıysa ya da elle yazılmışsa okunmaz", async () => {
  const v = voicePage([{ text: "yarın derslerim ne" }, { text: "saat kaç" }], {
    chatAnswers: [
      { replies: ["📚 <b>Yarın</b> 2 ders"], say: "Yarın 2 ders. İlki 08:00'de." },
      { replies: ["14:02"], say: "14:02" },
      { replies: ["Tamam."], say: "Tamam." },
    ],
  });
  await settle();
  const input = v.page.el("chatInput");
  input.value = "";
  await v.dictate();
  v.fire("chatForm", "submit");
  await settle();
  assert.deepEqual(v.chats[0], { text: "yarın derslerim ne", sesli: true });
  assert.equal(input.value, "");
  assert.deepEqual(v.spoken, [
    { text: "Yarın 2 ders.", voice: "Yelda (Gelişmiş)", lang: "tr-TR" },
    { text: "İlki 08:00'de.", voice: "Yelda (Gelişmiş)", lang: "tr-TR" },
  ]);
  v.utters.at(-1).onend();

  v.fire("voiceReply", "click");
  assert.equal(v.page.el("voiceReply").textContent, "Sesli cevap: kapalı");
  assert.equal(v.page.store.get("jarvis-ses"), "0");
  await v.dictate();
  v.fire("chatForm", "submit");
  await settle();
  assert.deepEqual(v.chats[1], { text: "saat kaç" }, "sesli cevap kapalı");
  v.fire("voiceReply", "click");
  input.value = "elle yazdım";
  v.fire("chatForm", "submit");
  await settle();
  assert.deepEqual(v.chats[2], { text: "elle yazdım" }, "elle yazılan okunmaz");
  assert.equal(v.spoken.length, 2);
});

test("panel: Jarvis'te Google sesi varsa cevabı o okur, gelmezse telefonun sesi okur; Ses düğmesi sesler arasında geçer", async () => {
  const said = [];
  let broken = false;
  const v = voicePage([
    { text: "yarın derslerim ne", replies: ["📚 Yarın 2 ders"], say: "Yarın 2 ders." },
    { text: "hava nasıl", replies: ["🌤 3°C"], say: "Şu an 3 derece." },
  ], { tts: async (text, voice) => { if (broken) throw new Error("x"); said.push({ text, voice }); return "TVAz"; } });
  await settle();
  assert.equal(v.page.el("voicePick").textContent, "Ses: Algieba (Google)", "Google sesi varsayılan");
  const player = v.players[0];
  // Konuşma modu: Jarvis'e dokununca ses öğesi bir sessizlikle açılır (iPhone), cevap Google sesiyle çalınır
  v.fire("core", "click");
  await settle();
  assert.equal(player.played[0], "blob:sessizlik");
  v.sentence();
  await settle();
  assert.deepEqual(v.urls, ["/panel/voice?ses=Algieba"], "seçili ses Jarvis'e söylenir");
  assert.deepEqual(said, [{ text: "Yarın 2 ders.", voice: "Algieba" }], "ses yanıtta gelmediyse ayrıca istenir");
  assert.equal(player.played.at(-1), "data:audio/mpeg;base64,TVAz");
  assert.equal(v.spoken.length, 0, "telefonun sesi susar");
  assert.ok(v.page.el("body").classList.contains("j-talk"));
  player.onended();
  v.runTimer(250);
  await settle();
  assert.equal(v.streams.length, 2, "çalma bitince yeniden dinler");
  // Google sesi gelmezse telefonun sesi okur
  broken = true;
  v.sentence();
  await settle();
  assert.deepEqual(v.spoken.map((x) => x.text), ["Şu an 3 derece."]);
  v.utters.at(-1).onend();
  v.fire("mic", "pointerdown");
  assert.ok(!v.page.el("body").classList.contains("talking"));
  // Ses düğmesi: sıradaki Google sesine geçer ve onunla bir örnek okur
  broken = false;
  v.fire("voicePick", "click");
  await settle();
  assert.equal(v.page.el("voicePick").textContent, "Ses: Sadaltager (Google)");
  assert.equal(v.page.store.get("jarvis-sesi"), "google:Sadaltager");
  assert.deepEqual(said.at(-1), { text: "Merhaba, ben Jarvis. Bu sesle konuşacağım.", voice: "Sadaltager" });
  for (let i = 0; i < 8; i += 1) v.fire("voicePick", "click");
  assert.equal(v.page.el("voicePick").textContent, "Ses: Yelda", "Google seslerinden sonra telefonun sesleri gelir");
});

test("panel: cevabın sesi yanıtta geldiyse ayrıca istenmeden çalar; sessiz düğmesi konuşma modunda da okumayı keser", async () => {
  const said = [];
  const v = voicePage([
    { text: "yarın derslerim ne", replies: ["📚 Yarın 2 ders"], say: "Yarın 2 ders.", audio: "SEFaSVI=" },
    { text: "hava nasıl", replies: ["🌤 3°C"], say: "Şu an 3 derece.", audio: "SEFaSVI=" },
  ], { tts: async (text, voice) => { said.push({ text, voice }); return "TVAz"; } });
  await settle();
  const mute = v.page.el("mute"), player = v.players[0], body = v.page.el("body");
  assert.ok(!mute.classList.contains("off"));
  v.fire("core", "click");
  await settle();
  v.sentence();
  await settle();
  assert.equal(player.played.at(-1), "data:audio/mpeg;base64,SEFaSVI=");
  assert.equal(said.length, 0, "ses yanıtta geldi, ayrıca istenmedi");
  // Okurken susturulur: okuma kesilir, menüdeki ayar da kapanır, Jarvis yeniden dinler
  v.fire("mute", "click");
  assert.ok(mute.classList.contains("off"));
  assert.ok(player.paused, "okuma kesildi");
  assert.equal(v.page.el("voiceReply").textContent, "Sesli cevap: kapalı");
  assert.equal(v.page.store.get("jarvis-ses"), "0");
  v.runTimer(250);
  await settle();
  assert.equal(v.streams.length, 2);
  // Sessizken cevap yazıyla gelir, okunmaz, Jarvis hemen yeniden dinler; ses de istenmez
  const played = player.played.length;
  v.sentence();
  await settle();
  assert.equal(v.urls.at(-1), "/panel/voice");
  assert.equal(player.played.length, played, "okunmadı");
  assert.equal(v.spoken.length, 0);
  assert.ok(!body.classList.contains("j-talk"));
  v.runTimer(250);
  await settle();
  assert.equal(v.streams.length, 3, "hemen yeniden dinler");
  v.fire("mute", "click");
  assert.ok(!mute.classList.contains("off"));
  assert.equal(v.page.el("voiceReply").textContent, "Sesli cevap: açık");
});

test("panel: konuşma modu sustuğunu anlar, cevabı okur, yeniden dinler; sessizlikte ve 'teşekkürler'de kapanır", async () => {
  const v = voicePage([
    { text: "yarın derslerim ne", replies: ["📚 Yarın 2 ders"], say: "Yarın 2 ders." },
    { text: "tamam teşekkürler", replies: ["Rica ederim efendim."], say: "Rica ederim efendim.", end: true },
    { text: "hava nasıl", replies: ["🌤 3°C"], say: "Şu an 3 derece." },
  ]);
  await settle();
  // Jarvis'e dokunmak konuşma modunu başlatır
  v.fire("core", "click");
  await settle();
  const body = v.page.el("body");
  assert.ok(body.classList.contains("talking"));
  assert.match(v.page.el("micState").textContent, /Konuşma modu: dinliyorum/);
  v.sentence();
  await settle();
  assert.equal(v.sent.length, 1, "1 saniye susunca kendiliğinden gönderdi");
  assert.ok(v.streams[0].stopped);
  assert.equal(v.contexts[0].closed, false, "konuşma sürerken ses bağlamı açık kalır");
  assert.deepEqual(v.spoken.map((x) => x.text), ["Yarın 2 ders."]);
  assert.ok(body.classList.contains("j-talk"));
  // Okuma bitince yeniden dinler (aynı ses bağlamıyla: iPhone dokunuşsuz yenisini açmaz)
  v.utters.at(-1).onend();
  v.runTimer(250);
  await settle();
  assert.equal(v.streams.length, 2);
  assert.equal(v.contexts.length, 1);
  assert.ok(body.classList.contains("j-listen"));
  // "Tamam teşekkürler": vedalaşır ve kapanır
  v.sentence();
  await settle();
  assert.deepEqual(v.spoken.map((x) => x.text), ["Yarın 2 ders.", "Rica ederim efendim."]);
  v.utters.at(-1).onend();
  assert.ok(!body.classList.contains("talking"));
  assert.ok(v.contexts[0].closed);
  assert.equal(v.page.timers.filter((t) => t.ms === 250).length, 1, "yeniden dinlemez");

  // Yeniden başlar; Jarvis konuşurken mikrofona dokunmak sözünü keser ve dinler
  v.fire("core", "click");
  await settle();
  assert.ok(body.classList.contains("talking"));
  v.sentence();
  await settle();
  assert.deepEqual(v.spoken.at(-1).text, "Şu an 3 derece.");
  const before = v.cancels();
  v.fire("mic", "pointerdown");
  assert.ok(v.cancels() > before, "okuma kesildi");
  v.runTimer(250);
  await settle();
  assert.equal(v.streams.length, 4);
  assert.ok(body.classList.contains("talking"));
  // 8 saniye hiç konuşulmazsa kapanır
  v.feed(0.001, 95);
  assert.ok(!body.classList.contains("talking"));
  assert.match(v.page.el("micState").textContent, /Bir şey duymadım/);
  assert.ok(v.contexts[1].closed);
  assert.equal(v.sent.length, 3);
});

test("panel: bilgisayarda Jarvis konuşurken sesle araya girilir; iPhone'da ayar kapalı başlar, menüden açılır", async () => {
  const v = voicePage([
    { text: "bana bir şey anlat", replies: ["Uzun bir cevap."], say: "Uzun bir cevap." },
    { text: "dur bir saniye", replies: ["Buyurun."], say: "Buyurun." },
    { text: "tamam teşekkürler", replies: ["Rica ederim."], say: "Rica ederim.", end: true },
  ], { ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0" });
  await settle();
  const body = v.page.el("body");
  assert.equal(v.page.el("bargeBtn").textContent, "Sesle araya gir: açık");
  v.fire("core", "click");
  await settle();
  v.sentence();
  await settle();
  // Jarvis okurken mikrofon açık: yeni kayıt okumadan önce açıldı, Jarvis konuşuyor görünür
  assert.deepEqual(v.spoken.map((x) => x.text), ["Uzun bir cevap."]);
  assert.equal(v.streams.length, 2);
  assert.ok(!v.streams[1].stopped);
  assert.ok(body.classList.contains("j-talk"));
  assert.match(v.page.el("micState").textContent, /Araya girmek için konuşman yeterli/);
  // Okumanın yankısı (kısık ses) araya girme sayılmaz
  const before = v.cancels();
  v.feed(0.001, 3); v.feed(0.004, 6);
  assert.equal(v.cancels(), before);
  // Kullanıcı konuşmaya başlar: Jarvis susar, kayıt sürer; susunca söylediği gider
  v.feed(0.2, 4);
  assert.ok(v.cancels() > before, "okuma kesildi");
  assert.ok(body.classList.contains("j-listen"));
  assert.ok(!v.streams[1].stopped, "aynı kayıt sürer, sözün başı kaybolmaz");
  v.feed(0.2, 2); v.feed(0.001, 16);
  await settle();
  assert.equal(v.sent.length, 2);
  assert.equal(v.streams.length, 3, "ikinci cevap okunurken de mikrofon açık");
  // Jarvis sözünü kesilmeden bitirince beklemeden dinler (yeniden mikrofon açılmaz, 250 ms beklenmez)
  v.utters.at(-1).onend();
  assert.ok(body.classList.contains("j-listen"));
  assert.match(v.page.el("micState").textContent, /Konuşma modu: dinliyorum/);
  assert.equal(v.streams.length, 3);
  assert.equal(v.page.timers.filter((t) => t.ms === 250).length, 0);
  // Vedalaşmada mikrofon okuma sırasında açılmaz; okuma bitince konuşma kapanır
  v.sentence();
  await settle();
  assert.equal(v.streams.length, 3);
  v.utters.at(-1).onend();
  assert.ok(!body.classList.contains("talking"));
  // Menüden kapatılır, ayar saklanır
  v.fire("bargeBtn", "click");
  assert.equal(v.page.el("bargeBtn").textContent, "Sesle araya gir: kapalı");
  assert.equal(v.page.store.get("jarvis-araya-gir"), "0");

  // iPhone'da kapalı başlar (hoparlörde ses kısılmasın); açılınca orada da çalışır
  const phone = voicePage([{ text: "merhaba", replies: ["Merhaba."], say: "Merhaba." }]);
  await settle();
  assert.equal(phone.page.el("bargeBtn").textContent, "Sesle araya gir: kapalı");
  phone.fire("bargeBtn", "click");
  phone.fire("core", "click");
  await settle();
  phone.sentence();
  await settle();
  assert.equal(phone.streams.length, 2, "okurken mikrofon açık");
});

test("panel: bilgisayarda Jarvis ortada, bölüm ve sohbet kendi tarafında var olur, Jarvis öbür yana kayar", async () => {
  const { PANEL_HTML: page } = await import("../src/panel_page.js");
  const wideCss = page.slice(page.indexOf("@media (min-width: 1100px)"));
  assert.match(wideCss, /\.deck \{ display: contents; \}/, "göstergeler Jarvis'in iki yanındaki sütunlara dağılır");
  assert.match(wideCss, /\.deck \.cell\.rt \{ grid-column: 3;/);
  assert.match(wideCss, /body\[data-side=l\] \.hero \{ transform: translateX\(/, "sol yüzey açılınca Jarvis sağa kayar");
  assert.match(wideCss, /body\[data-side=r\] \.hero \{ transform: translateX\(/);
  assert.match(wideCss, /body\[data-sheet=r\] \.sheet \{ left: var\(--sidew\); right: 0;/, "sağdaki göstergenin bölümü sağda açılır");
  assert.match(wideCss, /\.sheet \{ -webkit-clip-path: inset\(0 0 100% 0\); clip-path: inset\(0 0 100% 0\); opacity: 0;/, "kapalı bölüm göstergeye değil, kendi yerine kırpılır");
  assert.match(wideCss, /body\[data-mode\]\[data-view=log\] \.log \{ opacity: 1;/, "sohbet yalnızca açılınca görünür");
  assert.equal([...page.matchAll(/class="cell[^"]* rt"/g)].length, 4, "sağ sütunda 4 gösterge");
  const morph = page.slice(page.indexOf("function morph("), page.indexOf("function surface("));
  assert.match(morph, /if \(wide\(\)\) \{[\s\S]*?core\.unmake\(old\)[\s\S]*?core\.make\(r, [\s\S]*?return;\s*\}/, "geniş ekranda çerçeve göstergeden uçmaz, yerinde kurulur");
  const place = page.slice(page.indexOf("function place("), page.indexOf("function go("));
  assert.match(place, /classList\.contains\("rt"\) \? "r" : "l"/);
  assert.match(place, /core\.move\(a, c\.getBoundingClientRect\(\)\)/, "Jarvis'in yeri parçacıklarıyla değişir");
  const fpos = page.slice(page.indexOf("function fpos("), page.indexOf("function drawFlight("));
  assert.match(fpos, /s = Math\.sin\(Math\.PI \* e\), to = off \* \(1 - 0\.6 \* s\)/, "Jarvis yuvarlak kaymaz: parçacıklar yolda bir akışa toplanır");
  assert.match(fpos, /fDe\[i\] = now \+ \(1 - p\) \* 110 \+ Math\.random\(\) \* 200;/, "parçacıklar dağınık kalkar, yapı hedefte inenlerle kurulur");
  assert.match(page, /hex\(99, 2\.6, DISC,/, "Jarvis'in ortası altıgen");
  assert.match(page, /g\.fillStyle = disc; hexPath\(g, 97\); g\.fill\(\);/, "ortadaki dolgu da altıgen");
  assert.match(page, /if \(ev\.pointerType === "mouse"\) core\.corners\(r, true\);/, "fareyle gelinen göstergenin köşe işaretleri parçacıklardan kurulur");
  assert.match(page, /function showChat\(\) \{\s*if \(wide\(\)\) \{ go\("log", true\); return; \}/, "bilgisayarda soru sorulunca sohbet açılır");
  assert.match(page, /\["focus", "click", "input"\]\.forEach[\s\S]{0,140}showChat\(\)/, "sohbet çubuğuna basınca sohbet açılır");
  assert.match(page, /if \(wide\(\) && hit\.closest\("#sheet, #chatlog"\)\) core\.spark\(/, "yüzeyin içindeki tuşa akış Jarvis'ten gelmez");
  // Çekirdeğin işlevleri aynı yerde durur: yeni bir yardımcı çizim döngüsünün (frame) adını alınca Jarvis hiç çizilmiyordu
  const start = page.indexOf("var core = (function");
  const names = [...page.slice(start, page.indexOf("})();", start)).matchAll(/\bfunction (\w+)\(/g)].map((m) => m[1]);
  assert.ok(names.includes("frame") && names.includes("edges"));
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], "çekirdekte aynı adlı iki işlev var");
});

test("panel: kaydırma çubuğu görünmez (Windows'un gri çubuğu siyah zemine uymuyor)", async () => {
  const { PANEL_HTML } = await import("../src/panel_page.js");
  assert.match(PANEL_HTML, /\* \{ scrollbar-width: none; \}/);
  assert.match(PANEL_HTML, /\*::-webkit-scrollbar \{ display: none;/);
});

test("panel: Jarvis'in sesi pes, orta ve tiz bantlara ayrılır (çekirdek sesle hareket eder)", async () => {
  const { PANEL_HTML: page } = await import("../src/panel_page.js");
  const src = /function voiceEnvelope\(buf\) \{[\s\S]*?\n  \}\n/.exec(page)[0];
  const voiceEnvelope = new Function(`${src}; return voiceEnvelope;`)();
  const r = 22050;
  const tone = (hz, sec = 0.2, amp = 0.5) => Float32Array.from({ length: r * sec }, (_, i) => amp * Math.sin(2 * Math.PI * hz * i / r));
  const buf = (d) => ({ sampleRate: r, getChannelData: () => d });
  // 0,2 sn pes (150 Hz), 0,2 sn orta (800 Hz), 0,2 sn tiz (5 kHz), 0,2 sn sessizlik
  const env = voiceEnvelope(buf(Float32Array.from([...tone(150), ...tone(800), ...tone(5000), ...new Float32Array(r * 0.2)])));
  assert.equal(env.length, 40, "20 ms'lik dilimler");
  const top = (o) => o.indexOf(Math.max(...o));
  assert.equal(top(env[5]), 0, "pes");
  assert.equal(top(env[15]), 1, "orta");
  assert.equal(top(env[25]), 2, "tiz");
  assert.ok(env[35].every((v) => v < 0.01), "sessizlik");
  assert.ok(env.every((o) => o.every((v) => v >= 0 && v <= 1)), "0..1");
  assert.match(page, /voiceTrack\(mp3\);\n\s*var p = player\.play\(\)/, "Google sesi çalarken bantlar çekirdeğe gider");
  assert.match(page, /me\.src\.connect\(me\.an\); voiceFeed\(me\)/, "mikrofon sesi çekirdeğe gider");
});
