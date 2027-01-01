import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CLOUD_VOICES, MAX_SPOKEN, cleanTranscript, cloudSpeech, geminiLive, goodbyeReply, isGoodbye, sayText, speakable, speechHint, speechTerms, spoken } from "../src/ses.js";
import { PANEL_KEY } from "../src/panel.js";
import { PERSONA_KEY } from "../src/brain.js";
import { parseSchedule } from "../src/logic.js";
import worker, { dictation, transcribeAudio } from "../src/index.js";

const SCHEDULE = parseSchedule([
  "Cumartesi 10:00-11:45 EE452 F0C04",
  "Pazartesi 10:00-11:45 EE452 F0C04",
  "Pazar 08:00-09:45 PHYS101 B101",
].join("\n"));

function fakeKv(init = {}) {
  const values = new Map(Object.entries(init));
  return { values, async get(k) { return values.get(k) ?? null; }, async put(k, v) { values.set(k, v); }, async delete(k) { values.delete(k); } };
}

test("ses: Whisper'a ders kodları ve Jarvis'in sözcükleri bağlam olarak verilir", () => {
  const hint = speechHint(SCHEDULE);
  assert.match(hint, /^Jarvis, PHYS101, EE452 derslerim\. Aklımda listesine ekle, Canvas ödevleri/);
  assert.equal(hint.match(/EE452/g).length, 1, "aynı ders bir kez");
  assert.match(speechHint({}), /^Jarvis, Aklımda listesine ekle/);
  assert.match(speechHint(undefined), /^Jarvis, Aklımda/);
});

test("ses: Whisper'ın sessizlikte uydurduğu kalıplar ve bağlamın kendisi boş sayılır", () => {
  assert.equal(cleanTranscript("  yarın   derslerim ne  "), "yarın derslerim ne");
  for (const phantom of ["Altyazı M.K.", "İzlediğiniz için teşekkür ederim.", "Abone olmayı unutmayın!", "www.example.com"]) {
    assert.equal(cleanTranscript(phantom), "", phantom);
  }
  const hint = speechHint(SCHEDULE);
  assert.equal(cleanTranscript("Aklımda listesine ekle, Canvas ödevleri, fitness randevusu.", hint), "", "bağlamı aynen geri yazdı");
  assert.equal(cleanTranscript("Aklımda", hint), "Aklımda", "kısa söz bağlamda geçse de kalır");
  assert.equal(cleanTranscript("Aklımda listesine ekle süt al", hint), "Aklımda listesine ekle süt al");
  assert.equal(cleanTranscript(null), "");
});

test("ses: konuşmayı bitiren sözler tanınır; yalnız 'tamam' bitirmez", () => {
  for (const bye of ["Teşekkürler.", "tamam teşekkürler Jarvis", "Tamam, teşekkür ederim!", "sağ ol", "Sağolun", "şimdilik bu kadar",
    "İyi geceler Jarvis.", "görüşürüz", "konuşmayı bitir", "çok teşekkürler"]) {
    assert.equal(isGoodbye(bye), true, bye);
  }
  for (const not of ["tamam", "Tamam.", "teşekkürler yarın 9'da hatırlat", "kapat", "bilgisayarı kapat", "bu kadar ödev mi var", "evet"]) {
    assert.equal(isGoodbye(not), false, not);
  }
  assert.equal(goodbyeReply("teşekkürler"), "Rica ederim efendim.");
  assert.equal(goodbyeReply("iyi geceler jarvis", false), "İyi geceler.");
  assert.equal(goodbyeReply("görüşürüz"), "Görüşürüz efendim.");
});

