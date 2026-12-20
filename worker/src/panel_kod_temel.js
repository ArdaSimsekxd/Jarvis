// Sayfa betiğinin başı: ortak yardımcılar ve parçacıklı Jarvis çekirdeği (core).
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
export const PANEL_JS_TEMEL = String.raw`(function () {
  "use strict";
  var STORE = "jarvis-panel-key";
  var BUILD = "__SURUM__";   // sunucu sayfayı gönderirken doldurur

  // Jarvis'in yeni sürümü kurulduysa sayfa kendini yeniler (ana ekrandaki uygulama eski sayfada kalmasın).
  // Dakikada en fazla bir kez: bir sorun olursa döngüye girmez.
  function stale(v) {
    if (!v || v === BUILD) return false;
    try {
      if (Date.now() - Number(sessionStorage.getItem("jarvis-yenilendi") || 0) < 60000) return false;
      sessionStorage.setItem("jarvis-yenilendi", String(Date.now()));
    } catch (e) { return false; }
    location.reload();
    return true;
  }
  var key = location.hash.replace(/^#/, "");
  try {
    if (key) localStorage.setItem(STORE, key); else key = localStorage.getItem(STORE) || "";
  } catch (e) { /* gizli sekme: yalnızca adresteki anahtar */ }

  var TZ = "Europe/Istanbul";
  var fTime = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  var fDate = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  var fDay = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit" });
  var fKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function dayLabel(ms) {
    var k = fKey.format(new Date(ms)), now = Date.now();
    if (k === fKey.format(new Date(now))) return "Bugün";
    if (k === fKey.format(new Date(now + 864e5))) return "Yarın";
    return fDay.format(new Date(ms));
  }
  function left(ms) {
    var d = ms - Date.now(), a = Math.abs(d), m = Math.round(a / 6e4), h = Math.floor(m / 60), day = Math.floor(h / 24);
    var t = day >= 2 ? day + " gün" : h >= 1 ? h + " sa " + (m % 60) + " dk" : m + " dk";
    return d < 0 ? t + " geçti" : t;
  }
  // Kısa kalan süre (özet kartında sağdaki değer): "1g 9sa", "5sa 3dk", "12 dk"
  function short(ms) {
    var m = Math.max(0, Math.round((ms - Date.now()) / 6e4)), h = Math.floor(m / 60), d = Math.floor(h / 24);
    return d >= 1 ? d + "g " + (h % 24) + "sa" : h >= 1 ? h + "sa " + (m % 60) + "dk" : m + " dk";
  }
  function ago(ms) {
    var m = Math.round((Date.now() - ms) / 6e4);
    if (m < 60) return m + " dk önce";
    if (m < 1440) return Math.floor(m / 60) + " sa önce";
    return dayLabel(ms);
  }
  function isToday(ms) { return Boolean(ms) && fKey.format(new Date(ms)) === fKey.format(new Date()); }
  function empty(box, text) { box.textContent = ""; box.appendChild(el("div", "empty", text)); }
  // Satır parçacıklara dağılıp söner (Jarvis'in çekirdeğinin parçacıkları), sonra veri yenilenir
  function vanish(item, then) {
    core.unmake(item.getBoundingClientRect(), 70);
    item.classList.add("gone");
    setTimeout(then, 560);
  }
  function row(when, title, sub, cls) {
    var li = el("li", "row" + (cls ? " " + cls : ""));
    li.appendChild(el("span", "when", when));
    var w = el("span", "what");
    if (typeof title === "string") w.appendChild(document.createTextNode(title)); else w.appendChild(title);
    if (sub) w.appendChild(el("span", "sub", sub));
    li.appendChild(w);
    return li;
  }
  // Geniş ekranda bölüm sayfası sohbetin yanında durur; telefonda sohbetin üstünü kapatır
  function wide() { return Boolean(window.matchMedia && window.matchMedia("(min-width: 1100px)").matches); }
  var view = "chat";

  // ---------- büyük Jarvis: binlerce küçük parçacık ----------
  // Halkalar, saniye yayı ve ortadaki saat tuvale parçacıklarla çizilir. Her parçacık bir yayla kendi yerine bağlıdır:
  // imleç (telefonda parmak) üstünden geçince savrulur, gidince yerine döner ve şekil yeniden birleşir. Dokununca
  // dalga gibi dağılır; dakika değişince saatin parçacıkları yeni rakamlara akar. Dinlerken mikrofona gelen ses
  // halkaları büyütür, düşünürken halkalar hızlanır ve iç yay döner, konuşurken parlar, bağlantı yokken söner.
  // Yalnızca görünürken çizer: telefonda Konuşma'dayken, bir bölüm açıkken ya da uygulama arka plandayken durur.
  var core = (function () {
    var nop = function () {};
    var none = { assemble: nop, signal: nop, word: nop, text: nop, wake: nop, level: nop, burst: nop, pulse: nop, look: nop, away: nop, reach: nop, absorb: nop, emit: nop, make: nop, unmake: nop, move: nop, feel: nop, corners: nop, spark: nop, shown: function () { return false; }, dragged: function () { return false; } };
    var cv = $("coreCv"), host = $("core"), g = null;
    try { g = window.requestAnimationFrame && cv.getContext ? cv.getContext("2d") : null; } catch (e) { g = null; }
    if (!g) return none;
    host.classList.add("cv");
    var TAU = Math.PI * 2, CAP = 10400, N = 0;
    var hx = new Float32Array(CAP), hy = new Float32Array(CAP), ha = new Float32Array(CAP), fr = new Float32Array(CAP);
    var x = new Float32Array(CAP), y = new Float32Array(CAP), vx = new Float32Array(CAP), vy = new Float32Array(CAP);
    var sz = new Float32Array(CAP), al = new Float32Array(CAP), rn = new Float32Array(CAP);
    var gp = new Uint8Array(CAP), cl = new Uint8Array(CAP), bk = new Uint8Array(CAP), order = new Uint16Array(CAP);
    // Parça grupları ve dönme hızları (tur/saniye; eksi: ters yön)
    var STILL = 0, TICKS = 1, SEG = 2, DOTS = 3, SCAN = 4, THINK = 5, RIBBON = 6, TRACK = 7, TEXT = 8, DUST = 9, AIM = 10, GLOBE = 11, G = 12;
    var SPEED = [0, 1 / 180, -1 / 70, 1 / 110, 1 / 9, 1 / 0.9, 0, 0, 0, 1 / 40, 0, 0];
    // Derinlik: Jarvis bir yere bakınca iç katmanlar dıştakilerden çok kayar (göz gibi; birim, tam bakışta)
    var DEPTH = [1.5, 1, 2.5, 3, 5, 5, 6, 4, 9, 7, 0, 7];
    var rot = new Float32Array(G), gc = new Float32Array(G), gs = new Float32Array(G), gr = new Float32Array(G), ga = new Float32Array(G);
    // Koordinatlar 400 birimlik bir kare içinde, merkez (200, 200); tuval her yandan 40 birim taşar
    function add(r, a, grp, c, size, alpha) {
      if (N >= CAP) return;
      var i = N++, s = Math.random() * TAU, d = 120 + Math.random() * 160;
      hx[i] = Math.cos(a) * r; hy[i] = Math.sin(a) * r; ha[i] = a;
      fr[i] = ((a / TAU + 0.25) % 1 + 1) % 1;   // tepeden saat yönünde kesir (saniye yayı)
      gp[i] = grp; cl[i] = c; sz[i] = size; al[i] = alpha; rn[i] = Math.random();
      // Açılışta dağınık başlar, yerine toplanır
      x[i] = 200 + hx[i] + Math.cos(s) * d; y[i] = 200 + hy[i] + Math.sin(s) * d;
    }
    // Bir yay boyunca eşit aralıklı parçacıklar (len radyan, step birim)
    function arc(r, from, len, step, grp, c, size, alpha) {
      var n = Math.max(1, Math.round(len * r / step));
      for (var k = 0; k < n; k++) add(r, from + len * (k + 0.5) / n, grp, c, size, alpha);
    }
    // Prototipteki ince ölçek, yörüngeler ve iki tarama yayı.
    var k, j;
    for (k = 0; k < 180; k++) {
      var n = k % 15 === 0 ? 6 : k % 5 === 0 ? 3 : 2;
      for (j = 0; j < n; j++) add(189 + j * 1.6, k * TAU / 180, TICKS, 0, 1.1, n === 6 ? 0.65 : 0.25);
    }
    arc(217, 0, TAU, 3.5, STILL, 1, 1.2, 0.35);
    arc(182, 0, TAU, 3.5, DOTS, 1, 1.2, 0.45);
    arc(167, 0, TAU, 2.8, TRACK, 0, 1.2, 0.13);
    for (k = 0; k < 4; k++) arc(189, k * TAU / 4, 0.39, 1.7, SEG, 0, 1.6, 0.6);
    arc(167, 0, 0.75, 1.8, SCAN, 0, 1.6, 0.85);
    arc(167, Math.PI, 0.33, 1.8, SCAN, 0, 1.6, 0.85);
    arc(170, 0, 1.25, 1.7, THINK, 0, 1.8, 1);
    arc(170, Math.PI, 1.25, 1.7, THINK, 0, 1.8, 1);
    // Nişan işareti: dış halkanın üstünde, Jarvis'in baktığı ya da basılan kutuyu gösterir
    arc(205, -0.17, 0.34, 1.5, AIM, 0, 1.6, 1);
    arc(208.5, -0.1, 0.2, 1.5, AIM, 0, 1.6, 1);
    add(199.5, 0, AIM, 0, 2.2, 1); add(202, -0.012, AIM, 0, 2, 1); add(202, 0.012, AIM, 0, 2, 1);
    for (k = 0; k < 520; k++) add(95 + Math.random() * 139, Math.random() * TAU, DUST, 0, 0.6 + Math.random() * 1.6, Math.random() * 0.65);

    // Her çizginin düğümleri de fizik motorunun parçacıklarıdır. Saat için 2800 nokta ayır.
    var orbTime = 0, strands = [];
    var small = !wide(), meridians = small ? 32 : 48, ribbons = small ? 24 : 36;
    var gx = new Float32Array(CAP), gy = new Float32Array(CAP), gz = new Float32Array(CAP);
    function strand(group, index, count, samples) {
      var q = index / count, b = q * TAU;
      strands.push({ start: N, length: samples });
      for (var j = 0; j < samples; j++) {
        var a = TAU * j / samples, i = N;
        add(140, a, group, 0, 0.8 + Math.random() * 0.9, group === GLOBE ? 0.24 : 0.45);
        if (group === GLOBE) {
          gx[i] = Math.cos(a); gy[i] = Math.sin(a) * Math.cos(b); gz[i] = Math.sin(a) * Math.sin(b);
          hx[i] = 3 * b + 2 * a; hy[i] = 6 * a + b;
        } else {
          gx[i] = Math.cos(a); gy[i] = Math.sin(a); gz[i] = q;
        }
      }
    }
    for (k = 0; k < meridians; k++) strand(GLOBE, k, meridians, 52);
    var ribbonStart = N;
    for (k = 0; k < ribbons; k++) strand(RIBBON, k, ribbons, 68);
    var T0 = N, TN = Math.min(2800, CAP - N);   // kalan parçacıklar saatin rakamlarını çizer
    for (k = 0; k < TN; k++) add(Math.random() * 30, Math.random() * TAU, TEXT, 2, 1.35, 0);

    // Saat: yazı gizli bir tuvale çizilir, dolu pikseller parçacıkların yeni yeri olur. Noktalar soldan sağa
    // sıralanır; böylece dakika değişince parçacıklar yakınlarındaki yeni rakama akar.
    var tc = document.createElement("canvas"), tg = null, face = "";
    function text(str) {
      face = str;
      var pts = [];
      try {
        if (!tg) { tc.width = 400; tc.height = 160; tg = tc.getContext("2d"); }
        var fs = 112, font = function (p) { return "700 " + p + "px Rajdhani, Saira, sans-serif"; };
        tg.clearRect(0, 0, 400, 160);
        tg.font = font(fs);
        var w = tg.measureText(str).width;
        if (w > 330) tg.font = font(Math.floor(fs * 330 / w));
        tg.fillStyle = "#fff"; tg.textAlign = "center"; tg.textBaseline = "middle";
        tg.fillText(str, 200, 84);
        var d = tg.getImageData(0, 0, 400, 160).data;
        for (var sx = 0; sx < 400; sx += 2) for (var sy = 0; sy < 160; sy += 2) if (d[(sy * 400 + sx) * 4 + 3] > 120) pts.push(sx / 2 - 100, sy / 2 - 50);
      } catch (e) { return; }
      var m = pts.length / 2;
      if (!m) return;
      // Nokta fazlaysa eşit aralıkla seçilir; azsa artan parçacıklar görünmeden bir noktanın üstünde bekler
      for (var i = 0; i < TN; i++) {
        var p = T0 + i, q = m > TN ? Math.floor(i * m / TN) : i % m;
        hx[p] = pts[q * 2]; hy[p] = pts[q * 2 + 1];
        al[p] = i < m ? 0.95 : 0;
        vx[p] += (Math.random() - 0.5) * 3; vy[p] += (Math.random() - 0.5) * 3;
      }
      wake();
    }
    if (document.fonts && document.fonts.load) document.fonts.load("700 66px Rajdhani").then(function () { if (face) text(face); }, function () {});

    // Fizik: her parçacık yerine bir yayla çekilir, imleç yakınındakileri iter (biraz da döndürür ve sürükler)
    var px = 0, py = 0, pOn = false, pvx = 0, pvy = 0, down = null, moved = false;
    var signalAge=0, warning=false, voicePeak=0;
    var lvl = 0, lvlT = 0, think = 0, R = 50, K = 0.045, DAMP = 0.86;
    // Ses bantları (0..1): pes nefesi, halkaları ve küreyi büyütür, orta halkalarda dönen bir dalga yapar, tiz parçacıkları
    // titretip çekirdeği parlatır; hece vurgusunda ortadan dalga çıkar (en fazla 1/8 saniyede bir). Bant yoksa hepsi söner.
    var vlo = 0, vmid = 0, vhi = 0, vPrev = 0, vKick = 0;
    // Bakış (gzx, gzy: -1..1) ve nişan: look 0 boşta gezinir, 1 imlece bakar, 2 bir kutuya kilitlenir.
    // hold: basılan kutuya, yazılan mesaja ya da cevaba kısa bir süre bakma; bitince imleç bir kutunun üstünde değilse (over)
    // bakış serbest kalır. Yoksa Jarvis ilk cevaptan sonra oraya kilitli kalıyor, tarayan ışığı da dönmüyordu.
    var gzx = 0, gzy = 0, tgx = 0, tgy = 0, look = 0, aimA = -Math.PI / 2, aimOn = 0, hold = 0, flash = 0, over = false;
    function turn(d) { return d - TAU * Math.round(d / TAU); }
    function step(now) {
      var b = document.body.classList, off = b.contains("j-off"), thinking = b.contains("j-think"), speaking = b.contains("j-speak");
      var mult = off ? 0.3 : thinking ? 4 : 1, i, q;
      if (signalAge>0) signalAge--;
      voicePeak *= 0.88;
      var amp = b.contains("j-listen") ? lvlT : speaking ? Math.max(voicePeak, speechLevel()) : 0;
      lvl += (amp - lvl) * 0.25;
      var vb = (b.contains("j-listen") ? micBands() : speaking ? speechBands() : null) || [0, 0, 0];
      vlo += (vb[0] - vlo) * (vb[0] > vlo ? 0.45 : 0.12); vmid += (vb[1] - vmid) * (vb[1] > vmid ? 0.5 : 0.14); vhi += (vb[2] - vhi) * (vb[2] > vhi ? 0.6 : 0.2);
      var vOn = vlo + vmid + vhi > 0.01, sway = vOn ? 0 : 1;   // gerçek ses varken yapay salınım durur
      var ve = (vb[0] + vb[1]) / 2;
      if (ve > 0.18 && ve > vPrev * 1.5 + 0.05 && now - vKick > 125) { burst(200, 200, Math.min(7, 2 + ve * 6)); vKick = now; }
      vPrev = vPrev * 0.8 + ve * 0.2;
      think += ((thinking ? 1 : 0) - think) * 0.08;
      // Boştayken bakış yavaşça gezinir; imleç Jarvis'in üstündeyse karşıya (sana) bakar
      var wx = tgx, wy = tgy;
      if (pOn) { wx = 0; wy = 0; } else if (!look) { wx = 0.34 * Math.sin(now / 2300) + 0.12 * Math.sin(now / 870 + 1); wy = 0.28 * Math.sin(now / 3100 + 2) + 0.1 * Math.sin(now / 1270); }
      gzx += (wx - gzx) * 0.07; gzy += (wy - gzy) * 0.07;
      if (!look && !hold) aimA = Math.atan2(gzy, gzx);
      if (hold && !--hold && !over) look = 0;
      aimOn += ((look === 2 || hold ? 1 : 0) - aimOn) * 0.09;
      flash *= 0.93;
      flash = Math.max(flash, vhi * 0.25);
      for (q = 0; q < G; q++) {
        if (q === AIM) rot[q] += turn(aimA - rot[q]) * 0.14;
        else rot[q] += SPEED[q] * TAU / 60 * (q === THINK ? 1 : q === SCAN && thinking ? 2.5 : mult);
        // Bir kutuya bakarken tarayan ışık oraya kilitlenir
        if (q === SCAN && !thinking && aimOn > 0.02) rot[q] += turn(aimA - 0.375 - rot[q]) * 0.12 * aimOn;
        gc[q] = Math.cos(rot[q]); gs[q] = Math.sin(rot[q]); gr[q] = 1; ga[q] = off ? 0.55 : 1;
      }
      ga[AIM] *= 0.2 + 0.8 * aimOn;
      gr[TICKS] = 1 + lvl * 0.04 + vlo * 0.06 + vmid * 0.05; gr[SEG] = 1 + lvl * 0.07 + vlo * 0.1; gr[DOTS] = 1 + lvl * 0.05 + vmid * 0.08;
      ga[THINK] = think; ga[SCAN] *= 1 - think * 0.5;
      orbTime += 0.008 * (off ? 0.3 : 1 + think * 2);
      var t = orbTime, radius = 144 * (1 + lvl * 0.14 + vlo * 0.22 - think * 0.16 + (speaking ? 0.018 * sway * Math.sin(now / 90) : 0.032 * Math.sin(t * 2.6)));
      pvx *= 0.7; pvy *= 0.7;
      for (i = 0; i < N; i++) {
        var gq = gp[i], tx, ty;
        var dep = DEPTH[gq];
        if (gq === TEXT) {
          tx = 200 + hx[i] + gzx * dep; ty = 200 + hy[i] + gzy * dep;
          var jt2 = lvl * 2.5 + vhi * 4 + vmid * 1.5;
          if (jt2 > 0.05) { tx += Math.sin(now / 37 + rn[i] * 40) * jt2; ty += Math.cos(now / 41 + rn[i] * 50) * jt2; }
        } else if (gq === GLOBE) {
          // Dönüş açısını kürenin derinliği ve yüzey dalgasıyla değiştir.
          var X = gx[i], Y = gy[i], Z = gz[i];
          var wave = Math.sin(Y * 4.4 + t * 1.3 + Z * 3) + 0.52 * Math.cos(X * 5.2 - t * 1.6 - Z * 3.1) +
            0.32 * Math.sin(Y * 7 + X * 4 + t * 2);
          var angle = wave * 0.74 + 0.42 * Math.sin(3 * Z + t) + t * 0.26 + gzx * 0.14;
          var scale = radius * (0.932 + 0.064 * Math.sin(hx[i] + t) + 0.041 * Math.cos(hy[i] - t * 2) + 0.025 * Math.sin(5 * X - 6 * Y + t));
          var ca = Math.cos(angle), sa = Math.sin(angle);
          tx = 200 + (X * ca - Y * sa) * scale + gzx * dep;
          ty = 200 + (X * sa + Y * ca) * scale + gzy * dep;
        } else if (gq === RIBBON) {
          var u = ha[i], v = gz[i];
          var band = radius * (0.85 + 0.105 * Math.sin(u * 3 + t + v * 3.3) +
            0.053 * Math.sin(u * 5 - t * 1.2 + v * 4) + 0.065 * Math.cos(2 * u + t * 1.7 - v * 4) +
            0.014 * Math.sin(u * 10 + v * 9));
          tx = 200 + gx[i] * band + gzx * dep; ty = 200 + gy[i] * band + gzy * dep;
        } else {
          var m = gr[gq];
          // Baktığı kutunun yönünde halkalar hafifçe dışarı şişer
          if (aimOn > 0.02 && gq !== DUST && gq !== AIM) { var c = Math.cos(ha[i] + rot[gq] - aimA); if (c > 0) { c = c * c; m += aimOn * 0.04 * c * c * c; } }
          // Sesle halkada dönen dalga (orta bant) ve tizde ince titreşim
          if (vOn && gq !== AIM) {
            m += vmid * 0.11 * (0.5 + 0.5 * Math.sin(ha[i] * 5 + now / 140 + gq)) + vlo * 0.03 * Math.sin(ha[i] * 3 - now / 260);
            if (vhi > 0.03) m += vhi * 0.035 * Math.sin(now / 19 + rn[i] * 70);
          }
          tx = 200 + (hx[i] * gc[gq] - hy[i] * gs[gq]) * m + gzx * dep; ty = 200 + (hx[i] * gs[gq] + hy[i] * gc[gq]) * m + gzy * dep;
        }
        var ax = (tx - x[i]) * K, ay = (ty - y[i]) * K;
        if (pOn) {
          var ex = x[i] - px, ey = y[i] - py, d2 = ex * ex + ey * ey;
          if (d2 < R * R) {
            // Her parçacık kendi açısıyla ve gücüyle kaçar: delik düzgün bir daire değil, kırık parçalar olur
            var d = Math.sqrt(d2) + 0.01, f = 1 - d / R, jt = (rn[i] - 0.5) * 1.2;
            f = f * f * 4 * (0.35 + rn[i]);
            ax += (ex - ey * jt) / d * f + pvx * f * 0.05;
            ay += (ey + ex * jt) / d * f + pvy * f * 0.05;
          }
        }
        vx[i] = (vx[i] + ax) * DAMP; vy[i] = (vy[i] + ay) * DAMP;
        x[i] += vx[i]; y[i] += vy[i];
      }
    }

    // Çizim: parçacıklar renk ve parlaklığa göre kovalara ayrılır, her kova tek seferde boyanır
    var COL = ["#FF3040", "#A0131F", "#FFE2DE"], DIM = ["#7C2028", "#5C161C", "#A07E80"];
    var cnt = new Uint16Array(27), pos = new Uint16Array(27), cw = 0, dpr = 1, disc = null;
    function discGrad(c) {
      var d = c.createRadialGradient(200, 200, 0, 200, 200, 232);
      d.addColorStop(0, "#260710"); d.addColorStop(0.44, "#660913");
      d.addColorStop(0.62, "#8a0a1655"); d.addColorStop(1, "#ce111100");
      return d;
    }
    // Savrulan komşuları uzun çizgilerle bağlama. Taşınırken iplikler son parçalarla birlikte belirir.
    function drawOrb(c, glow, brightness) {
      if (!c.globalAlpha) return;
      c.save();
      c.globalAlpha *= Math.min(1, brightness);
      c.fillStyle = glow; c.fillRect(-32, -32, 464, 464);
      c.globalCompositeOperation = "lighter";
      for (var k = 0; k < strands.length; k++) {
        var line = strands[k], start = line.start, rim = start >= ribbonStart;
        c.strokeStyle = rim ? (k % 7 ? "#ff302552" : "#ff685b95") : "#ff282a45";
        c.lineWidth = rim ? 1.12 : 0.86;
        c.beginPath();
        var last = start + line.length - 1;
        var gap = true;
        // Kapalı eğriyi iki komşunun orta noktaları arasında yumuşat.
        for (var j = -1; j < line.length; j++) {
          var i = j < 0 ? last : start + j, next = i === last ? start : i + 1;
          var dx = x[next] - x[i], dy = y[next] - y[i];
          if (dx * dx + dy * dy > (rim ? 1400 : 4200)) { gap = true; continue; }
          if (gap) c.moveTo(x[i] + dx / 2, y[i] + dy / 2);
          else c.quadraticCurveTo(x[i], y[i], x[i] + dx / 2, y[i] + dy / 2);
          gap = false;
        }
        c.stroke();
      }
      c.restore();
    }
    function draw(now) {
      var w = cv.clientWidth || 0;
      if (w !== cw) { cw = w; dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); disc = null; }
      if (!cw) return;
      var cls = document.body.classList, s = cw / 480 * dpr, i, a, key;
      var bright = (cls.contains("j-speak") ? 1.12 + 0.18 * Math.sin(now / 130) : 1) + flash;
      var sweep = rot[SCAN] + 0.75, secF = (Date.now() % 60000) / 60000;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.clearRect(0, 0, cv.width, cv.height);
      g.setTransform(s, 0, 0, s, 40 * s, 40 * s);
      if (!disc) disc = discGrad(g);
      // Yer değiştirirken burada yalnızca inmiş parçacıklar çizilir; küre son 400 ms'de, yapı kurulurken belirir
      var moving = fB && now < fEnd;
      g.save(); g.translate(gzx * 6, gzy * 6);
      if (moving) g.globalAlpha = Math.max(0, 1 - (fEnd - now) / 400);
      drawOrb(g, disc, ga[GLOBE] * bright);
      g.restore();
      cnt.fill(0);
      for (i = 0; i < N; i++) {
        var q = gp[i];
        if (!al[i] || moving && now < fDe[i] + fDu[i]) { bk[i] = 0; cnt[0]++; continue; }
        a = al[i] * ga[q];
        if (q === TRACK) a = (fr[i] <= secF ? 0.46 : 0.13) * ga[q];   // geçen saniyeler parlak
        else if (q === GLOBE) a *= 0.54 + 0.46 * gz[i];
        else if (q < SCAN) {   // tarayan ışığın arkasındaki halkalar parlar
          var dd = ((sweep - ha[i] - rot[q]) % TAU + TAU) % TAU;
          if (dd < 0.9) a += (1 - dd / 0.9) * 0.4 * ga[q];
        }
        a = a * bright + Math.min(0.5, (Math.abs(vx[i]) + Math.abs(vy[i])) * 0.06);   // savrulan parçacık parlar
        key = a <= 0.03 ? 0 : cl[i] * 9 + Math.min(8, Math.ceil(a * 8));
        bk[i] = key; cnt[key]++;
      }
      if (signalAge>0 && !moving) {
        var phase=1-signalAge/60;
        g.save();
        g.strokeStyle=warning ? "#ff2038" : "#fff1d0";
        g.lineWidth=warning ? 4 : 2;
        g.globalAlpha=(1-phase)*0.85;
        g.beginPath(); g.arc(200,200,warning ? 172+12*Math.sin(phase*TAU*2) : 88+phase*142,0,TAU); g.stroke();
        g.restore();
      }
      var sum = 0;
      for (key = 0; key < 27; key++) { pos[key] = sum; sum += cnt[key]; }
      for (i = 0; i < N; i++) { key = bk[i]; if (key) order[pos[key]++] = i; }
      var colors = cls.contains("j-off") ? DIM : COL;
      for (key = 1; key < 27; key++) {
        var c = cnt[key];
        if (!c) continue;
        var end = pos[key];
        g.fillStyle = colors[(key / 9) | 0];
        g.globalAlpha = (key % 9) / 8;
        g.beginPath();
        for (var o = end - c; o < end; o++) { i = order[o]; var h = sz[i]; g.rect(x[i] - h / 2, y[i] - h / 2, h, h); }
        g.fill();
      }
    }

    // Döngü: fizik saniyede 60 adım (120 Hz ekranda da aynı hızda), çizim her karede
    var running = false, last = 0, acc = 0;
    function visible() { return !document.hidden && !$("app").classList.contains("hidden") && (wide() || (mode === "panel" && view === "chat")); }
    function frame(now) {
      if (!visible()) { running = false; return; }
      var dt = last ? Math.min(100, now - last) : 16.7, steps = 0;
      last = now; acc += dt;
      while (acc >= 16.6 && steps < 4) { step(now); acc -= 16.7; steps++; }
      if (steps === 4) acc = 0;
      draw(now);
      window.requestAnimationFrame(frame);
    }
    function wake() { if (running || !visible()) return; running = true; last = 0; acc = 16.7; window.requestAnimationFrame(frame); }

    function at(ev) {
      var r = cv.getBoundingClientRect();
      return [(ev.clientX - r.left) / (r.width || 1) * 480 - 40, (ev.clientY - r.top) / (r.height || 1) * 480 - 40];
    }
    function feel(ev) {
      var p = at(ev);
      if (pOn) { pvx = p[0] - px; pvy = p[1] - py; }
      px = p[0]; py = p[1]; pOn = true;
      if (down && Math.abs(ev.clientX - down[0]) + Math.abs(ev.clientY - down[1]) > 14) moved = true;
      wake();
    }
    host.addEventListener("pointermove", feel);
    host.addEventListener("pointerdown", function (ev) { var p = at(ev); down = [ev.clientX, ev.clientY]; moved = false; px = p[0]; py = p[1]; pvx = pvy = 0; pOn = true; wake(); });
    host.addEventListener("pointerup", function (ev) { down = null; if (ev.pointerType !== "mouse") pOn = false; });
    host.addEventListener("pointerleave", function () { pOn = false; down = null; });
    host.addEventListener("pointercancel", function () { pOn = false; down = null; });
    function burst(bx, by, power) {
      for (var i = 0; i < N; i++) {
        var ex = x[i] - bx, ey = y[i] - by, d = Math.sqrt(ex * ex + ey * ey) + 0.01, f = power * (0.4 + rn[i]) * Math.exp(-d / 110);
        vx[i] += ex / d * f; vy[i] += ey / d * f;
      }
      wake();
    }

    // Jarvis'in ekrandaki merkezi ve yarıçapı (en çok yarım saniyede bir ölçülür)
    var spot = null, spotAt = 0;
    function center() {
      var t = Date.now();
      if (!spot || t - spotAt > 500) { var r = host.getBoundingClientRect(); spot = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; spotAt = t; }
      return spot;
    }
    // Bir noktaya bakar: strong ise oraya kilitlenir (nişan işareti ve tarayan ışık o yönü gösterir)
    function lookAt(cx, cy, strong) {
      var c = center(), dx = cx - c.x, dy = cy - c.y, d = Math.sqrt(dx * dx + dy * dy) || 1, k = strong ? 1 : Math.min(1, d / 700);
      tgx = dx / d * k; tgy = dy / d * k; aimA = Math.atan2(dy, dx); look = strong ? 2 : 1;
      wake();
    }
    function mid(r) { return [r.left + r.width / 2, r.top + r.height / 2]; }
`;
