// "Aklımda" listesi: saati olmayan, unutulmaması gereken işler (süt al, hocaya mail at, kitabı iade et).
// Hatırlatmadan farkı saat istememesi; hafızadan farkı bilgi değil yapılacak iş olması. Bitince listeden düşer.
import { ReadFail, esc, listNumber, plain } from "./logic.js";

export const AKLIMDA_KEY = "aklimda";
export const MAX_ITEMS = 50;
const MAX_TEXT = 300;

export const AKLIMDA_HELP = [
  "📝 <b>Aklımda</b>: saati olmayan yapılacaklar",
  "<code>/aklimda süt al</code> listeye ekle · <code>/aklimda</code> listeyi göster",
  "<code>/aklimda bitti 2</code> ya da <code>/aklimda bitti süt</code> yapıldı, listeden çıkar",
  "Normal cümle de olur: \"aklımda kalsın, kitabı iade edeceğim\", \"süt aldım\". Panelde de AKLIMDA kartı var.",
].join("\n");

export async function loadItems(kv, strict = false) {
  try {
    const data = JSON.parse((await kv.get(AKLIMDA_KEY)) ?? "null");
    if (Array.isArray(data?.items)) return data.items;
    if (strict && data !== null) throw new Error("liste kaydı bozuk");
  } catch (err) {
    if (strict) throw new ReadFail(err?.message);
  }
  return [];
}

const saveItems = (kv, items) => kv.put(AKLIMDA_KEY, JSON.stringify({ items: items.slice(-MAX_ITEMS) }));

export const cleanText = (text) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);

// Ekler; { item } ya da { error }
export async function addItem(kv, text, nowMs, id) {
  const t = cleanText(text);
  if (!t) return { error: "Ne ekleyeyim? Örnek: <code>/aklimda süt al</code>" };
  const items = await loadItems(kv, true);
  if (items.some((i) => plain(i.text) === plain(t))) return { error: "Bu zaten listede.", dup: true };
  if (items.length >= MAX_ITEMS) return { error: `Liste dolu (${MAX_ITEMS}). Bitenleri çıkar: <code>/aklimda bitti 1</code>` };
  const item = { id, text: t, at: nowMs };
  await saveItems(kv, [...items, item]);
  return { item };
}

// Numara (listedeki sıra), kimlik ya da metindeki bir sözcükle arar: { item } tek eşleşme, { many: [[sıra, madde]] }
// birden fazla, { range: true } liste dışı numara, {} hiç yok
export function lookupItem(items, word) {
  const w = plain(word).replace(/^#/, "");
  if (!w) return {};
  const n = listNumber(w);   // "2", "2.", "ikinci", "2. madde"
  if (n) return items[n - 1] ? { item: items[n - 1] } : { range: true };
  const byId = items.find((i) => i.id === w);
  if (byId) return { item: byId };
  const hits = items.map((i, k) => [k + 1, i]).filter(([, i]) => plain(i.text).includes(w));
  return hits.length === 1 ? { item: hits[0][1] } : hits.length ? { many: hits } : {};
}

export const findItem = (items, word) => lookupItem(items, word).item ?? null;

export async function doneItem(kv, word) {
  const items = await loadItems(kv, true);
  const item = findItem(items, word);
  if (!item) return null;
  await saveItems(kv, items.filter((i) => i !== item));
  return item;
}

export async function doneById(kv, id) {
  const items = await loadItems(kv, true);
  const item = items.find((i) => i.id === String(id));
  if (!item) return null;
  await saveItems(kv, items.filter((i) => i !== item));
  return item;
}

export function formatItems(items) {
  if (!items.length) return "📝 Aklımda listesi boş. Eklemek için: <code>/aklimda süt al</code>";
  return [`📝 <b>Aklımda</b> · ${items.length}`, ...items.map((i, n) => `${n + 1}. ${esc(i.text)}`), "", "Bitince: <code>/aklimda bitti 1</code>"].join("\n");
}

// Birden fazla eşleşme: maddeler listedeki numaralarıyla. Telegram 4000 karakterde keser; seçim satırı kesilmesin diye
// maddeler sınıra kadar eklenir (kaçışlı uzunlukla), sığmayanların sayısı söylenir, seçim satırı hep en sonda kalır.
const REPLY_MAX = 3500;
function manyReply(target, many) {
  const head = `"${esc(Array.from(target).slice(0, 60).join(""))}" ${many.length} maddeyle eşleşiyor:`;
  const ask = `Hangisi? Örnek: <code>/aklimda bitti ${many[0][0]}</code>`;
  const lines = [head];
  let size = head.length + ask.length + 80;   // 80: "… ve N eşleşme daha" satırına yer
  for (const [i, [n, item]] of many.entries()) {
    const line = `${n}. ${esc(item.text)}`;
    if (size + line.length + 1 > REPLY_MAX) {
      lines.push(`… ve ${many.length - i} eşleşme daha. Tamamı için: <code>/aklimda</code>`);
      break;
    }
    lines.push(line);
    size += line.length + 1;
  }
  return [...lines, ask].join("\n");
}

// "/aklimda" komutu
export async function cmdAklimda(args, ctx) {
  const raw = cleanText(args);
  const [first, ...rest] = raw.split(" ");
  const verb = plain(first ?? "");
  if (!raw) return formatItems(await loadItems(ctx.kv, true));
  if (["yardim", "help"].includes(verb)) return AKLIMDA_HELP;
  if (["bitti", "yaptim", "tamam", "sil", "cikar", "kaldir"].includes(verb)) {
    const target = rest.join(" ");
    if (!target) return "Hangisi? Örnek: <code>/aklimda bitti 2</code>";
    const items = await loadItems(ctx.kv, true);
    const { item, many, range } = lookupItem(items, target);
    // Belirsizse hiçbir şey silinmez: eşleşenler listedeki numaralarıyla gösterilir, seçim istenir
    if (many) return manyReply(target, many);
    if (range) {
      return items.length ? `Listede ${items.length} madde var; 1–${items.length} arası bir numara yaz. Liste için: <code>/aklimda</code>`
        : "📝 Aklımda listesi boş.";
    }
    if (!item) return `"${esc(target)}" ile eşleşen tek bir madde bulamadım. Liste için: <code>/aklimda</code>`;
    await saveItems(ctx.kv, items.filter((i) => i !== item));
    ctx.record?.("done", "ok");
    const left = items.length - 1;
    return `✅ <s>${esc(item.text)}</s>\n${left ? `Listede ${left} madde kaldı.` : "Liste bitti, tebrikler."}`;
  }
  const text = verb === "ekle" ? rest.join(" ") : raw;
  const r = await addItem(ctx.kv, text, ctx.now, ctx.id?.() ?? Math.random().toString(16).slice(2, 10));
  if (r.error) return r.error;
  ctx.record?.("todo", "ok");
  const count = (await loadItems(ctx.kv)).length;
  return `📝 Aklımda: <b>${esc(r.item.text)}</b>\nListede ${count} madde var. Bitince: <code>/aklimda bitti ${count}</code>`;
}
