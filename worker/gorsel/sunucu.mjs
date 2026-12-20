// Paneli sahte veriyle yerelde sunar: gerçek handlePanel, sahte KV, Canvas ve PcHub. Gerçek hesaplara hiç istek atmaz.
// Kullanım: node gorsel/sunucu.mjs  ->  http://localhost:8799/panel#k
import http from "node:http";
import { readFileSync } from "node:fs";
import { handlePanel, PANEL_KEY, WAKE_KEY } from "../src/panel.js";
import { parseSchedule } from "../src/logic.js";

export const PORT = 8799, KEY = "k";
const H = 3600e3, ago = (h) => new Date(Date.now() - h * H).toISOString();
const values = new Map([[PANEL_KEY, KEY], [WAKE_KEY, JSON.stringify(JSON.parse(readFileSync(new URL("../test/fixtures/uyandirma.json", import.meta.url), "utf8")).model)], ["mail:recent", JSON.stringify({ mails: [{ uid: 7, from: "Bölüm Sekreterliği", subject: "Ara sınav salonları", at: Date.now() - H, text: "Merhaba" }] })]]);
// Maillerden bulunmuş tarihler: mailden (MAİLİ GÖSTER), duyurudan (DUYURUYU GÖSTER) ve dün başlayıp yarın biten bir fuar
const inDays = (d) => new Date(Date.now() + d * 24 * H + 3 * H).toISOString().slice(0, 10);
values.set("mem:notes", JSON.stringify({ notes: [
  { id: 1, kind: "tarih", day: inDays(3), time: "10:00", title: "Ara sınav", at: Date.now(), src: "7", text: "Ara sınav: salonlar açıklandı. Kaynak: mail · Bölüm Sekreterliği · Ara sınav salonları" },
  { id: 2, kind: "tarih", day: inDays(5), title: "Proje teslimi", at: Date.now(), src: "c2-41", text: "Proje teslimi: x. Kaynak: Canvas duyurusu · Proje" },
  { id: 3, kind: "tarih", day: inDays(-1), until: inDays(1), title: "Kariyer fuarı", at: Date.now(), text: "Kariyer fuarı: üç gün sürüyor. Kaynak: mail · Kariyer Merkezi · Fuar" },
] }));
const kv = { async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); }, async list() { return { keys: [] }; } };
const store = new Map();
// FAKE_DEVICES=0: hiçbir cihaz bildirim almıyor (zil uyarısı görünür)
const devices = Number(process.env.FAKE_DEVICES ?? 1);
const notices = [{ w: "bot", t: "📊 [EE452] <b>Not girildi:</b> Lab 1 → <b>85/100</b>", at: Date.now() - H, s: "s-notlar" }, { w: "bot", t: "📢 [EE301] <b>Yeni duyuru:</b> Salon değişti", at: Date.now() - 2 * H }];
const ctx = {
  now: Date.now(), kv, canvas: () => ({}),
  schedule: parseSchedule("Pazar 13:00-14:45 EE301\nPazartesi 10:00-11:45 EE452\nSalı 09:00-10:45 EE301"),
  cache: { get: async (n) => store.get(n) ?? null, put: async (n, v) => { store.set(n, v); } },
  pc: { call: async (op) => op === "status" ? { paired: true, online: true, devices } : op === "notices" ? { items: notices } : { messages: [], items: [], log: [] } },
};
const SRC = {
  canvas: async () => ({
    courses: [{ id: 1, course_code: "EE452", enrollments: [{ computed_current_score: 87.46, computed_current_grade: "BA" }] }, { id: 2, course_code: "EE301" }],
    assignments: new Map([
      [1, [{ name: "Lab 1", html_url: "https://canvas.example/1", points_possible: 100, submission: { score: 85, graded_at: ago(1) } },
           { name: "Lab 2", html_url: "https://canvas.example/2", due_at: new Date(Date.now() + 30 * H).toISOString(), submission: {} }]],
      [2, [{ name: "Ara sınav", points_possible: 100, submission: { score: 72, graded_at: ago(72) } }]],
    ]),
  }),
  reminders: async () => [], names: async () => ({}), menu: async () => null,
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
