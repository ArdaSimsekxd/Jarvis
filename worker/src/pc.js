// Bilgisayarı yöneten Jarvis. Windows'ta arka planda çalışan küçük program (pc/jarvis_pc.py), bu dosyadaki
// Durable Object'e (PcHub) WebSocket ile bağlanır. Bot bir iş gönderir, program yapar ve sonucu yazar.
// Program bağlantıyı kendisi açtığı için modemde ayar gerekmez. Yalnızca programın tanıdığı işler yapılır.
import { dateKey, esc, isQuiet, noticeUrl, plain, sameKey, trParts } from "./logic.js";
import { PANEL_KEY } from "./panel.js";
import { isPhone, makeVapidKeys, sendPush } from "./webpush.js";
import { SOHBET_OPS } from "./pc_is_sohbet.js";
import { KAYIT_OPS } from "./pc_is_kayit.js";
import { BILDIRIM_OPS, PUSH_SUBJECT } from "./pc_is_bildirim.js";
import { CIHAZ_OPS, cleanCode } from "./pc_is_cihaz.js";
import { SIRA_OPS } from "./pc_is_sira.js";
import { TESLIM_OPS } from "./pc_is_teslim.js";
import { ANLAM_OPS } from "./pc_is_anlam.js";
import { DOSYA_OPS } from "./pc_is_dosya.js";
export { pairCode } from "./pc_is_cihaz.js";

// PcHub.internal'ın işleri; aynı ad iki tabloda olursa modül yüklenirken hata verir.
const VIS_FRESH_MS = 75 * 1000;   // panel görünür sayılması için son ping/vis bu kadar yeni olmalı (sayfa 30 sn'de bir ping atar)
const OPS = {};
for (const table of [SOHBET_OPS, KAYIT_OPS, BILDIRIM_OPS, CIHAZ_OPS, TESLIM_OPS, ANLAM_OPS, DOSYA_OPS, SIRA_OPS]) {
  for (const [op, run] of Object.entries(table)) {
    if (Object.hasOwn(OPS, op)) throw new Error(`PcHub işi iki kez tanımlı: ${op}`);
    OPS[op] = run;
  }
}
export const PC_OPS = Object.freeze(Object.keys(OPS));

export const PC_FILE = "pc/jarvis_pc.py";
const MAX_PANO = 2000;
const PAIR_TRIES = 10;                   // bu kadar yanlış denemeden sonra kod silinir
const WAIT_MS = 9000;                    // bilgisayarın cevabı için beklenen süre (Telegram cevabı 30 saniyeye sığmalı)
const SLOW_WAIT_MS = 15000;              // ekran görüntüsü gibi yavaş işler için
const LOST_EVERY_MS = 15 * 60 * 1000;    // kayıp modu: bilgisayar açık kaldıkça 15 dakikada bir rapor
const LOST_DELAY_MS = 10 * 1000;         // bilgisayar bağlanınca ilk rapor 10 saniye sonra (program otursun)
const LOST_WAIT_MS = 40 * 1000;          // kayıp modunda kamera ve konum için beklenen süre
const MAX_UPLOAD = 45 * 1024 * 1024;     // Telegram botları en fazla 50 MB dosya gönderebilir
const MAX_PHOTO = 9 * 1024 * 1024;       // fotoğraf olarak gönderilebilecek en büyük boy (üstü dosya olarak gider)
const FIND_EVERY_MS = 20 * 1000;         // 20 saniyede bir bildirim
const FIND_RINGS = 9;
export const WHERE_HEADER = "X-Jarvis-Yer";   // worker'ın bağlantıya eklediği yaklaşık yer (IP'ye göre)

export const PC_HELP = [
  "🖥 <b>Bilgisayar komutları</b>",
  "<code>/pc</code> açık mı, pil durumu",
  "<code>/pc kilitle</code> · <code>/pc uyku</code>",
  "<code>/pc kapat</code> · <code>/pc yeniden</code> (1 dakika sonra; vazgeçmek için <code>/pc iptal</code>)",
  "<code>/pc ekran</code> ekran görüntüsü · <code>/pc kamera</code> kameradan fotoğraf · <code>/pc konum</code> bilgisayar nerede",
  "<code>/pc kayıp</code> kayıp/çalıntı modu: fotoğraf, konum, kilit; 15 dakikada bir tekrar. Bulunca <code>/pc bulundu</code>",
  "<code>/pc ses 40</code> · <code>/pc ses aç</code> · <code>/pc ses kıs</code> · <code>/pc ses kapat</code>",
  "<code>/pc parlaklık 40</code> · <code>/pc pano metin</code> panoya koyar, <code>/pc pano</code> panodakini gösterir",
  "<code>/pc temizle</code> 7 günden eski geçici dosyaları sayar; silmek için sorar",
  "<code>/pc müzik durdur</code> · <code>/pc müzik sonraki</code> · <code>/pc müzik önceki</code>",
  "<code>/pc aç spotify</code> uygulama, site ya da bağlantı açar; <code>/pc uygulamalar</code> tanıdıklarım",
  "<code>/pc dosyalar</code> İndirilenler ve Masaüstündeki son dosyalar; <code>/pc dosya 3</code> 3. dosyayı gönderir",
  "<code>/pc getir devre raporu</code> adına benzeyen dosyayı bilgisayarda bulur, Telegram'a gönderir",
  "<code>/pc bağla</code> bilgisayarı bağlar · <code>/pc ayır</code> bağlantıyı kaldırır",
  "Normal cümle de olur: \"bilgisayarı kilitle\", \"sesi 30 yap\", \"ekranın fotoğrafını at\".",
].join("\n");

