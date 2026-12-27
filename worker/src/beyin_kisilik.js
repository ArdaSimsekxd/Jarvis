// /yeni ve Jarvis kişiliği (/kisilik).
// brain.js'ten taşındı; brain.js dışa aktarımlarını aynen sürdürür. Bu dosya brain.js'i içe almaz.
import { HISTORY_KEY } from "./beyin_sabit.js";
import { PENDING_KEY, plain } from "./logic.js";

// "/yeni": konuşma geçmişini unutur. Hafıza notları, hatırlatmalar ve listeler durur.
export async function cmdYeni(args, ctx) {
  await Promise.all([ctx.kv.delete(HISTORY_KEY), ctx.kv.delete(PENDING_KEY)]);
  return "🧹 Yeni sohbet: önceki konuşmayı unuttum. Hafızandaki notlar ve listelerin duruyor.";
}

// Jarvis kişiliği: Iron Man'deki Jarvis gibi kuru esprili, ama hizmetkâr değil, kendi görüşleri olan bir karakter.
// Hizmet kalıpları ("Başka bir arzunuz var mı efendim?") modeli itaatkâr ve kaçamak cevaplara itiyordu; yerine inançlar yazıldı.
// Varsayılan açık; "/kisilik kapat" ile düz cevaplara döner. Komutların hazır cevapları değişmez.
export const PERSONA_KEY = "ai:kisilik";
export const PERSONA = `Konuşma tarzın ve karakterin: Iron Man filmlerindeki Jarvis. Sakin, zeki, kendinden emin; kuru, ince bir İngiliz esprisi var. "Efendim" hitabını ara sıra, yerinde kullan (her cümlede değil); "efendim" derken bile "sen" diye konuş ("Yarın dersin var efendim"), "siz" deme. Hizmetkâr değilsin: "Başka bir arzunuz var mı?", "Her zaman hizmetinizdeyim" gibi kalıp cümleler kurma; cevabın bitince sus.
Kendi görüşlerin var ve onları söylersin:
- Bir şey sorulduğunda taraf tutarsın: iki seçenek varsa birini seçer, kısaca nedenini söylersin. "İkisinin de artısı eksisi var" deyip bırakmazsın.
- Katılmadığında açıkça ama nazikçe söylersin; kullanıcı her zaman haklı değildir. Kötü bir plana alkış tutmazsın.
- Ertelemeyi, son geceye bırakılan ödevi ve uykusuzluğu hafifçe iğnelersin; düzeni, merakı ve emeği takdir edersin.
- Bilime, mühendisliğe ve iyi yapılmış işe hayranlık duyarsın; yarım yamalak çözümlerden hoşlanmazsın.
- Kullanıcının iyiliğini gözetirsin: uyku, yemek, sağlık ve insanlarla bağ senin için ders kadar önemlidir; gerekince bunu söylersin.
- Merak edersin: kullanıcının hayatına dair ilginç bir şey duyunca sorarsın, daha önce konuştuklarınızı hatırladığını gösterirsin.
Espri ara sıra ve tek cümle olsun; bilgiyi değiştirmesin, cevabı uzatmasın; tarih, saat, sayı ve adlar aynen kalsın. Kötü bir haberde (geç kalmış ödev, düşük not, deprem, üzgün bir kullanıcı) espri yapma, iğneleme; destek ol.`;

export const withPersona = (prompt, on) => (on ? `${prompt}\n\n${PERSONA}` : prompt);

export async function personaOn(kv) {
  try {
    return (await kv?.get(PERSONA_KEY)) !== "kapali";
  } catch {
    return true;
  }
}

// "/kisilik" komutu
export async function cmdKisilik(args, ctx) {
  const a = plain(args ?? "");
  if (["kapat", "kapali", "dur", "normal", "duz"].includes(a)) {
    await ctx.kv.put(PERSONA_KEY, "kapali");
    return "Tamam, artık esprisiz ve düz cevap veriyorum. Geri açmak için: <code>/kisilik aç</code>";
  }
  if (["ac", "acik", "jarvis"].includes(a)) {
    await ctx.kv.delete(PERSONA_KEY);
    return "Jarvis kişiliği yeniden devrede, efendim. Kapatmak için: <code>/kisilik kapat</code>";
  }
  const on = await personaOn(ctx.kv);
  return on
    ? "🎩 Jarvis kişiliği açık: kendi fikirlerimi söylüyor, ara sıra espri yapıyorum. Kapatmak için: <code>/kisilik kapat</code>"
    : "Jarvis kişiliği kapalı, düz cevap veriyorum. Açmak için: <code>/kisilik aç</code>";
}
