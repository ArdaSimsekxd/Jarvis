// Çekirdeğin #beamCv akışları: kutuya uçan parçacıklar, yer değiştirme, yoktan var etme.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
export const PANEL_JS_AKIS = String.raw`    // ---------- akış: Jarvis'ten bir kutuya (ya da kutudan Jarvis'e) uçan parçacıklar ----------
    // Sayfanın üstündeki saydam bir tuvale çizilir; yalnızca akış sürerken çalışır.
    var bc = $("beamCv"), bg = null, beams = [], bRun = false, bLast = 0;
    try { bg = bc.getContext("2d"); } catch (e) { bg = null; }
    // a: başlangıç noktası listesi üreten işlev, b: varış; inward: Jarvis'e doğru (varınca Jarvis parlar)
    function stream(from, to, n, inward) {
      if (!bg) return;
      var parts = [];
      for (var k = 0; k < n; k++) {
        var A = from(k), B = to(k), dx = B[0] - A[0], dy = B[1] - A[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
        var bend = (Math.random() - 0.5) * 0.5 * len;   // her parçacık kendi kavisiyle uçar
        parts.push({ ax: A[0], ay: A[1], bx: B[0], by: B[1], cx: (A[0] + B[0]) / 2 - dy / len * bend, cy: (A[1] + B[1]) / 2 + dx / len * bend,
          delay: Math.random() * 220, dur: 480 + Math.random() * 320 });
      }
      var end = 0;
      parts.forEach(function (q) { end = Math.max(end, q.delay + q.dur); });
      beams.push({ parts: parts, age: 0, end: end, hit: to(-1), inward: inward, done: false });
      runBeams();
    }
    function runBeams() { if (!bRun) { bRun = true; bLast = 0; window.requestAnimationFrame(beamFrame); } }
    // ---------- yer değiştirme: Jarvis parçalarına ayrılıp yeni yerine akar, orada parçacık parçacık yeniden kurulur ----------
    // Her görünen parçacık eski yerinden (fAx, fAy) yeni yerine gider: fDe kalkış, fDu süre. Kalkışlar dağınıktır (hedefe bakan
    // kenar önce): Jarvis bir bütün olarak kaymaz, kenarından çözülür. Yolda parçacıklar iki merkezi birleştiren eksene (fC)
    // toplanıp bir akış olur (fJ: akıştaki yanal yeri), sonra yeni yerlerine açılır. Varış noktası her karede parçacığın Jarvis'teki
    // o anki yeridir (halkalar dönse de iniş kesintisiz); vardığı an Jarvis'in kendi tuvaline geçer, yapı inenlerle kurulur.
    // Küre eski yerinde söner (fO), yenisinde son parçacıklarla belirir (draw()).
    var fAx = new Float32Array(CAP), fAy = new Float32Array(CAP), fJ = new Float32Array(CAP), fDe = new Float64Array(CAP), fDu = new Float32Array(CAP);   // fDe: performance.now(), günler sonra da hassas
    var fB = null, fO = null, fT0 = 0, fEnd = 0, fC = [0, 0, 1, 0], fGrad = null;
    function onScreen(r, i) { var k = r.width / 400; return [r.left + x[i] * k, r.top + y[i] * k]; }
    function fpos(i, now) {
      var B = onScreen(fB, i), t = (now - fDe[i]) / fDu[i];
      if (t <= 0) return [fAx[i], fAy[i]];
      var e = ease(Math.min(1, t)), px = fAx[i] + (B[0] - fAx[i]) * e, py = fAy[i] + (B[1] - fAy[i]) * e;
      // Eksene uzaklık yolun ortasında en az (akış), uçlarda tam (Jarvis'in biçimi)
      var dx = fC[2] - fC[0], dy = fC[3] - fC[1], L = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / L, ny = dx / L;
      var off = (px - fC[0]) * nx + (py - fC[1]) * ny, s = Math.sin(Math.PI * e), to = off * (1 - 0.6 * s) + fJ[i] * s;
      return [px + (to - off) * nx, py + (to - off) * ny];
    }
    // a, b: Jarvis'in eski ve yeni kutusu; dönen değer süredir (ms). Yarıda kesilirse yoldaki parçacıklar bulundukları yerden yeni hedefe döner.
    function move(a, b) {
      if (!bg || !a || !b || !(a.width > 0) || !(b.width > 0)) return 0;
      var now = window.performance.now(), live = fB && now < fEnd, end = now;
      var ax = a.left + a.width / 2, ay = a.top + a.height / 2, bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var dx = bx - ax, dy = by - ay, L = Math.sqrt(dx * dx + dy * dy) || 1;
      for (var i = 0; i < N; i++) {
        var A = live && now < fDe[i] + fDu[i] ? fpos(i, now) : onScreen(a, i);
        var p = Math.max(-1, Math.min(1, ((A[0] - ax) * dx + (A[1] - ay) * dy) / L / (a.width / 2)));   // 1: hedefe bakan kenar
        fAx[i] = A[0]; fAy[i] = A[1]; fJ[i] = (Math.random() - 0.5) * 0.12 * a.width;
        fDe[i] = now + (1 - p) * 110 + Math.random() * 200;
        fDu[i] = 520 + Math.random() * 300;
        end = Math.max(end, fDe[i] + fDu[i]);
      }
      fC = [ax, ay, bx, by]; fO = live ? null : a; fB = b; fT0 = now; fEnd = end;
      flash = Math.max(flash, 0.35);
      runBeams(); wake();
      return end - now;
    }
    // Yoldaki parçacıklar renk ve parlaklık kümelerine ayrılıp küme küme boyanır. İz yok: izler akışta üst üste binip çizgi gibi
    // görünüyordu. Soluk olanlar yolda çizilmez, inince belirir. Çıkış yerindeki küre ilk 300 ms'de söner.
    var FA = [0.25, 0.55, 0.9];
    function drawFlight(now) {
      if (!fB || now >= fEnd) return;
      var k = fB.width / 400, h = Math.max(1.3, 1.6 * k), i, j, a, P, q = [[], [], [], [], [], [], [], [], []];
      if (fO && now - fT0 < 300) {
        if (!fGrad) fGrad = discGrad(bg);
        bg.save(); bg.globalAlpha = 1 - (now - fT0) / 300; bg.translate(fO.left, fO.top); bg.scale(fO.width / 400, fO.width / 400);
        drawOrb(bg, fGrad, ga[GLOBE]); bg.restore();
      }
      for (i = 0; i < N; i++) {
        a = al[i] * ga[gp[i]];
        if (a < 0.05 || now >= fDe[i] + fDu[i]) continue;
        P = fpos(i, now); q[cl[i] * 3 + (a < 0.3 ? 0 : a < 0.65 ? 1 : 2)].push(P[0] - h / 2, P[1] - h / 2);
      }
      for (j = 0; j < 9; j++) {
        if (!q[j].length) continue;
        bg.globalAlpha = FA[j % 3]; bg.fillStyle = COL[(j / 3) | 0]; bg.beginPath();
        for (i = 0; i < q[j].length; i += 2) bg.rect(q[j][i], q[j][i + 1], h, h);
        bg.fill();
      }
    }
    function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function at2(q, t) { var u = 1 - t; return [u * u * q.ax + 2 * u * t * q.cx + t * t * q.bx, u * u * q.ay + 2 * u * t * q.cy + t * t * q.by]; }
    var assembly=null;
    function finishAssembly() {
      if (!assembly) return;
      assembly.clear();
      assembly=null;
      if (bc.hasAttribute("popover")) {
        if (bc.matches(":popover-open")) bc.hidePopover();
        bc.removeAttribute("popover");
      }
    }
    function assemble(job) {
      if (!bg || !job.node.open) return;
      if (assembly && assembly.node===job.node && job.quick) return;
      finishAssembly();
      assembly=job;
      job.node.classList.add("assembling");
      // Maske parçacıkları da kesmesin. Tuvali pencerenin üstünde, ayrı ve tıklanamaz tut.
      if (bc.parentNode!==document.body) document.body.appendChild(bc);
      if (bc.showPopover) {
        bc.setAttribute("popover","manual");
        try { bc.showPopover(); } catch (_) { bc.removeAttribute("popover"); }
      }
      runBeams();
    }
    function beamFrame(now) {
      var layer = assembly ? document.body : document.querySelector && document.querySelector("dialog[open]") || document.body;
      if (bc.parentNode !== layer && layer.appendChild) layer.appendChild(bc);
      var dt = bLast ? Math.min(50, now - bLast) : 16, w = window.innerWidth, h = window.innerHeight, d = Math.min(2, window.devicePixelRatio || 1);
      bLast = now;
      if (bc.width !== Math.round(w * d) || bc.height !== Math.round(h * d)) { bc.width = Math.round(w * d); bc.height = Math.round(h * d); }
      bg.setTransform(d, 0, 0, d, 0, 0);
      bg.clearRect(0, 0, w, h);
      bg.strokeStyle = "#FF3040"; bg.fillStyle = "#FFE2DE"; bg.lineCap = "round";
      beams.forEach(function (b) {
        b.age += dt;
        bg.beginPath();
        var heads = [];
        b.parts.forEach(function (q) {
          var t = (b.age - q.delay) / q.dur;
          if (t <= 0 || t >= 1.25) return;
          var p1 = ease(Math.min(1, t)), p0 = ease(Math.max(0, Math.min(1, t) - 0.035)), A = at2(q, p0), B = at2(q, p1);
          bg.moveTo(A[0], A[1]); bg.lineTo(B[0], B[1]);
          if (t < 1) heads.push(B);
        });
        var fade = b.age > b.end ? Math.max(0, 1 - (b.age - b.end) / 260) : 1;
        bg.globalAlpha = 0.6 * fade; bg.lineWidth = 1; bg.stroke();
        bg.globalAlpha = fade;
        heads.forEach(function (H) { bg.fillRect(H[0] - 1, H[1] - 1, 2, 2); });
        // Varış: hedefte bir halka açılır (Jarvis'e varınca Jarvis parlar)
        var since = b.age - b.end + 160;
        if (since > 0 && since < 420) {
          var k = since / 420;
          bg.globalAlpha = 0.8 * (1 - k); bg.lineWidth = 1.2;
          bg.beginPath(); bg.arc(b.hit[0], b.hit[1], 4 + k * (b.inward ? 26 : 20), 0, TAU); bg.stroke();
          if (b.inward && !b.done) { b.done = true; flash = 0.6; burst(200, 200, 3); }
        }
        if (b.age > b.end + 420) b.gone = true;
      });
      drawDust(dt);
      drawFlight(now);
      if (assembly) {
        var keep=false;
        try { keep=assembly.draw(bg,dt); }
        finally { if (!keep) finishAssembly(); }
      }
      bg.globalAlpha = 1;
      beams = beams.filter(function (b) { return !b.gone; });
      dust = dust.filter(function (f) { return !f.gone; });
      if (assembly || beams.length || dust.length || fB && now < fEnd) window.requestAnimationFrame(beamFrame);
      else {
        bRun = false;
        bg.setTransform(1, 0, 0, 1, 0, 0);
        bg.clearRect(0, 0, bc.width, bc.height);
        if (bc.parentNode !== document.body && document.body.appendChild) document.body.appendChild(bc);
      }
    }
    // Jarvis'in kenarından, hedefe dönük yarım daireden çıkan noktalar
    function rim(tx, ty) {
      return function () {
        var c = center(), a = Math.atan2(ty - c.y, tx - c.x) + (Math.random() - 0.5) * 1.1, r = c.r * (0.55 + Math.random() * 0.4);
        return [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r];
      };
    }
    // ---------- yoktan var etme: bilgisayarda sağdaki bölümü Jarvis kendi parçacıklarıyla kurar ----------
    // Parçacıklar bölümün yerinde havada belirir, toplanıp sol kenarı, üst şeridin çizgisini ve köşe işaretlerini çizer;
    // yüzey bu sırada yukarıdan aşağı belirir (CSS). Kapanınca bölüm parçacıklara dağılıp söner. Hiçbiri sohbetin üstünden geçmez.
    var dust = [];
    // Çerçevenin noktaları; gap: kenar boyunca noktalar arası piksel (büyüdükçe daha az parçacık)
    // Bir doğru boyunca d piksel arayla noktalar
    function seg(pts, x0, y0, x1, y1, d) {
      var n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / d));
      for (var k = 0; k <= n; k++) pts.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]);
    }
    // Dört köşedeki nişangâh işaretleri: kenardan s içeride, L uzunluğunda
    function brackets(pts, r, s, L, d) {
      [[r.left + s, r.top + s, 1, 1], [r.right - s, r.top + s, -1, 1], [r.left + s, r.bottom - s, 1, -1], [r.right - s, r.bottom - s, -1, -1]].forEach(function (c) {
        seg(pts, c[0], c[1], c[0] + c[2] * L, c[1], d);
        seg(pts, c[0], c[1], c[0], c[1] + c[3] * L, d);
      });
      return pts;
    }
    function edges(r, bar, gap) {
      var pts = [];
      seg(pts, r.left + 0.5, r.top, r.left + 0.5, r.bottom, gap);
      seg(pts, r.right - 0.5, r.top, r.right - 0.5, r.bottom, gap);   // soldaki yüzeyin iç kenarı sağdadır
      if (bar > 0) seg(pts, r.left, r.top + bar, r.right, r.top + bar, gap * 1.4);
      return brackets(pts, r, 8, 16, 3);
    }
    function inside(r, pad) { return [r.left + pad + Math.random() * (r.width - 2 * pad), r.top + pad + Math.random() * (r.height - 2 * pad)]; }
    // list: [başlangıç, varış] çiftleri. inward: belirip yerine oturur, stay ms kalır, sonra söner; değilse yol boyunca söner.
    // spread: parçacıkların en geç kaç ms sonra yola çıkacağı; base: yol süresi (verilmezse içe 380, dışa 520 ms ve üstü)
    function scatter(list, inward, stay, spread, base, frame) {
      if (!bg || !list.length) return;
      var end = 0, parts = list.map(function (p) {
        var A = p[0], B = p[1], dx = B[0] - A[0], dy = B[1] - A[1], len = Math.sqrt(dx * dx + dy * dy) || 1, bend = (Math.random() - 0.5) * 0.6 * len;
        var q = { ax: A[0], ay: A[1], bx: B[0], by: B[1], cx: (A[0] + B[0]) / 2 - dy / len * bend, cy: (A[1] + B[1]) / 2 + dx / len * bend,
          delay: Math.random() * spread, dur: (base || (inward ? 380 : 520)) + Math.random() * (base ? base / 2 : 260), hot: Math.random() < 0.22 };
        end = Math.max(end, q.delay + q.dur);
        return q;
      });
      dust.push({ frame:frame, parts: parts, age: 0, inward: inward, stay: stay, end: end + (inward ? stay + 360 : 0) });
      runBeams();
    }
    function drawDust(dt) {
      dust.forEach(function (f) {
        f.age += dt;
        f.parts.forEach(function (q) {
          var t = (f.age - q.delay) / q.dur;
          if (t <= 0) return;
          var u = Math.min(1, t), a = f.inward ? (t < 1 ? t * 3 : 1 - (f.age - q.delay - q.dur - f.stay) / 360) : 1 - u;
          if (a <= 0) return;
          var p = at2(q, f.inward ? 1 - Math.pow(1 - u, 3) : u * (2 - u));
          bg.globalAlpha = Math.min(1, a) * (q.hot ? 1 : 0.7);
          bg.fillStyle = q.hot ? "#FFE2DE" : "#FF3040";
          bg.fillRect(p[0] - 0.9, p[1] - 0.9, 1.8, 1.8);
        });
        if (f.age > f.end) f.gone = true;
      });
    }
    // Bölümün içinden ya da bir tuştan dışarı savrulan parçacıklar (dağılma ve kıvılcım)
    function blowOut(points, reach, drift, spread) {
      scatter(points.map(function (A) {
        var a = Math.random() * TAU, d = reach * (0.35 + Math.random() * 0.65);
        return [A, [A[0] + Math.cos(a) * d + drift[0], A[1] + Math.sin(a) * d + drift[1]]];
      }), false, 0, spread);
    }
    // Uzanma: Jarvis'in o yöne bakan yüzü öne fırlar
    function reachTo(tx, ty) {
      lookAt(tx, ty, true);
      hold = 80;
      var ux = Math.cos(aimA), uy = Math.sin(aimA);
      for (var i = 0; i < N; i++) {
        var ex = x[i] - 200, ey = y[i] - 200, d = Math.sqrt(ex * ex + ey * ey) + 0.01, c = (ex * ux + ey * uy) / d;
        if (c > 0.55) { var f = 7 * (c - 0.55) / 0.45 * (0.4 + rn[i]); vx[i] += ux * f; vy[i] += uy * f; }
      }
    }
    return {
      assemble: assemble, text: text, wake: wake, shown: visible,
      // İmlece ya da üzerine gelinen kutuya bakar; away: yeniden kendi başına gezinir
      look: function (cx, cy, strong) { if (strong) over = true; if (strong || look !== 2) lookAt(cx, cy, strong); },
      away: function () { over = false; look = 0; },
      // Bir kutuya basılınca: o yöne uzanır ve kutuya parçacık akıtır (kutu küçükse daha az parçacık)
      reach: function (box, big) {
        if (!box || !(box.width > 0)) return;
        var m = mid(box);
        reachTo(m[0], m[1]);
        stream(rim(m[0], m[1]), function () { return [box.left + box.width * (0.2 + Math.random() * 0.6), box.top + box.height * (0.25 + Math.random() * 0.5)]; }, big ? 56 : 26, false);
      },
      // Yazılan mesaj yazma çubuğundan Jarvis'e akar
      absorb: function (box) {
        if (!box || !(box.width > 0)) return;
        var c = center(), m = mid(box);
        lookAt(m[0], m[1], true); hold = 50;
        stream(function () { return [box.left + Math.random() * box.width, box.top + Math.random() * box.height]; },
          function (k) { return k < 0 ? [c.x, c.y] : [c.x + (Math.random() - 0.5) * c.r * 0.5, c.y + (Math.random() - 0.5) * c.r * 0.5]; }, 40, true);
      },
      // Jarvis'in cevabı Jarvis'ten yeni satıra akar
      emit: function (box) {
        if (!box || !(box.width > 0)) return;
        var m = mid(box);
        lookAt(m[0], m[1], true); hold = 70;
        stream(rim(m[0], m[1]), function () { return [box.left + Math.random() * Math.min(box.width, 260), box.top + 6 + Math.random() * Math.min(box.height, 22)]; }, 40, false);
      },
      // Bilgisayarda bölüm sağda yoktan var olur (r: bölümün kutusu, bar: üst şeridin yüksekliği).
      // quick: bir bölümden ötekine geçerken; çerçeve zaten açık, daha az parçacıkla yeniden kurulur.
      make: function (r, bar, quick, framed) {
        if (!bg || !r || !(r.width > 0)) return;
        var gap = quick ? 11 : 7, pts = edges(r, bar, gap);
        if (framed) {
          seg(pts, r.left, r.top + 1, r.right, r.top + 1, gap);
          seg(pts, r.left, r.bottom - 1, r.right, r.bottom - 1, gap);
          // Hızlı sekme değişimlerinde önceki çerçeveler yeni içeriğin üstünde kalmasın.
          dust = dust.filter(function(f){return !f.frame;});
        }
        var m = mid(r), list = pts.map(function (p) { return [inside(r, 24), p]; });
        for (var k = 0; k < (quick ? 0 : 90); k++) { var B = inside(r, 50); list.push([[B[0] + (Math.random() - 0.5) * 80, B[1] + (Math.random() - 0.5) * 80], B]); }
        scatter(list, true, quick ? 120 : 260, quick ? 90 : 200, quick && framed ? 210 : 0, framed);
        // Jarvis önce basılan kutuya uzanır, hemen ardından sağa döner ve parlar: bölümü o kuruyor
        setTimeout(function () { lookAt(m[0], m[1], true); hold = 75; flash = Math.max(flash, 0.35); }, quick ? 0 : 140);
      },
      // Kapanış: bölüm yerinde parçacıklara dağılıp söner (hafifçe yukarı). n: içinden savrulan parçacık sayısı (gösterge için az)
      unmake: function (r, n) {
        if (!bg || !r || !(r.width > 0)) return;
        var pts = edges(r, 0, 12);
        for (var k = 0; k < (n || 110); k++) pts.push(inside(r, 20));
        blowOut(pts, 60, [0, -24], 160);
      },
      // İmleç bir göstergeye gelince köşe işaretleri çevreden uçan parçacıklarla kurulur, çıkınca parçacıklara dağılır
      // (CSS'teki işaretler parçacıklar indikten sonra belirir)
      corners: function (r, on) {
        if (!bg || !r || !(r.width > 0)) return;
        var pts = brackets([], r, 6, 9, 1.5);
        if (on) scatter(pts.map(function (P) { var a = Math.random() * TAU, d = 12 + Math.random() * 30; return [[P[0] + Math.cos(a) * d, P[1] + Math.sin(a) * d], P]; }), true, 120, 90, 200);
        else blowOut(pts, 26, [0, 0], 50);
      },
      // Bilgisayarda Jarvis yer değiştirir (a, b: eski ve yeni kutusu): parçacıklar yeni yere uçup orada birleşir
      move: move,
      // Bilgisayarda sağdaki bölümün içinde basılan tuş: akış sohbetin üstünden geçmesin diye parçacıklar yerinde kıvılcımlanır
      spark: function (box) {
        if (!bg || !box || !(box.width > 0)) return;
        var pts = [];
        for (var k = 0; k < 22; k++) pts.push([box.left + Math.random() * box.width, box.top + Math.random() * box.height]);
        blowOut(pts, 34, [0, 0], 60);
      },
      level: function (v) { lvlT = v; },
      // Açık pencere sayfanın kalanını inert yapar, Jarvis imleci kendisi duyamaz: belgeden gelen hareket buraya aktarılır
      feel: function (ev) {
        var r = host.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) { pOn = false; return; }
        feel(ev);
      },
      word: function () { voicePeak=0.85; },
      signal: function (kind) {
        warning=kind==="alert"; signalAge=60;
        if(!warning) flash=0.65;
        wake();
      },
      // Dokunuş: dokunulan yerden dalga (klavyeyle basılınca ortadan)
      burst: function (ev) { var p = ev && ev.detail && typeof ev.clientX === "number" ? at(ev) : [200, 200]; burst(p[0], p[1], 11); },
      pulse: function () { burst(200, 200, 5); },
      // Parmakla parçacıklarla oynandıysa dokunuş sayılmaz (konuşma başlamaz)
      dragged: function () { var m = moved; moved = false; return m; },
    };
  })();
`;
