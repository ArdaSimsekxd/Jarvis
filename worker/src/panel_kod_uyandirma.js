// Uyandırma sözü, mikrofon ve sesli komut kaydı.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
export const PANEL_JS_UYANDIRMA = String.raw`  // ---------- uyandırma sözü: masaüstünde açık sekmede "Jarvis" denince konuşma modu başlar; ses tarayıcıdan çıkmaz ----------
  var UY = "jarvis-uyandirma", uyOn = false, uyTried = false, uyDet = null, uyKeep = [], uyKeepN = 0, uyClip = null, uyTimer = null;
  var uyStream = null, uyAc = null, uyProc = null, uyResume = null, uyGen = 0, uySes = false;
  function uyLabel() { $("wakeBtn").textContent = "Uyandırma sözü: " + (uySes ? "ses programında" : uyOn ? "açık" : "kapalı"); }
  // jarvis-ses bağlıyken "Jarvis"i o dinler; sayfa susar ki aynı söze iki cevap gelmesin. Program kapanınca seçim geri gelir.
  function uyYield(on) {
    if (on === uySes) return;
    uySes = on;
    if (on) { if (uyOn) uyStop(); else uyLabel(); return; }
    var saved = null;
    try { saved = localStorage.getItem(UY); } catch (e) {}
    if (saved === "1" && uyDet) uyStart(); else uyLabel();
  }
  function uyHideWrong() { clearTimeout(uyTimer); $("wakeWrong").hidden = true; }
  function uyStop() {
    uyOn = false; uyGen++; uyLabel(); uyHideWrong();
    if (uyResume) { document.removeEventListener("pointerdown", uyResume); document.removeEventListener("keydown", uyResume); uyResume = null; }
    try { if (uyProc) { uyProc.onaudioprocess = null; uyProc.disconnect(); } } catch (e) {}
    try { if (uyStream) uyStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { if (uyAc) uyAc.close(); } catch (e) {}
    uyProc = uyStream = uyAc = null; uyKeep = []; uyKeepN = 0;
    if (uyDet) uyDet.reset();
  }
  function uyFeed(ev) {
    // Konuşma, kayıt, okuma ya da gizli sekme sürerken dinlenmez (Jarvis'in kendi sesi ve sohbet tetiklemesin)
    if (rec || convo || voiceBusy || document.hidden || document.body.classList.contains("j-speak")) { uyDet.reset(); uyKeep = []; uyKeepN = 0; return; }
    var c = new Float32Array(ev.inputBuffer.getChannelData(0));
    uyKeep.push(c); uyKeepN += c.length;
    while (uyKeep.length > 1 && uyKeepN - uyKeep[0].length >= 48000) uyKeepN -= uyKeep.shift().length;
    if (!uyDet.push(c)) return;
    uyClip = uyKeep.slice();   // "Yanlış uyandı" için son ~3 saniye
    coreTap();
    $("wakeWrong").hidden = false;
    clearTimeout(uyTimer);
    uyTimer = setTimeout(uyHideWrong, 10000);
  }
  function uyStart() {
    var my = ++uyGen;   // hızlı aç-kapa-aç: eski isteğin akışı geç gelirse bırakılır
    uyOn = true; uyLabel();
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
      if (my !== uyGen || !uyOn) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      var AC = window.AudioContext || window.webkitAudioContext;
      uyStream = stream;
      uyAc = new AC({ sampleRate: 16000 });
      uyProc = uyAc.createScriptProcessor(2048, 1, 1);
      uyProc.onaudioprocess = uyFeed;
      uyAc.createMediaStreamSource(stream).connect(uyProc);
      uyProc.connect(uyAc.destination);
      if (uyAc.state === "suspended") {
        // Tarayıcı ses bağlamını ilk dokunuşa kadar askıda tutabilir
        uyResume = function () {
          document.removeEventListener("pointerdown", uyResume); document.removeEventListener("keydown", uyResume);
          uyResume = null;
          if (uyAc) uyAc.resume();
        };
        document.addEventListener("pointerdown", uyResume);
        document.addEventListener("keydown", uyResume);
      }
    }).catch(function (e) {
      if (my !== uyGen) return;
      uyStop();
      if (e && e.name === "NotAllowedError") {
        try { localStorage.setItem(UY, "0"); } catch (x) {}
        note("Uyandırma sözü için mikrofon izni gerekli.");
      } else note("Uyandırma sözü başlatılamadı (" + ((e && e.name) || "bilinmeyen hata") + ").");
    });
  }
  $("wakeBtn").addEventListener("click", function () {
    if (uySes) { note("\"Jarvis\" sözünü bilgisayardaki ses programı dinliyor."); return; }
    if (uyOn) uyStop(); else uyStart();
    try { localStorage.setItem(UY, uyOn ? "1" : "0"); } catch (e) {}
  });
  $("wakeWrong").addEventListener("click", function () {
    var clip = uyClip;
    uyHideWrong();
    if (convo) endConvo("");   // yanlışlıkla başlayan konuşma sürmesin
    if (!clip) return;
    // Kayıt yalnızca bu cihaza iner; sunucuya gitmez
    var a = document.createElement("a"), u = URL.createObjectURL(wav(clip, 16000));
    a.href = u;
    a.download = "yanlis-uyanma-" + new Date().toISOString().replace(/[:.]/g, "-") + ".wav";
    a.click();
    setTimeout(function () { try { URL.revokeObjectURL(u); } catch (e) {} }, 4000);
  });
  // Giriş yapıldıktan sonra bir kez: masaüstünde (fare var, iPhone değil) ve model sunucuda varsa düğme görünür
  function uyBoot() {
    if (uyTried) return;
    uyTried = true;
    $("wakeBtn").hidden = true;
    var hover = false;
    try { hover = !!(window.matchMedia && window.matchMedia("(hover: hover)").matches); } catch (e) {}
    if (IOS || !hover || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    fetch("/panel/uyandirma", { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var m = j && wakeModel(j);
        if (!m || typeof m.threshold !== "number" || !isFinite(m.threshold)) return;
        uyDet = wakeDetector(m);
        $("wakeBtn").hidden = false; uyLabel();
        var saved = null;
        try { saved = localStorage.getItem(UY); } catch (e) {}
        if (saved === "1" && !uySes) uyStart();
      })
      .catch(function () {});
  }
  function micState(t) { $("micState").textContent = t || ""; }
  // Menüden yapılan işlerin sonucu (bildirimler, telefonumu bul): yazma çubuğunun üstünde kısa bir süre görünür
  var noteTimer = null;
  function note(t, keep) {
    micState(t);
    clearTimeout(noteTimer);
    if (!keep) noteTimer = setTimeout(function () { if ($("micState").textContent === t) micState(""); }, 9000);
  }
  // Kısık kaydı yükselten çarpan: Whisper'ın sessizlik süzgeci kısık sözü "boş" sayıp atıyor. Tek bir tıkırtı ölçüyü bozmasın
  // diye tepe yerine örneklerin en yüksek binde birine bakılır. Sesi hiç kısmaz.
  function gain(a) {
    var s = new Float32Array(Math.ceil(a.length / 4)), i;
    for (i = 0; i < s.length; i++) s[i] = Math.abs(a[i * 4]);
    s.sort();
    return Math.max(1, Math.min(20, 0.5 / Math.max(1e-6, s[Math.floor(s.length * 0.999)] || 0)));
  }
  function wav(chunks, rate, boost) {   // boost: konuşma kaydı; uyandırma örneği ve zil olduğu gibi kalır
    var n = 0, i, j;
    for (i = 0; i < chunks.length; i++) n += chunks[i].length;
    var all = new Float32Array(n), at = 0;
    for (i = 0; i < chunks.length; i++) { all.set(chunks[i], at); at += chunks[i].length; }
    var ratio = rate / 16000, len = Math.floor(n / ratio), out = new Float32Array(len), pcm = new Int16Array(len);
    for (i = 0; i < len; i++) {
      var from = Math.floor(i * ratio), to = Math.min(n, Math.floor((i + 1) * ratio)), sum = 0, c = 0;
      for (j = from; j < to; j++) { sum += all[j]; c++; }
      out[i] = c ? sum / c : 0;
    }
    var g = boost ? gain(out) : 1;
    for (i = 0; i < len; i++) {
      var v = Math.max(-1, Math.min(1, out[i] * g));
      pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    var buf = new ArrayBuffer(44 + pcm.length * 2), d = new DataView(buf);
    function str(o, t) { for (var k = 0; k < t.length; k++) d.setUint8(o + k, t.charCodeAt(k)); }
    str(0, "RIFF"); d.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 16000, true);
    d.setUint32(28, 32000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, "data"); d.setUint32(40, pcm.length * 2, true);
    for (i = 0; i < pcm.length; i++) d.setInt16(44 + i * 2, pcm[i], true);
    return new Blob([buf], { type: "audio/wav" });
  }
  // Kaydı 16 kHz'e tarayıcının kendi örnekleyicisiyle indirir ve 90 Hz altındaki uğultuyu süzer (daha temiz ses, Whisper daha iyi
  // anlar); olmazsa wav() ortalar
  function encode(chunks, rate) {
    var OAC = window.OfflineAudioContext;
    if (!OAC) return Promise.resolve(wav(chunks, rate, true));
    try {
      var n = 0, at = 0, i;
      for (i = 0; i < chunks.length; i++) n += chunks[i].length;
      var oc = new OAC(1, Math.max(1, Math.ceil(n * 16000 / rate)), 16000), buf = oc.createBuffer(1, n, rate), ch = buf.getChannelData(0);
      for (i = 0; i < chunks.length; i++) { ch.set(chunks[i], at); at += chunks[i].length; }
      var s = oc.createBufferSource();
      s.buffer = buf;
      var last = s;
      for (i = 0; i < 2; i++) { var hp = oc.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 90; last.connect(hp); last = hp; }
      last.connect(oc.destination); s.start(0);
      return oc.startRendering().then(function (out) { return wav([out.getChannelData(0)], 16000, true); }, function () { return wav(chunks, rate, true); });
    } catch (e) { return Promise.resolve(wav(chunks, rate, true)); }
  }
  // Ses düzeyi (kök ortalama kare; her 4. örnek yeter)
  function level(data) {
    var s = 0, n = 0;
    for (var i = 0; i < data.length; i += 4) { s += data[i] * data[i]; n++; }
    return n ? Math.sqrt(s / n) : 0;
  }
  // Konuşma modunda sessizliği dinler. Eşik, kaydın en sessiz anına göre ayarlanır (oda gürültüsü).
  // Mikrofon açılırken çıkan patlama (ilk OPEN_MS) söz sayılmaz.
  // Temiz sessizlikte erken bitir. Uzun duraksama veya arka plan sesi varsa bir saniyeyi koru.
  // İsteğe bağlı ölçüm. Yalnızca bu sayfanın belleğinde beş süre tutulur.
  var measure = null;
  $("voiceMeasure").addEventListener("click", function () {
    measure = measure ? null : { times: [] };
    $("voiceMeasure").setAttribute("aria-pressed", measure ? "true" : "false");
    $("voiceMeasure").textContent = measure ? "Ölçümü durdur ve temizle" : "Yanıt süresini ölç · 5 tur";
    $("voiceStats").hidden = !measure;
    $("voiceStats").textContent = measure ? "Sesli cevabı açıp konuşma modunda 5 tur konuş. Oynatma başlangıcı ölçülür." : "";
  });
  function markSpeech(r) {
    if (measure && measure.times.length < 5) r.lastSpeech = { session: measure, at: performance.now() };
  }
  function playbackStart(mark) {
    if (!mark || mark.session !== measure || mark.used || measure.times.length >= 5) return;
    mark.used = true;
    var times = measure.times;
    times.push(Math.round(performance.now() - mark.at));
    var full = times.length === 5;
    $("voiceStats").textContent = times.length + "/5 · " + times.join(" · ") + " ms" +
      (full ? " · Ortanca " + times.slice().sort(function (a, b) { return a - b; })[2] + " ms" : "");
    if (full) {
      $("voiceMeasure").textContent = "Ölçümü temizle";
      $("voiceMeasure").setAttribute("aria-pressed", "false");
    }
  }
  function vad(r, v, ms) {
    r.t += ms;
    r.floor = Math.min(r.floor, v);
    var th = Math.max(VAD_MIN, r.floor * 3), open = r.t > OPEN_MS;
    // Söz mikrofon açılır açılmaz başladıysa en sessiz an da sözdür ve eşik yüksek kalır; ilk gerçek sessizlikte geriye bakılır
    if (open) r.best = Math.max(r.best || 0, Math.min(v, r.last || 0));
    r.last = open ? v : 0;
    if (v > th) {
      markSpeech(r);
      if (r.heard && r.quiet >= 400) r.pauses = true;
      r.run += ms;
      if (r.run >= 150 && open) r.heard = true;
      r.quiet = 0;
    } else {
      r.run = 0; r.quiet += ms;
      if (!r.heard && r.best > th) { r.heard = true; r.quiet = 0; }
    }
    r.silent = v < VAD_MIN / 2 ? (r.silent || 0) + ms : 0;
    if (r.heard && (r.quiet >= END_SILENCE_MS || (!r.pauses && r.silent >= QUICK_END_MS))) {
      // Yalnızca sondaki çok düşük seviyeli sesi kısalt. Son heceye en az 250 ms pay bırak.
      var trim = Math.max(0, Math.floor((r.silent - 250) / ms));
      if (trim) r.chunks.splice(-trim);
      return "send";
    }
    if (!r.heard && r.t >= NO_SPEECH_MS) return "none";
    return "";
  }
  // Jarvis konuşurken araya girildi mi: yankının kalanı tetiklemesin diye eşik yüksek, ses 0,3 saniye sürmeli
  function barged(r, v, ms) {
    r.floor = Math.min(r.floor, v);
    r.run = v > Math.max(VAD_MIN * 3, r.floor * 6) ? r.run + ms : 0;
    return r.run >= 300;
  }
  // Araya girme kaydı asıl dinlemeye döner. heard: kullanıcı araya girdi, sözünün başı kayıtta kalır; değilse Jarvis
  // sözünü bitirdi, o ana kadarki ses (Jarvis'in yankısı) atılır.
  function listen(r, heard) {
    r.barge = false;
    if (!heard) r.chunks = [];
    r.t = 0; r.run = 0; r.quiet = 0; r.silent = 0; r.pauses = false; r.heard = !!heard; r.best = 0; r.last = 0;
    clearTimeout(r.timer);   // 1 dakikalık sınır Jarvis'in konuştuğu süreyi saymasın
    r.timer = setTimeout(function () { if (rec === r) stopRec(true); }, MAX_REC_MS);
    jarvis("listen");
    micState(CONVO_HINT);
  }
  function closeAc(ac) { try { var p = ac.close(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  // reuse: konuşma modunda bir önceki turun ses bağlamı (iPhone yeni bağlamı ancak bir dokunuşun içinde açar)
  // barge: Jarvis konuşurken açılan kayıt; yalnızca araya girilip girilmediğini dinler (listen ile asıl dinlemeye döner)
  // Aynı Whisper yolundan yalnızca yazı iste. Ara sonuçlar komut veya sohbet kaydı olmaz.
  function previewSpeech(r, volume, seconds) {
    if (r.barge || r.noPreview || !key) return;
    r.elapsed = (r.elapsed || 0) + seconds;
    if (volume >= VAD_MIN) r.spoken = true;
    if (!r.spoken || r.preview || r.elapsed < 1.2) return;
    r.elapsed = 0;
    r.spoken = false;
    var end = r.chunks.length, start = r.anchor || 0;
    var control = r.preview = new AbortController();
    var timeout = setTimeout(function () { control.abort(); }, 4500);
    // Kısa bölümü bağlamıyla tekrar tanı. Uzun kayıtta her defasında başa dönme.
    var chunks = r.chunks.slice(start, end);
    Promise.resolve().then(function () {
      return encode(chunks, r.ac.sampleRate);
    }).then(function (body) {
      if (rec !== r || control.signal.aborted) return null;
      return fetch("/panel/voice?yazi=1", { method: "POST", signal: control.signal,
        headers: { Authorization: "Bearer " + key, "Content-Type": "audio/wav" }, body: body })
        .then(function (res) {
          if (!res.ok) throw new Error("preview");
          return res.json();
        });
    }).then(function (res) {
      if (rec !== r || control.signal.aborted || !res || !res.text) return;
      var words = (r.prefix || []).concat(res.text.trim().split(/\s+/));
      if (chunks.length * seconds >= 5) { r.anchor = end; r.prefix = words; }
      var box = $("micPreview"), i = 0;
      var previous = r.visible || [];
      while (i < previous.length && previous[i] === words[i]) i++;
      clearTimeout(r.wordTimer);
      function reveal() {
        if (rec !== r) return;
        r.visible = words.slice(0, ++i);
        box.textContent = r.visible.join(" ");
        box.scrollTop = box.scrollHeight;
        if (i < words.length) r.wordTimer = setTimeout(reveal, 95);
      }
      reveal();
    }).catch(function () {
      r.noPreview = true;   // Asıl kayıt ve son çözümleme devam eder.
    }).finally(function () { clearTimeout(timeout); r.preview = null; });
  }
  function startRec(reuse, barge) {
    if (rec) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !AC) { endConvo(); micState("Bu tarayıcı mikrofonu desteklemiyor."); return; }
    var ac = reuse || new AC();   // dokunuşun içinde açılmalı (iPhone)
    var me = rec = { ac: ac, chunks: [], stream: null, node: null, src: null, timer: null, auto: !!reuse, barge: !!barge, t: 0, floor: 1, run: 0, quiet: 0, heard: false };
    recStart = Date.now();
    if (!barge) micState(OPENING);
    // Tek kanal; yankı ve gürültü süzülür, kısık ses yükseltilir (Whisper daha iyi anlar)
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
      if (rec !== me) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      me.stream = stream;
      me.src = ac.createMediaStreamSource(stream);
      // Çekirdek senin sesinle hareket etsin: bantlar her karede analizörden okunur (micBands), kayda dokunmaz
      try { me.an = ac.createAnalyser(); me.an.fftSize = 1024; me.an.smoothingTimeConstant = 0.55; me.src.connect(me.an); me.freq = new Uint8Array(me.an.frequencyBinCount); } catch (e) { me.an = null; }
      me.node = ac.createScriptProcessor(4096, 1, 1);
      me.node.onaudioprocess = function (e) {
        if (rec !== me) return;
        // "Dinliyorum" ancak ses gelmeye başlayınca yazılır: daha erken konuşulursa sözün başı kayda girmiyor
        if (!me.live) {
          me.live = true;
          $("mic").classList.add("rec");
          if (!me.barge) jarvis("listen");
          // Bu arada yazılmış başka bir uyarı ("Seni duyamadım…") silinmesin
          if ($("micState").textContent === OPENING) micState(me.auto ? CONVO_HINT : "Dinliyorum… Bitince mikrofona yeniden dokun.");
        }
        var data = e.inputBuffer.getChannelData(0);
        me.chunks.push(new Float32Array(data));
        var volume = level(data);
        meter(volume);
        if (!me.auto) {
          if (!me.ended && window.AbortController) previewSpeech(me, volume, e.inputBuffer.duration);
          return;
        }
        if (me.barge) {
          // Kullanıcı konuşmaya başladı: sözünün başı (son ~0,4 sn) kalır, Jarvis susar, kayıt sürer
          if (barged(me, volume, e.inputBuffer.duration * 1000)) { me.chunks = me.chunks.slice(-5); listen(me, true); markSpeech(me); hush(); }
          return;
        }
        var heard = vad(me, volume, e.inputBuffer.duration * 1000);
        if (heard === "send") stopRec(true);
        else if (heard === "none") endConvo("Bir şey duymadım; konuşmayı kapattım.");
        else if (window.AbortController) previewSpeech(me, volume, e.inputBuffer.duration);
      };
      me.src.connect(me.node); me.node.connect(ac.destination);
      if (ac.resume) Promise.resolve(ac.resume()).catch(function () {});   // açılamazsa aşağıdaki bekçi söyler
      me.timer = setTimeout(function () { if (rec === me && !me.barge) stopRec(true); }, MAX_REC_MS);
      // Konuşma modunda mikrofon sessizce açılamadıysa (ses gelmiyorsa) beklemeden kapanır
      me.watch = setTimeout(function () {
        if (rec !== me || me.chunks.length) return;
        var msg = "Mikrofonu açamadım; konuşmak için yeniden dokun.";
        if (convo) endConvo(msg); else { cleanup(); micState(msg); }
      }, 4000);
    }).catch(function () {
      if (rec !== me) return;
      endConvo();
      cleanup();
      micState("Mikrofon izni yok. iPhone'da Ayarlar > Safari > Mikrofon'dan izin ver, sonra yeniden dene.");
    });
  }
  // Mikrofondaki sesin bantları (0..1) ya da kayıt yoksa null; bant sınırları voiceEnvelope ile aynı, oda gürültüsü düşülür
  function bandAvg(f, a, b) { var s = 0; for (var i = a; i < b; i++) s += f[i]; return s / Math.max(1, b - a) / 255; }
  function micBands() {
    var me = rec;
    if (!me || !me.an) return null;
    var f = me.freq, hz = me.ac.sampleRate / me.an.fftSize;
    var at = function (h) { return Math.max(1, Math.min(f.length, Math.round(h / hz))); };
    me.an.getByteFrequencyData(f);
    var L0 = at(90), L1 = at(300), M1 = at(2000), H1 = at(6000);
    return [Math.min(1, Math.max(0, bandAvg(f, L0, L1) - 0.18) * 2.2), Math.min(1, Math.max(0, bandAvg(f, L1, M1) - 0.12) * 2.6),
      Math.min(1, Math.max(0, bandAvg(f, M1, H1) - 0.06) * 3.2)];
  }
  // Mikrofona gelen sesin düzeyi: mikrofon tuşunun halkası ve Jarvis'in çevresindeki halka gerçek sesle büyür
  function meter(v) {
    var l = Math.min(1, v * 14);
    core.level(l);
    try { document.documentElement.style.setProperty("--lvl", l.toFixed(2)); } catch (e) {}
  }
  function cleanup() {
    var r = rec;
    rec = null;
    meter(0);
    $("mic").classList.remove("rec");
    if (document.body.classList.contains("j-listen")) jarvis("idle");
    if (!r) return null;
    clearTimeout(r.timer); clearTimeout(r.watch);
    clearTimeout(r.wordTimer);
    if (r.preview) r.preview.abort();
    $("micPreview").textContent = "";
    try { if (r.node) { r.node.disconnect(); r.node.onaudioprocess = null; } if (r.src) r.src.disconnect(); } catch (e) {}
    // Mikrofon kapanmadan iPhone sesi ahizeden kısık çalar: cevap okunmadan önce mutlaka kapatılır
    if (r.stream) r.stream.getTracks().forEach(function (t) { t.stop(); });
    var rate = r.ac.sampleRate;
    if (!convo || convo.ac !== r.ac) closeAc(r.ac);
    return { chunks: r.chunks, rate: rate, mark: r.lastSpeech };
  }
  // Elle bitirme: dokunuş anında sesin son parçası henüz tamponda; mikrofon biraz daha açık kalmazsa son hece kesilir
  function finishRec() {
    var r = rec;
    if (r.ended) return;
    if (!r.live) { stopRec(true); return; }
    r.ended = Date.now();
    micState("Yazıya çeviriyorum…");
    setTimeout(function () { if (rec === r) stopRec(true); }, TAIL_MS);
  }
  // Kayıt biter. Konuşma modunda Jarvis'e gider; mikrofon düğmesiyle alınan kayıt yalnızca yazıya çevrilir.
  function stopRec(send) {
    var took = (rec && rec.ended || Date.now()) - recStart, r = cleanup(), c = convo;
    if (!r || !send) { if (!convo) micState(""); return; }
    if (!r.chunks.length || (!convo && took < 600)) { if (convo) endConvo("Mikrofonu duyamadım; konuşmayı kapattım."); else micState("Çok kısa oldu. Mikrofona dokun, konuş, bitince yeniden dokun."); return; }
    micState(convo ? "Düşünüyorum… Bitirmek için mikrofona dokun." : "Yazıya çeviriyorum…");
    voiceBusy = true;   // kayıt hazırlanırken yeni kayıt başlamasın
    encode(r.chunks, r.rate).then(function (body) { if (c) sendVoice(body, c, r.mark); else dictate(body); });
  }
  // Mikrofon düğmesi: söylenen yazma çubuğuna yazılır, gönderilmez. Kullanıcı doğruluğunu görür, düzeltir, kendisi gönderir.
  function dictate(body) {
    jarvis("think");
    // Bağlantı askıda kalırsa mikrofon kilitlenmesin. Süre, yavaş yükleme + Gemini + yedekteki Whisper ve düzeltmeye yeter
    var control = window.AbortController ? new AbortController() : undefined;
    var limit = setTimeout(function () { if (control) control.abort(); }, 60000);
    fetch("/panel/voice?yazi=1&son=1", { method: "POST", signal: control && control.signal, headers: { Authorization: "Bearer " + key, "Content-Type": "audio/wav" }, body: body })
      .then(function (res) { if (res.status === 401) throw new Error("yetki"); return res.json(); })
      .then(function (res) {
        jarvis("idle");
        if (!res.text) { micState(res.error || "Bir şey duyamadım. Yeniden dener misin?"); return; }
        var input = $("chatInput"), was = String(input.value || "").trim();
        input.value = was ? was + " " + res.text : res.text;
        dictated = true;
        micState(res.heard ? "Duyduğum: \"" + res.heard + "\" Düzelttim; doğruysa gönder." : "Söylediğini yazdım. Doğruysa gönder, değilse düzelt.");
        if (window.matchMedia && window.matchMedia("(hover: hover)").matches) { try { input.focus(); } catch (e) {} }
      })
      .catch(function (err) {
        jarvis("idle");
        if (err.message === "yetki") return gate(RENEWED);
        micState("Sesi yazıya çeviremedim. Birazdan yeniden dener misin?");
      })
      .then(function () { clearTimeout(limit); voiceBusy = false; });
  }
  function sendVoice(body, c, mark) {
    var mine = bubble("me", "🎙 …"), waiting = bubble("bot", "Dinledim, düşünüyorum…", "wait");
    voiceBusy = true;
    pending++;
    jarvis("think");
    var ses = cloudVoice();
    // Bağlantı askıda kalırsa mikrofon kilitlenmesin. İşlem sunucuda yürümüş olabilir.
    var control = window.AbortController ? new AbortController() : undefined;
    var limit;
    var deadline = new Promise(function (_, reject) {
      limit = setTimeout(function () {
        reject(new Error("timeout"));
        if (control) control.abort();
      }, 75000);
    });
    var response = fetch("/panel/voice" + (ses ? "?ses=" + encodeURIComponent(ses) : ""), { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "audio/wav" }, signal: control && control.signal, body: body })
      .then(function (res) { if (res.status === 401) throw new Error("yetki"); return res.json(); });
    Promise.race([response, deadline])
      .then(function (res) {
        waiting.remove();
        // Boş kayıt (ör. söz başlamadan biten): konuşma hemen kapanmaz, bir kez daha dinlenir
        if (res.text) c && (c.deaf = false);
        else if (res.bos && c && convo === c && !c.deaf) {
          c.deaf = true;
          mine.remove();
          setTimeout(function () { if (convo === c && !rec) { startRec(c.ac); micState("Seni duyamadım. Yeniden söyler misin?"); } }, 250);
          return;
        }
        if (res.text) { mine.txt.textContent = "🎙 " + res.text; remember("me", "🎙 " + res.text); } else mine.remove();
        (res.replies && res.replies.length ? res.replies : [res.error || "Tamam."]).forEach(function (h) { bubble("bot", h); remember("bot", h); });
        var live = c && convo === c;   // konuşma sürüyor mu (bu arada mikrofona dokunulup kapatılmadıysa)
        if (live && !res.text) { endConvo("Seni duyamadım; konuşmayı kapattım."); return; }
        if (live) {
          // Sesle araya girme açıksa mikrofon Jarvis konuşurken de açık kalır (okumadan önce açılır: iPhone ses yolunu bir kez değiştirsin)
          var barge = bargeOn && voiceOn && !!res.say && !res.end;
          if (barge) startRec(c.ac, true);
          if (voiceOn) micState(res.end ? "" : barge ? BARGE_HINT : "Konuşuyorum… Araya girmek için mikrofona dokun.");
          // Cevap okununca yeniden dinler; "teşekkürler" dendiyse vedalaşıp kapanır. Ses kapalıysa okumadan hemen dinler.
          say(voiceOn ? res.say : "", function () {
            if (convo !== c) return;
            if (res.end) endConvo("");
            else if (rec) { if (rec.barge) listen(rec); }   // mikrofon zaten açık: Jarvis sustu, dinlemeye geçer
            else setTimeout(function () { if (convo === c && !rec) startRec(c.ac); }, 250);
          }, res.audio, mark);
        } else if (!c && voiceOn && res.say) say(res.say, null, res.audio);
        else jarvis("speak");
      })
      .catch(function (err) {
        waiting.remove(); mine.remove();
        if (c && convo === c) endConvo("");
        jarvis("idle");
        if (err.message === "yetki") return gate(RENEWED);
        bubble("bot", "Yanıtı alamadım. İşlem istediysen tekrar göndermeden önce sonucunu kontrol et.");
      })
      .finally(function () { clearTimeout(limit); voiceBusy = false; pending--; });
  }
`;