test("ses: sesli okunacak yazıda etiket, emoji, bağlantı ve komut olmaz; işaretler sözcüğe çevrilir", () => {
  assert.equal(speakable("☀️ <b>Günaydın efendim</b> · Cumartesi\n⚠️ Geciken 1 ödev var: /odevler\n🍽 Öğle: Et &amp; pilav"),
    "Günaydın efendim, Cumartesi\nGeciken 1 ödev var\nÖğle: Et & pilav");
  assert.equal(speakable("❄️ <b>Kar</b>: 06:00–09:00 arası, toplam ~1,5 cm\n📚 15:00-16:45 EE4005\n🌡 Şu an 1°C / hissedilen -3°C, yağış %40"),
    "Kar: 06:00 ile 09:00 arası, toplam yaklaşık 1,5 cm\n15:00 ile 16:45 arası EE4005\nŞu an 1 derece, hissedilen -3 derece, yağış yüzde 40");
  assert.equal(speakable("💨 Rüzgâr: hamlelerde 70 km/sa"), "Rüzgâr: hamlelerde saatte 70 kilometre");
  assert.equal(speakable("👁 <b>Takip ettiklerim</b>\n1. <b>Pazar 06.12</b> Hocaya mail atabildin mi?\n• Süt al\n\nSilmek için: <code>/takip sil 1</code> · Kapatmak için: <code>/takip kapat</code>"),
    "Takip ettiklerim\nPazar 06.12 Hocaya mail atabildin mi?\nSüt al");
  assert.equal(speakable('Ayrıntı: <a href="https://kotu.example/x">https://kotu.example/x</a> burada.'), "Ayrıntı: burada.");
});

test("ses: uzun cevabın satır sınırına kadar olan başı okunur", () => {
  assert.deepEqual(spoken(["📚 <b>Yarın</b> 2 ders", { photo: "x" }, "Tamam."]), { text: "Yarın 2 ders\nTamam.", cut: false });
  const lines = Array.from({ length: 40 }, (_, i) => `${i + 1}. satırda yeterince uzun bir cümle var`);
  const long = spoken([lines.join("\n")]);
  assert.equal(long.cut, true);
  assert.ok(long.text.length <= MAX_SPOKEN);
  assert.ok(long.text.endsWith("satırda yeterince uzun bir cümle var"));
  const one = spoken(["kelime ".repeat(200)]);
  assert.equal(one.cut, true);
  assert.match(one.text, /kelime…$/);
});

function fakeAi(text) {
  const calls = [];
  return { calls, run: async (model, input) => { calls.push({ model, input }); return { text }; } };
}

test("ses: Whisper'a Türkçe, sessizlik süzgeci ve bağlam gider", async () => {
  const ai = fakeAi("Altyazı M.K.");
  assert.equal(await transcribeAudio({ AI: ai }, new Uint8Array([1, 2, 3]), "Jarvis, EE452 derslerim."), "");
  const { model, input } = ai.calls[0];
  assert.equal(model, "@cf/openai/whisper-large-v3-turbo");
  assert.deepEqual({ ...input, audio: undefined }, { audio: undefined, language: "tr", vad_filter: true, initial_prompt: "Jarvis, EE452 derslerim." });
  const plainAi = fakeAi(" EE452 vizesi ne zaman ");
  assert.equal(await transcribeAudio({ AI: plainAi }, new Uint8Array([1])), "EE452 vizesi ne zaman");
  assert.equal("initial_prompt" in plainAi.calls[0].input, false);
});

function wavBytes(samples = 1600) {
  const b = new Uint8Array(44 + samples * 2);
  b.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
  b.set([..."WAVE"].map((c) => c.charCodeAt(0)), 8);
  return b;
}
const voice = (env, query = "") => worker.fetch(new Request(`https://j.example/panel/voice${query}`, {
  method: "POST", headers: { Authorization: "Bearer panel-anahtar", "Content-Type": "audio/wav" }, body: wavBytes(),
}), env, { waitUntil() {} });

