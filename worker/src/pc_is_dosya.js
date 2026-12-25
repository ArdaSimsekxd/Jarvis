// PcHub.internal işleri: ders dosyalarının metni ve gömmeleri (dosya.js). Metin parçalara bölünür, 50'şerlik bloklarda durur:
// "dosya:liste" { next, items: [{ id, ad, ders, n, sayfa, kesik, gom, at }] }, "dosya:m:<id>:<blok>" [{ s, m }], "dosya:v:<id>:<blok>" [base64].
// Bölme, gömme ve arama burada yapılır: Worker isteğinin ~10 ms işlemci sınırı bunlara yetmez. Yedeğe girmez (dosya yeniden gönderilir).
// Bu dosya pc.js'i içe almaz.
import { EMBED_MODEL, ac, benzerlik, sikistir } from "./anlam.js";
import { callNeurons, isQuotaError } from "./kota.js";
import { plain, stems } from "./logic.js";

export const MAX_DOSYA = 60;
export const MAX_PARCA = 500;     // bir dosyadan saklanan en fazla parça; fazlası kesilir ve söylenir
export const MAX_TOPLAM = 4000;   // bütün dosyaların parçaları
export const PARCA_HARF = 1000;
const MIN_HARF = 12;              // yalnız sayfa numarası kalan sayfa atlanır
const BLOK = 50;                  // bir gömme çağrısı = bir blok
const KELIME_PAYI = 0.25;         // kelime eşleşmesinin anlam benzerliğine en fazla katkısı
const MAX_HITS = 6;
const OZET_PARCA = 14;            // özet için dosyadan eşit aralıkla alınan parça
const LISTE = "dosya:liste";

const bolum = (id, tur, b) => `dosya:${tur}:${id}:${b}`;
const bloklar = (n) => Array.from({ length: Math.ceil(n / BLOK) }, (_, i) => i);
const oku = async (storage) => (await storage.get(LISTE)) ?? { next: 1, items: [] };

