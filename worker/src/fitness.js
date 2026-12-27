// Fitness randevuları: okulun rezervasyon sitesinin (LibreBooking) resmi API'siyle randevu alır.
// Giriş ekranındaki güvenlik kodu aşılmaz; yalnızca sitenin programlar için açtığı kapı kullanılır.
import { fitnessAdvice, sendAdvice } from "./fitness_advice.js";
import { withJournal } from "./islemler.js";
import { ReadFail, WEEKDAYS, WEEKDAY_KEYS, dateKey, esc, parseDay, plain, trParts, trToMs } from "./logic.js";

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

export const STATE_KEY = "fit:state";
export const WINDOW_DAYS = 14;        // site en fazla 2 hafta sonrasına randevu veriyor
export const DEFAULT_MINUTES = 90;    // bitiş yazılmazsa
const OPEN_MARGIN = MIN;               // sitenin saatiyle küçük farklar ilk denemeyi boşa düşürmesin
const MAX_RULES = 14;
const FAST_TRIES = 4;                 // ilk denemeler yarım saat arayla, sonrakiler 6 saatte bir
const RETRY_FAST = 30 * MIN;
const RETRY_SLOW = 6 * 60 * MIN;
const SYNC_EVERY = 60 * MIN;          // sitedeki randevular (siteden elle alınanlar dahil) saatte bir okunur
const SYNC_RETRY = 30 * MIN;          // site okunamadıysa

const two = (n) => String(n).padStart(2, "0");
const hm = (minutes) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
const toMin = (text) => { const [h, m] = text.split(":").map(Number); return h * 60 + m; };

export const USAGE = [
  "🏋️ <b>Fitness randevusu</b>",
  "",
  "<code>/fitness salı 13:00-14:30</code> — her salı benim yerime al",
  "<code>/fitness 27.11 13:00-14:30</code> — sadece o gün (ya da: <code>yarın</code>, <code>bu cuma</code>)",
  "<code>/fitness</code> — isteklerim ve alınan randevular",
  "<code>/fitness sil 1</code> — listedeki 1 numaralı isteği kaldır",
  "<code>/fitness iptal pazartesi salı</code> — iki günü birlikte iptal et",
  "<code>/fitness iptal 17.11</code> — o günün randevusunu iptal et, o günü atla",
  "<code>/fitness öneri</code> — sonraki 7 gündeki ilk ders çakışmasını ve alternatifleri göster",
  "<code>/fitness taşı salı 11:30</code> — mevcut seansın saatini değiştir",
  "<code>/fitness dene</code> — alınamayanları şimdi yeniden dene",
].join("\n");

// "13:00-14:30", "13.00 - 14.30", "13" -> { start: "13:00", end: "14:30" }; anlaşılmazsa null
function parseRange(text) {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?(?:\s*[-–]\s*(\d{1,2})(?:[:.](\d{2}))?)?$/.exec(text.trim());
  if (!m) return null;
  const start = +m[1] * 60 + +(m[2] ?? 0);
  const end = m[3] === undefined ? start + DEFAULT_MINUTES : +m[3] * 60 + +(m[4] ?? 0);
  if (+m[1] > 23 || +(m[2] ?? 0) > 59 || +(m[4] ?? 0) > 59 || end <= start || end > 24 * 60) return null;
  return { start: hm(start), end: hm(end) };
}

// Date.UTC geçersiz günü sonraki aya taşır. Özellikle iptalde başka bir güne dokunma.
function fitnessDay(input, nowMs) {
  const day = parseDay(input, nowMs);
  const m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?$/.exec(input);
  if (day === null || !m) return day;
  const p = trParts(day);
  return p.d === +m[1] && p.m === +m[2] && (!m[3] || p.y === +m[3]) ? day : null;
}

// Tarihlerin tamamını işlemden önce doğrula. Bir oturumda en fazla bir haftalık gün seçilebilir.
export function cancelDays(input, nowMs) {
  const tokens = plain(input).split(/\s*,\s*|\s+(?:ve|ile)\s+|\s+/);
  if (tokens.some(x => !x)) return null;
  const days = [...new Set(tokens.map(x => fitnessDay(x, nowMs)))];
  return days.includes(null) || days.length > 7 ? null : days;
}

// "/fitness" komutunun devamını çözer.
export function parseFitness(args, nowMs) {
  const s = String(args ?? "").trim();
  if (!s) return { action: "list" };
  const [first, ...restWords] = s.split(/\s+/);
  const word = plain(first);
  const rest = restWords.join(" ");
  if (["yardim", "help"].includes(word)) return { action: "help" };
  if (["dene", "tekrar"].includes(word)) return { action: "retry" };
  if (word === "sil") {
    const n = Number.parseInt(rest, 10);
    return Number.isInteger(n) && n >= 1 ? { action: "remove", n } : { error: "format" };
  }
  if (word === "iptal") {
    const days = cancelDays(rest, nowMs);
    if (!days) return { error: "format" };
    const dates = days.map(dateKey);
    return dates.length === 1 ? { action: "cancel", date: dates[0] } : { action: "cancel", dates };
  }

  // "her salı 13:00", "bu salı 13:00", "salı 13:00", "27.11 13:00", "yarın 13:00"
  let words = [first, ...restWords];
  let once = false;
  if (plain(words[0]) === "her") words = words.slice(1);
  else if (["bu", "tek", "sadece"].includes(plain(words[0]))) { once = true; words = words.slice(1); }
  if (words.length < 2) return { error: "format" };
  const dayWord = plain(words[0]);
  const range = parseRange(words.slice(1).join(" "));
  if (!range) return { error: "format" };

  const wd = WEEKDAY_KEYS.indexOf(dayWord);
  if (wd >= 0 && !once) return { action: "add", rule: { wd, ...range } };

  let day = fitnessDay(dayWord, nowMs);
  if (day === null) return { error: "format" };
  if (wd >= 0 && day + toMin(range.start) * MIN <= nowMs) day += 7 * DAY;   // "bu cuma" ama saat geçmiş: haftaya
  if (day + toMin(range.start) * MIN <= nowMs) return { error: "past" };
  return { action: "add", rule: { date: dateKey(day), ...range } };
}

function slotFor(date, rule) {
  const [y, m, d] = date.split("-").map(Number);
  const [sh, sm] = rule.start.split(":").map(Number);
  const [eh, em] = rule.end.split(":").map(Number);
  return { key: `${date} ${rule.start}-${rule.end}`, date, start: rule.start, end: rule.end, startMs: trToMs(y, m, d, sh, sm), endMs: trToMs(y, m, d, eh, em) };
}

