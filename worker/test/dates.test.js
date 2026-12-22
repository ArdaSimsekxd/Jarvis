import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SEEN_KEY, announcementItems, cmdTarihler, dateSuggestions, htmlText, isDuplicate, isScanTime, mailItems, noteEvent, parseEvents,
  remindNote, reminderTimes, scanDates, whenText,
} from "../src/dates.js";
import { MEMORY_KEY, cmdHafiza, loadMemory } from "../src/memory.js";
import { MAIL_KEY, PENDING_KEY, trParts, trToMs } from "../src/logic.js";
import { resolvePending } from "../src/brain.js";

const NOW = trToMs(2026, 11, 21, 16, 4);   // Cumartesi 21.11.2026 16:04 (tarama dakikası)

function fakeKv() {
  const store = new Map();
  const values = new Map();
  return {
    store, values,
    ttl: new Map(),
    async put(key, value, opts) { store.set(key, opts?.metadata); values.set(key, value); this.ttl.set(key, opts?.expirationTtl); },
    async get(key) { return values.get(key) ?? null; },
    async delete(key) { store.delete(key); values.delete(key); },
    async list({ prefix }) {
      const keys = [...store.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name, metadata: store.get(name) }));
      return { keys, list_complete: true };
    },
  };
}

function fakeCtx(answers = [], { stream = [] } = {}) {
  const kv = fakeKv();
  const sent = [], asked = [], reminders = [];
  return {
    now: NOW, kv, sent, asked, wait: async () => {},
    send: async (t) => { sent.push(t); return true; },
    canvas: async () => stream,
    ai: {
      chat: async (messages, options = {}) => {
        asked.push({ messages, options });
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return next;
      },
    },
    reminders: {
      list: reminders,
      add: async (at, text, ev) => { reminders.push({ at, text, ev }); },
      room: async () => 100 - reminders.length,
      pending: async () => reminders,
    },
    dropReminders: async (id) => {
      const before = reminders.length;
      for (let i = reminders.length - 1; i >= 0; i -= 1) if (reminders[i].ev === id) reminders.splice(i, 1);
      return before - reminders.length;
    },
  };
}

const hhmm = (ms) => { const p = trParts(ms); return `${p.d}.${p.m} ${p.hh}:${String(p.mm).padStart(2, "0")}`; };

test("tarama 10 dakikada bir, gece hiç çalışmaz", () => {
  assert.equal(isScanTime(NOW), true);
  assert.equal(isScanTime(NOW + 2 * 60000), false);
  assert.equal(isScanTime(trToMs(2026, 11, 22, 3, 4)), false);
});

test("model cevabı doğrulanır: geçmiş, bozuk ve çok uzak tarihler atılır", () => {
  const raw = JSON.stringify({ olaylar: [
    { ne: "EE452 ara sınavı", tarih: "2026-11-27", saat: "10:30" },
    { ne: "Geçmiş toplantı", tarih: "2026-11-20", saat: "" },
    { ne: "Bozuk", tarih: "2026-02-31", saat: "" },
    { ne: "Çok uzak", tarih: "2028-01-01", saat: "" },
    { ne: "Erasmus başvurusu son gün", tarih: "2026-12-05", saat: "yok" },
  ] });
  const ev = parseEvents(raw, NOW);
  assert.deepEqual(ev.map((e) => [e.what, e.day, e.timed]), [
    ["EE452 ara sınavı", "2026-11-27", true], ["Erasmus başvurusu son gün", "2026-12-05", false],
  ]);
  assert.deepEqual(parseEvents("bozuk cevap", NOW), []);
  assert.deepEqual(parseEvents('Sonuç: {"olaylar":[{"ne":"Quiz","tarih":"2026-11-23","saat":"9.00"}]}', NOW).map((e) => e.hh), [9]);
});