// Dönüştürücünün çıktısı → [{ s: sayfa ya da slayt numarası (yoksa null), m: metin }]
export function parcala(metin) {
  const out = [];
  let s = null;
  const parts = String(metin ?? "").replace(/^# [^\n]*\n+(?:## Contents\n)?/, "")
    .split(/^(?:### Page (\d+)|<!-- Slide number: (\d+) -->)[ \t]*$/m);
  for (let i = 0; i < parts.length; i += 3) {
    if (i) s = Number(parts[i - 2] ?? parts[i - 1]);
    let rest = parts[i].replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    while (rest) {
      let cut = rest.length;
      if (cut > PARCA_HARF) {
        const head = rest.slice(0, PARCA_HARF);
        // Paragraf, cümle, satır, kelime sırasıyla: parçanın ikinci yarısındaki son uygun yerden bölünür
        cut = [/\n\n(?![\s\S]*\n\n)/, /[.!?]\s(?![\s\S]*[.!?]\s)/, /\n(?![\s\S]*\n)/, / (?!.* )/s]
          .map((re) => head.search(re) + 1).find((n) => n > PARCA_HARF / 2) ?? PARCA_HARF;
      }
      const m = rest.slice(0, cut).trim();
      if (m.length >= MIN_HARF) out.push({ s, m });
      rest = rest.slice(cut).trim();
    }
  }
  return out;
}

async function blokSil(storage, x) {
  await storage.delete(bloklar(x.n).flatMap((b) => [bolum(x.id, "m", b), bolum(x.id, "v", b)]));
}

export const DOSYA_OPS = {
  // Aynı ad ve dersle yeniden gelen dosya eskisinin yerine geçer (yenisi yazıldıktan sonra eskisi silinir)
  async dosyaekle(hub, body) {
    const storage = hub.state.storage;
    const hepsi = parcala(body.metin), parca = hepsi.slice(0, MAX_PARCA);
    if (!parca.length) return { hata: "bos" };
    const ad = String(body.ad ?? "").slice(0, 120), ders = String(body.ders ?? "").slice(0, 40);
    const liste = await oku(storage);
    const eski = liste.items.find((x) => x.ad === ad && x.ders === ders);
    const kalan = liste.items.filter((x) => x !== eski);
    if (kalan.length >= MAX_DOSYA || kalan.reduce((t, x) => t + x.n, 0) + parca.length > MAX_TOPLAM) return { hata: "dolu" };
    const x = { id: liste.next, ad, ders, n: parca.length, sayfa: parca.at(-1).s, kesik: hepsi.length > parca.length, gom: 0, at: Number(body.at) || 0 };
    for (const b of bloklar(x.n)) await storage.put(bolum(x.id, "m", b), parca.slice(b * BLOK, (b + 1) * BLOK));
    await storage.put(LISTE, { next: x.id + 1, items: [...kalan, x] });
    if (eski) await blokSil(storage, eski);
    return { dosya: x, yenilendi: !!eski };
  },
  async dosyaliste(hub) {
    return { items: (await oku(hub.state.storage)).items };
  },
  async dosyasil(hub, body) {
    const storage = hub.state.storage;
    const liste = await oku(storage), x = liste.items.find((i) => i.id === Number(body.id));
    if (!x) return {};
    await storage.put(LISTE, { ...liste, items: liste.items.filter((i) => i !== x) });
    await blokSil(storage, x);
    return { dosya: x };
  },
  // Sıradaki tek bloğu gömer. Döner: { kalan: gömülmemiş parça sayısı, kota: aiuse'a işlenecek harcama } (kotayı index.js sayar)
  async dosyagom(hub) {
    const storage = hub.state.storage;
    const say = (l) => l.items.reduce((t, x) => t + x.n - x.gom, 0);
    let liste = await oku(storage);
    const x = liste.items.findLast((i) => i.gom < i.n);   // yeni gelen dosya önce
    if (!x) return { kalan: 0 };
    const b = Math.floor(x.gom / BLOK), parca = await storage.get(bolum(x.id, "m", b));
    const input = { text: parca.map((p) => p.m) };
    let out;
    try {
      out = await hub.env.AI.run(EMBED_MODEL, input);
    } catch (err) {
      console.error("ders dosyası gömülemedi", err?.name);
      return { kalan: say(liste), hata: true, ...(isQuotaError(err) ? { kota: { full: true } } : {}) };
    }
    const kota = { n: callNeurons(EMBED_MODEL, input, out) };
    if (out?.data?.length !== parca.length) return { kalan: say(liste), hata: true, kota };
    // Beklerken dosya silinmiş ya da başka bir çağrı aynı bloğu gömmüş olabilir: liste yeniden okunur
    liste = await oku(storage);
    const simdi = liste.items.find((i) => i.id === x.id);
    if (simdi && simdi.gom === x.gom) {
      await storage.put(bolum(x.id, "v", b), out.data.map(sikistir));
      simdi.gom = Math.min(x.n, (b + 1) * BLOK);
      await storage.put(LISTE, liste);
    }
    return { kalan: say(liste), kota };
  },
  // q: sorgu vektörü (yoksa yalnız kelimeyle aranır), kelime: sorudaki kelimeler, ids: bakılacak dosyalar (yoksa hepsi)
  // ozet: aranmaz, parçalar eşit aralıkla ve sırasıyla döner; toplam: bakılan dosyaların parça sayısı
  async dosyaara(hub, body) {
    const storage = hub.state.storage;
    const q = Array.isArray(body.q) && body.q.length && body.q.every(Number.isFinite) ? body.q : null;
    const boy = q ? Math.hypot(...q) || 1 : 1, birim = q?.map((v) => v / boy);
    const kelime = (Array.isArray(body.kelime) ? body.kelime : []).slice(0, 20)
      .map((k) => new RegExp(`(?<![a-z0-9])(?:${stems(k).filter((w) => /^[a-z0-9]{3,}$/.test(w)).join("|") || "(?!)"})`));
    const items = (await oku(storage)).items.filter((x) => !Array.isArray(body.ids) || body.ids.includes(x.id));
    const hepsi = [];
    for (const x of items) for (const b of bloklar(x.n)) {
      const parca = await storage.get(bolum(x.id, "m", b)) ?? [];
      const vek = q && b * BLOK < x.gom ? await storage.get(bolum(x.id, "v", b)) ?? [] : [];
      parca.forEach((p, i) => {
        const t = plain(p.m);
        hepsi.push({ x, p, tut: kelime.map((re) => re.test(t)), cos: vek[i] ? benzerlik(birim, ac(vek[i])) : 0 });
      });
    }
    const sonuc = ({ x, p, puan = 0 }) => ({ id: x.id, ad: x.ad, ders: x.ders, s: p.s, m: p.m, puan: Math.round(puan * 1000) / 1000 });
    if (body.ozet) {
      const n = Math.min(OZET_PARCA, hepsi.length);
      return { toplam: hepsi.length, hits: Array.from({ length: n }, (_, i) => sonuc(hepsi[Math.floor((i * hepsi.length) / n)])) };
    }
    // Az geçen kelime daha ayırt edicidir (idf); payı bütün kelimelerin toplamına bölünür
    const agirlik = kelime.map((_, k) => Math.log(1 + hepsi.length / (1 + hepsi.filter((h) => h.tut[k]).length)));
    const toplam = agirlik.reduce((a, v) => a + v, 0) || 1;
    return { hits: hepsi
      .map((h) => ({ ...h, puan: h.cos + KELIME_PAYI * agirlik.reduce((a, v, k) => a + (h.tut[k] ? v : 0), 0) / toplam }))
      .filter((h) => h.puan > 0).sort((a, b) => b.puan - a.puan).slice(0, MAX_HITS).map(sonuc) };
  },
};
