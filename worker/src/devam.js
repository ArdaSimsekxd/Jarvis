// Devamsızlık sayacı: kaçırılan ders saatleri elle girilir, süreler ders programından (DERS_PROGRAMI) gelir.
// Hak = haftalık ders saati × dönem haftası × sınır yüzdesi. Kayıt yalnız KV'de; yapay zekâ ve Canvas yok.
// Ders sonu yoklaması (açıksa, cron): dersin son bloğu bitince bir kez "girdin mi?" diye sorar; cevap beyin_onay.js'te.
import { ReadFail, PENDING_KEY, dateKey, esc, isQuiet, lessonsFor, pastDay, plain, trParts } from "./logic.js";

export const DEVAM_KEY = "devam";   // { weeks?, yoklama?, courses: { KOD: { limit?, days: [{ day: "YYYY-AA-GG", hours }] } } }
export const ASKED_PREFIX = "devam:soruldu:";      // + gün:KOD, aynı gün aynı derse ikinci soru gitmez
export const SCHOOL_DAY_KEY = "kestirme:okul:gun"; // son "okula vardım" anı (kestirme.js yazar; 2 saatlik bekleme anahtarından uzun durur)
export const ASK_FROM_MIN = 15;
export const ASK_UNTIL_MIN = 45;
export const YOKLAMA_TTL = 2 * 3600;               // cevap bekleme süresi
const MARK_TTL = 2 * 24 * 3600;
export const DEFAULT_WEEKS = 14;
export const DEFAULT_LIMIT = 30;

export const DEVAM_HELP = [
  "🗓 <b>Devamsızlık</b>",
  "<code>/devamsizlik</code> bütün derslerde kullanılan ve kalan hak",
  "<code>/devamsizlik XX101</code> bugünkü dersi devamsızlık say (süre programdan)",
  "<code>/devamsizlik XX101 1</code> yalnız 1 saatini kaçırdım · <code>/devamsizlik XX101 dun</code> başka gün",
  "<code>/devamsizlik XX101 sil</code> son kaydı geri al · <code>sil 2027-01-05</code> o günü",
  "<code>/devamsizlik XX101 sinir 20</code> o dersin sınırı (%) · <code>/devamsizlik donem 14</code> dönem haftası",
  "<code>/devamsizlik yoklama ac</code> ders bitince \"girdin mi?\" diye sorayım (<code>kapat</code> ile ya da soruya <b>sorma</b> diyerek kapanır)",
].join("\n");

const norm = (s) => plain(s).replace(/[^a-z0-9]/g, "");
const minutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

// Bir dersin o haftanın gününde programdaki saati (60 dakika ≈ 1 saat, en az 1). Programda yoksa 0.
export function dayHours(schedule, code, wd) {
  const mins = (schedule?.[wd] ?? []).filter((x) => norm(x.code) === norm(code))
    .reduce((s, x) => s + minutes(x.end) - minutes(x.start), 0);
  return mins > 0 ? Math.max(1, Math.round(mins / 60)) : 0;
}

export function weeklyHours(schedule, code) {
  let sum = 0;
  for (let wd = 0; wd < 7; wd += 1) sum += dayHours(schedule, code, wd);
  return sum;
}

// Programdaki ders kodları (yazıldığı gibi), tekrarsız
export function courseCodes(schedule) {
  return [...new Set(Object.values(schedule ?? {}).flat().map((x) => x.code))];
}

export async function loadDevam(kv, strict = false) {
  try {
    const s = JSON.parse((await kv.get(DEVAM_KEY)) ?? "null");
    if (s && typeof s.courses === "object" && s.courses) return s;
    if (strict && s !== null) throw new Error("devamsızlık kaydı bozuk");
  } catch (err) {
    if (strict) throw new ReadFail(err?.message);
  }
  return { courses: {} };
}

// Hak ve kullanılan saat. defaults: hafta ya da sınır varsayılandan geliyorsa true.
export function standing(state, schedule, code) {
  const c = state.courses?.[code] ?? {};
  const weeks = state.weeks ?? DEFAULT_WEEKS;
  const limit = c.limit ?? DEFAULT_LIMIT;
  const weekly = weeklyHours(schedule, code);
  const allowed = Math.floor((weekly * weeks * limit) / 100);
  const used = (c.days ?? []).reduce((s, d) => s + d.hours, 0);
  return { weekly, allowed, used, left: allowed - used, defaults: state.weeks == null || c.limit == null };
}

function warning(s) {
  if (s.left < 0) return `⛔ Sınır ${-s.left} saat aşıldı.`;
  if (s.left < s.weekly) return "⚠️ Bir hafta daha gelmezsen sınırı aşarsın.";
  return "";
}