test("ses: panelde 'teşekkürler' yapay zekâya gitmeden konuşmayı kapatır; cevabın sesli hâli de döner", async () => {
  const ai = fakeAi("Tamam, teşekkürler Jarvis.");
  const res = await (await voice({ KV: fakeKv({ [PANEL_KEY]: "panel-anahtar" }), AI: ai, SCHEDULE: "Pazar 08:00-09:45 PHYS101 B101" })).json();
  assert.deepEqual(res, { text: "Tamam, teşekkürler Jarvis.", replies: ["Rica ederim efendim."], say: "Rica ederim efendim.", end: true });
  assert.equal(ai.calls.length, 1, "yalnızca yazıya çevirme");
  assert.match(ai.calls[0].input.initial_prompt, /PHYS101/);
  const flat = await (await voice({ KV: fakeKv({ [PANEL_KEY]: "panel-anahtar", [PERSONA_KEY]: "kapali" }), AI: fakeAi("iyi geceler") })).json();
  assert.equal(flat.say, "İyi geceler.");

  // Komut: cevap sohbet gibi döner, sesli hâli say'de
  const cmd = await (await voice({ KV: fakeKv({ [PANEL_KEY]: "panel-anahtar" }), AI: fakeAi("/yeni") })).json();
  assert.equal(cmd.text, "/yeni");
  assert.match(cmd.replies[0], /^🧹 Yeni sohbet/);
  assert.match(cmd.say, /^Yeni sohbet: önceki konuşmayı unuttum\./);
  assert.equal("end" in cmd, false);
});

test("ses: mikrofon düğmesinin kaydı yalnızca yazıya çevrilir, hiçbir şey çalıştırılmaz", async () => {
  const ai = fakeAi(" /yeni ");
  const kv = fakeKv({ [PANEL_KEY]: "panel-anahtar" });
  const res = await (await voice({ KV: kv, AI: ai, SCHEDULE: "Pazar 08:00-09:45 PHYS101 B101" }, "?yazi=1")).json();
  assert.deepEqual(res, { text: "/yeni" });
  assert.equal(ai.calls.length, 1, "yalnızca yazıya çevirme");
  assert.match(ai.calls[0].input.initial_prompt, /PHYS101/);
  assert.deepEqual([...kv.values.keys()], [PANEL_KEY], "komut çalışmadı, hiçbir şey yazılmadı");
  const deaf = await (await voice({ KV: kv, AI: fakeAi("Altyazı M.K.") }, "?yazi=1")).json();
  assert.equal(deaf.text, "");
  assert.match(deaf.error, /bir şey duyamadım/);
});

test("ses: cevabın okunacak hâli kısaltıldıysa 'Ayrıntısı ekranda.' eklenir", () => {
  assert.equal(sayText(["📚 <b>Yarın</b> 2 ders"]), "Yarın 2 ders");
  const lines = Array.from({ length: 40 }, (_, i) => `${i + 1}. satırda yeterince uzun bir cümle var`);
  assert.match(sayText([lines.join("\n")]), /cümle var\nAyrıntısı ekranda\.$/);
});

test("ses: Google'ın Türkçe Chirp 3 HD sesi; anahtar başlıkta gider, bilinmeyen ses varsayılana döner", async () => {
  const calls = [];
  const ok = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ audioContent: "TVAz" })); };
  assert.equal(await cloudSpeech(ok, "gizli-anahtar", "Yarın 2 ders.", "Orus"), "TVAz");
  const { url, init } = calls[0];
  assert.equal(url, "https://texttospeech.googleapis.com/v1/text:synthesize");
  assert.ok(!url.includes("gizli-anahtar"), "anahtar adreste değil");
  assert.equal(init.headers["X-Goog-Api-Key"], "gizli-anahtar");
  assert.deepEqual(JSON.parse(init.body), {
    input: { text: "Yarın 2 ders." },
    voice: { languageCode: "tr-TR", name: "tr-TR-Chirp3-HD-Orus" },
    audioConfig: { audioEncoding: "MP3", speakingRate: 1.15 },
  });
  await cloudSpeech(ok, "k", "Merhaba", "<script>");
  assert.equal(JSON.parse(calls[1].init.body).voice.name, `tr-TR-Chirp3-HD-${CLOUD_VOICES[0]}`);
  await cloudSpeech(ok, "k", "x".repeat(5000), "Kore");
  assert.ok(JSON.parse(calls[2].init.body).input.text.length <= MAX_SPOKEN + 40, "uzun yazı kısaltılır");
  await assert.rejects(cloudSpeech(async () => new Response("{}", { status: 403 }), "k", "a", "Kore"), /403/);
  await assert.rejects(cloudSpeech(async () => new Response("{}"), "k", "a", "Kore"), /boş/);
});

