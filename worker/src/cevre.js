// Çevrem (/cevre): kişiler, onlara verilen sözler, doğum günleri ve son konuşmalar. Tek KV anahtarı, yedekte "cevre".
// Gizlilik: kişi adı ve notu hiçbir yerde loglanmaz (hata metinleri sabittir: JSON hatası içerikten parça taşır), yapay
// zekâya gönderilmez, hatırlatma mesajı sohbet geçmişine yazılmaz. Cümleler modelsiz tanınır; planlayıcı istemi büyümez.
import { PENDING_KEY, WEEKDAYS, dateKey, esc, isQuiet, parseDay, pastDay, plain, stems, trParts, trToMs } from "./logic.js";

export const CEVRE_KEY = "cevre";   // { next, kisiler: [{ id, ad, dogum?: "AA-GG", sozler: [{ id, metin, gun? }], konusma: [{ gun, metin }] }] }
export const MARK_PREFIX = "cevre:tur:";   // + gün:sabah|aksam, o tur bitti
export const MAX_PEOPLE = 200, MAX_PROMISES = 100, MAX_TALKS = 5, MAX_NAME = 40, MAX_NOTE = 200;
const DAY = 24 * 3600 * 1000;
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const MORNING = 9, EVENING = 18, LAST_HOUR = 22;
const ASK_TTL = 10 * 60;
const SHOW = 40;   // bir mesajda en fazla satır (Telegram 4096 sınırı)
export const READ_FAIL = "Kişi kaydını şu an okuyamadım; hiçbir şeyi değiştirmedim. Biraz sonra yeniden dener misin?";

export const CEVRE_HELP = [
  "🤝 <b>Çevrem</b>: kişiler, sözlerin, doğum günleri ve son konuşmalar",
  "<code>/cevre</code> — kişiler · <code>/cevre Ahmet</code> — bir kişinin kaydı",
  "<code>/cevre soz Ahmet | kitabı götüreceğim | cuma</code> — söz (gün yazmazsan hatırlatmam)",
  "<code>/cevre dogum Ahmet | 3 Mart</code> — doğum günü",
  "<code>/cevre konusma Ahmet | staj | dün</code> — ne konuştunuz (gün yazmazsan bugün)",
  "<code>/cevre sozler</code> — açık sözler · <code>/cevre dogumlar</code> — doğum günleri · <code>/cevre son Ahmet</code> — son konuşma",
  "<code>/cevre tamam 3</code> — sözü tuttun · <code>/cevre sil 3</code> — sözü sil · <code>/cevre sil Ahmet</code> — kişiyi sil",
  "Cümleyle de olur: \"Ahmet'e cuma kitabı götüreceğim dedim\", \"Ayşe'yle dün tatili konuştuk\", \"Ahmet'in doğum günü 3 Mart\"; kaydetmeden önce sorarım.",
].join("\n");