function line(code, s) {
  return `• <b>${esc(code)}</b>: ${s.used}/${s.allowed} saat · ${s.left >= 0 ? `${s.left} saat kaldı` : "sınır aşıldı"}`;
}

const CHANGE_HINT = "(izlencene göre değiştir: <code>/devamsizlik donem 14</code>, <code>/devamsizlik XX101 sinir 20</code>)";
const DEFAULT_NOTE = `<i>Varsayılan: ${DEFAULT_WEEKS} hafta, %${DEFAULT_LIMIT} ${CHANGE_HINT}</i>`;

// Hesapta kullanılan hafta ve sınır; yalnız varsayılandan gelen "(varsayılan)" diye işaretlenir. Hiçbiri varsayılan
// değilse not yok, hepsi varsayılansa eski kısa not.
function basisNote(state, codes) {
  const custom = codes.filter((c) => state.courses?.[c]?.limit != null);
  const defLimit = custom.length < codes.length;
  if (state.weeks != null && !defLimit) return "";
  if (state.weeks == null && !custom.length) return DEFAULT_NOTE;
  const weeks = state.weeks == null ? `${DEFAULT_WEEKS} hafta (varsayılan)` : `${state.weeks} hafta`;
  const set = custom.map((c) => `${esc(c)} %${state.courses[c].limit}`).join(", ");
  const limit = defLimit ? `%${DEFAULT_LIMIT} (varsayılan)${set ? `; ${set}` : ""}` : set;
  return `<i>Hesap: dönem ${weeks}, sınır ${limit} ${CHANGE_HINT}</i>`;
}

// O gün dersi olan ve kalan hakkı bir haftalık dersten az olan dersler: { code, left }
export function devamRisks(state, schedule, codes) {
  return [...new Set(codes)].map((code) => ({ code, ...standing(state, schedule, code) }))
    .filter((s) => s.used && s.weekly && s.left < s.weekly).map(({ code, left }) => ({ code, left }));
}

// Günüm için aynı dersler, satır olarak
export function devamWarnings(state, schedule, codes) {
  return devamRisks(state, schedule, codes)
    .map(({ code, left }) => `⚠️ ${code} devamsızlık: ${left >= 0 ? `${left} saat hakkın kaldı` : "sınır aşıldı"}`);
}

const HAK = "(?:kac saat (?:devamsizlik )?hakkim kaldi|girmedigim cok mu|cok mu)";
const DAY = "(bugun|dun|pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar|\\d{1,2}[./]\\d{1,2})";
const MISSED = new RegExp(`^(?:${DAY} )?([a-z]{2,5}) ?(\\d{3,4}[a-z]?)(?:'?y?[aeiu])?(?: ders(?:ine|ini|lerine|inden))?(?: ${DAY})?(?: (\\d{1,2}) saat)? (?:girmedim|gitmedim|katilmadim|kacirdim)(?: (?:devamsizlik )?(?:yaz|kaydet))?$`);

