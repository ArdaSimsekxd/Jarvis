// Durak düğmeleri, canlı bağlantı, bildirimler, telefonu bul, yükleme döngüsü ve saat.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
export const PANEL_JS_CANLI = String.raw`  // Otobüs ve Tramvay düğmeleri: o anki konumla en yakın durak. Konum yalnızca o soru için gönderilir, saklanmaz.
  function nearby(id, only, label, wait) {
    var b = $(id);
    if (!navigator.geolocation) { micState("Bu tarayıcı konumu desteklemiyor."); return; }
    b.disabled = true;
    micState("Konumunu alıyorum…");
    navigator.geolocation.getCurrentPosition(function (pos) {
      micState(""); b.disabled = false;
      showChat();
      bubble("me", label); remember("me", label);
      ask({ location: { lat: pos.coords.latitude, lon: pos.coords.longitude }, only: only }, wait);
    }, function (err) {
      b.disabled = false;
      micState(err && err.code === 1
        ? "Konum izni yok. iPhone'da Ayarlar > Gizlilik > Konum Servisleri > Safari Web Siteleri'nden izin ver, sonra yeniden dene."
        : "Konumunu alamadım. Biraz sonra yeniden dener misin?");
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }
  $("bus").addEventListener("click", function () { nearby("bus", "bus", "Yakınımdaki otobüsler", "En yakın durağa bakıyorum…"); });
  $("tram").addEventListener("click", function () { nearby("tram", "tram", "Yakınımdaki tramvay", "En yakın tramvay durağına bakıyorum…"); });

  // Canlı bağlantı: yeni bir şey olunca Jarvis haber verir, ekran hemen yenilenir.
  var sock = null, wait = 2000, pinger = null;
  function live() {
    if (!key || !("WebSocket" in window) || (sock && sock.readyState <= 1)) return;
    try { sock = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/panel/live?k=" + encodeURIComponent(key)); }
    catch (e) { return; }
    sock.onopen = function () {
      wait = 2000;
      isLive = true;
      liveDot();
      refreshState();
      seen();
      clearInterval(pinger);
      pinger = setInterval(function () { try { sock.send("ping"); } catch (e) {} }, 30000);
    };
    sock.onmessage = function (ev) {
      if (ev.data === "pong" || ev.data === "notice-ready") return;
      var d = {};
      try { d = JSON.parse(ev.data); } catch (e) { return; }
      if (d.tip === "live-notice") { displayLiveNotice(d); return; }
      if (d.tip === "yenile") { if (loading) refreshQueued = true; else load(); }
      if (d.tip === "ses") uyYield(d.acik === true);
      if (d.tip === "bulundu") note("Telefon bulundu, bildirimler durdu.");
      if (d.tip === "pc") {
        renderPc({ pc: { paired: true, online: d.online } });
        if (d.online && welcomeOn && !document.hidden) {
          if (loading) refreshQueued = true; else load();
        }
      }
    };
    sock.onclose = function (event) {
      isLive = false;
      liveDot();
      refreshState();
      clearInterval(pinger);
      if (!document.hidden || (liveNoticesEnabled() && event?.code !== 4000 && event?.code !== 4001)) setTimeout(live, wait);
      wait = Math.min(wait * 2, 60000);
    };
  }

  // Görünürlük: panel ekrandayken Jarvis telefona bildirim göndermez, bekleyenleri de boşaltır (akıllı teslim)
  function seen() {
    try { if (sock && sock.readyState === 1) sock.send(document.hidden ? "vis:0" : "vis:1"); } catch (e) {}
  }

  // Bildirimler (iPhone'da yalnızca Ana Ekrana eklenmiş uygulamada çalışır)
  function b64ToBytes(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    var bin = atob(s + "===".slice((s.length + 3) % 4)), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Bildirimden gelindi: false, "" (bildirim merkezi) ya da açılacak bölüm ("s-notlar"…)
  var noticeLink = /[?&]bildirim=1(?:&|$)/.test(location.search) ? ((location.search.match(/[?&]bolum=(s-[a-z]+)/) || [])[1] || "") : false;
  function openNotice(bolum) {
    var box = document.querySelector("dialog[open]");
    if (box) box.close();
    if (bolum && $(bolum) && $(bolum).classList.contains("panel")) go(bolum, true);
    else $("agendaBell").click();
  }
  async function registerPanelWorker() {
    if (!navigator.serviceWorker) return null;
    try {
      var reg = await navigator.serviceWorker.register("/panel/sw.js", {scope:"/panel"});
      return reg.active && reg.active.state === "activated" ? reg : await navigator.serviceWorker.ready;
    } catch (_) { return null; }
  }
  var swReady = registerPanelWorker();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (ev) {
      if (ev.data && ev.data.tip === "yenile") load();
      if (ev.data && ev.data.tip === "bulundu") found();
      if (ev.data && ev.data.tip === "bildirim") {
        if (key && lastData) openNotice(ev.data.bolum || "");
        else if (!lastData) noticeLink=ev.data.bolum || "";
      }
    });
  }

  // Telefonumu bul: bildirime dokunulunca çaldırma durur.
  function found() {
    if (!key) return;
    fetch("/panel/found", { method: "POST", headers: { Authorization: "Bearer " + key } }).catch(function () {});
    var box = $("found");
    box.classList.remove("hidden");
    setTimeout(function () { box.classList.add("hidden"); }, 3500);
  }
  if (/[?&]bul=1/.test(location.search)) {
    try { window.history.replaceState(null, "", "/panel" + location.hash); } catch (e) {}
    setTimeout(found, 300);
  }
  $("findPhone").addEventListener("click", function () {
    var b = $("findPhone");
    b.disabled = true;
    note("Telefon aranıyor…");
    fetch("/panel/bul", { method: "POST", headers: { Authorization: "Bearer " + key } })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        var tmp = new DOMParser().parseFromString("<p>" + (r.text || r.error || "Tamam.") + "</p>", "text/html");
        note(tmp.body.textContent);
      })
      .catch(function () { note("Jarvis'e ulaşılamadı."); })
      .then(function () { b.disabled = false; });
  });
  function notifyState() {
    var b = $("notify");
    b.textContent = b.disabled ? "Bildirim deneniyor…" :
      !window.Notification ? "Bildirimler" :
      Notification.permission === "denied" ? "Bildirimler kapalı" :
      Notification.permission === "granted" ? (liveNoticesEnabled() ? "Açık sekme · Yeniden dene" : "Bildirim testi") : "Bildirimleri aç";
    if ($("pushTestButton")) $("pushTestButton").disabled = b.disabled;
  }
  function pushReport(text, keep) {
    $("notify").pushReport = text;
    var report = $("pushReport");
    if (report && $("dayPanel").open) {
      report.hidden = false;
      report.textContent = text;
    } else note(text, keep);
  }
  // Yeni tarayıcıda Google ilk kaydı geri çevirebilir; Chrome yaklaşık 27 sn sonra kendisi yeniden dener
  var SUBSCRIBE_MS=45000;
  async function pushWait(job, ms) {
    var timer;
    try {
      return await Promise.race([job, new Promise(function(_,reject){
        timer=setTimeout(function(){reject(new Error("timeout"));},ms || 15000);
      })]);
    } finally { clearTimeout(timer); }
  }
  async function pushRequest(sub) {
    var opts = {headers:{Authorization:"Bearer "+key},cache:"no-store"};
    if (sub) {
      opts.method="POST";
      opts.headers["Content-Type"]="application/json";
      opts.body=JSON.stringify({sub:sub.toJSON()});
    }
    var r=await fetch(sub ? "/panel/push" : "/panel/push-key",opts);
    if (r.status===401) throw new Error("session");
    if (r.status===400) throw new Error(sub ? "invalid" : "config");
    if (!r.ok) throw new Error("server");
    return r.json();
  }
  // Yalnız bu tarayıcıda Web Push aboneliği kurulamadığında, açık panelin bağlantısını kullan.
  var liveNoticeKey="jarvis-live-notices", liveOnly=false;
  function useLiveNotices(on) {
    liveOnly=on;
    try {
      if (on) localStorage.setItem(liveNoticeKey,"1");
      else localStorage.removeItem(liveNoticeKey);
    } catch (_) {}
  }
  function liveNoticesEnabled() {
    if (!window.Notification || Notification.permission!=="granted") return false;
    try { return localStorage.getItem(liveNoticeKey)==="1"; } catch (_) { return liveOnly; }
  }
  async function displayLiveNotice(message) {
    if (!liveNoticesEnabled() || !key) return;
    try {
      var reg=await pushWait(swReady);
      if (!reg || !liveNoticesEnabled()) return;
      await reg.showNotification(message.title || "Jarvis",{
        body:message.body,tag:"jarvis-live-"+message.id,renotify:false,
        icon:"/panel/icon-180.png",data:{url:/^\/panel\?bildirim=1(&bolum=s-[a-z]+)?$/.test(message.url||"") ? message.url : "/panel?bildirim=1"}
      });
    } catch (_) { note("Yeni mesajın var. Bildirim merkezini aç."); }
  }
  function testLiveChannel() {
    return new Promise(function(resolve) {
      if (typeof sock==="undefined" || !sock || sock.readyState!==1) return resolve(false);
      var ws=sock, timer=setTimeout(function(){done(false);},4000);
      function done(ok) {
        clearTimeout(timer);
        ws.removeEventListener("message",reply);
        resolve(ok);
      }
      function reply(ev) { if (ev.data==="notice-ready") done(true); }
      ws.addEventListener("message",reply);
      try { ws.send("notice-test"); } catch (_) { done(false); }
    });
  }
  // Tarayıcı bildirimi "gösterdim" der ama Windows'ta bildirimler kapalıysa hiçbir şey çıkmaz; sayfa bunu göremez, yalnız söyler.
  var SHOW_HINT=" Görünmediyse Windows Ayarlar › Sistem › Bildirimler açık olsun, tarayıcına izin ver ve Rahatsız Etme'yi kapat.";
  // Brave'de push servisi varsayılan olarak kapalıdır; abonelik AbortError ile düşer.
  function braveHint() {
    return navigator.brave ? " Brave'de brave://settings/privacy sayfasında “Push mesajlaşma için Google hizmetlerini kullan”ı açıp Brave'i yeniden başlat." : "";
  }
  async function subscribePanel(manager,bytes) {
    var options={userVisibleOnly:true,applicationServerKey:bytes};
    try { return await pushWait(manager.subscribe(options), SUBSCRIBE_MS); }
    catch (err) {
      if (err.name!=="AbortError") throw err;
      pushReport("Tarayıcı aboneliği kesildi. Yeniden bağlanılıyor…");
      await new Promise(function(resolve){setTimeout(resolve,900);});
      return await pushWait(manager.getSubscription()) || await pushWait(manager.subscribe(options), SUBSCRIBE_MS);
    }
  }
  async function testPush() {
    if (!window.Notification || !navigator.serviceWorker || !window.PushManager) {
      return "Bu pencerede web bildirimi desteklenmiyor. iPhone’da Jarvis’i Safari’den Ana Ekran’a ekleyip oradan aç.";
    }
    var reg, stage="Bildirim izni kontrol edilemedi.";
    try {
      var perm=Notification.permission;
      if (perm==="default") perm=await Notification.requestPermission();
      if (perm!=="granted") return perm==="denied" ? "Site ayarlarında Jarvis bildirimlerine izin ver." : "Bildirim izni seçilmedi.";
      stage="Jarvis arka plan servisi başlatılamadı. Sayfayı yenile.";
      try { reg=await pushWait(swReady); }
      catch (_) { swReady=registerPanelWorker(); return stage; }
      if (!reg) reg=await pushWait(swReady=registerPanelWorker());
      if (!reg || !reg.pushManager) return stage;
      stage="Jarvis bildirim anahtarı alınamadı.";
      var config=await pushWait(pushRequest());
      var bytes=b64ToBytes(config.publicKey);
      if (bytes.length!==65 || bytes[0]!==4) return "Jarvis bildirim anahtarı geçersiz.";
      var manager=reg.pushManager;
      stage="Tarayıcıdaki bildirim kaydı okunamadı.";
      var sub=await pushWait(manager.getSubscription());
      var old=sub && sub.options && sub.options.applicationServerKey;
      var changed=old && (old.byteLength!==bytes.length || new Uint8Array(old).some(function(v,i){return v!==bytes[i];}));
      for (var attempt=0;attempt<2;attempt++) {
        if (sub && (changed || attempt || (sub.expirationTime && sub.expirationTime<=Date.now()))) {
          stage="Eski bildirim kaydı yenilenemedi.";
          await pushWait(sub.unsubscribe());
          sub=null;
        }
        stage="Tarayıcı abonelik oluşturamadı.";
        if (!sub) {
          try { sub=await subscribePanel(manager,bytes); }
          catch (err) {
            if (err.name==="AbortError" && Notification.permission==="granted") {
              useLiveNotices(true);
              var connected=await testLiveChannel();
              stage="Tarayıcı aboneliği kurulamadı. Canlı bağlantı henüz doğrulanmadı.";
              if (connected) {
                try {
                  await pushWait(reg.showNotification("Jarvis · Canlı bildirim testi",{
                    body:"Jarvis açık ve bağlıyken bildirim alabilirsin.",data:{url:"/panel?bildirim=1"}
                  }));
                } catch (_) {
                  return "Canlı bağlantı kuruldu ama tarayıcı bildirimi gösteremedi. Sistem bildirimlerini kontrol et.";
                }
                return "Canlı bildirimler açık: Jarvis sekmesi açık ve bağlıyken bildirim gelir. Sekme kapalıyken gelmesi için tarayıcı aboneliği gerekiyor (AbortError)."+braveHint()+SHOW_HINT;
              }
            }
            throw err;
          }
        }
        stage="Jarvis bu tarayıcının bildirim kaydını tamamlayamadı.";
        var result=await pushWait(pushRequest(sub));
        if (result.sent) useLiveNotices(false);
        if (result.sent) return "Deneme bu cihazın bildirim servisine gönderildi."+SHOW_HINT;
        if (!result.expired) break;
      }
      stage=result.expired ? "Yeni aboneliği bildirim servisi kabul etmedi." :
        "Uzak bildirim gönderilemedi"+(result.status ? " (HTTP "+result.status+")" : "")+".";
    } catch (err) {
      if (err.message==="session") return "Jarvis oturumu geçersiz. Tekrar giriş yap.";
      if (err.message==="config") return "Sunucuda bildirim servisi yapılandırılmamış.";
      if (err.message==="server") stage="Jarvis bildirim sunucusu isteği tamamlayamadı.";
      if (err.message==="invalid") stage="Jarvis bu tarayıcının aboneliğini kabul etmedi.";
      if (err.message==="timeout") stage+=" Zaman aşımı. Bir dakika sonra yeniden dene.";
      if (err.name==="AbortError" || err.name==="NotAllowedError" || err.name==="InvalidStateError") stage+=" ("+err.name+")";
      if (err.name==="AbortError") stage+=braveHint();
    }
    // Yerel deneme yalnızca gösterimi sınar, uzaktan gönderimi doğrulamaz.
    if (reg && reg.showNotification && Notification.permission==="granted") {
      try {
        await pushWait(reg.showNotification("Jarvis · Yerel test",{body:"Uzaktan bildirim kurulamadı. Bu deneme yalnızca tarayıcıdan geldi."}));
        return stage+" Yerel test tarayıcıya iletildi. Uzaktan bildirim doğrulanamadı."+SHOW_HINT;
      } catch (_) { return stage+" Yerel test de başarısız. Sistem bildirimlerini kontrol et."; }
    }
    return stage;
  }
  $("notify").addEventListener("click", async function () {
    var b=$("notify");
    if (b.disabled) return;
    b.disabled=true;
    notifyState();
    pushReport("Bu cihazda bildirim deneniyor…", true);   // deneme 9 saniyeden uzun sürebilir; sonuç gelene kadar yazı kalsın
    try { pushReport(await testPush()); }
    finally { b.disabled=false; notifyState(); }
  });

  // Kayıtlı anahtar yoksa (Safari bir hafta açılmayan sitenin hafızasını silebiliyor) sunucunun bıraktığı giriş
  // çerezinden geri alınır; çerez de yoksa ya da /panel yenile ile eskidiyse kod sorulur.
  var RENEWED = "Giriş artık geçerli değil (/panel yenile yazılmış). Telegram'da Jarvis'e /panel yazıp gelen kodu gir.";
  var restoring = false;
  function restore(text) {
    if (restoring) return;
    restoring = true;
    fetch("/panel/session", { cache: "no-store", credentials: "same-origin" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (r) {
        restoring = false;
        if (!r || !r.key) return gate(text);
        key = r.key;
        try { localStorage.setItem(STORE, key); } catch (e) {}
        load(); live();
      })
      .catch(function () { restoring = false; gate(text); });
  }

  var loading = false, refreshQueued = false;
  function load() {
    if (!key) return restore();
    if (loading) return;
    loading = true;
    fetch("/panel/api", { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) {
        if (res.status === 401) { try { localStorage.removeItem(STORE); } catch (e) {} throw new Error("yetki"); }
        if (!res.ok) throw new Error("http " + res.status);
        return res.json();
      })
      .then(function (data) {
        if (stale(data.v)) return;
        clearTimeout(retryTimer);
        retryWait = 2000;
        $("gate").classList.add("hidden");
        var entering = $("app").classList.contains("hidden");
        $("app").classList.remove("hidden");
        render(data);
        if (entering && noticeLink === false && !fitnessLink && !busLink) revealPanel($("home").parentElement);
        online(true);
        if (noticeLink !== false) {
          var bolum = noticeLink;
          noticeLink=false;
          openNotice(bolum);
          try { window.history.replaceState(null, "", "/panel" + location.hash); } catch(e) {}
        }
        if (busLink) {
          var query = "";
          try { query = decodeURIComponent(busLink[1]).slice(0,40); } catch(e) {}
          busLink = null;
          openBus(query);
        }
        if (fitnessLink) {
          openFitness(fitnessLink[1],fitnessLink[2] ? Number(fitnessLink[2]) : -1);
          fitnessLink = null;
        }
        syncChat();
        uyBoot();
      })
      .catch(function (err) {
        if (err.message === "yetki") { key = ""; return restore(RENEWED); }
        online(false);
        $("foot").textContent = "Jarvis'e ulaşılamadı, yeniden deneniyor…";
        if ($("app").classList.contains("hidden")) waiting();
        if (!document.hidden) retryLater();   // gizliyken beklenir; sayfaya dönülünce visibilitychange yükler
      })
      .then(function () {
        loading = false;
        if (refreshQueued) { refreshQueued = false; if (!document.hidden) load(); }
      });
  }

  Array.prototype.forEach.call(document.querySelectorAll(".actions button"), function (b) {
    b.addEventListener("click", function () {
      var toast = $("toast");
      b.disabled = true;
      toast.textContent = "İletiliyor…";
      fetch("/panel/pc", {
        method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ is: b.getAttribute("data-is"), arg: b.getAttribute("data-arg") || "" }),
      }).then(function (r) { return r.json(); })
        .then(function (r) { toast.textContent = r.text || r.error || "Tamam."; })
        .catch(function () { toast.textContent = "Jarvis'e ulaşılamadı."; })
        .then(function () { b.disabled = !pcOnline; });
    });
  });

  $("refresh").addEventListener("click", load);
  document.addEventListener("visibilitychange", function () { seen(); if (!document.hidden) { load(); live(); } });
  window.addEventListener("offline", function () { online(false); });   // soket kopuşu geç fark eder; "Canlı" yazısı kalmasın
  window.addEventListener("online", function () { retryWait = 2000; load(); live(); });
  try { window.history.replaceState({ v: "chat" }, ""); } catch (e) {}
  // Jarvis'in ortasındaki saat: dakika değişince parçacıklar yeni rakama akar (saniye yayını tuval kendisi çizer)
  function tick() {
    var t = fTime.format(new Date());
    if ($("clock").textContent !== t) { $("clock").textContent = t; core.text(t); }
    core.wake();
  }
  tick();
  setInterval(function () { if (!document.hidden) tick(); }, 1000);
  // Göstergelerdeki kalan süreler dakikada bir güncellenir (veri yeniden istenmez)
  setInterval(function () { if (!document.hidden) { renderDeck(); if (lastData) renderFlow(lastData); } }, 60000);
  setInterval(function () { if (!document.hidden) load(); }, 180000);
  load();
  live();
  notifyState();
})();`;
