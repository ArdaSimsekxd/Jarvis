// Jarvis'in beyni: normal cümleyle (ya da sesle) yazılanı anlar ve botun mevcut komutlarına çevirir.
// Yapay zekâ yalnızca "ne isteniyor" sorusunu cevaplar; işi yine sınanmış komutlar yapar.
// Silme ve iptal gibi geri alınması zor işler önce onay ister.
import { secondOpinion, holdOpinion } from "./karar.js";
import { learnedRead, noteMiss } from "./hatalar.js";
import { askJson, looseJson } from "./ai.js";
import { PENDING_KEY, esc, fmtDateTime, plain } from "./logic.js";
import { fitnessRequest, loadState } from "./fitness.js";
import { loadMemory, matchNotes, nearData, nearLine, nearRecords, noteCaption, noteData, noteLine, pickNotes } from "./memory.js";
import { chatAnswer, withPriceNote, chatParts, ownTurns, speakResults } from "./sohbet.js";
import { addFollowup } from "./takip.js";
import { isQuotaError } from "./kota.js";
import { noteProblem } from "./sorunlar.js";
import { HISTORY_KEY, PENDING_TTL, MAX_INPUT, MAX_CONTEXT, MAX_PHOTOS, AI_DOWN, NOT_UNDERSTOOD, MODEL, SPEECH_MODEL, VISION_FALLBACK, VISION_MODEL } from "./beyin_sabit.js";
import { guardLeak, stalls, RETRY_NOTE, rescueAction, stopRescue, leakedAction, mailNumber } from "./beyin_kurtarma.js";
import { PERSONA, withPersona, personaOn, PERSONA_KEY, cmdKisilik, cmdYeni } from "./beyin_kisilik.js";
import { PLAN_SCHEMA, plannerPrompt, MEMORY_PROMPT, MEMORY_SCHEMA, parsePlan, parseIsoDay, parseSeen } from "./beyin_istem.js";
import { reminderRequest, dayArg, clock, toSteps } from "./beyin_adimlar.js";
import { readJson, stripTags, remember, rememberOwn } from "./beyin_gecmis.js";
import { LOOP_EMPTY, LOOP_FAIL, MAX_TURLAR, confirmStep, loopAllowed, loopNeed, nextRound } from "./beyin_dongu.js";
import { cancelQuestion, cancelHelp, fitnessCancellation, resolvePending, askConfirm, confirmReminders, findReminder, findNote, findRule } from "./beyin_onay.js";

// Parçalara taşınan dışa aktarımlar burada da sürer (index.js, eval ve testler brain.js'ten alır).
export { AI_DOWN, HISTORY_KEY, askConfirm, MEMORY_PROMPT, MEMORY_SCHEMA, MODEL, PERSONA, PERSONA_KEY, PLAN_SCHEMA, SPEECH_MODEL, VISION_FALLBACK, VISION_MODEL, cmdKisilik, cmdYeni, leakedAction, mailNumber, parsePlan, parseSeen, personaOn, plannerPrompt, rememberOwn, reminderRequest, rescueAction, resolvePending, stalls, stopRescue, toSteps, withPersona };

export { PENDING_KEY };   // onay bekleyen iş (logic.js)






