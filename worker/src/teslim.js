// Akıllı teslim: worker'ın kendiliğinden gönderdiği bildirimlerin telefona ne zaman gideceği. Bildirim her zaman hemen
// panel sohbetine yazılır (appFeed); burada yalnız telefon bildirimi (Web Push) şimdi mi, sonra mı, özetle mi gider ya
// da hiç gitmez, ona karar verilir. Saf: KV, ağ ve yapay zekâ yok. Kuyruk ve sayaçlar PcHub'da durur (pc_is_teslim.js).
import { dateKey, isQuiet, lessonsFor, QUIET_UNTIL, trParts, trToMs } from "./logic.js";
import { plainText } from "./panel.js";

const MIN = 60000;

// Tür → öncelik ve geçerlilik süresi (dakika). Kritik olan hiç beklemez; süresi geçen bildirim telefona gitmez.
// Hava uyarısı yalnız sert havada geldiği için normal önceliktedir.
export const TURLER = {
  hatirlatma: { oncelik: "kritik", omur: 120 },
  odak: { oncelik: "kritik", omur: 60 },   // odak süresi doldu: bekletilenler de bununla bırakılır
  cikis: { oncelik: "kritik", omur: 20 },
  deprem: { oncelik: "kritik", omur: 60 },
  risk: { oncelik: "kritik", omur: 180 },
  saglik: { oncelik: "kritik", omur: 1440 },
  odeme: { oncelik: "normal", omur: 360 },
  yoklama: { oncelik: "normal", omur: 120 },
  cevre: { oncelik: "normal", omur: 720 },
  gorev: { oncelik: "normal", omur: 240 },
  tarih: { oncelik: "normal", omur: 720 },
  hava: { oncelik: "normal", omur: 720 },
  fitness: { oncelik: "normal", omur: 240 },
  kargo: { oncelik: "normal", omur: 720 },
  takip: { oncelik: "normal", omur: 240 },
  inisiyatif: { oncelik: "normal", omur: 120 },
  sistem: { oncelik: "normal", omur: 1440 },
  canvas: { oncelik: "normal", omur: 1440 },
  mail: { oncelik: "normal", omur: 720 },
  morning: { oncelik: "normal", omur: 360 },
  evening: { oncelik: "normal", omur: 360 },
  diger: { oncelik: "normal", omur: 720 },
  firsat: { oncelik: "dusuk", omur: 1440 },
  izleme: { oncelik: "dusuk", omur: 1440 },
  menu: { oncelik: "dusuk", omur: 180 },
  nem: { oncelik: "dusuk", omur: 180 },
  ani: { oncelik: "dusuk", omur: 60 },
};

export const VARSAYILAN = { acik: true, derste: true, butce: 15 };
export const MASA_SN = 300;               // bilgisayar son bu kadar saniyede kullanıldıysa masa başında sayılır
export const BUTCE_MAX = 50;
export const KUYRUK_MAX = 20;
export const TUR_MAX = 3;                 // bir turda telefona giden en fazla bildirim; fazlası tek özette
const BIRLESTIR_MS = 60 * MIN;            // düşük öncelikliler en çok bu kadar bekleyip özet olarak gider
const BIRLESTIR_SAYI = 5;
const ONAY_PAY = 30 * MIN;                // onay sorusu, onay süresi dolmadan en az bu kadar önce telefona ulaşmalı
const ZINCIR_MS = 15 * MIN;               // arası bu kadar kısa dersler tek ders sayılır
const GUN_SAKLA = 7;

export const turOf = (tur) => (Object.hasOwn(TURLER, tur) ? tur : "diger");
const oncelik = (tur) => TURLER[turOf(tur)].oncelik;

