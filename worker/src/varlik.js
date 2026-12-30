// Varlık algısı: Jarvis'in "şu an ne yapıyorsun" tahmini. Kaynaklar: bilgisayarın boşta süresi (ajan yalnız saniyeyi
// söyler; pencere ya da uygulama adı toplanmaz), ders programı, Kestirmeler varışları (kestirme:son:*) ve sessiz saatler.
// presenceOf saftır; KV, ağ ve yapay zekâ yok. Akıllı teslim masa başını PcHub'da kendisi sorar (pc_is_teslim.js).
import { LAST_PREFIX, esc, isQuiet, lessonsFor } from "./logic.js";
import { MASA_SN, bagFor } from "./teslim.js";

const MIN = 60000;
const YOL_MIN = 30;   // ders bu kadar dakika içinde başlıyorsa ve okula varılmadıysa yolda sayılır

export const DURUMLAR = {
  masada: "💻 Masada",
  derste: "🎓 Derste",
  yolda: "🚌 Yolda",
  disarida: "🚶 Dışarıda",
  evde: "🏠 Evde",
  uyuyor: "😴 Uyuyor",
  bilinmiyor: "❔ Bilinmiyor",
};

// idle: bilgisayarın boşta saniyesi (bağlı değilse ya da eski ajansa null). home/school: son varış zamanları (ms, yoksa 0).
export function presenceOf({ now, schedule, idle = null, home = 0, school = 0 }) {
  if (idle !== null && idle < MASA_SN) return { durum: "masada", neden: `bilgisayar ${Math.max(1, Math.round(idle / 60))} dk önce kullanıldı` };
  const bag = bagFor({ now, schedule, home, school });
  if (bag.dersBitis) return { durum: "derste", neden: "ders programı" };
  if (isQuiet(now)) return { durum: "uyuyor", neden: "gece saatleri" + (idle !== null ? ", bilgisayar boşta" : "") };
  const atSchool = school > home, atHome = home > school;
  const soon = lessonsFor(schedule, now).find((l) => l.startMs > now && l.startMs - now <= YOL_MIN * MIN);
  if (soon && !atSchool) return { durum: "yolda", neden: `ders ${Math.round((soon.startMs - now) / MIN)} dk sonra, okula varış yok (tahmin)` };
  if (atSchool) return { durum: "disarida", neden: "okula vardın, şu an ders yok" };
  if (atHome) return { durum: "evde", neden: "eve vardın" + (idle !== null ? ", bilgisayar boşta" : "") };
  return { durum: "bilinmiyor", neden: "yeni bir konum ya da bilgisayar bilgisi yok" };
}

// /varlik: şu anki tahmin ve dayanağı. Konum yalnız son 2 saatlik Kestirmeler varışıdır (kestirme:son:* süresi).
export async function cmdVarlik(args, ctx) {
  const [school, home, pc] = await Promise.all([
    ctx.kv.get(LAST_PREFIX + "okul").then(Number).catch(() => 0),
    ctx.kv.get(LAST_PREFIX + "ev").then(Number).catch(() => 0),
    ctx.pc ? ctx.pc.call("bosta").catch(() => null) : null,
  ]);
  const idle = Number.isInteger(pc?.idle) ? pc.idle : null;
  const p = presenceOf({ now: ctx.now, schedule: ctx.schedule, idle, home: home || 0, school: school || 0 });
  const desk = !ctx.pc ? "bilgisayar bağlantısı kurulu değil"
    : !pc?.online ? "bilgisayar bağlı değil"
      : idle === null ? "bilgisayar programı eski (boşta süresini söylemiyor): /pc bağla ile yenile"
        : idle < MASA_SN ? "masa başındayken bildirimler telefonla birlikte Windows bildirimi olarak da gelir"
          : "bilgisayar boşta, bildirimler telefona gelir";
  return `${DURUMLAR[p.durum]}\n<i>${esc(p.neden)}</i>\n\n${esc(desk)}.`;
}