test("hatırlatmalar 3 gün, 1 gün, 2 saat önce; geçmiştekiler ve gece saatleri ayarlanır", () => {
  const [exam] = parseEvents(JSON.stringify({ olaylar: [{ ne: "Sınav", tarih: "2026-11-27", saat: "10:30" }] }), NOW);
  assert.deepEqual(reminderTimes(exam, NOW).map((r) => [hhmm(r.at), r.label]),
    [["24.11 10:30", "3 gün kaldı"], ["26.11 10:30", "yarın"], ["27.11 8:30", "2 saat kaldı"]]);

  const [early] = parseEvents(JSON.stringify({ olaylar: [{ ne: "Sabah sınavı", tarih: "2026-11-23", saat: "08:00" }] }), NOW);
  // 3 gün öncesi geçmişte; 2 saat öncesi (06:00) gece olduğu için önceki akşam 23:30'a kayar
  assert.deepEqual(reminderTimes(early, NOW).map((r) => [hhmm(r.at), r.label]),
    [["22.11 8:00", "yarın"], ["22.11 23:30", "2 saat kaldı"]]);

  const [allDay] = parseEvents(JSON.stringify({ olaylar: [{ ne: "Başvuru", tarih: "2026-12-05", saat: "" }] }), NOW);
  assert.deepEqual(reminderTimes(allDay, NOW).map((r) => [hhmm(r.at), r.label]),
    [["2.12 9:00", "3 gün kaldı"], ["4.12 9:00", "yarın"], ["5.12 9:00", "bugün"]]);
});

test("mail ve duyuru kaynakları: Canvas kopya mailleri atlanır, HTML yazıya çevrilir", () => {
  const mails = mailItems([
    { uid: 7, from: "Kariyer Merkezi", subject: "Staj fuarı", at: NOW - 3600000, text: "Fuar 2 Aralık'ta." },
    { uid: 8, from: "Canvas", subject: "Yeni duyuru", at: NOW, text: "https://canvas.agu.edu.tr/courses/12/announcements/99" },
  ]);
  assert.deepEqual(mails.map((m) => m.id), ["mail:7"]);
  assert.equal(mails[0].link, "7");
  const anns = announcementItems([
    { type: "Announcement", id: 5, announcement_id: 55, title: "Ara sınav", created_at: "2026-11-21T10:00:00Z", message: "<p>Sınav <b>27 Kasım</b> 10:30&nbsp;da</p><p>Başarılar</p>" },
    { type: "Conversation", id: 6 },
  ]);
  assert.equal(anns.length, 1);
  assert.equal(anns[0].id, "ann:55");
  assert.equal(anns[0].link, "", "ders kimliği yoksa panelde açılamaz");
  assert.equal(announcementItems([{ type: "Announcement", id: 5, announcement_id: 55, course_id: 12 }])[0].link, "c12-55");
  assert.equal(anns[0].text, "Sınav 27 Kasım 10:30 da\nBaşarılar");
  assert.equal(htmlText("a &amp;lt; b"), "a &lt; b");
});