export const NOT_PAIRED = "🖥 Henüz bir bilgisayar bağlı değil. Bağlamak için <code>/pc bağla</code> yaz.";
export const OFFLINE = "🖥 Bilgisayarın şu an bağlı değil: kapalı, uykuda ya da internete bağlı değil olabilir. Açıldığında Jarvis kendiliğinden yeniden bağlanır.";

export async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Kullanıcının yazdığını bilgisayara gidecek işe çevirir.
// Dönen: { job: { is, arg } } | { local: "pair" | "unpair" } | { say }
export function parsePc(args) {
  const raw = String(args ?? "").replace(/\s+/g, " ").trim();
  const words = plain(raw).split(" ").filter(Boolean);
  const [first = "", ...rest] = words;
  const tail = rest.join(" ");
  const job = (is, arg = "") => ({ job: { is, arg } });

  if (!first || ["durum", "acik", "acikmi", "pil"].includes(first)) return job("durum");
  if (["bagla", "kur", "eslestir", "baglan"].includes(first)) return { local: "pair" };
  if (["ayir", "unut", "kaldir", "baglantiyi"].includes(first)) return { local: "unpair" };
  if (["kilitle", "kilit"].includes(first)) return job("kilitle");
  if (["uyku", "uyut", "uyusun"].includes(first)) return job("uyku");
  if (first === "kapat") return job("kapat");
  if (["yeniden", "restart", "yenidenbaslat"].includes(first)) return job("yeniden");
  if (["iptal", "vazgec", "durdur"].includes(first)) return job("iptal");
  if (["ekran", "ss", "goruntu", "screenshot"].includes(first)) return job("ekran");
  if (["kamera", "webcam", "selfie"].includes(first)) return job("kamera");
  if (["konum", "nerede", "neresi", "yer"].includes(first)) return job("konum");
  if (["kayip", "calindi", "caldilar", "kayboldu", "kaybettim"].includes(first)) {
    return ["kapat", "bitir", "dur", "iptal", "kaldir"].includes(rest[0]) ? { local: "found" } : { local: "lost" };
  }
  if (["bulundu", "buldum"].includes(first)) return { local: "found" };
  if (first === "ses") {
    const n = /^[+-]?\d{1,3}$/.test(rest[0] ?? "") ? rest[0] : null;
    if (n !== null) return Math.abs(Number(n)) <= 100 ? job("ses", n) : { say: "Sesi 0 ile 100 arasında bir sayıya ayarlayabilirim." };
    if (["ac", "artir", "yukselt", "yukari"].includes(rest[0])) return job("ses", "ac");
    if (["kis", "azalt", "dusur", "asagi"].includes(rest[0])) return job("ses", "kis");
    if (["kapat", "sessiz", "sustur", "sifir"].includes(rest[0])) return job("ses", "0");
    return { say: "Sesi nasıl ayarlayayım? Örnek: <code>/pc ses 40</code>, <code>/pc ses aç</code>, <code>/pc ses kıs</code>" };
  }
  if (["parlaklik", "isik"].includes(first)) {
    const n = /^\d{1,3}$/.test(rest[0] ?? "") ? Number(rest[0]) : null;
    if (n !== null && n <= 100) return job("parlaklik", String(n));
    if (["ac", "artir", "yukselt"].includes(rest[0])) return job("parlaklik", "ac");
    if (["kis", "azalt", "dusur"].includes(rest[0])) return job("parlaklik", "kis");
    return { say: "Parlaklığı nasıl ayarlayayım? Örnek: <code>/pc parlaklık 40</code>, <code>/pc parlaklık kıs</code>" };
  }
  if (first === "pano") {   // yazı verilirse panoya koyar (satırları korunur), verilmezse panodakini gösterir
    const text = String(args).trim().replace(/^\S+\s*/, "");
    return text.length > MAX_PANO ? { say: `Panoya en fazla ${MAX_PANO} karakter yazabilirim.` } : job("pano", text);
  }
  if (first === "temizle") return job("temizle", rest[0] === "onayla" ? "onayla" : "");   // onaysız yalnız sayar
  if (["muzik", "medya", "sarki", "video"].includes(first)) {
    if (["sonraki", "gec", "ileri", "atla"].includes(rest[0])) return job("medya", "sonraki");
    if (["onceki", "geri"].includes(rest[0])) return job("medya", "onceki");
    return job("medya", "oynat");   // durdur, devam, oynat: hepsi aynı tuş
  }
  if (["ac", "baslat", "calistir"].includes(first)) {
    const what = raw.replace(/^\S+\s*/, "").trim();   // bağlantının büyük-küçük harfi bozulmasın
    return what ? job("ac", what.slice(0, 300)) : { say: "Neyi açayım? Örnek: <code>/pc aç spotify</code>" };
  }
  if (["yardim", "komutlar", "help"].includes(first)) return { say: PC_HELP };
  if (first === "uygulamalar") return job("uygulamalar");
  if (first === "dosyalar") return job("dosyalar");
  if (["getir", "gonder", "bulgetir"].includes(first)) {
    const what = raw.replace(/^\S+\s*/, "").trim();   // Türkçe harfler bozulmasın
    return what ? job("getir", what.slice(0, 120)) : { say: "Hangi dosyayı getireyim? Örnek: <code>/pc getir devre raporu</code>" };
  }
  if (first === "dosya") {
    const n = Number.parseInt(rest[0], 10);
    return Number.isInteger(n) && n > 0 ? job("dosya", String(n)) : job("dosyalar");
  }
  if (/^https?:\/\//i.test(raw)) return job("ac", raw.slice(0, 300));
  return { say: tail || first ? `Bunu bilgisayarda nasıl yapacağımı bilmiyorum.\n\n${PC_HELP}` : PC_HELP };
}

// "Parlaklığı 40 yap", "panoya merhaba yaz" → /pc argümanı. Panoyu okumak ve temizlik yalnız açık komutla.
export function pcRequest(text) {
  const raw = String(text ?? "").trim().replace(/^(?:hey )?jarvis,? /i, "");
  const s = plain(raw).replace(/\s+/g, " ").replace(/[.!]+$/, "");
  const m = /^(?:bilgisayarin |ekran(?:in)? )*parlakli(?:gi|gini|k) (?:%|yuzde )?(\d{1,3}|ac|artir|yukselt|kis|azalt|dusur)(?:['’]?(?:a|e|ya|ye))?(?: (?:yap|getir|ayarla|al))?$/.exec(s);
  if (m) return `parlaklik ${m[1]}`;
  const p = /^(?:(?:şunu|bunu) )?panoya (?:kopyala|yaz|koy): ?([^]+)$/iu.exec(raw) ?? /^panoya ([^]+?) (?:yaz|kopyala|koy)[.!]*$/iu.exec(raw);
  return p ? `pano ${p[1].trim()}` : null;
}

const SETUP_CAPTION = [
  "🖥 Bilgisayarını bağlamak için:",
  "1. Python yüklü değilse python.org/downloads adresinden kur. Kurulumun ilk ekranında \"Add python.exe to PATH\" kutusunu işaretle.",
  "2. Bu dosyayı bilgisayarına indir ve çift tıkla. (Telegram \"zararlı olabilir\" diye sorarsa yine de aç.)",
  "3. Açılan siyah pencerede \"Kuruldu\" yazısını görünce bitti. Bilgisayar her açıldığında Jarvis kendiliğinden çalışır.",
  "",
  "Dosya 1 saat geçerli ve yalnızca bir kez kullanılabilir. İçinde bu bilgisayarı sana bağlayan tek kullanımlık kod var, başkasıyla paylaşma.",
].join("\n");

// Eşleştirme dosyasını hazırlar: GitHub'daki programın içine tek kullanımlık kodu yazar.
export function injectPairing(source, origin, code) {
  const line = `PAIRING = "${origin}#${code}"`;
  const out = String(source ?? "").replace(/^PAIRING = ""/m, line);
  return out.includes(line) ? out : null;
}

async function pairReply(ctx) {
  const { code } = await ctx.pc.call("pair");
  const origin = ctx.origin ?? "";
  const source = await ctx.pc.file().catch(() => null);
  const file = origin && source ? injectPairing(source, origin, code) : null;
  if (file && await ctx.sendDocument?.("jarvis_pc.py", file, SETUP_CAPTION)) {
    return "📎 Kurulum dosyasını gönderdim. Bilgisayarında aç ve dosyanın altındaki adımları izle.";
  }
  return [
    "🖥 Bilgisayarını bağlamak için:",
    `1. Programı indir: <a href="https://github.com/${esc(ctx.repo ?? "")}/raw/main/${PC_FILE}">jarvis_pc.py</a> ve çift tıkla.`,
    `2. Senden eşleştirme metni isteyince şunu yapıştır: <code>${esc(origin)}#${code}</code>`,
    "Metin 1 saat geçerli, başkasıyla paylaşma.",
  ].join("\n");
}

// "/pc" komutu
export async function cmdPc(args, ctx) {
  if (!ctx.pc) return "🖥 Bilgisayar bağlantısı bu kurulumda açık değil. <b>Botu kur</b> iş akışını yeniden çalıştırmak gerekiyor.";
  const p = parsePc(args);
  if (p.say) return p.say;
  if (p.local === "pair") return pairReply(ctx);
  if (p.local === "unpair") {
    const r = await ctx.pc.call("unpair");
    return r.paired === false
      ? "🖥 Zaten bağlı bir bilgisayar yok."
      : "🖥 Bilgisayarın bağlantısını kaldırdım. Program artık komut almayacak; tamamen silmek için bilgisayarda dosyayı yeniden açıp <b>kaldir</b> yazabilirsin.";
  }
  if (p.local === "lost") {
    const r = await ctx.pc.call("lost", { on: true });
    if (!r.paired) return NOT_PAIRED;
    return [
      r.online
        ? "🚨 <b>Kayıp modu açık.</b> Şimdi ekran görüntüsü, kamera fotoğrafı ve konum gönderip bilgisayarı kilitliyorum."
        : "🚨 <b>Kayıp modu açık.</b> Bilgisayar şu an bağlı değil. Açılıp internete bağlandığı anda ekran görüntüsü, kamera fotoğrafı ve konum gönderip kilitleyeceğim.",
      "Bilgisayar açık kaldıkça bunu 15 dakikada bir tekrarlarım. Bulunca: <code>/pc bulundu</code>",
      "",
      "Çalındıysa önce polise başvur, bu bilgileri onlara verebilirsin. Bilgisayarı kendin geri almaya çalışma.",
    ].join("\n");
  }
  if (p.local === "found") {
    const r = await ctx.pc.call("lost", { on: false });
    return r.stopped ? "✅ Kayıp modunu kapattım. Bilgisayar artık kendiliğinden fotoğraf ve konum göndermeyecek." : "Kayıp modu zaten kapalı.";
  }
  const r = await ctx.pc.call("send", p.job);
  if (!r.paired) return NOT_PAIRED;
  if (!r.online) return OFFLINE;
  if (r.timeout) return "🖥 İşi bilgisayara ilettim ama henüz cevap gelmedi. Biraz sonra sonucu yazar.";
  // Eski programlar "getir" için "panele gönderiyorum" der; panelde Dosyalar bölümü kalmadı, dosya Telegram'a gelir
  const text = r.reply ? esc(r.reply.replace("buldum, panele gönderiyorum.", "buldum, Telegram'a gönderiyorum.")) : "";
  if (p.job.is !== "konum") return text;
  const line = placeLine((await ctx.pc.call("where")).where);
  return [text, line].filter(Boolean).join("\n");
}

// Worker'ın gördüğü bağlantı bilgisi: IP ve Cloudflare'in IP'den tahmin ettiği şehir. Yalnızca sahibine yazılır, loglanmaz.
export function placeOf(request) {
  const cf = request.cf ?? {};
  const num = (v) => (v === undefined || v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    ip: request.headers.get("CF-Connecting-IP") ?? null, city: cf.city ?? null, region: cf.region ?? null,
    country: cf.country ?? null, lat: num(cf.latitude), lon: num(cf.longitude), org: cf.asOrganization ?? null,
  };
}

export function parseWhere(header) {
  try {
    const w = JSON.parse(decodeURIComponent(header ?? ""));
    if (!w || typeof w !== "object") return null;
    const str = (v) => (v === null || v === undefined || v === "" ? null : String(v).slice(0, 80));
    const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const out = { ip: str(w.ip), city: str(w.city), region: str(w.region), country: str(w.country), lat: num(w.lat), lon: num(w.lon), org: str(w.org) };
    return out.ip || out.city || out.country ? out : null;
  } catch {
    return null;
  }
}

const hhmm = (ms) => { const p = trParts(ms); return `${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`; };

// "🌐 İnternet bağlantısına göre ..." satırı (Telegram HTML)
export function placeLine(w) {
  if (!w) return null;
  const names = [...new Set([w.city, w.region].filter(Boolean))];
  const place = [...names, w.country].filter(Boolean).join(", ") || "yer bilinmiyor";
  const map = w.lat !== null && w.lon !== null && w.lat !== undefined && w.lon !== undefined
    ? ` · <a href="https://maps.google.com/?q=${w.lat},${w.lon}">haritada</a>` : "";
  const extra = [w.org, w.ip ? `IP ${w.ip}` : null].filter(Boolean).map(esc).join(" · ");
  const when = w.at ? ` (${hhmm(w.at)} bağlantısı)` : "";
  return `🌐 İnternet bağlantısına göre, şehir düzeyinde: ${esc(place)}${map}${extra ? `\n${extra}` : ""}${when}`;
}

async function telegramSend(env, text, fetcher = fetch, extra = {}) {
  try {
    const res = await fetcher(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra }),
    });
    return res?.ok === true;
  } catch (err) {
    console.error("bilgisayar mesajı gönderilemedi", err?.message);
    return false;
  }
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const bearer = (request) => /^Bearer (\S+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";

// Tek bir bilgisayarın bağlantısını tutan Durable Object. Bağlantı "hibernation" ile tutulur:
// bilgisayar boşta beklerken ücretsiz plandan süre harcanmaz.
export class PcHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.waiting = new Map();
    this.wait = WAIT_MS;
    this.slowWait = SLOW_WAIT_MS;
    this.lostWait = LOST_WAIT_MS;
    this.lostEvery = LOST_EVERY_MS;
    this.lostDelay = LOST_DELAY_MS;
    this.findEvery = FIND_EVERY_MS;
    // Programın 30 saniyede bir gönderdiği "ping"e Cloudflare uyandırmadan "pong" der.
    if (typeof WebSocketRequestResponsePair !== "undefined" && state.setWebSocketAutoResponse) {
      state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    }
  }

  // "pc": bilgisayardaki program, "app": telefondaki Jarvis uygulaması
  tg(text, extra) {
    return telegramSend(this.env, text, this.tgFetch ?? fetch, extra);
  }

  sockets(tag = "pc") {
    return this.state.getWebSockets?.(tag) ?? [];
  }

  // Panel şu an ekranda mı: sayfa görünürlüğünü "vis:1"/"vis:0" ile bildirir, bağlantının ekinde durur. Arka plana atılan
  // telefon "vis:0" gönderemeden donabilir; sayfa 30 sn'de bir ping atar, son 75 sn'de ping ya da vis gelmediyse görünmüyor.
  // tag "tel": yalnız telefondaki panel (masaüstünde açık duran panel telefonu susturmaz).
  appVisible(now = Date.now(), tag = "app") {
    return this.sockets(tag).some((ws) => {
      let a;
      try { a = ws.deserializeAttachment?.(); } catch { return false; }
      if (a?.vis !== true) return false;
      const ping = this.state.getWebSocketAutoResponseTimestamp?.(ws)?.getTime?.() ?? 0;
      return now - Math.max(Number(a.at) || 0, ping) < VIS_FRESH_MS;
    });
  }

  closeAll(code, reason, tag = "pc") {
    for (const ws of this.sockets(tag)) {
      try { ws.close(code, reason); } catch { /* zaten kapalı */ }
    }
  }

  async authorized(request) {
    const token = bearer(request);
    const hash = await this.state.storage.get("token");
    if (!token) return false;
    return await sameKey(await sha256(token), hash);
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    try {
      if (path.startsWith("/internal/")) return json(await this.internal(path.slice(10), await request.json().catch(() => ({}))));
      if (path === "/pc/pair" && request.method === "POST") return await this.pair(request);
      if (path === "/pc/connect") return await this.connect(request);
      if (path === "/pc/upload" && request.method === "POST") return await this.upload(request);
      if (path === "/pc/haber" && request.method === "POST") return await this.news(request);
      if (path === "/pc/pilot" && request.method === "POST") return (await this.authorized(request)) ? json({ ok: true }) : json({ error: "yetkisiz" }, 401);   // karar index.js'te
      if (path === "/panel/live") return await this.live(request);
    } catch (err) {
      console.error("bilgisayar isteği işlenemedi", err?.message);
      return json({ error: "Jarvis'te bir hata oldu, biraz sonra yeniden dener misin?" }, 500);
    }
    return json({ error: "yok" }, 404);
  }

  // Botun kendi çağrıları (dışarıdan erişilemez: worker yalnızca /pc/pair, /pc/connect, /pc/upload ve /pc/haber'i buraya yönlendirir)
  async notice(text, preview) {
    await this.internal("feed",{texts:[text]});
    await this.pushAll({title:"Jarvis",body:preview,url:noticeUrl(text)}, {metin:text}).catch(()=>{});
  }

  // Botun kendi işleri tablolardan (pc_is_*.js) gelir. Object.hasOwn: "toString" gibi adlar bilinmeyen iştir.
  async internal(op, body) {
    return Object.hasOwn(OPS, op) ? OPS[op](this, body) : { error: "bilinmeyen iş" };
  }

  // Bağlı bilgisayara bir iş gönderir ve cevabını bekler: { online, reply } | { online, timeout } | { online: false }
  async ask(job, ms) {
    const ws = this.sockets().at(-1);
    if (!ws) return { online: false };
    const id = crypto.randomUUID().slice(0, 8);
    const reply = new Promise((resolve) => {
      const timer = setTimeout(() => { this.waiting.delete(id); resolve(null); }, ms);
      this.waiting.set(id, (text) => { clearTimeout(timer); this.waiting.delete(id); resolve(text); });
    });
    try {
      ws.send(JSON.stringify({ id, is: String(job.is ?? ""), arg: String(job.arg ?? "") }));
    } catch {
      this.waiting.get(id)?.(null);
      return { online: false };
    }
    const text = await reply;
    return text === null ? { online: true, timeout: true } : { online: true, reply: text };
  }

  async pair(request) {
    const storage = this.state.storage;
    const body = await request.json().catch(() => ({}));
    const pending = await storage.get("pair");
    if (!pending || pending.exp < Date.now()) {
      return json({ error: "Bu eşleştirme kodunun süresi dolmuş. Telegram'da /pc bağla yazıp yeni dosyayı aç." }, 410);
    }
    if (!(await sameKey(cleanCode(body.code), pending.code))) {
      pending.tries += 1;
      if (pending.tries >= PAIR_TRIES) await storage.delete("pair");
      else await storage.put("pair", pending);
      return json({ error: "Eşleştirme kodu yanlış. Telegram'da /pc bağla yazıp yeni dosyayı aç." }, 403);
    }
    const token = newToken();
    await storage.put("token", await sha256(token));
    await storage.put("announce", true);
    await storage.delete("pair");
    this.closeAll(4001, "yeni bilgisayar bağlandı");   // tek bilgisayar: eskisi düşer
    return json({ token });
  }

  async connect(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "WebSocket bekleniyordu" }, 426);
    if (!(await this.authorized(request))) return json({ error: "yetkisiz" }, 401);
    this.closeAll(4000, "yeni bağlantı");   // aynı bilgisayar yeniden bağlandıysa eski bağlantı bırakılır
    const pair = new WebSocketPair();
    this.state.acceptWebSocket(pair[1], ["pc"]);
    await this.connected(request);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // Bilgisayar bağlandı: yaklaşık yeri saklanır (kayıp modu için), kayıp modu açıksa rapor kurulur.
  async connected(request) {
    const storage = this.state.storage;
    // Eski ajanlar başlangıç bilgisini göndermez. Onlarda günün ilk bağlantısı esas alınır.
    if (request.headers.get("X-Jarvis-Start") !== "0") {
      const day = dateKey(Date.now());
      if (await storage.get("pcStartDay") !== day) await storage.put("pcStartDay", day);
    }
    this.broadcast({ tip: "pc", online: true });
    const where = parseWhere(request.headers.get(WHERE_HEADER));
    if (where) await storage.put("where", { ...where, at: Date.now() });
    if (await storage.get("announce")) {
      await storage.delete("announce");
      await this.notice("🖥 Bilgisayarın Jarvis'e bağlandı. Denemek için: <code>/pc</code> ya da \"bilgisayarı kilitle\". Bütün komutlar: <code>/pc yardım</code>", "Bilgisayarın Jarvis’e bağlandı.");
    }
    const lost = await storage.get("lost");
    if (lost?.on) {
      lost.next = Date.now() + this.lostDelay;
      await storage.put("lost", lost);
      await this.schedule();
    }
  }

  async webSocketMessage(ws, message) {
    if (message === "notice-test" && (this.state.getTags?.(ws) ?? []).includes("app")) {
      try { ws.send("notice-ready"); } catch { /* bağlantı kapandı */ }
      return;
    }
    if ((message === "vis:1" || message === "vis:0") && (this.state.getTags?.(ws) ?? []).includes("app")) {
      try { ws.serializeAttachment?.({ vis: message === "vis:1", at: Date.now() }); } catch { /* kapandı */ }
      if (message === "vis:1" && this.state.getTags(ws).includes("tel")) await this.internal("gorundu", {}).catch(() => {});
      return;
    }
    if (message === "ping") {
      try { ws.send("pong"); } catch { /* kapandı */ }
      // Otomatik pong yoksa (eski çalışma ortamı) panelin görünürlüğü ping'le tazelenir
      try { const a = ws.deserializeAttachment?.(); if (a?.vis) ws.serializeAttachment?.({ ...a, at: Date.now() }); } catch { /* kapandı */ }
      return;
    }
    let data;
    try {
      data = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    } catch {
      return;
    }
    if (!data?.id || !(this.state.getTags?.(ws) ?? ["pc"]).includes("pc")) return;
    const text = String(data.metin ?? "").slice(0, 3500);
    const resolve = this.waiting.get(data.id);
    if (resolve) resolve(text);
    else if (text) await this.tg(esc(text));   // geç gelen cevap: doğrudan sohbete
  }

  async webSocketClose(ws, code, reason) {
    try { ws.close(code, reason); } catch { /* zaten kapalı */ }
    if ((this.state.getTags?.(ws) ?? []).includes("pc") && this.sockets("pc").filter((s) => s !== ws).length === 0) {
      this.broadcast({ tip: "pc", online: false });
    }
    if ((this.state.getTags?.(ws) ?? []).includes("ses") && this.sockets("ses").filter((s) => s !== ws).length === 0) this.broadcast({ tip: "ses", acik: false });
  }

  // Açık Jarvis uygulamalarına haber verir
  broadcast(data) {
    const text = JSON.stringify(data);
    for (const ws of this.sockets("app")) {
      try { ws.send(text); } catch { /* kapanmış */ }
    }
  }

  // Bütün kayıtlı cihazlara (yalnizTel: yalnız telefona) bildirim. Silinmiş abonelikler (404/410) bırakılır.
  // Hiçbir telefon almadıysa bildirim Telegram'dan gider (metin: biçimli tam metin); telefon araması (bul) hariç.
  async pushAll(data, { metin, yalnizTel = false } = {}) {
    // Aboneliği olmayan bir panel de canlı olabilir. Sessiz kayıtlar ve cihaz testleri buradan geçmez.
    if (!data.bul) this.broadcast({tip:"live-notice",id:crypto.randomUUID(),title:data.title,body:data.body,url:data.url});
    const storage = this.state.storage;
    const all = (await storage.get("subs")) ?? [], subs = yalnizTel ? all.filter(isPhone) : all;
    const vapid = subs.length ? await this.vapid() : null;
    const results = await Promise.all(subs.map((sub) => sendPush(sub, data, vapid, PUSH_SUBJECT, this.pushFetch ?? fetch).catch(() => 0)));
    const dead = subs.filter((_, i) => results[i] === 404 || results[i] === 410);
    if (dead.length) await storage.put("subs", all.filter((sub) => !dead.includes(sub)));
    const ok = (r) => r >= 200 && r < 300, sent = results.filter(ok).length;
    if (data.bul || !this.env.TELEGRAM_BOT_TOKEN || subs.some((sub, i) => isPhone(sub) && ok(results[i]))) return { sent };
    const duz = esc(data.title === "Jarvis" ? data.body : `${data.title}\n${data.body}`);
    const telegram = (metin && await this.tg(metin)) || await this.tg(duz);   // bozuk biçimi Telegram geri çevirir
    return { sent, telegram };
  }

  // Telefonumu bul: bir bildirim gönderir, süre bitmediyse bir sonrakini kurar.
  async findRing() {
    const storage = this.state.storage;
    const find = await storage.get("find");
    if (!find) return 0;
    if (Date.now() > find.until || find.n >= FIND_RINGS) {
      await storage.delete("find");
      return 0;
    }
    find.n += 1;
    find.next = Date.now() + this.findEvery;   // sonuncudan sonraki uyanışta silinir
    await storage.put("find", find);
    const { sent } = await this.pushAll({
      title: "📍 Buradayım!",
      body: find.n === 1 ? "Telefonunu arıyorsun. Bulunca bu bildirime dokun." : `Hâlâ buradayım (${find.n}/${FIND_RINGS}). Bulunca dokun.`,
      url: "/panel?bul=1",
      tag: `bul-${find.n}`,
      bul: true,
    });
    await this.schedule();
    return sent;
  }

  // Kayıp modu raporu: ekran görüntüsü, kamera fotoğrafı, konum, sonra kilit. Bilgisayar bağlı değilse
  // bir sonraki bağlantıyı bekler. Fotoğrafları program kendisi gönderir; konum ve kilit cevabı burada toplanır.
  async lostRun() {
    const storage = this.state.storage;
    const lost = await storage.get("lost");
    if (!lost?.on) return false;
    if (!this.sockets().length) {
      lost.next = null;
      await storage.put("lost", lost);
      return false;
    }
    lost.n += 1;
    lost.next = Date.now() + this.lostEvery;
    await storage.put("lost", lost);
    const time = hhmm(Date.now());
    const steps = [];
    for (const [job, ms] of [[{ is: "ekran" }, this.slowWait], [{ is: "kamera", arg: `📷 Kayıp modu · ${time}` }, this.lostWait],
      [{ is: "konum" }, this.lostWait], [{ is: "kilitle" }, this.wait]]) {
      const r = await this.ask(job, ms);
      steps.push(r);
      if (!r.online) break;
    }
    const [screen, camera, place, lock] = steps;
    const lines = [`🚨 <b>Kayıp modu</b> · ${lost.n}. rapor · ${time}`];
    const said = (r) => (r?.reply ? esc(r.reply) : null);
    lines.push(said(place) ?? "📍 Bilgisayardan konum gelmedi.");
    const ip = placeLine(await storage.get("where"));
    if (ip) lines.push(ip);
    for (const r of [screen, camera]) if (r?.reply && !lines.includes(esc(r.reply))) lines.push(esc(r.reply));   // fotoğraf gönderilemediyse nedeni
    lines.push(lock?.reply ? "🔒 Bilgisayarı kilitledim." : "🔒 Kilitleme cevabı gelmedi.");
    lines.push("", steps.length < 4 ? "Bilgisayarın bağlantısı koptu; yeniden bağlanınca devam ederim." : "15 dakika sonra yeniden bakarım. Bulunca: <code>/pc bulundu</code>");
    await this.notice(lines.join("\n"), "🚨 Kayıp modu · " + lost.n + ". rapor hazır.");
    return true;
  }

  // Durable Object'in tek alarmı: telefonumu bul ve kayıp modu sırası gelen işi yapar, sonra en yakın işe kurulur.
  async alarm() {
    const storage = this.state.storage;
    const now = Date.now() + 500;
    const find = await storage.get("find");
    if (find?.next !== null && find?.next !== undefined && find.next <= now) await this.findRing();
    const lost = await storage.get("lost");
    if (lost?.on && lost.next !== null && lost.next !== undefined && lost.next <= now) await this.lostRun();
    await this.schedule();
  }

  async schedule() {
    const storage = this.state.storage;
    const find = await storage.get("find");
    const lost = await storage.get("lost");
    const times = [find?.next, lost?.on ? lost.next : null].filter((t) => typeof t === "number");
    if (times.length) await storage.setAlarm?.(Math.min(...times));
    else await storage.deleteAlarm?.();
  }

  async vapid() {
    let keys = await this.state.storage.get("vapid");
    if (!keys) {
      keys = await makeVapidKeys();
      await this.state.storage.put("vapid", keys);
    }
    return keys;
  }

  // Telefondaki uygulamanın canlı bağlantısı. Tarayıcı başlık ekleyemediği için anahtar adresle gelir (?k=).
  async live(request) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "WebSocket bekleniyordu" }, 426);
    const q = new URL(request.url).searchParams;
    const real = await this.env.KV?.get(PANEL_KEY);
    if (!(await sameKey(q.get("k") ?? bearer(request), real))) return json({ error: "yetkisiz" }, 401);
    if (q.get("ses") === "1") {   // jarvis-ses (bilgisayardaki ses programı): anahtar başlıkta gelir, tek bağlantı tutulur
      const old = this.sockets("ses"), pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], ["ses"]);
      for (const ws of old) try { ws.close(4000, "yeni bağlantı"); } catch { /* kapalı */ }
      this.broadcast({ tip: "ses", acik: true });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    const open = this.sockets("app");
    for (const ws of open.slice(0, Math.max(0, open.length - 4))) {   // en fazla 5 açık uygulama
      try { ws.close(4000, "çok bağlantı"); } catch { /* kapalı */ }
    }
    const pair = new WebSocketPair();
    const tel = /iPhone|iPad|Android/.test(request.headers.get("User-Agent") ?? "");
    this.state.acceptWebSocket(pair[1], tel ? ["app", "tel"] : ["app"]);
    try { pair[1].send(JSON.stringify({ tip: "ses", acik: this.sockets("ses").length > 0 })); } catch { /* kapandı */ }
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketError() { /* program yeniden bağlanır */ }

  // jarvis-el'in sonucu (/el). İçinde web sayfasından gelen yazı var: düz metin sayılır, kaçışlanır, komut olmaz.
  // Telegram almadıysa 502 döner; ajan fiyat haberini teslim edilmiş saymaz ve sonra yeniden dener.
  async news(request) {
    if (!(await this.authorized(request))) return json({ error: "yetkisiz" }, 401);
    const body = await request.json().catch(() => null);
    const raw = typeof body?.metin === "string" ? body.metin.trim().slice(0, 3500) : "";
    if (!raw) return json({ error: "boş" }, 400);
    const text = esc(raw);
    const ok = await telegramSend(this.env, text, fetch, isQuiet(Date.now()) ? { disable_notification: true } : {});
    if (!ok) return json({ error: "Telegram mesajı kabul etmedi." }, 502);
    await this.internal("feed", { texts: [text] }).catch((err) => console.error("el sonucu sohbete yazılamadı", err?.message));
    return json({ ok: true });
  }

  // Ekran görüntüsü ve dosyalar: program dosyayı buraya yollar, buradan Telegram'a gider.
  async upload(request) {
    if (!(await this.authorized(request))) return json({ error: "yetkisiz" }, 401);
    const size = Number(request.headers.get("Content-Length") ?? 0);
    if (size > MAX_UPLOAD) return json({ error: "Dosya çok büyük (en fazla 45 MB)." }, 413);
    const tur = request.headers.get("X-Tur");
    const kind = tur === "foto" ? "foto" : "dosya";
    const name = decodeURIComponent(request.headers.get("X-Ad") ?? "dosya").slice(0, 120) || "dosya";
    // "getir" ile bulunan dosya (eski programlar "panel" diye gönderir): panelde Dosyalar bölümü yok, Telegram'a gider
    const fetched = tur === "getir" || tur === "panel";
    const caption = fetched ? "📄 Bilgisayardan getirdiğin dosya" : decodeURIComponent(request.headers.get("X-Not") ?? "").slice(0, 900);
    const blob = await request.blob();
    if (blob.size > MAX_UPLOAD) return json({ error: "Dosya çok büyük (en fazla 45 MB)." }, 413);
    const asPhoto = kind === "foto" && blob.size <= MAX_PHOTO;
    const form = new FormData();
    form.append("chat_id", String(this.env.TELEGRAM_CHAT_ID));
    if (caption) form.append("caption", caption);
    if (isQuiet(Date.now())) form.append("disable_notification", "true");   // gece sessiz
    form.append(asPhoto ? "photo" : "document", blob, name);
    const res = await fetch(`https://api.telegram.org/bot${this.env.TELEGRAM_BOT_TOKEN}/${asPhoto ? "sendPhoto" : "sendDocument"}`, { method: "POST", body: form });
    if (!res.ok) {
      console.error("bilgisayardan gelen dosya gönderilemedi", res.status);
      return json({ error: "Telegram dosyayı kabul etmedi." }, 502);
    }
    // Ekran görüntüsü ve kamera fotoğrafı panelin sohbetine de düşer (Telegram'ın en büyük boyutunun kimliğiyle)
    const img = asPhoto ? (await res.json().catch(() => null))?.result?.photo?.at(-1)?.file_id : null;
    if (typeof img === "string" && this.shotFrom && caption.startsWith(this.shotFrom)) this.shot = img;   // /ekran ya da /kamera bekliyorsa bunu yorumlar (yalnız bellekte)
    if (typeof img === "string") await this.internal("chatphoto", { img, t: caption }).catch((err) => console.error("fotoğraf sohbete yazılamadı", err?.message));
    return json({ ok: true });
  }

  // Kaldırılan "panel dosyaları"ndan kalan parçalar bir kez silinir (panel bilgisayarın durumunu sorunca)
  async dropOldFiles() {
    const storage = this.state.storage;
    const files = await storage.get("files");
    if (!files) return;
    for (const f of Array.isArray(files) ? files : []) {
      for (let i = 0; i < (Number(f?.n) || 0); i += 1) await storage.delete(`file:${f.id}:${i}`);
    }
    await storage.delete("files");
  }
}
