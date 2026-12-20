// Finalden kaç almalıyım: tek dersin not grupları ve ağırlıklarıyla, hedef ortalama için finalde gereken puan.
// Yanlış hesap uydurulmaz: ağırlık yoksa (Canvas'ta ve elle), final grubu belirsizse ya da final dışında notu
// girilmemiş bir grup varsa hesap yapılmaz, eksik söylenir. Harf notu ve geçme sınırı uydurulmaz (bağıl not olabilir).
// Bir sorgu Canvas'a en fazla 2 istek atar: aktif dersler ve o dersin assignment_groups listesi. Grup listesi
// 10 dakika ctx.cache'te (Durable Object) durur; KV'ye yalnız elle girilen ağırlıklar yazılır. Yapay zekâ kullanılmaz.

import { esc, plain } from "./logic.js";

export const WEIGHT_PREFIX = "final:agirlik:";   // + Canvas ders kimliği -> { grup adı: ağırlık }
const CACHE_PREFIX = "final:gruplar:";           // + ders kimliği; ctx.cache'te
const CACHE_TTL = 10 * 60;
export const TARGETS = [50, 60, 70, 80, 90];
const ACTIVE = "courses?enrollment_state=active&per_page=100";
const groupsPath = (id) => `courses/${id}/assignment_groups?per_page=100&include[]=assignments&include[]=submission`;

export const FINAL_HELP = [
  "🎯 <b>Finalden kaç almalıyım</b>",
  "<code>/final EE101</code> 50-90 ortalama için finalde gereken puan",
  "<code>/final EE101 hedef 70</code> yalnız 70 ortalama için",
  "<code>/final EE101 agirlik vize 30 odev 20 final 50</code> Canvas'ta ağırlık yoksa ya da yanlışsa elle gir (toplam 100)",
  "<code>/final EE101 agirlik sil</code> elle girilen ağırlıkları sil",
  "Bütünleme hesaba katılmaz. Harf notu söylenmez: geçme sınırı derse ve sınıfa göre değişebilir.",
].join("\n");

const norm = (text) => plain(text).replace(/[^0-9a-z]/g, "");
const courseLabel = (c) => c?.course_code || c?.name || "";
const fmt = (n) => String(Math.round(n * 10) / 10).replace(".", ",");

// Ad ya da kod parçasıyla tek ders bulur: { course } ya da { many: [...] } ya da {}.
export function findCourse(courses, word) {
  const key = norm(word);
  if (!key) return {};
  const hits = courses.filter((c) => norm(c.course_code).includes(key) || norm(c.name).includes(key));
  if (hits.length === 1) return { course: hits[0] };
  const exact = hits.filter((c) => norm(c.course_code) === key);
  if (exact.length === 1) return { course: exact[0] };
  return hits.length ? { many: hits } : {};
}

export const isFinalName = (name) => { const p = plain(name); return /final/.test(p) && !/butunleme|\bbut\b|make ?up|resit/.test(p); };

// Bir grubun yüzdesi: notu girilmiş, mazeretsiz, ortalamaya katılan ödevlerden. Hiç not yoksa null.
export function groupPercent(group) {
  let got = 0, max = 0;
  for (const a of group.assignments ?? []) {
    const sub = a?.submission;
    if (!(a?.points_possible > 0) || a.omit_from_final_grade || !sub || sub.excused || sub.score == null) continue;
    got += Number(sub.score);
    max += Number(a.points_possible);
  }
  return max > 0 ? (got / max) * 100 : null;
}

// Elle girilen "vize 30 odev 20 final 50" -> { vize: 30, odev: 20, final: 50 } ya da { error }
export function parseWeights(words) {
  const out = {};
  for (let i = 0; i < words.length; i += 2) {
    const name = plain(words[i] ?? ""), w = Number(String(words[i + 1] ?? "").replace(",", "."));
    if (!name || !/^\d+([.,]\d+)?$/.test(String(words[i + 1] ?? "")) || !(w > 0) || w > 100) return { error: "ad ağırlık çiftleri" };
    out[name] = (out[name] ?? 0) + w;
  }
  const total = Object.values(out).reduce((s, w) => s + w, 0);
  if (!Object.keys(out).length) return { error: "ad ağırlık çiftleri" };
  if (Math.abs(total - 100) > 0.5) return { error: `toplam 100 olmalı (şu an ${fmt(total)})` };
  if (Object.keys(out).filter(isFinalName).length !== 1) return { error: "tam bir tane final olmalı" };
  return { weights: out };
}

