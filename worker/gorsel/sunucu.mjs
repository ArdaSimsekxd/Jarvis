// Paneli sahte veriyle yerelde sunar: gerçek handlePanel, sahte KV, Canvas ve PcHub. Gerçek hesaplara hiç istek atmaz.
// Kullanım: node gorsel/sunucu.mjs  ->  http://localhost:8799/panel#k
import http from "node:http";
import zlib from "node:zlib";
import { readFileSync } from "node:fs";
import { handlePanel, PANEL_KEY, WAKE_KEY } from "../src/panel.js";
import { parseSchedule } from "../src/logic.js";
import { readWorld } from "../src/dunya.js";
import { ayarOf } from "../src/teslim.js";

export const PORT = 8799, KEY = "k";
let teslim = ayarOf({});   // menüdeki telefon bildirimi ayarı
const H = 3600e3, ago = (h) => new Date(Date.now() - h * H).toISOString();
const values = new Map([[PANEL_KEY, KEY], [WAKE_KEY, JSON.stringify(JSON.parse(readFileSync(new URL("../test/fixtures/uyandirma.json", import.meta.url), "utf8")).model)], ["mail:recent", JSON.stringify({ mails: [{ uid: 7, from: "Bölüm Sekreterliği", subject: "Ara sınav salonları", at: Date.now() - H, text: "Merhaba" }, { uid: 8, from: "Kariyer Merkezi", addr: "kariyer@agu.edu.tr", subject: "Haftalık bülten", at: Date.now() - 2 * H, text: "Bu hafta" }] })], ["aklimda", JSON.stringify({ items: [{ id: "a1", text: "Kitabı iade et", at: Date.now() - 2 * 86400e3 }, { id: "a2", text: "Bursa başvur", at: Date.now() - 86400e3 }] })], ["mail:mute", JSON.stringify({ from: [{ k: "kulup@agu.edu.tr", label: "Fotoğrafçılık Kulübü" }], subject: [] })]]);
// Maillerden bulunmuş tarihler: mailden (MAİLİ GÖSTER), duyurudan (DUYURUYU GÖSTER) ve dün başlayıp yarın biten bir fuar
const inDays = (d) => new Date(Date.now() + d * 24 * H + 3 * H).toISOString().slice(0, 10);
values.set("mem:notes", JSON.stringify({ notes: [
  { id: 1, kind: "tarih", day: inDays(3), time: "10:00", title: "Ara sınav", at: Date.now(), src: "7", text: "Ara sınav: salonlar açıklandı. Kaynak: mail · Bölüm Sekreterliği · Ara sınav salonları" },
  { id: 2, kind: "tarih", day: inDays(5), title: "Proje teslimi", at: Date.now(), src: "c2-41", text: "Proje teslimi: x. Kaynak: Canvas duyurusu · Proje" },
  { id: 3, kind: "tarih", day: inDays(-1), until: inDays(1), title: "Kariyer fuarı", at: Date.now(), text: "Kariyer fuarı: üç gün sürüyor. Kaynak: mail · Kariyer Merkezi · Fuar" },
] }));
// Dersler bölümü: EE452 devamsızlık sınırına yakın (uyarı rengi)
values.set("devam", JSON.stringify({ courses: { EE452: { days: [{ day: inDays(-14), hours: 7 }] } } }));
// Harcama bölümü: bu ay birkaç kayıt
{
  const today = new Date(Date.now() + 3 * H).toISOString().slice(0, 10);
  values.set("harcama:" + today.slice(0, 7), JSON.stringify({ next: 5, items: [
    { id: 1, day: today, kurus: 15050, cat: "yemek", note: "kampüs kafeterya" }, { id: 2, day: today, kurus: 4000, cat: "ulaşım" },
    { id: 3, day: today, kurus: 32000, cat: "kitap", note: "devre analizi kitabı" }, { id: 4, day: today, kurus: 8500, cat: "yemek" },
  ] }));
  // Bütçe: aylık 3.000 TL; yemek sınıra yakın, kitap aşılmış
  values.set("butce", JSON.stringify({ aylik: 300000, kat: { yemek: { ad: "yemek", kurus: 27000 }, kitap: { ad: "kitap", kurus: 25000 } } }));
  // Geçen ay: ‹ ile bakılan salt okunur ay
  const last = inDays(-Number(today.slice(8)));   // geçen ayın son günü
  values.set("harcama:" + last.slice(0, 7), JSON.stringify({ next: 3, items: [
    { id: 1, day: last, kurus: 210000, cat: "kira" }, { id: 2, day: last, kurus: 98000, cat: "yemek", note: "market" },
  ] }));
  // Düzenli ödemeler: biri iki gün sonra, biri bu ay günü geçmiş ve ödenmemiş (Yaklaşanlar'da "gecikti")
  values.set("odeme", JSON.stringify({ next: 3, items: [
    { id: 1, ad: "kira", kurus: 500000, kat: "ev", gun: Number(inDays(2).slice(8)), paid: [] },
    { id: 2, ad: "internet", kurus: 40000, kat: "fatura", gun: Number(inDays(-5).slice(8)), paid: [], bas: inDays(-40) },
  ] }));
}
// Görevler bölümü: son günü yarın olan bir proje (biri bitmiş, biri kaymış, biri hatırlatmalı adım) ve uzak bir başvuru
values.set("gorev", JSON.stringify({ next: 4, items: [
  { id: 1, hedef: "EE452 projesi", son: inDays(1), bas: inDays(-5), adimlar: [
    { n: 1, metin: "Literatür tara", dk: 60, gun: inDays(-1), bitti: inDays(-1) },
    { n: 2, metin: "Raporu yaz", dk: 90, gun: inDays(0), hat: Date.now() + 2 * H },
    { n: 3, metin: "Sunum hazırla", gun: inDays(1), kayma: 2 },
  ] },
  { id: 2, hedef: "Burs başvurusu", son: inDays(12), bas: inDays(-1), adimlar: [{ n: 1, metin: "Formu doldur", dk: 30 }] },
  { id: 3, hedef: "Eski iş", son: inDays(-3), bas: inDays(-9), adimlar: [], bitti: inDays(-3) },
] }));
// BOZUK=odeme,mem:notes: bu anahtarların okunması hata verir (okunamayan kaynak görünümü için)
const BROKEN = (process.env.BOZUK || "").split(",").filter(Boolean);
const kv = { async get(k) { if (BROKEN.includes(k)) throw new Error("bozuk"); return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); }, async list() { return { keys: [] }; } };
const store = new Map();
// FAKE_DEVICES=0: hiçbir cihaz bildirim almıyor (zil uyarısı görünür)
const devices = Number(process.env.FAKE_DEVICES ?? 1);
const notices = [{ w: "bot", t: "📊 [EE452] <b>Not girildi:</b> Lab 1 → <b>85/100</b>", at: Date.now() - H, s: "s-notlar" }, { w: "bot", t: "📢 [EE301] <b>Yeni duyuru:</b> Salon değişti", at: Date.now() - 2 * H }];
// Sohbette bir ekran görüntüsü satırı (Telegram yerine yerel küçük bir resim) ve bugünün yemek menüsü kalorisiyle
function makePng(w, h) {
  const { deflateSync } = zlib;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const edge = x < 4 || y < 4 || x >= w - 4 || y >= h - 4, bar = y > 20 && y < 30 && x > 20 && x < w * 0.6;
    const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = edge || bar ? 220 : 18; raw[o + 1] = edge || bar ? 40 : 14; raw[o + 2] = edge || bar ? 60 : 20;
  }
  const crc = (b) => { let c = ~0; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const SHOT = "ekran_AAAAAAAAAAAAAAAA";
const chatLog = [{ w: "me", t: "ekranın fotoğrafını at", at: Date.now() - 60e3 }, { w: "bot", t: "🖥 Ekran görüntüsü", at: Date.now() - 50e3, img: SHOT }];
// 16:9 deneme resmi: koyu zemin üstünde kırmızı bir çerçeve (SVG'den değil, elle kurulmuş küçük bir PNG)
const shotPng = makePng(320, 180);
const ctx = {
  now: Date.now(), kv,
  // Notlar'daki Final düğmesi: EE452 Canvas ağırlıklı (tablo çıkar), EE301 ağırlıksız (açıklama çıkar)
  canvas: async (path) => path.startsWith("courses?")
    ? [{ id: 1, course_code: "EE452", apply_assignment_group_weights: true }, { id: 2, course_code: "EE301", apply_assignment_group_weights: false }]
    : [{ name: "Vize", group_weight: 40, assignments: [{ points_possible: 100, submission: { score: 72 } }] }, { name: "Final", group_weight: 60, assignments: [{ points_possible: 100, submission: null }] }], tgFile: async (f) => { if (f !== SHOT) throw new Error("yok"); return shotPng; },
  schedule: parseSchedule("Pazar 13:00-14:45 EE301\nPazartesi 10:00-11:45 EE452\nSalı 09:00-10:45 EE301"),
  cache: { get: async (n) => store.get(n) ?? null, put: async (n, v) => { store.set(n, v); } },
  // Görevler: sahte hatırlatma kaydı ve plan öneren sahte model (gerçek yapay zekâ çağrılmaz)
  reminders: { pending: async () => [], add: async () => {}, max: 100 },
  ai: { chat: async () => ({ adimlar: [{ metin: "Bulguları özetle", dk: 45, gun: inDays(0) }, { metin: "Kaynakçayı düzenle", dk: 30, gun: inDays(1) }] }) },
  pc: { call: async (op, body) => op === "teslimayar" ? (teslim = body?.set ? ayarOf(body.set, teslim) : teslim, { ayar: teslim, bugun: 4, bekleyen: 1, sayac: "" }) : op === "notify" ? (store.delete("data"), { ok: true }) : op === "status" ? { paired: true, online: true, devices } : op === "notices" ? { items: notices } : { messages: [], items: [], log: [] } },
};
ctx.world = (opts) => readWorld(ctx, opts);   // görev planı ve kaydırma boş vakti buradan hesaplar
const SRC = {
  canvas: async () => ({
    courses: [{ id: 1, course_code: "EE452", enrollments: [{ computed_current_score: 87.46, computed_current_grade: "BA" }] }, { id: 2, course_code: "EE301" }],
    assignments: new Map([
      [1, [{ name: "Lab 1", html_url: "https://canvas.example/1", points_possible: 100, submission: { score: 85, graded_at: ago(1) } },
           { name: "Lab 2", html_url: "https://canvas.example/2", due_at: new Date(Date.now() + 30 * H).toISOString(), submission: {} }]],
      [2, [{ name: "Ara sınav", points_possible: 100, submission: { score: 72, graded_at: ago(72) } }]],
    ]),
  }),
  reminders: async () => [], names: async () => ({}), chatLog: async () => chatLog,
  cikis: async () => "🚌 <b>09:12</b>'de çık: 12 numaraya 09:17'de bin, 09:52'de varırsın.\nSıradaki: 10:00 EE452",
  menu: async () => ({ days: { [new Date(Date.now() + 3 * H).toISOString().slice(0, 10)]: { "Çorba": "Mercimek", "Ana yemek": "Etli nohut", Kalori: 1030, "Vejetaryen kalori": 1025 } } }),
};

http.createServer(async (q, s) => {
  const body = ["GET", "HEAD"].includes(q.method) ? undefined : await new Promise((r) => { const c = []; q.on("data", (d) => c.push(d)); q.on("end", () => r(Buffer.concat(c))); });
  let res;
  try { ctx.now = Date.now(); res = await handlePanel(new Request(`http://localhost:${PORT}${q.url}`, { method: q.method, headers: q.headers, body }), ctx, SRC); }
  catch (e) { console.error(q.url, e.message); res = new Response("{}"); }
  res ??= new Response("{}", { status: 404 });
  s.writeHead(res.status, Object.fromEntries(res.headers));
  s.end(Buffer.from(await res.arrayBuffer()));
}).listen(PORT, () => console.log(`hazır: http://localhost:${PORT}/panel#${KEY}`));