// Ayar yalnız bilinen alanlardan, sınırlar içinde kurulur (komut ve panel aynı yoldan geçer). Geçersiz alan base'te kalır.
export function ayarOf(raw, base = VARSAYILAN) {
  const a = { ...VARSAYILAN, ...base };
  if (typeof raw?.acik === "boolean") a.acik = raw.acik;
  if (typeof raw?.derste === "boolean") a.derste = raw.derste;
  if (Number.isInteger(raw?.butce) && raw.butce >= 0 && raw.butce <= BUTCE_MAX) a.butce = raw.butce;
  return a;
}

// Teslim bağlamı. home/school: son Kestirmeler varış zamanları (ms, yoksa 0). Ders sırasında eve varılmışsa
// (derse gidilmedi) bekletilmez. dersBitis: art arda derslerin sonuncusunun bitişi.
export function bagFor({ now, schedule, home = 0, school = 0, muted = false }) {
  const { y, m, d } = trParts(now);
  const bag = { sessiz: isQuiet(now), sabah: trToMs(y, m, d, QUIET_UNTIL, 0), dersBitis: 0, muted: Boolean(muted) };
  const lessons = lessonsFor(schedule, now).sort((a, b) => a.startMs - b.startMs);
  const cur = lessons.find((l) => l.startMs <= now && now < l.endMs);
  if (!cur || (home > school && home >= cur.startMs - 60 * MIN)) return bag;
  let end = cur.endMs;
  for (const l of lessons) if (l.startMs > cur.startMs && l.startMs <= end + ZINCIR_MS) end = Math.max(end, l.endMs);
  return { ...bag, dersBitis: end };
}