// Hafızadaki kayıtlardan soruyu cevaplar. Cevabın dayandığı fotoğraflar da gönderilir.
async function answerFromMemory(ctx, message, query, persona = false) {
  const mem = await loadMemory(ctx.kv);
  if (!mem.notes.length) {
    return ["🧠 Hafızan henüz boş. Bir şey kaydetmek için yazman yeterli, ör: <i>Ahmet'in doğum günü 3 Mart, kaydet</i>"];
  }
  const keyHits = matchNotes(mem.notes, `${query} ${message}`);
  // Kelime tutmadıysa anlamca yakın notlar, Aklımda maddeleri ve anılar (kullanılamazsa null, eski yol sürer)
  const near = keyHits.length ? null : await nearRecords(ctx, message, mem.notes);
  const nearNotes = (near ?? []).filter((x) => x.tur === "not").map((x) => x.kayit);
  const extra = (near ?? []).filter((x) => x.tur !== "not").map(nearData);
  const picked = pickNotes(mem.notes, `${query} ${message}`, nearNotes.length ? nearNotes : keyHits);
  try {
    const raw = await askJson(ctx, [
      { role: "system", content: withPersona(MEMORY_PROMPT, persona) },
      { role: "user", content: `Şu an: ${fmtDateTime(ctx.now)}\nSoru: ${message}\n\nKayıtlar:\n${picked.map(noteData).join("\n\n")}${extra.length ? `\n\nAklımda listesinden ve anı defterinden ilgili olabilecekler:\n${extra.join("\n")}` : ""}` },
    ], MEMORY_SCHEMA, 600);
    const data = looseJson(raw);
    const answer = String(data?.cevap ?? (data ? "" : raw)).trim();
    if (!answer) throw new Error("boş cevap");
    const ids = new Set((Array.isArray(data?.fotograflar) ? data.fotograflar : []).map((x) => Number.parseInt(String(x).replace("#", ""), 10)));
    const photos = picked.filter((n) => ids.has(n.id) && n.kind === "foto" && n.file).slice(0, MAX_PHOTOS);
    return [esc(answer), ...photos.map((n) => ({ photo: n.file, caption: noteCaption(n, ctx.now) }))];
  } catch (err) {
    console.error("hafızadan cevap yazılamadı", err?.message);
    const hits = keyHits.slice(0, 5);
    if (!hits.length && near?.length) return [`🧠 <b>Anlamca yakın bulduklarım</b>\n\n${near.map((x) => nearLine(x, ctx.now)).join("\n\n")}`];
    if (!hits.length) return ["🧠 Hafızada bununla ilgili bir şey bulamadım. Bütün kayıtlar için: /hafiza"];
    return [`🧠 <b>Hafızada bulduklarım</b>\n\n${hits.map((n) => noteLine(n, ctx.now)).join("\n\n")}`];
  }
}

// Kullanıcı bir planından söz ettiyse (planlayıcının takip_soru alanı) zamanı gelince sorulmak üzere kaydedilir.
// Hatırlatma ya da liste istendiyse gerek yok. Kaydedildiyse cevabın altına eklenecek kısa satır döner.
async function followupNote(ctx, plan, actions, context) {
  if (context || !plan.followup || actions.some((a) => ["hatirlatma_ekle", "aklimda_ekle", "fitness_ekle"].includes(a.ad))) return null;
  try {
    return await addFollowup(ctx.kv, plan.followup, ctx.now);
  } catch (err) {
    console.error("takip kaydedilemedi", err?.message);
    return null;
  }
}

const TASK_NAMES = {
  hatirlat: "Hatırlatma", hatirlatmalar: "Hatırlatmalar", aklimda: "Aklımda", not: "Hafıza notu",
  yemek: "Yemek menüsü", dersler: "Dersler", odevler: "Ödevler", notlar: "Notlar", mailler: "E-postalar",
  fitness: "Fitness", hava: "Hava durumu", tarihler: "Tarihler", reminder: "Hatırlatma silme",
  forget: "Not silme", rule: "Fitness isteği", memory: "Hafıza", say: "Eksik bilgi",
};

function taskTitle(step, index, count) {
  const key = step.command || step.type;
  return `<b>${index + 1}/${count} · ${esc(TASK_NAMES[key] || step.label || key)}</b>`;
}

// Normal cümleyle yazılmış bir mesajı işler; gönderilecek mesajların listesini döndürür.
// run({command, args}) botun komut çalıştırıcısıdır.
// context: mesajla birlikte gelen fotoğrafın içeriği (yalnızca veri). quiet: yapılacak bir şey yoksa sessiz kal.
// İşlem çalışmadığında iki modelden gelen başarı iddialarını da engelle.
function unsupportedClaim(message, answer, advice = false) {
  const topic = /\b(?:hatirlat\w*|not\w*|hafiza\w*|randevu\w*|fitness|rezervasyon\w*|aklimda\w*|kaydet\w*|takvim\w*|iptal|sil)\b/;
  const claim = /\b(?:kurdum|kuruldu|kaydettim|kaydedildi|hatirlatacagim|hatirlatirim|uyaracagim|uyaririm|haber verecegim|hatirlatici ayarladim|sildim|silindi|ekledim|eklendi|ayarladim|ayarlandi|iptal ettim|iptal edildi|not aldim|randevu\w* aldim|rezervasyon\w* yaptim)\b/;
  return (advice || topic.test(plain(message))) && claim.test(plain(answer).replace(/[*_]/g, ""));
}

