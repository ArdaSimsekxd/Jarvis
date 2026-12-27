import { PARTICLE_PAGES } from "../src/parcacik.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import {
  announcementCards, buildPanel, cmdPanel, dayFlow, greeting, handlePanel, homeworkItems, isWav, lessonDays, mailList, mailOf, MAX_PANEL_AUDIO, menuItems, MUTE_KEY, PANEL_KEY, panelGrades, senderKey, subjectKey, upcomingItems, WAKE_KEY,
  dropHints,
} from "../src/panel.js";
import { PANEL_HTML, PANEL_VERSION } from "../src/panel_page.js";
import { parseSchedule, trToMs } from "../src/logic.js";
import { cmdCikis } from "../src/cikis.js";

const NOW = trToMs(2026, 11, 22, 1, 40);   // Pazar gecesi
const H = 3600e3;

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return {
    values,
    async get(k) { return values.get(k) ?? null; },
    async put(k, v) { values.set(k, v); },
    async delete(k) { values.delete(k); },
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

function runPage({ stored = null, fetch, extra = {}, profileMenu = null }) {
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
  const timers = [], docOn = [];
  // Sayfanın zamanlayıcıları sahte; tek gerçek bekleme sahte fetch zinciri. Süren istekler (gövde okuması dahil) sayılır,
  // idle() hepsi bitip bir tur boyunca yenisi başlamayınca döner: sabit süre beklemek yükte kararsızdı.
  let busy = 0;
  const track = (p) => { busy += 1; return Promise.resolve(p).finally(() => { busy -= 1; }); };
  const BODY = new Set(["json", "text", "arrayBuffer", "blob"]);
  const tracked = (...args) => track(fetch(...args)).then((r) => (r && typeof r.json === "function"
    ? new Proxy(r, { get: (t, k) => { const v = t[k]; return BODY.has(k) ? (...x) => track(v.apply(t, x)) : typeof v === "function" ? v.bind(t) : v; } })
    : r));
  const turn = () => new Promise((r) => setImmediate(r));
  const idle = async (ms = 2000) => {
    for (const end = Date.now() + ms; Date.now() < end;) {
      await turn();
      if (busy === 0) { await turn(); if (busy === 0) return; }
    }
    throw new Error(`sayfa ${ms} ms içinde boşa çıkmadı (${busy} istek sürüyor)`);
  };
  const sandbox = {
    document: new Proxy({
      getElementById: el, body: el("body"), hidden: false, title: "Jarvis",
      querySelectorAll: q => profileMenu && q === "[data-go]" ? [profileMenu] : [], addEventListener: (t, fn) => docOn.push([t, fn]),
    }, { get: (t, k) => (k in t ? t[k] : anything) }),
    localStorage: storage(store), sessionStorage: storage(new Map()),
    location: { hash: "", search: "", protocol: "https:", host: "jarvis.x.workers.dev", reload() {} },
    history: { replaceState() {}, pushState() {} },
    navigator: anything, DOMParser: anything, requestAnimationFrame: () => 0,
    fetch: tracked,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {}, setInterval: () => 0, clearInterval() {}, addEventListener() {},
    Intl, Date, Math, JSON, Promise, console, Array, Object, String, Number, RegExp, Error, encodeURIComponent,
    ...extra,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(PANEL_HTML)[1], sandbox);
  return { el, store, timers, docOn, doc: sandbox.document, idle };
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
  await page.idle();
  assert.ok(page.el("gate").classList.contains("hidden"), "kod kutusu çıkmaz");
  assert.ok(!page.el("app").classList.contains("hidden"), "panel açılır");
  assert.equal(page.store.get("jarvis-panel-key"), "dogru-anahtar", "anahtar yeniden kaydedilir");
});

