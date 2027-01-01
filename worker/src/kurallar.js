// Çakışma ve risk kuralları (durum motorunun 4. aşaması). Saf hesap: KV, ağ, yapay zekâ ve yazma yok; yalnız dünya
// modelinin (readWorld) hesapladıklarını ve ham kaynaklarını okur. Bir kaynağı okunmamış ya da eksikse o kural susar:
// tahmin yapılmaz. Sonuçlar şimdilik yalnız Günüm'ün Dikkat bloğunda, inisiyatifin özetinde ve /durum dunya'da görünür.
// Metinler düz yazıdır; HTML'e koyan çağıran esc() ile kaçırır.
import { dayHours, standing } from "./devam.js";
import { budgetPressure, fmtTl, pressureText } from "./harcama.js";
import { stepMinutes } from "./gorev.js";
import { dateKey, esc, isQuiet, lessonsFor, trParts, trToMs } from "./logic.js";

const MIN = 60 * 1000, HOUR = 60 * MIN;
export const EVENING = [18, 22];         // sınav hazırlığı için bakılan akşam saatleri
export const STUDY_MIN = 45;             // boş blok sayılan en kısa süre (freeBlocks ile aynı)
export const BUDGET_PCT = 90;            // ödeme öncesi bütçe eşiği
const ORDER = { devam_son: 1, sinav_hazirlik: 2, gorev_gecikme: 3, odeme_butce: 4 };
export const SHIFT_LIMIT = 2;           // bu kadar kez kayan adım gecikme sayılır

// Bugün girilmezse devamsızlık sınırı aşılacak dersler: kalan hak bugünkü ders saatinden az. Bugün zaten "girmedim"
// denmişse ya da sınır zaten aşıldıysa kural susar (Günüm'ün devamsızlık satırı onu söyler).
function lastChance(world, schedule, nowMs) {
  if (world.eksik.includes("devamsızlık")) return [];
  const devam = world.kaynak?.devam ?? { courses: {} };
  const today = dateKey(nowMs), wd = trParts(nowMs).wd;
  const { y, m, d } = trParts(nowMs);
  const codes = [...new Set(lessonsFor(schedule, trToMs(y, m, d)).map((l) => l.code))];
  return codes.flatMap((code) => {
    const s = standing(devam, schedule, code), hours = dayHours(schedule, code, wd);
    const marked = devam.courses?.[code]?.days?.some((x) => x.day === today);
    if (!s.weekly || !hours || marked || s.left < 0 || s.left >= hours) return [];
    return [{ tur: "devam_son", ref: code,
      metin: `${code}: bugün girmezsen devamsızlık sınırı aşılır (${s.left} saat hakkın kaldı, bugün ${hours} saat ders var).` }];
  });
}

// Yarın sınav var ve bu akşam (18–22) en az 45 dakikalık boş blok yok. Boş vakit bilinmiyorsa (bos null) ya da akşamdan
// 45 dakika bile kalmadıysa susar. Sınavdan önce teslim varsa onu da söyler.
function examPrep(world, nowMs) {
  const exams = world.sinyaller.filter((x) => x.tur === "sinav_yakin" && x.kalanGun === 1);
  if (!exams.length || world.bos == null) return [];
  const { y, m, d } = trParts(nowMs);
  const from = Math.max(nowMs, trToMs(y, m, d, EVENING[0])), to = trToMs(y, m, d, EVENING[1]);
  if (to - from < STUDY_MIN * MIN) return [];
  const free = world.bos.some((b) => Math.min(b.end, to) - Math.max(b.at, from) >= STUDY_MIN * MIN);
  if (free) return [];
  return exams.map((x) => {
    const at = world.siradaki.find((e) => e.tur === "sinav" && e.id === x.id)?.at ?? Infinity;
    const due = world.siradaki.filter((e) => e.tur === "teslim" && e.at > nowMs && e.at < at).length;
    return { tur: "sinav_hazirlik", ref: x.id,
      metin: `Yarın sınav: ${x.ad}. Bu akşam ${EVENING[0]}–${EVENING[1]} arasında ${STUDY_MIN} dakikalık boş vaktin görünmüyor.${due ? ` Sınavdan önce ${due} teslim de var; önce onu bitir.` : ""}` };
  });
}

