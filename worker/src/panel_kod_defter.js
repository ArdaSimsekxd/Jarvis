// Anı defteri ve hatırlatmalar.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
export const PANEL_JS_DEFTER = String.raw`  // ---------- Anı defteri: her güne bir fotoğraf, sayfaları çevrilen bir defter ----------
  var MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  var fWeek = new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", weekday: "long" });
  function dayParts(d) { var p = d.split("-").map(Number); return { y: p[0], m: p[1], d: p[2] }; }
  function dayTitle(d) { var p = dayParts(d); return p.d + " " + MONTHS[p.m - 1] + " " + p.y; }
  function weekday(d) { var p = dayParts(d); return fWeek.format(new Date(Date.UTC(p.y, p.m - 1, p.d))); }
  var aniUrls = {};
  function aniPhoto(d, v) {
    var id = d + "." + v;
    if (!aniUrls[id]) {
      aniUrls[id] = fetch("/panel/ani/foto?d=" + d + "&v=" + encodeURIComponent(v), { headers: { Authorization: "Bearer " + key } })
        .then(function (res) { if (!res.ok) throw new Error("http"); return res.blob(); })
        .then(function (b) { return URL.createObjectURL(b); })
        .catch(function (err) { delete aniUrls[id]; throw err; });
    }
    return aniUrls[id];
  }
  var aniSum = null, aniDays = null;
  function renderAni(data) {
    var s = data.ani || { count: 0, today: false, streak: 0, last: null };
    aniSum = s;
    $("cAni").textContent = s.count ? s.count + " sayfa" : "";
    $("aniStatus").textContent = s.today ? "Bugünün sayfası hazır ✓" : "Bugün henüz fotoğraf yok";
    $("aniSub").textContent = s.streak >= 2 ? s.streak + " gün üst üste" : s.last ? "Son sayfa: " + dayTitle(s.last.d) : "İlk sayfanı bugün aç. Telegram'da fotoğrafın altına \"anı\" yazman da yeter.";
    $("aniAdd").textContent = s.today ? "Bugünü değiştir" : "Bugünü ekle";
    var thumb = $("aniThumb");
    if (!s.last) { thumb.textContent = "J"; thumb.removeAttribute("data-id"); return; }
    if (thumb.getAttribute("data-id") === s.last.d + s.last.v) return;
    thumb.setAttribute("data-id", s.last.d + s.last.v);
    aniPhoto(s.last.d, s.last.v).then(function (u) { thumb.textContent = ""; var im = el("img"); im.alt = dayTitle(s.last.d); im.src = u; thumb.appendChild(im); }).catch(function () {});
  }

  // Fotoğraf seçilince küçültülür (en uzun kenar 1440 px, JPEG): yükleme hızlı olur, defter yer kaplamaz
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var s = Math.min(1, 1440 / Math.max(im.naturalWidth, im.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(im.naturalWidth * s)); c.height = Math.max(1, Math.round(im.naturalHeight * s));
        var g = c.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        (function enc(q) {
          c.toBlob(function (b) {
            if (!b) return reject(new Error("resim"));
            if (b.size > 1400000 && q > .5) return enc(q - .13);
            resolve(b);
          }, "image/jpeg", q);
        })(.85);
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error("resim")); };
      im.src = url;
    });
  }
  function blobB64(b) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1] || ""); };
      r.onerror = function () { reject(new Error("okuma")); };
      r.readAsDataURL(b);
    });
  }
  function aniList() {
    return fetch("/panel/ani", { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { if (!res.ok) throw new Error("http"); return res.json(); })
      .then(function (r) { aniDays = r.days || []; return aniDays; });
  }
  var aniBlob = null;
  function aniWarn() {
    var d = $("aniDay").value, has = (aniDays || []).some(function (x) { return x.d === d; });
    $("aniWarn").textContent = has ? "Bu günün sayfası zaten var; fotoğrafı yenisiyle değişecek." : "";
  }
  $("aniAdd").addEventListener("click", function () { $("aniFile").value = ""; $("aniFile").click(); });
  $("aniFile").addEventListener("change", function () {
    var f = $("aniFile").files && $("aniFile").files[0];
    if (!f) return;
    $("aniState").textContent = "Fotoğraf hazırlanıyor…";
    shrink(f).then(function (b) {
      aniBlob = b;
      var old = $("aniPreview").src; if (old && old.indexOf("blob:") === 0) URL.revokeObjectURL(old);
      $("aniPreview").src = URL.createObjectURL(b);
      var today = fKey.format(new Date());
      $("aniDay").value = today; $("aniDay").max = today;
      $("aniCap").value = "";
      $("aniForm").classList.remove("hidden");
      revealPanel($("aniForm"),true);
      $("aniState").textContent = "";
      aniWarn();
      aniList().then(aniWarn).catch(function () {});
      $("aniCap").focus();
    }).catch(function () { $("aniState").textContent = "Bu fotoğrafı açamadım. Başka bir fotoğraf dener misin?"; });
  });
  $("aniDay").addEventListener("change", aniWarn);
  $("aniCancel").addEventListener("click", function () { $("aniForm").classList.add("hidden"); aniBlob = null; $("aniState").textContent = ""; });
  $("aniForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!aniBlob) return;
    var btn = $("aniSave"), d = $("aniDay").value;
    btn.disabled = true; $("aniState").textContent = "Deftere yapıştırılıyor…";
    blobB64(aniBlob).then(function (img) {
      return fetch("/panel/ani", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ d: d, cap: $("aniCap").value, img: img }) });
    }).then(function (res) { return res.json().then(function (r) { return { ok: res.ok, r: r }; }); })
      .then(function (x) {
        if (!x.ok) { $("aniState").textContent = x.r.error || "Kaydedilemedi."; return; }
        $("aniForm").classList.add("hidden"); aniBlob = null;
        $("aniState").textContent = dayTitle(d) + " sayfası deftere eklendi.";
        load();
      })
      .catch(function () { $("aniState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; })
      .then(function () { btn.disabled = false; });
  });

  // Sayfa sesi: kısa bir kâğıt hışırtısı (Web Audio ile üretilir, dosya yok)
  var SOUND = "jarvis-ani-ses", soundOn = true, actx = null;
  try { soundOn = localStorage.getItem(SOUND) !== "0"; } catch (e) {}
  function soundLabel() { $("bookSound").textContent = soundOn ? "Ses açık" : "Ses kapalı"; }
  function rustle() {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      var len = Math.floor(actx.sampleRate * .32), buf = actx.createBuffer(1, len, actx.sampleRate), ch = buf.getChannelData(0);
      for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
      var src = actx.createBufferSource(), bp = actx.createBiquadFilter(), g = actx.createGain(), t = actx.currentTime;
      src.buffer = buf; bp.type = "bandpass"; bp.Q.value = .8;
      bp.frequency.setValueAtTime(1800, t); bp.frequency.linearRampToValueAtTime(4200, t + .28);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .04); g.gain.exponentialRampToValueAtTime(.001, t + .32);
      src.connect(bp); bp.connect(g); g.connect(actx.destination); src.start(t);
    } catch (e) {}
  }
  $("bookSound").addEventListener("click", function () {
    soundOn = !soundOn; soundLabel();
    try { localStorage.setItem(SOUND, soundOn ? "1" : "0"); } catch (e) {}
    rustle();
  });

  var bk = { pages: [], els: {}, cur: 0, busy: false };
  function paperFace(cls) { return el("div", "face paper " + (cls || "")); }
  function backFace() { var f = el("div", "face back paper pback"); f.appendChild(el("div", "mark", "J")); return f; }
  function buildLeaf(i) {
    var pg = bk.pages[i], leaf = el("div", "leaf"), front;
    if (pg.t === "cover") {
      front = el("div", "face cover");
      front.appendChild(el("div", "crest", "J"));
      front.appendChild(el("h3", null, "ANI DEFTERİ"));
      front.appendChild(el("p", null, "Her gün bir sayfa"));
      var days = bk.pages.length - 2;
      front.appendChild(el("div", "meta", days ? days + " sayfa" + (aniSum && aniSum.streak >= 2 ? " · " + aniSum.streak + " gün üst üste" : "") : "Henüz boş"));
    } else if (pg.t === "end") {
      front = paperFace("pend");
      var today = fKey.format(new Date()), has = bk.pages.some(function (p) { return p.d === today; });
      front.appendChild(el("div", "big2", has ? "Bugünün sayfası tamam ✓" : "Bugünün sayfası boş"));
      front.appendChild(el("div", "pcap", has ? "Yarın yeni bir sayfa seni bekliyor." : "Bir fotoğraf çek, defter seni bekliyor."));
      var add = el("button", null, has ? "Fotoğrafı değiştir" : "Fotoğraf ekle");
      add.type = "button";
      add.addEventListener("click", function () { closeBook(); $("aniFile").value = ""; $("aniFile").click(); });
      front.appendChild(add);
    } else {
      front = paperFace();
      var date = el("div", "pdate", dayTitle(pg.d));
      date.appendChild(el("small", null, weekday(pg.d)));
      front.appendChild(date);
      var pol = el("div", "polaroid"), ph = el("div", "ph");
      pol.style.transform = "rotate(" + (i % 2 ? 1.6 : -1.8) + "deg)";
      pol.appendChild(ph); front.appendChild(pol);
      if (pg.cap) front.appendChild(el("div", "pcap", pg.cap));
      front.appendChild(el("div", "pnum", String(i)));
      var del = el("button", "mini pdel", "Sil");
      del.type = "button"; del.setAttribute("aria-label", dayTitle(pg.d) + " sayfasını sil");
      var armed = null;
      del.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (!armed) { del.classList.add("warn"); del.textContent = "Silinsin mi?"; armed = setTimeout(function () { armed = null; del.classList.remove("warn"); del.textContent = "Sil"; }, 3000); return; }
        clearTimeout(armed); del.disabled = true;
        fetch("/panel/ani", { method: "DELETE", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ d: pg.d }) })
          .then(function (res) { if (!res.ok && res.status !== 404) throw new Error("http"); removePage(i); load(); })
          .catch(function () { del.disabled = false; del.textContent = "Sil"; del.classList.remove("warn"); armed = null; });
      });
      front.appendChild(del);
      pg.ph = ph; pg.pol = pol;
    }
    leaf.appendChild(front);
    leaf.appendChild(backFace());
    return leaf;
  }
  function leafAt(i) { if (!bk.els[i]) bk.els[i] = buildLeaf(i); return bk.els[i]; }
  function loadPhoto(i) {
    var pg = bk.pages[i];
    if (!pg || !pg.d || pg.loaded) return;
    leafAt(i);
    pg.loaded = true;
    aniPhoto(pg.d, pg.v).then(function (u) {
      var probe = new Image();
      probe.onload = function () { if (probe.naturalWidth > probe.naturalHeight * 1.1) pg.pol.classList.add("wide"); pg.ph.style.backgroundImage = "url(\"" + u + "\")"; };
      probe.src = u;
    }).catch(function () { pg.loaded = false; });
  }
  // Yalnızca açık sayfa, altındaki ve bir önceki (çevrilmiş) sayfa sahnede durur
  function layout() {
    var box = $("bookPages"), n = bk.pages.length;
    box.textContent = "";
    [bk.cur + 1, bk.cur, bk.cur - 1].forEach(function (i) {
      if (i < 0 || i >= n) return;
      var leaf = leafAt(i);
      leaf.classList.remove("turning");
      leaf.style.transition = "none";
      leaf.style.zIndex = String(n - i);
      leaf.style.transform = i < bk.cur ? "rotateY(-180deg)" : "rotateY(0deg)";
      leaf.style.visibility = i < bk.cur ? "hidden" : "visible";
      box.appendChild(leaf);
    });
    void box.offsetWidth;
    [bk.cur - 1, bk.cur, bk.cur + 1, bk.cur + 2].forEach(loadPhoto);
    var pg = bk.pages[bk.cur];
    $("bookPos").textContent = pg.t === "cover" ? "ANI DEFTERİ" : pg.t === "end" ? "SON SAYFA" : bk.cur + " / " + (n - 2) + " · " + dayTitle(pg.d).toUpperCase();
    $("bookRange").max = String(n - 1); $("bookRange").value = String(bk.cur);
    $("bookPrev").disabled = bk.cur === 0; $("bookNext").disabled = bk.cur === n - 1;
  }
  function animate(leaf, deg, done) {
    leaf.style.transition = "";
    leaf.classList.add("turning");
    var finished = false;
    function end() { if (finished) return; finished = true; leaf.removeEventListener("transitionend", onEnd); done(); }
    function onEnd(ev) { if (ev.target === leaf && ev.propertyName === "transform") end(); }
    leaf.addEventListener("transitionend", onEnd);
    setTimeout(end, 900);
    leaf.style.transform = "rotateY(" + deg + "deg)";
  }
  function next() {
    if (bk.busy || bk.cur >= bk.pages.length - 1) return;
    bk.busy = true; rustle();
    animate(leafAt(bk.cur), -180, function () { bk.cur++; bk.busy = false; layout(); });
  }
  function prev() {
    if (bk.busy || bk.cur <= 0) return;
    bk.busy = true; rustle();
    var leaf = leafAt(bk.cur - 1);
    leaf.style.visibility = "visible";
    void leaf.offsetWidth;
    animate(leaf, 0, function () { bk.cur--; bk.busy = false; layout(); });
  }
  function jump(i) { if (bk.busy || i === bk.cur) return; bk.cur = Math.max(0, Math.min(bk.pages.length - 1, i)); layout(); }
  function removePage(i) {
    bk.pages.splice(i, 1);
    bk.els = {};
    bk.pages.forEach(function (p) { p.loaded = false; });
    if (bk.cur >= bk.pages.length) bk.cur = bk.pages.length - 1;
    layout();
  }
  function openBook() {
    var b = $("aniOpen");
    b.disabled = true;
    aniList().then(function (days) {
      bk.pages = [{ t: "cover" }].concat(days.map(function (x) { return { t: "day", d: x.d, cap: x.cap, v: x.v }; }), [{ t: "end" }]);
      bk.els = {}; bk.busy = false;
      var target = days.length ? days.length : 1;
      bk.cur = 0;
      $("book").classList.remove("hidden"); $("book").classList.add("show");
      revealPanel($("stage"));
      soundLabel();
      layout();
      // Kapak açılır ve defter en son sayfadan başlar: kapağın altına son sayfa konur
      if (target !== 1) {
        var box = $("bookPages"), first = leafAt(1), under = leafAt(target);
        if (first.parentNode === box) box.removeChild(first);
        under.style.transition = "none"; under.style.transform = "rotateY(0deg)"; under.style.visibility = "visible"; under.style.zIndex = "1";
        box.insertBefore(under, box.firstChild);
      }
      loadPhoto(target);
      bk.busy = true;
      setTimeout(function () {
        rustle();
        animate(leafAt(0), -180, function () { bk.cur = target; bk.busy = false; layout(); });
      }, 450);
    }).catch(function () { $("aniState").textContent = "Defter açılamadı, yeniden dener misin?"; })
      .then(function () { b.disabled = false; });
  }
  function closeBook() {
    $("book").classList.add("hidden"); $("book").classList.remove("show");
    $("bookPages").textContent = "";
    bk.els = {};
  }
  $("aniOpen").addEventListener("click", openBook);
  $("bookClose").addEventListener("click", closeBook);
  $("bookNext").addEventListener("click", next);
  $("bookPrev").addEventListener("click", prev);
  $("bookRange").addEventListener("input", function () { jump(Number($("bookRange").value)); });
  $("bookRange").addEventListener("change", rustle);
  document.addEventListener("keydown", function (ev) {
    if ($("book").classList.contains("hidden")) return;
    if (ev.key === "Escape") closeBook();
    if (ev.key === "ArrowRight") next();
    if (ev.key === "ArrowLeft") prev();
  });
  // Parmakla çevirme: sayfa parmağı izler; yarıdan fazla çevrilince kendiliğinden tamamlanır
  var drag = null;
  $("stage").addEventListener("pointerdown", function (ev) {
    if (bk.busy || ev.target.closest("button")) return;
    drag = { x: ev.clientX, t: Date.now(), w: $("bookPages").offsetWidth, leaf: null, mode: null, deg: 0 };
    try { $("stage").setPointerCapture(ev.pointerId); } catch (e) {}
  });
  $("stage").addEventListener("pointermove", function (ev) {
    if (!drag) return;
    var dx = ev.clientX - drag.x;
    if (!drag.mode) {
      if (Math.abs(dx) < 8) return;
      if (dx < 0 && bk.cur < bk.pages.length - 1) drag.mode = "next";
      else if (dx > 0 && bk.cur > 0) drag.mode = "prev";
      else return;
      drag.leaf = leafAt(drag.mode === "next" ? bk.cur : bk.cur - 1);
      drag.leaf.style.transition = "none";
      drag.leaf.style.visibility = "visible";
      drag.leaf.classList.add("turning");
    }
    var f = Math.max(0, Math.min(1, Math.abs(dx) / (drag.w * 1.05)));
    drag.deg = drag.mode === "next" ? (dx < 0 ? -180 * f : 0) : (dx > 0 ? -180 + 180 * f : -180);
    drag.leaf.style.transform = "rotateY(" + drag.deg + "deg)";
  });
  function endDrag(ev) {
    if (!drag) return;
    var d = drag; drag = null;
    if (!d.mode) {
      var r = $("bookPages").getBoundingClientRect(), x = (ev.clientX - r.left) / r.width;
      if (ev.type === "pointerup" && Date.now() - d.t < 500) { if (x > .55) next(); else if (x < .4) prev(); }
      return;
    }
    var fast = Date.now() - d.t < 280;
    bk.busy = true;
    if (d.mode === "next") {
      var go2 = d.deg < -75 || (fast && d.deg < -12);
      if (go2) rustle();
      animate(d.leaf, go2 ? -180 : 0, function () { if (go2) bk.cur++; bk.busy = false; layout(); });
    } else {
      var back2 = d.deg > -105 || (fast && d.deg > -168);
      if (back2) rustle();
      animate(d.leaf, back2 ? 0 : -180, function () { if (back2) bk.cur--; bk.busy = false; layout(); });
    }
  }
  $("stage").addEventListener("pointerup", endDrag);
  $("stage").addEventListener("pointercancel", endDrag);

  // Bütün bekleyen hatırlatmalar. SİL'e iki kez dokununca silinir (yanlışlıkla silinmesin).
  // Maillerde ve duyurularda bulunan tarihler: Jarvis kendiliğinden hatırlatma kurmaz, HATIRLAT'a basınca kurar.
  var dateDone = {};   // kurulanlar: depo listesi birkaç saniye geç güncellenebilir, düğme yeniden çıkmasın
  function renderDates(box, all) {
    var dates = all.filter(function (d) { return !dateDone[d.id]; });
    if (!dates.length) return;
    var wrap = el("div", "datebox"), ul = el("ul", "list");
    wrap.appendChild(el("div", "subhead", "MAİLLERDE BULUNAN TARİHLER"));
    dates.forEach(function (d) {
      var w = el("span", "rem");
      w.appendChild(el("span", null, d.text));
      var b = el("button", "mini", "Hatırlat");
      b.type = "button";
      b.title = "3 gün, 1 gün ve 2 saat önce hatırlatır";
      b.addEventListener("click", function () {
        b.disabled = true; b.textContent = "…";
        fetch("/panel/date", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ id: d.id }) })
          .then(function (res) { return res.json().then(function (r) { if (!res.ok && res.status !== 409) throw new Error(r.error || ""); }); })
          .then(function () { dateDone[d.id] = true; b.textContent = "Kuruldu ✓"; setTimeout(load, 1500); })
          .catch(function (err) { b.disabled = false; b.textContent = "Hatırlat"; b.title = err.message || "Kurulamadı, yeniden dene"; });
      });
      w.appendChild(b);
      var li = row(dayLabel(d.at), w, (d.allDay ? "" : fTime.format(new Date(d.at)) + " · ") + left(d.at) + (d.source ? " · " + d.source : ""));
      if (d.mail) sourceMail(li, d.mail);
      ul.appendChild(li);
    });
    wrap.appendChild(ul);
    box.appendChild(wrap);
  }
  function renderReminders(data) {
    var box = $("reminders"), ul = el("ul", "list"), list = data.reminders || [];
    box.textContent = "";
    renderDates(box, data.dates || []);
    $("cReminders").textContent = list.length ? list.length + " hatırlatma" : "";
    if (!list.length) {
      box.appendChild(el("div", "empty", "Bekleyen hatırlatma yok. Eklemek için yaz: \"yarın 15:00'te kütüphaneye gitmeyi hatırlat\""));
      return;
    }
    list.forEach(function (r) {
      var w = el("span", "rem");
      w.appendChild(el("span", null, r.text));
      w.appendChild(delButton("/panel/reminder", { key: r.key }));
      ul.appendChild(row(dayLabel(r.at), w, fTime.format(new Date(r.at)) + " · " + left(r.at) + (r.auto ? " · maildeki tarihten" : "")));
    });
    box.appendChild(ul);
  }
  // "+ Ekle": hatırlatma Jarvis'e yazılarak kurulur; yazma çubuğu örnekle açılır
  $("addReminder").addEventListener("click", function () {
    var input = $("chatInput");
    showChat();
    input.focus();
    input.placeholder = "yarın 15:00'te sporu hatırlat";   // dar telefonda sığan örnek; yazınca ya da çubuktan çıkınca kalkar
    ["input", "blur"].forEach(function (e) { input.addEventListener(e, function () { input.placeholder = "Jarvis'e yaz…"; }, { once: true }); });
  });

  // Son mailler: konu, gönderen ve kısa önizleme. "DEVAMINI GÖSTER" mailin tamamını getirir.`;
