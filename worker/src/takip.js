// Takip: Jarvis kullanıcının söylediği planların peşini bırakmaz. "Yarın hocaya mail atacağım" gibi bir niyet görünce
// planlayıcı (aynı çağrıda, ek kota harcamadan) sorulacak soruyu ve günü yazar; Jarvis o gün akşam 19:00'da sorar.
// Aynı mesajda, günlerdir Aklımda'da bekleyen işleri de bir kez hatırlatır. Sorulan takip listeden düşer.
import { muted } from "./rehber.js";
import { loadItems } from "./aklimda.js";
import { ReadFail, WEEKDAYS, dateKey, esc, listNumber, plain, trParts, trToMs } from "./logic.js";

export const TAKIP_KEY = "takip";
export const TAKIP_HOUR = 19;            // akşam turu: bu saatten sonraki ilk turda (gece yarısına kadar)
export const MIN_WAIT_MS = 4 * 60 * 60 * 1000;   // söylendikten en az bu kadar sonra sorulur ("bu akşam yaparım" ertesi gün sorulur)
export const MAX_FOLLOWUPS = 20;
export const STALE_DAYS = 3;             // Aklımda'da bu kadar gündür bekleyen iş sorulur
export const ASK_AGAIN_DAYS = 7;         // aynı Aklımda işi en erken bu kadar gün sonra yeniden sorulur
const MAX_STALE = 2;                     // bir mesajda en fazla bu kadar Aklımda işi
const MAX_AHEAD_DAYS = 30;
const MAX_QUESTION = 200;
const DAY = 24 * 60 * 60 * 1000;

const two = (n) => String(n).padStart(2, "0");
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_QUESTION);
const dayStart = (ms) => { const p = trParts(ms); return trToMs(p.y, p.m, p.d); };

// Durum: { off, day (en son akşam turunun günü), items: [{ id, q, at, said }], nudged: { <Aklımda kimliği>: ms } }
export async function loadTakip(kv, strict = false) {
  try {
    const s = JSON.parse((await kv.get(TAKIP_KEY)) ?? "null");
    if (s && typeof s === "object" && !Array.isArray(s)) {
      return { off: Boolean(s.off), day: s.day ?? "", items: Array.isArray(s.items) ? s.items : [], nudged: s.nudged && typeof s.nudged === "object" ? s.nudged : {} };
    }
    if (strict && s !== null) throw new Error("takip kaydı bozuk");
  } catch (err) {
    if (strict) throw new ReadFail(err?.message);
  }
  return { off: false, day: "", items: [], nudged: {} };
}
const saveTakip = (kv, s) => kv.put(TAKIP_KEY, JSON.stringify(s));

// Takibin sorulacağı akşam: at, o günün 19:00'ından sonraysa ertesi akşam
export function askDay(at) {
  const start = dayStart(at);
  return at <= start + TAKIP_HOUR * 60 * 60 * 1000 ? start : start + DAY;
}

// "bu akşam", "yarın akşam", "Pazartesi akşamı"
export function whenText(at, nowMs) {
  const days = Math.round((askDay(at) - dayStart(nowMs)) / DAY);
  if (days <= 0) return "bu akşam";
  if (days === 1) return "yarın akşam";
  return `${WEEKDAYS[trParts(askDay(at)).wd]} akşamı`;
}

// "bugün", "dün", "Perşembe"
function saidText(ms, nowMs) {
  const days = Math.round((dayStart(nowMs) - dayStart(ms)) / DAY);
  return days <= 0 ? "bugün" : days === 1 ? "dün" : WEEKDAYS[trParts(ms).wd];
}

function parseIsoDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? "").trim());
  return m ? trToMs(+m[1], +m[2], +m[3]) : null;
}

// Planlayıcının yazdığı takibi kaydeder. Kaydedildiyse cevabın altına eklenecek kısa satırı döndürür, yoksa null.
// day: işin yapılacağı gün ("YYYY-AA-GG"); yoksa yarın.
export async function addFollowup(kv, { question, day }, nowMs) {
  const q = clean(question);
  if (q.length < 4) return null;
  const s = await loadTakip(kv, true);
  if (s.off) return null;
  const today = dayStart(nowMs);
  const target = Math.min(Math.max(parseIsoDay(day) ?? today + DAY, today), today + MAX_AHEAD_DAYS * DAY);
  const at = Math.max(target + TAKIP_HOUR * 60 * 60 * 1000, nowMs + MIN_WAIT_MS);
  const same = s.items.find((x) => plain(x.q) === plain(q));
  if (same) same.at = at;
  else s.items = [...s.items, { id: Math.max(0, ...s.items.map((x) => x.id)) + 1, q, at, said: nowMs }].slice(-MAX_FOLLOWUPS);
  await saveTakip(kv, s);
  return `👁 <i>Takipteyim: ${whenText(at, nowMs)} soracağım.</i>`;
}