// Canvas grupları + (varsa) elle ağırlıklar -> hesaba girecek bölümler ya da hesap yapılamama nedeni.
// Dönen: { parts: [{ name, weight, pct, final }], source } ya da { stop: metin }
export function resolveParts(course, groups, manual) {
  const list = (groups ?? []).map((g) => ({ name: String(g.name ?? ""), weight: Number(g.group_weight) || 0, pct: groupPercent(g) }));
  let parts, source;
  if (manual) {
    source = "elle";
    parts = [];
    for (const [name, weight] of Object.entries(manual)) {
      const final = isFinalName(name);
      const hits = list.filter((g) => stemsMatch(g.name, name));
      if (hits.length > 1) return { stop: `"${esc(name)}" birden çok grupla eşleşti: ${hits.map((g) => esc(g.name)).join(", ")}. Daha açık bir ad yaz.` };
      if (!hits.length && !final) return { stop: `"${esc(name)}" adında bir not grubu bu derste yok. Gruplar: ${list.map((g) => esc(g.name)).join(", ") || "—"}` };
      parts.push({ name: hits[0]?.name ?? name, weight, pct: hits[0]?.pct ?? null, final });
    }
  } else {
    const sum = list.reduce((s, g) => s + g.weight, 0);
    if (!course.apply_assignment_group_weights || Math.abs(sum - 100) > 0.5) {
      const names = list.map((g) => esc(g.name)).join(", ") || "—";
      return { stop: `Bu derste Canvas'ta kullanılabilir ağırlık yok${course.apply_assignment_group_weights ? ` (toplam ${fmt(sum)})` : ""}, tahminle hesap yapmıyorum.\nNot grupları: ${names}\nAğırlıkları ders izlencesinden gir: <code>/final ${esc(courseLabel(course))} agirlik vize 30 odev 20 final 50</code>` };
    }
    source = "Canvas";
    parts = list.filter((g) => g.weight > 0).map((g) => ({ ...g, final: isFinalName(g.name) }));
    const finals = parts.filter((p) => p.final);
    if (finals.length !== 1) return { stop: `Final grubunu ${finals.length ? "tek başına seçemedim" : "bulamadım"} (gruplar: ${parts.map((p) => esc(p.name)).join(", ")}). Ağırlıkları elle gir: <code>/final ${esc(courseLabel(course))} agirlik …</code>` };
  }
  const empty = parts.filter((p) => !p.final && p.pct == null);
  if (empty.length) return { stop: `Şu grupların notu henüz girilmemiş: ${empty.map((p) => esc(p.name)).join(", ")}. Hepsi girilmeden finalde gereken puanı hesaplamıyorum.` };
  return { parts, source };
}

// Ad eşleşmesi: elle yazılan kelime grubun adındaki bir kelimenin başıyla eşleşir ("vize" -> "Vize Sınavı", "odev" -> "Ödevler")
function stemsMatch(groupName, word) {
  const key = norm(word);
  return plain(groupName).split(/[^0-9a-z]+/).some((w) => w && w.startsWith(key));
}

// Hedef ortalama için finalde gereken yüzde (0-100 dışına çıkabilir) ve şu anki katkı
export function needed(parts, target) {
  const fin = parts.find((p) => p.final);
  const other = parts.filter((p) => !p.final).reduce((s, p) => s + p.weight * p.pct, 0);
  const total = parts.reduce((s, p) => s + p.weight, 0);
  return (target * total - other) / fin.weight;
}

export function weightedAverage(parts) {
  const total = parts.reduce((s, p) => s + p.weight, 0);
  return parts.reduce((s, p) => s + p.weight * p.pct, 0) / total;
}

export function resultText(course, parts, source, target = null) {
  const title = `🎯 <b>${esc(courseLabel(course))}</b>`;
  const basis = `<i>Ağırlıklar (${source}): ${parts.map((p) => `${esc(p.name)} %${fmt(p.weight)}${p.pct == null ? "" : ` → ${fmt(p.pct)}`}`).join(", ")}</i>`;
  const fin = parts.find((p) => p.final);
  if (fin.pct != null) return [title, `Final notun girilmiş (${fmt(fin.pct)}). Ağırlıklı dönem ortalaman: <b>${fmt(weightedAverage(parts))}</b>`, basis].join("\n");
  const line = (t) => {
    const x = needed(parts, t);
    if (x > 100) return `• ${t} ortalama: finalden 100 alsan bile yetmiyor`;
    if (x <= 0) return `• ${t} ortalama: finale girmen yeter`;
    return `• ${t} ortalama: finalden en az <b>${fmt(Math.ceil(x * 10) / 10)}</b>`;
  };
  const asked = target != null ? [target] : TARGETS;
  const max = weightedAverage(parts.map((p) => (p.final ? { ...p, pct: 100 } : p)));   // finalden 100 alınca
  const cap = asked.some((t) => needed(parts, t) > 100) ? `Finalden 100 alırsan ortalaman en fazla ${fmt(max)} olur.` : "";
  const lines = asked.map(line);
  return [title, ...lines, cap, basis].filter(Boolean).join("\n");
}

async function loadGroups(ctx, id) {
  const name = `${CACHE_PREFIX}${id}`;
  const hit = await ctx.cache?.get(name).catch(() => null);
  if (hit) return hit;
  const groups = await ctx.canvas(groupsPath(id));
  if (!Array.isArray(groups)) throw new Error("Canvas not grupları okunamadı");
  await ctx.cache?.put(name, groups, CACHE_TTL).catch(() => {});
  return groups;
}

async function loadManual(kv, id) {
  try { return JSON.parse((await kv.get(`${WEIGHT_PREFIX}${id}`)) ?? "null"); } catch { return null; }
}