const clean = (s) => String(s ?? "").normalize("NFC").replace(/[’‘`´]/g, "'").replace(/\s+/g, " ").trim();
const two = (n) => String(n).padStart(2, "0");
const isoMs = (key) => { const [y, m, d] = key.split("-").map(Number); return trToMs(y, m, d); };
const realDay = (key) => typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(isoMs(key)) === key;
const realBirthday = (key) => typeof key === "string" && /^\d{2}-\d{2}$/.test(key) && realDay(`2024-${key}`);   // artık yıl: 29 Şubat da geçerli
const line = (s, max) => typeof s === "string" && s.trim() !== "" && Array.from(s).length <= max && !/[\n|]/.test(s);

// Kaydın tek biçim kuralı: okuma da yedekten geri yükleme de bunu kullanır.
export function validCevre(s) {
  if (!s || typeof s !== "object" || !Array.isArray(s.kisiler) || !Number.isInteger(s.next) || s.next < 1 || s.kisiler.length > MAX_PEOPLE) return false;
  const ids = [], id = (n) => { ids.push(n); return Number.isInteger(n) && n > 0 && n < s.next; };
  const ok = (k) => k && id(k.id) && line(k.ad, MAX_NAME) && (k.dogum == null || realBirthday(k.dogum))
    && Array.isArray(k.sozler) && k.sozler.every((x) => x && id(x.id) && line(x.metin, MAX_NOTE) && (x.gun == null || realDay(x.gun)))
    && Array.isArray(k.konusma) && k.konusma.length <= MAX_TALKS && k.konusma.every((x) => x && realDay(x.gun) && line(x.metin, MAX_NOTE));
  return s.kisiler.every(ok) && new Set(ids).size === ids.length && s.kisiler.reduce((n, k) => n + k.sozler.length, 0) <= MAX_PROMISES;
}

// Okunamayan ya da bozuk kayıt hata verir: boş sanılıp üstüne yazılmasın.
export async function loadCevre(kv) {
  const raw = await kv.get(CEVRE_KEY);
  if (raw == null) return { next: 1, kisiler: [] };
  let s = null;
  try { s = JSON.parse(raw); } catch { /* aşağıda sabit metinli hata */ }
  if (!validCevre(s)) throw new Error("kişi kaydı bozuk");
  return s;
}
const save = (kv, s) => kv.put(CEVRE_KEY, JSON.stringify(s));

// ---------- Günler ----------

const daysTo = (key, nowMs) => Math.round((isoMs(key) - isoMs(dateKey(nowMs))) / DAY);

function dayText(key, nowMs) {
  const left = daysTo(key, nowMs), p = trParts(isoMs(key));
  if (left === 0) return "bugün";
  if (left === 1) return "yarın";
  if (left === -1) return "dün";
  return `${WEEKDAYS[p.wd]} ${two(p.d)}.${two(p.m)}${p.y === trParts(nowMs).y ? "" : `.${p.y}`}`;
}

// Doğum gününün bugün ya da sonraki ilk günü; 29 Şubat artık olmayan yılda 28 Şubat'tır
function nextBirthday(mmdd, nowMs) {
  const inYear = (y) => (realDay(`${y}-${mmdd}`) ? `${y}-${mmdd}` : `${y}-02-28`);
  const { y } = trParts(nowMs), key = inYear(y);
  return key >= dateKey(nowMs) ? key : inYear(y + 1);
}
const birthdayText = (mmdd) => `${Number(mmdd.slice(3))} ${MONTHS[Number(mmdd.slice(0, 2)) - 1]}`;

// "3 mart", "3 mart 2001", "3 martta" -> { m, d, y? }
function monthDay(words) {
  if (!/^\d{1,2}$/.test(words[0] ?? "")) return null;
  const names = MONTHS.map(plain);
  const month = stems((words[1] ?? "").split("'")[0]).map((w) => names.indexOf(w)).find((i) => i >= 0);
  if (month === undefined) return null;
  const y = /^\d{4}(?!\d)/.exec(words[2] ?? "")?.[0];
  return { m: month + 1, d: Number(words[0]), ...(y ? { y: Number(y) } : {}), size: y ? 3 : 2 };
}

// words'ün başındaki gün ifadesi -> { key, size } ya da null. past: konuşma günü (geçmiş), yoksa söz günü (gelecek)
function dayAt(words, nowMs, past) {
  const today = isoMs(dateKey(nowMs)), w = words[0] ?? "", base = w.split("'")[0];
  const found = (ms, size) => {
    if (ms == null || (past ? ms > today || ms < today - 366 * DAY : ms < today || ms > today + 366 * DAY)) return null;
    while (/^(?:gunu|gunune|kadar)$/.test(words[size] ?? "")) size += 1;
    return { key: dateKey(ms), size };
  };
  const date = monthDay(words);
  if (date) {
    const p = trParts(nowMs), at = (y) => { const key = `${y}-${two(date.m)}-${two(date.d)}`; return realDay(key) ? isoMs(key) : null; };
    let ms = at(date.y ?? p.y);
    if (!date.y && ms != null && (past ? ms > today : ms < today)) ms = at(p.y + (past ? -1 : 1));
    return found(ms, date.size);
  }
  const weekday = (x) => stems(String(x ?? "").split("'")[0]).find((st) => WEEKDAYS.some((d) => plain(d) === st));
  if (past) {
    if (/^(?:az|demin|bu)$/.test(w) && /^(?:once|sabah|aksam|gun)$/.test(words[1] ?? "")) return found(today, 2);
    if (w === "gecen" && weekday(words[1])) return found(pastDay(weekday(words[1]), today - DAY), 2);
    if (w === "demin") return found(today, 1);
  } else {
    if (w === "bu" && /^(?:aksam|gece)$/.test(words[1] ?? "")) return found(today, 2);
    if (/^(?:haftaya|gelecek|onumuzdeki)$/.test(w)) {
      const monday = today + (((8 - trParts(nowMs).wd) % 7) || 7) * DAY, skip = words[1] === "hafta" ? 2 : 1, wd = weekday(words[skip]);
      if (wd) return found(monday + ((WEEKDAYS.findIndex((d) => plain(d) === wd) + 6) % 7) * DAY, skip + 1);
      return w === "haftaya" ? found(today + 7 * DAY, 1) : null;
    }
    if (w === "hafta" && /^sonu/.test(words[1] ?? "")) return found(parseDay("cumartesi", nowMs), 2);
  }
  const named = weekday(w) ?? stems(base).find((st) => /^(?:bugun|yarin|dun)$/.test(st)) ?? (/^\d{1,2}[./]\d{1,2}(?:[./]\d{4})?$|^\d{4}-\d{2}-\d{2}$/.test(base) ? base : null);
  if (!named) return null;
  let ms = past ? pastDay(named, nowMs) : parseDay(named, nowMs);
  // Yılsız tarih gelecekteki ilk gündür ("30 Aralık'ta 05.02")
  if (!past && ms != null && ms < today && /^\d{1,2}[./]\d{1,2}$/.test(named)) ms = parseDay(`${named.replace("/", ".")}.${trParts(nowMs).y + 1}`, nowMs);
  return found(ms, 1);
}

// Komutta yazılan günün tamamı bir gün ifadesi olmalı
function wholeDay(text, nowMs, past) {
  const words = plain(text).split(" "), hit = dayAt(words, nowMs, past);
  return hit && hit.size === words.length ? hit.key : null;
}
function birthdayOf(text, nowMs) {
  const words = plain(text).replace(/[,.!]+$/, "").split(" "), named = monthDay(words);
  let key = named && named.size === words.length ? `${two(named.m)}-${two(named.d)}` : null;
  const dotted = /^(\d{1,2})[./](\d{1,2})(?:[./]\d{4})?(?:'\S*)?$/.exec(words.join(" "));
  if (dotted) key = `${two(dotted[2])}-${two(dotted[1])}`;
  if (/^(?:bugun|yarin)$/.test(words.join(" "))) key = dateKey(parseDay(words[0], nowMs)).slice(5);
  return realBirthday(key) ? key : null;
}

// ---------- Kişi adı ----------

// Eki kesme işaretsiz yazılınca "koraya" Koray'a, "ayşeye" Ayşe'ye demektir: y ve n ile biten yaygın adlar
const YN_NAMES = new Set(`koray tugay eray olcay nuray gulay ilkay altay tuncay gunay senay umay akay aktay balkay berkay birkay ergunay gokay
hasan kaan can cihan ceren eren baran beren ozan orhan burhan erkan serkan furkan volkan gurkan hakan okan sinan selin yasin emin metin aydin
nurhan ayhan ilhan erhan gokhan batuhan oguzhan emirhan kagan dogan aslan arslan turan kenan adnan osman suleyman numan ramazan irfan burcin
evren devran ekin engin ergin cetin tekin nilgun nurten gulsen sukran canan handan neslihan perihan aylin pelin ezgin deren
derin defin duran boran tarkan atakan alican mertcan ayten birsen nermin yasemin nesrin sezen suzan huseyin muhsin sahin`.split(/\s+/));
const TITLES = "abla|abi|agabey|hoca|teyze|amca|dayi|hala|yenge|bey|hanim|dede|nine|usta|kaptan";
// Kişi olmayan sık kelimeler: soru sorulmaz, mesaj sohbete gider
const NOT_PERSON = new Set(`ben bana ban sen sana san o on ona biz bize siz size onlar bun buna sun suna kendi kendim kendin herkes kimse kim kimi hepsi biri ev okul ders is sinav yurt
kutuphane toplanti spor fitness market durak sehir sinema kampus staj proje odev kurs hastane doktor eczane banka kargo berber kuafor tatil gezi mac film konser
yemek kahvalti aksam sabah ogle gece hafta ay yil gun saat zaman artik sonra once bir su bu ne neye buraya bura ora sura burasi disari iceri ileri geri asagi yukari
seninle benim senin onun bizim sizin bunun kimin telefon mesaj mail arkadas arkadaslar insanlar istanbul ankara izmir kayseri antalya jarvis turkiye
sey boyle soyle oyle kolay guzel oncelik sira hedef plan is yer`.split(/\s+/));
const SUFFIX = { e: /^[yn]?[ae]$/, le: /^y?l[ae]$/, in: /^n?[iu]n$/ };

// "ahmete" + "e" -> { ad: "ahmet", sure: false }. sure: kesme işareti ya da kayıtlı bir kişi
function bareName(word, kind, known) {
  const p = plain(word), cut = word.indexOf("'");
  if (/\d/.test(p)) return null;
  if (cut >= 2) return SUFFIX[kind].test(p.slice(cut + 1)) && !NOT_PERSON.has(p.slice(0, cut)) ? { ad: word.slice(0, cut), sure: true } : null;
  const one = known.map((ad) => plain(ad).split(" ").at(-1)).filter((ad) => p.startsWith(ad) && SUFFIX[kind].test(p.slice(ad.length))).sort((a, b) => b.length - a.length)[0];
  if (one) return { ad: word.slice(0, one.length), sure: true };
  const vowel = { e: /^(.+[aeiou])y[ae]$/, le: /^(.+[aeiou])yl[ae]$/, in: /^(.+[aeiou])n[iu]n$/ }[kind].exec(p)?.[1];
  let base = vowel;
  if (vowel && YN_NAMES.has(vowel + (kind === "in" ? "n" : "y"))) base = p.slice(0, vowel.length + 1);
  base ??= { e: /^(.+[^aeiou])[ae]$/, le: /^(.+[^aeiou])l[ae]$/, in: /^(.+[^aeiou])[iu]n$/ }[kind].exec(p)?.[1];
  if (!base || base.length < 2 || NOT_PERSON.has(base) || NOT_PERSON.has(p)) return null;
  return { ad: word.slice(0, base.length), sure: false };
}

const capital = (w) => /^\p{Lu}/u.test(w);
const nice = (name) => name.split(" ").map((w) => w.charAt(0).toLocaleUpperCase("tr") + w.slice(1)).join(" ");

// Kelimeler içinde ekli kişi adını bulur -> { ad, rest } ya da null. Kesin olmayan ad yalnız cümlenin başında aranır.
function findPerson(words, kind, known) {
  const ps = words.map(plain), title = new RegExp(`^(?:${TITLES})$`);
  const at = (i) => {
    if (kind === "le" && ps[i + 1] === "ile" && !NOT_PERSON.has(ps[i]) && !/\d/.test(ps[i])) return { ad: words[i], sure: true, size: 2 };
    const hit = bareName(words[i], kind, known);
    return hit && { ...hit, size: 1 };
  };
  const hits = words.map((_, i) => at(i));
  let i = hits.findIndex((h) => h?.sure);
  if (i < 0) i = hits[0] ? 0 : hits[1] && title.test(plain(hits[1].ad)) ? 1 : -1;
  if (i < 0) return null;
  let from = i, { ad } = hits[i];
  // İki kelimelik ad: "Elif ablaya", "Ahmet Yılmaz'a"; cümle başındaki "Kitabı Ahmet'e" ad değildir
  const before = words[i - 1];
  if (before && !NOT_PERSON.has(ps[i - 1]) && (known.some((k) => plain(k) === `${ps[i - 1]} ${plain(ad)}`) || title.test(plain(ad))
    || (capital(before) && capital(ad) && !before.includes("'") && !(i === 1 && before.length > 4 && /[^aeiou][iu]$/.test(ps[0]))))) {
    from = i - 1;
    ad = `${before} ${ad}`;
  }
  return { ad: nice(ad), rest: [...words.slice(0, from), ...words.slice(i + hits[i].size)] };
}

// Gün ifadesini çıkarır -> { gun: "YYYY-AA-GG" | null, rest }
function takeDay(words, nowMs, past) {
  const ps = words.map(plain);
  for (let i = 0; i < words.length; i += 1) {
    const hit = dayAt(ps.slice(i), nowMs, past);
    if (hit) return { gun: hit.key, rest: [...words.slice(0, i), ...words.slice(i + hit.size)] };
  }
  return { gun: null, rest: words };
}

// ---------- Cümleler ----------

const PREFILTER = /(soz|dedim|demistim|soyledim|konus|gorustuk|dogum gun)/;
const QUESTION = /(?:^| )(?:ne|neyi|neler|neden|niye|nasil|kim|kime|kimle|hangi|kac|mi|mu|miyim|muyum|miydi|muydu)(?: |$)/;

// Tek cümle -> { ask: args } (sorulacak kayıt), { run: args } (doğrudan komut), { birthday: ad } ya da null
export function parseSentence(sentence, known, nowMs) {
  const asks = /\?\s*$/.test(sentence);
  const s = clean(sentence).replace(/[.!?…\s]+$/, ""), p = plain(s);
  if (!s || s.startsWith("/") || s.length > 300 || s.includes("|") || !PREFILTER.test(p) || /hatirlat/.test(p)) return null;

  if (/^(?:kime|kimlere) (?:ne |neler )?soz(?:ler)? ver(?:dim|mistim|misim)$|^(?:acik )?sozlerim(?: neler| ne)?$|^verdigim sozler(?:i)?(?: neler| goster| listele)?$/.test(p)) return { run: "sozler" };
  if (/^(?:yaklasan dogum gunleri|(?:yakinda )?kimin dogum gunu(?: var| yaklasiyor)?|dogum gunleri)(?: neler| kimin| goster)?$/.test(p)) return { run: "dogumlar" };
  const words = s.split(" ");
  let m = /^(.+?) (?:ne|neler) (?:soz|sozu) ver(?:dim|mistim)$|^(.+?) (?:ne|neler) dedim$/.exec(p);
  if (m) {
    const who = m[1] && findPerson(words.slice(0, m[1].split(" ").length), "e", known);
    return who && !who.rest.length ? { run: `sozler ${who.ad}` } : null;
  }
  m = /^(.+?) verdigim sozu (?:tuttum|yerine getirdim)$/.exec(p);
  if (m) {
    const who = findPerson(words.slice(0, m[1].split(" ").length), "e", known);
    return who && !who.rest.length ? { run: `tamam ${who.ad}` } : null;
  }

  m = /^(.+?) (?:konustuk|konustum|konusmustuk|konusuyorduk|gorustuk|gorusmustuk)$/.exec(p);
  if (m) {
    const { gun, rest } = takeDay(words.slice(0, -1), nowMs, true);
    const who = findPerson(rest, "le", known);
    if (!who) return null;
    const note = plain(who.rest.join(" "));
    if (/^(?:en son |son )?(?:ne|neler|neyi|ne zaman)$/.test(note)) return { run: `son ${who.ad}` };
    if (!note || asks || QUESTION.test(note) || !/konustu/.test(p)) return null;
    return { ask: `konusma ${who.ad} | ${who.rest.join(" ")} | ${gun ?? dateKey(nowMs)}` };
  }

  m = /^(.+?) dogum gunu(?:nu|ydu)?[,:]?(?: (.+))?$/.exec(p);
  if (m) {
    let head = words.slice(0, m[1].split(" ").length), tail = m[2] ?? "", day = "";
    if (/^(?:bugun|yarin)$/.test(plain(head[0])) && head.length > 1) { day = plain(head[0]); head = head.slice(1); }
    const who = findPerson(head, "in", known);
    if (!who || who.rest.length) return null;
    if (/^(?:ne zaman(?:di|ydi)?|hangi gun(?:du)?|kacinda(?:ydi)?)$/.test(tail)) return { birthday: who.ad };
    const wants = /(?:^|[ ,:])(?:bunu )?(?:kaydet|not al|not et|unutma)$/;
    const direct = wants.test(tail);
    tail = tail.replace(wants, "").replace(/^[,: ]+|[,: ]+$/g, "");
    const key = !asks && (day ? !tail : tail) ? birthdayOf(day || tail, nowMs) : null;
    return key ? { [direct ? "run" : "ask"]: `dogum ${who.ad} | ${birthdayText(key)}` } : null;
  }

  // Söz: "Ahmet'e cuma kitabı götüreceğim dedim", "… götüreceğime söz verdim", "Ahmet'e söz verdim, cuma kitabı götüreceğim"
  if (asks) return null;
  let body = null, promise = false;
  m = /^(.+?) (?:diye )?(?:soz(?:u)? (?:verdim|vermistim)|sozum var)$/.exec(p);
  const first = /^(\S+(?: \S+)?) soz (?:verdim|vermistim)[,:]? (.+)$/.exec(p);
  if (m) { body = words.slice(0, m[1].split(" ").length); promise = true; }
  else if (first) { const n = first[1].split(" ").length; body = [...words.slice(0, n), ...words.slice(n + 2)]; promise = true; }
  else if ((m = /^(.+?) (?:diye )?(?:dedim|demistim|soyledim)$/.exec(p))) body = words.slice(0, m[1].split(" ").length);
  if (!body || QUESTION.test(p)) return null;
  body = body.map((w) => w.replace(/[,;:"“”]+$|^["“”]+/g, "")).filter(Boolean);
  const verb = plain(body.at(-1) ?? "");
  const will = /[ae]c[ae]g(?:im|imi|ima|ime|imiz)$/.test(verb), can = /[aeiu]r[iu]m$/.test(verb), to = /m[ae]y[ae]$/.test(verb);
  if (promise ? !(will || can || to || /sozum var$/.test(p)) : !(will || can) || /m[ae]y[ae]c[ae]g/.test(verb)) return null;
  const { gun, rest } = takeDay(body, nowMs, false);
  const who = findPerson(rest, "e", known);
  if (!who || !who.rest.length) return null;
  const last = who.rest.at(-1);
  who.rest[who.rest.length - 1] = will ? last.replace(/(m)[iıae]$/i, "$1") : to && promise ? `${last.slice(0, -2)}k` : last;
  return { ask: `soz ${who.ad} | ${who.rest.join(" ")}${gun ? ` | ${gun}` : ""}` };
}

// Mesajdaki kişi cümlesi. Kayıt yalnız ucuz süzgeçten geçen mesajda okunur (tek KV get).
// Dönen: { args } (komut), { ask, alone } (sorulacak; alone: mesaj yalnız bu cümle) ya da null
export async function cevreRequest(text, ctx) {
  const all = String(text ?? "");
  if (all.length > 1500 || !PREFILTER.test(plain(all))) return null;
  const s = await loadCevre(ctx.kv).catch(() => null);
  const known = s?.kisiler.map((k) => k.ad) ?? [];
  const parts = all.split(/(?<=[.!?…])\s+|\n+/).filter((x) => x.trim());
  if (parts.length === 1) {
    const hit = parseSentence(parts[0], known, ctx.now);
    if (hit?.birthday) {   // kayıtta yoksa eski hafıza notlarına bakılsın: mesaj sohbete gider
      const who = s && match(s, hit.birthday);
      return who?.one?.dogum ? { args: `dogum ${hit.birthday}` } : null;
    }
    return hit?.run ? { args: hit.run } : hit?.ask ? { ask: hit.ask, alone: true } : null;
  }
  for (const part of parts) {
    const hit = parseSentence(part, known, ctx.now);
    if (hit?.ask) return { ask: hit.ask, alone: false };
  }
  return null;
}

// "Kaydedeyim mi?" sorusu. Bekleyen başka bir onay varsa ona dokunmaz: tek mesajda komutu gösterir, sohbet ekinde susar.
export async function askCevre(ctx, { ask, alone }) {
  const [kind] = ask.split(" "), [name, text, day] = ask.slice(kind.length + 1).split(" | ");
  const what = kind === "soz" ? `${esc(text)}${day ? ` · ${dayText(day, ctx.now)}` : ""}` : kind === "dogum" ? `doğum günü ${esc(text)}` : `${esc(text)} · ${dayText(day, ctx.now)}`;
  const icon = { soz: "🤝", dogum: "🎂", konusma: "💬" }[kind];
  if ((await ctx.kv.get(PENDING_KEY)) != null) {
    return alone ? `${icon} <b>${esc(name)}</b> · ${what}\nBaşka bir sorum cevap beklediği için bunu sormadım. Kaydetmek için: <code>/cevre ${esc(ask)}</code>` : null;
  }
  await ctx.kv.put(PENDING_KEY, JSON.stringify({ command: "cevre", args: ask, label: "Çevreme kaydet" }), { expirationTtl: ASK_TTL });
  const note = kind === "soz" ? (day ? "" : "\nGün söylemedin: kaydederim ama hatırlatmam.") : "";
  return `${icon} Bunu kaydedeyim mi?\n<b>${esc(name)}</b> · ${what}${note}\n<b>evet</b> ya da <b>hayır</b> yaz.`;
}

// ---------- Komut ----------

// Tam ad önce; yoksa ilk adı aynı olan tek kişi. Birden çoksa seçtirir.
function match(s, name) {
  const key = plain(clean(name));
  const exact = s.kisiler.find((k) => plain(k.ad) === key);
  if (exact) return { one: exact };
  const same = key ? s.kisiler.filter((k) => plain(k.ad).startsWith(`${key} `)) : [];
  return same.length > 1 ? { many: same } : { one: same[0] ?? null };
}
const which = (many) => `Birden çok kişi var: ${many.map((k) => `<b>${esc(k.ad)}</b>`).join(", ")}. Tam adını yazar mısın?`;
const unknown = (name) => `<b>${esc(name)}</b> adında kayıtlı biri yok. Liste: <code>/cevre</code>`;

const promiseLine = (k, x, nowMs, withName = true) => `#${x.id} ${withName ? `<b>${esc(k.ad)}</b> · ` : ""}${esc(x.metin)}${x.gun ? ` · ${dayText(x.gun, nowMs)}${daysTo(x.gun, nowMs) < 0 ? " (günü geçti)" : ""}` : " · günü yok"}`;
const byDay = (a, b) => (a[1].gun ?? "9").localeCompare(b[1].gun ?? "9") || a[1].id - b[1].id;
const promises = (people) => people.flatMap((k) => k.sozler.map((x) => [k, x])).sort(byDay);
const talkLine = (x, nowMs) => `💬 ${dayText(x.gun, nowMs)}: ${esc(x.metin)}`;
const capped = (lines) => (lines.length > SHOW ? [...lines.slice(0, SHOW), `… ve ${lines.length - SHOW} tane daha`] : lines);

function personText(k, nowMs) {
  const lines = [`👤 <b>${esc(k.ad)}</b>`];
  if (k.dogum) lines.push(`🎂 ${birthdayText(k.dogum)} (${dayText(nextBirthday(k.dogum, nowMs), nowMs)})`);
  lines.push(...capped(promises([k]).map(([, x]) => `🤝 ${promiseLine(k, x, nowMs, false)}`)), ...k.konusma.map((x) => talkLine(x, nowMs)));
  return lines.length > 1 ? lines.join("\n") : `${lines[0]}\nBaşka kayıt yok.`;
}

export async function cmdCevre(args, ctx) {
  const raw = clean(args), sp = raw.indexOf(" ");
  const verb = plain(sp < 0 ? raw : raw.slice(0, sp)), rest = sp < 0 ? "" : raw.slice(sp + 1).trim();
  if (["yardim", "help", "?"].includes(verb)) return CEVRE_HELP;
  let s;
  try { s = await loadCevre(ctx.kv); } catch { return READ_FAIL; }
  const now = ctx.now;

  if (!verb) {
    if (!s.kisiler.length) return `Henüz kayıtlı kimse yok.\n${CEVRE_HELP}`;
    const people = [...s.kisiler].sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
    return ["🤝 <b>Çevrem</b>", ...capped(people.map((k) => `• <b>${esc(k.ad)}</b>${k.dogum ? ` · 🎂 ${birthdayText(k.dogum)}` : ""}${k.sozler.length ? ` · ${k.sozler.length} söz` : ""}`)),
      "Ayrıntı: <code>/cevre Ad</code> · Sözler: <code>/cevre sozler</code>"].join("\n");
  }

  if (["sozler", "dogumlar"].includes(verb) || (verb === "son" && rest) || (verb === "dogum" && rest && !rest.includes("|"))) {
    const who = rest ? match(s, rest) : null;
    if (who?.many) return which(who.many);
    if (who && !who.one) return unknown(rest);
    if (verb === "sozler") {
      const list = promises(who ? [who.one] : s.kisiler);
      if (!list.length) return who ? `<b>${esc(who.one.ad)}</b> için açık söz yok.` : "Açık sözün yok.";
      return ["🤝 <b>Verdiğin sözler</b>", ...capped(list.map(([k, x]) => promiseLine(k, x, now))), `Tuttuysan: <code>/cevre tamam ${list[0][1].id}</code>`].join("\n");
    }
    if (verb === "son") {
      const [last] = who.one.konusma;
      return last ? `<b>${esc(who.one.ad)}</b> ile en son:\n${talkLine(last, now)}` : `<b>${esc(who.one.ad)}</b> ile kayıtlı bir konuşma yok.`;
    }
    if (verb === "dogum") return who.one.dogum ? `🎂 <b>${esc(who.one.ad)}</b>: ${birthdayText(who.one.dogum)} (${dayText(nextBirthday(who.one.dogum, now), now)})` : `<b>${esc(who.one.ad)}</b> için doğum günü kayıtlı değil.`;
    const list = s.kisiler.filter((k) => k.dogum).map((k) => [nextBirthday(k.dogum, now), k]).sort((a, b) => a[0].localeCompare(b[0]));
    return list.length ? ["🎂 <b>Doğum günleri</b>", ...capped(list.map(([day, k]) => `• <b>${esc(k.ad)}</b> · ${birthdayText(k.dogum)} (${dayText(day, now)})`))].join("\n") : "Kayıtlı doğum günü yok.";
  }

  if (["soz", "dogum", "konusma"].includes(verb)) {
    const [name, text, day, ...extra] = rest.split("|").map(clean);
    if (!name || !text || extra.length || (verb === "dogum" && day !== undefined)) return `Alanları <code>|</code> ile ayır.\n${CEVRE_HELP}`;
    if (Array.from(name).length > MAX_NAME || !/\p{L}/u.test(name) || /^\d/.test(name)) return `Kişi adı harfle başlamalı ve en fazla ${MAX_NAME} karakter olmalı.`;
    if (Array.from(text).length > MAX_NOTE) return `Not en fazla ${MAX_NOTE} karakter olabilir.`;
    const birthday = verb === "dogum" ? birthdayOf(text, now) : null;
    if (verb === "dogum" && !birthday) return "Doğum gününü anlayamadım. Örnek: <code>/cevre dogum Ahmet | 3 Mart</code>";
    const key = day ? wholeDay(day, now, verb === "konusma") : null;
    if (day && !key) return verb === "soz" ? "Günü anlayamadım ya da geçmiş. Örnek: cuma, 26.12, 3 Mart." : "Günü anlayamadım ya da gelecekte. Örnek: dün, cuma, 20.12.";
    const who = match(s, name);
    if (who.many) return which(who.many);
    let k = who.one;
    if (!k) {
      if (s.kisiler.length >= MAX_PEOPLE) return `En fazla ${MAX_PEOPLE} kişi tutabilirim. Önce birini sil: <code>/cevre sil Ad</code>`;
      k = { id: s.next, ad: nice(name), sozler: [], konusma: [] };
      s.next += 1;
      s.kisiler.push(k);
    }
    let reply;
    if (verb === "dogum") {
      k.dogum = birthday;
      reply = `🎂 Kaydettim: <b>${esc(k.ad)}</b> · ${birthdayText(birthday)}. Bir gün önce ve o gün hatırlatırım.`;
    } else if (verb === "konusma") {
      k.konusma = [{ gun: key ?? dateKey(now), metin: text }, ...k.konusma].sort((a, b) => b.gun.localeCompare(a.gun)).slice(0, MAX_TALKS);
      reply = `💬 Kaydettim: <b>${esc(k.ad)}</b> · ${esc(text)} · ${dayText(key ?? dateKey(now), now)}`;
    } else {
      if (promises(s.kisiler).length >= MAX_PROMISES) return `En fazla ${MAX_PROMISES} açık söz tutabilirim. Bitenleri kapat: <code>/cevre sozler</code>`;
      const x = k.sozler.find((o) => plain(o.metin) === plain(text)) ?? { id: s.next, metin: text };   // aynı söz yeniden söylendiyse yalnız günü değişir
      if (x.id === s.next) { s.next += 1; k.sozler.push(x); }
      if (key) x.gun = key;
      const late = x.gun && daysTo(x.gun, now) === 0 && trParts(now).hh >= EVENING;
      reply = `🤝 Kaydettim: ${promiseLine(k, x, now)}\n${!x.gun ? "Günü olmadığı için hatırlatmam." : late ? "Bugünün hatırlatma saati geçti; yarın sabah hâlâ açıksa sorarım." : "O gün hatırlatırım."}`;
    }
    await save(ctx.kv, s);
    return reply;
  }

  if (["tamam", "tuttum", "sil"].includes(verb)) {
    if (!rest) return CEVRE_HELP;
    const num = /^#?(\d+)$/.exec(rest);
    if (num) {
      const k = s.kisiler.find((o) => o.sozler.some((x) => x.id === Number(num[1])));
      if (!k) return `#${num[1]} numaralı söz yok. Liste: <code>/cevre sozler</code>`;
      const [x] = k.sozler.splice(k.sozler.findIndex((o) => o.id === Number(num[1])), 1);
      await save(ctx.kv, s);
      return `${verb === "sil" ? "🗑 Sildim" : "✅ Sözünü tuttun"}: <b>${esc(k.ad)}</b> · ${esc(x.metin)}`;
    }
    const sure = verb === "sil" && /^(.+) onayla$/i.exec(rest), name = sure ? sure[1] : rest;
    const who = match(s, name);
    if (who.many) return which(who.many);
    if (!who.one) return unknown(name);
    const k = who.one;
    if (verb !== "sil") {
      if (k.sozler.length !== 1) return k.sozler.length ? [`Hangi söz?`, ...promises([k]).map(([, x]) => promiseLine(k, x, now, false)), "Örnek: <code>/cevre tamam " + k.sozler[0].id + "</code>"].join("\n") : `<b>${esc(k.ad)}</b> için açık söz yok.`;
      const [x] = k.sozler.splice(0, 1);
      await save(ctx.kv, s);
      return `✅ Sözünü tuttun: <b>${esc(k.ad)}</b> · ${esc(x.metin)}`;
    }
    if (!sure) return `<b>${esc(k.ad)}</b> ve bütün kaydı silinecek (${k.sozler.length} söz, ${k.konusma.length} konuşma${k.dogum ? ", doğum günü" : ""}). Eminsen: <code>/cevre sil ${esc(k.ad)} onayla</code>`;
    s.kisiler = s.kisiler.filter((o) => o !== k);
    await save(ctx.kv, s);
    return `🗑 <b>${esc(k.ad)}</b> silindi.`;
  }

  const who = match(s, raw);
  return who.many ? which(who.many) : who.one ? personText(who.one, now) : `${unknown(raw)}\nKomutlar: <code>/cevre yardım</code>`;
}

// ---------- Hatırlatma (cron) ----------

// Sabah 09:00: bugünkü sözler, dün günü geçmiş açık sözler, bugünün ve yarının doğum günleri. Akşam 18:00: bugünün hâlâ açık
// sözleri (gün içinde söylenenler de). Turda önce işaret, sonra kayıt okunur (KV list yok); işaret gönderim başarılı olunca yazılır.
export async function checkCevre(ctx) {
  const p = trParts(ctx.now);
  if (isQuiet(ctx.now) || p.mm % 10 === 0 || p.hh < MORNING || p.hh >= LAST_HOUR) return { skipped: "zamanı değil" };
  const today = dateKey(ctx.now), evening = p.hh >= EVENING;
  const mark = `${MARK_PREFIX}${today}:${evening ? "aksam" : "sabah"}`;
  if ((await ctx.kv.get(mark)) != null) return { skipped: "gönderildi" };
  const s = await loadCevre(ctx.kv);   // okunamazsa hata: işaret yazılmaz, sonraki tur dener
  // Sabah turu hiç çalışmadıysa (kesinti) akşam turu onun işini de yapar
  const full = !evening || (await ctx.kv.get(`${MARK_PREFIX}${today}:sabah`)) == null;
  const lines = [];
  if (full) {
    for (const k of s.kisiler) {
      const left = k.dogum ? daysTo(nextBirthday(k.dogum, ctx.now), ctx.now) : -1;
      if (left === 0 || left === 1) lines.push(`🎂 ${left ? "Yarın" : "Bugün"} <b>${esc(k.ad)}</b> kişisinin doğum günü`);
    }
  }
  const due = promises(s.kisiler).filter(([, x]) => x.gun && (daysTo(x.gun, ctx.now) === 0 || (full && daysTo(x.gun, ctx.now) === -1)));
  lines.push(...due.map(([k, x]) => `🤝 ${promiseLine(k, x, ctx.now)}`));
  if (lines.length) {
    const text = [evening && !full ? "🤝 <b>Bugünkü sözün hâlâ açık</b>" : "🤝 <b>Çevrenden</b>", ...capped(lines), ...(due.length ? [`Tuttuysan: <code>/cevre tamam ${due[0][1].id}</code>`] : [])].join("\n");
    if ((await ctx.send(text)) === false) return { skipped: "gönderilemedi" };
  }
  await ctx.kv.put(mark, String(lines.length), { expirationTtl: 2 * 24 * 3600 });
  return { sent: lines.length };
}
