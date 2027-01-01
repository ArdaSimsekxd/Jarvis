// /durum: Jarvis'in kendi sağlık durumu. "Panel açılmıyor", "bildirim gelmiyor" dendiğinde ilk bakılacak yer.
// Zamanlayıcı kendi çalışma zamanını kaydetmez: 2 dakikada bir KV'ye yazmak ücretsiz plandaki günlük 1.000 yazma
// sınırını aşardı. Onun yerine botun başlattığı GitHub işlerinin son çalışması okunur; Canvas kontrolü düzenli
// çalışıyorsa zamanlayıcı da çalışıyordur.
import { dateKey, fmtDateTime, isQuiet, plain, trParts } from "./logic.js";
import { loadState as fitnessState } from "./fitness.js";
import { claudeLine } from "./claude.js";
import { quotaLine } from "./kota.js";
import { healthLines } from "./saglik.js";
import { worldSummary } from "./dunya.js";

export const STATUS_JOBS = [
  { file: "canvas.yml", name: "Canvas ve mail kontrolü", often: true },
  { file: "morning.yml", name: "Sabah özeti" },
  { file: "evening.yml", name: "Akşam önizlemesi" },
];
const LATE_MS = 25 * 60e3;        // Canvas kontrolü 10 dakikada bir çalışır; iki tur kaçarsa gecikmiş sayılır
const AI_PROBE_MS = 10000;
const GH_TIMEOUT_MS = 8000;
const RESULT = { success: "✅", failure: "❌", timed_out: "❌", startup_failure: "❌", cancelled: "⏹", skipped: "⏭" };

// Bir iş akışının main dalında en son biten çalışması: { run: { at, conclusion } | null } ya da { error: HTTP kodu, 0: ulaşılamadı }
export async function lastRun(fetchFn, repo, token, file) {
  try {
    const res = await fetchFn(`https://api.github.com/repos/${repo}/actions/workflows/${file}/runs?branch=main&status=completed&per_page=1`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "jarvis-worker",
      },
      signal: AbortSignal.timeout(GH_TIMEOUT_MS),
    });
    if (!res.ok) return { error: res.status };
    const r = (await res.json())?.workflow_runs?.[0];
    if (!r) return { run: null };
    return { run: { at: Date.parse(r.run_started_at ?? r.created_at), conclusion: r.conclusion } };
  } catch {
    return { error: 0 };
  }
}

const two = (n) => String(n).padStart(2, "0");

// "bugün 14:40", "dün 21:00" ya da "Çarşamba 02.12 08:00"
function when(ms, now) {
  const p = trParts(ms);
  const hm = `${two(p.hh)}:${two(p.mm)}`;
  if (dateKey(ms) === dateKey(now)) return `bugün ${hm}`;
  if (dateKey(ms) === dateKey(now - 864e5)) return `dün ${hm}`;
  return fmtDateTime(ms);
}

function ago(ms, now) {
  const min = Math.max(0, Math.round((now - ms) / 60e3));
  if (min < 1) return "az önce";
  if (min < 120) return `${min} dk önce`;
  if (min < 48 * 60) return `${Math.round(min / 60)} saat önce`;
  return `${Math.round(min / 1440)} gün önce`;
}

// Sessiz saatlerde (00:00–07:00) Canvas kontrolü başlatılmaz; bu yüzden o aralıkta ve hemen sonrasında gecikme sayılmaz.
const late = (at, now) => now - at > LATE_MS && !isQuiet(now) && !isQuiet(now - LATE_MS);

const ALERT_KEY = "saglik:canvas";