// Sitedeki bir randevunun başlangıç ve bitişinden aynı biçimde kayıt (Türkiye saatiyle)
export function slotAt(startMs, endMs) {
  const p = trParts(startMs), q = trParts(endMs);
  const date = dateKey(startMs);
  const start = `${two(p.hh)}:${two(p.mm)}`, end = `${two(q.hh)}:${two(q.mm)}`;
  return { key: `${date} ${start}-${end}`, date, start, end, startMs, endMs };
}

// "2026-11-17 13:00-14:30" -> başlangıç anı
function keyStart(key) {
  const [y, m, d] = key.slice(0, 10).split("-").map(Number);
  const [h, mi] = key.slice(11, 16).split(":").map(Number);
  return trToMs(y, m, d, h, mi);
}

// İsteklerin önümüzdeki günlere düşen randevuları (henüz başlamamış olanlar), zaman sırasıyla.
export function wantedSlots(rules, nowMs, days = WINDOW_DAYS) {
  const p = trParts(nowMs);
  const today = trToMs(p.y, p.m, p.d);
  const out = new Map();
  for (let i = 0; i <= days; i += 1) {
    const dayMs = today + i * DAY;
    const date = dateKey(dayMs);
    const wd = trParts(dayMs).wd;
    for (const rule of rules) {
      if (rule.date ? rule.date !== date : rule.wd !== wd) continue;
      const slot = slotFor(date, rule);
      if (slot.startMs > nowMs && slot.startMs <= nowMs + days * DAY - OPEN_MARGIN) out.set(slot.key, slot);
    }
  }
  return [...out.values()].sort((a, b) => a.startMs - b.startMs);
}

// Şimdi alınması gereken randevular: açılmış, alınmamış, atlanmamış ve bekleme süresi dolmuş olanlar.
export function dueSlots(state, nowMs) {
  return wantedSlots(state.rules, nowMs).filter((slot) => {
    const s = state.slots[slot.key];
    return !s || (!s.ref && !s.skip && (s.next ?? 0) <= nowMs);
  });
}

const sortRules = (rules) => rules.sort((a, b) =>
  (a.date ? 1 : 0) - (b.date ? 1 : 0)
  || (a.date ?? "").localeCompare(b.date ?? "")
  || ((a.wd ?? 0) + 6) % 7 - ((b.wd ?? 0) + 6) % 7      // pazartesi başta
  || a.start.localeCompare(b.start));

export function slotLabel(slot) {
  const [y, m, d] = slot.date.split("-").map(Number);
  return `${WEEKDAYS[trParts(trToMs(y, m, d)).wd]} ${two(d)}.${two(m)} ${slot.start}–${slot.end}`;
}

function ruleLabel(rule) {
  return rule.date ? slotLabel(slotFor(rule.date, rule)) : `${WEEKDAYS[rule.wd]} ${rule.start}–${rule.end}`;
}

// Aynı saat aralığını paylaşan günleri dil modelinin tarihlere bölmesine gerek yok.
// "Bir ile iki buçuk" öğleden sonra olabilir. Tarih ve saatleri göstermeden işlem yapma.
const HOURS = ["", "bir", "iki", "uc", "dort", "bes", "alti", "yedi", "sekiz", "dokuz", "on", "on bir", "on iki"];
function spokenTime(value) {
  const hour = HOURS.indexOf(value.replace(/ bucuk$/, ""));
  if (hour < 1) return null;
  return two(hour < 8 ? hour + 12 : hour) + (value.endsWith(" bucuk") ? ":30" : ":00");
}

export function fitnessRequest(message, now) {
  const s = plain(message).replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  const match = /^(?:lutfen )?(her )?([a-z]+(?: gunu)?(?:(?: ve |, ?)[a-z]+(?: gunu)?)*) (?:saat )?(.+?) (?:arasina |arasi |arasinda |icin )?(?:fitness|spor salonu) (?:randevusu|randevularini|randevu|rezervasyonu) (?:al|ayarla|alir misin)$/.exec(s);
  if (!match) return null;
  const days = [...new Set(match[2].replace(/ gunu/g, "").split(/ ve |, ?/))];
  if (!days.every(d => WEEKDAY_KEYS.includes(d))) return null;
  const times = match[3].split(/ ile |\s*[-–]\s*/);
  if (times.length !== 2) return null;
  const numeric = times.every(t => /^\d{1,2}[:.]\d{2}$/.test(t));
  const [start, end] = numeric ? times : times.map(spokenTime);
  if (!start || !end) return null;
  const rules = days.map(day => parseFitness((match[1] ? "her " : "tek ") + day + " " + start + "-" + end, now).rule);
  if (rules.some(r => !r)) return { error: "Başlangıç ve bitiş saatlerini 13:00-14:30 gibi yazar mısın?" };
  sortRules(rules);
  const args = rules.map(r => {
    const day = r.date ? "tek " + r.date.split("-").reverse().join(".") : "her " + WEEKDAY_KEYS[r.wd];
    return day + " " + r.start + "-" + r.end;
  });
  const label = rules.map(r => (r.date ? "Tek sefer " : "Her ") + ruleLabel(r)).join("\n");
  return { args, label, days, confirm: !numeric };
}

// Ham kayıttan (JSON.parse sonucu) düzenli durum; kural listesi yoksa boş durum. null: kayıt bozuk.
function normalize(s) {
  if (!s || !Array.isArray(s.rules)) return null;
  const site = s.site && Array.isArray(s.site.list) ? s.site : null;
  return { rules: s.rules, slots: s.slots ?? {}, accessoryId: s.accessoryId ?? null, site, syncNext: s.syncNext ?? 0, lastCancel: s.lastCancel };
}
// site: sitede en son okunan randevular { at, list: [{ ref, startMs, endMs }] }; syncNext: sonraki okuma
const emptyState = () => ({ rules: [], slots: {}, accessoryId: null, site: null, syncNext: 0 });

// loadState ile aynı sonuç, okunmuş ham kayıttan (dünya modeli kaydı bir kez okur)
export const fitnessState = (s) => normalize(s) ?? emptyState();