test("panel sayfası parçalardan bozulmadan birleşir", () => {
  // panel_page.js parçaları ${...} ile ekler; eksik ya da yanlış adla içe alınan bir parça satırda "undefined" bırakır
  assert.ok(!PANEL_HTML.includes("${"), "çözülmemiş ${ kalmaz");
  const bad = PANEL_HTML.split("\n").filter((l) => /^\s*(undefined|null|\[object Object\])\s*$/.test(l));
  assert.deepEqual(bad, []);
  for (const tag of ["<style>", "</style>", "<body ", "<script>", "</script>", "</body>", "</html>"]) {
    assert.equal(PANEL_HTML.split(tag).length, 2, tag + " bir kez");
  }
  assert.ok(PANEL_HTML.indexOf("</style>") < PANEL_HTML.indexOf("<body ") && PANEL_HTML.indexOf("<script>") < PANEL_HTML.lastIndexOf("})();"));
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
  const src = { ...SRC, voice: async () => { ran.push("voice"); return { text: "x", replies: [] }; }, transcribe: async (bytes) => { heard.push(bytes.length); return { text: "yarın derslerim ne" }; } };
  const only = (s, body = wavBytes()) => handlePanel(new Request("https://j.example/panel/voice?yazi=1", {
    method: "POST", headers: { Authorization: "Bearer dogru-anahtar", "Content-Type": "audio/wav" }, body,
  }), ctx, s);
  assert.deepEqual(await (await only(src)).json(), { text: "yarın derslerim ne" });
  assert.deepEqual(ran, [], "sohbet çalışmadı");
  assert.equal(heard.length, 1);
  assert.match((await (await only({ ...src, transcribe: async () => ({ text: "" }) })).json()).error, /bir şey duyamadım/);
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
  const refresh = async () => { page.el("refresh").listeners.click.forEach((fn) => fn({})); await page.idle(); };
  await page.idle();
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
function voicePage(answers, { clock = Date.now, chatAnswers = [], tts = null, ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" } = {}) {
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
    extra: { performance: { now: clock }, speechSynthesis, SpeechSynthesisUtterance: Utter, AudioContext, navigator, Blob, Float32Array, Int16Array, DataView, ArrayBuffer, ...media },
    fetch: async (url, opts) => {
      if (url.startsWith("/panel/voice")) { urls.push(url); sent.push(opts.body); const next = answers.shift(); if (next instanceof Error) throw next; if (next instanceof Promise) return next; return new Response(JSON.stringify(next)); }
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
    runTimer(300);
    await settle();
  };
  return { page, spoken, utters, contexts, streams, sent, urls, chats, players, fire, feed, sentence, runTimer, dictate, cancels: () => cancels };
}

test("panel: mikrofona dokun, konuş, yeniden dokun: söylenen yazma çubuğuna yazılır, kendiliğinden gönderilmez", async () => {
  const v = voicePage([
    { text: "yarın derslerim ne" },
    { text: "ve sınavım var mı", heard: "ve sınavın var mı" },
    { text: "", error: "Ses kaydında bir şey duyamadım." },
  ], { chatAnswers: [{ replies: ["📚 <b>Yarın</b> 2 ders"], say: "Yarın 2 ders. İlki 08:00'de." }] });
  await settle();
  const input = v.page.el("chatInput");
  input.value = "";
  assert.equal(v.page.el("voicePick").textContent, "Ses: Yelda (Gelişmiş)");
  await v.dictate();
  assert.deepEqual(v.urls, ["/panel/voice?yazi=1&son=1"], "yalnızca yazıya çevrilir");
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
  assert.match(v.page.el("micState").textContent, /Duyduğum: "ve sınavın var mı" Düzelttim/);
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
  await v.page.idle();
  assert.equal(v.page.el("voicePick").textContent, "Ses: Algieba (Google)", "Google sesi varsayılan");
  const player = v.players[0];
  // Konuşma modu: Jarvis'e dokununca ses öğesi bir sessizlikle açılır (iPhone), cevap Google sesiyle çalınır
  v.fire("core", "click");
  await v.page.idle();
  assert.equal(player.played[0], "blob:sessizlik");
  v.sentence();
  await v.page.idle();
  assert.deepEqual(v.urls, ["/panel/voice?ses=Algieba"], "seçili ses Jarvis'e söylenir");
  assert.deepEqual(said, [{ text: "Yarın 2 ders.", voice: "Algieba" }], "ses yanıtta gelmediyse ayrıca istenir");
  assert.equal(player.played.at(-1), "data:audio/mpeg;base64,TVAz");
  assert.equal(v.spoken.length, 0, "telefonun sesi susar");
  assert.ok(v.page.el("body").classList.contains("j-talk"));
  player.onended();
  v.runTimer(250);
  await v.page.idle();
  assert.equal(v.streams.length, 2, "çalma bitince yeniden dinler");
  // Google sesi gelmezse telefonun sesi okur
  broken = true;
  v.sentence();
  await v.page.idle();
  assert.deepEqual(v.spoken.map((x) => x.text), ["Şu an 3 derece."]);
  v.utters.at(-1).onend();
  v.fire("mic", "pointerdown");
  assert.ok(!v.page.el("body").classList.contains("talking"));
  // Ses düğmesi: sıradaki Google sesine geçer ve onunla bir örnek okur
  broken = false;
  v.fire("voicePick", "click");
  await v.page.idle();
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
  v.feed(0.001);
  assert.match(v.page.el("micState").textContent, /Konuşma modu: dinliyorum/);
  v.sentence();
  await settle();
  assert.equal(v.sent.length, 1, "sessizlikte kendiliğinden gönderdi");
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
  v.feed(0.001);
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
  assert.equal([...page.matchAll(/class="cell[^"]* rt"/g)].length, 5, "sağ sütunda 5 gösterge (Notlar dahil)");
  const park = page.slice(page.indexOf("function park("), page.indexOf("function park(") + 2500);
  assert.match(park, /if \(!was\) Array\.prototype\.forEach\.call\(quickBits\(\), function \(x\) \{ core\.unmake\(/, "hızlı işlemler Jarvis kayınca parçacıklara dağılır");
  assert.match(park, /else if \(!side\) setTimeout\([\s\S]*?quickBits\(\), function \(x\) \{ core\.make\(/, "Jarvis ortaya dönünce hızlı işlemler parçacıklarla toplanır");
  assert.match(wideCss, /body\[data-side\] #welcomeCard, body\[data-side\] \.quickActions \{ visibility: hidden; filter: opacity\(0\);/);
  const morph = page.slice(page.indexOf("function morph("), page.indexOf("function surface("));
  assert.match(morph, /if \(wide\(\)\) \{[\s\S]*?core\.unmake\(old\)[\s\S]*?core\.make\(r, [\s\S]*?return;\s*\}/, "geniş ekranda çerçeve göstergeden uçmaz, yerinde kurulur");
  const place = page.slice(page.indexOf("function place("), page.indexOf("function go("));
  assert.match(place, /classList\.contains\("rt"\) \? "r" : "l"/);
  assert.match(place, /core\.move\(a, c\.getBoundingClientRect\(\)\)/, "Jarvis'in yeri parçacıklarıyla değişir");
  const fpos = page.slice(page.indexOf("function fpos("), page.indexOf("function drawFlight("));
  assert.match(fpos, /s = Math\.sin\(Math\.PI \* e\), to = off \* \(1 - 0\.6 \* s\)/, "Jarvis yuvarlak kaymaz: parçacıklar yolda bir akışa toplanır");
  assert.match(fpos, /fDe\[i\] = now \+ \(1 - p\) \* 110 \+ Math\.random\(\) \* 200;/, "parçacıklar dağınık kalkar, yapı hedefte inenlerle kurulur");
  assert.doesNotMatch(page, /function hex(?:Path)?\(/, "eski köşeli çekirdek kullanılmaz");
  assert.match(page, /drawOrb\(bg, fGrad, ga\[GLOBE\]\)/, "geçişte de küre çizilir");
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

test("gün akışı Türkiye gününü, iç içe saatleri ve arka arkaya dersleri ayırır", () => {
  const start = trToMs(2026, 11, 22);
  const rows = dayFlow([
    { startMs: start + 14*H, endMs: start + 15*H, code: "EE4005" },
    { startMs: start + 15*H, endMs: start + 16*H, code: "EE4006" },
  ], [{ startMs: start + 13*H, endMs: start + 14.5*H, ref: "private" }],
  [{ at: start, text: "Bugün" }, { at: start - 1, text: "Dün" }],
  [{ due: start + 24*H, name: "Yarın" }, { due: start + 15.5*H, name: "Rapor" }], NOW);
  assert.deepEqual(rows.map(x => x.title), ["Bugün", "Fitness", "EE4005", "EE4006", "Rapor"]);
  assert.deepEqual(rows.filter(x => x.conflict).map(x => x.title), ["Fitness", "EE4005"]);
  assert.ok(!JSON.stringify(rows).includes("private"));
  assert.deepEqual(dayFlow([], [], [], [], NOW), []);
});

test("gün akışı ders listesine geri döner ve görünüm değişimi istek yapmaz", async () => {
  const { ctx } = panelCtx();
  const data = await buildPanel(ctx, SRC);
  assert.ok(data.dayFlow.some(x => x.title === "Not"));
  assert.ok(data.dayFlow.some(x => x.title === "Ödev"));
  let calls = 0;
  const { el } = runPage({ stored: "test", fetch: async () => { calls++; return Response.json(data); } });
  await settle();
  const before = calls;
  el("dayFlow").hidden = true;
  el("flowToggle").onclick();
  assert.equal(el("dayFlow").hidden, false);
  assert.equal(el("lessons").hidden, true);
  el("flowToggle").onclick();
  assert.equal(el("dayFlow").hidden, true);
  assert.equal(el("lessons").hidden, false);
  assert.equal(calls, before);
});

test("eksik Canvas verisinde erişilen dersler gösterilir, sonuç önbelleğe girmez", async () => {
  const { ctx, store } = panelCtx();
  const part = await buildPanel(ctx, { ...SRC, canvas: async () => ({ ...await SRC.canvas(), missing: 1 }) });
  assert.equal(part.canvas, false);
  assert.equal(part.homework[0].name, "Ödev");
  assert.equal(store.has("canvas"), false);
  assert.equal((await buildPanel(ctx, SRC)).canvas, true);
  assert.equal(store.has("canvas"), true);
});

test("panel: mikrofon konuşurken kelime kelime önizler, geciken sonuç taslağı değiştirmez", async () => {
  const node = { connect() {}, disconnect() {} };
  const calls = [];
  let late;
  class AudioContext {
    sampleRate = 16000;
    createMediaStreamSource() { return node; }
    createScriptProcessor() { return node; }
    close() {}
  }
  let now = Date.now();
  const page = runPage({
    stored: "dogru-anahtar",
    extra: { AbortController, Blob, AudioContext, Date: class extends Date { static now() { return now; } },
      navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } } },
    fetch: async (url, opts) => {
      if (!url.startsWith("/panel/voice")) return Response.json({});
      calls.push([url, opts]);
      if (calls.length === 2) return new Promise(resolve => { late = resolve; });
      return Response.json({ text: calls.length === 1 ? "bugün ders" : "Bugün ders var mı?" });
    }
  });
  const tap = () => page.el("mic").listeners.pointerdown[0]({ preventDefault() {} });
  const speak = (v) => node.onaudioprocess({ inputBuffer: { duration: 1.3, getChannelData: () => new Float32Array(20800).fill(v) } });
  const preview = page.el("micPreview"), input = page.el("chatInput");
  input.value = "Taslak";
  tap();
  await settle();
  speak(0);
  await settle();
  assert.equal(calls.length, 0);
  speak(0.1);
  await settle();
  assert.equal(preview.textContent, "bugün");
  page.timers.find(t => t.ms === 95).fn();
  assert.equal(preview.textContent, "bugün ders");
  assert.equal(input.value, "Taslak");
  speak(0.2);
  await settle();
  speak(0.3);
  await settle();
  assert.equal(calls.length, 2);
  now += 5000;
  tap();
  page.timers.find(t => t.ms === 300).fn();
  await settle();
  assert.equal(calls[1][1].signal.aborted, true);
  late(Response.json({ text: "yanlış" }));
  await settle();
  assert.equal(preview.textContent, "");
  assert.equal(input.value, "Taslak Bugün ders var mı?");
  assert.deepEqual(calls.map(([url]) => url), ["/panel/voice?yazi=1", "/panel/voice?yazi=1", "/panel/voice?yazi=1&son=1"]);
});

test("konuşma: temiz sessizlikte 9 ses parçasında bitirir, sondaki sessizliği kısaltır", async () => {
  const v = voicePage([{ text: "Merhaba", replies: ["Selam"], say: "Selam" }]);
  v.fire("core", "click");
  await settle();
  v.feed(0.001, 3);
  v.feed(0.2, 4);
  v.feed(0.001, 8);
  assert.equal(v.streams[0].stopped, false);
  v.feed(0.001);
  assert.equal(v.streams[0].stopped, true);
  await settle();
  assert.equal(v.sent.length, 1);
  // 48 kHz -> 16 kHz. Baştaki 3, konuşma boyunca 4 ve sonda 3 parça kalır.
  assert.equal(v.sent[0].size, 44 + 2 * Math.floor(10 * 4096 / 3));
  const pcm = new Int16Array(await v.sent[0].arrayBuffer(), 44);
  assert.ok(pcm[Math.floor(7 * 4096 / 3) - 1] > 6000, "son hece korunur");
});

test("konuşma: belirgin duraksamada ve ortam gürültüsünde bir saniye bekler", async () => {
  for (const pause of [false, true]) {
    const v = voicePage([{ text: "Yarın ders var mı", replies: ["Evet"], say: "Evet" }]);
    v.fire("core", "click");
    await settle();
    v.feed(0.001, 3);
    v.feed(0.2, 4);
    if (pause) {
      v.feed(0.001, 7);
      v.feed(0.2, 4);
    }
    const volume = pause ? 0.001 : 0.009;
    v.feed(volume, 11);
    assert.equal(v.streams[0].stopped, false);
    v.feed(volume);
    await settle();
    assert.equal(v.sent.length, 1);
    if (!pause) assert.equal(v.sent[0].size, 44 + 2 * Math.floor(19 * 4096 / 3));
  }
});

test("konuşma: mikrofon açılırken çıkan patlama söz sayılmaz, hemen başlayan söz kaçmaz", async () => {
  const start = async () => {
    const v = voicePage([{ text: "saat kaç", replies: ["3"], say: "3" }]);
    v.fire("core", "click");
    await settle();
    return v;
  };
  const v = await start();
  v.feed(0.05, 4); v.feed(0.001, 25);   // patlama + 2 saniye bekleme
  await settle();
  assert.equal(v.sent.length, 0, "söz başlamadan boş kayıt gitmez");
  assert.equal(v.streams[0].stopped, false);
  v.sentence();
  await settle();
  assert.equal(v.sent.length, 1);
  // Kayıt sözle başlıyor: en sessiz an da söz olduğundan eşik ancak sessizlikte iner
  const w = await start();
  w.feed(0.02, 12);
  w.feed(0.001, 8);
  await settle();
  assert.equal(w.sent.length, 0, "sözün kendisi sessizlik sayılmaz");
  w.feed(0.001, 6);
  await settle();
  assert.equal(w.sent.length, 1, "8 saniye beklenmeden gider");
});

test("konuşma: boş kayıtta bir kez daha dinler, art arda ikincide kapanır", async () => {
  const bos = { text: "", replies: ["Ses kaydında bir şey duyamadım."], bos: true };
  const v = voicePage([bos, { text: "saat kaç", replies: ["3"], say: "3" }, bos, bos]);
  const talking = () => v.page.el("body").classList.contains("talking");
  const again = async () => { v.runTimer(250); await settle(); };
  v.fire("core", "click");
  await settle();
  v.sentence(); await settle();
  assert.ok(talking(), "ilk boş kayıtta kapanmaz");
  await again();
  v.feed(0.001);
  assert.match(v.page.el("micState").textContent, /Yeniden söyler misin/);
  v.sentence(); await settle();
  v.utters.at(-1).onend(); await again();
  v.sentence(); await settle();
  assert.ok(talking(), "anlaşılan söz sayacı sıfırlar");
  await again();
  v.sentence(); await settle();
  assert.ok(!talking());
  assert.match(v.page.el("micState").textContent, /konuşmayı kapattım/);
});

test("konuşma kaydı: kısık ses yükseltilir, yüksek ses ve uyandırma örneği değişmez", async () => {
  const { PANEL_JS_UYANDIRMA } = await import("../src/panel_kod_uyandirma.js");
  const cut = (n) => { const s = PANEL_JS_UYANDIRMA.replace(/\r/g, ""), a = s.indexOf(`  function ${n}(`); return s.slice(a, s.indexOf("\n  }\n", a) + 4); };
  const wav = new Function(`${cut("gain")}\n${cut("wav")}\nreturn wav;`)();
  const peak = async (a, boost) => Math.max(...new Int16Array(await wav([Float32Array.from({ length: 16000 }, (_, i) => a * Math.sin(i / 5))], 16000, boost).slice(44).arrayBuffer())) / 32767;
  const near = (x, y) => assert.ok(Math.abs(x - y) < 0.02, `${x} ≈ ${y}`);
  near(await peak(0.05, true), 0.5);
  near(await peak(0.01, true), 0.2);   // en çok 20 kat
  near(await peak(0.8, true), 0.8);
  near(await peak(0.05), 0.05);
});

test("seslendirme ve geçmiş yazımı birlikte başlar, geçmiş hatası sesi kaybettirmez", async () => {
  const { ctx } = panelCtx();
  const started = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  ctx.tts = async () => { started.push("ses"); await gate; return "TVAz"; };
  const src = {
    voice: async () => ({ text: "Selam", replies: ["Merhaba"], say: "Merhaba" }),
    logVoice: async () => { started.push("kayıt"); await gate; throw new Error("KV"); },
  };
  const result = handlePanel(new Request("https://j.example/panel/voice?ses=Kore", {
    method: "POST", headers: { Authorization: "Bearer dogru-anahtar" }, body: wavBytes(),
  }), ctx, src);
  await settle();
  assert.deepEqual(started.sort(), ["kayıt", "ses"]);
  release();
  assert.equal((await (await result).json()).audio, "TVAz");
});

test("hafıza ekranı giriş ister, özel günlüğü döndürmez ve yalnız seçilen bilgiyi değiştirir", async () => {
  const { ctx } = panelCtx();
  const key = "dogru-anahtar", path = "/panel/profile";
  const api = body => handlePanel(req(path, { key, method: body ? "POST" : "GET", body }), ctx, SRC);
  const log = [{ u: "özel konuşma", a: "özel cevap" }];
  await ctx.kv.put("ai:tanima", JSON.stringify({ fixed: ["Proje · Jarvis = aktif"], text: "- <İlk>\n- Son", log }));
  for (const method of ["GET", "POST"]) {
    assert.equal((await handlePanel(req(path, { method }), ctx, SRC)).status, 401);
  }
  const r = await api();
  assert.match(r.headers.get("Cache-Control"), /no-store/);
  const before = await r.json();
  assert.deepEqual(before.learned, ["<İlk>", "Son"]);
  assert.deepEqual(Object.keys(before).sort(), ["fixed", "learned", "limit", "maxLine", "revision"]);
  const edit = await (await api({ revision: before.revision, action: "edit", index: 1, value: "Kısa cevap" })).json();
  assert.deepEqual(edit.fixed, ["Proje · Jarvis = aktif", "Kısa cevap"]);
  assert.deepEqual(edit.learned, ["Son"]);
  assert.equal((await api({ revision: before.revision, action: "remove", index: 1 })).status, 409);
  const fresh = await (await api({ revision: edit.revision, action: "remove", index: 0 })).json();
  assert.deepEqual(fresh.fixed, ["Kısa cevap"]);
  assert.deepEqual(fresh.learned, ["Son"]);
  const added = await (await api({ revision: fresh.revision, action: "add", value: "  Yeni   proje " })).json();
  assert.deepEqual(added.fixed, ["Kısa cevap", "Yeni proje"]);
  assert.deepEqual(JSON.parse(await ctx.kv.get("ai:tanima")).log, log);
});

test("hafıza ekranında geçersiz istekler ve bozuk profil kayıtları değiştirmez", async () => {
  const { ctx } = panelCtx();
  const api = body => handlePanel(req("/panel/profile", { key: "dogru-anahtar", method: body ? "POST" : "GET", body }), ctx, SRC);
  const { revision } = await (await api()).json();
  for (const change of [{ action: "sil" }, { action: "remove", index: -1 }, { action: "edit", index: 0, value: "x" },
    { action: "add", value: " " }, { action: "add", value: "x".repeat(141) }, { action: "add", value: "Proje · Jarvis =" }]) {
    assert.equal((await api({ revision, ...change })).status, 400);
  }
  assert.equal(await ctx.kv.get("ai:tanima"), null);
  await ctx.kv.put("ai:tanima", "bozuk");
  assert.equal((await api()).status, 503);
  assert.equal((await api({ action: "add", revision, value: "Test" })).status, 503);
  assert.equal(await ctx.kv.get("ai:tanima"), "bozuk");
});

test("hafıza menüsü açılınca okur, silmeyi onaylatır, vazgeçince yazmaz", async () => {
  const { ctx } = panelCtx();
  await ctx.kv.put("ai:tanima", JSON.stringify({ text: "- <İlk>" }));
  const calls = [], menu = { getAttribute: () => "s-profile", addEventListener: (_, fn) => { menu.open = fn; } };
  const page = runPage({ stored: "dogru-anahtar", profileMenu: menu, fetch: async (url, opts) => {
    if (url === "/panel/profile") calls.push(opts.method || "GET");
    return handlePanel(new Request("https://example.org" + url, opts), ctx, SRC);
  } });
  await page.idle();
  assert.deepEqual(calls, []);
  const buttons = new Map();
  let submit;
  page.doc.createElement = tag => ({
    appendChild() {}, setAttribute() {}, focus() {},
    addEventListener(event, fn) {
      if (event === "click") buttons.set(this.textContent, fn);
      if (event === "submit") submit = () => fn({ preventDefault() {} });
    },
  });
  page.el("profileRows").querySelectorAll = () => [];
  menu.open();
  await page.idle();
  assert.deepEqual(calls, ["GET"]);
  buttons.get("Sil")();
  buttons.get("Vazgeç")();
  assert.deepEqual(calls, ["GET"]);
  buttons.get("Sil")();
  submit();
  await page.idle();
  assert.deepEqual(calls, ["GET", "POST"]);
  assert.equal(JSON.parse(await ctx.kv.get("ai:tanima")).text, "");
  assert.equal(page.el("profileStatus").textContent, "Bilgi silindi.");
});

test("Şimdi ne yapayım düğmesi taslağı değiştirmeden sohbete tek soru gönderir", async () => {
  const v = voicePage([], { chatAnswers: [{ replies: ["Önce rapora bak."] }] });
  await settle();
  const input = v.page.el("chatInput");
  input.value = "Yarım kalan mesajım";
  v.page.el("guideNow").disabled = false;
  v.fire("guideNow", "click");
  v.fire("guideNow", "click");
  await settle();
  assert.deepEqual(v.chats, [{ text: "Şimdi ne yapayım?" }]);
  assert.equal(input.value, "Yarım kalan mesajım");
  assert.equal(v.page.el("guideNow").disabled, false);
});

test("karşılama için giriş gerekir, gövdeden PC komutu verilemez", async () => {
  const { ctx, sent } = panelCtx();
  const post = key => handlePanel(req("/panel/welcome", { method: "POST", key, body: { is: "uyku" } }), ctx, SRC);
  assert.equal((await post()).status, 401);
  assert.equal(sent.length, 0);
  assert.deepEqual(await (await post("dogru-anahtar")).json(), { show: false });
  assert.deepEqual(sent, [["welcome", undefined]]);
});

test("karşılama isteğe bağlıdır, açık işi ve programı gösterir, kapatılabilir", async () => {
  const { ctx } = panelCtx();
  const data = await buildPanel(ctx, SRC);
  const now = Date.now();
  data.pc.welcome = true;
  data.aklimda = [{ text: "İlk" }, { text: "<Son iş>" }];
  data.dayFlow = [{ at: now - H, title: "Geçti" }, { at: now - H, end: now + H, title: "Ders" },
    { at: now + 2 * H, title: "Fitness" }];
  let claims = 0;
  const page = runPage({ stored: "dogru-anahtar", fetch: async url => {
    if (url === "/panel/welcome") return Response.json({ show: ++claims === 1 });
    return Response.json(url === "/panel/api" ? data : {});
  } });
  const tap = id => page.el(id).listeners.click[0]();
  await settle();
  assert.equal(claims, 0);
  page.doc.hidden = true;
  tap("welcomeToggle");
  await settle();
  assert.equal(claims, 0);
  page.doc.hidden = false;
  tap("refresh");
  await settle();
  assert.equal(claims, 1);
  assert.equal(page.store.get("jarvis-pc-welcome"), "1");
  assert.equal(page.el("welcomeTask").textContent, "Aklımda · <Son iş>");
  assert.match(page.el("welcomeEvent").textContent, /Şu an.*Ders[^]*Sırada.*Fitness/);
  assert.ok(!page.el("welcomeCard").classList.contains("hidden"));
  tap("welcomeClose");
  assert.ok(page.el("welcomeCard").classList.contains("hidden"));
  assert.equal(page.el("welcomeTask").textContent, "");
  tap("welcomeToggle");
  assert.equal(page.store.get("jarvis-pc-welcome"), "0");
});

test("kaldığım yer: düzenleme sırasında gelen yeni adım taslağı ezmez, eski kayıtla kaydetme reddedilir", async () => {
  const { ctx } = panelCtx();
  const data = await buildPanel(ctx, SRC);
  data.resume = { id: "eski", text: "Önceki iş" };
  const changes = [];
  const page = runPage({ stored: "dogru-anahtar", fetch: async (url, options) => {
    if (url === "/panel/resume") {
      const body = JSON.parse(options.body);
      changes.push(body);
      if (body.expected !== data.resume.id) return Response.json({ conflict: true, item: data.resume }, { status: 409 });
      data.resume = body.action === "done" ? null : { id: "guncel", text: body.text };
      return Response.json({ item: data.resume });
    }
    return Response.json(url === "/panel/api" ? data : {});
  } });
  const fire = (id, event = "click") => page.el(id).listeners[event][0]({ preventDefault() {} });
  await settle();
  fire("resumeEdit");
  const input = page.el("resumeInput");
  assert.equal(input.value, "Önceki iş");
  input.value = "Taslağım";
  data.resume = { id: "yeni", text: "Telefondan" };
  fire("refresh");
  await settle();
  assert.equal(input.value, "Taslağım");
  fire("resumeForm", "submit");
  await settle();
  assert.equal(changes[0].expected, "eski");
  assert.match(page.el("resumeState").textContent, /başka bir cihazda/);
  assert.equal(page.el("resumeText").textContent, "Telefondan");
  fire("resumeForm", "submit");
  await settle();
  assert.equal(page.el("resumeText").textContent, "Taslağım");
  fire("resumeDone");
  await settle();
  assert.equal(changes[2].expected, "guncel");
  assert.equal(data.resume, null);
  assert.ok(page.el("resumeDone").classList.contains("hidden"));
});

test("bugün önerme sırasında karşılama kartı istenmez", async () => {
  const { ctx, sent } = panelCtx();
  const { muteToday } = await import("../src/rehber.js");
  await muteToday(ctx);
  const response = await handlePanel(req("/panel/welcome", { method: "POST", key: "dogru-anahtar", body: {} }), ctx, SRC);
  assert.deepEqual(await response.json(), { show: false });
  assert.deepEqual(sent, []);
});

for (const phone of [false, true]) {
  test("ses süresi simülasyonu · beş tur, tekrar eden olay ve temizleme · " + (phone ? "iPhone" : "Windows"), async () => {
    let now = 0;
    const v = voicePage(Array(5).fill({ text: "gizli metin", say: "özel yanıt", replies: ["cevap"], audio: "TVAz" }), {
      ua: phone ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" : "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      tts: phone ? async () => "TVAz" : null, clock: () => now,
    });
    await settle();
    v.fire("voiceMeasure", "click");
    v.fire("core", "click");
    await settle();
    for (const latency of [1200, 950, 1400, 1000, 1100]) {
      v.feed(0.001, 3);
      v.feed(0.2, 4);
      now += 500;
      v.feed(0.001, 6);
      v.feed(0.2, 4);
      v.feed(0.001, 14);
      await settle();
      now += latency;
      if (phone) {
        const player = v.players[0];
        player.onplaying();
        player.onplaying();
        player.onended();
        v.runTimer(250);
      } else {
        const u = v.utters.at(-1);
        u.onstart();
        u.onstart();
        u.onend();
      }
      await settle();
    }
    const stats = v.page.el("voiceStats");
    assert.equal(stats.textContent, "5/5 · 1200 · 950 · 1400 · 1000 · 1100 ms · Ortanca 1100 ms");
    assert.equal(v.sent.length, 5);
    assert.equal([...v.page.store.keys()].some(k => /voiceMeasure|voiceStats/.test(k)), false);
    v.fire("voiceMeasure", "click");
    assert.equal(stats.textContent, "");
    assert.equal(stats.hidden, true);
  });
}

test("sesli istek ağ hatasından sonra yinelenmez, tekrar konuşulabilir ve eski ölçüm sayılmaz", async () => {
  const v = voicePage([new Error("offline"), { text: "yeni", say: "cevap" }]);
  await settle();
  v.fire("voiceMeasure", "click");
  v.fire("core", "click");
  await settle();
  v.sentence();
  await settle();
  assert.equal(v.sent.length, 1);
  assert.ok(v.streams[0].stopped);
  assert.ok(!v.page.el("body").classList.contains("talking"));
  v.fire("core", "click");
  await settle();
  v.sentence();
  await settle();
  assert.equal(v.sent.length, 2);
  v.fire("voiceMeasure", "click");
  v.fire("voiceMeasure", "click");
  v.utters.at(-1).onstart();
  assert.doesNotMatch(v.page.el("voiceStats").textContent, /1\/5/);
});

test("askıda kalan ses isteği mikrofonu kilitlemez, geç cevap çalınmaz", async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const v = voicePage([pending, { text: "yeniden", say: "Yeni cevap" }]);
  await settle();
  v.fire("core", "click");
  await settle();
  v.sentence();
  await settle();
  v.runTimer(75000);
  await settle();
  assert.equal(v.sent.length, 1);
  assert.ok(!v.page.el("body").classList.contains("talking"));
  v.fire("core", "click");
  await settle();
  v.sentence();
  await settle();
  release(Response.json({ text: "eski", say: "Eski cevap" }));
  await settle();
  assert.deepEqual(v.spoken.map(x => x.text), ["Yeni cevap"]);
  assert.equal(v.sent.length, 2);
});

test("küre küçük ve büyük tuvalde canlı parçacıklarla çizilir, geçişten sonra geri gelir", () => {
  const start = PANEL_HTML.indexOf("var core = (function");
  const source = PANEL_HTML.slice(start, PANEL_HTML.indexOf("  })();", start) + 7);
  for (const width of [250, 620]) {
    let now = 0, curves = 0, particles = 0, queue = [], bands = null;
    const states = new Set();
    const host = { classList: { add() {}, contains: s => states.has(s) }, addEventListener() {} };
    const ctx = {
      save() {}, restore() {}, setTransform() {}, clearRect() {}, translate() {}, scale() {},
      createRadialGradient: () => ({ addColorStop() {} }), moveTo() {}, beginPath() {}, stroke() {}, fillRect() {}, fill() {},
      rect(x, y) { assert.ok(Number.isFinite(x + y)); particles++; },
      quadraticCurveTo(x, y, endX, endY) {
        assert.ok(Number.isFinite(x + y + endX + endY));
        assert.ok(Math.hypot(x - endX, y - endY) <= 33, "kopan parçacıklar uzun çizgiyle bağlanmaz");
        curves++;
      },
    };
    const canvas = { clientWidth: width, getContext: () => ctx };
    const doc = { body: host, createElement: () => ({}) };
    const core = vm.runInNewContext(source + "; core", {
      $: id => id.endsWith("Cv") ? canvas : host, wide: () => width > 400, mode: "panel", view: "chat",
      document: doc, window: { innerWidth: 1200, innerHeight: 850, performance: { now: () => now }, requestAnimationFrame: fn => queue.push(fn) },
      Math, Number, Date, Float32Array, Float64Array, Uint16Array, Uint8Array,
      micBands: () => bands, speechBands: () => null, speechLevel: () => 0,
    });
    function frame(dt) {
      now += dt;
      curves = particles = 0;
      queue.splice(0).forEach(fn => fn(now));
    }
    core.wake();
    for (let i = 0; i < 14; i++) frame(68);
    assert.ok(curves > 1500 && particles > 2000);
    states.add("j-listen");
    core.level(1);
    core.burst();
    frame(34);
    assert.ok(curves > 0);
    bands = [0.9, 0.7, 0.6];   // ses bantları: çizim sonlu kalır
    for (let i = 0; i < 6; i++) frame(34);
    assert.ok(curves > 0 && particles > 0);
    bands = null;
    const box = { left: 0, top: 0, width, height: width };
    const duration = core.move(box, { ...box, left: 600 });
    assert.ok(duration > 400);
    frame(50);
    assert.ok(curves > 0);
    frame(duration);
    assert.ok(curves > 1500);
    doc.hidden = true;
    frame(20);
    assert.equal(queue.length, 0);
  }
});

test("hızlı işlemler fitness ve ulaşım kartlarını mesaj göndermeden açar", async () => {
  const { ctx } = panelCtx();
  const posts = [];
  const page = runPage({
    stored: "dogru-anahtar",
    fetch: async (url, opts) => {
      if (["/panel/fitness", "/panel/bus", "/panel/chat"].includes(url) && opts?.method === "POST") {
        posts.push([url, JSON.parse(opts.body)]);
        return Response.json(url === "/panel/bus" ? { stops: [] } : { error: "Bağlantı yok" });
      }
      return handlePanel(new Request("https://jarvis.test" + url, opts), ctx, SRC);
    },
  });
  await settle();
  page.el("chatInput").value = "Yarım kalan mesajım";
  for (const [button, id] of [["fitnessNow","fitnessCard"], ["transportNow","busCard"]]) {
    const dialog = page.el(id);
    dialog.open = false;
    dialog.showModal = () => { dialog.open = true; };
    page.el(button).listeners.click[0]();
    assert.equal(dialog.open, true);
    await settle();
    dialog.open = false;
  }
  assert.deepEqual(posts, [["/panel/fitness", { action: "open" }], ["/panel/bus", { action: "saved" }]]);
  assert.equal(page.el("chatInput").value, "Yarım kalan mesajım");
});

test("pencere ilk karede gizli kalır, parçacıklarla açılır ve kapanınca maske temizlenir", () => {
  const start = PANEL_HTML.indexOf("var core = (function");
  const end = PANEL_HTML.indexOf("  })();", start) + 7;
  const queue = [], motion = {matches:false};
  let points = 0, mask, topLayer=false;
  const classes=new Set(), attrs=new Set();
  const host = {
    classList:{add(){},contains(){return false;}}, addEventListener(){},
    appendChild(n){n.parentNode=this;},
  };
  const box = {
    ...host, tagName:"DIALOG", isConnected:true, open:true,
    getBoundingClientRect:()=>({left:20,top:100,right:370,bottom:700,width:350,height:600}),
    classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)},
    style:{setProperty(k,v){assert.equal(k,"--formed");mask=v;},removeProperty(){mask=undefined;}},
  };
  const ctx = {
    setTransform(){}, clearRect(){},
    fillRect(x,y){assert.ok(Number.isFinite(x+y)); points++;},
  };
  const canvas = {
    parentNode:host, getContext:()=>ctx,
    setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k),hasAttribute:k=>attrs.has(k),
    showPopover(){topLayer=true;},hidePopover(){topLayer=false;},matches:()=>topLayer,
  };
  const env = {
    $:id=>id.endsWith("Cv") ? canvas : host, wide:()=>false, setTimeout(){},
    document:{body:host,createElement:()=>({}),querySelector:()=>box.open?box:null,querySelectorAll:()=>[box]},
    window:{innerWidth:390,innerHeight:844,matchMedia:()=>motion,requestAnimationFrame:fn=>queue.push(fn)},
  };
  vm.runInNewContext(PANEL_HTML.slice(start,end)+";"+PARTICLE_PAGES,env);
  const step = t=>queue.splice(0).forEach(fn=>fn(t));
  env.revealPanel(box);
  assert.ok(classes.has("assembling"));
  assert.match(PANEL_HTML,/dialog\.assembling[^}]*mask-image:var\(--formed,linear-gradient\(transparent,transparent\)\)/);
  assert.ok(topLayer);
  assert.equal(canvas.parentNode,host);
  assert.equal(queue.length,1);
  for(let t=0;t<=320;t+=40) step(t);
  assert.ok(points>100);
  assert.equal(mask,undefined,"parçacıklar gelirken pencere hâlâ tamamen gizli");
  for(let t=360;t<=640;t+=40) step(t);
  assert.match(mask,/radial-gradient/);
  const radius=()=>Number(mask.match(/transparent ([.0-9]+)%/)[1]);
  const half=radius();
  assert.ok(half>20 && half<50);
  env.revealPanel(box,true);
  step(680);
  assert.ok(radius()>half,"veri yüklenince dalga geri sarmaz");
  for(let t=720;t<=1320;t+=40) step(t);
  assert.equal(classes.size,0);
  assert.equal(mask,undefined);
  assert.equal(topLayer,false);
  assert.equal(attrs.size,0);
  assert.equal(queue.length,0);
  env.revealPanel(box);
  step(1360);
  box.open=false;
  step(1400);
  assert.equal(classes.size,0);
  assert.equal(topLayer,false);
  assert.equal(queue.length,0);
  box.open=true;
  motion.matches=true;
  env.revealPanel(box);
  assert.equal(queue.length,1,"Windows'ta animasyonlar kapalı olsa da (Chrome 'reduce' der) pencere parçacıklarla açılır");
  assert.doesNotMatch(PANEL_HTML,/prefers-reduced-motion/,"sayfa hareket azaltmayı bilerek yok sayar");
});

test("panel: bilgisayarda pencere açılınca Jarvis sağa geçer, kapanınca pencere dağılır ve Jarvis ortaya döner", () => {
  const watch = PANEL_HTML.slice(PANEL_HTML.indexOf("var dialogPark"), PANEL_HTML.indexOf("var dialogPark") + 1800);
  assert.match(watch, /if \(open && !dialogPark && !body\.hasAttribute\("data-side"\) && wide\(\)\) \{ dialogPark = true; park\("l"\); \}/);
  assert.match(watch, /else if \(!open && dialogPark\) \{ dialogPark = false; park\(""\); \}/);
  assert.match(watch, /core\.unmake\(dialogBox\.get\(d\)/, "kapanan pencere parçacıklara dağılır");
  assert.match(PANEL_HTML, /body\[data-side=l\] dialog:is\(#dayPanel, #busCard, #fitnessCard\) \{ right: var\(--sidew\); \}/, "pencere Jarvis'in sütununu örtmez");
});

async function browserPush({expired=false,changed=false,blocked=false,permission="granted",unauthorized=false,live=false,recover=false,brave=false}={}) {
  const calls=[], pub=new Uint8Array(65);
  pub[0]=4;
  const sub=name=>({
    options:{applicationServerKey:changed && name==="old" ? new Uint8Array(65).buffer : pub.buffer},
    unsubscribe:async()=>{calls.push("unsubscribe");return true;},
    toJSON:()=>({endpoint:name}),
  });
  const reg={
    pushManager:{
      getSubscription:async()=>blocked ? null : sub("old"),
      subscribe:async opts=>{
        calls.push("subscribe");
        assert.deepEqual([...opts.applicationServerKey],[...pub]);
        if (blocked && !(recover && calls.filter(x=>x==="subscribe").length===2)) throw new DOMException("unavailable","AbortError");
        return sub("new");
      },
    },
    showNotification:async(title,opts)=>calls.push(opts.tag || "local"),
  };
  const nodes={dayPanel:{open:true},notify:{addEventListener(_,cb){this.click=cb;}},pushReport:{},pushTestButton:{}};
  const Notification={permission,requestPermission:async()=>{calls.push("permission");return "granted";}};
  const env={
    sock:live ? {
      readyState:1,addEventListener(_,fn){this.fn=fn;},removeEventListener(){this.fn=null;},
      send(t){calls.push(t); this.fn({data:"notice-ready"});},
    }:null,
    window:{Notification,PushManager:{}},Notification,key:"test",atob,
    setTimeout:(fn,t)=>setTimeout(fn,t===900?1:t),clearTimeout,
    navigator:{brave:brave ? {} : undefined,serviceWorker:{register:async()=>({active:null}),get ready(){calls.push("ready");return Promise.resolve(reg);}}},
    $:id=>nodes[id],
    fetch:async(url,opts)=>{
      if(unauthorized) return new Response("",{status:401});
      if(url==="/panel/push-key") return Response.json({publicKey:Buffer.from(pub).toString("base64url")});
      const name=JSON.parse(opts.body).sub.endpoint;
      calls.push(name);
      return Response.json(expired && name==="old" ? {sent:false,expired:true} : {sent:true});
    },
  };
  const source=(a,b)=>PANEL_HTML.slice(PANEL_HTML.indexOf(a),PANEL_HTML.indexOf(b,PANEL_HTML.indexOf(a)));
  vm.runInNewContext(source("function b64ToBytes","var noticeLink")+source("async function registerPanelWorker","var swReady")+
    "var swReady=registerPanelWorker();"+source("function notifyState","// Kayıtlı anahtar"),env);
  await Promise.all([nodes.notify.click(),nodes.notify.click()]);
  assert.equal(nodes.pushTestButton.disabled,false);
  assert.ok(nodes.dayPanel.open);
  return {calls,text:nodes.pushReport.textContent,env};
}

test("izin açıkken servis etkinleşmesini bekler, çift tıklamada tek deneme yapar",async()=>{
  const result=await browserPush();
  assert.deepEqual(result.calls,["ready","old"]);
  assert.match(result.text,/bu cihazın bildirim servisine/);
});
test("süresi dolmuş veya anahtarı değişmiş kaydı bir kez yeniler",async()=>{
  assert.deepEqual((await browserPush({expired:true})).calls,["ready","old","unsubscribe","subscribe","new"]);
  assert.deepEqual((await browserPush({changed:true})).calls,["ready","unsubscribe","subscribe","new"]);
});
test("yerel test uzak başarı sayılmaz, izin ve oturum hataları ayrılır",async()=>{
  const result=await browserPush({blocked:true});
  assert.deepEqual(result.calls,["ready","subscribe","subscribe","local"]);
  assert.match(result.text,/AbortError.*Yerel test.*doğrulanamadı/);
  assert.match((await browserPush({permission:"denied"})).text,/izin ver/);
  assert.match((await browserPush({unauthorized:true})).text,/oturumu geçersiz/);
});

test("AbortError geçiciyse tekrar abone olur, kalıcıysa açık bağlantıyı sınar",async()=>{
  const ok=await browserPush({blocked:true,recover:true,live:true});
  assert.deepEqual(ok.calls,["ready","subscribe","subscribe","new"]);
  assert.equal(ok.env.liveNoticesEnabled(),false);
  const {env,calls,text}=await browserPush({blocked:true,live:true});
  assert.deepEqual(calls,["ready","subscribe","subscribe","notice-test","local"]);
  assert.match(text,/Canlı bildirimler açık/);
  assert.match(text,/Windows Ayarlar › Sistem › Bildirimler/,"tarayıcı gösterdim dese de Windows'ta kapalı olabilir");
  assert.doesNotMatch(text,/Brave/);
  assert.match((await browserPush({blocked:true,live:true,brave:true})).text,/brave:\/\/settings\/privacy/,"Brave'de push servisi açılmalı");
  assert.match((await browserPush({blocked:true,brave:true})).text,/AbortError\).*brave:\/\/settings/);
  const message={id:"123",title:"Jarvis",body:"Ders"};
  await env.displayLiveNotice(message);
  assert.equal(calls.at(-1),"jarvis-live-123");
  const count=calls.length;
  env.Notification.permission="denied";
  await env.displayLiveNotice(message);
  env.Notification.permission="granted";
  env.useLiveNotices(false);
  await env.displayLiveNotice(message);
  assert.equal(calls.length,count);
});

test("panel: pencere açıkken Jarvis kesilmez ve imleci duyar", async () => {
  const { GUN_STYLE } = await import("../src/gun_paneli.js");
  assert.doesNotMatch(GUN_STYLE, /@media\(min-width:1100px\) \{\s*\.hero \{[^}]*overflow/, "kaydırma kutusu Jarvis'in ışığını düz çizgiyle keserdi");
  assert.match(GUN_STYLE, /@media\(max-height:640px\) \{ \.hero \{ overflow-y:auto; \} \}/, "çok kısa ekranda tuşlar yine ulaşılır");
  assert.match(PANEL_HTML, /--core: clamp\(220px, min\(calc\(100vh - 390px\),/, "hızlı işlem tuşları için Jarvis küçülür");
  assert.match(PANEL_HTML, /if \(document\.querySelector\("dialog\[open\]"\)\) core\.feel\(ev\);/, "açık pencere sayfayı inert yapar, hareket Jarvis'e aktarılır");
  assert.match(PANEL_HTML, /feel: function \(ev\) \{\s*var r = host\.getBoundingClientRect\(\);[\s\S]*?pOn = false; return; \}\s*feel\(ev\);/);
});

test("panel: Notlar kutusu girilen notları ve ders ortalamasını gösterir", async () => {
  const courses = [{ id: 1, course_code: "EE452", enrollments: [{ computed_current_score: 87.456, computed_current_grade: "BA" }] }];
  const assignments = new Map([[1, [
    { name: "Lab 1", html_url: "https://canvas/lab1", points_possible: 100, submission: { score: 85, graded_at: "2026-11-10T09:00:00Z" } },
    { name: "Quiz", html_url: "javascript:alert(1)", submission: { grade: "B+", graded_at: "2026-11-12T09:00:00Z" } },
    { name: "Bekleyen", submission: {} },
  ]]]);
  const g = panelGrades(courses, assignments);
  assert.deepEqual(g.graded.map((x) => [x.name, x.shown, x.url]), [["Quiz", "B+", ""], ["Lab 1", "85/100", "https://canvas/lab1"]], "en yeni not önde, https olmayan bağlantı düşer");
  assert.deepEqual(g.totals, [{ course: "EE452", shown: "%87.46 (BA)" }]);
  const { ctx } = panelCtx();
  const data = await (await handlePanel(req("/panel/api", { key: "dogru-anahtar" }), ctx, { ...SRC, canvas: async () => ({ courses, assignments }) })).json();
  assert.equal(data.grades.graded[0].shown, "B+");
  assert.match(PANEL_HTML, /data-go="s-notlar"/);
  assert.match(PANEL_HTML, /<section class="panel" id="s-notlar">/);
});

test("panel: uyandırma modeli girişsiz verilmez", async () => {
  const { ctx } = panelCtx();
  await ctx.kv.put(WAKE_KEY, '{"w":[1]}');
  const res = await handlePanel(req("/panel/uyandirma"), ctx, SRC);
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: "yetkisiz" });
});

test("panel: uyandırma modeli yoksa 404", async () => {
  const { ctx } = panelCtx();
  const res = await handlePanel(req("/panel/uyandirma", { key: "dogru-anahtar" }), ctx, SRC);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: "yok" });
});

test("panel: uyandırma modeli KV'den gelir", async () => {
  const { ctx } = panelCtx();
  const model = '{"w":[1,2,3]}';
  await ctx.kv.put(WAKE_KEY, model);
  const res = await handlePanel(req("/panel/uyandirma", { key: "dogru-anahtar" }), ctx, SRC);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Content-Type"), "application/json");
  assert.equal(res.headers.get("Cache-Control"), "private, max-age=3600");
  assert.equal(await res.text(), model);
});

// ---------- uyandırma sözü: açılıp kapanan dinleyici (sahte mikrofon, sahte 16 kHz ses bağlamı) ----------

const WAKE_FIXTURE = JSON.parse(fs.readFileSync(new URL("./fixtures/uyandirma.json", import.meta.url), "utf8")).model;

async function wakePage({ model = WAKE_FIXTURE, hover = true, ctxState = "running", defer = false, reject = null, WebSocket } = {}) {
  const { ctx } = panelCtx();
  if (model) await ctx.kv.put(WAKE_KEY, JSON.stringify(model));
  const fetched = [], urls = [], media = [], contexts = [], streams = [], pending = [];
  class AudioContext {
    constructor(opts) { this.opts = opts; this.state = ctxState; this.nodes = []; this.resumed = 0; this.destination = {}; contexts.push(this); }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createScriptProcessor(...a) { const n = { args: a, connect() {}, disconnect() {}, onaudioprocess: null }; this.nodes.push(n); return n; }
    resume() { this.resumed += 1; return Promise.resolve(); }
    close() { this.closed = true; return Promise.resolve(); }
  }
  const navigator = { userAgent: "Mozilla/5.0 (Windows NT 10.0)", mediaDevices: { getUserMedia: (c) => {
    media.push(c);
    if (reject) return Promise.reject(reject);
    const track = { stopped: 0, stop() { track.stopped += 1; } }, st = { track, getTracks: () => [track] };
    streams.push(st);
    return defer ? new Promise((r) => pending.push(() => r(st))) : Promise.resolve(st);
  } } };
  const docListeners = {};
  const page = runPage({
    stored: "dogru-anahtar",
    extra: {
      ...(WebSocket ? { WebSocket } : {}),
      navigator, AudioContext, Blob, Float32Array, Float64Array, Int16Array, Uint8Array, Uint16Array, DataView, ArrayBuffer, atob, performance: { now: Date.now },
      matchMedia: (q) => ({ matches: q === "(hover: hover)" && hover }),
      URL: { createObjectURL: (b) => { urls.push(b); return "blob:x"; } },
    },
    fetch: async (url, opts) => { fetched.push(url); return handlePanel(new Request(`https://jarvis.x.workers.dev${url}`, opts), ctx, SRC); },
  });
  await settle(); await settle();
  const fire = (id, type, ev = {}) => (page.el(id).listeners[type] ?? []).forEach((fn) => fn({ preventDefault() {}, ...ev }));
  // Dinleyicinin kendi 16 kHz bağlamına n parça (2048 örnek) ses verir
  const feed = (n, v = 0.01) => {
    const c = contexts.find((x) => x.opts?.sampleRate === 16000);
    for (let i = 0; i < n; i += 1) c.nodes[0].onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(v) } });
  };
  return { page, fire, feed, fetched, urls, media, contexts, streams, pending };
}

test("uyandırma: model yoksa düğme gizli", async () => {
  const w = await wakePage({ model: null });
  assert.equal(w.page.el("wakeBtn").hidden, true);
  assert.ok(w.fetched.includes("/panel/uyandirma"));
});

test("uyandırma: bilgisayardaki ses programı bağlıyken sayfa dinlemez, program kapanınca seçim geri gelir", async () => {
  const socks = [];
  class WebSocket { constructor(url) { this.url = url; this.readyState = 1; socks.push(this); } send() {} close() {} }
  const w = await wakePage({ WebSocket });
  const tell = (acik) => socks[0].onmessage({ data: JSON.stringify({ tip: "ses", acik }) });
  w.fire("wakeBtn", "click");
  await settle();
  assert.equal(w.media.length, 1);
  tell(true);
  assert.equal(w.contexts[0].closed, true, "mikrofon bırakılır");
  assert.equal(w.page.el("wakeBtn").textContent, "Uyandırma sözü: ses programında");
  w.fire("wakeBtn", "click");
  await settle();
  assert.equal(w.media.length, 1, "program açıkken sayfa mikrofonu açmaz");
  assert.equal(w.page.store.get("jarvis-uyandirma"), "1", "seçim unutulmaz");
  tell(false);
  await settle();
  assert.equal(w.media.length, 2);
  assert.equal(w.page.el("wakeBtn").textContent, "Uyandırma sözü: açık");
});

test("uyandırma: bozuk model düğmeyi gizler", async () => {
  const w = await wakePage({ model: { format: 2 } });
  assert.equal(w.page.el("wakeBtn").hidden, true);
});

test("uyandırma: telefonda düğme yok", async () => {
  const w = await wakePage({ hover: false });
  assert.equal(w.page.el("wakeBtn").hidden, true);
  assert.ok(!w.fetched.includes("/panel/uyandirma"), "model bile istenmez");
});

test("uyandırma: konuşma sürerken tetiklemez", async () => {
  const w = await wakePage({ model: { ...WAKE_FIXTURE, threshold: -1e9 } });
  assert.equal(w.page.el("wakeBtn").hidden, false);
  assert.equal(w.page.el("wakeBtn").textContent, "Uyandırma sözü: kapalı");
  w.fire("wakeBtn", "click");
  await settle();
  assert.equal(w.page.el("wakeBtn").textContent, "Uyandırma sözü: açık");
  assert.equal(w.page.store.get("jarvis-uyandirma"), "1");
  assert.deepEqual(JSON.parse(JSON.stringify(w.media[0])), { audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  assert.equal(w.contexts[0].nodes[0].args[0], 2048);
  const taps = () => w.media.length;   // her coreTap bir kayıt mikrofonu daha açar
  w.feed(10);
  await settle();
  assert.equal(taps(), 2, "ilk söz konuşmayı başlatır");
  assert.equal(w.page.el("wakeWrong").hidden, false);
  w.feed(25);
  await settle();
  assert.equal(taps(), 2, "konuşma sürerken yeni tetik yok");
  w.fire("mic", "pointerdown");   // konuşma modunu kapatır
  await settle();
  const before = taps();
  w.feed(10);
  await settle();
  assert.ok(taps() > before, "konuşma bitince yeniden tetikler");
});

test("uyandırma: askıdaki ses bağlamı ilk dokunuşta sürer", async () => {
  const w = await wakePage({ ctxState: "suspended" });
  w.fire("wakeBtn", "click");
  await settle();
  assert.equal(w.contexts[0].resumed, 0);
  for (const ev of ["pointerdown", "keydown"]) assert.ok(w.page.docOn.some(([t]) => t === ev), ev + " dinleniyor");
  w.page.docOn.filter(([t]) => t === "pointerdown").forEach(([, fn]) => fn());
  assert.equal(w.contexts[0].resumed, 1);
});

test("uyandırma: yanlış uyanma kaydı ağa gitmez", async () => {
  const w = await wakePage({ model: { ...WAKE_FIXTURE, threshold: -1e9 } });
  w.fire("wakeBtn", "click");
  await settle();
  w.feed(10);
  await settle();
  const calls = w.fetched.length, urls = w.urls.length;
  w.fire("wakeWrong", "click");
  assert.equal(w.fetched.length, calls, "ağ çağrısı yok");
  assert.equal(w.urls.length, urls + 1, "tek nesne adresi");
  assert.equal(w.media.length, 2, "uyandıran söz konuşmayı başlatmıştı");
  await settle();
  assert.equal(w.page.el("wakeWrong").hidden, true);
  w.feed(10);   // konuşma kapandıysa dinleme yeniden tetikler; açık kalsaydı atlanırdı
  await settle();
  assert.equal(w.media.length, 3, "yanlış uyandı konuşmayı kapattı");
});

test("uyandırma: yanlış uyanma kaydı eski sesi taşımaz", async () => {
  const w = await wakePage({ model: { ...WAKE_FIXTURE, threshold: -1e9 } });
  w.fire("wakeBtn", "click");
  await settle();
  w.feed(10, 0.01);                // A: gerçek "Jarvis"
  await settle();
  w.feed(5, 0.01);                 // konuşma sürerken: atlanır
  w.fire("mic", "pointerdown");    // konuşma biter
  await settle();
  w.feed(10, 0.02);                // B: sonraki sahte uyanma
  await settle();
  w.fire("wakeWrong", "click");
  const b = w.urls.at(-1), v = new Int16Array(await b.arrayBuffer(), 44);
  assert.ok(v.length > 0);
  assert.ok(v.every((x) => Math.abs(x - 655) <= 1), "yalnızca B örnekleri");
});

test("uyandırma: mikrofon izni dışındaki hata ayarı kapatmaz", async () => {
  const w = await wakePage({ reject: Object.assign(new Error("x"), { name: "NotFoundError" }) });
  w.fire("wakeBtn", "click");
  await settle();
  assert.equal(w.page.store.get("jarvis-uyandirma"), "1", "ayar korunur");
  assert.equal(w.page.el("wakeBtn").textContent, "Uyandırma sözü: kapalı");
  assert.match(w.page.el("micState").textContent, /NotFoundError/);
  assert.doesNotMatch(w.page.el("micState").textContent, /izni gerekli/);
});

test("uyandırma: hızlı aç-kapa mikrofonu açık bırakmaz", async () => {
  const w = await wakePage({ defer: true });
  w.fire("wakeBtn", "click");   // aç
  w.fire("wakeBtn", "click");   // kapa
  w.fire("wakeBtn", "click");   // yeniden aç
  assert.equal(w.pending.length, 2, "iki izin isteği askıda (ilk aç ve yeniden aç)");
  w.pending.forEach((r) => r());
  await settle();
  const live = w.streams.filter((s) => s.track.stopped === 0);
  assert.equal(live.length, 1, "tek canlı akış");
  assert.equal(live[0], w.streams.at(-1), "canlı olan son istek");
  assert.equal(w.contexts.filter((c) => !c.closed).length, 1, "tek açık ses bağlamı");
});

test("mailOf: tarih notunun maili ya da duyurusu, panelde hâlâ açılabiliyorsa", () => {
  const mails = [{ uid: 7, subject: "Staj fuarı" }, { uid: "c1-55", subject: "📢 Ara sınav" }, null, "x"];
  assert.equal(mailOf({ src: "c12-99" }, []), "c12-99", "duyuru her zaman Canvas'tan açılır");
  assert.equal(mailOf({ src: "7" }, mails), "7");
  assert.equal(mailOf({ src: "8" }, mails), null, "listeden düşen mail açılamaz");
  assert.equal(mailOf({ text: "Fuar: Çarşamba 02.12. Kaynak: mail · Kariyer · Staj fuarı" }, mails), "7", "eski not konusundan bulunur");
  assert.equal(mailOf({ text: "Fuar. Kaynak: Canvas duyurusu · Staj fuarı" }, mails), null);
  assert.equal(mailOf({ text: "Kaynak yok" }, mails), null);
  assert.equal(mailOf(null, null), null);
  assert.equal(mailOf({ src: "7" }, "bozuk"), null);
});

test("panel verisi: tarih satırlarına bulunduğu mail eklenir, diğerlerine eklenmez", async () => {
  const { ctx } = panelCtx();
  const day = new Date(NOW + 5 * 86400000).toISOString().slice(0, 10);
  await ctx.kv.put("mem:notes", JSON.stringify({ notes: [
    { id: 1, kind: "tarih", day, time: "10:00", title: "Fuar", text: "Fuar: x. Kaynak: mail · B · S", at: NOW, src: "7" },
    { id: 2, kind: "tarih", day, title: "Sınav", text: "Sınav: x. Kaynak: Canvas duyurusu · Sınav", at: NOW, src: "c1-55" },
    { id: 3, kind: "tarih", day, title: "Eski", text: "Eski: x. Kaynak: mail · B · Silinmiş", at: NOW, src: "9" },
  ] }));
  const data = await buildPanel(ctx, SRC);
  const byText = (list) => Object.fromEntries(list.map((x) => [String(x.text).split(":")[0], x.mail ?? null]));
  assert.deepEqual(byText(data.upcoming.filter((u) => u.kind === "tarih")), { Fuar: "7", Sınav: "c1-55", Eski: null });
  assert.ok(data.upcoming.filter((u) => u.kind !== "tarih").every((u) => !("mail" in u)));
  assert.equal(data.dates.find((d) => d.id === 1)?.mail, "7");
});

// Sayfadaki mail açma kodunu (fillMail, openMail, sourceMail) küçük bir sahte DOM'da çalıştırır.
function sourceMailPage(answer) {
  const code = /var MAIL_SHOW[\s\S]*?(?=  function renderMails)/.exec(/<script>([\s\S]*?)<\/script>/.exec(PANEL_HTML)[1])[0];
  const node = (tag) => ({
    tag, className: "", children: [], attrs: {}, listeners: {}, disabled: false, type: "",
    set textContent(v) { this._t = String(v); this.children = []; },
    get textContent() { return (this._t ?? "") + this.children.map((c) => c.textContent).join(""); },
    appendChild(c) { this.children.push(c); return c; },
    get lastChild() { return this.children[this.children.length - 1]; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(t, fn) { this.listeners[t] = fn; },
  });
  const asked = [];
  const sandbox = {
    key: "k", revealPanel() {},
    el: (tag, cls, text) => { const n = node(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; },
    fetch: async (url) => { asked.push(url); return answer(url); },
  };
  vm.runInNewContext(code + "; this.sourceMail = sourceMail;", sandbox);
  const row = () => { const li = node("li"); li.appendChild(node("span")); li.appendChild(node("span")); return li; };
  return { sourceMail: sandbox.sourceMail, row, asked };
}

test("panel: MAİLİ GÖSTER maili satırın altında açar, KISALT kapatır; metin bir kez indirilir", async () => {
  const p = sourceMailPage(() => Response.json({ mail: { text: "Fuar 2 Aralık'ta.", files: ["afis.pdf"] } }));
  const li = p.row();
  p.sourceMail(li, "7");
  const [btn, body] = li.lastChild.children.slice(-2);
  assert.equal(btn.textContent, "MAİLİ GÖSTER");
  assert.equal(btn.className, "mini src");
  assert.equal(btn.type, "button");
  assert.equal(btn.attrs["aria-expanded"], "false");

  btn.listeners.click();
  assert.equal(btn.attrs["aria-expanded"], "true");
  await settle();
  assert.deepEqual(p.asked, ["/panel/mail?id=7"]);
  assert.equal(btn.textContent, "KISALT");
  assert.match(body.textContent, /Fuar 2 Aralık'ta\.Ek: afis\.pdf/);

  btn.listeners.click();
  assert.equal(btn.textContent, "MAİLİ GÖSTER");
  assert.equal(btn.attrs["aria-expanded"], "false");
  assert.equal(body.textContent, "");

  btn.listeners.click();
  await settle();
  assert.equal(p.asked.length, 1, "ikinci açılış önbellekten");
  assert.equal(btn.textContent, "KISALT");

  const again = p.row();   // 3 dakikalık yenilemede açık satır açık kalır
  p.sourceMail(again, "7");
  assert.equal(again.lastChild.children.at(-2).textContent, "KISALT");
  assert.match(again.lastChild.children.at(-1).textContent, /Fuar/);
});

test("panel: duyuru düğmesi DUYURUYU GÖSTER der; açılamazsa hata gösterilir ve düğme kapanır", async () => {
  const p = sourceMailPage(() => Response.json({ error: "Duyuru bulunamadı." }, { status: 404 }));
  const li = p.row();
  p.sourceMail(li, "c1-55");
  const [btn, body] = li.lastChild.children.slice(-2);
  assert.equal(btn.textContent, "DUYURUYU GÖSTER");
  btn.listeners.click();
  await settle();
  assert.deepEqual(p.asked, ["/panel/mail?id=c1-55"]);
  assert.equal(btn.textContent, "DUYURUYU GÖSTER");
  assert.equal(btn.attrs["aria-expanded"], "false");
  assert.equal(btn.disabled, false);
  assert.equal(body.textContent, "Duyuru bulunamadı.");
});

// Sayfadaki ses bandı hesaplarını (voiceEnvelope, micBands) tek başına çalıştırır; ctx sayfanın genel adlarıdır (rec).
function bandCode(name, ctx = {}) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(PANEL_HTML)[1];
  const at = script.indexOf(name === "micBands" ? "  function bandAvg(" : "  function voiceEnvelope(");
  const end = script.indexOf(name === "micBands" ? "  // Mikrofona gelen sesin düzeyi" : "  // Çalan anın bantları", at);
  assert.ok(at > 0 && end > at, name);
  return vm.runInNewContext(script.slice(at, end) + "; " + name, Object.assign(ctx, { Math }));
}

test("ses bantları: Jarvis'in sesinde pes, orta ve tiz kendi dilimlerinde öne çıkar; sessizlik 0", () => {
  const voiceEnvelope = bandCode("voiceEnvelope"), r = 16000, seg = r / 2;
  const tone = (hz) => Array.from({ length: seg }, (_, i) => 0.5 * Math.sin(2 * Math.PI * hz * i / r));
  const env = voiceEnvelope(Float32Array.from([...tone(150), ...tone(1000), ...tone(4000), ...new Array(seg).fill(0)]), r);
  assert.equal(env.length, 4 * seg / 320, "20 ms'lik dilimler");
  const mean = (k, q) => { const s = env.slice(k * 25 + 5, k * 25 + 25); return s.reduce((a, o) => a + o[q], 0) / s.length; };
  for (const q of [0, 1, 2]) {
    for (const k of [0, 1, 2].filter((x) => x !== q)) assert.ok(mean(q, q) > 1.5 * mean(k, q), `bant ${q} kendi diliminde en güçlü`);
  }
  assert.ok(env.every((o) => o.every((v) => v >= 0 && v <= 1)));
  assert.ok(env.slice(-20).every((o) => o.every((v) => v < 0.01)), "sessizlik");
  assert.equal(voiceEnvelope(new Float32Array(300), r).length, 0, "20 ms'den kısa ses bant vermez");
});

test("ses bantları: mikrofon analizöründen okunur, kayıt yokken null", () => {
  let level = 0;
  const me = { ac: { sampleRate: 48000 }, freq: new Uint8Array(512), an: { fftSize: 1024, getByteFrequencyData: (f) => f.fill(level) } };
  const page = { rec: me };
  const micBands = bandCode("micBands", page);
  assert.deepEqual([...micBands()], [0, 0, 0], "sessiz oda gürültü eşiğinin altında");
  level = 255;
  assert.deepEqual([...micBands()], [1, 1, 1]);
  level = 60;
  assert.ok(micBands().every((v) => v > 0 && v < 1));
  page.rec = null;
  assert.equal(micBands(), null);
  page.rec = { ...me, an: null };
  assert.equal(micBands(), null, "analizör açılamadıysa bant yok");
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

test("panel: sohbetteki ekran görüntüsü bir kez indirilir, açılamazsa yazı kalır", async () => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(PANEL_HTML)[1];
  const code = script.slice(script.indexOf("  var shotUrls = {};"), script.indexOf("  function bubble("));
  const node = (tag, cls, text) => ({ tag, className: cls || "", textContent: text || "", children: [], listeners: {},
    appendChild(c) { this.children.push(c); c.parent = this; return c; },
    replaceWith(n) { const i = this.parent.children.indexOf(this); this.parent.children[i] = n; },
    addEventListener(t, fn) { this.listeners[t] = fn; } });
  const asked = [];
  let fail = false;
  const page = {
    key: "k", el: node, keepBottom() {}, window: { open() {} }, encodeURIComponent,
    URL: { createObjectURL: () => "blob:x" },
    fetch: async (url, init) => { asked.push([url, init.headers.Authorization]); return fail ? new Response("", { status: 404 }) : new Response(new Uint8Array([1])); },
  };
  const shot = vm.runInNewContext(code + "; shot", page);
  const t1 = node("div"), t2 = node("div");
  shot(t1, "ekran_AAAAAAAAAA"); shot(t2, "ekran_AAAAAAAAAA");
  await settle();
  assert.deepEqual(asked, [["/panel/foto?f=ekran_AAAAAAAAAA", "Bearer k"]], "aynı fotoğraf bir kez");
  assert.equal(t1.children[0].src, "blob:x");
  assert.equal(t2.children[0].alt, "Bilgisayarın ekran görüntüsü");
  fail = true;
  const t3 = node("div");
  shot(t3, "bozuk_AAAAAAAAAA");
  await settle();
  assert.equal(t3.children[0].textContent, "Görüntü açılamadı.");
  fail = false;
  shot(node("div"), "bozuk_AAAAAAAAAA");
  await settle();
  assert.equal(asked.length, 3, "başarısız indirme önbelleğe girmez, yeniden denenir");
});

test("panel: İLGİLENMİYORUM düğmesi seçenekleri açıp kapar, Canvas duyurusunda yok; GERİ AL listeyi geri getirir", async () => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(PANEL_HTML)[1];
  const code = script.slice(script.indexOf("  function muteButton(li, w, m) {"), script.indexOf("  function renderMenu(data) {"));
  const node = (tag, cls, text) => ({ tag, className: cls || "", textContent: text || "", children: [], attrs: {}, listeners: {}, disabled: false,
    appendChild(c) { this.children.push(c); c.parent = this; return c; },
    remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; },
    setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, fn) { this.listeners[t] = fn; }, focus() {},
    querySelectorAll(sel) { const out = []; const walk = (n) => n.children.forEach((c) => { if (c.tag === sel) out.push(c); walk(c); }); walk(this); return out; },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    getBoundingClientRect() { return { width: 10, height: 10 }; }, classList: { list: [], add(c) { this.list.push(c); } } });
  const state = node("div");
  const sent = [], loads = [], unmade = [];
  const page = {
    key: "k", el: (t, c, x) => node(t, c, x), $: () => state, load: () => loads.push(1), core: { unmake: (r) => unmade.push(r) },
    document: { createTextNode: (t) => node("#text", "", t) }, Array, JSON,
    row: (when, w) => { const li = node("li", "row"); li.appendChild(w); return li; },
    fetch: async (url, init) => { sent.push([url, init.method, JSON.parse(init.body)]); return new Response("{}", { status: 200 }); },
  };
  const vanishCode = script.slice(script.indexOf("  function vanish(item, then) {"), script.indexOf("  function row(when, title, sub, cls) {"));
  page.setTimeout = (fn) => fn();
  vm.runInNewContext(vanishCode + code + "; this.muteButton = muteButton; this.renderMuted = renderMuted;", page);
  const ul = node("ul"), w = node("span", "mail"), li = page.row("", w);
  ul.appendChild(li);
  page.muteButton(li, w, { id: "8", from: "Kariyer Merkezi", subject: "Haftalık bülten" });
  const b = w.children[0];
  assert.equal(b.textContent, "İLGİLENMİYORUM");
  b.listeners.click();
  assert.equal(b.attrs["aria-expanded"], "true");
  const pick = w.children[1];
  assert.deepEqual(pick.querySelectorAll("button").map((x) => x.textContent), ["BU GÖNDERENDEN: Kariyer Merkezi", "BU KONUDA", "VAZGEÇ"]);
  b.listeners.click();
  assert.equal(b.attrs["aria-expanded"], "false");
  assert.equal(w.children.length, 1, "ikinci dokunuş seçenekleri kapar");
  b.listeners.click();
  w.children[1].querySelectorAll("button")[0].listeners.click();
  await settle();
  assert.deepEqual(sent, [["/panel/mute", "POST", { id: "8", by: "from" }]]);
  assert.equal(state.textContent, "Tamam, Kariyer Merkezi artık gelmeyecek.");
  assert.equal(unmade.length, 1, "mail parçacıklara dağılır");
  assert.deepEqual(li.classList.list, ["gone"], "satır söner");
  assert.equal(loads.length, 1, "sonra liste yenilenir");

  const box = node("div");
  page.renderMuted(box, []);
  assert.equal(box.children.length, 0, "susturulan yoksa liste yok");
  page.renderMuted(box, [{ by: "from", k: "kulup@agu.edu.tr", label: "Fotoğrafçılık Kulübü" }]);
  assert.equal(box.children[0].textContent, "İLGİLENMEDİKLERİN (1)");
  const undo = box.querySelectorAll("button")[0];
  undo.listeners.click();
  await settle();
  assert.deepEqual(sent[1], ["/panel/mute", "DELETE", { by: "from", k: "kulup@agu.edu.tr" }]);
  assert.equal(state.textContent, "Fotoğrafçılık Kulübü bundan sonra yine gelecek.");
  assert.equal(loads.length, 2);
  assert.match(script, /if \(!\/\^c\\d\+-\\d\+\$\/\.test\(m\.id\)\) muteButton\(li, w, m\);/, "Canvas duyurusunda düğme yok");
});

test("panel: Aklımda maddesi tamamlanınca parçacıklara dağılıp söner, sonra liste yenilenir", async () => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(PANEL_HTML)[1];
  const vanishCode = script.slice(script.indexOf("  function vanish(item, then) {"), script.indexOf("  function row(when, title, sub, cls) {"));
  const unmade = [], timers = [], loads = [];
  const item = { getBoundingClientRect: () => ({ width: 200, height: 40 }), classList: { list: [], add(c) { this.list.push(c); } } };
  const page = { core: { unmake: (r, n) => unmade.push([r.width, n]) }, setTimeout: (fn, ms) => timers.push([fn, ms]) };
  vm.runInNewContext(vanishCode + "; this.vanish = vanish;", page);
  page.vanish(item, () => loads.push(1));
  assert.deepEqual(unmade, [[200, 70]]);
  assert.deepEqual(item.classList.list, ["gone"]);
  assert.deepEqual([timers.length, timers[0][1], loads.length], [1, 560, 0], "yenileme animasyon bitince");
  timers[0][0]();
  assert.equal(loads.length, 1);
  assert.match(script, /throw new Error\("http"\); setTimeout\(function \(\) \{ vanish\(line, load\); \}, 250\); \}\)/, "Aklımda tiki vanish'i çağırır");
  assert.match(PANEL_HTML, /#app \.ak\.gone, #app \.list > li\.gone \{ animation: vanish/);
});

// Dersler bölümü: devamsızlık hakkı ve "Girmedim", 7 günlük sınavlar, istenince çıkış hesabı
function dersCtx(extra = {}) {
  const now = trToMs(2026, 11, 22, 12, 0);   // Pazar öğlen
  const sent = [];
  const kv = fakeKv({
    [PANEL_KEY]: "dogru-anahtar",
    "mem:notes": JSON.stringify({ notes: [
      { id: 1, kind: "tarih", day: "2026-11-24", title: "XX101 Vize", time: "10:00", text: "XX101 Vize" },
      { id: 2, kind: "tarih", day: "2026-12-05", title: "YY202 Final", text: "YY202 Final" },
      { id: 3, kind: "tarih", day: "2026-11-23", title: "Proje teslimi", text: "Proje teslimi" },
    ] }),
    ...extra,
  });
  const store = new Map();
  return {
    sent, kv, store,
    ctx: {
      now, kv, schedule: parseSchedule("Pazar 09:00-10:50 XX101\nPazartesi 10:00-11:45 YY202"), canvas: null,
      cache: { get: async (n) => store.get(n) ?? null, put: async (n, v) => { store.set(n, v); } },
      pc: { call: async (op) => { sent.push(op); return op === "status" ? {} : { ok: true }; } },
    },
  };
}

test("panel dersler: 7 gün içindeki sınavlar ve bugünkü dersin devamsızlık hakkı gelir", async () => {
  const { ctx } = dersCtx();
  const data = await buildPanel(ctx, SRC);
  assert.deepEqual(data.exams, [{ label: "XX101 Vize", when: "2 gün sonra 10:00", at: trToMs(2026, 11, 24, 10, 0) }], "13 gün sonraki final ve sınav olmayan tarih girmez");
  assert.deepEqual(data.devam, { XX101: { left: 8, allowed: 8, warn: false, today: false } });   // haftada 2 saat × 14 × %30 = 8,4 → 8
});

test("panel dersler: Girmedim kaydeder, ikinci kayıt reddedilir, Geri al yalnız bugünü siler", async () => {
  const { ctx, kv, sent } = dersCtx();
  const call = (method, body, key = "dogru-anahtar") => handlePanel(req("/panel/devam", { method, key, body }), ctx, SRC);
  assert.equal((await call("POST", { code: "XX101" }, "yanlis")).status, 401);
  assert.equal((await call("POST", { code: "<b>" })).status, 400);
  const ok = await call("POST", { code: "XX101" });
  assert.equal(ok.status, 200);
  const okText = (await ok.json()).text;
  assert.match(okText, /XX101 2026-11-22: 2 saat devamsızlık kaydedildi/);
  assert.doesNotMatch(okText, /\/devamsizlik|<b>/);
  assert.deepEqual(sent, ["notify"]);
  assert.equal((await call("POST", { code: "XX101" })).status, 409, "aynı güne ikinci kayıt yok");
  assert.equal((await call("POST", { code: "YY202" })).status, 409, "bugün dersi olmayan derse kayıt yok");
  assert.equal((await buildPanel({ ...ctx, cache: null }, SRC)).devam.XX101.today, true);
  const undo = await call("DELETE", { code: "XX101" });
  assert.equal(undo.status, 200);
  assert.deepEqual(JSON.parse(kv.values.get("devam")).courses.XX101.days, []);
  assert.equal((await call("DELETE", { code: "XX101" })).status, 409);
});

test("panel dersler: çıkış hesabı yalnız anahtarla ve düz yazı olarak döner", async () => {
  const { ctx } = dersCtx();
  assert.equal((await handlePanel(req("/panel/cikis", { method: "POST" }), ctx, SRC)).status, 401);
  const src = { ...SRC, cikis: () => cmdCikis("", ctx) };
  const r = await (await handlePanel(req("/panel/cikis", { method: "POST", key: "dogru-anahtar" }), ctx, src)).json();
  assert.match(r.text, /^🚌 Önce şunları ayarla: \/cikis durak/);
  assert.doesNotMatch(r.text, /<code>/);
});

// Notlar: tek tıkla final hesabı. Panel yüklenirken Canvas'a sorulmaz, yalnız düğmeyle.
test("panel final: anahtar ve ders denetlenir, sonuç düz yazı ve ipucusuz döner", async () => {
  const { ctx } = dersCtx();
  const reads = [], store = new Map();
  const groups = [
    { name: "Vize", group_weight: 40, assignments: [{ points_possible: 100, submission: { score: 60 } }] },
    { name: "Final", group_weight: 60, assignments: [{ points_possible: 100, submission: null }] },
  ];
  ctx.canvas = async (path) => { reads.push(path); return path.startsWith("courses?") ? [{ id: 7, course_code: "XX101", apply_assignment_group_weights: true }] : groups; };
  ctx.cache = { get: async (n) => store.get(n) ?? null, put: async (n, v) => { store.set(n, v); } };
  const call = (body, key = "dogru-anahtar") => handlePanel(req("/panel/final", { method: "POST", key, body }), ctx, SRC);
  assert.equal((await call({ code: "XX101" }, "yanlis")).status, 401);
  assert.equal((await call({ code: "" })).status, 400);
  assert.equal((await call({ code: "x".repeat(61) })).status, 400);
  const r = await (await call({ code: "XX101" })).json();
  assert.match(r.text, /70 ortalama: finalden en az 76,7/);
  assert.doesNotMatch(r.text, /<b>|\/final/);
  assert.equal(reads.length, 2, "ders listesi ve not grupları");
  await call({ code: "XX101" });
  assert.equal(reads.length, 3, "not grupları önbellekten");
  ctx.canvas = null;
  assert.match((await (await call({ code: "XX101" })).json()).text, /Canvas bağlantısı henüz kurulmamış/);
});

test("panel final: panel yüklemesi Canvas'ın final uçlarına sormaz", async () => {
  const { ctx } = dersCtx();
  const paths = [];
  ctx.canvas = async (p) => { paths.push(p); return []; };
  await buildPanel(ctx, SRC);
  assert.equal(paths.filter((p) => /assignment_groups|enrollment_state=active/.test(p)).length, 0);
});

// Harcama bölümü: yalnız açılınca okunur, ekleme ve silme harcama.js'teki ortak işlevlerle
test("panel harcama: anahtar ve girdiler denetlenir, ekle → listele → sil", async () => {
  const { ctx, kv, sent } = dersCtx();
  const call = (method, body, key = "dogru-anahtar") => handlePanel(req("/panel/harcama", { method, key, body }), ctx, SRC);
  assert.equal((await call("GET", undefined, "yanlis")).status, 401);
  for (const bad of [{ tutar: "abc", kategori: "yemek" }, { tutar: "0", kategori: "yemek" }, { tutar: "150", kategori: "iki kelime" }, { tutar: "150", kategori: "" }, { tutar: "150", kategori: "yemek", not: "x".repeat(81) }]) {
    assert.equal((await call("POST", bad)).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual((await (await call("GET")).json()).items, []);
  assert.equal((await call("POST", { tutar: "150,50", kategori: "yemek", not: "dün akşam" })).status, 200);
  assert.equal((await call("POST", { tutar: "50", kategori: "ulaşım" })).status, 200);
  const d = await (await call("GET")).json();
  assert.equal(d.month, "2026-11");
  assert.equal(d.totalText, "200,50 TL");
  assert.deepEqual(d.cats.map((c) => [c.cat, c.pct]), [["yemek", 75], ["ulaşım", 25]]);
  assert.deepEqual(d.items[1], { id: 1, day: "22.11", text: "150,50 TL", cat: "yemek", note: "dün akşam" }, "nottaki 'dün' günü değiştirmez");
  assert.equal((await call("DELETE", { id: 1 })).status, 200);
  assert.equal((await call("DELETE", { id: 1 })).status, 404);
  assert.equal((await call("DELETE", { id: "x" })).status, 400);
  assert.deepEqual((await (await call("GET")).json()).items.map((x) => x.id), [2]);
  assert.equal(JSON.parse(kv.values.get("harcama:2026-11")).next, 3);
  assert.ok(!sent.includes("notify"), "ana panel önbelleği silinmez");
});

test("panel harcama: panel yüklemesi harcama kaydını okumaz", async () => {
  const { ctx, kv } = dersCtx({ "harcama:2026-11": JSON.stringify({ next: 2, items: [{ id: 1, day: "2026-11-22", kurus: 100, cat: "çay" }] }) });
  const reads = [];
  const get = kv.get.bind(kv);
  kv.get = async (k) => { reads.push(k); return get(k); };
  await buildPanel(ctx, SRC);
  assert.deepEqual(reads.filter((k) => k.startsWith("harcama:")), []);
});

// İnceleme düzeltmeleri: ipucu süzgeci açıklamayı atmaz, dört haneli ders kodu kabul edilir
test("panel final: final grubu bulunamazsa sebep görünür, yalnız komut ipucu atılır", async () => {
  const { ctx } = dersCtx();
  ctx.canvas = async (p) => (p.startsWith("courses?") ? [{ id: 7, course_code: "XX101", apply_assignment_group_weights: true }]
    : [{ name: "Vize", group_weight: 40, assignments: [] }, { name: "Proje", group_weight: 60, assignments: [] }]);
  const r = await (await handlePanel(req("/panel/final", { method: "POST", key: "dogru-anahtar", body: { code: "XX101" } }), ctx, SRC)).json();
  assert.match(r.text, /Final grubunu bulamadım \(gruplar: Vize, Proje\)\.$/m);
  assert.doesNotMatch(r.text, /\/final|elle gir/);
});

test("panel dersler: ikinci Girmedim 'zaten kayıtlı' der; dört haneli ders kodu kaydedilir", async () => {
  const { ctx } = dersCtx();
  ctx.schedule = parseSchedule("Pazar 09:00-10:50 XX101\nPazar 13:00-13:50 MATH1010");
  const call = (code) => handlePanel(req("/panel/devam", { method: "POST", key: "dogru-anahtar", body: { code } }), ctx, SRC);
  await call("XX101");
  const again = await call("XX101");
  assert.equal(again.status, 409);
  assert.equal((await again.json()).text, "XX101 için 2026-11-22 zaten kayıtlı.");
  const four = await call("MATH1010");
  assert.equal(four.status, 200);
  assert.match((await four.json()).text, /MATH1010 2026-11-22: 1 saat devamsızlık kaydedildi/);
});

test("panel: dropHints parantez içindeki ipucunu da atar, ipucusuz satırları korur", () => {
  assert.equal(dropHints("Varsayılan: 14 hafta, %30 (değiştir: /devamsizlik donem 14)\n\nKaydet: /devamsizlik XX101\nson", "/devamsizlik"),
    "Varsayılan: 14 hafta, %30\n\nson");
});

test("panel harcama: bütçe aşılınca POST uyarıyı döner, GET bütçe çubuğunu verir", async () => {
  const { ctx } = dersCtx({ butce: JSON.stringify({ aylik: 10000 }) });
  const call = (method, body) => handlePanel(req("/panel/harcama", { method, key: "dogru-anahtar", body }), ctx, SRC);
  assert.deepEqual((await (await call("POST", { tutar: "50", kategori: "yemek" })).json()).warn, []);
  assert.deepEqual((await (await call("POST", { tutar: "70", kategori: "kitap" })).json()).warn, ["⛔ Aylık bütçe 20 TL aşıldı."]);
  const d = await (await call("GET")).json();
  assert.deepEqual(d.budget, { pct: 120, text: "Bütçe 100 TL · 20 TL aşıldı", over: true });
});

test("panel harcama: sayfa bütçe çubuğunu ve uyarıyı textContent ile yazar", () => {
  const page = PANEL_HTML;
  assert.match(page, /id="spendBudget" hidden/);
  assert.match(page, /\$\("spendWarn"\)\.textContent = \(x\.r\.warn \|\| \[\]\)\.join/);
  assert.match(page, /\$\("spendBudgetText"\)\.textContent = d\.budget\.text/);
});

test("panel ödeme: Yaklaşanlar'da görünür, ÖDEDİM komutla aynı kuralla işaretler ve harcamaya yazar", async () => {
  const odeme = { next: 3, items: [
    { id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: 25, paid: [] },
    { id: 2, ad: "telefon", kurus: 30000, kat: "fatura", gun: 10, paid: [] },
  ] };
  const { ctx, kv } = dersCtx({ odeme: JSON.stringify(odeme) });
  const data = await buildPanel(ctx, SRC);
  const pay = data.upcoming.filter((u) => u.kind === "odeme");
  assert.deepEqual(pay.map((u) => [u.id, u.ay, u.text, u.allDay]), [
    [2, "2026-11", "telefon · 300 TL · gecikti", true],
    [1, "2026-11", "kira · 5.000 TL", true],
  ]);
  assert.equal(pay[0].at, trToMs(2026, 11, 22, 12, 0), "geciken bugünün satırında");
  assert.ok(pay.every((u) => !u.mail), "ödeme aynı numaralı tarih notunun mailine bağlanmaz");
  const call = (body, key = "dogru-anahtar") => handlePanel(req("/panel/odeme", { method: "POST", key, body }), ctx, SRC);
  assert.equal((await call({ id: 1, ay: "2026-11" }, "yanlis")).status, 401);
  for (const bad of [{ id: "x", ay: "2026-11" }, { id: 1, ay: "2026-13" }, { id: 1 }]) assert.equal((await call(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await call({ id: 9, ay: "2026-11" })).status, 404);
  const r = await call({ id: 1, ay: "2026-11" });
  assert.equal(r.status, 200);
  const { text } = await r.json();
  assert.match(text, /kira 2026-11 ödendi · 5\.000 TL harcamaya yazıldı/);
  assert.doesNotMatch(text, /<b>/);
  assert.deepEqual(JSON.parse(kv.values?.get?.("odeme") ?? (await kv.get("odeme"))).items[0].paid, ["2026-11"]);
  assert.match(await (await call({ id: 1, ay: "2026-11" })).json().then((x) => x.text), /zaten ödendi/);
  assert.match(PANEL_HTML, /"Ödedim", "POST"/);
  assert.match(PANEL_HTML, /odeme: "ÖDEME"/);
});

test("panel harcama silme: ödemenin harcaması silinince ödeme Yaklaşanlar'a döner ve satırda yazar", async () => {
  const { ctx, kv, sent } = dersCtx({ odeme: JSON.stringify({ next: 2, items: [{ id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: 25, paid: [], bas: "2026-11-01" }] }) });
  const pay = await handlePanel(req("/panel/odeme", { method: "POST", key: "dogru-anahtar", body: { id: 1, ay: "2026-11" } }), ctx, SRC);
  assert.equal(pay.status, 200);
  sent.length = 0;
  const del = await handlePanel(req("/panel/harcama", { method: "DELETE", key: "dogru-anahtar", body: { id: 1 } }), ctx, SRC);
  assert.deepEqual(await del.json(), { ok: true, text: "kira ödemesi artık ödenmemiş görünüyor." });
  assert.ok(sent.includes("notify"), "Yaklaşanlar önbelleği tazelenir");
  assert.deepEqual(JSON.parse(await kv.get("odeme")).items[0].paid, []);
});

test("panel harcama ayları: ‹ › ile 12 ay geri, gelecek ve bozuk ay reddedilir, geçmiş ayda bütçe yok", async () => {
  const { ctx, kv } = dersCtx({ butce: JSON.stringify({ aylik: 300000 }),
    "harcama:2026-10": JSON.stringify({ next: 2, items: [{ id: 1, day: "2026-10-05", kurus: 12000, cat: "kitap" }] }) });
  const get = (ay, key = "dogru-anahtar") => handlePanel(req("/panel/harcama" + (ay ? "?ay=" + ay : ""), { key }), ctx, SRC);
  assert.equal((await get("2026-10", "yanlis")).status, 401);
  const now = await (await get()).json();
  assert.deepEqual([now.month, now.current, now.prev, now.next], ["2026-11", true, "2026-10", null]);
  assert.match(now.budget.text, /günlük/);
  const past = await (await get("2026-10")).json();
  assert.deepEqual([past.month, past.current, past.prev, past.next, past.totalText], ["2026-10", false, "2026-09", "2026-11", "120 TL"]);
  assert.deepEqual(past.items.map((x) => x.cat), ["kitap"]);
  assert.equal(past.budget, null, "geçmiş aya bugünkü bütçe uygulanmaz");
  const oldest = await (await get("2025-11")).json();
  assert.deepEqual([oldest.prev, oldest.next], [null, "2025-12"], "12 ay öncesi en eski ay");
  for (const bad of ["2025-10", "2026-12", "2026-13", "abc", "2026-1"]) assert.equal((await get(bad)).status, 400, bad);
});

test("panel bütçe: aylık bütçe kaydedilir ve kaldırılır, ana panel önbelleği tazelenmez", async () => {
  const { ctx, kv, sent } = dersCtx();
  const call = (method, body, key = "dogru-anahtar") => handlePanel(req("/panel/butce", { method, key, body }), ctx, SRC);
  assert.equal((await call("POST", { tutar: "3000" }, "yanlis")).status, 401);
  for (const bad of [{ tutar: "abc" }, { tutar: "0" }, { tutar: "200000" }, {}, { tutar: "yemek 100" }]) assert.equal((await call("POST", bad)).status, 400, JSON.stringify(bad));
  assert.equal(await kv.get("butce"), null);
  const r = await (await call("POST", { tutar: "3.000" })).json();
  assert.match(r.text, /^🎯 Aylık bütçe 3\.000 TL/);
  assert.doesNotMatch(r.text, /</, "düz yazı");
  assert.equal(JSON.parse(await kv.get("butce")).aylik, 300000);
  assert.equal((await (await call("DELETE", {})).json()).text, "🗑 Aylık bütçe kaldırıldı.");
  assert.equal(await kv.get("butce"), null);
  assert.deepEqual(sent.filter((op) => op === "notify"), [], "bütçe buildPanel'de yok: notify yok");
});

test("panel harcama sayfası: geçmiş ayda form, Sil ve bütçe ayarı gizlenir; yazılar textContent ile", () => {
  for (const id of ["spendPrev", "spendNext", "budgetBtn", "budgetForm", "budgetAmount", "budgetEdit", "budgetDel"]) assert.match(PANEL_HTML, new RegExp(`id="${id}"`), id);
  assert.match(PANEL_HTML, /\$\("spendForm"\)\.hidden = !cur;/);
  assert.match(PANEL_HTML, /\$\("budgetEdit"\)\.hidden = !cur;/);
  assert.match(PANEL_HTML, /if \(cur\) what\.appendChild\(delButton\("\/panel\/harcama"/);
  assert.match(PANEL_HTML, /delButton\("\/panel\/butce"[^\n]*"Kaldır"\)/, "kaldırma iki dokunuşlu");
  assert.match(PANEL_HTML, /\$\("spendState"\)\.textContent = x\.r\.text/);
  assert.match(PANEL_HTML, /loadSpend\(null\);   \/\/ her açılışta bu ay/);
});

test("panel harcama sayfası: gizlenen form ve bütçe alanı CSS'te gerçekten gizlenir", () => {
  for (const sel of [".spendForm[hidden]", "#budgetForm[hidden]", ".budgetEdit[hidden]"]) {
    assert.ok(PANEL_HTML.includes(`${sel} { display: none; }`), sel);
  }
});

test("panel verisi dünya modelinden: ödev önbelleği ve Canvas yedeği yok, her anahtar bir kez", async () => {
  const { ctx } = dersCtx();
  const gets = [], cacheNames = [];
  const base = ctx.kv.get.bind(ctx.kv);
  ctx.kv.get = async (k) => { gets.push(k); return base(k); };
  ctx.cache = { get: async (n) => { cacheNames.push(n); return null; }, put: async () => {} };
  ctx.homework = ctx.homeworkSnapshot = () => assert.fail("panel Canvas yedeği açmamalı");
  const data = await buildPanel(ctx, { ...SRC, reminders: async () => [{ key: "rem:1", at: ctx.now + H, text: "Not" }] });
  assert.deepEqual(cacheNames, ["data"], "ödev önbelleği (canvas/homework) dünya için okunmaz");
  assert.deepEqual(gets.filter((k, i) => gets.indexOf(k) !== i), []);
  assert.equal(data.exams.length, 1);
  assert.deepEqual(data.reminders.map((r) => r.text), ["Not"], "hatırlatmalar src'den");
});

test("panel: okunamayan ya da bozuk devamsızlık kaydı hak göstermez, panel açılır", async () => {
  for (const bad of ["{bozuk", JSON.stringify({ courses: [] })]) {
    const { ctx } = dersCtx();
    ctx.kv.values.set("devam", bad);
    const data = await buildPanel({ ...ctx, cache: null }, SRC);
    assert.deepEqual(data.devam, {});
    assert.equal(data.exams.length, 1);
  }
  const { ctx } = dersCtx();
  const base = ctx.kv.get.bind(ctx.kv);
  ctx.kv.get = async (k) => { if (k === "devam") throw new Error("kv"); return base(k); };
  assert.deepEqual((await buildPanel({ ...ctx, cache: null }, SRC)).devam, {});
});

test("panel verisi bütçe ve konum okumaz", async () => {
  const { ctx } = dersCtx();
  const gets = [];
  const base = ctx.kv.get.bind(ctx.kv);
  ctx.kv.get = async (k) => { gets.push(k); return base(k); };
  await buildPanel({ ...ctx, cache: null }, SRC);
  assert.deepEqual(gets.filter((k) => k === "butce" || k.startsWith("kestirme:son:") || k.startsWith("harcama:")), []);
});

test("panel Yaklaşanlar: okunamayan hafıza ya da ödeme notu gelir, okunabilenler kalır, ek KV okuması yok", async () => {
  const odeme = JSON.stringify({ next: 2, items: [{ id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: 25, paid: [] }] });
  const src = { ...SRC, reminders: async () => [{ key: "rem:1", at: Date.UTC(2026, 10, 22, 12), text: "Not" }] };
  const run = async (broken) => {
    const { ctx } = dersCtx({ odeme });
    const gets = [], base = ctx.kv.get.bind(ctx.kv);
    ctx.kv.get = async (k) => { gets.push(k); return broken(k, () => base(k)); };
    const data = await buildPanel({ ...ctx, cache: null }, src);
    return { data, gets, kinds: data.upcoming.map((u) => u.kind) };
  };
  const ok = await run((k, read) => read());
  assert.deepEqual(ok.data.upcomingMissing, []);
  assert.deepEqual([...new Set(ok.kinds)].sort(), ["hatirlatma", "odeme", "tarih"]);
  assert.equal(new Set(ok.gets).size, ok.gets.length);
  const fail = (key, v) => (k, read) => { if (k !== key) return read(); if (v instanceof Error) throw v; return v; };
  for (const [broken, missing, gone] of [
    [fail("odeme", new Error("kv")), ["ödemeler"], "odeme"],
    [fail("mem:notes", "{bozuk"), ["hafıza (tarihler ve sınavlar)"], "tarih"],
    [fail("harcama:2026-11", new Error("kv")), ["ödemeler"], null],   // ödeme yine görünür, eksik olabileceği söylenir
  ]) {
    const r = await run(broken);
    assert.deepEqual(r.data.upcomingMissing, missing);
    assert.ok(r.kinds.includes("hatirlatma"), "okunabilen kayıt kalır");
    if (gone) assert.ok(!r.kinds.includes(gone));
    // Ek okuma yok: yalnız normal turun anahtarları, her biri bir kez (ödeme okunamazsa harcama ayı hiç okunmaz)
    assert.deepEqual(r.gets.filter((k) => !ok.gets.includes(k)), []);
    assert.equal(new Set(r.gets).size, r.gets.length);
  }
});

test("panel Yaklaşanlar: okunamayan kaynak notu textContent ile, boş listede de yazılır", () => {
  assert.match(PANEL_HTML, /var gone = data\.upcomingMissing \|\| \[\]/);
  assert.match(PANEL_HTML, /el\("div", "empty", "Okunamadı: " \+ gone\.join\(", "\)/);
  assert.match(PANEL_HTML, /Okunabilen kayıtlarda yaklaşan bir şey yok\./);
});

test("panel ana ekran: Yaklaşan hücresi okunamayan kaynağı söyler, ilk kaydı korur, boşken 'Boş' demez", () => {
  assert.match(PANEL_HTML, /upGone = \(data\.upcomingMissing \|\| \[\]\)\.length > 0/);
  assert.match(PANEL_HTML, /put\("kYakin", up \? up\.text : upGone \? "\?" : "Boş"/, "ilk kayıt yerinde; eksik ve boşken kesin boş yok");
  assert.match(PANEL_HTML, /upGone \? "eksik kaynak" : KINDS\[up\.kind\]/);
  assert.match(PANEL_HTML, /upGone \? "Kayıtlar okunamadı" : "Tarih ya da randevu yok"/);
});

test("menü ana ekranın üstünde açılır, dar telefonda alt çubuk taşmaz, bölüm yana kayıp kalmaz", () => {
  assert.match(PANEL_HTML, /\n\.top \{ position: relative; z-index: 40;/, "açılış animasyonu katman açıyor; z-index olmazsa menü altta kalıp basılamaz olur");
  assert.match(PANEL_HTML, /\.dockin \{[^}]*minmax\(0, 1fr\)/, "320 pikselde mikrofon ekrandan taşmasın");
  assert.match(PANEL_HTML, /\.stage \{[^}]*overflow: clip;/, "hidden programla kaydırılabilir, clip kaydırılamaz");
});

test("internet kopunca yazı hemen değişir, silme hatası söylenir, kapanınca odak geri döner", () => {
  assert.match(PANEL_HTML, /addEventListener\("offline", function \(\) \{ online\(false\); \}\)/);
  assert.match(PANEL_HTML, /b\.textContent = label; note\("Jarvis'e ulaşılamadı/);
  assert.match(PANEL_HTML, /homeFocus\.focus\(\{ preventScroll: true \}\)/);
});

test("bildirim denemesi sürerken yazı silinmez", () => {
  assert.match(PANEL_HTML, /pushReport\("Bu cihazda bildirim deneniyor…", true\);/);
  assert.match(PANEL_HTML, /if \(!keep\) noteTimer = setTimeout/);
});

test("bildirim aboneliği Chrome'un kendi yeniden denemesini bekler", () => {
  assert.match(PANEL_HTML, /SUBSCRIBE_MS=45000;/);
  assert.equal(PANEL_HTML.split("pushWait(manager.subscribe(options), SUBSCRIBE_MS)").length - 1, 2);
});

test("mikrofon yazı satırında değil: kutunun yanında yalnız gönder durur", () => {
  const form = PANEL_HTML.match(/<form class="composer"[\s\S]*?<\/form>/)[0];
  assert.match(form, /class="send"/);
  assert.doesNotMatch(form, /id="mic"/);
  assert.match(PANEL_HTML, /<div class="tools">[\s\S]*?id="tram"[\s\S]*?id="mic"[\s\S]*?<form class="composer"/);
});

test("mikrofon: 'Dinliyorum' ses gelince yazılır; bitirme dokunuşundan sonraki son hece kayda girer", async () => {
  const v = voicePage([{ text: "yarın ne dersler var" }]);
  await settle();
  const durum = () => v.page.el("micState").textContent, kayitta = () => v.page.el("mic").classList.contains("rec");
  v.fire("mic", "pointerdown");
  await settle();
  assert.match(durum(), /Mikrofon açılıyor/);
  assert.equal(kayitta(), false, "ses gelmeden kayıt ışığı yanmaz");
  v.feed(0.2, 8);
  assert.match(durum(), /Dinliyorum/);
  assert.equal(kayitta(), true);
  await new Promise((r) => setTimeout(r, 650));
  v.fire("mic", "pointerdown");
  assert.equal(v.streams[0].stopped, false, "son hece için mikrofon biraz daha açık");
  v.feed(0.2, 2);
  v.fire("mic", "pointerdown");   // çift dokunuş ikinci kez bitirmez
  v.runTimer(300);
  await settle();
  assert.equal(v.sent.length, 1);
  assert.equal(v.sent[0].size, 44 + 2 * Math.floor(10 * 4096 / 3), "dokunuştan sonraki 2 parça da gider");
  assert.ok(v.streams[0].stopped);
});

test("mikrofon: bitirme dokunuşundan hemen sonra küreye dokunmak ya da uygulamadan çıkmak yazdırmayı bozmaz", async () => {
  for (const kes of ["core", "gizle"]) {
    const v = voicePage([{ text: "yarın ne dersler var" }]);
    await settle();
    v.page.el("chatInput").value = "";
    v.fire("mic", "pointerdown");
    await settle();
    v.feed(0.2, 8);
    await new Promise((r) => setTimeout(r, 650));
    v.fire("mic", "pointerdown");
    if (kes === "core") { v.fire("core", "click"); v.runTimer(300); } else { v.page.doc.hidden = true; v.page.docOn.forEach(([t, fn]) => { if (t === "visibilitychange") fn(); }); }
    await settle();
    assert.deepEqual(v.urls, ["/panel/voice?yazi=1&son=1"], kes);
    assert.equal(v.page.el("chatInput").value, "yarın ne dersler var", kes);
  }
});

test("mikrofon: ses hiç gelmezse 4 saniyede söyler ve yeniden denenebilir; yazdırma bağlantısı asılı kalırsa kilitlenmez", async () => {
  const v = voicePage([new Promise(() => {})]);
  await settle();
  v.fire("mic", "pointerdown");
  await settle();
  v.runTimer(4000);
  assert.match(v.page.el("micState").textContent, /Mikrofonu açamadım/);
  assert.ok(v.streams[0].stopped);
  v.fire("mic", "pointerdown");
  await settle();
  assert.equal(v.streams.length, 2);
  v.feed(0.2, 8);
  await new Promise((r) => setTimeout(r, 650));
  v.fire("mic", "pointerdown");
  v.runTimer(300);
  await settle();
  assert.ok(v.page.timers.some((t) => t.ms === 60000 && /abort/.test(String(t.fn))), "istek süresi sınırlı");
});