// Dinlemeler ipucuna göre, düzeltme cevabı ayrı verilir; Error verilen çağrı hata fırlatır
function dictAi(listed, natural, fixed) {
  const calls = [];
  const give = (v) => { if (v instanceof Error) throw v; return v; };
  return { calls, run: async (model, input) => {
    calls.push({ model, input });
    if (input.messages) return { response: give(fixed) };
    return { text: give(input.initial_prompt.startsWith("Yarın hangi") ? natural : listed) };
  } };
}
const dict = (...a) => dictation({ AI: dictAi(...a) }, new Uint8Array([1]), "Jarvis, EE452 derslerim.");

test("yazdırma: iki dinlemeden doğru cümle çıkar, değiştiyse ilk duyulan da döner", async () => {
  assert.deepEqual(await dict("Yarnan ydersler var.", "Yarın ne dersle var.", "Yarın ne dersler var."), { text: "Yarın ne dersler var.", heard: "Yarın ne dersle var." });
  assert.deepEqual(await dict("Saat kaç", "Saat kaç", "Saat kaç?"), { text: "Saat kaç?" }, "yalnız noktalama: düzeltildi denmez");
});

test("yazdırma: soruyu cevaplayan, sayı değiştiren ya da çöken düzeltme yazıya dokunmaz", async () => {
  const raw = { text: "Markete 150 lira verdim" };
  for (const bad of ["Harcamanı kaydettim, başka bir isteğin var mı?", "Markete 250 lira verdim", "", new Error("x")]) {
    assert.deepEqual(await dict(raw.text, raw.text, bad), raw);
  }
  const long = "uzun söz ".repeat(50).trim(), ai = dictAi(long, long, "x");
  assert.deepEqual(await dictation({ AI: ai }, new Uint8Array([1]), "Jarvis"), { text: long });
  assert.equal(ai.calls.length, 2, "uzun yazı düzeltmeye gitmez");
});

test("yazdırma: bir dinleme çökse öteki yeter; sessizlikte uydurulan bağlam cümlesi boş sayılır", async () => {
  assert.deepEqual(await dict(new Error("x"), "Saat kaç", "Saat kaç"), { text: "Saat kaç" });
  await assert.rejects(dict(new Error("x"), new Error("y"), ""), /x/);
  assert.deepEqual(await dict("", "Yarın hangi derslerim var?", "z"), { text: "" });
  const q = "Yarın hangi derslerim var?";
  assert.deepEqual(await dict(q, q, q), { text: q }, "gerçekten söylenmişse silinmez");
});

test("ses: Cloudflare doluysa (3040) bir kez daha denenir, başka hatada denenmez", async () => {
  const flaky = (msg) => { let n = 0; return { count: () => n, run: async () => { n += 1; if (n === 1) throw new Error(msg); return { text: "saat kaç" }; } }; };
  const busy = flaky("3040: Capacity temporarily exceeded"), quota = flaky("3036: daily free allocation");
  assert.equal(await transcribeAudio({ AI: busy }, new Uint8Array([1])), "saat kaç");
  await assert.rejects(transcribeAudio({ AI: quota }, new Uint8Array([1])), /3036/);
  assert.equal(quota.count(), 1);
});

