import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import {
  MAX_PANEL_AUDIO, PANEL_KEY, announcementCards, buildPanel, cmdPanel, isWav, greeting, handlePanel, homeworkItems, lessonDays, mailList, menuItems, upcomingItems,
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
    notes: [{ kind: "tarih", day: "2026-11-24", text: "Staj başvurusu: Salı 24.11. Kaynak: mail" }, { kind: "tarih", day: "2026-11-01", text: "eski" }, { kind: "not", text: "x" }],
    reminders: [{ at: NOW + H, text: "Hocaya mail at" }, { at: NOW + 2 * H, text: "📅 Staj (1 gün önce)", ev: 5 }, { at: NOW - H, text: "geçmiş" }],
    fitness: [{ startMs: NOW + 30 * H, start: "13:00", end: "14:30" }],
  }, NOW);
  assert.deepEqual(items.map((i) => [i.kind, i.text]), [
    ["hatirlatma", "Hocaya mail at"], ["fitness", "Fitness 13:00–14:30"], ["tarih", "Staj başvurusu: Salı 24.11"],
  ]);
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

  assert.deepEqual(menuItems({ days: { "2026-11-22": { "Çorba": "Mercimek", "Öğle": ["Pilav"], Kalori: 900 } } }, NOW), ["Çorba: Mercimek", "Öğle: Pilav"]);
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

function runPage({ stored = null, fetch }) {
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
      getElementById: el, body: fakeEl("body"), hidden: false,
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
  };
  sandbox.window = sandbox;
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(PANEL_HTML)[1], sandbox);
  return { el, store, timers };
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
  const none = runPage({ fetch: async () => assert.fail("anahtarsız istek atılmaz") });
  await settle();
  assert.ok(!none.el("gate").classList.contains("hidden") && !none.el("gate").classList.contains("wait"));

  const { ctx } = panelCtx();
  const old = runPage({ stored: "eski-anahtar", fetch: async (url, opts) => handlePanel(new Request(`https://jarvis.x.workers.dev${url}`, opts), ctx, SRC) });
  await settle();
  assert.ok(!old.el("gate").classList.contains("hidden") && !old.el("gate").classList.contains("wait"), "yenilenmiş anahtar: kod kutusu");
  assert.equal(old.store.get("jarvis-panel-key"), undefined, "geçersiz anahtar silinir");
  assert.match(old.el("gateText").textContent, /artık geçerli değil/);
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

test("panelde mikrofon düğmesi var, kayıt WAV olarak gider", async () => {
  const { PANEL_HTML } = await import("../src/panel_page.js");
  assert.match(PANEL_HTML, /id="mic"/);
  assert.match(PANEL_HTML, /"\/panel\/voice"/);
  assert.match(PANEL_HTML, /str\(8, "WAVE"\)/);
});
