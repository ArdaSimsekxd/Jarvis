import assert from "node:assert/strict";
import { test } from "node:test";
import { AKLIMDA_KEY, MAX_ITEMS, cmdAklimda, findItem, loadItems } from "../src/aklimda.js";
import { toSteps } from "../src/brain.js";
import { PANEL_KEY, handlePanel } from "../src/panel.js";

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}
let n = 0;
const ctx = (kv = fakeKv()) => ({ kv, now: 1_800_000_000_000, id: () => `id${(n += 1)}` });

test("aklımda: ekle, listele, bitti", async () => {
  const c = ctx();
  assert.match(await cmdAklimda("", c), /listesi boş/);
  assert.match(await cmdAklimda("süt al", c), /📝 Aklımda: <b>süt al<\/b>\nListede 1 madde var/);
  assert.match(await cmdAklimda("ekle Kitabı kütüphaneye iade et", c), /Listede 2 madde/);
  assert.equal(await cmdAklimda("Süt   al", c), "Bu zaten listede.");
  assert.match(await cmdAklimda("<b>hoca</b>ya mail at", c), /&lt;b&gt;hoca/);
  assert.match(await cmdAklimda("", c), /📝 <b>Aklımda<\/b> · 3\n1\. süt al\n2\. Kitabı kütüphaneye iade et\n3\. &lt;b&gt;/);
  assert.match(await cmdAklimda("bitti kitab", c), /✅ <s>Kitabı kütüphaneye iade et<\/s>\nListede 2 madde kaldı/);
  assert.equal(await cmdAklimda("bitti 9", c), "Listede 2 madde var; 1–2 arası bir numara yaz. Liste için: <code>/aklimda</code>");
  assert.match(await cmdAklimda("bitti", c), /Hangisi/);
  assert.match(await cmdAklimda("sil 1", c), /<s>süt al<\/s>/);
  assert.match(await cmdAklimda("bitti 1", c), /Liste bitti, tebrikler/);
  assert.deepEqual(await loadItems(c.kv), []);
  assert.match(await cmdAklimda("yardım", c), /saati olmayan yapılacaklar/);
});

test("aklımda: belirsiz sözcük ve dolu liste", async () => {
  const items = [{ id: "a", text: "Süt al" }, { id: "b", text: "Süt makinesini temizle" }, { id: "c", text: "Ekmek al" }];
  assert.equal(findItem(items, "süt"), null, "iki maddede geçiyor");
  assert.equal(findItem(items, "ekmek").id, "c");
  assert.equal(findItem(items, "2").id, "b");
  const full = fakeKv({ [AKLIMDA_KEY]: JSON.stringify({ items: Array.from({ length: MAX_ITEMS }, (_, i) => ({ id: `x${i}`, text: `iş ${i}` })) }) });
  assert.match(await cmdAklimda("bir tane daha", ctx(full)), /Liste dolu/);
});

test("aklımda: yapay zekâ adımları", () => {
  const steps = toSteps([
    { ad: "aklimda_ekle", metin: "Süt al" }, { ad: "aklimda_liste" }, { ad: "aklimda_bitti", metin: "süt" }, { ad: "aklimda_ekle", metin: "  " },
  ], {});
  assert.deepEqual(steps.map((s) => [s.type, s.command, s.args]), [["run", "aklimda", "ekle Süt al"], ["run", "aklimda", ""], ["run", "aklimda", "bitti süt"]]);
});

test("aklımda: panelden ekle ve bitti", async () => {
  const kv = fakeKv({ [PANEL_KEY]: "anahtar" });
  const calls = [];
  const c = { ...ctx(kv), pc: { call: async (op) => { calls.push(op); return { ok: true }; } } };
  const req = (method, body, key = "anahtar") => new Request("https://j.x/panel/aklimda", { method, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await handlePanel(req("POST", { text: "süt al" }, "yanlis"), c, {})).status, 401);
  assert.equal((await handlePanel(req("POST", { text: "süt al" }), c, {})).status, 200);
  assert.equal((await handlePanel(req("POST", { text: "süt al" }), c, {})).status, 409);
  assert.equal((await handlePanel(req("POST", { text: "  " }), c, {})).status, 400);
  const [item] = await loadItems(kv);
  assert.equal(item.text, "süt al");
  assert.equal((await handlePanel(req("DELETE", { id: "yok" }), c, {})).status, 404);
  assert.equal((await handlePanel(req("DELETE", { id: item.id }), c, {})).status, 200);
  assert.deepEqual(await loadItems(kv), []);
  assert.deepEqual(calls, ["notify", "notify"]);
});