test("yazdırma: olumsuzluğu, sayıyı ya da işareti değiştiren düzeltme geçmez", async () => {
  for (const [heard, bad] of [["Alarmı kurma", "Alarmı kur"], ["Alarmı kur", "Alarmı kurma"], ["Tramvay gelmiyor mu", "Tramvay geliyor mu"], ["Yarın gitmeyeceğim", "Yarın gideceğim"],
    ["Hesabımda -50 TL var", "Hesabımda 50 TL var"], ["İki saat sonra hatırlat", "Üç saat sonra hatırlat"], ["Bugün dersim yok benim", "Bugün dersim var benim"],
    ["Alarm kurmak istemiyorum", "Alarm kurmak istiyorum"], ["On dakika sonra hatırlat", "On beş dakika sonra hatırlat"],
    ["Hesabımda - 50 TL var", "Hesabımda 50 TL var"], ["Hesabımda eksi 50 TL var", "Hesabımda 50 TL var"]]) {
    assert.deepEqual(await dict(heard, heard, bad), { text: heard }, `${heard} → ${bad}`);
  }
  assert.equal((await dict("Bu ay ne kadar para harcadı", "Bu ay ne kadar para harcadı", "Bu ay ne kadar para harcadım")).text, "Bu ay ne kadar para harcadım");
});

test("yazdırma: bağlam cümlesinin yankısı gerçek sözün yerine geçmez, tek kalan doğru dinleme de silinmez", async () => {
  const q = "Yarın hangi derslerim var?", down = new Error("x");
  assert.deepEqual(await dict("Saat kaç?", q, down), { text: "Saat kaç?" });
  assert.deepEqual(await dict("", "Ödevimi hatırlat.", down), { text: "" });
  assert.deepEqual(await dict("En uzak tramvay kaçta?", "En yakın tramvay kaçta?", down), { text: "En uzak tramvay kaçta?" });
  assert.equal((await dict("Hesabımda 50 TL var", "Hesabımda -50 TL var", "Hesabımda 50 TL var")).heard, "Hesabımda -50 TL var", "işaret değiştiyse gösterilir");
  assert.deepEqual(await dict(down, q, q), { text: q });
});

// Google'a giden istekler tutulur; answer bir Response ya da fırlatılacak Error
async function withGemini(answer, run) {
  const real = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://generativelanguage.googleapis.com/")) throw new Error("beklenmeyen istek");
    sent.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body ?? "null") });
    if (answer instanceof Error) throw answer;
    return answer.clone();
  };
  try { return { res: await run(), sent }; } finally { globalThis.fetch = real; }
}
const said = (text) => Response.json({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text }] }] });
const geminiEnv = (ai) => ({ KV: fakeKv({ [PANEL_KEY]: "panel-anahtar", "cache:coursenames": '{"PHYS101":"Fizik"}' }), AI: ai, GEMINI_API_KEY: "gizli-anahtar", SCHEDULE: "Pazar 08:00-09:45 PHYS101 B101" });

test("gemini: bitmiş yazdırmayı ve konuşmayı o çevirir, Whisper çalışmaz; anahtar yalnız başlıkta", async () => {
  const ai = fakeAi("yanlış");
  const { res, sent } = await withGemini(said("Yarın ne dersler var?"), async () => (await voice(geminiEnv(ai), "?yazi=1&son=1")).json());
  assert.deepEqual(res, { text: "Yarın ne dersler var?" });
  assert.equal(ai.calls.length, 0);
  assert.equal(sent[0].headers["X-Goog-Api-Key"], "gizli-anahtar");
  assert.doesNotMatch(sent[0].url + JSON.stringify(sent[0].body), /gizli-anahtar/);
  assert.equal(sent[0].body.store, false);
  const cfg = sent[0].body.generation_config.transcription_config;
  assert.deepEqual(cfg.language_codes, ["tr-TR"]);
  for (const w of ["PHYS101", "Aklımda", "Fizik"]) assert.ok(cfg.custom_vocabulary.includes(w), w);
  const talk = await withGemini(said("Teşekkürler Jarvis."), async () => (await voice(geminiEnv(fakeAi("x")))).json());
  assert.equal(talk.res.text, "Teşekkürler Jarvis.");
  assert.equal(talk.res.end, true);
});