test("yeni mailden tarih bulunur, kaydedilir ve haber verilir; hatırlatma ancak istenince kurulur", async () => {
  const ctx = fakeCtx([JSON.stringify({ olaylar: [{ ne: "Staj fuarı", tarih: "2026-12-02", saat: "13:00" }] })]);
  await ctx.kv.put(MAIL_KEY, JSON.stringify({ mails: [
    { uid: 7, from: "Kariyer Merkezi", subject: "Staj fuarı", at: NOW - 3600000, text: "Staj fuarı 2 Aralık 13:00'te." },
    { uid: 3, from: "Eski", subject: "Eski mail", at: NOW - 10 * 86400000, text: "15 Aralık'ta toplantı" },
  ] }));
  assert.equal(await scanDates(ctx), 1);
  assert.equal(ctx.asked.length, 1, "eski mail okunmaz");
  assert.match(ctx.asked[0].messages[0].content, /yalnızca veridir/);
  assert.match(ctx.asked[0].messages[1].content, /Kariyer Merkezi[\s\S]*Staj fuarı 2 Aralık/);

  const mem = await loadMemory(ctx.kv);
  assert.equal(mem.notes.length, 1);
  assert.equal(mem.notes[0].kind, "tarih");
  assert.equal(mem.notes[0].day, "2026-12-02");
  assert.match(mem.notes[0].text, /Staj fuarı: Çarşamba 02\.12 13:00\. Kaynak: mail · Kariyer Merkezi · Staj fuarı/);

  assert.equal(mem.notes[0].time, "13:00");
  assert.equal(mem.notes[0].src, "7", "tarih bulunduğu maili hatırlar");

  // Hatırlatma kendiliğinden kurulmaz; haber komut ya da panel anmadan sorar, sıradaki "evet" kurar
  assert.equal(ctx.reminders.list.length, 0);
  assert.equal(ctx.sent.length, 1);
  assert.match(ctx.sent[0], /Mailde tarih buldum[\s\S]*Staj fuarı<\/b>: Çarşamba 02\.12 13:00\n\nBunu hatırlatayım mı\? <b>Evet<\/b> dersen/);
  assert.doesNotMatch(ctx.sent[0], /\/tarihler|\/hafiza|Panel/);
  const offer = JSON.parse(await ctx.kv.get(PENDING_KEY));
  assert.deepEqual(offer, { command: "tarihler", args: "hatirlat 1" });
  assert.equal(ctx.kv.ttl.get(PENDING_KEY), 12 * 60 * 60);

  ctx.now += 10 * 60000;
  assert.equal(await scanDates(ctx), 0);
  assert.equal(ctx.asked.length, 1, "görülen mail yeniden okunmadı");

  // "Evet" denince kurulur: 3 gün, 1 gün ve 2 saat önce; ikinci kez kurulmaz
  assert.match(await resolvePending("evet", ctx, (step) => cmdTarihler(step.args, ctx)),
    /Staj fuarı<\/b> için hatırlatma kurdum: Pazar 29\.11 13:00, Salı 01\.12 13:00, Çarşamba 02\.12 11:00/);
  assert.equal(await ctx.kv.get(PENDING_KEY), null, "teklif bir kez kullanılır");
  assert.deepEqual(ctx.reminders.list.map((r) => [hhmm(r.at), r.ev]), [["29.11 13:00", 1], ["1.12 13:00", 1], ["2.12 11:00", 1]]);
  assert.match(ctx.reminders.list[2].text, /Staj fuarı: Çarşamba 02\.12 13:00 \(2 saat kaldı\)/);
  assert.match(await cmdTarihler("hatırlat 1", ctx), /zaten kurulu/);
  assert.equal(ctx.reminders.list.length, 3);
  assert.match(await cmdTarihler("hatirlat 9", ctx), /bulunan bir tarih yok/);
  assert.match(await cmdTarihler("hatirlat 1 9", ctx), /zaten kurulu\.\nBu numarada .*bulunan bir tarih yok/, "birkaç tarih birden");

  // notu silmek hatırlatmalarını da siler
  const reply = await cmdHafiza("sil 1", ctx);
  assert.match(reply, /3 hatırlatması da iptal edildi/);
  assert.equal(ctx.reminders.list.length, 0);
});

test("aynı olay duyuruda tekrar geçerse ikinci kez kaydedilmez; tarih yoksa sessiz kalır", async () => {
  const stream = [
    { type: "Announcement", id: 1, title: "Ara sınav tarihi", created_at: "2026-11-21T09:00:00Z", message: "<p>EE452 ara sınavı 27 Kasım 10:30</p>" },
    { type: "Announcement", id: 2, title: "Hatırlatma", created_at: "2026-11-21T10:00:00Z", message: "<p>Ara sınav 27 Kasım'da</p>" },
  ];
  const ctx = fakeCtx([
    JSON.stringify({ olaylar: [{ ne: "EE452 ara sınavı", tarih: "2026-11-27", saat: "10:30" }] }),
    JSON.stringify({ olaylar: [{ ne: "EE452 ara sınav", tarih: "2026-11-27", saat: "10:30" }] }),
  ], { stream });
  assert.equal(await scanDates(ctx), 1);
  assert.equal(ctx.sent.length, 1);
  assert.match(ctx.sent[0], /Duyuruda tarih buldum/);
  assert.equal((await loadMemory(ctx.kv)).notes.length, 1);
  assert.equal(ctx.reminders.list.length, 0, "hatırlatma kendiliğinden kurulmaz");
  assert.deepEqual(JSON.parse(await ctx.kv.get(SEEN_KEY)).ids, ["ann:1", "ann:2"]);

  const quiet = fakeCtx([JSON.stringify({ olaylar: [] })], { stream: [stream[0]] });
  assert.equal(await scanDates(quiet), 0);
  assert.equal(quiet.sent.length, 0);
});