// Yarın vadesi gelen ödenmemiş ödeme var ve bu ayın bütçesinin (aylık ya da ödemenin kategorisi) %90'ı harcanmış.
// Bütçe yalnız bu ayındır: yarın yeni ayın 1'iyse ödeme yeni aya düşer, biten ayın bütçesiyle karşılaştırılmaz.
function paymentBudget(world, nowMs) {
  if (["bütçe", "ödemeler", "harcama"].some((n) => world.eksik.includes(n))) return [];
  const budget = world.kaynak?.butce;
  if (!budget) return [];
  const { y, m, d } = trParts(nowMs);
  const tomorrow = dateKey(trToMs(y, m, d + 1)), month = dateKey(nowMs).slice(0, 7);
  return (world.kaynak.payments ?? []).filter((p) => p.day === tomorrow && !p.overdue && p.ay === month).flatMap((p) => {
    const limit = budgetPressure(budget, p.kat, BUDGET_PCT);
    return limit ? [{ tur: "odeme_butce", ref: p.id, metin: `Yarın ödeme: ${p.ad} ${fmtTl(p.kurus)}. ${pressureText(limit)}` }] : [];
  });
}

// Görev gecikmesi: son günü 3 gün içindeki açık görevde kalan adımların süresi (süresiz 45 dk) son güne kadarki boş
// vakti aşıyor (gorevBos: readWorld hesaplar; boş vakit bilinmiyorsa yoktur ve bu kısım susar) ya da bir adım iki ya da
// daha çok kez kaydı. Görevler aynı boş vakti paylaşır: son günü daha erken (ya da aynı) olanların işi de o güne kadar
// bitmeli, bu yüzden son güne göre sırayla toplanır. Görev kaydı okunamazsa susar. ref: görev id'si ya da "id:adım".
function taskDelay(world) {
  if (world.eksik.includes("görevler")) return [];
  const out = [], tasks = world.kaynak?.gorevler ?? [];
  const openOf = (x) => x.adimlar.filter((a) => !a.bitti);
  const needOf = (x) => openOf(x).reduce((n, a) => n + stepMinutes(a), 0);
  const timed = tasks.filter((x) => Number.isFinite(world.gorevBos?.[x.id])).sort((a, b) => a.son.localeCompare(b.son) || a.id - b.id);
  const late = new Map();
  for (const x of timed) {
    const free = world.gorevBos[x.id], need = needOf(x);
    // Aynı son günlü görevler birbirinin işini de görür: hepsi o günün boş vaktini paylaşır
    const sum = timed.filter((t) => t.son <= x.son).reduce((n, t) => n + needOf(t), 0);
    if (need && sum > free) late.set(x.id, { free, need, sum });
  }
  for (const x of tasks) {
    const open = openOf(x), l = late.get(x.id);
    if (l) {
      const [, m, d] = x.son.split("-");
      out.push({ tur: "gorev_gecikme", ref: String(x.id), metin: l.need > l.free
        ? `${x.hedef}: son güne (${d}.${m}) kadar ${open.length} adım ~${l.need} dk, boş vaktin ~${l.free} dk.`
        : `${x.hedef}: tek başına sığıyor ama son günü daha erken ya da aynı olan görevlerle birlikte ${d}.${m}'e kadar ~${l.sum} dk iş var, boş vaktin ~${l.free} dk.` });
    }
    for (const a of open.filter((a) => (a.kayma ?? 0) >= SHIFT_LIMIT)) {
      out.push({ tur: "gorev_gecikme", ref: `${x.id}:${a.n}`, metin: `${x.hedef}: «${a.metin}» ${a.kayma} kez ertelendi.` });
    }
  }
  return out;
}

// Bütün riskler öncelik sırasıyla: { tur, ref, metin }
export function risks(world, schedule, nowMs) {
  if (!world) return [];
  return [...lastChance(world, schedule ?? {}, nowMs), ...examPrep(world, nowMs), ...taskDelay(world), ...paymentBudget(world, nowMs)]
    .sort((a, b) => ORDER[a.tur] - ORDER[b.tur]);
}

// ---------- proaktif teslim (5. aşama) ----------