test("gemini: önizleme Google'a gitmez; sessizlik boş döner, Whisper'a sorulmaz", async () => {
  const live = await withGemini(said("x"), async () => (await voice(geminiEnv(fakeAi("saat kaç")), "?yazi=1")).json());
  assert.deepEqual([live.res.text, live.sent.length], ["saat kaç", 0]);
  const ai = fakeAi("Altyazı M.K."), quiet = await withGemini(Response.json({ status: "completed" }), async () => (await voice(geminiEnv(ai), "?yazi=1&son=1")).json());
  assert.match(quiet.res.error, /bir şey duyamadım/);
  assert.equal(ai.calls.length, 0);
});

test("gemini: sınır, kopma ya da yarım cevapta Whisper dinler; kayda anahtar ve cevap gövdesi yazılmaz", async () => {
  const real = console.error, logged = [];
  console.error = (...a) => logged.push(a.join(" "));
  try {
    for (const bad of [new Response("GIZLI gövde", { status: 429 }), new Error("bağlantı düştü"), Response.json({ status: "failed" }),
      new Response('{"steps":[{"text":GIZLI mesaj'), said(42)]) {
      const got = await withGemini(bad, async () => (await voice(geminiEnv(fakeAi("saat kaç")), "?yazi=1&son=1")).json());
      assert.equal(got.res.text, "saat kaç");
      const talk = await withGemini(bad, async () => (await voice(geminiEnv(fakeAi("teşekkürler")))).json());
      assert.equal(talk.res.end, true);
    }
  } finally { console.error = real; }
  assert.match(logged.join(), /Gemini canlı 429/);
  assert.doesNotMatch(logged.join(), /GIZLI|gizli-anahtar/);
});

test("gemini: anahtar kurulumda Cloudflare'e taşınır", () => {
  const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
  assert.match(read(".github/workflows/deploy-worker.yml"), /GEMINI_API_KEY: \$\{\{ secrets\.GEMINI_API_KEY \}\}/);
  assert.match(read("scripts/deploy_worker.sh"), /--arg GEMINI_API_KEY "\$\{GEMINI_API_KEY:-\}"/);
});

test("gemini: kelime listesi kısa ve tekrarsız; bozuk ders kaydı listeyi bozmaz", async () => {
  const list = speechTerms({ Pazar: [{ code: "PHYS101" }] }, { PHYS101: "Fizik", A: null, B: " ", C: 5, D: "Fizik" });
  assert.deepEqual(list.slice(0, 2), ["PHYS101", "Fizik"]);
  assert.equal(new Set(list).size, list.length);
  assert.ok(list.every((w) => typeof w === "string" && w && w === w.trim()));
  assert.ok(speechTerms({}).length <= 110, "uzun liste sonucu bozuyor (sozluk.js)");
  const env = { ...geminiEnv(fakeAi("x")), KV: fakeKv({ [PANEL_KEY]: "panel-anahtar", "cache:coursenames": "bozuk" }) };
  const { res } = await withGemini(said("saat kaç"), async () => (await voice(env, "?yazi=1&son=1")).json());
  assert.deepEqual(res, { text: "saat kaç" });
});

