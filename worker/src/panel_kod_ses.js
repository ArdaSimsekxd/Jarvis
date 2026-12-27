// Konuşma modu, sesli cevap, ses seçimi ve mesaj gönderme.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
export const PANEL_JS_SES = String.raw`  // ---------- konuşma modu: bir dokunuşla başlar; Jarvis sustuğunu anlar, cevabı sesli söyler ve yeniden dinler ----------
  function beginConvo() {
    if (!rec) return;
    convo = { ac: rec.ac };
    rec.auto = true;
    document.body.classList.add("talking");
    micState(CONVO_HINT);
  }
  function endConvo(msg) {
    var c = convo;
    convo = null;
    document.body.classList.remove("talking");
    if (rec) stopRec(false);
    else if (c) closeAc(c.ac);
    if (talking) hush(true);
    if (msg !== undefined) micState(msg);
  }
  // Üstteki küreye dokununca konuşma başlar; konuşurken dokununca biter
  function coreTap() {
    if (convo) { endConvo("Konuşmayı kapattım."); return; }
    if (voiceBusy) return;
    wakeSpeech();
    startRec();
    beginConvo();
  }
  // Mikrofon: dokun, konuş, yeniden dokun. Söylenen yazma çubuğuna yazılır; Jarvis'e ancak gönder'e basınca gider.
  // Konuşma modunda: Jarvis konuşurken dokunmak sözünü keser ve dinlemeye geçer; dinlerken ya da düşünürken dokunmak bitirir.
  var sentAt = 0, micAt = 0;
  // Kayıt bitince mikrofonun yerine gönder kayar; aynı dokunuş mesajı göndermesin
  $("chatForm").addEventListener("click", function (ev) {
    if (Date.now() - micAt < 700 && ev.target.closest(".send")) ev.preventDefault();
  });
  $("mic").addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    micAt = Date.now();
    if (micAt - sentAt < 700) return;   // gönderince aynı yere mikrofon gelir; çift dokunuş kaydı başlatmasın
    if (convo) {
      if (talking) hush();   // okuma biter, konuşma modu yeniden dinler
      else endConvo("Konuşmayı kapattım.");
      return;
    }
    if (rec) { stopRec(true); return; }
    if (voiceBusy) return;
    wakeSpeech();
    startRec();
  });
  $("mic").addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
  $("core").addEventListener("click", function (ev) {
    if (core.dragged()) return;
    core.burst(ev);
    coreTap();
  });
  $("coreMini").addEventListener("click", coreTap);
  // Uygulamadan çıkınca konuşma kapanır (mikrofon arka planda açık kalmasın)
  document.addEventListener("visibilitychange", function () { if (document.hidden && (convo || rec)) { endConvo(""); if (rec) stopRec(false); } });

  // ---------- sesli cevap: Google'ın Türkçe sesi (Jarvis'te anahtar varsa), yoksa telefonun kendi Türkçe sesi ----------
  var VOICE = "jarvis-ses", VOICE_NAME = "jarvis-sesi", voiceOn = true, voiceName = "";
  try { voiceOn = localStorage.getItem(VOICE) !== "0"; voiceName = localStorage.getItem(VOICE_NAME) || ""; } catch (e) {}
  var synth = window.speechSynthesis || null, Utter = window.SpeechSynthesisUtterance || null, sayTimer = null, sayEnd = null, talking = false, speechReady = false;
  var cloud = [], CLOUD = "google:";   // Google sesleri /panel/api'den gelir (voices)
  // Google sesini çalan tek ses öğesi: iPhone onu bir dokunuşun içinde bir kez çaldırınca sonradan da çalar
  var player = typeof Audio === "function" ? new Audio() : null, playerReady = false;
  function trVoices() {
    return synth ? synth.getVoices().filter(function (v) { return /^tr/i.test(v.lang); }) : [];
  }
  // Seçenekler: önce Google sesleri, sonra telefonun Türkçe sesleri
  function voiceList() {
    var out = [];
    if (player) cloud.forEach(function (n) { out.push({ id: CLOUD + n, name: n + " (Google)", cloud: n }); });
    trVoices().forEach(function (v) { out.push({ id: v.name, name: v.name, dev: v }); });
    return out;
  }
  // Seçilen ses; yoksa Google'ın ilk sesi, o da yoksa telefonun en kaliteli Türkçe sesi (Gelişmiş/Premium/Natural)
  function pickVoice() {
    var list = voiceList(), i;
    for (i = 0; i < list.length; i++) if (list[i].id === voiceName) return list[i];
    for (i = 0; i < list.length; i++) if (list[i].cloud) return list[i];
    for (i = 0; i < list.length; i++) if (/premium|enhanced|geli[sş]mi[sş]|y[uü]ksek|natural/i.test(list[i].name + " " + (list[i].dev.voiceURI || ""))) return list[i];
    return list[0] || null;
  }
  // Sesli cevap açıkken seçili Google sesi: Jarvis cevabın sesini aynı yanıtta gönderir (ayrı istek beklenmez)
  function cloudVoice() { var v = voiceOn && pickVoice(); return (v && v.cloud) || ""; }
  function setCloud(list) {
    var next = Array.isArray(list) ? list.filter(function (x) { return typeof x === "string"; }) : [];
    if (next.join() === cloud.join()) return;
    cloud = next;
    voiceLabels();
  }
  // iPhone sesi ancak bir dokunuşun içinde ilk kez başlatır: telefonun sesi boş bir sözle, ses öğesi kısa bir sessizlikle açılır
  function wakeSpeech() {
    if (talking) hush();
    if (player && !playerReady) {
      playerReady = true;
      try { player.src = URL.createObjectURL(wav([new Float32Array(1600)], 16000)); var p = player.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    }
    if (!synth || !Utter || speechReady) return;
    var u = new Utter(" ");
    u.volume = 0;
    synth.speak(u);
    speechReady = true;
  }
  // Okumayı keser. Okumanın devamı (done) çağrılır; skip verilirse çağrılmaz.
  function hush(skip) {
    var f = sayEnd;
    sayEnd = null;
    clearTimeout(sayTimer);
    if (synth) synth.cancel();
    if (player) { try { player.pause(); } catch (e) {} }
    if (f) f(skip);
  }
  // Cevabı okur; bitince done çağrılır. audio: Jarvis'in cevapla birlikte gönderdiği Google sesi (base64 MP3)
  // MP3 dalgasını ayrı çöz. Çalar ve ses çıkışı, ölçüm desteklenmese bile aynı şekilde çalışır.
  var voiceWave=null;
  // Ses bantları (0..1): pes 300 Hz altı (nefes), orta 300-2000 Hz (konuşmanın gövdesi), tiz 2000 üstü (s, ş, ç).
  // MP3 zaten measureSpeech'te çözülüyor; 20 ms'lik dilimlerin bantları bir kez, tek geçişte çıkarılır (çalmayı geciktirmez).
  function voiceEnvelope(d, r) {
    var win = Math.max(1, Math.round(r * 0.02)), out = [], lp = 0, lp2 = 0, mx = [0.001, 0.001, 0.001];
    var aL = 1 - Math.exp(-2 * Math.PI * 300 / r), aH = 1 - Math.exp(-2 * Math.PI * 2000 / r);
    for (var i = 0; i + win <= d.length; i += win) {
      var sl = 0, sm = 0, sh = 0;
      for (var j = i; j < i + win; j++) {
        var v = d[j];
        lp += aL * (v - lp); lp2 += aH * (v - lp2);
        sl += lp * lp; sm += (lp2 - lp) * (lp2 - lp); sh += (v - lp2) * (v - lp2);
      }
      var o = [Math.sqrt(sl / win), Math.sqrt(sm / win), Math.sqrt(sh / win)];
      for (var q = 0; q < 3; q++) if (o[q] > mx[q]) mx[q] = o[q];
      out.push(o);
    }
    // En yüksek dilime göre ölçeklenir: her ses ve hızda çekirdek aynı genişlikte hareket eder
    return out.map(function (o) { return [o[0] / mx[0], o[1] / mx[1], o[2] / mx[2]]; });
  }
  // Çalan anın bantları; Google sesi çalmıyorsa ya da çözülemediyse null (telefonun kendi sesinde eski salınım kalır)
  function speechBands(){
    if(!voiceWave || !voiceWave.bands || !player || player.paused) return null;
    var o=voiceWave.bands[Math.min(voiceWave.bands.length-1,Math.floor(player.currentTime/0.02))];
    return o ? [o[0]*0.9,o[1]*0.85,o[2]*0.7] : null;
  }
  function speechLevel(){
    if(!voiceWave || !player || player.paused) return 0;
    var start=Math.floor(player.currentTime*voiceWave.rate), samples=voiceWave.samples;
    var sum=0;
    for(var i=start;i<start+320 && i<samples.length;i+=4) sum+=samples[i]*samples[i];
    return Math.min(1,Math.sqrt(sum/80)*6);
  }
  async function measureSpeech(mp3,end){
    try {
      if(!window.OfflineAudioContext || !mp3 || mp3.length>3000000) return;
      var bytes=Uint8Array.from(atob(mp3),function(ch){return ch.charCodeAt(0);});
      var decoder=new window.OfflineAudioContext(1,1,16000);
      var buffer=await decoder.decodeAudioData(bytes.buffer);
      var samples=buffer.getChannelData(0);
      if(sayEnd===end && player && !player.paused) voiceWave={samples:samples,rate:buffer.sampleRate,bands:voiceEnvelope(samples,buffer.sampleRate)};
    } catch(e) { /* Tarayıcı MP3 çözemezse temel konuşma hareketi sürer. */ }
  }
  function say(text, done, audio, mark) {
    var finished = false;
    function started() { if (!finished && sayEnd === end) playbackStart(mark); }
    function end(skip) {
      if (finished) return;
      finished = true; talking = false; voiceWave=null;
      if (sayEnd === end) sayEnd = null;
      clearTimeout(sayTimer);
      if (player) { player.onplaying = null; player.onended = null; player.onerror = null; }
      if (document.body.classList.contains("j-talk")) jarvis("idle");
      if (done && skip !== true) done();
    }
    var v = pickVoice(), cloudName = v && v.cloud;
    if (!text || (!cloudName && (!synth || !Utter))) { jarvis("speak"); end(); return; }
    hush(true);
    talking = true;
    sayEnd = end;
    jarvis("talk");
    if (cloudName) cloudSay(String(text), cloudName, end, audio, started); else devSay(String(text), v && v.dev, end, started);
  }
  // Telefonun sesi: cümle cümle okur (uzun tek parça iPhone'da yarıda kesilebiliyor)
  function devSay(text, voice, end, started) {
    var parts = (text.match(/[^.!?…\n]+[.!?…]*/g) || []).map(function (p) { return p.trim(); }).filter(Boolean);
    if (!synth || !Utter || !parts.length) { end(); return; }
    parts.forEach(function (p, i) {
      var u = new Utter(p);
      u.lang = voice ? voice.lang : "tr-TR";
      u.rate = 1.1;   // telefonun sesi de varsayılan hızda ağır kalıyor
      if (voice) u.voice = voice;
      u.onboundary=function(){if(sayEnd===end) core.word();};
      if (i === 0) u.onstart = started;
      if (i === parts.length - 1) { u.onend = end; u.onerror = end; }
      synth.speak(u);
    });
    // iPhone bazen bitiş haberini vermez: tahmini süre dolunca yine devam edilir
    clearTimeout(sayTimer);
    sayTimer = setTimeout(end, 3000 + text.length * 90);
  }
  // Google sesi: MP3'ü Jarvis hazırlar, ses öğesi çalar. Gelmezse ya da çalınamazsa telefonun sesi okur.
  function cloudSay(text, name, end, audio, started) {
    var gone = false;
    function fallback() {
      if (gone || sayEnd !== end) return;
      gone = true;
      if (player) { player.onended = null; player.onerror = null; try { player.pause(); } catch (e) {} }
      if (player) player.onplaying = null;
      devSay(text, null, end, started);
    }
    function start(mp3) {
      if (gone || sayEnd !== end) return;   // bu arada susturuldu ya da telefonun sesine geçildi
      if (!mp3) { fallback(); return; }
      clearTimeout(sayTimer);
      player.onplaying = function(){started(); measureSpeech(mp3,end);};
      player.onended = function () { end(); };
      player.onerror = fallback;
      player.src = "data:audio/mpeg;base64," + mp3;
      var p = player.play();
      if (p && p.catch) p.catch(fallback);
      sayTimer = setTimeout(end, 5000 + text.length * 110);   // bitiş haberi gelmezse
    }
    if (audio) { start(audio); return; }
    sayTimer = setTimeout(fallback, 12000);
    fetch("/panel/say", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ text: text, voice: name }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (r) { start(r && r.audio); })
      .catch(fallback);
  }
  function voiceLabels() {
    $("voiceReply").textContent = "Sesli cevap: " + (voiceOn ? "açık" : "kapalı");
    $("mute").classList.toggle("off", !voiceOn);
    $("mute").setAttribute("aria-pressed", voiceOn ? "false" : "true");
    $("mute").title = voiceOn ? "Sesli cevap açık: susturmak için dokun" : "Sesli cevap kapalı: açmak için dokun";
    var v = pickVoice();
    $("voicePick").textContent = "Ses: " + (v ? v.name : synth ? "Türkçe ses yok" : "desteklenmiyor");
  }
  function toggleVoice() {
    voiceOn = !voiceOn;
    try { localStorage.setItem(VOICE, voiceOn ? "1" : "0"); } catch (e) {}
    if (!voiceOn && talking) hush();
    voiceLabels();
  }
  $("voiceReply").addEventListener("click", toggleVoice);
  $("mute").addEventListener("click", toggleVoice);
  // Sesler arasında sırayla geçer ve yeni sesle kısa bir örnek okur
  $("voicePick").addEventListener("click", function () {
    var list = voiceList(), now = pickVoice(), cur = -1, i;
    if (!list.length) { voiceLabels(); return; }
    for (i = 0; i < list.length; i++) if (now && list[i].id === now.id) cur = i;
    voiceName = list[(cur + 1) % list.length].id;
    try { localStorage.setItem(VOICE_NAME, voiceName); } catch (e) {}
    voiceLabels();
    wakeSpeech();
    say("Merhaba, ben Jarvis. Bu sesle konuşacağım.");
  });
  if (synth && synth.addEventListener) synth.addEventListener("voiceschanged", voiceLabels);
  voiceLabels();

  function ask(payload, waitText) {
    showChat();
    var waiting = bubble("bot", waitText || "Düşünüyorum…", "wait");
    pending++;
    jarvis("think");
    return fetch("/panel/chat", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { if (r.status === 401) throw new Error("yetki"); return r.json(); })
      .then(function (r) {
        waiting.remove();
        (r.replies && r.replies.length ? r.replies : ["Tamam."]).forEach(function (h) { bubble("bot", h); remember("bot", h); });
        if (payload.sesli && voiceOn && r.say) say(r.say, null, r.audio); else jarvis("speak");
      })
      .catch(function (err) {
        waiting.remove();
        jarvis("idle");
        if (err.message === "yetki") return gate(RENEWED);
        bubble("bot", "Jarvis'e ulaşılamadı, biraz sonra yeniden dener misin?");
      })
      .then(function () { pending--; });
  }
  $("fitnessNow").addEventListener("click", function () { openFitness("book", -1); });
  $("transportNow").addEventListener("click", function () { openBus(""); });
  // Harcama kendi bölümünü açar; veri yalnız açılınca okunur (loadSpend)
  $("spendNow").addEventListener("click", function () { go("s-harcama", true); });
  $("taskNow").addEventListener("click", function () { go("s-gorev", true); });   // veri yalnız açılınca (loadGorev)
  // Çıkış hesabı otobüs gelişlerini okur; yalnız bu düğmeyle istenir.
  $("cikisNow").addEventListener("click", function () {
    var b = $("cikisNow"), out = $("cikisText");
    if (b.disabled) return;
    b.disabled = true; out.textContent = "Otobüslere bakıyorum…";
    fetch("/panel/cikis", { method: "POST", headers: { Authorization: "Bearer " + key } })
      .then(function (res) { if (!res.ok) throw new Error("http"); return res.json(); })
      .then(function (r) { out.textContent = r.text || ""; })
      .catch(function () { out.textContent = "Çıkış saatini şu an hesaplayamadım, biraz sonra yeniden dener misin?"; })
      .finally(function () { b.disabled = false; });
  });
  $("guideNow").addEventListener("click", function () {
    var b = $("guideNow"), text = "Şimdi ne yapayım?";
    if (b.disabled) return;
    b.disabled = true;
    bubble("me", text); remember("me", text);
    ask({ text: text }, "Programına bakıyorum…").finally(function () { b.disabled = false; });
  });
  // Mikrofonla yazılan mesaj gönderilince cevabı da sesli okunur ("Sesli cevap" açıksa)
  $("chatInput").addEventListener("input", function () { if (!String($("chatInput").value || "").trim()) dictated = false; });
  $("chatForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var input = $("chatInput"), text = input.value.trim(), spoke = dictated && voiceOn;
    if (!text) return;
    dictated = false;
    sentAt = Date.now();
    if (spoke) wakeSpeech();   // gönder dokunuşunun içinde: iPhone cevabı sonra sesli okuyabilsin
    input.value = "";
    input.placeholder = "Jarvis'e yaz…";
    if (wide()) input.focus();   // gönder düğmesi gizlenince odak kaybolmasın; telefonda klavye açılmasın
    showChat();
    bubble("me", text); remember("me", text);
    if (core.shown()) core.absorb($("chatInput").getBoundingClientRect());
    ask(spoke ? { text: text, sesli: true, ses: cloudVoice() || undefined } : { text: text });
  });`;
