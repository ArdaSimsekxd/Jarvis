import test from "node:test";
import assert from "node:assert/strict";
import { cmdTarihler } from "../src/dates.js";
import { cmdGunum, cmdSimdi } from "../src/gunum.js";
import { trToMs } from "../src/logic.js";
import { MEMORY_KEY } from "../src/memory.js";
import { countdownText, daysLeft, examPassed, isExam, upcomingExams } from "../src/sinav.js";

// Bütün dersler ve tarihler uydurmadır. "Bugün" 2026-12-31 Perşembe.
const at = (h, m = 0, d = 31) => trToMs(2026, 12, d, h, m);
const note = (id, day, title, time = "") => ({ id, kind: "tarih", day, title, ...(time ? { time } : {}), text: `${title}: ${day}. Kaynak: mail` });

test("sınav: kelime başı kontrolü, revize ve finalist sınav değildir", () => {
  for (const t of ["XX101 vizesi", "Ara Sınav", "Final sınavı", "Finaller başlıyor", "Quiz 2", "Bütünleme", "Midterm"]) {
    assert.ok(isExam(note(1, "2027-01-02", t)), t);
  }
  for (const t of ["Proje revize teslimi", "Televizyon programı", "Finalist açıklaması", "Proje teslimi", "Konser"]) {
    assert.ok(!isExam(note(1, "2027-01-02", t)), t);
  }
  assert.ok(!isExam({ kind: "not", day: "2027-01-02", title: "Vize" }), "tarih notu olmalı");
});

test("sınav: gün sayısı ve geri sayım yazısı", () => {
  assert.equal(daysLeft("2026-12-31", at(23)), 0);
  assert.equal(daysLeft("2027-01-03", at(0, 5)), 3);
  assert.equal(countdownText(note(1, "2026-12-31", "Vize", "15:00"), at(9)), "bugün 15:00");
  assert.equal(countdownText(note(1, "2027-01-01", "Vize"), at(9)), "yarın");
  assert.equal(countdownText(note(1, "2027-01-03", "Vize"), at(9)), "3 gün sonra");
});

test("sınav: saati geçmiş bugünkü sınav listelenmez; saatsiz olan gün boyu kalır", () => {
  assert.ok(examPassed(note(1, "2026-12-31", "Vize", "10:00"), at(14)));
  assert.ok(!examPassed(note(1, "2026-12-31", "Vize", "16:00"), at(14)));
  assert.ok(!examPassed(note(1, "2026-12-31", "Vize"), at(23)));
  const list = upcomingExams([note(1, "2026-12-31", "Vize A", "10:00"), note(2, "2027-01-20", "Vize B"), note(3, "2027-01-02", "Final C"), note(4, "2026-12-30", "Quiz D")], at(14), 7);
  assert.deepEqual(list.map((n) => n.id), [3]);
});

// Günüm bağlamı: 14:00-15:00 ders, KV'de fitness yok, hafızada verilen notlar
function make(notes, homework = []) {
  const kv = { get: async (k) => (k === MEMORY_KEY ? JSON.stringify({ notes }) : null) };
  return {
    now: at(9), chatId: 4, canvas: true, kv,
    schedule: { 4: [{ code: "EE1", start: "14:00", end: "15:00", room: "A" }] },
    homework: async () => homework,
    reminders: { pending: async () => [] },
  };
}

test("günüm: 7 gün içindeki sınav üstte, çalışma bloğu sınava", async () => {
  const text = await cmdGunum("", make([note(1, "2027-01-02", "XX101 vizesi", "10:00"), note(2, "2027-01-15", "YY202 finali")]));
  assert.match(text, /🎓 XX101 vizesi · 2 gün sonra 10:00/);
  assert.doesNotMatch(text, /YY202/);
  assert.match(text, /💡 09:00–09:45 · XX101 vizesi için çalışabilirsin/);
});

test("günüm: sınavdan önce teslimi olan ödev önceliğini korur", async () => {
  const hw = [{ due: at(20), course: "ZZ", name: "Rapor" }];
  const text = await cmdGunum("", make([note(1, "2027-01-02", "XX101 vizesi")], hw));
  assert.match(text, /💡 .*ZZ Rapor için çalışabilirsin/);
  const late = [{ due: at(20, 0, 33), course: "ZZ", name: "Rapor" }];   // 2 Ocak 20:00, sınavdan sonra
  assert.match(await cmdGunum("", make([note(1, "2027-01-02", "XX101 vizesi")], late)), /💡 .*XX101 vizesi için/);
});

test("günüm: bugünkü sınavda blok sınav saatini geçmez, saati geçince önerilmez", async () => {
  const ctx = make([note(1, "2026-12-31", "XX101 vizesi", "09:40")]);
  const text = await cmdGunum("", ctx);
  assert.match(text, /09:40  🎓 XX101 vizesi/);
  assert.doesNotMatch(text, /💡/, "09:00 ile 09:40 arasına 45 dakika sığmaz");
  ctx.now = at(10);
  const after = await cmdGunum("", ctx);
  assert.doesNotMatch(after, /🎓|vizesi için/);
});

test("şimdi ne yapayım: yakın sınav, sonraki ödevin önüne geçer", async () => {
  const hw = [{ due: at(20, 0, 34), course: "ZZ", name: "Rapor" }];
  const text = await cmdSimdi("", make([note(1, "2027-01-01", "XX101 vizesi")], hw));
  assert.match(text, /🎓 XX101 vizesi · yarın[^]*💡 <b>09:00–09:45<\/b> arası bu sınava çalışabilirsin/);
  assert.match(await cmdSimdi("", make([note(1, "2027-01-08", "XX101 vizesi")], hw)), /Rapor/, "3 günden uzak sınav öne geçmez");
});

test("tarihler: sınav notunda kalan gün, diğer notlar değişmez", async () => {
  const notes = [note(1, "2027-01-03", "XX101 vizesi"), note(2, "2027-01-01", "Konser"), note(3, "2026-12-31", "Quiz", "08:00")];
  const text = await cmdTarihler("", make(notes));
  assert.match(text, /XX101 vizesi: 2027-01-03 <i>\(3 gün kaldı\)<\/i>/);
  assert.match(text, /Konser: 2027-01-01\n/);
  assert.doesNotMatch(text, /Quiz[^\n]*<i>/, "saati geçen sınava geri sayım yazılmaz");
});

// İnceleme düzeltmesi: başvuru, teslim, proje ve yarışma tarihleri sınav sayılmaz
test("sınav: final/sınav kelimesi geçse de başvuru ve teslim tarihleri sınav değildir", () => {
  for (const t of ["TEKNOFEST Finali son başvuru", "KPSS sınav başvurusu son gün", "Final projesi teslimi", "Yarışma finali"]) assert.equal(isExam(note(1, "2027-01-02", t)), false, t);
  for (const t of ["XX101 Vize", "MAT101 final sınavı", "Quiz 2"]) assert.equal(isExam(note(1, "2027-01-02", t)), true, t);
});