// Canlı modelin sahte bağlantısı: script(mesaj, soket) her gelen mesaja cevap verir
function fakeLive(script) {
  const on = {}, sent = [], ws = {
    closed: 0, accept() {}, close() { ws.closed++; }, addEventListener: (t, fn) => { on[t] = fn; },
    send(raw) { const m = JSON.parse(raw); sent.push(m); queueMicrotask(() => script(m, ws)); },
    emit: (o) => on.message({ data: new TextEncoder().encode(JSON.stringify(o)).buffer }), drop: (code) => on.close({ code }),
  };
  return { ws, sent };
}
async function withLive(live, run) {
  const real = globalThis.fetch, urls = [];
  globalThis.fetch = async (url, init) => {
    urls.push([String(url), init.headers]);
    return String(url).includes("/ws/") ? { status: 101, webSocket: live?.ws ?? null } : new Response("", { status: 429 });
  };
  try { return { res: await run(), urls }; } finally { globalThis.fetch = real; }
}
const quietly = async (run) => { const real = console.error; console.error = () => {}; try { return await run(); } finally { console.error = real; } };

test("gemini: günlük hak bitince canlı model yazar; ses parçaları eksiksiz, anahtar adreste değil", async () => {
  const live = fakeLive((m, ws) => {
    if (m.setup) ws.emit({ setupComplete: {} });
    if (m.realtimeInput?.activityEnd) { ws.emit({ serverContent: { inputTranscription: { text: "Yarın ne" } } }); ws.emit({ serverContent: { inputTranscription: { text: " dersler var?" }, generationComplete: true } }); }
  });
  const wav = new Uint8Array(100000).map((_, i) => i % 251), audio = Buffer.from(wav).toString("base64");
  const seen = [], text = await geminiLive(async (url, init) => { seen.push(url, init.headers); return { status: 101, webSocket: live.ws }; }, "gizli-anahtar", audio, ["Aklımda"]);
  assert.equal(text, "Yarın ne dersler var?");
  assert.doesNotMatch(seen[0] + JSON.stringify(live.sent), /gizli-anahtar/);
  assert.equal(seen[1]["X-Goog-Api-Key"], "gizli-anahtar");
  assert.deepEqual(live.sent[0].setup.inputAudioTranscription, { languageCodes: ["tr-TR"], customVocabulary: ["Aklımda"] });
  const parts = live.sent.filter((m) => m.realtimeInput?.audio).map((m) => Buffer.from(m.realtimeInput.audio.data, "base64"));
  assert.ok(parts.length > 1 && parts.every((x) => x.length % 2 === 0));
  assert.deepEqual(Buffer.concat(parts), Buffer.from(wav.subarray(48)));
  assert.ok(live.ws.closed > 0);
});

test("gemini: 429'da canlı modele geçilir, o da kapanırsa Whisper dinler; başka hatada canlı model denenmez", async () => {
  const ok = fakeLive((m, ws) => { if (m.setup) ws.emit({ setupComplete: {} }); if (m.realtimeInput?.activityEnd) ws.emit({ serverContent: { inputTranscription: { text: "Saat kaç?" }, generationComplete: true } }); });
  const ai = fakeAi("yanlış"), good = await withLive(ok, async () => (await voice(geminiEnv(ai), "?yazi=1&son=1")).json());
  assert.deepEqual([good.res, ai.calls.length, good.urls.length], [{ text: "Saat kaç?" }, 0, 2]);
  await quietly(async () => {
    for (const live of [fakeLive((m, ws) => ws.drop(1011)), null]) {
      const { res } = await withLive(live, async () => (await voice(geminiEnv(fakeAi("saat kaç")), "?yazi=1&son=1")).json());
      assert.equal(res.text, "saat kaç");
    }
    const other = await withGemini(new Response("", { status: 503 }), async () => (await voice(geminiEnv(fakeAi("saat kaç")), "?yazi=1&son=1")).json());
    assert.deepEqual([other.res.text, other.sent.length], ["saat kaç", 1]);
  });
});

test("gemini: canlı model söz duymazsa boş döner", async () => {
  const live = fakeLive((m, ws) => { if (m.setup) ws.emit({ setupComplete: {} }); if (m.realtimeInput?.activityEnd) ws.emit({ voiceActivity: { type: "ACTIVITY_END" } }); });
  assert.equal(await geminiLive(async () => ({ status: 101, webSocket: live.ws }), "k", "A".repeat(200), []), "");
});