// Akşam turunun mesajı
export function followupText(due, stale, nowMs) {
  const lines = ["👁 <b>Takip</b>"];
  for (const x of due) lines.push(`• ${esc(x.q)} <i>(${saidText(x.said, nowMs)} söylemiştin)</i>`);
  for (const i of stale) lines.push(`• Aklımda ${Math.floor((nowMs - i.at) / DAY)} gündür bekliyor: ${esc(i.text)}`);
  lines.push(stale.length
    ? "Hallettiysen yazman yeter (ör. \"hallettim\", \"kitabı iade ettim\"); Aklımda'dakileri listeden düşerim."
    : "Nasıl gittiğini yazarsan not ederim.");
  return lines.join("\n");
}

// Akşam turu (zamanlayıcı, 2 dakikada bir çağrılır): günde bir kez, 19:00'dan sonraki ilk turda zamanı gelen takipleri
// ve uzun süredir Aklımda'da bekleyen işleri tek mesajda sorar. Gönderilemezse sonraki turda yeniden dener.
// remember: gönderilen mesajı sohbet geçmişine yazar (kullanıcı "attım" diye cevap verince ne sorulduğu bilinsin).
export async function sendFollowups(ctx, remember = null) {
  if (trParts(ctx.now).hh < TAKIP_HOUR) return null;
  const s = await loadTakip(ctx.kv, true);
  const today = dateKey(ctx.now);
  if (s.off || s.day === today) return null;
  const due = s.items.filter((x) => x.at <= ctx.now);
  const items = await loadItems(ctx.kv).catch(() => []);
  const stale = items
    .filter((i) => i.at && ctx.now - i.at >= STALE_DAYS * DAY && !(ctx.now - (s.nudged[i.id] ?? 0) < ASK_AGAIN_DAYS * DAY))
    .slice(0, MAX_STALE);
  if (due.length || stale.length) {
    if (await muted(ctx).catch(() => true)) return null;
    const text = followupText(due, stale, ctx.now);
    if ((await ctx.send(text)) === false) return null;
    s.items = s.items.filter((x) => !due.includes(x));
    for (const i of stale) s.nudged[i.id] = ctx.now;
    if (remember) await remember(text).catch(() => {});
  }
  const alive = new Set(items.map((i) => String(i.id)));
  s.nudged = Object.fromEntries(Object.entries(s.nudged).filter(([id]) => alive.has(id)));
  s.day = today;
  await saveTakip(ctx.kv, s);
  return due.length || stale.length ? { due: due.length, stale: stale.length } : null;
}

// "/takip" komutu: takip edilen planlar; sil, kapat, aç
export async function cmdTakip(args, ctx) {
  const a = plain(args);
  const s = await loadTakip(ctx.kv, true);
  if (["kapat", "kapa", "durdur"].includes(a)) {
    await saveTakip(ctx.kv, { ...s, off: true });
    return "Takibi kapattım: söylediğin planları sormayacağım, Aklımda'da bekleyenleri de hatırlatmayacağım. Açmak için: <code>/takip ac</code>";
  }
  if (["ac", "baslat"].includes(a)) {
    await saveTakip(ctx.kv, { ...s, off: false });
    return "👁 Takip açık: söylediğin planları zamanı gelince akşam 19:00'da sorarım. Liste: <code>/takip</code>";
  }
  const del = /^sil\s+(.+)$/.exec(a);
  if (del && listNumber(del[1])) {
    const n = listNumber(del[1]);
    if (n < 1 || n > s.items.length) return s.items.length ? `1 ile ${s.items.length} arasında bir numara yaz. Liste: /takip` : "Silinecek takip yok.";
    const [gone] = s.items.splice(n - 1, 1);
    await saveTakip(ctx.kv, s);
    return `🗑 Artık sormayacağım: ${esc(gone.q)}`;
  }
  const head = s.off ? "👁 <b>Takip kapalı.</b> Açmak için: <code>/takip ac</code>" : "👁 <b>Takip ettiklerim</b>";
  if (!s.items.length) {
    return `${head}\n\nŞu an takip ettiğim bir plan yok. "Yarın hocaya mail atacağım" gibi bir plan söylersen zamanı gelince akşam 19:00'da sorarım. Aklımda'da ${STALE_DAYS} günden uzun bekleyen işleri de hatırlatırım.`;
  }
  const lines = s.items.map((x, i) => {
    const d = trParts(askDay(x.at));
    return `${i + 1}. <b>${WEEKDAYS[d.wd]} ${two(d.d)}.${two(d.m)}</b> ${esc(x.q)}`;
  });
  return `${head}\n${lines.join("\n")}\n\nSilmek için: <code>/takip sil 1</code> · Kapatmak için: <code>/takip kapat</code>`;
}