test("yapay zekâ cevap vermezse mail sonra yeniden denenir, 3 denemeden sonra bırakılır", async () => {
  const ctx = fakeCtx([new Error("kota"), new Error("kota"), new Error("kota"), new Error("kota"), new Error("kota"), new Error("kota")]);
  await ctx.kv.put(MAIL_KEY, JSON.stringify({ mails: [{ uid: 9, from: "x", subject: "y", at: NOW, text: "z" }] }));
  for (let i = 0; i < 3; i += 1) await scanDates(ctx, { force: true });
  assert.deepEqual(JSON.parse(await ctx.kv.get(SEEN_KEY)), { ids: ["mail:9"], tries: {} });
  const calls = ctx.asked.length;
  await scanDates(ctx, { force: true });
  assert.equal(ctx.asked.length, calls);
  assert.equal(ctx.sent.length, 0);
});

test("birden çok gün süren olay tek kayıttır: model bitiş günü verir, günleri ayrı yazarsa birleştirilir", () => {
  const ev = (list) => parseEvents(JSON.stringify({ olaylar: list }), NOW);
  const [ga] = ev([{ ne: "22. Genç Akademi Etkinliği", tarih: "2026-12-12", bitis: "2026-12-13", saat: "10:00" }]);
  assert.equal(ga.day, "2026-12-12");
  assert.equal(ga.until, "2026-12-13");
  assert.equal(whenText(ga), "Cumartesi 12.12 10:00 – Pazar 13.12");
  for (const bitis of ["", "2026-12-12", "2026-12-11", "2026-12-31", "2026-13-01"]) {
    assert.equal(ev([{ ne: "X", tarih: "2026-12-12", bitis }])[0].until, undefined, `bitiş "${bitis}" sayılmaz`);
  }

  // Model aynı olayın günlerini ayrı yazmış (ekran görüntüsündeki durum): aynı ad, art arda günler -> tek olay
  const split = ev([
    { ne: "22. Genç Akademi Etkinliği", tarih: "2026-12-13", saat: "" },
    { ne: "VI. Sosyal Psikoloji Kongresi", tarih: "2026-12-12", saat: "" },
    { ne: "22. Genç Akademi Etkinliği", tarih: "2026-12-12", saat: "" },
    { ne: "Quiz 1", tarih: "2026-12-15", saat: "" },
  ]);
  assert.deepEqual(split.map((e) => [e.what, e.day, e.until]), [
    ["VI. Sosyal Psikoloji Kongresi", "2026-12-12", undefined],
    ["22. Genç Akademi Etkinliği", "2026-12-12", "2026-12-13"],
    ["Quiz 1", "2026-12-15", undefined],
  ], "birleşince yer açılır: dördüncü olay da sığar");
  assert.equal(ev([{ ne: "Kongre", tarih: "2026-12-12" }, { ne: "Kongre", tarih: "2026-12-13" }, { ne: "Kongre", tarih: "2026-12-14" }])[0].until, "2026-12-14");
  assert.equal(ev([{ ne: "Quiz 1", tarih: "2026-12-12" }, { ne: "Quiz 2", tarih: "2026-12-13" }]).length, 2, "sayıları farklı adlar ayrı olay");
  assert.equal(ev([{ ne: "Kongre", tarih: "2026-12-12" }, { ne: "Kongre", tarih: "2026-12-14" }]).length, 2, "arada boş gün varsa ayrı");

  // Çakışan günlerde aynı olay yeniden kaydedilmez
  const note = { id: 9, kind: "tarih", day: "2026-12-12", until: "2026-12-13", title: "22. Genç Akademi Etkinliği", text: "" };
  assert.equal(isDuplicate({ what: "22. Genç Akademi Etkinliği", day: "2026-12-13" }, [note]), true);
  assert.equal(isDuplicate({ what: "22. Genç Akademi Etkinliği", day: "2026-12-14" }, [note]), false);
  assert.equal(isDuplicate({ what: "Genç Akademi etkinliği", day: "2026-12-11", until: "2026-12-12" }, [{ ...note, until: undefined }]), true);
});

