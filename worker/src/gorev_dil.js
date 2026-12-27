// Görevler için doğal dil (görev motorunun 5. aşaması). Açık cümleleri yapay zekâ olmadan /gorev komutuna çevirir;
// planlayıcı istemine yeni eylem eklenmez (istem sınırı). Komutun kendi denetimleri aynen geçerli.
// Dönen: { args } (/gorev argümanı), { reply } (gönderilecek metin, hiçbir şey yazılmadı) ya da null (eşleşmedi:
// mesaj sohbete ve planlayıcıya gider). İçinde "görev" ya da "adım" geçmeyen cümle yalnız tek bir açık görev ya da
// adımla eşleşirse işlenir; eşleşmezse ya da birden çok adaya uyarsa null döner, mesaj yutulmaz.
import { READ_FAIL, deadline, loadTasks, openTasks } from "./gorev.js";
import { PENDING_KEY, esc, listNumber, plain, stems } from "./logic.js";

const CLOSE_TTL = 600;
// "bitti" ve "tamamlandı" genel sözler ("ders bitti"): görev ya da adım kelimesi ya da görevin tam adı ister
const DONE_MINE = /^(?:bitirdim|tamamladim|hallettim)$/;
const DONE_ANY = /^(?:bitti|tamamlandi)$/;
const SHIFT = /^(?:ertele|erteliyorum|erteledim|ertelerim|kaydir|kaydiriyorum|kaydirdim)$/;
const TAKE = /^(?:al|aliyorum|aldim)$/;   // "raporu perşembeye al": yalnız günle
const FILLER = /^(?:adim\p{L}*|kismi\p{L}*|isi(?:ni)?|de|da|ve|bu|su|sadece|artik|simdi|bugun|bugunku|hepsini|tamamen)$/u;
const TASK_WORD = /^gorev\p{L}*$/u;
const PREFILTER = /(gorev|adim|bitirdim|tamamladim|hallettim|bitti|tamamlandi|ertel|kaydir|planla|plan(?:i|ini)? (?:cikar|yap)|ne kaldi|(?:^| )al(?:iyorum|dim)?$)/;

