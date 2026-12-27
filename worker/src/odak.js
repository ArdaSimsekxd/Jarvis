// Çalışma modu (odak oturumu): süreli bir çalışma. Oturum boyunca akıllı teslim önemsiz ve normal bildirimleri bitişe
// kadar bekletir (kritikler geçer, teslim.js bag.odakBitis), bitince haber verilir, oturum /hafta'ya ve varsa görev adımına
// bağlanır. Bilgisayar bağlıysa ajan yalnız kendi bilgisayarında dikkat dağıtan uygulamaya geçişi uyarır ve sayar; uygulama
// adı ya da pencere başlığı sunucuya hiç gelmez, yalnız sayı gelir. Bilgisayar yoksa oturum aynen çalışır.
import { PENDING_KEY, dateKey, esc, plain, trParts } from "./logic.js";
import { loadTasks, openTasks } from "./gorev.js";

export const ODAK_KEY = "odak";   // { aktif?: { bas, bit, dk, konu, ref?: [görev, adım] }, gecmis: [{ gun, bas, dk, plan, konu, ref?, tamam, dagilma? }] }
export const MIN_DK = 5, MAX_DK = 180, VARSAYILAN_DK = 50, KEEP = 60, MAX_KONU = 60;
const PC_MS = 4000;          // bilgisayara iş bırakılırken beklenen en uzun süre; cevap gelmezse oturum yine başlar
const SORU_TTL = 2 * 3600;   // "adım bitti mi?" sorusu