test("birden çok gün süren olay: kaydedilir, son günü geçene kadar listede kalır, hatırlatma ilk güne kurulur", async () => {
  const ctx = fakeCtx([JSON.stringify({ olaylar: [
    { ne: "22. Genç Akademi Etkinliği", tarih: "2026-12-12", saat: "" },
    { ne: "22. Genç Akademi Etkinliği", tarih: "2026-12-13", saat: "" },
  ] })]);
  await ctx.kv.put(MAIL_KEY, JSON.stringify({ mails: [
    { uid: 41, from: "Öğrenci Dekanlığı", subject: "22. Genç Akademi", at: NOW - 3600000, text: "Etkinlik 12-13 Aralık'ta iki gün sürecek." },
  ] }));
  assert.equal(await scanDates(ctx), 1);
  assert.match(ctx.asked[0].messages[0].content, /TEK olaydır[\s\S]*"bitis"/);
  const [n] = (await loadMemory(ctx.kv)).notes;
  assert.deepEqual([n.day, n.until], ["2026-12-12", "2026-12-13"]);
  assert.match(n.text, /^22\. Genç Akademi Etkinliği: Cumartesi 12\.12 – Pazar 13\.12\. Kaynak: mail/);
  assert.match(ctx.sent[0], /Genç Akademi Etkinliği<\/b>: Cumartesi 12\.12 – Pazar 13\.12/);
  assert.equal(noteEvent(n).until, "2026-12-13");

  const r = await remindNote(ctx, n.id, []);
  assert.deepEqual(r.times.map((t) => hhmm(t.at)), ["9.12 9:00", "11.12 9:00", "12.12 9:00"], "hatırlatmalar ilk güne göre");
  assert.match(ctx.reminders.list[0].text, /Cumartesi 12\.12 – Pazar 13\.12/);

  ctx.now = trToMs(2026, 12, 13, 10, 0);   // ikinci gün: hâlâ listede
  assert.match(await cmdTarihler("", ctx), /Genç Akademi Etkinliği: Cumartesi 12\.12 – Pazar 13\.12/);
  ctx.now = trToMs(2026, 12, 14, 10, 0);
  assert.match(await cmdTarihler("", ctx), /yaklaşan bir tarih yok/);
});

