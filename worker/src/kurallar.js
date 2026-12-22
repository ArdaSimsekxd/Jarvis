// Çakışma ve risk kuralları (durum motorunun 4. aşaması). Saf hesap: KV, ağ, yapay zekâ ve yazma yok; yalnız dünya
// modelinin (readWorld) hesapladıklarını ve ham kaynaklarını okur. Bir kaynağı okunmamış ya da eksikse o kural susar:
// tahmin yapılmaz. Sonuçlar şimdilik yalnız Günüm'ün Dikkat bloğunda, inisiyatifin özetinde ve /durum dunya'da görünür.
// Metinler düz yazıdır; HTML'e koyan çağıran esc() ile kaçırır.
import { dayHours, standing } from "./devam.js";
import { fmtTl } from "./harcama.js";
import { dateKey, lessonsFor, plain, trParts, trToMs } from "./logic.js";

const MIN = 60 * 1000, HOUR = 60 * MIN;
export const EVENING = [18, 22];         // sınav hazırlığı için bakılan akşam saatleri
export const STUDY_MIN = 45;             // boş blok sayılan en kısa süre (freeBlocks ile aynı)
export const BUDGET_PCT = 90;            // ödeme öncesi bütçe eşiği
const ORDER = { devam_son: 1, sinav_hazirlik: 2, odeme_butce: 3 };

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
    const cat = p.kat != null ? budget.kat?.[plain(p.kat)] : null;
    const limit = budget.aylik && budget.pct >= BUDGET_PCT ? { ne: "aylık bütçe", pct: budget.pct, left: budget.left }
      : cat && Math.floor((cat.spent * 100) / cat.kurus) >= BUDGET_PCT
        ? { ne: `${cat.ad} bütçesi`, pct: Math.floor((cat.spent * 100) / cat.kurus), left: cat.kurus - cat.spent } : null;
    if (!limit) return [];
    // Yüzdeye ek getirilmez: "%90'ı", "%95'i" sayıya göre değişir
    const tail = limit.left > 0 ? `kalan ${fmtTl(limit.left)}` : `${fmtTl(-limit.left)} aşıldı`;
    return [{ tur: "odeme_butce", ref: p.id,
      metin: `Yarın ödeme: ${p.ad} ${fmtTl(p.kurus)}. Bu ay ${limit.ne}: %${limit.pct} harcandı (${tail}).` }];
  });
}

// Bütün riskler öncelik sırasıyla: { tur, ref, metin }
export function risks(world, schedule, nowMs) {
  if (!world) return [];
  return [...lastChance(world, schedule ?? {}, nowMs), ...examPrep(world, nowMs), ...paymentBudget(world, nowMs)]
    .sort((a, b) => ORDER[a.tur] - ORDER[b.tur]);
}
