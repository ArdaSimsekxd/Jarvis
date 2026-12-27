// Jarvis'in tepkileri ve hâlleri, zil, araya girme ayarı.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
export const PANEL_JS_TEPKI = String.raw`  // ---------- Jarvis kutulara tepki verir: imlece ve üzerine gelinen kutuya bakar, basılan kutuya uzanıp parçacık akıtır ----------
  // Basılırken Jarvis görünüyor muydu: telefonda bölüm açılınca Jarvis'in üstü kapanır, akış yine de çıkar
  var coreSeen = null;
  $("app").addEventListener("pointerdown", function () { coreSeen = core.shown(); }, true);
  $("app").addEventListener("click", function (ev) {
    var t = ev && ev.target, seen = coreSeen === null ? core.shown() : coreSeen;
    coreSeen = null;
    if (!seen || !t || !t.closest || t.closest("#core, #mic, .composer")) return;
    var hit = t.closest(".cell, button, summary, a, .row");
    if (!hit) return;
    // Bilgisayarda açık bölümün ya da sohbetin içine basılınca akış Jarvis'ten yüzeyin üstünden geçmesin: yerinde kıvılcımlanır
    if (wide() && hit.closest("#sheet, #chatlog")) core.spark(hit.getBoundingClientRect());
    else core.reach(hit.getBoundingClientRect(), hit.classList.contains("cell"));
  });
  Array.prototype.forEach.call(document.querySelectorAll(".cell"), function (c) {
    c.addEventListener("pointerenter", function (ev) {
      var r = c.getBoundingClientRect();
      core.look(r.left + r.width / 2, r.top + r.height / 2, true);
      if (ev.pointerType === "mouse") core.corners(r, true);
    });
    c.addEventListener("pointerleave", function (ev) { core.away(); if (ev.pointerType === "mouse") core.corners(c.getBoundingClientRect(), false); });
  });
  // Bilgisayarda bakışı imleci izler; imleç pencereden çıkınca kendi başına gezinir
  document.addEventListener("pointermove", function (ev) {
    if (ev.pointerType === "mouse") core.look(ev.clientX, ev.clientY, false);
    if (document.querySelector("dialog[open]")) core.feel(ev);
  });
  document.documentElement.addEventListener("mouseleave", function () { core.away(); });

  // ---------- Jarvis'in hâlleri: üstteki küre ve durum yazısı birlikte tepki verir ----------
  // talk: Jarvis sesli konuşuyor (küre "speak" gibi parlar ama okuma bitene kadar sürer)
  var J_LABEL = { listen: "Dinliyorum…", think: "Düşünüyorum…", speak: "Yanıtladı", talk: "Konuşuyor…" }, jTimer = null, isLive = false;
  var J_WORD = { listen: "Dinliyorum", think: "Düşünüyorum", speak: "Yanıtladı", talk: "Konuşuyor" };
  function stateText() {
    var t = document.body.classList.contains("j-off") ? "Bağlantı yok" : isLive ? "Canlı" : "Bağlı";
    if (pcState && pcState.paired) t += " · PC " + (pcState.online ? "açık" : "kapalı");
    return t;
  }
  function jarvis(s) {
    clearTimeout(jTimer);
    document.body.classList.remove("j-listen", "j-think", "j-speak", "j-talk");
    if (s === "talk") document.body.classList.add("j-speak", "j-talk");
    else if (s !== "idle") document.body.classList.add("j-" + s);
    $("liveText").textContent = s === "idle" ? stateText() : J_LABEL[s];
    var cs = $("coreState"), word = s === "idle" ? (document.body.classList.contains("j-off") ? "Bağlantı yok" : "Hazır") : J_WORD[s];
    if (cs.textContent !== word) { cs.textContent = word; cs.classList.remove("swap"); void cs.offsetWidth; cs.classList.add("swap"); }
    if (s === "listen") core.pulse();
    if (s === "speak") jTimer = setTimeout(function () { jarvis(pending ? "think" : "idle"); }, 2400);
  }
  function refreshState() { if (!/\bj-(listen|think|speak)\b/.test(document.body.className)) jarvis("idle"); }
  function liveDot() { $("dotLive").className = "dot" + (document.body.classList.contains("j-off") ? " off" : isLive ? " on" : ""); }
  function online(on) {
    document.body.classList.toggle("j-off", !on);
    liveDot();
    refreshState();
  }

  // Ortak geçmiş: telefondaki ve bilgisayardaki panel aynı konuşmayı görür. Cevap beklenirken dokunulmaz.
  var pending = 0;
  function syncChat() {
    if (!key || pending) return;
    fetch("/panel/chat", { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (r) {
        if (!r || !Array.isArray(r.log) || pending) return;
        var log = r.log.filter(function (h) { return h && (h.w === "me" || h.w === "bot") && typeof h.t === "string"; })
          .map(function (h) { return typeof h.img === "string" ? { w: h.w, t: h.t, at: Number(h.at) || 0, img: h.img } : { w: h.w, t: h.t, at: Number(h.at) || 0 }; }).slice(-60);
        var same = log.length === history.length && log.every(function (h, i) { return h.w === history[i].w && h.t === history[i].t && h.img === history[i].img; });
        if (same) return;
        var seen = history.length ? Number(history[history.length - 1].at) || 0 : 0;
        var fresh = seen ? log.filter(function (h) { return h.at > seen; }) : [];
        history = log;
        try { localStorage.setItem(CHAT, JSON.stringify(history)); } catch (e) {}
        drawChat();
        // Başka cihazdan yeni cevap geldiyse ve telefonda görünmüyorsa nokta yanar (ilk açılıştaki eski konuşma sayılmaz)
        var last = history[history.length - 1];
        if (seen && last && last.w === "bot" && last.at > seen) unread();
        // Araya senin mesajın girmediyse kendiliğinden gelmiştir; açılıştaki ilk eşitlemede çalmaz (kapalıyken gelenler)
        if (synced && fresh.length && fresh.every(function (h) { return h.w === "bot"; })) incoming(fresh.length);
      })
      .catch(function () {})
      .then(function () { synced = true; });
  }

  // ---------- zil: Jarvis kendiliğinden bir şey yazınca kısa bir zil çalar, arka plandayken sekmede sayı görünür ----------
  var RING = "jarvis-zil", ringOn = true, bell = null, synced = false, missed = 0, TITLE = document.title;
  try { ringOn = localStorage.getItem(RING) !== "0"; } catch (e) {}
  // İki notalı, sönen bir zil; bir kez üretilir. Tarayıcı sesi ancak sayfaya bir kez dokunulduysa çalar.
  function ring() {
    if (!ringOn || typeof Audio !== "function") return;
    if (!bell) {
      var rate = 16000, n = rate, s = new Float32Array(n), i, t;
      for (i = 0; i < n; i++) {
        t = i / rate;
        s[i] = 0.35 * Math.exp(-6 * t) * Math.sin(2 * Math.PI * 988 * t) + (t > 0.14 ? 0.35 * Math.exp(-5 * (t - 0.14)) * Math.sin(2 * Math.PI * 1319 * t) : 0);
      }
      bell = new Audio(URL.createObjectURL(wav([s], rate)));
    }
    try { bell.currentTime = 0; var p = bell.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  function incoming(n) {
    ring();
    if (document.hidden) { missed += n; document.title = "(" + missed + ") " + TITLE; }
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && missed) { missed = 0; document.title = TITLE; } });
  function ringLabel() { $("ringBtn").textContent = "Zil sesi: " + (ringOn ? "açık" : "kapalı"); }
  $("ringBtn").addEventListener("click", function () {
    ringOn = !ringOn;
    try { localStorage.setItem(RING, ringOn ? "1" : "0"); } catch (e) {}
    ringLabel();
    ring();   // açılınca nasıl çaldığı duyulsun
  });
  ringLabel();

  // Telefon bildirimi ayarı (akıllı teslim): menü açılınca sunucudan okunur, dokununca yazılır
  var teslim = null, SINIRLAR = [5, 10, 15, 25, 0];
  function teslimLabel() {
    if (!teslim) return;
    $("teslimDers").textContent = "Derste bildirim bekletme: " + (teslim.derste ? "açık" : "kapalı");
    $("teslimSinir").textContent = "Günlük bildirim sınırı: " + (teslim.butce ? teslim.butce : "yok");
    $("teslimDers").hidden = $("teslimSinir").hidden = false;
  }
  function teslimCall(body) {
    return fetch("/panel/teslim", body ? { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body) } : { headers: { Authorization: "Bearer " + key } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.ayar) { teslim = d.ayar; teslimLabel(); } else if (body) note("Bildirim ayarı kaydedilemedi."); })
      .catch(function () { if (body) note("Bildirim ayarı kaydedilemedi."); });
  }
  $("sys").addEventListener("toggle", function () { if ($("sys").open && key) teslimCall(null); });
  $("teslimDers").addEventListener("click", function () { if (teslim) teslimCall({ derste: !teslim.derste }); });
  $("teslimSinir").addEventListener("click", function () {
    if (!teslim) return;
    var i = SINIRLAR.indexOf(teslim.butce);
    teslimCall({ butce: SINIRLAR[(i + 1) % SINIRLAR.length] });
  });

  // ---------- sesli komut: kayıt tarayıcıda WAV'a (16 kHz, tek kanal) çevrilir, Jarvis yazıya çevirip cevaplar ----------
  var rec = null, recStart = 0, MAX_REC_MS = 60000, TAIL_MS = 300, convo = null, voiceBusy = false, dictated = false;
  var QUICK_END_MS = 750, END_SILENCE_MS = 1000, NO_SPEECH_MS = 8000, VAD_MIN = 0.012, OPEN_MS = 500;
  var OPENING = "Mikrofon açılıyor…";
  var CONVO_HINT = "Konuşma modu: dinliyorum… Bitirmek için mikrofona dokun ya da \"teşekkürler\" de.";
  var BARGE_HINT = "Konuşuyorum… Araya girmek için konuşman yeterli.";
  // Sesle araya girme: Jarvis konuşurken mikrofon açık kalır, konuşmaya başlayınca susar. iPhone'un kendi hoparlöründe
  // mikrofon açıkken ses ahizeye geçip kısılıyor (WebKit hatası); orada varsayılan kapalı, kulaklıkla menüden açılır.
  var BARGE = "jarvis-araya-gir", IOS = false, bargeOn;
  try { IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); } catch (e) {}
  bargeOn = !IOS;
  try { var bargeSaved = localStorage.getItem(BARGE); if (bargeSaved) bargeOn = bargeSaved === "1"; } catch (e) {}
  function bargeLabel() { $("bargeBtn").textContent = "Sesle araya gir: " + (bargeOn ? "açık" : "kapalı"); }
  $("bargeBtn").addEventListener("click", function () {
    bargeOn = !bargeOn;
    try { localStorage.setItem(BARGE, bargeOn ? "1" : "0"); } catch (e) {}
    bargeLabel();
  });
  bargeLabel();`;