// Son tamamlanan işin durumunu /durum ile aynı eşikten değerlendir.
// Zamanlayıcı çalışır durumda olsa bile GitHub tarafındaki iş gecikebilir.
export async function checkNotifications(ctx) {
  if (!ctx.runs || trParts(ctx.now).mm % 10 !== 8 || isQuiet(ctx.now) || isQuiet(ctx.now - LATE_MS)) return;
  const { run } = await ctx.runs("canvas.yml");
  if (!Number.isFinite(run?.at) || run.at > ctx.now) return;

  const delayed = late(run.at, ctx.now);
  const failed = RESULT[run.conclusion] === "❌";
  if (!delayed && !failed && run.conclusion !== "success") return;

  const active = await ctx.kv.get(ALERT_KEY) === "1";
  if (active === (failed || delayed)) return;
  if (active) {
    if (await ctx.send("✅ Canvas ve mail iş akışı yeniden başarıyla tamamlandı.") !== false) {
      await ctx.kv.delete(ALERT_KEY);
    }
    return;
  }

  const issue = failed ? "hata verdi" : "gecikti";
  const text = `⚠️ Canvas ve mail iş akışı ${issue}. Son tamamlanan çalışma ${ago(run.at, ctx.now)} başladı. Bildirimler gecikebilir. Ayrıntılar için /durum yaz.`;
  if (await ctx.send(text) !== false) await ctx.kv.put(ALERT_KEY, "1");
}

// Hiçbir telefon Web Push'a kayıtlı değilse bildirimler Telegram'dan gider (pushAll); haftada bir kez nasıl düzeleceği söylenir.
export const NO_DEVICE_KEY = "saglik:bildirim";
const NO_DEVICE_HOUR = 12;
export async function checkPushDevices(ctx) {
  const t = trParts(ctx.now);
  if (!ctx.pc || ctx.panelOff || t.hh !== NO_DEVICE_HOUR || t.mm > 1) return;
  if (await ctx.kv.get(NO_DEVICE_KEY)) return;
  const status = await ctx.pc.call("status", {});
  if (!Number.isInteger(status?.phones) || status.phones > 0) return;
  const text = "🔕 Telefonun Jarvis uygulaması bildirimlerine kayıtlı değil; notlar, mailler ve hatırlatmalar o zamana kadar buradan gelecek. "
    + "Uygulamadan gelsin istersen: iPhone'da Jarvis'i Ana Ekran'daki simgesinden aç (yoksa Safari'de paneli aç, Paylaş › Ana Ekrana Ekle), sağ üstteki zile dokun ve <b>Bildirim testi</b>'ne bas.";
  if (await ctx.send(text) !== false) await ctx.kv.put(NO_DEVICE_KEY, dateKey(ctx.now), { expirationTtl: 7 * 24 * 60 * 60 - 3600 });
}

function jobLine(job, run, now) {
  if (!run) return `▫️ ${job.name}: henüz hiç çalışmamış`;
  let line = `${RESULT[run.conclusion] ?? "▫️"} ${job.name}: ${when(run.at, now)}`;
  if (job.often) line += ` (${ago(run.at, now)})`;
  if (RESULT[run.conclusion] === "❌") line += " · hata verdi";
  if (run.conclusion === "cancelled") line += " · iptal edildi";
  if (job.often && late(run.at, now)) line = `⚠️ ${line.slice(line.indexOf(" ") + 1)} · gecikti`;
  else if (job.often && isQuiet(now)) line += " · gece duruyor, sabah sürer";
  return line;
}

function githubError(status) {
  if (status === 401 || status === 403) {
    return "⚠️ GitHub'a giremedim: <code>DISPATCH_TOKEN</code> anahtarının süresi dolmuş olabilir. O zaman bot Canvas/mail kontrolünü de başlatamaz; yenisini üretip aynı adla kaydet, sonra <b>Botu kur</b> iş akışını çalıştır.";
  }
  if (status === 404) return "⚠️ GitHub'daki işleri bulamadım. <code>DISPATCH_TOKEN</code> bu repoya erişebiliyor mu?";
  return "⚠️ GitHub'a şu an ulaşamadım, biraz sonra yeniden dene.";
}