test("aklımda: birden fazla eşleşmede numaralarıyla seçim ister, kayıt değişmez; liste dışı numara anlaşılır; tek eşleşme eskisi gibi", async () => {
  const c = ctx();
  for (const t of ["kitap al", "süt al", "kitap siparişi ver"]) await cmdAklimda(t, c);
  const before = c.kv.values.get(AKLIMDA_KEY);
  let puts = 0;
  const put = c.kv.put.bind(c.kv);
  c.kv.put = async (k, v) => { puts++; return put(k, v); };
  assert.equal(await cmdAklimda("bitti kitap", c), '"kitap" 2 maddeyle eşleşiyor:\n1. kitap al\n3. kitap siparişi ver\nHangisi? Örnek: <code>/aklimda bitti 1</code>');
  assert.equal(await cmdAklimda("bitti 7", c), "Listede 3 madde var; 1–3 arası bir numara yaz. Liste için: <code>/aklimda</code>");
  assert.equal(await cmdAklimda("bitti dördüncü", c), "Listede 3 madde var; 1–3 arası bir numara yaz. Liste için: <code>/aklimda</code>");
  assert.match(await cmdAklimda("bitti ekmek", c), /"ekmek" ile eşleşen tek bir madde bulamadım/);
  assert.equal(puts, 0, "belirsiz ya da geçersiz seçimde yazma yok");
  assert.equal(c.kv.values.get(AKLIMDA_KEY), before);
  // Tek eşleşme, numara ve listedeki seçim eskisi gibi
  assert.equal(await cmdAklimda("bitti sipariş", c), "✅ <s>kitap siparişi ver</s>\nListede 2 madde kaldı.");
  assert.equal(await cmdAklimda("bitti 1", c), "✅ <s>kitap al</s>\nListede 1 madde kaldı.");
  assert.deepEqual((await loadItems(c.kv)).map((i) => i.text), ["süt al"]);
  assert.equal(await cmdAklimda("bitti süt", c), "✅ <s>süt al</s>\nListe bitti, tebrikler.");
  assert.equal(await cmdAklimda("bitti 1", c), "📝 Aklımda listesi boş.");
  assert.equal(findItem([{ text: "kitap al" }, { text: "kitap ver" }], "kitap"), null, "findItem belirsizde yine null");
});

test("aklımda: çok sayıda uzun, HTML'li eşleşmede seçim satırı kesilmez, sığmayanlar sayılır, numaralar korunur", async () => {
  // 50 madde: tekler eşleşir (kitap, uzun ve <b>&<>), çiftler eşleşmez; liste numaraları 1, 3, 5, …
  const items = Array.from({ length: MAX_ITEMS }, (_, k) => ({ id: `m${k}`, at: 1,
    text: k % 2 ? `süt al ${k}` : `kitap ${k} <b>"&</b> ` + "<>&".repeat(90) }));
  const c = ctx(fakeKv({ [AKLIMDA_KEY]: JSON.stringify({ items }) }));
  const before = c.kv.values.get(AKLIMDA_KEY);
  const reply = await cmdAklimda("bitti kitap", c);
  const lines = reply.split("\n");
  assert.ok(reply.length <= 4000, `Telegram sınırı: ${reply.length}`);
  assert.equal(lines[0], '"kitap" 25 maddeyle eşleşiyor:');
  assert.equal(lines.at(-1), "Hangisi? Örnek: <code>/aklimda bitti 1</code>", "seçim satırı her zaman en sonda");
  const shown = lines.slice(1, -2).map((l) => Number(/^(\d+)\. /.exec(l)[1]));
  assert.ok(shown.length > 0 && shown.length < 25);
  assert.deepEqual(shown, Array.from({ length: shown.length }, (_, k) => 2 * k + 1), "listedeki numaralar");
  assert.equal(lines.at(-2), `… ve ${25 - shown.length} eşleşme daha. Tamamı için: <code>/aklimda</code>`);
  assert.doesNotMatch(lines.slice(1, -2).join("\n"), /<b>|<>|&(?!amp;|lt;|gt;)/, "madde metni kaçışlı");
  assert.match(lines[1], /^1\. kitap 0 &lt;b&gt;"&amp;&lt;\/b&gt; &lt;&gt;&amp;/);
  assert.equal(c.kv.values.get(AKLIMDA_KEY), before, "kayıt değişmez");
  // Az ve kısa eşleşmede ek satır yok, HTML yine kaçışlı
  const few = [{ id: "a", text: "kitap <al>" }, { id: "b", text: "süt al" }, { id: "c", text: "kitap & defter" }];
  const short = ctx(fakeKv({ [AKLIMDA_KEY]: JSON.stringify({ items: few }) }));
  assert.equal(await cmdAklimda("bitti kitap", short),
    '"kitap" 2 maddeyle eşleşiyor:\n1. kitap &lt;al&gt;\n3. kitap &amp; defter\nHangisi? Örnek: <code>/aklimda bitti 1</code>');
});