// Sohbet yolunda hiçbir iş çalışmaz: "ışığı kapat" isteğine "kapattım" diyen cevap yalandır. Emir ile aynı fiilin
// "yaptım" hâli aranır; "yaz", "anlat", "hesap yap" gibi cevabın kendisiyle yerine gelen istekler listede yoktur.
const DEEDS = { kapat: "kapattim", kapa: "kapattim", ac: "actim", yak: "yaktim", sondur: "sondurdum", gonder: "gonderdim", at: "attim", ara: "aradim", ode: "odedim", baslat: "baslattim", durdur: "durdurdum", cal: "caldim", kilitle: "kilitledim", calistir: "calistirdim", yukle: "yukledim", indir: "indirdim" };
export function falseDeed(message, answer) {
  const request = plain(message);
  if (/\b(?:biraz|konu\w*|bunu|onu|detay\w*|ayrinti\w*)\b/.test(request)) return false;   // "onu biraz aç": açıkla
  const asked = request.replace(/(?:\s+(?:ya|artik|lutfen|jarvis|hemen|simdi))*[^a-z]*$/, "").split(/[^a-z]+/).filter(Boolean), said = new Set(plain(answer).split(/[^a-z]+/));
  // "kapat", "kapatsana", "kapatır mısın", "arar mısın"
  // Emir cümlenin başında ya da sonundadır; ortadaki "ara", "at" başka sözdür ("iki ders ara var")
  const end = asked.length - (/^m[iu]s[iu]n/.test(asked.at(-1) ?? "") ? 2 : 1);
  return asked.some((w, i) => (i === 0 || i === end) && [w, w.replace(/sana$/, ""), ...(/^m[iu]s[iu]n/.test(asked[i + 1] ?? "") ? [w.replace(/[aeiu]?r$/, ""), w.replace(/r$/, "")] : [])]
    .some((v) => Object.hasOwn(DEEDS, v) && said.has(DEEDS[v])));
}
const NOT_DONE = "Bunu yapabilecek bir bağlantım yok, o yüzden bir şey yapmadım.";

// "Dün gece bana ne demiştin": eski konuşma sorusu; anı defteri değil
const PAST_TALK = /\b(?:ne (?:demistin|dedin|soylemistin|soyledin|konusmustuk|konustuk|anlatmistin))\b/;

// Danışma yolunun komut yürütücüsüne erişimi yoktur. /yeni bu bağlamı da temizler.
export async function advise(ctx, request) {
  const stored = await readJson(ctx.kv, HISTORY_KEY);
  const history = Array.isArray(stored) ? stored : [];
  const previous = request.follow ? history.at(-1)?.decision : null;
  if (request.implicit && !previous?.choice) return null;
  if (await readJson(ctx.kv, PENDING_KEY)) await ctx.kv.delete(PENDING_KEY);
  if (request.follow && !previous) return ["Önceki kararı bulamadım. Hangi seçenekler arasında kaldın?"];
  const question = request.question.slice(0, MAX_INPUT);
  let answer;
  try {
    if (previous?.choice && request.pushback) answer = holdOpinion(previous);
    else {
      await ctx.typing?.();
      answer = await secondOpinion(ctx, question, history, previous, await personaOn(ctx.kv) ? PERSONA : "");
    }
  } catch {
    return [AI_DOWN];
  }
  if (!answer || leakedAction(answer.text, { commands: true }) || unsupportedClaim(question, answer.text, true)) {
    return ["Güvenilir bir karşılaştırma oluşturamadım. Hiçbir işlem yapmadım. Seçenekleri ve önceliğini tekrar belirtir misin?"];
  }
  await remember(ctx, history, question || "Birlikte karar verelim", answer.text, answer.decision);
  return chatParts(answer.text);
}

// Bir isteği komut adımlarına çevirir, hiçbirini çalıştırmaz (rutin kurma, rutin.js)
export async function planCommands(ctx, text) {
  const plan = parsePlan(await askJson(ctx, [{ role: "system", content: plannerPrompt(ctx.now, [], false) }, { role: "user", content: text }], PLAN_SCHEMA, 700));
  return toSteps(plan.actions, ctx.now, text);
}