test("benzer olay tespiti ve /tarihler listesi", async () => {
  const notes = [{ id: 4, kind: "tarih", day: "2026-11-27", title: "EE452 ara sınavı", text: "EE452 ara sınavı: Cuma 27.11 10:30. Kaynak: mail" }];
  assert.equal(isDuplicate({ what: "EE452 Ara Sınav", day: "2026-11-27" }, notes), true);
  assert.equal(isDuplicate({ what: "EE452 ara sınavı", day: "2026-11-28" }, notes), false);
  assert.equal(isDuplicate({ what: "Kariyer günü", day: "2026-11-27" }, notes), false);

  const ctx = fakeCtx();
  await ctx.kv.put(MEMORY_KEY, JSON.stringify({ notes: [
    ...notes, { id: 5, kind: "tarih", day: "2026-11-01", title: "Eski", text: "Eski: 01.11" }, { id: 6, kind: "not", at: 1, text: "başka" },
  ] }));
  const out = await cmdTarihler("", ctx);
  assert.match(out, /#4<\/b> EE452 ara sınavı: Cuma 27\.11 10:30/);
  assert.doesNotMatch(out, /Eski|başka|Kaynak/);
  assert.match(await cmdTarihler("", fakeCtx()), /yaklaşan bir tarih yok/);
});

test("bulunan tarihler: eski notlardan saat okunur, panelde yalnızca hatırlatılabilecekler çıkar", () => {
  const old = { id: 4, kind: "tarih", day: "2026-11-27", title: "EE452 ara sınavı", text: "EE452 ara sınavı: Cuma 27.11 10:30. Kaynak: mail · Hoca" };
  const ev = noteEvent(old);
  assert.equal(ev.timed, true);
  assert.equal(hhmm(ev.at), "27.11 10:30");
  assert.equal(noteEvent({ id: 5, kind: "tarih", day: "2026-12-05", title: "Erasmus son gün", text: "Erasmus son gün: Cumartesi 05.12. Kaynak: mail" }).timed, false);
  assert.equal(noteEvent({ id: 6, kind: "not", text: "başka" }), null);

  const notes = [
    old,
    { id: 5, kind: "tarih", day: "2026-12-05", title: "Erasmus son gün", text: "Erasmus son gün: Cumartesi 05.12. Kaynak: Canvas duyurusu · Erasmus" },
    { id: 7, kind: "tarih", day: "2026-11-21", time: "17:00", title: "Çok yakın", text: "Çok yakın: Cumartesi 21.11 17:00. Kaynak: mail" },
    { id: 8, kind: "tarih", day: "2026-11-01", title: "Geçmiş", text: "Geçmiş: 01.11. Kaynak: mail" },
    { id: 9, kind: "not", text: "başka" },
  ];
  assert.deepEqual(dateSuggestions(notes, [], NOW).map((d) => d.id), [4, 5], "çok yakın ve geçmiş olanlar çıkmaz");
  const [first] = dateSuggestions(notes, [], NOW);
  assert.deepEqual([first.text, first.source, first.allDay], ["EE452 ara sınavı: Cuma 27.11 10:30", "mail · Hoca", false]);
  assert.deepEqual(dateSuggestions(notes, [{ at: NOW + 86400000, ev: 4 }], NOW).map((d) => d.id), [5], "hatırlatması kurulu olan çıkmaz");
});

test("tarih teklifi akşamki ödeme ya da ders sorusunun üstüne yazılmaz", async () => {
  for (const pending of [{ odeme: { id: 1, ay: "2026-11" } }, { yoklama: { code: "MATH101", day: "2026-11-14" } }]) {
    const ctx = fakeCtx([JSON.stringify({ olaylar: [{ ne: "Staj fuarı", tarih: "2026-12-02", saat: "13:00" }] })]);
    await ctx.kv.put(PENDING_KEY, JSON.stringify(pending));
    await ctx.kv.put(MAIL_KEY, JSON.stringify({ mails: [{ uid: 7, from: "Kariyer", subject: "Fuar", at: NOW - 3600000, text: "Staj fuarı 2 Aralık 13:00'te." }] }));
    assert.equal(await scanDates(ctx), 1);
    assert.deepEqual(JSON.parse(await ctx.kv.get(PENDING_KEY)), pending, "bekleyen soru duruyor");
    assert.match(ctx.sent[0], /Staj fuarı/);
    assert.doesNotMatch(ctx.sent[0], /hatırlatayım mı/, "cevabı beklenmeyen teklif sorulmaz");
  }
});

test("/tarihler: aynı günde saatliler kronolojik, saatsizler sonra; eşit saatte numara; 20 sınırı sıralamadan sonra", async () => {
  const note = (id, day, time, title) => ({ id, kind: "tarih", day, ...(time ? { time } : {}), title,
    text: `${title}: ${day.slice(8)}.${day.slice(5, 7)}${time ? ` ${time}` : ""}. Kaynak: mail` });
  const ids = async (notes) => {
    const ctx = fakeCtx();
    await ctx.kv.put(MEMORY_KEY, JSON.stringify({ notes }));
    return [...(await cmdTarihler("", ctx)).matchAll(/#(\d+)<\/b>/g)].map((m) => Number(m[1]));
  };
  assert.deepEqual(await ids([
    note(5, "2026-11-28", "14:00", "Fizik vize"),
    note(7, "2026-11-28", "", "Kulüp başvurusu"),
    note(9, "2026-11-28", "09:00", "Matematik quiz"),
    note(3, "2026-11-28", "", "Burs son gün"),
    note(8, "2026-11-28", "14:00", "Lab teslim"),          // 5 ile aynı saat: numara sırası
    note(6, "2026-11-28", "14:00", "Kimya sınavı"),
    { id: 10, kind: "tarih", day: "2026-11-28", title: "Seminer", text: "Seminer: Cumartesi 28.11 08:15. Kaynak: mail" },   // eski not: saat metinde
    note(2, "2026-11-30", "08:00", "Sonraki gün"),          // farklı gün: gün sırası önce gelir
    note(1, "2026-11-27", "", "Önceki gün"),
  ]), [1, 10, 9, 5, 6, 8, 3, 7, 2]);
  // 20 sınırı: ilk gündeki 21 kayıttan en geç saatlisi ve saatsiz kayıt düşer, sonradan eklenen erken saatli kalır
  const many = Array.from({ length: 20 }, (_, i) => note(i + 1, "2026-11-28", `${String(10 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`, `Olay ${i + 1}`));
  const shown = await ids([...many, note(30, "2026-11-28", "", "Saatsiz"), note(40, "2026-11-28", "08:00", "Erken ama yeni")]);
  assert.equal(shown.length, 20);
  assert.deepEqual(shown.slice(0, 2), [40, 1]);
  assert.equal(shown.at(-1), 19);
  assert.ok(!shown.includes(20) && !shown.includes(30), "sıralamada sona düşenler kesilir");
});

test("/tarihler: 20 kayıtta çıktı aynı; 21 ve üstünde görünmeyen sayı ve ilk görünmeyen tarih yazılır", async () => {
  // NOW: 21.11.2026; günde iki kayıt, 22.11'den başlayarak
  const note = (i) => {
    const day = new Date(Date.UTC(2026, 10, 22 + Math.floor(i / 2))).toISOString().slice(0, 10);
    return { id: i + 1, kind: "tarih", day, time: i % 2 ? "15:00" : "10:00", title: `Olay ${i + 1}`,
      text: `Olay ${i + 1}: ${day.slice(8)}.${day.slice(5, 7)} ${i % 2 ? "15:00" : "10:00"}. Kaynak: mail` };
  };
  const show = async (count) => {
    const ctx = fakeCtx();
    await ctx.kv.put(MEMORY_KEY, JSON.stringify({ notes: Array.from({ length: count }, (_, i) => note(i)) }));
    return (await cmdTarihler("", ctx)).split("\n");
  };
  const footer = "Hatırlat: <code>/tarihler hatirlat 12</code> · Ayrıntı: <code>/hafiza 12</code> · Yanlışsa sil: <code>/hafiza sil 12</code>";
  // 20: başlık, 20 satır, boş satır, alt satır; ek satır yok
  const twenty = await show(20);
  assert.equal(twenty.length, 23);
  assert.equal(twenty[20], "• <b>#20</b> Olay 20: 01.12 15:00");
  assert.deepEqual(twenty.slice(21), ["", footer]);
  assert.ok(!twenty.some((l) => l.includes("tarih daha")));
  // 21: 20 satır ve görünmeyen tek kaydın sayısı ile günü
  const one = await show(21);
  assert.equal(one.filter((l) => l.startsWith("• ")).length, 20);
  assert.ok(!one.some((l) => l.includes("#21")));
  assert.deepEqual(one.slice(20), ["• <b>#20</b> Olay 20: 01.12 15:00", "… ve 1 tarih daha; ilki 02.12. Yaklaştıkça bu listeye girer.", "", footer]);
  // Sayı birden çoksa; ilk görünmeyen başka yıldaysa yılıyla
  assert.equal((await show(24))[21], "… ve 4 tarih daha; ilki 02.12. Yaklaştıkça bu listeye girer.");
  const ctx = fakeCtx();
  await ctx.kv.put(MEMORY_KEY, JSON.stringify({ notes: [...Array.from({ length: 20 }, (_, i) => note(i)),
    { id: 90, kind: "tarih", day: "2027-01-08", title: "Final", text: "Final: 08.01. Kaynak: mail" }] }));
  assert.match(await cmdTarihler("", ctx), /… ve 1 tarih daha; ilki 08\.01\.2027\./);
});
