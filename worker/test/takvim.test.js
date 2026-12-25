import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarEvents, calendarUrl, cmdTakvim, takvimRequest } from "../src/takvim.js";
import { agendaEvents, cmdGunum, withoutCalendar } from "../src/gunum.js";
import { fmtDateTime, trToMs } from "../src/logic.js";

const DAY = 86400000, D = trToMs(2026, 12, 28);   // pazartesi
const ics = (...events) => `BEGIN:VCALENDAR\r\n${events.map((e) => `BEGIN:VEVENT\r\n${e.join("\r\n")}\r\nEND:VEVENT\r\n`).join("")}END:VCALENDAR\r\n`;
const TR = "DTSTART;TZID=Europe/Istanbul:";
const when = (text, days = 7) => calendarEvents(text, D, D + days * DAY).items.map((e) => `${fmtDateTime(e.at)} ${e.ad}`);

test("takvim: tek etkinlik, UTC, başka dilim, tüm gün, satır katlama ve iptal", () => {
  const text = ics([TR + "20261228T150000", "DTEND;TZID=Europe/Istanbul:20261228T160000", "SUMMARY:Uzun\\, ad", "  devam"], ["DTSTART:20261229T060000Z", "DTEND:20261229T070000Z", "SUMMARY:Utc"],
    ["DTSTART;TZID=Europe/Berlin:20261230T100000", "SUMMARY:Berlin"], ["DTSTART;VALUE=DATE:20261231", "DTEND;VALUE=DATE:20270101", "SUMMARY:Tatil"], [TR + "20261229T100000", "SUMMARY:İptal", "STATUS:CANCELLED"], [TR + "20250101T100000", "SUMMARY:Eski"]);
  const { items } = calendarEvents(text, D, D + 7 * DAY);
  assert.deepEqual(items.map((e) => [fmtDateTime(e.at).slice(-5), e.ad, Boolean(e.gun)]), [["15:00", "Uzun, ad devam", false], ["09:00", "Utc", false], ["12:00", "Berlin", false], ["00:00", "Tatil", true]]);
});

test("takvim: tekrarlar, bitiş, sayı, atlanan ve taşınan gün", () => {
  const hafta = [TR + "20261201T100000", "DTEND;TZID=Europe/Istanbul:20261201T110000", "SUMMARY:Ders", "UID:u1", "RRULE:FREQ=WEEKLY;BYDAY=TU,TH", "EXDATE;TZID=Europe/Istanbul:20261229T100000"];
  assert.equal(when(ics(hafta)).length, 1);
  const tasinan = ["UID:u1", "RECURRENCE-ID;TZID=Europe/Istanbul:20261231T100000", TR + "20261231T180000", "SUMMARY:Ders taşındı"];
  assert.match(when(ics(hafta, tasinan)).join(), /18:00 Ders taşındı$/);
  const say = (rule, start = "20261201T100000") => when(ics([TR + start, "SUMMARY:x", `RRULE:${rule}`])).length;
  assert.equal(say("FREQ=DAILY"), 7);
  assert.equal(say("FREQ=DAILY;COUNT=28"), 1, "28. gün 28 Aralık");
  assert.equal(say("FREQ=DAILY;UNTIL=20261229T070000Z"), 2);
  assert.equal(say("FREQ=WEEKLY;INTERVAL=2"), 1);
  assert.equal(say("FREQ=WEEKLY;INTERVAL=2", "20261208T100000"), 0);
  assert.equal(say("FREQ=MONTHLY;BYDAY=-1WE"), 1);
  assert.equal(say("FREQ=YEARLY", "20201230T100000"), 1);
  assert.deepEqual(calendarEvents(ics([TR + "20261201T100000", "RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1"]), D, D + DAY).eksik, 1, "çözülemeyen kural söylenir");
});

test("takvim: komut, önbellek, hata ve adres denetimi", async () => {
  let calls = 0;
  const store = new Map(), cache = { get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) };
  const ctx = { now: D + 9 * 3600000, cache, calendar: async () => { calls += 1; return new Response(ics([TR + "20261229T150000", "SUMMARY:<b>Görüşme</b>", "LOCATION:Kat 2"])); } };
  assert.match(await cmdTakvim("", ctx), /Etkinlik yok/);
  assert.match(await cmdTakvim("yarın", ctx), /15:00–15:00  &lt;b&gt;Görüşme&lt;\/b&gt; · Kat 2/);
  assert.match(await cmdTakvim("hafta", ctx), /Görüşme/);
  assert.equal(calls, 1);
  assert.match(await cmdTakvim("", { now: D, calendar: async () => new Response("<html>") }), /okuyamadım/);
  assert.match(await cmdTakvim("", { now: D }), /GOOGLE_TAKVIM_ICS/);
  assert.equal(calendarUrl("https://calendar.google.com/calendar/ical/a%40gmail.com/private-x/basic.ics")?.length > 0, true);
  for (const bad of ["http://calendar.google.com/calendar/ical/a/basic.ics", "https://kotu.example/calendar/ical/a/basic.ics", ""]) assert.equal(calendarUrl(bad), null);
});

test("Günüm: takvim etkinliği akışa girer, öneri ve görev bloğu üstüne düşmez; okunamazsa söylenir", async () => {
  const now = D + 9 * 3600000, h = (n) => D + n * 3600000;
  const base = { now, canvas: true, booked: {}, schedule: { 4: [] }, homework: async () => [{ due: h(20), course: "EE", name: "Rapor" }], reminders: { pending: async () => [] },
    kv: { get: async (k) => (k === "fit:state" ? JSON.stringify({ site: { at: now, list: [] } }) : null) } };
  const text = await cmdGunum("", { ...base, calendar: async () => new Response(ics([TR + "20261228T090000", "DTEND;TZID=Europe/Istanbul:20261228T120000", "SUMMARY:Atölye"], ["DTSTART;VALUE=DATE:20261228", "SUMMARY:Bayram"])) });
  assert.match(text, /Tüm gün · Bayram[^]*09:00–12:00  📆 Atölye/);
  assert.match(text, /💡 12:00–12:45/);
  assert.match(await cmdGunum("", { ...base, calendar: async () => { throw new Error("ağ"); } }), /Eksik kaynaklar.*Google Takvim/);
  assert.deepEqual(withoutCalendar([{ at: h(8), end: h(12) }], [{ at: h(9), end: h(10) }]), [{ at: h(8), end: h(9) }, { at: h(10), end: h(12) }]);
  assert.equal(agendaEvents({ day: D, now, lessons: [], fitness: [], reminders: [], homework: [] }).length, 0);
});

test("takvim: açık cümleler", () => {
  for (const [text, args] of [["Takvimimde ne var?", ""], ["yarın takvimimde ne var", "yarin"], ["takvimim bu hafta", "hafta"], ["takvim", ""]]) assert.equal(takvimRequest(text), args, text);
  for (const text of ["takvime toplantı ekle", "akademik takvim ne zaman", "bugün ne var"]) assert.equal(takvimRequest(text), null, text);
});