async function jobsPart(ctx) {
  if (!ctx.runs) {
    return ["▫️ İşleri göremiyorum: <code>DISPATCH_TOKEN</code> girilmemiş. Onları GitHub'ın kendi zamanlayıcısı başlatıyor, saatlerce gecikebilir."];
  }
  const results = await Promise.all(STATUS_JOBS.map((j) => ctx.runs(j.file)));
  const failed = results.find((r) => r.error !== undefined);
  if (failed) return [githubError(failed.error)];
  const lines = STATUS_JOBS.map((j, i) => jobLine(j, results[i].run, ctx.now));
  const bad = results.some((r) => RESULT[r.run?.conclusion] === "❌");
  const slow = lines.some((l) => l.startsWith("⚠️"));
  if (slow) lines.push("<i>Bot işi başlatamamış ya da GitHub geciktiriyor olabilir.</i>");
  if (bad && ctx.repo) lines.push(`<i>Hatanın kaydı: <a href="https://github.com/${ctx.repo}/actions">GitHub › Actions</a></i>`);
  return lines;
}

// Promise'i süre sınırıyla bekler; süre dolarsa hata verir (zamanlayıcı her durumda temizlenir).
async function within(promise, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error("zaman aşımı")), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

// Yapay zekâya çok kısa bir soru sorulur: birkaç "neuron" harcar, kotanın dolup dolmadığını gösterir.
// Ardından bugünkü harcamanın tahmini (kota.js) okunur; deneme sorusu da ona dahil olsun diye sonra.
async function aiPart(ctx) {
  if (!ctx.ai) return "🧠 Yapay zekâ: kurulu değil, yalnızca komutlar çalışıyor";
  const claude = ctx.ai.claude && within(ctx.ai.claude.dene(), AI_PROBE_MS).catch(() => false);   // ötekilerle aynı anda: süre uzamasın
  const start = Date.now();
  let line;
  try {
    const out = await within(ctx.ai.chat([{ role: "user", content: "Yalnızca \"tamam\" yaz." }], { maxTokens: 5 }), AI_PROBE_MS);
    if (!String(out ?? "").trim()) throw new Error("boş cevap");
    line = `🧠 Yapay zekâ: çalışıyor (${((Date.now() - start) / 1000).toFixed(1).replace(".", ",")} sn)`;
  } catch {
    line = "🧠 Yapay zekâ: cevap vermedi. Günlük ücretsiz kota dolmuş olabilir (gece 03:00'te yenilenir); komutlar yine çalışıyor.";
  }
  if (ctx.ai.yedek) {
    const ok = await within(ctx.ai.yedek([{ role: "user", content: "Yalnızca \"tamam\" yaz." }]), AI_PROBE_MS).then(() => true, () => false);
    line += ok ? "\n🛟 Yedek (Groq): çalışıyor" : "\n🛟 Yedek (Groq): cevap vermedi. Anahtarı ya da kotası sorunlu olabilir.";
  }
  if (ctx.ai.claude) {
    const ok = await claude;
    const use = await within(ctx.ai.claude.harcama(), AI_PROBE_MS).catch(() => null);
    line += `\n${claudeLine(use)}${ok ? " Çalışıyor." : " Cevap vermedi: anahtarı ya da kredisi sorunlu olabilir, cevapları ücretsiz model yazıyor."}`;
  }
  if (!ctx.quota) return line;
  const use = await within(ctx.quota(), AI_PROBE_MS).catch(() => undefined);
  return use === undefined ? line : `${line}
${quotaLine(use, ctx.now)}`;
}

async function pcPart(ctx) {
  if (!ctx.pc) return null;
  const s = await ctx.pc.call("status").catch(() => null);
  if (!s) return "💻 Bilgisayar: durumu okunamadı";
  const phone = !Number.isInteger(s.phones) ? "" : s.phones > 0
    ? "\n📱 Telefon bildirimi: kayıtlı (görünmüyorsa iPhone Ayarlar › Bildirimler › Jarvis)"
    : "\n📱 Telefon bildirimi: kayıtlı telefon yok, bildirimler Telegram'dan geliyor";
  if (!s.paired) return "💻 Bilgisayar: bağlı değil (kurmak için /pc bağla)" + phone;
  return (s.online ? "💻 Bilgisayar: açık ve bağlı" : "💻 Bilgisayar: çevrimdışı (kapalı ya da internete bağlı değil)") + phone;
}