const KEYWORDS = ["hedef", "agirlik", "agirliklar"];
const NOT_COURSE = new Set(["vize", "ve", "bu", "donem", "ben", "benim", "sinav", "sinavi", "sinavinda", "sinavindan"]);

// "XX101 finalinden kaç almalıyım?", "70 ortalama için ... kaç almam lazım?" -> /final argümanı; değilse null.
export function finalRequest(text) {
  let s = plain(text).replace(/\s+/g, " ").replace(/^jarvis[, ]+/, "").replace(/[?.!]+$/, "");
  let target = "";
  const pre = /^(?:(\d{1,3}) ortalamam? icin|ortalamam (\d{1,3}) olsun diye|ortalamamin (\d{1,3}) olmasi icin),? /.exec(s);
  const post = /,? (?:(\d{1,3}) ortalama icin|ortalamam (\d{1,3}) olsun)$/.exec(s);
  for (const m of [pre, post]) if (m) { target = m[1] ?? m[2] ?? m[3]; s = s.replace(m[0], ""); }
  const m = /^(?:(.+?) )?final(?:in)?(?:d[ae]n?)? kac (?:almaliyim|almam (?:lazim|gerek(?:iyor|ir)?))$/.exec(s);
  if (!m) return null;
  const words = (m[1] ?? "").replace(/ ders(?:inin|inden|i icin|i)$/, "").split(" ").filter(Boolean).map((w) => w.replace(/'.*$/, ""));
  if (words.length > 3 || words.some((w) => NOT_COURSE.has(w) || !/^[a-z0-9]+$/.test(w))) return null;
  return words.length && target ? `${words.join(" ")} hedef ${target}` : words.join(" ");
}

export async function cmdFinal(args, ctx) {
  if (!ctx.canvas) return "Canvas bağlantısı henüz kurulmamış. <b>Botu kur</b> iş akışını bir kez çalıştırmak gerekiyor.";
  const words = String(args ?? "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (["yardim", "help"].includes(plain(words[0] ?? ""))) return FINAL_HELP;
  const k = words.findIndex((w) => KEYWORDS.includes(plain(w)));
  const query = (k < 0 ? words : words.slice(0, k)).join(" ");
  const keyword = k < 0 ? "" : plain(words[k]).replace(/lar$/, "");
  const rest = k < 0 ? [] : words.slice(k + 1);

  let courses;
  try {
    courses = await ctx.canvas(ACTIVE);
    if (!Array.isArray(courses)) throw new Error("Canvas ders listesi okunamadı");
  } catch (err) {
    console.error("final: dersler okunamadı", err?.message);
    return "Canvas'a şu an ulaşamadım, birazdan tekrar dener misin?";
  }
  courses = courses.filter((c) => c?.id && !c.access_restricted_by_date);
  const listing = courses.map((c) => `• ${esc(courseLabel(c))}`).join("\n");
  if (!query) return `${FINAL_HELP}\n\n<b>Aktif dersler</b>\n${listing || "—"}`;
  const { course, many } = findCourse(courses, query);
  if (!course) return many
    ? `"${esc(query)}" birden çok dersle eşleşti:\n${many.map((c) => `• ${esc(courseLabel(c))}`).join("\n")}\nDers kodunu tam yaz.`
    : `"${esc(query)}" adında aktif ders bulamadım.\n<b>Aktif dersler</b>\n${listing || "—"}`;

  const weightKey = `${WEIGHT_PREFIX}${course.id}`;
  if (keyword === "agirlik") {
    if (["sil", "kaldir"].includes(plain(rest[0] ?? ""))) {
      await ctx.kv.delete(weightKey);
      return `🎯 ${esc(courseLabel(course))} için elle girilen ağırlıklar silindi.`;
    }
    const parsed = parseWeights(rest);
    if (parsed.error) return `Ağırlıkları okuyamadım: ${esc(parsed.error)}.\nÖrnek: <code>/final ${esc(courseLabel(course))} agirlik vize 30 odev 20 final 50</code>`;
    await ctx.kv.put(weightKey, JSON.stringify(parsed.weights));
  }
  let target = null;
  if (keyword === "hedef") {
    target = Number(String(rest[0] ?? "").replace(",", "."));
    if (!/^\d+([.,]\d+)?$/.test(String(rest[0] ?? "")) || target <= 0 || target > 100) return "Hedef ortalamayı 1-100 arası bir sayı olarak yaz. Örnek: <code>/final EE101 hedef 70</code>";
  }

  let groups;
  try {
    groups = await loadGroups(ctx, course.id);
  } catch (err) {
    console.error("final: gruplar okunamadı", err?.message);
    return "Canvas'tan bu dersin notlarını şu an okuyamadım, birazdan tekrar dener misin?";
  }
  const r = resolveParts(course, groups, await loadManual(ctx.kv, course.id));
  if (r.stop) return `🎯 <b>${esc(courseLabel(course))}</b>\n${r.stop}`;
  return resultText(course, r.parts, r.source, target);
}