export async function loadState(kv, strict = false) {
  try {
    const s = JSON.parse((await kv.get(STATE_KEY)) ?? "null");
    const state = normalize(s);
    if (state) return state;
    if (strict && s !== null) throw new Error("Fitness kaydı okunamadı");
  } catch (err) {
    if (strict) throw new ReadFail(err?.message);
  }
  return emptyState();
}

// Önümüzdeki alınmış randevular. Site okunduysa sitedeki liste (siteden elle alınanlar dahil, manual: true),
// okunmadıysa Jarvis'in kendi aldıkları. Her biri { key, date, start, end, startMs, endMs, ref, manual }, zaman sırasıyla.
export function fitnessBookings(state, nowMs, days = WINDOW_DAYS) {
  const until = nowMs + days * DAY;
  const mine = new Set(Object.values(state.slots ?? {}).map((s) => s.ref).filter(Boolean).map(String));
  if (state.site?.list) {
    return state.site.list
      .filter((x) => x.startMs > nowMs && x.startMs <= until)
      .map((x) => ({ ...slotAt(x.startMs, x.endMs), ref: x.ref, manual: !mine.has(String(x.ref)) }))
      .sort((a, b) => a.startMs - b.startMs);
  }
  return wantedSlots(state.rules ?? [], nowMs, days)
    .filter((s) => state.slots[s.key]?.ref)
    .map((s) => ({ ...s, ref: state.slots[s.key].ref, manual: false }));
}

// Sitedeki listeye Jarvis'in az önce aldığı randevuyu ekler / iptal edileni çıkarır (bir sonraki okumayı beklemeden).
function siteAdd(state, ref, slot) {
  if (!state.site || state.site.list.some((x) => String(x.ref) === String(ref))) return;
  state.site.list.push({ ref, startMs: slot.startMs, endMs: slot.endMs });
  state.site.list.sort((a, b) => a.startMs - b.startMs);
}
// Yalnızca seçilen günün canlı listesinde gördüğümüz kayıtları sil.
// Diğer güne geçmeden önce aynı listeyi tekrar okuyup sonucu doğrula.
async function cancelDay(state, date, now, session, record) {
  const start = trToMs(...date.split("-").map(Number));
  const wd = trParts(start).wd;
  const label = WEEKDAYS[wd] + " " + date.slice(5).split("-").reverse().join(".");
  const slots = state.rules.filter(r => r.date ? r.date === date : r.wd === wd)
    .map(r => slotFor(date, r)).filter(s => s.startMs > now);
  const own = new Set(slots.map(s => state.slots[s.key]?.ref).filter(Boolean).map(String));
  const inDay = x => x.startMs > now && x.startMs >= start && x.startMs < start + DAY;
  const read = async () => {
    if (!session) return null;
    const rows = await session.list(Math.max(start, now), start + DAY).catch(() => null);
    return rows?.filter(inDay) ?? null;
  };
  const before = await read();
  const lines = [];
  for (const slot of slots) {
    state.slots[slot.key] = { skip: true };
    if (!before?.some(x => x.startMs === slot.startMs)) lines.push(`🚫 <b>${esc(slotLabel(slot))}</b> atlanacak`);
  }
  state.rules = state.rules.filter(r => r.date !== date);
  if (!before) {
    record?.("cancel", "unknown", start);
    return [...lines, `⚠️ ${label} için site listesine ulaşamadım. İptal doğrulanamadı. /fitness ile kontrol et.`];
  }
  if (!before.length) record?.("cancel", slots.length ? "skip" : "empty", slots[0]?.startMs ?? start);
  if (!before.length && !slots.length) lines.push(`${label} — O gün için bir fitness randevun ya da isteğin yok. Liste için: /fitness`);
  const removed = new Set();
  for (const x of before) {
    if (await session.remove(x.ref).catch(() => false)) removed.add(String(x.ref));
  }
  const after = before.length ? await read() : before;
  if (state.site && after) {
    state.site.list = [...state.site.list.filter(x => !inDay(x)), ...after].sort((a, b) => a.startMs - b.startMs);
  }
  for (const x of before) {
    const name = "<b>" + esc(slotLabel(slotAt(x.startMs, x.endMs))) + "</b>";
    if (after?.some(y => String(y.ref) === String(x.ref) || y.startMs === x.startMs)) {
      record?.("cancel", "failed", x.startMs);
      lines.push(`⚠️ ${name} hâlâ sitede görünüyor. İptal edilemedi.`);
    } else if (!after || !removed.has(String(x.ref))) {
      record?.("cancel", "unknown", x.startMs);
      lines.push(`⚠️ ${name} için iptal doğrulanamadı. /fitness ile kontrol et.`);
    } else {
      record?.("cancel", "ok", x.startMs);
      lines.push(`🚫 ${name} iptal edildi` + (own.has(String(x.ref)) ? "" : " (siteden almıştın)"));
    }
  }
  return lines;
}

export const saveState = (kv, state) => kv.put(STATE_KEY, JSON.stringify(state));

// Geçmişte kalan kayıtları temizler; bir şey değiştiyse true döner.
function prune(state, nowMs) {
  const today = dateKey(nowMs);
  let changed = false;
  if (state.lastCancel && nowMs - state.lastCancel.at > 10 * MIN) { delete state.lastCancel; changed = true; }
  for (const key of Object.keys(state.slots)) {
    if (key.slice(0, 10) < today) { delete state.slots[key]; changed = true; }
  }
  const keep = state.rules.filter((r) => !r.date || slotFor(r.date, r).startMs > nowMs);
  if (keep.length !== state.rules.length) { state.rules = keep; changed = true; }
  const upcoming = state.site?.list.filter((x) => x.endMs > nowMs);
  if (upcoming && upcoming.length !== state.site.list.length) { state.site.list = upcoming; changed = true; }
  return changed;
}

// ---- Sitenin API'si -------------------------------------------------------------------------

class BookedError extends Error {
  constructor(kind, detail = "") { super(kind); this.kind = kind; this.detail = detail; }
}

const iso = (date, time) => `${date}T${time}:00+0300`;
const parseIso = (text) => Date.parse(String(text ?? "").replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));