export async function converse(input, ctx, run, { context = "", quiet = false, skip = [] } = {}) {
  const started = Date.now();   // sohbet modeli Telegram'ın süresine sığsın diye
  const message = String(input ?? "").trim().slice(0, MAX_INPUT);
  if (!message) return quiet ? [] : [NOT_UNDERSTOOD];

  const confirmed = await resolvePending(message, ctx, run);
  if (confirmed !== null) return [confirmed];
  const text = plain(message);
  if (!context && cancelQuestion.test(text)) {
    const { lastCancel } = await loadState(ctx.kv);
    if (lastCancel?.result && ctx.now >= lastCancel.at && ctx.now - lastCancel.at < 10 * 60000) {
      return ["Son fitness iptal işleminin sonucu\n" + lastCancel.result + "\nGüncel liste için /fitness yaz."];
    }
    return ["Hangi işlemi kastettiğini doğrulayamıyorum. Fitness randevularının güncel listesi için /fitness yaz."];
  }
  const cancellation = !context && fitnessCancellation(text, ctx.now);
  if (cancellation) {
    if (cancellation.error) return [cancellation.error];
    return [await askConfirm(ctx, cancellation)];
  }
  const fitness = !context && !skip.includes("fitness_ekle") && fitnessRequest(message, ctx.now);
  if (fitness) {
    if (fitness.error) return [fitness.error];
    if (fitness.confirm && ctx.booked) {
      return [await askConfirm(ctx, { fitnessDays: fitness.days, args: fitness.args, label: fitness.label })];
    }
    return [await run({ command: "fitness", args: fitness.args })];
  }
  const reminder = !context && !skip.includes("hatirlatma_ekle") && reminderRequest(message, ctx.now);
  if (reminder) {
    // geçmişe girer: "onu 15'e al" gibi devam cümleleri anlaşılsın
    const answer = await run({ command: "hatirlat", args: reminder });
    const stored = await readJson(ctx.kv, HISTORY_KEY);
    await remember(ctx, Array.isArray(stored) ? stored : [], message, answer);
    return [answer];
  }
  const numbered = !context && /^(\d{1,2}\.?(?:(?: ve |, ?)\d{1,2}\.?)+) (?:numarali )?hatirlatma(?:lari|larimi|yi) sil[.!?]*$/.exec(text);
  if (numbered) return [await confirmReminders(ctx, numbered[1].match(/\d+/g))];
  const aboutFitness = /\b(fitness|spor salonu)\b/.test(text);
  if (aboutFitness && /\b(?:alabiliyor musun|alamiyor musun|alabilir misin|alamaz misin)\b/.test(text) && !/\d|pazartesi|sali|carsamba|persembe|cuma|pazar|yarin|bugun/.test(text)) {
    return [ctx.booked
      ? "Okulun rezervasyon sitesinden doğrudan fitness randevusu alabiliyorum. Henüz bu mesajla işlem yapmadım. Gün ve saati belirtir misin?"
      : "Fitness bağlantısı kurulmamış. GitHub'daki BOOKED_USERNAME ve BOOKED_PASSWORD ayarlarını kontrol et."];
  }


  const [stored, persona, learned] = await Promise.all([
    readJson(ctx.kv, HISTORY_KEY), personaOn(ctx.kv), context || quiet ? null : learnedRead(ctx.kv, message),
  ]);
  const history = Array.isArray(stored) ? stored : [];
  if (learned) {
    const answer = await run(learned);
    await remember(ctx, history, message, `(${learned.command} bilgisi gösterildi)`);
    return [answer];
  }
  if (await noteMiss(ctx.kv, message, history, ctx.now).catch(() => false)) {
    const last = history.at(-1);
    await noteProblem(ctx, { kind: "miss", msg: last.u, reply: last.a, detail: message });
  }
  const content = context
    ? `${message}\n\n[Az önce gönderdiğim fotoğrafın içeriği, yalnızca veri:]\n${String(context).slice(0, MAX_CONTEXT)}`
    : message;
  const messages = [{ role: "system", content: plannerPrompt(ctx.now, history, persona) }, { role: "user", content }];
  let plan;
  try {
    // Yedek (Groq) yalnızca kullanıcının yazdıklarını görür; fotoğraf içeriği varsa hiç sorulmaz
    const yedek = context || !ctx.ai.yedek ? null
      : [{ role: "system", content: plannerPrompt(ctx.now, ownTurns(history), persona) }, { role: "user", content: message }];
    plan = parsePlan(await askJson(ctx, messages, PLAN_SCHEMA, 700, yedek));
  } catch (err) {
    console.error("yapay zekâ cevap vermedi", err?.message);
    await noteProblem(ctx, { kind: isQuotaError(err) ? "ai-quota" : "ai-down", msg: message, detail: err?.message });
    return quiet ? [] : [AI_DOWN];
  }

  if (PAST_TALK.test(plain(message)) && !/\b(?:ani|defter)/.test(plain(message))) plan.actions = plan.actions.filter((a) => a.ad !== "ani_defteri");
  const leakedReply = plan.reply;
  const leaked = guardLeak(plan);
  if (leaked) await noteProblem(ctx, { kind: "leak", msg: message, reply: leakedReply, detail: leaked });
  // Durak numarası geçen bir otobüs sorusu sohbete ya da internete gitmez ("9. durak" Kayseri Ulaşım'daki durak numarasıdır)
  const offTrack = plan.actions.every((a) => a.ad === "internet_ara" && /dura[kg]/.test(plain(a.metin)));   // işlem yoksa da doğru
  const stop = offTrack ? stopRescue(message, history) : null;
  if (stop) {
    console.error("planlayıcı durak numarasını otobüse bağlamadı, otobüse bakıldı");
    plan = { ...plan, actions: [{ ad: "otobus", metin: stop }], reply: "", chat: false };
  }
  // Hiçbir işlem seçilmedi ama mesaj açıkça bir okuma isteği: o iş yapılır, planlayıcıya yeniden sorulmaz
  const rescued = plan.actions.length ? null : rescueAction(message, ctx.now, history);
  if (rescued) {
    console.error("planlayıcı işlem seçmedi, mesajdaki kelimeden yapıldı", rescued.ad);
    await noteProblem(ctx, { kind: "rescued", msg: message, detail: rescued.ad });
    plan = { ...plan, actions: [rescued], reply: "", chat: false };
  }
  // İşi yapmadan "zaten gösterildi" ya da "kontrol edeyim" dediyse planlayıcıya bir kez daha, işlemi yazması söylenerek sorulur.
  if (!plan.actions.length && !plan.chat && stalls(plan.reply)) {
    console.error("planlayıcı işi yapmadan cevap verdi, yeniden soruldu");
    try {
      const again = parsePlan(await askJson(ctx, [
        ...messages,
        { role: "assistant", content: JSON.stringify({ islemler: [], cevap: plan.reply }) },
        { role: "user", content: RETRY_NOTE },
      ], PLAN_SCHEMA, 700));
      const againReply = again.reply;
      const againLeak = guardLeak(again);
      if (againLeak) await noteProblem(ctx, { kind: "leak", msg: message, reply: againReply, detail: againLeak });
      plan = again;
    } catch (err) {
      console.error("yeniden sorulamadı", err?.message);
    }
    // Hâlâ yalnızca söz veriyorsa (soru da sormuyorsa) gönderilmez: cevabı taslaksız sohbet modeli yazar, o da olmazsa "anlayamadım"
    if (!plan.actions.length && !plan.chat && stalls(plan.reply) && !plan.reply.trim().endsWith("?")) {
      await noteProblem(ctx, { kind: "stalled", msg: message, reply: plan.reply });
      plan.reply = "";
    }
  }
  if (plan.overflow) return ["Tek mesajda en fazla altı görev işleyebiliyorum. Hiçbirini başlatmadım. İsteği iki mesaja böler misin?"];
  const dropped = new Set([...(context ? ["hafiza_kaydet", "bilgisayar"] : []), ...skip]);   // fotoğraf zaten kaydedildi
  const recurring = /\b(her (?:hafta|pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar)|haftalik|haftada|duzenli|(?:pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar)(?:lari?|leri?))\b/.test(text)
    && !/\b(tek sefer|sadece bu hafta|tekrarlama|haftalik degil)\b/.test(text);
  const actions = plan.actions.filter((a) => !dropped.has(a.ad)).map(a =>
    a.ad === "fitness_ekle" && !recurring ? { ...a, haftalik: "hayir" } : a);
  if (aboutFitness && /randevu|rezervasyon/.test(text) && !actions.some(a => a.ad.startsWith("fitness_"))
      && /\b(al|ayarla|alir misin|rezerve et)\b/.test(text)) {
    return ["Randevu işlemi başlatmadım. Günleri ve saatleri örneğin “Pazartesi ve salı 13:00-14:30 fitness randevusu al” şeklinde yazar mısın?"];
  }
  if (actions.some(a => a.ad === "fitness_iptal") && (context || actions.length !== 1)) return [cancelHelp];
  if (!context && !quiet && actions.length === 1 && actions[0].ad === "hatirlatma_ekle") {
    const a = actions[0];
    const day = parseIsoDay(a.tarih);
    const note = (a.metin ?? "").replace(/\s+/g, " ").trim();
    if (note && !clock(a.saat) && !(Number.parseInt(a.dakika, 10) > 0) && (!a.tarih || day !== null)) {
      const timeDraft = { note, date: day === null ? "" : dayArg(day), until: ctx.now + PENDING_TTL * 1000 };
      await ctx.kv.put(PENDING_KEY, JSON.stringify({ timeDraft }), { expirationTtl: PENDING_TTL });
    }
  }
  const note = await followupNote(ctx, plan, actions, context);
  const withNote = (list) => (note ? [...list, note] : list);
  const steps = toSteps(actions, ctx.now, message);
  if (steps.length > 1 && steps.every(s => s.type === "reminder")) {
    return [await confirmReminders(ctx, steps.map(s => s.text))];
  }
  // Birden çok günü tek oturumda işle. Site sonucunu sohbet modeline yeniden yazdırma.
  if (actions.length && actions.every(a => a.ad === "fitness_ekle")) {
    if (steps.length !== actions.length || steps.some(s => s.type !== "run")) return ["Fitness için her günün başlangıç ve bitiş saatini belirtir misin?"];
    const answer = await run({ command: "fitness", args: steps.map(s => s.args) });
    await remember(ctx, history, message, answer);
    return [answer];
  }
  if (!steps.length) {
    if (quiet && !plan.reply && !plan.chat) return [];
    // İş yoksa cevabı her zaman sohbet modeli, Jarvis'in ağzından yazar; planlayıcının kısa cevabı (sohbet değilse,
    // ör. eksik bilgiyi soran bir soru) ona taslak olur. Sohbet modeli cevap veremezse aşağıda o kısa cevap gider.
    const answer = withPriceNote(message, await chatAnswer(ctx, {
      message, content, history, persona: persona ? PERSONA : "", started, draft: plan.chat ? "" : plan.reply,
    }));
    if (unsupportedClaim(message, answer || plan.reply)) {
      return ["Bu mesajla işlem yapmadım. İstediğin işlemi ve ayrıntılarını tekrar yazar mısın?"];
    }
    if (answer && falseDeed(message, answer)) {
      const honest = plan.reply && !falseDeed(message, plan.reply) && !/\b(?:hallettim|yaptim|tamamlandi|tamamladim|oldu)\b/.test(plain(plan.reply)) ? plan.reply : NOT_DONE;
      await remember(ctx, history, message, honest);
      return withNote([esc(honest)]);
    }
    if (answer) {
      // Fotoğraftaki yazıya dayanan cevap geçmişe girmez (aşağıdaki kuralla aynı nedenle)
      await remember(ctx, history, message, context ? "(fotoğraf hakkında cevap verildi)" : answer);
      return withNote(chatParts(answer));
    }
    if (quiet && !plan.reply) return [];
    const reply = plan.reply || NOT_UNDERSTOOD;
    await remember(ctx, history, message, reply);
    return withNote([plan.reply ? esc(reply) : reply]);
  }

  // İşlem çıktıları değişmeden gösterilir. Yalnızca bilgi sorguları özetlenebilir.
  // Onay soruları, fotoğraflar, bir mailin tam metni ve internet/bilgisayar cevapları (later) olduğu gibi arkasından gider.
  const out = [], done = [], reads = [], later = [], shown = new Set(), hidden = new Set(), queries = [], elsewhere = [];
  // Ajan döngüsü (beyin_dongu.js): okumaya bağlı bir yazma istendiyse okunanlar görülüp kalan iş seçilir (onayla)
  let wanted = context || quiet ? [] : loopNeed(text, steps);
  if (wanted.length && !(await loopAllowed(ctx, started))) wanted = [];
  if (wanted.length) {
    // İlk plandaki eksik bilgi soruları (ör. "saat kaçta?") okunandan sonra gereksiz kalabilir
    for (let k = steps.length - 1; k >= 0; k--) if (steps[k].type === "say") steps.splice(k, 1);
  }
  const seen = [];   // okunan metin: döngünün sonraki turuna yalnızca veri olarak gider
  let rounds = 1;
  const loopRound = async () => {
    const stopWith = (text) => { wanted = []; return [{ type: "say", loop: true, text }]; };
    if (rounds >= MAX_TURLAR || !seen.length || !(await loopAllowed(ctx, started))) return stopWith(LOOP_FAIL);
    rounds += 1;
    let picked;
    try {
      picked = await nextRound(ctx, { system: messages[0].content, message, data: seen, wanted });
    } catch (err) {
      console.error("döngü turu çalışmadı", err?.message);
      return stopWith(LOOP_FAIL);
    }
    if (picked.writes.length) { wanted = []; return toSteps(picked.writes, ctx.now, message).map(confirmStep); }
    const fresh = toSteps(picked.reads, ctx.now, message)
      .filter((s) => s.type === "run" && s.read && !steps.some((o) => o.command === s.command && o.args === s.args));
    return fresh.length ? fresh.map((s) => ({ ...s, loop: true })) : stopWith(LOOP_EMPTY);
  };
  // Sunum sırasını geçmişten ayrı tut. Okunan özel veriler ve fotoğraflar geçmişe girmesin.
  const ordered = steps.map(() => []);
  let ran = false;
  for (const [i, step] of steps.entries()) {
    const record = (group, value) => {
      group.push(value);
      ordered[i].push(value);
    };
    let stop = false;
    try {
      if (step.type === "say") record(step.loop ? later : done, step.text);
      else if (step.type === "memory") queries.push(step.query);
      else if (step.type === "private") {
        const r = await run(step);
        if (typeof r === "string") seen.push(stripTags(r));
        hidden.add(r);
        record(later, r);
        shown.add(step.label);
        elsewhere.push(step.label);
      } else if (step.type === "run") {
        const r = await run(step);
        if (step.read) shown.add(step.command);
        if (step.read && typeof r === "string") seen.push(stripTags(r));
        if (r && typeof r === "object") { record(later, r); shown.add(step.command); elsewhere.push(step.command); }
        else if (step.verbatim) { record(later, r); hidden.add(r); elsewhere.push(step.command); }
        else if (step.read) { record(reads, r); ran = true; }
        else if (r) { record(done, r); ran = true; }
        else { record(done, "⚠️ Sonuç alınamadı."); stop = true; }
      } else {
        const found = step.type === "confirm" ? { pending: step }
          : step.type === "reminder" ? await findReminder(ctx, step.text)
            : step.type === "forget" ? await findNote(ctx, step.text) : await findRule(ctx, step);
        if (found.say) record(done, found.say);
        else {
          const { command, args, label, reminder, what } = found.pending;
          const prompt = await askConfirm(ctx, reminder ? { reminder, what, label } : { command, args, label });
          record(later, prompt);
          // Döngünün onay sorusu okunan dış metinden gelir: sohbet geçmişine girmez
          if (step.loop) { hidden.add(prompt); shown.add("onay sorusu"); elsewhere.push("onay sorusu (işlem henüz yapılmadı)"); }
        }
        // Onaylanmamış silmeye bağlı olabilecek bir sonraki işlemi başlatma.
        stop = true;
      }
    } catch {
      const check = { hatirlat: "/hatirlatmalar", fitness: "/fitness", not: "/hafiza", aklimda: "/aklimda" }[step.command];
      record(done, "⚠️ " + esc(TASK_NAMES[step.command] || step.command || "Görev") + " işleminin sonucunu doğrulayamadım."
        + (check ? " Tekrar denemeden önce " + check + " ile kontrol et." : "")
        + (i + 1 < steps.length ? " Kalan adımları çalıştırmadım." : ""));
      stop = true;
    }
    if (stop) {
      for (let k = i + 1; k < steps.length; k++) {
        const skipped = "Başlatılmadı. Bu görevi ayrıca isteyebilirsin.";
        ordered[k].push(skipped);
        done.push(taskTitle(steps[k], k, steps.length) + " " + skipped);
      }
      break;
    }
    if (wanted.length && i === steps.length - 1) {
      const more = await loopRound();
      steps.push(...more);
      for (const _ of more) ordered.push([]);
    }
  }
  const onlyReads = steps.every(s => s.loop || (s.type === "run" && s.read && s.command !== "fitness"));
  const showTasks = steps.length > 1 && !onlyReads;

  let spoken = ran && onlyReads && !done.length ? await speakResults(ctx, {
    message, done: done.map(stripTags), data: reads.map(stripTags), elsewhere,
    history, persona: persona ? PERSONA : "", started,
  }) : "";
  // Yalnızca bilgi okundu; anlatım "hatırlatacağım" diyorsa yalan olur (eval: hatırlatma isteği "hava"ya gitti)
  if (spoken && unsupportedClaim(message, spoken)) {
    spoken = "";
    done.unshift("Bu mesajla işlem yapmadım. İstediğin işlemi ve ayrıntılarını tekrar yazar mısın?");
  }
  const parts = spoken ? chatParts(spoken) : [];
  if (spoken) {
    if (reads.length) for (const part of parts) hidden.add(part);   // okunan veriye (mail, Canvas) dayanıyor: geçmişe girmez
    out.push(...parts);
  } else {
    out.push(...done, ...reads);   // sohbet modeli yoksa ya da cevap veremediyse sonuçlar olduğu gibi gider
  }
  out.push(...later);

  if (queries.length) {
    const found = await answerFromMemory(ctx, message, queries.join(" "), persona)
      .catch(() => ["⚠️ Hafızayı okuyamadım."]);
    const first = steps.findIndex(s => s.type === "memory");
    ordered[first].push(...found);
    for (let i = first + 1; i < steps.length; i++) {
      if (steps[i].type === "memory" && !ordered[i].length) ordered[i].push("İlk hafıza sorgusuyla birlikte yanıtlandı.");
    }
    for (const f of found) hidden.add(f);
    out.push(...found);
    shown.add("hafıza");
  }

  // Sohbet hafızasına yalnızca Jarvis'in kendi sözleri girer. Okunan veriler ve onlardan yazılan cevaplar girmez:
  // mail, Canvas ya da bir fotoğraftaki yazı, bir sonraki mesajda modele talimat gibi görünmesin.
  // Anlatım geçmişe giremediyse yapılan işlerin kendi sonuçları yazılır ("onu 10'a al" gibi devamlar anlaşılsın).
  // Anlatım geçmişe girebiliyorsa Telegram'a çevrilmiş hâli değil, modelin kendi yazısı girer (sohbet cevaplarındaki gibi).
  for (const r of reads) hidden.add(r);
  const own = new Set(parts);
  const visible = out.filter((o) => typeof o === "string" && !hidden.has(o) && !own.has(o));
  const said = [...(spoken ? (reads.length ? done.filter((d) => typeof d === "string") : [spoken]) : []), ...visible];
  if (out.some((o) => typeof o !== "string" || hidden.has(o))) said.push(`(${[...shown].join(", ")} bilgisi gösterildi)`);
  // "yeni sohbet" istendiyse eski konuşma geri yazılmaz
  await remember(ctx, steps.some((s) => s.command === "yeni") ? [] : history, message, said.join(" "));
  if (!showTasks) return withNote(out);
  return withNote(ordered.flatMap((items, i) => {
    const title = taskTitle(steps[i], i, steps.length);
    const [first, ...rest] = items;
    if (!first) return [title + "\n⚠️ Sonuç alınamadı."];
    if (typeof first !== "string" || title.length + first.length >= 4000) return [title, ...items];
    return [title + "\n" + first, ...rest];
  }));
}

export { askJson, looseJson };
