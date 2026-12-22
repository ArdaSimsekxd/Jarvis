// Sınav geri sayımı: hafızadaki tarih notlarından (mail, Canvas duyurusu, elle eklenen) sınavları tanır.
// Yeni veri toplamaz, yapay zekâ kullanmaz. Başlıkta sınav kelimesi yoksa not sınav sayılmaz (tahmin yok).
import { dateKey, plain, trToMs } from "./logic.js";

const DAY = 24 * 3600 * 1000;
// Kelime başında olmalı: "revize", "televizyon" vize değildir; "vizesi", "finaller" sınavdır, "finalist" değildir.
const EXAM_WORD = /(?:^|[^a-z0-9])(?:sinav|vize|quiz|midterm|butunleme|final(?!ist))/;
// Başvuru, teslim, proje ve yarışma tarihleri sınav değildir ("TEKNOFEST finali son başvuru", "final projesi teslimi").
// Sınavın kendisine ait olmayan tarihler de: sonuç, not, itiraz ("vize sonuçları", "final notları ilan"). "İlan edildi",
// "açıklandı" tek başına eleme sebebi değil: "Vize tarihi açıklandı: 05.01 10:00" gerçek sınav duyurusudur.
const NOT_EXAM = /(basvuru|teslim|proje|yarisma|sonuc|itiraz|(?:^|[^a-z])not(?:u|lari)(?![a-z]))/;
const COURSE_CODE = /\b[A-Z]{2,4} ?\d{3}[A-Z]?\b/;

const titleOf = (n) => String(n?.title || n?.text || "").replace(/\. Kaynak: [\s\S]*$/, "").trim();
const dayMs = (day) => {
  const [y, m, d] = String(day).split("-").map(Number);
  return trToMs(y, m, d);
};

export function isExam(note) {
  return note?.kind === "tarih" && /^\d{4}-\d{2}-\d{2}$/.test(note.day ?? "") && EXAM_WORD.test(plain(titleOf(note))) && !NOT_EXAM.test(plain(titleOf(note)));
}

// Sınavın anı: saati biliniyorsa o saat, bilinmiyorsa günün başı (ödevle karşılaştırırken temkinli taraf).
export function examAt(note) {
  const [hh, mm] = /^\d{2}:\d{2}$/.test(note.time ?? "") ? note.time.split(":").map(Number) : [0, 0];
  return dayMs(note.day) + (hh * 60 + mm) * 60000;
}

// Saati belli olup geçmiş sınav artık gösterilmez ve önerilmez.
export function examPassed(note, nowMs) {
  if (note.day < dateKey(nowMs)) return true;
  return note.day === dateKey(nowMs) && Boolean(note.time) && examAt(note) <= nowMs;
}

export function daysLeft(day, nowMs) {
  return Math.round((dayMs(day) - dayMs(dateKey(nowMs))) / DAY);
}

export function countdownText(note, nowMs) {
  const n = daysLeft(note.day, nowMs);
  const when = n === 0 ? "bugün" : n === 1 ? "yarın" : `${n} gün sonra`;
  return note.time ? `${when} ${note.time}` : when;
}

export function upcomingExams(notes, nowMs, days = 14) {
  return (notes ?? []).filter((n) => isExam(n) && !examPassed(n, nowMs) && daysLeft(n.day, nowMs) <= days)
    .sort((a, b) => examAt(a) - examAt(b));
}

export function examLabel(note) {
  const title = titleOf(note);
  const code = COURSE_CODE.exec(title)?.[0];
  return code && !title.startsWith(code) ? `${code} · ${title}` : title;
}