// Kısa iz: aynı metin aynı gün ikinci kez telefona gitmez (metnin kendisi saklanmaz).
export function iz(text) {
  let h = 5381;
  for (const ch of plainText(text)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  return h.toString(36);
}

export function ozet(list) {
  return `Jarvis · ${list.length} bildirim\n` + list.map((x) => plainText(x.t).split("\n")[0].slice(0, 90)).join("\n");
}

// Uygulamaya giden bildirimin başlığı ve gövdesi: kısa ilk satır başlık olur.
export function pushMessage(text) {
  const body = plainText(text);
  const [first, ...rest] = body.split("\n");
  const title = rest.length && first.length <= 60 ? first : "Jarvis";
  return { title, body: title === "Jarvis" ? body : rest.join("\n").trim() || first };
}

// Bir tur: yeni bildirimler ve kuyruk → telefona şimdi gidecekler, yeni kuyruk, sayaçlar.
// items: [{ t, tur, onay? }] (onay: bildirimin kurduğu bekleyen onayın süresi, saniye). gorunur: panel şu an açık.
export function plan({ items = [], kuyruk = [], durum = {}, ayar: rawAyar, bag = {}, gorunur = false, now }) {
  const ayar = ayarOf(rawAyar);
  const gun = dateKey(now);
  const st = durum?.gun === gun ? { ...durum, izler: [...(durum.izler ?? [])] } : { gun, sayi: 0, izler: [], sayac: durum?.sayac ?? {} };
  const sayac = { ...(st.sayac ?? {}) };
  const say = (tur, karar) => {
    const g = (sayac[gun] = { ...(sayac[gun] ?? {}) });
    const t = (g[tur] = { ...(g[tur] ?? {}) });
    t[karar] = (t[karar] ?? 0) + 1;
  };
  const out = [];
  let q = (Array.isArray(kuyruk) ? kuyruk : []).filter((x) => {
    if (x.son > now) return true;
    say(x.tur, "bayat");
    return false;
  });
  // Odak oturumu derste bekletme ayarından bağımsızdır: kullanıcı kendisi istedi
  const holdUntil = !ayar.acik ? 0 : bag.sessiz ? bag.sabah : Math.max((ayar.derste && bag.dersBitis) || 0, bag.odakBitis || 0);

  for (const raw of items) {
    const tur = turOf(raw.tur);
    const x = { t: String(raw.t), tur, at: now, son: now + TURLER[tur].omur * MIN, ...(raw.onay > 0 ? { onay: raw.onay } : {}) };
    if (!ayar.acik || oncelik(tur) === "kritik") { out.push(x); continue; }
    if (gorunur) { say(tur, "sustur"); continue; }
    if (bag.muted) { say(tur, "dusur"); continue; }
    if (holdUntil > now) {
      // Onay kuran soru ancak onay süresi dolmadan bırakılacaksa bekler; yoksa hemen gider.
      if (x.onay && holdUntil > now + x.onay * 1000 - ONAY_PAY) { out.push(x); continue; }
      if (holdUntil >= x.son) { say(tur, "bayat"); continue; }
      q.push(x);
      say(tur, "beklet");
      continue;
    }
    if (oncelik(tur) === "dusuk") { q.push(x); say(tur, "birlestir"); continue; }
    out.push(x);
  }

  // Panel açık ya da bugün rahatsız etme: bekleyenler telefona gitmez (hepsi sohbette duruyor).
  if (gorunur || bag.muted) {
    for (const x of q) say(x.tur, gorunur ? "sustur" : "dusur");
    q = [];
  } else if (!(holdUntil > now)) {
    const lows = q.filter((x) => oncelik(x.tur) === "dusuk");
    out.push(...q.filter((x) => oncelik(x.tur) !== "dusuk"));
    q = lows;
    if (lows.length && (out.length || lows.length >= BIRLESTIR_SAYI || now - Math.min(...lows.map((x) => x.at)) >= BIRLESTIR_MS)) {
      out.push(lows.length === 1 ? lows[0] : { t: ozet(lows), tur: "ozet", ozet: true });
      q = [];
    }
  }
  if (q.length > KUYRUK_MAX) {
    for (const x of q.slice(0, q.length - KUYRUK_MAX)) say(x.tur, "dusur");
    q = q.slice(-KUYRUK_MAX);
  }

  // Tekrar ve günlük bütçe: kritik olanlar ikisinden de muaftır.
  const kritik = out.filter((x) => oncelik(x.tur) === "kritik"), gonder = [...kritik];
  for (const x of out.filter((x) => oncelik(x.tur) !== "kritik")) {
    const h = iz(x.t);
    if (ayar.acik && st.izler.includes(h)) { say(x.tur, "tekrar"); continue; }
    if (ayar.acik && ayar.butce && st.sayi >= ayar.butce) { say(x.tur, "butce"); continue; }
    st.sayi += 1;
    st.izler.push(h);
    gonder.push(x);
  }
  for (const x of gonder) if (!x.ozet) say(x.tur, "simdi");
  const metinler = gonder.length > TUR_MAX
    ? [...gonder.slice(0, TUR_MAX - 1).map((x) => x.t), ozet(gonder.slice(TUR_MAX - 1))]
    : gonder.map((x) => x.t);
  for (const k of Object.keys(sayac).sort().slice(0, -GUN_SAKLA)) delete sayac[k];
  st.izler = st.izler.slice(-100);
  return { gonder: metinler, kuyruk: q, durum: { ...st, sayac } };
}

const KARAR_AD = { masada: "Windows'ta da gösterildi", telegram: "uygulamaya ulaşmadı, Telegram'dan gitti", simdi: "hemen", beklet: "bekletildi", birlestir: "özete girdi", sustur: "panel açıktı", tekrar: "tekrar", butce: "bütçe doldu", bayat: "süresi geçti", dusur: "düşürüldü" };

// Son 7 günün sayıları, türlere göre (metin, saat ya da kişisel veri yok).
export function sayacText(sayac = {}) {
  const top = {};
  for (const g of Object.values(sayac)) for (const [tur, k] of Object.entries(g)) for (const [karar, n] of Object.entries(k)) {
    (top[tur] ??= {})[karar] = (top[tur][karar] ?? 0) + n;
  }
  const lines = Object.entries(top).sort().map(([tur, k]) => `• ${tur}: ` + Object.entries(k).map(([karar, n]) => `${KARAR_AD[karar] ?? karar} ${n}`).join(", "));
  return lines.length ? lines.join("\n") : "Son 7 günde bildirim yok.";
}
