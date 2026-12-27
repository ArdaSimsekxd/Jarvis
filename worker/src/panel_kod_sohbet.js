// Sohbet kaydı, bölüm sayfaları, görünüm geçişleri (go, park, setMode).
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
import { FITNESS_CARD } from "./fitness_card.js";
import { BUS_CARD } from "./bus_card.js";
export const PANEL_JS_SOHBET = String.raw`  // ---------- sohbet: ekranın kendisi. Geçmiş telefondaki ve bilgisayardaki panelde ortak ----------
  var CHAT = "jarvis-chat";
  var history = [];
  try { history = JSON.parse(localStorage.getItem(CHAT) || "[]"); } catch (e) { history = []; }
  // Sohbet hep en son mesajda durur. Panel ilk açılışta gizli olduğu için (giriş ekranı) o anki kaydırma işe yaramaz;
  // kutu görünür olunca, yazı tipleri yüklenince ve içerik büyüdükçe yeniden en alta inilir.
  // Kullanıcı eski mesajları okumak için yukarı kaydırdıysa yerinden oynatılmaz.
  var stick = true;
  function toBottom() { var c = $("chatlog"); c.scrollTop = c.scrollHeight; }
  function keepBottom() { if (stick) { toBottom(); requestAnimationFrame(toBottom); } }
  $("chatlog").addEventListener("scroll", function () {
    var c = $("chatlog");
    if (c.clientHeight) stick = c.scrollHeight - c.scrollTop - c.clientHeight < 40;
  }, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(keepBottom).observe($("chatlog"));
  if (window.MutationObserver) new MutationObserver(keepBottom).observe($("chatlog"), { childList: true, subtree: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(keepBottom);
  var drawing = false;   // geçmiş yeniden çizilirken satırlar kayarak girmez, yalnızca yenileri
  // Konuşma bir kayıt defteri gibi: solda kim ve saat, sağda yazı. at verilmezse şimdiki saat yazılır, 0 ise saat yazılmaz.
${FITNESS_CARD}
${BUS_CARD}
  // Sohbetteki fotoğraf (bilgisayarın ekran görüntüsü): anahtarla okunur, dokununca tam boy açılır
  var shotUrls = {};
  function shot(t, f) {
    var img = el("img", "shot");
    img.alt = "Bilgisayarın ekran görüntüsü";
    img.decoding = "async";
    t.appendChild(img);
    if (!shotUrls[f]) {
      shotUrls[f] = fetch("/panel/foto?f=" + encodeURIComponent(f), { headers: { Authorization: "Bearer " + key } })
        .then(function (res) { if (!res.ok) throw new Error("http"); return res.blob(); })
        .then(function (b) { return URL.createObjectURL(b); })
        .catch(function (err) { delete shotUrls[f]; throw err; });
    }
    shotUrls[f].then(function (u) {
      img.src = u;
      img.addEventListener("click", function () { window.open(u, "_blank"); });
      keepBottom();
    }).catch(function () { img.replaceWith(el("div", "empty", "Görüntü açılamadı.")); });
  }
  function bubble(who, html, cls, at, img) {
    var m = el("div", "line " + who + (cls ? " " + cls : "") + (drawing ? "" : " new"));
    var w = el("div", "who"), when = at === undefined ? Date.now() : at;
    w.appendChild(el("b", null, who === "bot" ? "Jarvis" : "Sen"));
    if (when) w.appendChild(el("time", null, fTime.format(new Date(when))));
    var t = el("div", "txt");
    if (who === "bot") t.appendChild(rich(html)); else t.textContent = html;
    if (who === "bot") { fitnessBubble(t,html); busBubble(t,html); }
    if (img) shot(t, img);
    m.appendChild(w);
    m.appendChild(t);
    m.txt = t;
    $("chatlog").appendChild(m);
    if (who === "me") stick = true;   // yeni soru sorunca her zaman en alta
    else if (!drawing && cls !== "wait") unread();
    keepBottom();
    if (who === "bot" && !drawing && cls !== "wait" && core.shown() && (!wide() || view === "log")) core.emit(t.getBoundingClientRect());
    return m;
  }
  function remember(who, text) {
    history.push({ w: who, t: text, at: Date.now() });
    history = history.slice(-60);
    try { localStorage.setItem(CHAT, JSON.stringify(history)); } catch (e) {}
  }
  // Günler arasına tarih çizgisi girer
  function drawChat() {
    stick = true;
    var log = $("chatlog"), day = "";
    log.textContent = "";
    drawing = true;
    history.forEach(function (h) {
      var k = h.at ? fKey.format(new Date(h.at)) : "";
      if (k && k !== day) {
        day = k;
        log.appendChild(el("div", "day", (isToday(h.at) ? "Bugün · " : "") + fDate.format(new Date(h.at))));
      }
      bubble(h.w, h.t, "", h.at || 0, h.img);
    });
    if (!history.length) bubble("bot", "Ne yapmamı istersin efendim? Örnek: <i>bu hafta beni ne bekliyor?</i>, <i>yarın 15:00'te kütüphaneyi hatırlat</i>, <i>bilgisayarı kilitle</i>");
    drawing = false;
  }
  drawChat();

  // iPhone'da klavye açılınca uygulama görünen alana sığar: yazma çubuğu klavyenin hemen üstünde durur
  function viewport() {
    var v = window.visualViewport, app = $("app");
    if (!v) return;
    app.style.height = Math.round(v.height) + "px";
    app.style.top = Math.round(v.offsetTop) + "px";
    keepBottom();
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", viewport);
    window.visualViewport.addEventListener("scroll", viewport);
    viewport();
  }
  // Dışarıya dokunma: menü kapanır.
  // Dinleyici document'ta değil #app'te: iPhone Safari düz bir yazıya ya da boşluğa dokununca
  // document'a click göndermez, tıklanabilir bir atası olan öğelerde gönderir.
  $("app").addEventListener("click", function (ev) {
    var sys = $("sys"), t = ev.target;
    if (sys.open && (!sys.contains(t) || t.closest(".syspanel button:not(.keep)"))) sys.open = false;
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape" || document.querySelector("dialog[open]") || !$("book").classList.contains("hidden")) return;
    if ($("sys").open) $("sys").open = false;
    else if (view !== "chat") back();
  });

  // ---------- bölüm sayfaları: üstteki düğmeler ve özet kartının satırları açar ----------
  // Adres değişmez (gizli anahtar # kısmında durur); geçmişe yalnızca durum yazılır, telefonun geri hareketi çalışır.
  // Not: buradaki "history" sohbet geçmişi; tarayıcınınki window.history.
  var freshTimer = null;
  function cellOf(v) { var c = document.querySelector('.cell[data-go="' + v + '"]'); return c ? c.getBoundingClientRect() : null; }
  // Bölümün kapalıyken kırpma sınırı: göstergenin yeri (bölümün kendi kutusuna göre); gösterge yoksa sağ kenar
  function clipTo(box) {
    var sh = $("sheet"), s = sh.getBoundingClientRect();
    var px = function (n, max) { return Math.max(0, Math.min(max, n)) + "px"; };
    var ok = box && box.width > 0;
    sh.style.setProperty("--t", ok ? px(box.top - s.top, s.height) : "0px");
    sh.style.setProperty("--b", ok ? px(s.bottom - box.bottom, s.height) : "0px");
    sh.style.setProperty("--l", ok ? px(box.left - s.left, s.width) : "100%");
    sh.style.setProperty("--r", ok ? px(s.right - box.right, s.width) : "0px");
  }
  // İnce çerçeve bir kutudan ötekine uçar (inince söner)
  function fly(a, b) {
    var m = $("morph");
    if (!a || !b || !(a.width > 0) || !(b.width > 0)) return;
    var put = function (r) { m.style.left = r.left + "px"; m.style.top = r.top + "px"; m.style.width = r.width + "px"; m.style.height = r.height + "px"; };
    m.style.transition = "none"; put(a); m.style.opacity = "1";
    void m.offsetWidth;
    m.style.transition = ""; put(b); m.style.opacity = "0";
  }
  // Telefonda açılış: kırpma sınırı geçişsiz olarak basılan göstergeye konur, bölüm oradan büyür; kapanış: o göstergeye küçülür.
  // Bilgisayarda yüzey (bölüm ya da sohbet) kendi tarafında Jarvis'in parçacıklarıyla yoktan var olur, kapanınca yerinde dağılır
  // (yüzeyin belirmesi CSS'te). old: kapanan yüzeyin kutusu (taraf değişmeden önce ölçülür)
  function morph(from, v, old) {
    try {
      var sh = $("sheet");
      if (wide()) {
        var r = v === "chat" ? null : surface(v).getBoundingClientRect(), same = old && r && old.left === r.left && old.right === r.right;
        if (old && !same) core.unmake(old);
        if (r) core.make(r, v === "log" ? 0 : sh.querySelector(".sheetbar").offsetHeight, !!same);
        return;
      }
      if (v !== "chat") revealPanel(sh,from !== "chat");
      else core.unmake(sh.getBoundingClientRect());
      if (from === "chat") {
        var box = cellOf(v);
        sh.style.transition = "none";
        clipTo(box);
        void sh.offsetWidth;
        sh.style.transition = "";
        fly(box, sh.getBoundingClientRect());
      } else if (v === "chat") {
        var dest = cellOf(from);
        clipTo(dest);
        fly(sh.getBoundingClientRect(), dest);
      } else fly(cellOf(v), sh.getBoundingClientRect());   // bir bölümden ötekine
    } catch (e) {}
  }
  function surface(v) { return v === "log" ? $("chatlog") : $("sheet"); }
  // Bilgisayarda yüzeyin tarafı: sağ sütundaki göstergenin (.rt) bölümü sağda, ötekiler ve sohbet solda açılır
  function place(v) {
    if (!wide()) { park(""); return; }
    var side = "";
    if (v === "log") side = "l";
    else if (v !== "chat") {
      var c = document.querySelector('.cell[data-go="' + v + '"]');
      side = c && c.classList.contains("rt") ? "r" : "l";
      document.body.setAttribute("data-sheet", side);   // kapanınca da kalır: bölüm söndüğü yerde söner
    }
    park(side);
  }
  // Jarvis'in yeri: side yüzeyin tarafı, Jarvis öbür yandaki sütuna geçip küçülür; "" ortaya döner. Jarvis kaymaz: yeri anında
  // değişir, parçacıkları eski yerinden yenisine uçup orada yeniden birleşir (core.move); hale ve durum yazısı o sırada gizlenir.
  // Geçtiği sütundaki göstergeler parçacıklara dağılır, ortaya dönünce ayrıldığı sütundakiler yeniden toplanır (CSS'te data-side ile)
  var moveTimer = null;
  // Bölüm, sohbet ya da pencere kapanınca odak gizlenen yerde kalır ve kaybolur: ana ekranda son basılan düğmeye biz geri veririz
  var homeFocus = null;
  $("home").addEventListener("focusin", function (ev) { homeFocus = ev.target; });
  function focusHome() {
    setTimeout(function () {
      var a = document.activeElement;
      if (!homeFocus || view !== "chat" || document.querySelector("dialog[open]")) return;
      if (a === document.body || a.closest("#sheet, #chatlog, #logClose")) homeFocus.focus({ preventScroll: true });
    }, 300);
  }
  function park(side) {
    var b = document.body, was = b.getAttribute("data-side") || "";
    if (side === was) return;
    if (!wide()) { b.removeAttribute("data-side"); return; }
    var c = $("core"), a = c.getBoundingClientRect(), cells = document.querySelectorAll(".deck .cell");
    var cw = cells.length ? cells[0].offsetWidth : 300, hs = Math.min(1, (cw - 20) / ((c.offsetWidth || 1) * 1.2));
    var col = function (s) { return Array.prototype.filter.call(cells, function (x) { return x.classList.contains("rt") === (s === "l"); }); };
    if (!was) col(side).forEach(function (x) { core.unmake(x.getBoundingClientRect(), 24); });
    else if (!side) col(was).forEach(function (x) { var r = x.getBoundingClientRect(); setTimeout(function () { core.make(r, 0, true); }, 280); });
    // Jarvis'in altındaki hızlı işlemler (Fitness, Ulaşım…) her tuşuyla ayrı dağılır; dönüşte Jarvis ortaya oturunca ölçülüp toplanır
    var quickBits = function () { return document.querySelectorAll("#welcomeCard, .quickActions .mini"); };
    if (!was) Array.prototype.forEach.call(quickBits(), function (x) { core.unmake(x.getBoundingClientRect(), 14); });
    else if (!side) setTimeout(function () { if (b.hasAttribute("data-side")) return; Array.prototype.forEach.call(quickBits(), function (x) { core.make(x.getBoundingClientRect(), 0, true); }); }, 280);
    if (!side) focusHome();
    $("hero").style.setProperty("--hs", String(hs));
    if (side) b.setAttribute("data-side", side); else b.removeAttribute("data-side");
    b.classList.add("jmove");
    clearTimeout(moveTimer);
    var d = core.move(a, c.getBoundingClientRect());   // .hero'nun transform'u geçişsiz: yeni yer hemen ölçülür
    moveTimer = setTimeout(function () { b.classList.remove("jmove"); }, (d || 0) + 150);   // .hero'nun transform'u geçişsiz: yeni yer hemen ölçülür
  }
  // Pencereler (Günüm, Takvim, Fitness, Ulaşım): bilgisayarda açılınca Jarvis sağ sütuna geçer, pencere solda ve ortada parçacıklarla
  // kurulur; kapanınca pencere yerinde parçacıklara dağılır, Jarvis ortaya döner. Sohbet ya da bölüm açıkken Jarvis zaten kenardadır.
  var dialogPark = false, dialogBox = new WeakMap();
  function keepBox(d) { var r = d.getBoundingClientRect(); if (r.width > 0) dialogBox.set(d, r); }
  if (typeof MutationObserver === "function") new MutationObserver(function (recs) {
    recs.forEach(function (m) {
      var d = m.target;
      if (d.tagName !== "DIALOG") return;   // <details> da open taşır
      if (d.open) { window.requestAnimationFrame(function () { if (d.open) keepBox(d); }); return; }
      core.unmake(dialogBox.get(d), 160);   // kapalı pencere ölçülemez: son görülen kutusu
    });
    var open = !!document.querySelector("dialog[open]"), body = document.body;
    if (open && !dialogPark && !body.hasAttribute("data-side") && wide()) { dialogPark = true; park("l"); }
    else if (!open && dialogPark) { dialogPark = false; park(""); }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
  document.querySelectorAll("dialog").forEach(function (d) {
    // Kapat'a basmadan ya da Esc'ten hemen önce: içerik geldikçe pencerenin boyu değişir
    ["pointerdown", "keydown"].forEach(function (e) { d.addEventListener(e, function () { keepBox(d); }, true); });
  });
  // Profil yalnızca bu bölüm açıkken alınır. Gecikmiş istekler yeni ekranı değiştiremez.
  var profileSession = 0, profileBusy = false;
  function clearProfile() {
    profileSession++;
    profileBusy = false;
    $("profileRows").inert = false;
    $("profileRows").textContent = "";
    $("profileStatus").textContent = "";
    $("profileReload").disabled = false;
  }
  async function loadProfile(change, status) {
    if (view !== "s-profile" || profileBusy) return;
    var session = profileSession, msg = status || $("profileStatus");
    var opts = { cache: "no-store", headers: { Authorization: "Bearer " + key } };
    if (change) {
      opts.method = "POST";
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(change);
    }
    profileBusy = true;
    $("profileReload").disabled = true;
    $("profileRows").inert = true;
    msg.textContent = change ? "Kaydediliyor…" : "Hafıza okunuyor…";
    try {
      var res = await fetch("/panel/profile", opts);
      if (session !== profileSession) return;
      if (res.status === 401) { gate(RENEWED); return; }
      var data = await res.json();
      if (session !== profileSession) return;
      if (!res.ok) { msg.textContent = data.error || "İşlem yapılamadı."; return; }
      renderProfile(data);
      $("profileStatus").textContent = !change ? "" : change.action === "remove" ? "Bilgi silindi." : "Bilgi kaydedildi.";
    } catch (e) {
      if (session === profileSession) msg.textContent = "Sonucu doğrulayamadım. Listeyi yenile.";
    } finally {
      if (session === profileSession) {
        profileBusy = false;
        $("profileReload").disabled = false;
        $("profileRows").inert = false;
      }
    }
  }
  function renderProfile(data) {
    var root = $("profileRows"), full = data.fixed.length >= data.limit;
    root.textContent = "";
    function button(parent, label, click, cls) {
      var b = el("button", cls || "mini", label);
      b.type = "button";
      b.addEventListener("click", function () { if (!profileBusy) click(); });
      parent.appendChild(b);
      return b;
    }
    function editor(row, action, index, text) {
      var remove = action === "remove";
      root.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
      $("profileStatus").textContent = "";
      row.textContent = "";
      var form = el("form", "profileEdit"), actions = el("div", "profileBtns"), msg = el("div", "toast");
      form.autocomplete = "off";
      msg.setAttribute("role", "status");
      var input = el("input");
      if (remove) {
        form.appendChild(el("div", null, text));
        form.appendChild(el("strong", null, "Bu bilgi profilden silinsin mi?"));
      } else {
        input.type = "text";
        input.value = text;
        input.required = true;
        input.placeholder = "Örn. Kısa cevapları severim";
        input.setAttribute("aria-label", action === "add" ? "Yeni bilgi" : "Bilgiyi düzenle");
        form.appendChild(input);
        form.appendChild(el("div", "toast", "En fazla " + data.maxLine + " karakter"));
      }
      var submit = el("button", remove ? "mini warn" : "mini primary", remove ? "Evet, sil" : "Kaydet");
      submit.type = "submit";
      actions.appendChild(submit);
      button(actions, "Vazgeç", function () { renderProfile(data); });
      form.appendChild(actions);
      form.appendChild(msg);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        loadProfile({ action: action, index: index, revision: data.revision, value: input.value }, msg);
      });
      row.appendChild(form);
      if (!remove) input.focus();
    }
    function group(title, items, offset, learned) {
      root.appendChild(el("h3", "subhead", title));
      if (learned && items.length) root.appendChild(el("p", "toast", "Düzelttiğin çıkarımlar sabit bilgilerine taşınır."));
      if (!items.length) root.appendChild(el("div", "empty", learned ? "Henüz bir çıkarım yok." : "Henüz sabit bilgi yok."));
      items.forEach(function (text, i) {
        var row = el("div", "profileRow"), actions = el("div", "profileBtns");
        row.appendChild(el("div", null, text));
        button(actions, "Düzenle", function () { editor(row, "edit", offset + i, text); }).disabled = learned && full;
        button(actions, "Sil", function () { editor(row, "remove", offset + i, text); });
        row.appendChild(actions);
        root.appendChild(row);
      });
    }
    group("Senin eklediklerin · " + data.fixed.length + "/" + data.limit, data.fixed, 0, false);
    var add = el("div");
    root.appendChild(add);
    if (full) add.appendChild(el("p", "toast", "Yeni bilgi eklemek veya çıkarımı düzeltmek için bir sabit bilgiyi sil."));
    else button(add, "+ Bilgi ekle", function () { editor(add, "add", null, ""); }, "mini wide");
    group("Jarvis’in çıkarımları", data.learned, data.fixed.length, true);
  }
  $("profileReload").addEventListener("click", function () { loadProfile(); });

  function go(v, push) {
    if (v === "log" ? !wide() : v !== "chat" && !($(v) && $(v).classList.contains("panel"))) v = "chat";
    if (v === view) return;
    var from = view, old = null;
    if (!$("book").classList.contains("hidden")) closeBook();
    try { if (wide() && from !== "chat") old = surface(from).getBoundingClientRect(); } catch (e) {}
    place(v);
    morph(from, v, old);
    if (from === "s-profile") clearProfile();
    view = v;
    if (v === "s-profile") loadProfile();
    if (v === "s-harcama") loadSpend(null);   // her açılışta bu ay
    if (v === "s-gorev") loadGorev();
    document.body.setAttribute("data-view", v === "chat" || v === "log" ? v : "sheet");
    if (v !== "chat" && v !== "log") {
      Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (p) { p.classList.remove("active", "fresh"); });
      var pn = $(v);
      void pn.offsetWidth;   // açılış animasyonu her açılışta yeniden oynasın
      pn.classList.add("active", "fresh");
      clearTimeout(freshTimer);
      freshTimer = setTimeout(function () { pn.classList.remove("fresh"); }, 1400);
    }
    Array.prototype.forEach.call(document.querySelectorAll(".cell[data-go]"), function (c) { c.classList.toggle("on", c.getAttribute("data-go") === v); });
    if ($("sys").open) $("sys").open = false;
    if (v === "chat") { focusHome(); maybeWelcome(); $("back").classList.remove("unread"); keepBottom(); core.wake(); }
    else if (v === "log") { document.querySelector(".field").classList.remove("unread"); stick = true; keepBottom(); }
    else $("sheet").scrollTop = 0;
    if (push) {
      try {
        // Bir yüzeyden ötekine geçmek geçmişe yeni adım eklemez: geri hareketi hep panele döner
        if (from === "chat") window.history.pushState({ v: v }, ""); else window.history.replaceState({ v: v }, "");
      } catch (e) {}
    }
  }
  function back() {
    var st = window.history.state;
    if (st && st.v && st.v !== "chat") window.history.back(); else go("chat", false);
  }
  // Pencere bilgisayar genişliğine geçince ya da ondan çıkınca Jarvis'in yeri yeniden kurulur (telefonda sohbet ayrı görünümdür)
  try {
    var wideMq = window.matchMedia("(min-width: 1100px)"), onWide = function () { if (view === "log" && !wide()) go("chat", false); else place(view); };
    if (wideMq.addEventListener) wideMq.addEventListener("change", onWide); else if (wideMq.addListener) wideMq.addListener(onWide);
  } catch (e) {}
  // Telefonda iki görünüm: Panel (Jarvis ve göstergeler) ve Konuşma. Geniş ekranda sohbet, alttaki çubuğa basınca solda açılır.
  var mode = "panel";
  function setMode(m) {
    if (m === mode) return;
    mode = m;
    if (mode === "panel") maybeWelcome();
    document.body.setAttribute("data-mode", m);
    if (!wide()) revealPanel($("home").parentElement,true);
    $("mPanel").classList.toggle("on", m === "panel");
    $("mTalk").classList.toggle("on", m === "konusma");
    if (m === "konusma") { $("mTalk").classList.remove("unread"); stick = true; keepBottom(); } else core.wake();
  }
  // Görünmeyen yere yeni cevap gelince: Konuşma sekmesinde ya da açık bölümün geri tuşunda nokta yanar (bilgisayarda yazma çubuğunda)
  function unread() {
    if (wide()) { if (view !== "log") document.querySelector(".field").classList.add("unread"); return; }
    if (mode !== "konusma") $("mTalk").classList.add("unread");
    if (view !== "chat") $("back").classList.add("unread");
  }
  // Soru sorulunca cevap görünsün: telefonda açık bölüm kapanır ve Konuşma'ya geçilir, bilgisayarda sohbet solda açılır
  function showChat() {
    if (wide()) { go("log", true); return; }
    if (view !== "chat") back();
    setMode("konusma");
  }
  $("mPanel").addEventListener("click", function () { if (view !== "chat") back(); setMode("panel"); });
  $("mTalk").addEventListener("click", showChat);
  // Bilgisayarda alttaki sohbet çubuğuna basınca ya da yazmaya başlayınca sohbet açılır
  ["focus", "click", "input"].forEach(function (e) { $("chatInput").addEventListener(e, function () { if (wide() && view !== "log") showChat(); }); });
  $("logClose").addEventListener("click", back);
  window.addEventListener("popstate", function (ev) { go(ev.state && ev.state.v ? ev.state.v : "chat", false); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-go]"), function (b) {
    b.addEventListener("click", function () { if (view === b.getAttribute("data-go")) back(); else go(b.getAttribute("data-go"), true); });
  });
  $("back").addEventListener("click", back);
`;