// "devamsızlığım ne durumda?" -> liste; "dün XX101'e 2 saat girmedim" -> kayıt. Değilse null.
export function devamRequest(text) {
  const s = plain(text).replace(/\s+/g, " ").replace(/^jarvis[, ]+/, "");
  // Derse özel soru da listeye gider: "/devamsizlik KOD" tek başına bugüne kayıt yazar.
  if (/^(?:[a-z]{2,5} ?\d{3,4}[a-z]?(?:'?[a-z]+)? )?(?:devamsizligim|devamsizlik durumum|devamsizlik hakkim)(?: (?:ne durumda|nasil|ne kadar kaldi|kac saat kaldi|kaldi mi))?[?.!]*$/.test(s)
    || /^(?:kac saat devamsizlik hakkim kaldi|(?:devamsizligimi|devamsizliklarimi) goster)[?.!]*$/.test(s)) return "";
  if (new RegExp(`^(?:[a-z]{2,5} ?\\d{3,4}[a-z]? )?devamsizli(?:klarim|klar|gim)(?: ne durumda)?[?,]*(?: ${HAK})?[?.!]*$`).test(s)) return "";
  if (s.includes("?")) return null;
  // Gün söylendiyse yalnız o günün kaydı silinir (yoksa komut "kayıt yok" der); söylenmezse son kayıt
  const gone = /^(?:(dun |bugun )?(?:yazdigim|girdigim) )?([a-z]{2,5}) ?(\d{3,4}[a-z]?) (?:devamsizligini|devamsizligimi) sil(?: girmistim(?: aslinda)?)?[.!]*$/.exec(s);
  if (gone) return `${gone[2]}${gone[3]} sil${gone[1] ? ` ${gone[1].trim()}` : ""}`;
  const m = MISSED.exec(s.replace(/[.!]+$/, ""));
  return m ? [m[2] + m[3], m[1] ?? m[4] ?? "", m[5] ?? ""].filter(Boolean).join(" ") : null;
}

export async function cmdDevamsizlik(args, ctx) {
  const schedule = ctx.schedule ?? {};
  const codes = courseCodes(schedule);
  if (!codes.length) return "Ders programı girilmemiş; devamsızlık ders saatlerinden hesaplanır (<code>DERS_PROGRAMI</code>).";
  const words = String(args ?? "").trim().split(/\s+/).filter(Boolean);
  const state = await loadDevam(ctx.kv, true);
  const save = () => ctx.kv.put(DEVAM_KEY, JSON.stringify(state));

  if (!words.length) {
    const rows = codes.map((code) => ({ code, s: standing(state, schedule, code) })).sort((a, b) => a.s.left - a.s.weekly - (b.s.left - b.s.weekly));
    const lines = rows.map(({ code, s }) => line(code, s) + (s.used && warning(s) ? " " + warning(s) : ""));
    const basis = basisNote(state, codes);
    const note = basis ? basis + "\n" : "";
    return ["🗓 <b>Devamsızlık</b>", ...lines, "", note + "Kaydet: <code>/devamsizlik XX101</code> · <code>/devamsizlik yardım</code>"].join("\n");
  }
  const first = plain(words[0]);
  if (["yardim", "help"].includes(first)) return DEVAM_HELP;
  if (first === "yoklama") {
    const w = plain(words[1] ?? "");
    if (["ac", "acik"].includes(w)) state.yoklama = true;
    else if (["kapat", "kapali"].includes(w)) state.yoklama = false;
    else return `Ders sonu yoklaması ${state.yoklama ? "açık" : "kapalı"}. ${state.yoklama ? "Kapatmak: <code>/devamsizlik yoklama kapat</code>" : "Açmak: <code>/devamsizlik yoklama ac</code>"}`;
    await save();
    return state.yoklama
      ? `🗓 Ders sonu yoklaması açık: bir ders bitince ${ASK_FROM_MIN} dakika sonra "girdin mi?" diye sorarım. O gün okula vardığın kestirmeden biliniyorsa sormam.`
      : "🗓 Ders sonu yoklaması kapalı; artık sormam.";
  }
  if (first === "donem") {
    const n = Number(words[1]);
    if (!Number.isInteger(n) || n < 1 || n > 30) return "Dönem kaç hafta? Örnek: <code>/devamsizlik donem 14</code>";
    state.weeks = n;
    await save();
    return `🗓 Dönem ${n} hafta olarak kaydedildi.`;
  }

  // Ders kodu bir ya da iki kelime olabilir ("xx 101")
  let code = codes.find((c) => norm(c) === norm(words[0]));
  let rest = words.slice(1);
  if (!code && words.length > 1) {
    code = codes.find((c) => norm(c) === norm(words[0] + words[1]));
    rest = words.slice(2);
  }
  if (!code) return `Bu ders programında yok: <b>${esc(words[0])}</b>. Dersler: ${codes.map(esc).join(", ")}`;
  const course = (state.courses[code] ??= { days: [] });
  course.days ??= [];
  const op = plain(rest[0] ?? "");

  if (op === "sinir") {
    const n = Number(String(rest[1] ?? "").replace("%", ""));
    if (!Number.isFinite(n) || n <= 0 || n > 100) return `Sınır yüzde olarak verilir. Örnek: <code>/devamsizlik ${esc(code)} sinir 20</code>`;
    course.limit = n;
    await save();
    const s = standing(state, schedule, code);
    return `🗓 <b>${esc(code)}</b> sınırı %${n}: ${s.allowed} saat hak.\n${line(code, s)}`;
  }

  if (op === "sil") {
    if (!course.days.length) return `<b>${esc(code)}</b> için kayıtlı devamsızlık yok.`;
    let idx = course.days.length - 1;
    if (rest[1]) {
      const day = pastDay(rest[1], ctx.now);
      idx = day == null ? -1 : course.days.findIndex((d) => d.day === dateKey(day));
      if (idx < 0) return `<b>${esc(code)}</b> için o güne ait kayıt yok.`;
    }
    const [gone] = course.days.splice(idx, 1);
    await save();
    return `🗑 <b>${esc(code)}</b> ${esc(gone.day)} kaydı silindi (${gone.hours} saat).\n${line(code, standing(state, schedule, code))}`;
  }

  // Kayıt: isteğe bağlı gün ve saat, sırası fark etmez
  let day = null, hours = null;
  for (const w of rest) {
    if (/^\d{1,2}$/.test(w)) { hours = Number(w); continue; }
    day = pastDay(w, ctx.now);
    if (day == null) return `Günü anlayamadım ya da ileri bir tarih: <b>${esc(w)}</b>. Örnek: <code>/devamsizlik ${esc(code)} dun</code>`;
  }
  if (day == null) day = pastDay("bugun", ctx.now);
  const key = dateKey(day);
  const full = dayHours(schedule, code, trParts(day).wd);
  if (!full) return `<b>${esc(code)}</b> o gün (${esc(key)}) programda yok; kaydetmedim.`;
  if (hours != null && (hours < 1 || hours > full)) return `O gün <b>${esc(code)}</b> ${full} saat; 1 ile ${full} arasında bir saat ver.`;
  hours ??= full;
  if (course.days.some((d) => d.day === key)) return `<b>${esc(code)}</b> için ${esc(key)} zaten kayıtlı. Değiştirmek için önce <code>/devamsizlik ${esc(code)} sil ${esc(key)}</code>.`;
  course.days.push({ day: key, hours });
  course.days.sort((a, b) => (a.day < b.day ? -1 : 1));
  await save();
  const s = standing(state, schedule, code);
  return [`🗓 <b>${esc(code)}</b> ${esc(key)}: ${hours} saat devamsızlık kaydedildi.`, line(code, s), warning(s), basisNote(state, [code])].filter(Boolean).join("\n");
}

// Cron: yoklama açıksa, bugün son bloğu 15–45 dakika önce biten ders için bir kez sorar. Pencere dışında KV'ye hiç gitmez.
// Döndürdüğü nesne yalnız testler içindir.
export async function checkYoklama(ctx) {
  if (trParts(ctx.now).mm % 10 === 0) return { skipped: "otobüs taraması turu" };   // crawlBus bu turda alt istek harcıyor
  if (isQuiet(ctx.now)) return { skipped: "sessiz saat" };
  const last = {};
  for (const l of lessonsFor(ctx.schedule, ctx.now)) if (!last[l.code] || l.endMs > last[l.code].endMs) last[l.code] = l;
  const due = Object.values(last).filter((l) => ctx.now - l.endMs >= ASK_FROM_MIN * 60000 && ctx.now - l.endMs < ASK_UNTIL_MIN * 60000)
    .sort((a, b) => a.endMs - b.endMs)[0];
  if (!due) return { skipped: "pencere yok" };
  const day = dateKey(ctx.now), mark = `${ASKED_PREFIX}${day}:${due.code}`;
  // Kayıtlar dünya modelinden (yalnız devamsızlık parçası); döngüsel import olmasın diye (dunya.js devam.js'i okur) dünya,
  // cron'un ctx.world'ü yoksa çalışma anında yüklenir. İşaret, okul günü ve bekleyen onay kendi okumalarında.
  const world = ctx.world ?? (await import("./dunya.js")).worldReader(ctx);
  const [w, asked, school, pending] = await Promise.all([world({ parca: ["devam"] }), ctx.kv.get(mark), ctx.kv.get(SCHOOL_DAY_KEY), ctx.kv.get(PENDING_KEY)]);
  if (w.eksik.includes("devamsızlık")) return { skipped: "devamsızlık okunamadı" };   // kayıtlı günü bilmeden sorma
  const state = w.kaynak.devam;
  if (state.yoklama !== true) return { skipped: "kapalı" };
  if (asked) return { skipped: "soruldu" };
  if (state.courses?.[due.code]?.days?.some((d) => d.day === day)) return { skipped: "kayıtlı" };
  const at = Number(school) || 0;
  if (at && dateKey(at) === day && at <= due.endMs) return { skipped: "okulda" };
  if (pending) return { skipped: "başka onay bekliyor" };   // kullanıcının yarım kalan onayını ezme; sonraki turda yeniden bakılır
  const text = `📚 <b>${esc(due.code)}</b> bitti. Derse girdin mi? (<b>evet</b> / <b>hayır</b>; bir daha sormamamı istersen <b>sorma</b>)`;
  if ((await ctx.send(text)) === false) return { skipped: "gönderilemedi" };
  await Promise.all([
    ctx.kv.put(mark, "1", { expirationTtl: MARK_TTL }),
    ctx.kv.put(PENDING_KEY, JSON.stringify({ yoklama: { code: due.code, day } }), { expirationTtl: YOKLAMA_TTL }),
  ]);
  return { sent: due.code };
}