export const RISK_PREFIX = "risk:";      // risk:<gün>:<tür> -> o gün bildirilen ref'ler (JSON dizi); kural o gün bir kez bakılır
const RISK_TTL = 2 * 24 * 3600;
// Teslim aralıkları (dakika, Türkiye saati) ve okunacak kaynaklar. Ödeme-bütçe ayrı gitmez: checkOdeme'nin bir gün önceki
// hatırlatmasına eklenir. Hatırlatmalar zamanlayıcıda o turun ortak listesinden gelir (yeni KV list yok).
export const DELIVERY = {
  devam_son: { from: 7 * 60, to: 12 * 60, parca: ["devam"], kaynak: ["devamsızlık"] },
  sinav_hazirlik: { from: 16 * 60 + 30, to: 18 * 60, parca: ["hafiza", "fitness", "hatirlatma", "odev"], kaynak: ["hafıza", "hatırlatmalar", "fitness"] },
  gorev_gecikme: { from: 16 * 60 + 30, to: 18 * 60, parca: ["hafiza", "fitness", "hatirlatma", "odev", "gorev"], kaynak: ["görevler", "hafıza", "hatırlatmalar", "fitness"] },
};

export const riskKey = (day, tur) => `${RISK_PREFIX}${day}:${tur}`;

// Bugün bildirilmiş ref'ler (inisiyatif aynı riski yeniden söylemesin diye). Okunamazsa boş.
export async function notifiedRisks(kv, nowMs, tur) {
  try { const v = JSON.parse((await kv.get(riskKey(dateKey(nowMs), tur))) ?? "[]"); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
}

// Cron: aralığı gelen kuralı günde bir kez değerlendirir; risk varsa tek mesajda gönderir. Aralık dışında KV'ye dokunmaz.
// Kaynak okunamazsa işaret yazılmaz, sonraki turda yeniden bakılır; gönderim başarısızsa da öyle. remember: rememberOwn.
export async function checkRisks(ctx, remember = null) {
  const p = trParts(ctx.now), hm = p.hh * 60 + p.mm, day = dateKey(ctx.now);
  if (p.mm % 10 === 0) return { skipped: "otobüs taraması turu" };
  if (isQuiet(ctx.now)) return { skipped: "sessiz saat" };
  // Devamsızlık uyarısı yalnız bugün henüz başlamamış dersi olan günde
  const ahead = new Set(lessonsFor(ctx.schedule ?? {}, trToMs(p.y, p.m, p.d)).filter((l) => l.startMs > ctx.now).map((l) => l.code));
  const due = Object.entries(DELIVERY).filter(([tur, w]) => hm >= w.from && hm < w.to && (tur !== "devam_son" || ahead.size));
  if (!due.length) return { skipped: "aralık dışı" };
  const open = [];
  for (const [tur, w] of due) if ((await ctx.kv.get(riskKey(day, tur))) == null) open.push([tur, w]);
  if (!open.length) return { skipped: "bugün bakıldı" };
  const world = ctx.world ?? (await import("./dunya.js")).worldReader(ctx);   // dunya.js bu dosyayı içe aktarır
  const found = [], checked = [];
  for (const [tur, w] of open) {
    const state = await world({ parca: w.parca });
    if (w.kaynak.some((n) => state.eksik.includes(n))) continue;   // bilinmiyor: susup sonra yeniden bak
    if (tur !== "devam_son" && state.bos == null) continue;   // boş vakit bilinmiyor: sonra yeniden bak
    checked.push(tur);
    found.push(...risks(state, ctx.schedule, ctx.now).filter((r) => r.tur === tur && (tur !== "devam_son" || ahead.has(r.ref))));
  }
  if (found.length) {
    const text = ["⚠️ <b>Dikkat</b>", ...found.map((r) => "• " + esc(r.metin))].join("\n");
    if ((await ctx.send(text)) === false) return { skipped: "gönderilemedi" };
    await Promise.resolve(remember?.(text)).catch(() => {});   // geçmişe yazılamasa da işaret yazılır: ikinci kez gitmesin
  }
  await Promise.all(checked.map((tur) => ctx.kv.put(riskKey(day, tur),
    JSON.stringify(found.filter((r) => r.tur === tur).map((r) => String(r.ref))), { expirationTtl: RISK_TTL })));
  return found.length ? { sent: found.map((r) => `${r.tur}:${r.ref}`) } : { skipped: "risk yok", checked };
}