const MIN = 60000;
const hm = (ms) => { const { hh, mm } = trParts(ms); return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`; };
const okRef = (r) => Array.isArray(r) && r.length === 2 && r.every((n) => Number.isInteger(n) && n > 0);

// Kayıt yoksa boş durum; okunamaz ya da bozuksa hata fırlatır (yazan yollar bozuk kaydın üstüne yazmaz).
export async function readFocus(kv) {
  const raw = await kv.get(ODAK_KEY);
  if (raw == null) return { gecmis: [] };
  const s = JSON.parse(raw);
  const a = s?.aktif;
  if (!s || typeof s !== "object" || !Array.isArray(s.gecmis)
    || (a != null && !(Number.isFinite(a.bas) && Number.isFinite(a.bit) && Number.isInteger(a.dk) && typeof a.konu === "string" && (a.ref == null || okRef(a.ref))))) {
    throw new Error("odak kaydı bozuk");
  }
  return s;
}
const save = (kv, s) => kv.put(ODAK_KEY, JSON.stringify(s));

// Bilgisayara iş bırakır; bağlı değilse, eski ajansa ya da süre dolarsa null. Uygulama adı istenmez, yalnız cevap metni.
async function pcJob(ctx, is, arg = "") {
  if (!ctx.pc) return null;
  const r = await Promise.race([
    ctx.pc.call("send", { is, arg }).catch(() => null),
    new Promise((res) => setTimeout(() => res(null), PC_MS)),
  ]);
  return typeof r?.reply === "string" ? r.reply : null;
}

// Konu açık bir görev adımına tek başına uyuyorsa o adım (yalnız tahmin: kullanıcıya söylenir, bitince sorulur)
function stepFor(tasks, konu) {
  const k = plain(konu);
  if (k.length < 4) return null;
  const hits = [];
  for (const x of openTasks(tasks)) for (const a of x.adimlar) {
    if (a.bitti) continue;
    const m = plain(a.metin);
    if (m.length >= 4 && (k.includes(m) || m.includes(k))) hits.push([x, a]);
  }
  return hits.length === 1 ? hits[0] : null;
}

export function parseStart(args) {
  const words = String(args ?? "").trim().split(/\s+/).filter(Boolean);
  if (plain(words[0]) === "basla") words.shift();
  let dk = VARSAYILAN_DK;
  if (/^\d{1,3}$/.test(words[0] ?? "")) {
    dk = Number(words.shift());
    if (/^(?:dk|dakika)$/.test(plain(words[0] ?? ""))) words.shift();
  }
  let ref = null;
  const g = words.findIndex((w) => plain(w) === "gorev");
  if (g >= 0 && /^\d{1,4}$/.test(words[g + 1] ?? "") && /^\d{1,3}$/.test(words[g + 2] ?? "")) {
    ref = [Number(words[g + 1]), Number(words[g + 2])];
    words.splice(g, 3);
  }
  const konu = words.join(" ").replace(/[<>|\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_KONU);
  return { dk, konu, ref };
}

function left(a, now) {
  return Math.max(1, Math.ceil((a.bit - now) / MIN));
}

// Oturumu kapatır ve geçmişe yazar. tamam: süre doldu (erken bitirmede false). Dönen: kullanıcıya gidecek metin.
export async function finishFocus(ctx, s, { tamam, iptal = false } = {}) {
  const a = s.aktif;
  const now = ctx.now;
  const dk = Math.max(0, Math.min(a.dk, Math.round((Math.min(now, a.bit) - a.bas) / MIN)));
  const out = await pcJob(ctx, "odak_bitir");
  const dagilma = /^\d{1,4}$/.test(out ?? "") ? Number(out) : null;
  const next = { ...s, aktif: null };
  if (!iptal && dk >= 1) {
    next.gecmis = [...s.gecmis, { gun: dateKey(a.bas), bas: a.bas, dk, plan: a.dk, konu: a.konu, ...(a.ref ? { ref: a.ref } : {}), tamam, ...(dagilma !== null ? { dagilma } : {}) }].slice(-KEEP);
  }
  await save(ctx.kv, next);
  if (iptal) return "🗑 Odak oturumunu iptal ettim; kayda geçmedi. Bekleyen bildirimler bir sonraki turda gelir.";
  const lines = [`${tamam ? "✅ Odak süresi doldu" : "⏹ Odak oturumunu bitirdim"}: <b>${dk} dk</b>${a.konu ? ` · ${esc(a.konu)}` : ""}.`];
  if (dk < 1) lines.push("Bir dakikadan kısa sürdüğü için kayda geçmedi.");
  else lines.push("Haftalık değerlendirmeye ekledim.");
  if (dagilma) lines.push(`Bilgisayarda ${dagilma} kez dikkat dağıtan bir uygulamaya geçtin.`);
  else if (dagilma === 0) lines.push("Bilgisayarda dikkat dağıtan bir uygulamaya geçmedin. 👏");
  if (dk >= 1 && a.ref) {
    const [id, n] = a.ref;
    const tasks = await loadTasks(ctx.kv).catch(() => null);
    const x = tasks && openTasks(tasks).find((t) => t.id === id);
    const step = x?.adimlar.find((st) => st.n === n && !st.bitti);
    const busy = step ? await ctx.kv.get(PENDING_KEY).catch(() => "x") : null;
    if (step && !busy) {
      const label = `Adım bitti: ${x.hedef}: ${step.metin}`.slice(0, 200);
      await ctx.kv.put(PENDING_KEY, JSON.stringify({ command: "gorev", args: `tamam ${id} ${n}`, label }), { expirationTtl: SORU_TTL });
      lines.push("", `<b>${esc(x.hedef)}: ${esc(step.metin)}</b> adımı bitti mi? Bittiyse <b>evet</b> yaz, işaretleyeyim.`);
    } else if (step) lines.push("", `<b>${esc(x.hedef)}: ${esc(step.metin)}</b> adımı bittiyse: <code>/gorev tamam ${id} ${n}</code>`);
  }
  lines.push("Bekleyen bildirimler bir sonraki turda gelir.");
  return lines.join("\n");
}

export async function cmdOdak(args, ctx) {
  const first = plain(String(args ?? "").trim().split(/\s+/)[0] ?? "");
  let s;
  try { s = await readFocus(ctx.kv); } catch { return "Odak kaydını şu an okuyamadım; hiçbir şeyi değiştirmedim."; }
  const a = s.aktif;
  if (!first || first === "durum") {
    if (!a) return "Şu an odak oturumu yok. Başlatmak için: <code>/odak 50 EE452</code> (dakika ve konu; ikisi de isteğe bağlı)";
    return `🎯 Odaktasın${a.konu ? `: ${esc(a.konu)}` : ""}. ${left(a, ctx.now)} dk kaldı (bitiş ${hm(a.bit)}).\nBitirmek için <code>/odak bitir</code>, kayda geçirmeden kapatmak için <code>/odak iptal</code>.`;
  }
  if (["bitir", "dur", "durdur", "kapat", "bitti"].includes(first)) {
    if (!a) return "Açık bir odak oturumu yok.";
    return finishFocus(ctx, s, { tamam: ctx.now >= a.bit });
  }
  if (first === "iptal") {
    if (!a) return "Açık bir odak oturumu yok.";
    return finishFocus(ctx, s, { tamam: false, iptal: true });
  }
  if (a) return `Zaten odaktasın${a.konu ? `: ${esc(a.konu)}` : ""}; ${left(a, ctx.now)} dk kaldı. Önce <code>/odak bitir</code>.`;
  const p = parseStart(args);
  if (!(p.dk >= MIN_DK && p.dk <= MAX_DK)) return `Süre ${MIN_DK}–${MAX_DK} dakika olmalı. Örnek: <code>/odak 50 EE452</code>`;
  // Görev adımı: açıkça verildiyse doğrulanır, verilmediyse konu tek bir açık adıma uyuyorsa bağlanır
  const tasks = await loadTasks(ctx.kv).catch(() => null);
  let hit = null;
  if (p.ref) {
    const x = tasks && openTasks(tasks).find((t) => t.id === p.ref[0]);
    const step = x?.adimlar.find((st) => st.n === p.ref[1] && !st.bitti);
    if (!step) return "O numarada açık bir görev adımı bulamadım. Liste için: <code>/gorev</code>";
    hit = [x, step];
  } else if (tasks && p.konu) hit = stepFor(tasks, p.konu);
  const konu = p.konu || (hit ? hit[1].metin.slice(0, MAX_KONU) : "");
  const now = ctx.now;
  const aktif = { bas: now, bit: now + p.dk * MIN, dk: p.dk, konu, ...(hit ? { ref: [hit[0].id, hit[1].n] } : {}) };
  await save(ctx.kv, { ...s, aktif });
  const pc = await pcJob(ctx, "odak", JSON.stringify({ dk: p.dk }));
  const lines = [`🎯 Odak başladı: <b>${p.dk} dk</b>${konu ? ` · ${esc(konu)}` : ""}. Bitiş ${hm(aktif.bit)}.`,
    "Bu sürede önemsiz bildirimler bekleyecek; hatırlatma, çıkış uyarısı gibi önemliler yine gelir. Süre dolunca haber veririm."];
  if (hit) lines.push(`Görev adımına bağladım: <b>${esc(hit[0].hedef)}: ${esc(hit[1].metin)}</b>`);
  if (pc === "ok") lines.push("💻 Bilgisayarda dikkat dağıtan bir uygulamaya geçersen uyaracağım (yalnız bilgisayarında; uygulama adı bana gelmez).");
  return lines.join("\n");
}

// Zamanlayıcı: süresi dolan oturumu kapatır, haber verir. Yalnız bir KV okuma; c.focus varsa turun ortak okuması.
export async function checkOdak(c) {
  const s = await (c.focus ? c.focus() : readFocus(c.kv));
  if (!s?.aktif || s.aktif.bit > c.now) return false;
  await c.send(await finishFocus(c, s, { tamam: true }));
  return true;
}

// Akıllı teslim için: oturum sürüyorsa bitiş anı, yoksa 0
export function focusEnd(s, now) {
  return s?.aktif && s.aktif.bit > now ? s.aktif.bit : 0;
}

// /hafta: haftanın günlerinde biten oturumlar
export function weekFocus(s, dates) {
  const days = new Set(dates);
  const list = (s?.gecmis ?? []).filter((x) => days.has(x.gun));
  return { sayi: list.length, dk: list.reduce((t, x) => t + (Number(x.dk) || 0), 0), tamam: list.filter((x) => x.tamam).length };
}

// Doğal cümleler (yapay zekâ ve kota harcamadan): "50 dakika EE452 çalışıyorum", "odak modunu aç", "odağı bitir".
// Yalnız bütün cümle eşleşir; soru ya da olumsuz cümle eşleşmez.
export function odakRequest(text) {
  const t = plain(text).replace(/[.!]+$/, "").replace(/\s+/g, " ").replace(/^jarvis[, ]+/, "").replace(/\bcalisicam\b/, "calisacagim").replace(/ odak modu(?:nu)? (?:ac|baslat)$/, (x, at, all) => (/calisacagim$/.test(all.slice(0, at)) ? "" : x));
  if (/^odak(?: oturumumda| oturumunda|ta)? (?:kac dakikam|kac dakika|ne kadar) kaldi ?\??$/.test(t)) return "durum";
  if (/\?|\bmi\b|\bmu\b|madim|medim|mayacagim|meyecegim/.test(t)) return null;
  if (/^(?:odak(?: modu)?(?:nu|u|i|tan)?|odagi|calisma modu(?:nu)?) (?:bitir|kapat|durdur|sonlandir)$|^odaktan cik(?:iyorum)?$/.test(t)) return "bitir";
  if (/^(?:odak(?: modu)?(?:nu|u)?|odagi|calisma modu(?:nu)?) iptal(?: et)?$/.test(t)) return "iptal";
  if (/^(?:odagi|odak(?: modunu)?) iptal et,? kayda (?:gecmesin|gecirme)$/.test(t)) return "iptal";
  let m = t.match(/^(\d{1,3}) ?(?:dk|dakika|dakikalik) odak(?: modu(?:nu)?)? (?:ac|baslat)$/);
  if (m) return `basla ${m[1]}`;
  m = t.match(/^(?:odak(?: modu)?(?:nu|u)?|odagi|calisma modu(?:nu)?) (?:ac|baslat)(?: (\d{1,3}) ?(?:dk|dakika))?$/);
  if (m) return `basla ${m[1] ?? ""}`.trim();
  m = t.match(/^(\d{1,3}) ?(?:dk|dakika)(?: boyunca)? (?:calisiyorum|calisacagim|odaklaniyorum|odaklanacagim)$/);
  if (m) return m[1];
  m = t.match(/^(\d{1,3}) ?(?:dk|dakika|dakikalik)(?: boyunca)? (.{1,60}?) ?(?:calisiyorum|calisacagim|odaklaniyorum|odaklanacagim)$/);
  if (!m) return null;
  // Konu özgün yazımıyla (Türkçe harfler korunur): plain kelime sınırlarını değiştirmez, son kelime fiil
  const tw = t.split(" "), ow = String(text).trim().replace(/[.!]+$/, "").replace(/^jarvis[, ]+/i, "").split(/\s+/);
  const k = m[2].split(" ").length;
  let konu = (tw.length === ow.length ? ow.slice(tw.length - 1 - k, tw.length - 1) : m[2].split(" "));
  if (/^(?:dersine|dersi|icin)$/.test(plain(konu.at(-1)))) konu = konu.slice(0, -1);
  return `${m[1]} ${konu.join(" ").replace(/\b([a-zA-Z]{2,4}) ?(\d{3})\b/g, (_, a, b) => `${a.toUpperCase()}${b}`)}`.trim();
}