async function call(cfg, method, path, { body, session } = {}) {
  let res;
  try {
    res = await cfg.fetch(`${cfg.url.replace(/\/+$/, "")}/Services/index.php/${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(session ? { "X-Booked-SessionToken": session.token, "X-Booked-UserId": String(session.userId) } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new BookedError("network");
  }
  let data = null;
  let text = "";
  try { text = await res.text(); data = JSON.parse(text); } catch { /* gövde boş ya da JSON değil */ }
  return { status: res.status, ok: res.ok, data, text: data ? "" : text };
}

export async function openSession(cfg) {
  // Bu adresin sonunda / olmamalı.
  const r = await call(cfg, "POST", "Authentication/Authenticate", { body: { username: cfg.username, password: cfg.password } });
  if (r.status >= 500 || (!r.data && !r.ok && r.status !== 401)) throw new BookedError("network", `HTTP ${r.status}`);
  if (!r.data?.isAuthenticated || !r.data.sessionToken) throw new BookedError("auth");
  const session = { token: r.data.sessionToken, userId: r.data.userId };
  return {
    userId: session.userId,
    // "fitness number" ekipmanı: sitede kişi sayısı böyle bildiriliyor.
    async accessoryId() {
      const res = await call(cfg, "GET", "Accessories/", { session });
      const list = Array.isArray(res.data?.accessories) ? res.data.accessories : [];
      const hit = list.find((a) => plain(a.name).includes("fitness")) ?? (list.length === 1 ? list[0] : null);
      return hit?.id ?? null;
    },
    // Bu aralıkta bende olan randevular (Jarvis'in aldıkları ve siteden elle alınanlar): [{ ref, startMs, endMs }]
    async list(fromMs, toMs, strict = false) {
      const q = (ms) => encodeURIComponent(new Date(ms).toISOString().replace(/\.\d{3}Z$/, "+0000"));
      const res = await call(cfg, "GET", `Reservations/?userId=${session.userId}&resourceId=${cfg.resourceId}&startDateTime=${q(fromMs)}&endDateTime=${q(toMs)}`, { session });
      if (!res.ok || !Array.isArray(res.data?.reservations)) throw new BookedError(res.status === 401 ? "auth" : "network", `HTTP ${res.status}`);
      const out = [];
      for (const x of res.data.reservations) {
        if (x.userId !== undefined && String(x.userId) !== String(session.userId)) continue;
        if (x.resourceId !== undefined && String(x.resourceId) !== String(cfg.resourceId)) continue;
        const startMs = parseIso(x.startDate);
        if (Number.isNaN(startMs) || !x.referenceNumber) { if (strict) throw new BookedError("network"); continue; }
        const endMs = parseIso(x.endDate);
        if (strict && !(endMs > startMs)) throw new BookedError("network");
        out.push({ ref: x.referenceNumber, startMs, ...(endMs > startMs ? { endMs } : { endMs: startMs + DEFAULT_MINUTES * MIN, estimated: true }) });
      }
      return out.sort((a, b) => a.startMs - b.startMs);
    },
    async detail(ref) {
      const response = await call(cfg, "GET", "Reservations/" + encodeURIComponent(ref), { session });
      return response.ok ? response.data : null;
    },
    async available(slot) {
      const at = encodeURIComponent(iso(slot.date, slot.start));
      const response = await call(cfg, "GET", `Resources/${cfg.resourceId}/Availability?dateTime=${at}`, { session });
      if (!response.ok || !Array.isArray(response.data?.resources)) return null;
      const resource = response.data.resources.flat().find(r => String(r.resource?.id ?? r.resource?.resourceId) === String(cfg.resourceId));
      if (resource?.available === false) return false;
      const until = parseIso(resource?.availableUntil);
      return resource?.available === true && Number.isFinite(until) ? until >= slot.endMs : null;
    },
    async update(ref, target, detail) {
      // LibreBooking ReservationWriteWebService.Update, scope yalnızca bu seans.
      return call(cfg, "POST", "Reservations/" + encodeURIComponent(ref) + "?updateScope=this", {
        session,
        body: {
          userId: session.userId, resourceId: cfg.resourceId,
          startDateTime: iso(target.date, target.start), endDateTime: iso(target.date, target.end),
          title: detail.title ?? "", description: detail.description ?? "",
          accessories: detail.accessories.map(a => ({ accessoryId: a.id, quantityRequested: a.quantityReserved })),
          allowParticipation: detail.allowParticipation ?? false, termsAccepted: false,
          customAttributes: [], resources: [], participants: [], invitees: [], participatingGuests: [],
          invitedGuests: [], retryParameters: [], recurrenceRule: null, startReminder: null, endReminder: null,
        },
      });
    },
    async create(slot, accessoryId) {
      // Bu adresin sonunda / olmalı.
      const res = await call(cfg, "POST", "Reservations/", {
        session,
        // Site, istekte bulunmayan bir alanı okumaya kalkınca HTTP 500 veriyor (özellikle allowParticipation
        // ve termsAccepted). Bu yüzden belgelerdeki bütün alanlar, boş değerleriyle de olsa gönderilir.
        body: {
          resourceId: cfg.resourceId,
          userId: session.userId,
          startDateTime: iso(slot.date, slot.start),
          endDateTime: iso(slot.date, slot.end),
          title: "",
          description: "",
          accessories: accessoryId == null ? [] : [{ accessoryId, quantityRequested: 1 }],
          customAttributes: [],
          resources: [],
          participants: [],
          invitees: [],
          participatingGuests: [],
          invitedGuests: [],
          recurrenceRule: null,
          startReminder: null,
          endReminder: null,
          allowParticipation: false,
          retryParameters: [],
          termsAccepted: false,
        },
      });
      if (res.ok && res.data?.referenceNumber) return { ref: res.data.referenceNumber, pending: !!res.data.isPendingApproval };
      if (res.status === 401) throw new BookedError("auth");
      const errors = Array.isArray(res.data?.errors) ? res.data.errors : [];
      // JSON olmayan kısa bir cevap (HTML sayfası değilse) nedeni anlamaya yarar.
      const plainText = res.text && res.text.length <= 200 && !res.text.includes("<") ? ` (${res.text.trim()})` : "";
      throw new BookedError("rejected", String(errors[0] ?? res.data?.message ?? `HTTP ${res.status}${plainText}`).slice(0, 300));
    },
    async remove(ref) {
      const res = await call(cfg, "DELETE", `Reservations/${encodeURIComponent(ref)}`, { session });
      return res.ok;
    },
    async close() {
      try { await call(cfg, "POST", "Authentication/SignOut", { body: { userId: session.userId, sessionToken: session.token } }); } catch { /* önemli değil */ }
    },
  };
}

// Tek fitness seansının saatini değiştir. İptal veya yeni rezervasyon yedeği yok.
const MOVE_HELP = "Randevunu değiştirmedim. Tek gün ve yeni başlangıç saati yaz. Örnek: /fitness taşı salı 11:30";
const MOVE_TTL = 10 * 60;

export function moveRequest(message, cmd) {
  if (cmd) {
    if (!["fitness", "spor"].includes(cmd.command) || !/^(tasi|degistir)\b/.test(plain(cmd.args))) return null;
    return plain(cmd.args).replace(/^\w+\s*/, "");
  }
  const s = plain(message).replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(/^lutfen /, "");
  if (!/\b(?:fitness|spor salonu|randevu\w*|rezervasyon\w*)\b/.test(s)
      || !/\b(?:cek|tasi|degistir|kaydir|alir misin|al)\b/.test(s)) return null;
  const m = /^(\S+)(?: gunu| gunku| gunundeki| olan)? (?:fitness |spor salonu )?(?:randevumu|rezervasyonumu|randevusunu|rezervasyonunu) (?:saat )?(\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?)(?:['’]?(?:a|e|ya|ye))? (?:cek|tasi|degistir|kaydir|al|alir misin|ceker misin|tasir misin)$/.exec(s);
  if (m) return m[1] + " " + m[2];
  // Eksik bir taşıma isteği yeni randevu veya iptal işlemine dönüşmemeli.
  return /\b(?:fitness|spor salonu)\b/.test(s) && /\b(?:cek|tasi|degistir|kaydir)\b/.test(s) ? "" : null;
}

function validDetail(d, old, cfg, userId) {
  if (!d || String(d.referenceNumber) !== String(old.ref) || String(d.owner?.userId) !== String(userId)
      || String(d.resourceId) !== String(cfg.resourceId) || parseIso(d.startDate) !== old.startMs
      || parseIso(d.endDate) !== old.endMs || d.isRecurring !== false || d.checkInDate) return false;
  // Grup, ek kaynak, özel alan ve hatırlatıcı bilgilerini bir güncellemeyle kaybetme.
  if (d.startReminder || d.endReminder || ["participants", "invitees", "customAttributes", "attachments", "invitedGuests", "participatingGuests"]
    .some(k => Object.keys(d[k] ?? {}).length)) return false;
  return Object.values(d.resources ?? {}).every(r => String(r.id) === String(cfg.resourceId))
    && Array.isArray(d.accessories) && d.accessories.length > 0
    && d.accessories.every(a => Number(a.id) > 0 && Number(a.quantityReserved) > 0);
}

async function prepareMove(args, ctx, session) {
  const m = /^(\S+) (\d{1,2}[:.]\d{2})(?:\s*[-–]\s*(\d{1,2}[:.]\d{2}))?$/.exec(args);
  const day = m && fitnessDay(m[1], ctx.now);
  if (day == null || day < trToMs(...dateKey(ctx.now).split("-").map(Number)) || day > ctx.now + WINDOW_DAYS * DAY) return MOVE_HELP;
  const rows = (await session.list(day, day + DAY, true)).filter(x => x.startMs > ctx.now && x.startMs < day + DAY && x.startMs >= day);
  if (rows.length !== 1) return rows.length ? "O gün birden fazla fitness randevusu var. Değişiklik yapmadım." : "O gün için yaklaşan fitness randevusu bulamadım. /fitness ile kontrol et.";
  const old = rows[0];
  const duration = (old.endMs - old.startMs) / MIN;
  const start = toMin(m[2].replace(".", ":"));
  const range = parseRange(m[2] + "-" + (m[3] ?? hm(start + duration)));
  if (!range || range.end === "24:00") return MOVE_HELP;
  const target = slotFor(dateKey(day), range);
  if (target.startMs <= ctx.now) return "Yeni saat geçmişte kaldı. Randevunu değiştirmedim.";
  if (old.startMs === target.startMs && old.endMs === target.endMs) return "Randevun zaten bu saatte. Değişiklik yapmadım.";
  const detail = await session.detail(old.ref);
  if (!validDetail(detail, old, ctx.booked, session.userId)) return "Mevcut randevunun ayrıntılarını güvenle koruyamıyorum. Değişikliği siteden yapmalısın.";
  const free = await session.available(target).catch(() => null);
  const info = free === true ? "Salon takviminde bu aralık açık görünüyor. Kesin kontenjanı site belirler."
    : free === false ? "Salon takviminde doluluk görünüyor. Kişi kontenjanını ancak site kesinleştirebilir."
      : "Kontenjanı önceden doğrulayamadım. Site saat değişikliğini reddedebilir.";
  const move = { old, target, expires: ctx.now + MOVE_TTL * 1000 };
  const prompt = "🏋️ <b>" + slotLabel(slotAt(old.startMs, old.endMs)) + " → " + range.start + "–" + range.end + "</b>\n"
    + info + "\nSadece bu seansı güncellemeyi deneyeceğim. İptal etmeyeceğim. Onaylıyorsan evet, vazgeçtiysen hayır yaz.";
  return { move, prompt };
}

export async function previewMove(args, ctx, pendingKey) {
  let session;
  try {
    let preview = args ? "Fitness bağlantısı kurulmamış." : MOVE_HELP;
    if (args && ctx.booked) {
      session = await openSession(ctx.booked);
      preview = await prepareMove(args, ctx, session);
    }
    if (typeof preview === "string") {
      await ctx.kv.delete(pendingKey);
      return preview;
    }
    await ctx.kv.put(pendingKey, JSON.stringify({ move: preview.move }), { expirationTtl: MOVE_TTL });
    return preview.prompt;
  } catch {
    await ctx.kv.delete(pendingKey).catch(() => {});
    return "Randevu ayrıntılarını kontrol edemedim. Değişiklik yapmadım. /fitness ile kontrol et.";
  } finally {
    await session?.close();
  }
}

export async function confirmMove(move, ctx) {
  const { old, target, expires } = move;
  if (!ctx.booked || ctx.now >= expires || Math.min(old.startMs, target.startMs) <= ctx.now) return "Onay süresi veya seans saati geçti. Değişiklik yapmadım.";
  let session, submitted = false;
  const result = (status, text) => {
    ctx.record?.("move", status, target.startMs);
    return text;
  };
  const unknown = "⚠️ Saat değişikliğini doğrulayamadım. Yeniden denemeden önce /fitness ile kontrol et.";
  try {
    session = await openSession(ctx.booked);
    const day = trToMs(...target.date.split("-").map(Number));
    const rows = (await session.list(day, day + DAY, true)).filter(x => x.startMs > ctx.now && dateKey(x.startMs) === target.date);
    const detail = await session.detail(old.ref);
    if (rows.length !== 1 || String(rows[0].ref) !== String(old.ref)
        || !validDetail(detail, old, ctx.booked, session.userId)) {
      return result("rejected", "Randevu değişmiş veya doğrulanamadı. Güncelleme göndermedim. /fitness ile kontrol et.");
    }
    const state = await loadState(ctx.kv, true);
    submitted = true;
    const response = await session.update(old.ref, target, detail).catch(() => null);
    // Yanıt kaybolsa dahi ikinci bir yazma gönderme. Listeyi yeniden oku.
    if (!await syncSite(ctx, state, session, { strict: true })) return result("unknown", unknown);
    const today = state.site.list.filter(x => dateKey(x.startMs) === target.date);
    const ref = response?.data?.referenceNumber ?? old.ref;
    const moved = today.length === 1 && String(today[0].ref) === String(ref)
      && today[0].startMs === target.startMs && today[0].endMs === target.endMs;
    if (!moved) {
      const unchanged = today.some(x => String(x.ref) === String(old.ref) && x.startMs === old.startMs && x.endMs === old.endMs);
      if (unchanged) return result("failed", "⚠️ Saat değişmedi. Mevcut randevun hâlâ " + slotLabel(slotAt(old.startMs, old.endMs)) + " olarak görünüyor.");
      return result("unknown", unknown);
    }
    const previous = slotAt(old.startMs, old.endMs);
    // Yalnız taşınan günü atla. Haftalık kuralı koru, eski saati yeniden alma.
    state.slots[previous.key] = { skip: true };
    state.rules = state.rules.filter(r => !r.date || slotFor(r.date, r).key !== previous.key);
    state.slots[target.key] = { ref: today[0].ref };
    delete state.lastCancel;
    await saveState(ctx.kv, state);
    if (!response?.ok || !response.data?.referenceNumber || typeof response.data.isPendingApproval !== "boolean") return result("unknown", unknown);
    if (response.data.isPendingApproval) return result("pending", "⏳ " + slotLabel(target) + " için site onayı bekleniyor.");
    return result("ok", "✅ Fitness randevun güncellendi. " + slotLabel(target));
  } catch {
    return result("unknown", submitted ? unknown : "Randevuyu kontrol edemedim. Güncelleme göndermedim.");
  } finally {
    await session?.close();
  }
}

function reason(err) {
  if (err?.kind === "auth") return "Siteye giriş yapamadım. Şifren değiştiyse GitHub'daki kaydı güncellemek gerekiyor.";
  if (err?.kind === "network") return "Siteye ulaşamadım.";
  if (err?.kind === "rejected") return `Sitenin cevabı: ${esc(err.detail)}`;
  if (err?.kind === "accessory") return "Sitede kişi sayısı alanını (fitness number) bulamadım.";
  return "Beklenmeyen bir sorun çıktı.";
}

function markFailed(state, slot, err, nowMs) {
  const fails = (state.slots[slot.key]?.fails ?? 0) + 1;
  // Şifre yanlışsa sık denemek hesabı kilitleyebilir: doğrudan uzun aralığa geç.
  const wait = err?.kind === "auth" || fails > FAST_TRIES ? RETRY_SLOW : RETRY_FAST;
  state.slots[slot.key] = { fails, next: nowMs + wait };
  return fails;
}

// Zamanı gelen randevuları alır, durumu günceller. Dönen liste: { slot, ok, pending?, text?, first? }
// sync: true ise aynı oturumda sitedeki randevular da okunur (ikinci kez giriş yapılmasın).
export async function bookDue(ctx, state, { sync = false, rules = state.rules, onList } = {}) {
  const due = dueSlots({ ...state, rules }, ctx.now);
  if (!due.length) return [];
  const failAll = (err) => {
    // Siteye şu an girilemiyorsa bu turda okumak için yeniden denenmez (yanlış şifrede hesap kilitlenmesin)
    state.syncNext = Math.max(state.syncNext ?? 0, ctx.now + (err?.kind === "auth" ? RETRY_SLOW : SYNC_RETRY));
    return due.map((slot) => ({ slot, ok: false, text: reason(err), first: markFailed(state, slot, err, ctx.now) === 1 }));
  };
  let session;
  try {
    session = await openSession(ctx.booked);
  } catch (err) {
    return failAll(err);
  }
  const results = [];
  try {
    // Önce bende ne var ona bakılır; okunamazsa aynı saate ikinci randevu almamak için hiç alınmaz.
    let mine;
    try {
      // İlk seansın öncesinde başlayıp içine taşan randevular da sorguya girmeli.
      const midnight = trToMs(...due[0].date.split("-").map(Number));
      mine = await session.list(midnight, Math.max(...due.map(s => s.endMs)));
    } catch (err) {
      return failAll(err);
    }
    let accessoryChecked = false;
    for (const slot of due) {
      const same = mine.find(x => x.startMs === slot.startMs && x.endMs === slot.endMs);
      if (same) {
        state.slots[slot.key] = { ref: same.ref };
        siteAdd(state, same.ref, slot);
        results.push({ slot, ok: true, existing: true });
        continue;
      }
      const overlap = mine.find(x => x.startMs < slot.endMs && x.endMs > slot.startMs);
      if (overlap) {
        const other = slotAt(overlap.startMs, overlap.endMs);
        state.slots[slot.key] = { skip: true, conflict: true };
        results.push({ slot, ok: false, conflict: true, first: true,
          text: `Mevcut seansla çakışıyor (${other.start}–${other.end}). Mevcut randevuyu korudum. Çakışmayı giderince /fitness dene yazabilirsin.` });
        continue;
      }
      if (state.accessoryId == null && !accessoryChecked) {
        accessoryChecked = true;
        state.accessoryId = await session.accessoryId().catch(() => null);
      }
      try {
        // Kişi sayısı bildirilmeden randevu alınmaz: elle yapılanla aynı olsun.
        if (state.accessoryId == null) throw new BookedError("accessory");
        const made = await session.create(slot, state.accessoryId);
        state.slots[slot.key] = { ref: made.ref };
        mine.push({ ref: made.ref, startMs: slot.startMs, endMs: slot.endMs });
        siteAdd(state, made.ref, slot);
        results.push({ slot, ok: true, pending: made.pending });
      } catch (err) {
        results.push({ slot, ok: false, uncertain: err?.kind === "network", text: reason(err), first: markFailed(state, slot, err, ctx.now) === 1 });
      }
    }
    if (sync) await syncSite(ctx, state, session, { onList });
  } finally {
    await session.close();
  }
  return results;
}

// Sitedeki randevuları okur: Jarvis'in aldıkları ve siteden elle alınanlar. Jarvis'in aldığı bir randevu sitede artık
// yoksa (siteden iptal edilmiş) o gün atlanır, yeniden alınmaz. Okunamazsa eski liste kalır. Okunduysa true.
// open: açık bir oturum verildiyse o kullanılır (kapatmak verenin işi).
export async function syncSite(ctx, state, open = null, { strict = false, onList } = {}) {
  let session = open;
  try {
    session ??= await openSession(ctx.booked);
    const list = await session.list(ctx.now, ctx.now + (WINDOW_DAYS + 1) * DAY, strict);
    const refs = new Set(list.map((x) => String(x.ref)));
    for (const [key, s] of Object.entries(state.slots)) {
      const at = keyStart(key);
      if (s.ref && !refs.has(String(s.ref)) && at > ctx.now && at <= ctx.now + WINDOW_DAYS * DAY) state.slots[key] = { skip: true, gone: true };
    }
    state.site = { at: ctx.now, list };
    state.syncNext = ctx.now + SYNC_EVERY;
    // Öneri hatası başarılı bir eşitlemenin sonucunu değiştirmesin.
    if (onList) await onList(list, session).catch(() => console.error("Fitness önerisi hazırlanamadı"));
    return true;
  } catch (err) {
    // Şifre yanlışsa sık denemek hesabı kilitleyebilir
    state.syncNext = ctx.now + (err?.kind === "auth" ? RETRY_SLOW : SYNC_RETRY);
    return false;
  } finally {
    if (session && !open) await session.close();
  }
}

function resultLines(results) {
  return results.map((r) => {
    if (r.cached) return `📋 <b>${esc(slotLabel(r.slot))}</b> kayıtlarımda zaten sende görünüyor. Güncel durum için /fitness yaz.`;
    if (r.ok && r.existing) return `✅ <b>${esc(slotLabel(r.slot))}</b> zaten sende`;
    if (r.ok) return `✅ <b>${esc(slotLabel(r.slot))}</b> alındı${r.pending ? " (onay bekliyor)" : ""}`;
    return `⚠️ <b>${esc(slotLabel(r.slot))}</b> alınamadı. ${r.text}`;
  });
}

function reportBookings(ctx, results, kind) {
  for (const r of results) {
    const status = r.conflict ? "conflict" : r.uncertain ? "unknown" : !r.ok ? "failed" : r.pending ? "pending"
      : r.cached ? "cached" : r.existing ? "existing" : "ok";
    ctx.record?.(kind, status, r.slot.startMs);
  }
}

// Zamanlayıcıdan çağrılır: açılan randevuları alır, sonucu haber verir.
export async function runFitness(ctx) {
  return withJournal(ctx, scheduledFitness);
}

async function scheduledFitness(ctx) {
  if (!ctx.booked) return [];
  const state = await loadState(ctx.kv, true);
  const pruned = prune(state, ctx.now);
  // Sitedeki randevular saatte bir okunur (siteden elle alınanlar Jarvis'in her yerinde görünsün): randevu alınıyorsa
  // aynı oturumda, alınmıyorsa ayrıca. Dakikası 10'un katı olan turlarda okunmaz: o turlarda durak taraması alt istek harcıyor.
  const sync = state.syncNext <= ctx.now && trParts(ctx.now).mm % 10 !== 0;
  let advice;
  const onList = async (list, session) => { advice = await fitnessAdvice(ctx, list, session, true); };
  const results = await bookDue(ctx, state, { sync, onList });
  reportBookings(ctx, results, "auto");
  if (sync && state.syncNext <= ctx.now) await syncSite(ctx, state, null, { onList });
  if (pruned || results.length || sync) await saveState(ctx.kv, state);
  // Aynı randevu için başarısızlık yalnızca ilk seferde bildirilir; sonraki denemeler sessizdir.
  const news = results.filter((r) => (r.ok ? !r.existing : r.first));
  if (news.length) {
    const failed = news.some((r) => !r.ok && !r.conflict);
    await ctx.send(`🏋️ <b>Fitness</b>\n${resultLines(news).join("\n")}${failed ? "\n\nAralıklarla yeniden deneyeceğim. Vazgeçmek için: <code>/fitness iptal gün</code>" : ""}`);
  }
  await sendAdvice(ctx, advice).catch(() => console.error("Fitness önerisi iletilemedi"));
  return results;
}

// warn: site okunamadıysa listenin altına yazılan not
function listText(state, nowMs, warn = "") {
  const booked = fitnessBookings(state, nowMs);
  if (!state.rules.length && !booked.length) return warn ? `${USAGE}\n\n${warn}` : USAGE;
  const lines = [state.rules.length ? "🏋️ <b>Fitness istekleri</b>" : "🏋️ <b>Fitness</b>"];
  state.rules.forEach((r, i) => lines.push(`${i + 1}. ${r.date ? "" : "Her "}${esc(ruleLabel(r))}`));
  // Alınmış randevular (siteden elle alınanlar dahil) ve isteklerin henüz alınmamış günleri, zaman sırasıyla
  const rows = booked.map((b) => ({ at: b.startMs, text: `✅ ${esc(slotLabel(b))}${b.manual ? " (siteden aldın)" : ""}` }));
  const shown = new Set(booked.map((b) => String(b.ref)));
  for (const slot of wantedSlots(state.rules, nowMs)) {
    const s = state.slots[slot.key];
    if (s?.ref) {
      if (!shown.has(String(s.ref))) rows.push({ at: slot.startMs, text: `✅ ${esc(slotLabel(slot))}` });
      continue;
    }
    const mark = s?.skip ? "🚫" : s?.fails ? "⚠️" : "⏳";
    const note = s?.conflict ? " (çakışma, beklemede)" : s?.gone ? " (sitede iptal edilmiş, yeniden almıyorum)" : s?.skip ? " (atlanacak)" : s?.fails ? " (alınamadı, yeniden denenecek)" : " (alınıyor)";
    rows.push({ at: slot.startMs, text: `${mark} ${esc(slotLabel(slot))}${note}` });
  }
  if (rows.length) lines.push("", "<b>Önümüzdeki 2 hafta</b>", ...rows.sort((a, b) => a.at - b.at).map((r) => r.text));
  if (warn) lines.push("", warn);
  if (state.rules.length) lines.push("", "Kaldırmak için: <code>/fitness sil 1</code>", "Bir günü atlamak için: <code>/fitness iptal 17.11</code>");
  else lines.push("", "İptal için: <code>/fitness iptal 17.11</code>", "Her hafta benim almamı istersen: <code>/fitness salı 13:00-14:30</code>");
  return lines.join("\n");
}

// "/fitness" komutu
export async function cmdFitness(args, ctx) {
  return withJournal(ctx, async tracked => {
    try {
      return await fitnessCommand(args, tracked);
    } catch (err) {
      tracked.record("fitness", "unknown");
      throw err;
    }
  });
}

async function fitnessCommand(args, ctx) {
  if (!ctx.booked) return "Fitness randevusu henüz kurulmamış. GitHub'da <code>BOOKED_USERNAME</code> ve <code>BOOKED_PASSWORD</code> kayıtlarını ekleyip <b>Botu kur</b> iş akışını bir kez çalıştırmak gerekiyor.";
  if (!Array.isArray(args) && plain(args) === "oneri") {
    let session;
    try {
      session = await openSession(ctx.booked);
      const list = await session.list(ctx.now, ctx.now + 7 * DAY, true);
      return (await fitnessAdvice(ctx, list, session)).text;
    } catch {
      return "Fitness randevularını güvenle kontrol edemedim. Daha sonra /fitness öneri ile tekrar dene.";
    } finally {
      await session?.close();
    }
  }
  // Çok günlük istek tek KV kaydı ve tek site oturumu kullanır.
  const batch = Array.isArray(args) ? args.map(a => parseFitness(a, ctx.now)) : null;
  if (batch && (!batch.length || batch.some(c => c.action !== "add"))) return "Gün ve saatleri tekrar belirtir misin? Randevu işlemi yapılmadı.";
  const cmd = batch ? batch[0] : parseFitness(args, ctx.now);
  if (cmd.error === "past") return "Bu zaman geçmişte kalıyor. İleri bir gün ve saat yazar mısın?";
  if (cmd.error || cmd.action === "help") return USAGE;

  const state = await loadState(ctx.kv, true);
  prune(state, ctx.now);

  if (cmd.action === "list") {
    // Liste her istendiğinde site yeniden okunur: siteden az önce alınan randevu da görünsün
    const ok = await syncSite(ctx, state);
    await saveState(ctx.kv, state);
    return listText(state, ctx.now, ok ? "" : "⚠️ Siteye şu an ulaşamadım; sitedeki randevuların burada eksik olabilir.");
  }

  if (cmd.action === "remove") {
    if (cmd.n > state.rules.length) return state.rules.length ? `1 ile ${state.rules.length} arasında bir numara yaz. Liste için: /fitness` : "Kaldırılacak istek yok.";
    const [gone] = state.rules.splice(cmd.n - 1, 1);
    await saveState(ctx.kv, state);
    ctx.record?.("rule", "ok");
    return `🗑 Kaldırıldı: ${gone.date ? "" : "Her "}<b>${esc(ruleLabel(gone))}</b>\nAlınmış randevular duruyor. Birini iptal etmek için: <code>/fitness iptal 17.11</code>`;
  }

  if (cmd.action === "cancel") {
    const dates = cmd.dates ?? [cmd.date];
    if (dates.some(d => d < dateKey(ctx.now))) return "Geçmiş tarih var. İptal işlemi yapılmadı.";
    const session = await openSession(ctx.booked).catch(() => null);
    const lines = [];
    try {
      for (const date of dates) lines.push(...await cancelDay(state, date, ctx.now, session, ctx.record));
      state.lastCancel = { at: ctx.now, result: lines.join("\n") };
      await saveState(ctx.kv, state);
    } finally {
      await session?.close();
    }
    return lines.join("\n");
  }

  delete state.lastCancel;
  const retry = cmd.action === "retry";
  const rules = retry ? state.rules : (batch ?? [cmd]).map(c => c.rule);
  if (retry) {
    for (const [key, s] of Object.entries(state.slots)) {
      if (s.conflict) delete state.slots[key];
      else if (s.fails) s.next = 0;
    }
  } else {
    for (const rule of rules) {
      const same = r => r.start === rule.start && r.end === rule.end && r.date === rule.date && r.wd === rule.wd;
      if (!state.rules.some(same)) state.rules.push(rule);
    }
    if (state.rules.length > MAX_RULES) return `En fazla ${MAX_RULES} istek olabilir. Önce /fitness ile bakıp birkaçını kaldır.`;
    sortRules(state.rules);
    for (const slot of wantedSlots(rules, ctx.now, 366)) if (state.slots[slot.key]?.skip) delete state.slots[slot.key];
  }

  const results = await bookDue(ctx, state, { rules });
  await saveState(ctx.kv, state);
  const head = retry || batch ? "🏋️ <b>Fitness</b>" : `🏋️ ${cmd.rule.date ? "" : "Her "}<b>${esc(ruleLabel(cmd.rule))}</b> için randevu alacağım.`;
  if (!retry) {
    const handled = new Set(results.map(r => r.slot.key));
    for (const slot of wantedSlots(rules, ctx.now)) {
      if (handled.has(slot.key)) continue;
      const saved = state.slots[slot.key];
      if (saved?.ref) results.push({ slot, ok: true, cached: true });
      else if (saved?.fails) results.push({ slot, ok: false, text: "Önceki deneme başarısız. Şimdi tekrar denemek için /fitness dene yaz." });
    }
  }
  reportBookings(ctx, results, "book");
  if (!results.length) {
    if (!retry) ctx.record?.("book", "queued");
    return `${head}\n${retry ? "Şu an alınacak randevu yok." : "Randevular en fazla 2 hafta öncesinden açılıyor; açılınca alıp haber veririm."}`;
  }
  const tail = [];
  if (results.some((r) => !r.ok && !r.conflict)) tail.push("Alınamayanları aralıklarla yeniden deneyeceğim.");
  if (!retry && rules.some(r => !r.date)) tail.push("Sonraki haftalar açıldıkça kendiliğinden alınır.");
  return [head, "", ...resultLines(results), ...(tail.length ? ["", ...tail] : [])].join("\n");
}