// Girilmemiş isteğe bağlı anahtarlar. DISPATCH_TOKEN işler bölümünde, yapay zekâ kendi satırında anlatılır.
export function missingSetup(ctx) {
  const out = [];
  if (!ctx.canvas) out.push("Canvas (<code>CANVAS_TOKEN</code>)");
  if (!Object.keys(ctx.schedule ?? {}).length) out.push("ders programı (<code>DERS_PROGRAMI</code>)");
  if (!ctx.booked) out.push("fitness (<code>BOOKED_USERNAME</code>, <code>BOOKED_PASSWORD</code>)");
  if (!ctx.webKey) out.push("internette arama (<code>TAVILY_API_KEY</code>)");
  if (!ctx.cargoKey) out.push("kargo takibi (<code>TRACK17_KEY</code>)");
  if (!ctx.gmail) out.push("Gmail (<code>GMAIL_ADRES</code>, <code>GMAIL_UYGULAMA_SIFRESI</code>)");
  if (!ctx.calendar) out.push("Google Takvim (<code>GOOGLE_TAKVIM_ICS</code>)");
  if (!ctx.profile) out.push("fırsatlar için profil (<code>PROFIL</code>)");
  return out;
}

// "/durum" komutu. ctx.version: çalışan sürümün kurulduğu an (ms) ya da null; ctx.runs: lastRun'ı çağıran işlev ya da null.
// Kayıtlı sonuçlar canlı kontrol yerine geçmez. Özellikle fitness için siteye giriş yapma.
async function quickStatus(ctx) {
  const [fit, alert, sites] = await Promise.all([
    ctx.booked ? fitnessState(ctx.kv) : null,
    Promise.resolve().then(() => ctx.kv.get(ALERT_KEY)).catch(() => undefined),
    healthLines(ctx.kv).catch(() => ["Site kayıtları okunamadı."]),
  ]);
  const lines = ["🩺 <b>Hızlı durum</b> · Kayıtlı sonuçlar", "🤖 Bot çalışıyor"];
  if (!fit) lines.push("🏋️ Fitness kurulmamış.");
  else {
    const at = fit.site?.at;
    if (!Number.isFinite(at) || at <= 0 || at > ctx.now) lines.push("🏋️ Fitness için doğrulanabilir bir okuma yok. /fitness ile kontrol et.");
    else {
      lines.push("🏋️ Fitness listesi en son " + when(at, ctx.now) + " okundu.");
      if (ctx.now - at > 2 * 3600000) lines.push("⚠️ Fitness kaydı eski. Güncel liste için /fitness yaz.");
    }
  }
  if (alert === "1") lines.push("⚠️ Canvas ve mail için son uyarı hâlâ açık.");
  else if (alert === undefined) lines.push("Canvas ve mail uyarı kaydı okunamadı.");
  else lines.push("Canvas ve mail için kayıtlı açık uyarı yok.");
  return [...lines, ...sites, "", "Canlı kontrol yapılmadı. Ayrıntılı kontrol için /durum yaz."].join("\n");
}

export async function cmdDurum(args, ctx) {
  if (plain(args) === "hizli") return quickStatus(ctx);
  if (plain(args) === "dunya") return worldSummary(ctx);
  const [ai, pc, jobs, sites] = await Promise.all([aiPart(ctx), pcPart(ctx), jobsPart(ctx), healthLines(ctx.kv).catch(() => [])]);
  const bot = ctx.version ? `🤖 Bot çalışıyor · son kurulum ${when(ctx.version, ctx.now)}` : "🤖 Bot çalışıyor";
  const lines = ["🩺 <b>Jarvis durumu</b>", bot, ai, ...(pc ? [pc] : []), "", "<b>Zamanlanmış işler</b>", ...jobs, ...(sites.length ? ["", ...sites] : [])];
  const missing = missingSetup(ctx);
  if (missing.length) lines.push("", `⚙️ Kurulu değil: ${missing.join(", ")}`);
  return lines.join("\n");
}