// Kelimeler: ham (görev ve adım metni için büyük harf korunur) ve sade (eşleştirme için; noktalama ve kesme işareti atılır)
function tokens(text) {
  const raw = String(text ?? "").trim().replace(/^jarvis[, ]+/i, "").replace(/[.!?]+$/, "").split(/\s+/).filter(Boolean);
  return { raw, pw: raw.map((w) => plain(w).replace(/[,:;]/g, "").replace(/['’]/g, "")) };
}

// İki kelime aynı köke iniyor mu ("projesinde" ~ "projesi", "raporunu" ~ "raporu", "rapor" ~ "raporu"): birinin kökü
// ötekinin başı (en az 3 harf; belirtme eki "-ni/-yi" stems'te yok, önekle yakalanır)
const same = (g, w) => stems(w).some((x) => x.length >= 3 && g.startsWith(x)) || stems(g).some((x) => x.length >= 4 && w.startsWith(x));
const words = (text) => plain(text).replace(/['’]/g, "").split(/[^\p{L}\p{N}.]+/u).filter(Boolean);
const covers = (given, target) => given.length > 0 && given.every((g) => target.some((w) => same(g, w)));

// "cumaya", "yarına", "24.12'ye" -> "YYYY-AA-GG" (geçmiş ya da bir yıldan uzak değil)
function dayOf(w, nowMs) {
  for (const st of stems(w)) { const d = deadline(st, nowMs); if (d) return d; }
  return null;
}

// Görev parçası: "1. görev(in)" numarası ya da adıyla (ek almış olabilir). Boşsa tek açık görev. Dönen: aday görevler.
function tasksFor(part, open) {
  const p = part.filter((w) => !TASK_WORD.test(w) && w !== "icin" && w !== "diye");
  if (!p.length) return part.some((w) => TASK_WORD.test(w)) || !part.length ? (open.length === 1 ? open : []) : [];
  if (p.length === 1 && part.length === 2 && TASK_WORD.test(part[1])) {
    const n = listNumber(p[0]);
    if (n) return open.filter((x) => x.id === n);
  }
  return open.filter((x) => covers(p, words(x.hedef)));
}

// Adım parçası: "1. görevin 2. adımı" ya da metinle. Görev parçası ve adım parçası her bölünmede denenir.
function stepsFor(ws, open) {
  const nums = /^(\S+) (gorev\S*) (\S+) adim\S*$/.exec(ws.join(" ")) ?? /^()()(\S+) adim\S*$/.exec(ws.join(" "));
  if (nums && listNumber(nums[3])) {
    const n = listNumber(nums[3]);
    return tasksFor(nums[1] ? [nums[1], nums[2]] : [], open).flatMap((x) => x.adimlar.filter((a) => a.n === n && !a.bitti).map((a) => [x, a]));
  }
  const out = new Map();
  for (let k = 0; k < ws.length; k += 1) {
    const sp = ws.slice(k).filter((w) => !FILLER.test(w) && !TASK_WORD.test(w));
    if (!sp.length) continue;
    for (const x of k ? tasksFor(ws.slice(0, k), open) : open) {
      for (const a of x.adimlar) if (!a.bitti && covers(sp, words(a.metin))) out.set(`${x.id}:${a.n}`, [x, a]);
    }
  }
  return [...out.values()];
}

const pick = (list, kw, one, many) => {
  if (list.length === 1) return one(list[0]);
  if (!kw) return null;   // görev ya da adım kelimesi yoksa: sohbete düşsün
  return { reply: many(list) };
};
const stepOptions = (list, verb) => list.length
  ? `Hangi adım?\n${list.slice(0, 5).map(([x, a]) => `• ${esc(x.hedef)}: ${esc(a.metin)} · <code>/gorev ${verb} ${x.id} ${a.n}</code>`).join("\n")}`
  : "Bu adımı açık görevlerde bulamadım. Liste: <code>/gorev</code>";
const taskOptions = (list, verb) => list.length
  ? `Hangi görev?\n${list.slice(0, 5).map((x) => `• ${esc(x.hedef)} · <code>/gorev ${verb} ${x.id}</code>`).join("\n")}`
  : "Bu görevi açık görevlerde bulamadım. Liste: <code>/gorev</code>";

export async function taskRequest(text, ctx) {
  const { raw, pw } = tokens(text);
  const s = pw.join(" ");
  if (!pw.length || !PREFILTER.test(s)) return null;
  const question = String(text ?? "").includes("?");
  const kw = pw.some((w) => TASK_WORD.test(w) || /^adim/.test(w));
  const gorevWord = pw.some((w) => TASK_WORD.test(w));

  // Okuma: liste
  if (/^(?:acik )?gorev(?:ler|lerim)(?: (?:neler|ne durumda|nasil gidiyor|listesi))?$/.test(s) || /^gorevlerim(?:i)? (?:goster|listele|ne durumda bi baksana)$/.test(s)) return { args: "" };

  let s0;
  try { s0 = await loadTasks(ctx.kv, true); } catch { return kw ? { reply: READ_FAIL } : null; }   // görev sözü yoksa planlayıcıya geçer
  const open = openTasks(s0).sort((a, b) => a.son.localeCompare(b.son) || a.id - b.id);
  if (!open.length && !kw) return null;
  const last = pw.at(-1);

  // Okuma: "EE452 projesinde ne kaldı", "EE452 projesi ne durumda"
  const left = /^(.+) (?:ne kaldi|ne durumda)$/.exec(s);
  if (left) return pick(tasksFor(left[1].split(" "), open), gorevWord, (x) => ({ args: String(x.id) }), (l) => taskOptions(l, ""));
  if (question) return null;   // soru kayıt değil

  // Görev ekle: "yeni görev: EE452 projesi, son gün cuma", "cumaya kadar EE452 projesi diye görev ekle"
  const addAt = pw.findIndex((w, i) => (w === "yeni" && TASK_WORD.test(pw[i + 1] ?? "")) || (TASK_WORD.test(w) && /^(?:ekle|ac|olustur)$/.test(pw[i + 1] ?? "")));
  if (addAt >= 0) {
    const keep = raw.map((w, i) => i !== addAt && i !== addAt + 1 && !(/^(?:diye|bir)$/.test(pw[i]) && i >= addAt - 2 && i < addAt));
    let son = null;
    pw.forEach((w, i) => {
      if (son || !keep[i]) return;
      if (pw[i + 1] === "kadar" && dayOf(w, ctx.now)) { son = dayOf(w, ctx.now); keep[i] = keep[i + 1] = false; }
      else if (w === "son" && /^gunu?$/.test(pw[i + 1] ?? "") && pw[i + 2] && dayOf(pw[i + 2], ctx.now)) { son = dayOf(pw[i + 2], ctx.now); keep[i] = keep[i + 1] = keep[i + 2] = false; }
    });
    const hedef = raw.filter((_, i) => keep[i]).join(" ").replace(/^[:,;\s]+|[:,;\s]+$/g, "").replace(/\|/g, " ");
    if (!hedef || !son) return { reply: "Görevi ve son günü yaz: “yeni görev: EE452 projesi, son gün cuma” ya da <code>/gorev ekle EE452 projesi | cuma</code>" };
    return { args: `ekle ${hedef} | ${son}` };
  }

  // Adım ekle: "EE452 projesine adım ekle: raporu yaz, 60 dakika, çarşamba"
  const stepAt = pw.findIndex((w, i) => /^adim$/.test(w) && /^ekle$/.test(pw[i + 1] ?? ""));
  if (stepAt >= 0) {
    const targets = tasksFor(pw.slice(0, stepAt), open);
    const parts = raw.slice(stepAt + 2).join(" ").replace(/^[:\s]+/, "").replace(/\|/g, " ").split(/[,;]/).map((p) => p.trim()).filter(Boolean);
    const [metin, ...extra] = parts;
    let dk = "", gun = "";
    for (const p of extra) {
      const m = /^(\d{1,3}) ?(?:dk|dakika|dakikalik)$/i.exec(plain(p));
      if (m && !dk) dk = m[1];
      else if (!gun && !p.includes(" ") && dayOf(plain(p).replace(/['’]/g, ""), ctx.now)) gun = dayOf(plain(p).replace(/['’]/g, ""), ctx.now);
      else return { reply: "Adımı, süresini ve gününü virgülle ayır: “EE452 projesine adım ekle: raporu yaz, 60 dakika, çarşamba”" };
    }
    if (!metin) return { reply: "Adımı yaz: “EE452 projesine adım ekle: raporu yaz, 60 dakika, çarşamba”" };
    return pick(targets, true, (x) => ({ args: `adim ${x.id} ${metin}${dk || gun ? ` | ${dk} | ${gun}` : ""}`.replace(/ \| $/, "") }), (l) => taskOptions(l, "adim"));
  }

  // Plan: "EE452 projesini planla", "EE452 projesi için plan çıkar", "adımlara böl"
  const planAt = last === "planla" ? pw.length - 1 : /^(?:plan(?:i|ini)? (?:cikar|yap)|adimlara bol)$/.test(pw.slice(-2).join(" ")) ? pw.length - 2 : -1;
  if (planAt >= 0) return pick(tasksFor(pw.slice(0, planAt), open), kw, (x) => ({ args: `planla ${x.id}` }), (l) => taskOptions(l, "planla"));

  // Sil: yalnız "görev" kelimesiyle; komut onay ister, hiçbir şey silinmez
  if (last === "sil" && gorevWord) return pick(tasksFor(pw.slice(0, -1), open), true, (x) => ({ args: `sil ${x.id}` }), (l) => taskOptions(l, "sil"));

  // Bitti: görevin tam adı ya da "görev" kelimesiyle kapatma (onay), yoksa adım
  if (DONE_MINE.test(last) || DONE_ANY.test(last)) {
    const ws = pw.slice(0, -1);
    const named = ws.filter((w) => !TASK_WORD.test(w) && !FILLER.test(w));
    const whole = open.filter((x) => covers(named, words(x.hedef)) && (gorevWord || covers(words(x.hedef), named)));
    if (whole.length === 1 && !ws.some((w) => /^adim/.test(w))) return closeTask(ctx, whole[0]);
    if (!DONE_MINE.test(last) && !kw) return null;
    return pick(stepsFor(ws, open), kw, ([x, a]) => ({ args: `tamam ${x.id} ${a.n}` }), (l) => stepOptions(l, "tamam"));
  }

  // Kaydır: "raporu erteliyorum", "raporu perşembeye al", "1. görevin 2. adımını yarına kaydır"
  if (SHIFT.test(last) || TAKE.test(last)) {
    let ws = pw.slice(0, -1);
    const gun = ws.length ? dayOf(ws.at(-1), ctx.now) : null;
    if (gun) ws = ws.slice(0, -1);
    if (TAKE.test(last) && !gun) return null;
    return pick(stepsFor(ws, open), kw, ([x, a]) => ({ args: `kaydir ${x.id} ${a.n}${gun ? ` ${gun}` : ""}` }), (l) => stepOptions(l, "kaydir"));
  }
  return null;
}

// Görevi kapatmadan önce sorar: "evet" /gorev bitti N çalıştırır (yapay zekâsız da). Başka onay bekliyorsa onu ezmez.
async function closeTask(ctx, x) {
  const open = x.adimlar.filter((a) => !a.bitti).length;
  const what = `<b>${esc(x.hedef)}</b> görevini kapatayım mı?${open ? ` (${open} adım işaretlenmeden kalır)` : ""}`;
  if ((await ctx.kv.get(PENDING_KEY)) != null) return { reply: `${what}\nKapatmak için: <code>/gorev bitti ${x.id}</code>` };
  await ctx.kv.put(PENDING_KEY, JSON.stringify({ command: "gorev", args: `bitti ${x.id}` }), { expirationTtl: CLOSE_TTL });
  return { reply: `🏁 ${what} (<b>evet</b> / <b>hayır</b>)` };
}

// Akşam sorusuna kısmi cevap: "1 ve 3 bitti", "ilkini bitirdim", "sadece 2'yi kaydır". Dönen: { verb, picks } ya da null.
export function partialAnswer(s, count) {
  const m = /^(?:sadece |yalniz(?:ca)? )?(.+?) (bitti|bitirdim|tamamladim|yaptim|kaydir|ertele|erteledim)$/.exec(s);
  if (!m) return null;
  const nums = m[1].split(/\s*(?:,|\bve\b)\s*/).filter(Boolean).map((w) => listNumber(w));
  if (!nums.length || nums.some((n) => !n || n > count)) return null;
  return { verb: /^(?:kaydir|ertele|erteledim)$/.test(m[2]) ? "kaydir" : "tamam", picks: [...new Set(nums)] };
}
