// Gösterge ızgarası ve özet kartları: dersler, ödevler, notlar, yaklaşanlar, kaldığın yer, aklımda.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
import { PARTICLE_PAGES } from "./parcacik.js";
import { WAKE_DETECTOR } from "./uyandirma.js";
export const PANEL_JS_IZGARA = String.raw`  // ---------- panel: Jarvis'in altındaki gösterge ızgarası. Her hücre kendi bölümünü açar ----------
  // Değer değişince rakam bir kez titreşir (ekran tazelenmesi gibi); değişmeyen değer kıpırdamaz.
${PARTICLE_PAGES}
${WAKE_DETECTOR}
  var lastData = null, KINDS = { tarih: "Tarih", hatirlatma: "Hatırlatma", fitness: "Fitness" };
  function put(id, text, cls) {
    var n = $(id), t = String(text), was = n.textContent;
    n.textContent = t;
    n.className = cls + (was && was !== t && was !== "-" && was !== "--:--" ? " blip" : "");
  }
  function sub(id, text, tone) { var n = $(id); n.textContent = text || ""; n.className = "csub" + (tone ? " " + tone : ""); }
  function deckPc(pc) {
    var on = Boolean(pc && pc.online), paired = Boolean(pc && pc.paired);
    put("kPc", !paired ? "Bağlı değil" : on ? "Açık" : "Kapalı", "big word" + (on ? " now" : paired ? "" : " dim"));
    sub("kPcSub", !paired ? "Telegram'da /pc bağla" : on ? "Kilitle, uyut, ses" : "Uykuda ya da kapalı");
  }
  function renderDeck(data) {
    if (data) lastData = data; else data = lastData;
    if (!data) return;
    var now = Date.now();
    $("greet").textContent = data.greeting || "Merhaba efendim";
    $("date").textContent = fDate.format(new Date(now));

    // Ders: şu anki, sıradaki ya da bir sonraki günün ilki
    var L = data.lessons || {}, today = L.today || [];
    var cur = today.filter(function (x) { return x.startMs <= now && now < x.endMs; })[0];
    var nxt = today.filter(function (x) { return x.startMs > now; })[0];
    var tom = L.next && L.next.lessons && L.next.lessons[0];
    var place = function (x) { return x.code + (x.room ? " · " + x.room : ""); };
    if (cur) {
      $("kDersLab").textContent = "Şu an derste · bitiş";
      put("kDers", cur.end, "big now");
      sub("kDersSub", place(cur) + " · " + short(cur.endMs) + " kaldı");
    } else if (nxt) {
      $("kDersLab").textContent = "Sıradaki ders";
      put("kDers", nxt.start, "big" + (nxt.startMs - now < 36e5 ? " soon" : ""));
      sub("kDersSub", place(nxt) + " · " + short(nxt.startMs) + " sonra");
    } else if (tom) {
      $("kDersLab").textContent = L.next.label + " · ilk ders";
      put("kDers", tom.start, "big");
      sub("kDersSub", place(tom));
    } else {
      $("kDersLab").textContent = "Ders";
      put("kDers", "--:--", "big dim");
      sub("kDersSub", "Bugün ders yok");
    }

    var hw = data.homework || [], late = hw.filter(function (h) { return h.overdue; }).length;
    var first = hw.filter(function (h) { return !h.overdue; })[0];
    put("kOdev", String(hw.length), "big" + (late ? " late" : hw.length ? "" : " dim"));
    if (late) sub("kOdevSub", late + " gecikti", "late");
    else if (first) sub("kOdevSub", "En yakın " + short(first.due), first.due - now < 864e5 ? "soon" : "");
    else sub("kOdevSub", data.canvas ? "Bekleyen yok" : "Canvas'a ulaşılamadı");

    var up = (data.upcoming || [])[0], upGone = (data.upcomingMissing || []).length > 0;   // okunamayan kaynak: liste eksik olabilir
    put("kYakin", up ? up.text : upGone ? "?" : "Boş", "big word" + (up ? "" : " dim"));
    if (up) sub("kYakinSub", dayLabel(up.at) + (up.allDay ? "" : " " + fTime.format(new Date(up.at))) + " · " + (upGone ? "eksik kaynak" : KINDS[up.kind] || "Kayıt"), upGone ? "soon" : "");
    else sub("kYakinSub", upGone ? "Kayıtlar okunamadı" : "Tarih ya da randevu yok", upGone ? "soon" : "");

    var menu = data.menu || [];
    put("kYemek", menu.length ? menu.slice(0, 2).join(", ") : "Menü yok", "big word" + (menu.length ? "" : " dim"));
    sub("kYemekSub", menu.length > 2 ? "+" + (menu.length - 2) + " çeşit daha" : menu.length ? "Bugün" : "");

    var rems = data.reminders || [], dates = data.dates || [];
    put("kHatir", String(rems.length), "big" + (rems.length ? "" : " dim"));
    sub("kHatirSub", rems[0] ? dayLabel(rems[0].at) + " " + fTime.format(new Date(rems[0].at)) : dates.length ? dates.length + " tarih bekliyor" : "Bekleyen yok", !rems[0] && dates.length ? "soon" : "");

    var mails = data.mails || [], fresh = mails.filter(function (m) { return isToday(m.at); }).length;
    put("kMail", String(fresh), "big" + (fresh ? "" : " dim"));
    sub("kMailSub", mails[0] && mails[0].at ? "Son: " + ago(mails[0].at) : "Mail bilgisi yok");

    var gr = data.grades || {}, g0 = (gr.graded || [])[0], t0 = (gr.totals || [])[0], gShown = g0 ? g0.shown : t0 ? t0.shown : "";
    var gNew = Boolean(g0 && g0.at && Date.now() - g0.at < 864e5), gWas = $("kNot").textContent;
    put("kNot", gShown || "Not yok", "big" + (!gShown || gShown.length > 6 ? " word" : gShown.length > 5 ? " mid" : "") + (gShown ? "" : " dim"));
    sub("kNotSub", (gNew ? "Yeni · " : "") + (g0 ? g0.course + " · " + g0.name : t0 ? t0.course + " ortalaması" : data.canvas ? "Henüz girilmiş not yok" : "Canvas'a ulaşılamadı"), gNew ? "yeni" : "");
    // Açıkken yeni not geldi: değer kutuda parçacıklarla kurulur
    if (gNew && gWas !== "-" && gWas !== $("kNot").textContent) { var nc = document.querySelector('.cell[data-go="s-notlar"]').getBoundingClientRect(); if (nc.width > 0) core.make(nc, 0, true); }

    var ak = data.aklimda || [];
    put("kAkl", String(ak.length), "big" + (ak.length ? "" : " dim"));
    sub("kAklSub", data.resume ? "Kaldığın yer · " + data.resume.text : ak[0] ? ak[0].text : "Liste boş");

    deckPc(data.pc);
    // Kayıtlı telefon yoksa zil uyarır (o zaman bildirimler Telegram'dan gider)
    var bell = $("agendaBell"), noDevice = data.pushPhones === 0;
    bell.classList.toggle("nodevice", noDevice);
    bell.title = noDevice ? "Telefonun kayıtlı değil, bildirimler Telegram'dan geliyor: Jarvis'i telefonda Ana Ekran'dan aç, zile dokun, Bildirim testi'ne bas" : "Bildirim merkezi";

    var a = data.ani || {};
    put("kAni", a.today ? "Bugün tamam" : "Bugün boş", "big word" + (a.today ? " now" : ""));
    sub("kAniSub", a.streak >= 2 ? a.streak + " gün üst üste" : a.count ? a.count + " sayfa" : "İlk sayfayı aç");
  }

  $("flowToggle").onclick = function () {
    var open = $("dayFlow").hidden;
    $("dayFlow").hidden = !open;
    $("lessons").hidden = open;
    this.setAttribute("aria-expanded", String(open));
    this.textContent = open ? "Yalnızca dersleri göster" : "Gün akışını göster";
    if (lastData) renderFlow(lastData);
    revealPanel($(open ? "dayFlow" : "lessons"),true);
  };

  function renderFlow(data) {
    var box = $("dayFlow"), now = Date.now(), ul = el("ul", "list");
    if (box.hidden) return;
    box.textContent = "";
    (data.dayFlow || []).forEach(function (x) {
      var active = x.at <= now && now < x.end;
      var title = el("span", null, x.title);
      if (x.conflict) title.appendChild(el("span", "tag soon", "ÇAKIŞMA"));
      var detail = x.detail + (x.end ? " · " + fTime.format(x.at) + "–" + fTime.format(x.end) : "");
      var cls = active ? "now" : (x.end || x.at) <= now ? "past" : "";
      ul.appendChild(row(fTime.format(x.at), title, detail + (active ? " · ŞU AN" : ""), cls + (x.conflict ? " overlap" : "")));
    });
    if (ul.childElementCount) box.appendChild(ul);
    else empty(box, "Bugün için gösterilecek kayıt yok.");
    if (!data.canvas) box.appendChild(el("div", "empty", "Bazı Canvas teslimleri eksik olabilir."));
  }

  function renderLessons(data) {
    renderFlow(data);
    var box = $("lessons"), now = Date.now(), list = data.lessons.today, ul = el("ul", "list"), n = 0, seen = {};
    box.textContent = "";
    list.forEach(function (x) {
      var cls = x.endMs < now ? "past" : (x.startMs <= now ? "now" : "");
      if (x.endMs >= now) n++;
      var li = row(x.start, (x.name ? x.name + " " : "") + x.code, (x.room ? x.room + " · " : "") + x.start + "–" + x.end + (cls === "now" ? " · ŞU AN" : ""), cls);
      var d = (data.devam || {})[x.code];
      if (d && !seen[x.code]) {   // aynı dersin ikinci saatinde düğme tekrarlanmaz
        seen[x.code] = true;
        var w = li.querySelector(".what");
        w.appendChild(el("span", "sub hak" + (d.warn ? " warn" : ""), d.left >= 0 ? "Devamsızlık hakkı: " + d.left + " / " + d.allowed + " sa" : "Devamsızlık sınırı aşıldı"));
        w.appendChild(missButton(x.code, d.today));
      }
      ul.appendChild(li);
    });
    if (list.length) box.appendChild(ul); else box.appendChild(el("div", "empty", "Bugün ders yok."));
    if (data.lessons.next) {
      box.appendChild(el("div", "subhead", data.lessons.next.label.toUpperCase()));
      var ul2 = el("ul", "list");
      data.lessons.next.lessons.forEach(function (x) {
        ul2.appendChild(row(x.start, (x.name ? x.name + " " : "") + x.code, x.room || ""));
      });
      box.appendChild(ul2);
    }
    $("cLessons").textContent = list.length ? n + " / " + list.length : "";
    renderExams(data);
    return n;
  }
  // "Girmedim": iki dokunuşla bugünü devamsızlık sayar; kayıt varsa düğme "Geri al" olur (bugünün kaydını siler).
  function missButton(code, recorded) {
    var b = el("button", "mini" + (recorded ? " done" : ""), recorded ? "Geri al" : "Girmedim"), timer = 0;
    b.type = "button";
    b.setAttribute("aria-label", code + (recorded ? " devamsızlık kaydını geri al" : " dersine girmedim olarak kaydet"));
    b.addEventListener("click", function () {
      if (!recorded && !b.classList.contains("warn")) {
        b.classList.add("warn"); b.textContent = "Emin misin?";
        timer = setTimeout(function () { b.classList.remove("warn"); b.textContent = "Girmedim"; }, 4000);
        return;
      }
      clearTimeout(timer);
      b.disabled = true; b.textContent = "…";
      fetch("/panel/devam", { method: recorded ? "DELETE" : "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ code: code }) })
        .then(function (res) { return res.json().catch(function () { return {}; }); })
        .then(function (r) { if (r && r.text) note(r.text); load(); })
        .catch(function () { b.disabled = false; b.classList.remove("warn"); b.textContent = recorded ? "Geri al" : "Girmedim"; });
    });
    return b;
  }
  // /gunum ile aynı: 7 gün içindeki sınavlar. Yoksa başlık da gösterilmez.
  function renderExams(data) {
    var box = $("exams"), list = data.exams || [], ul = el("ul", "list");
    box.textContent = "";
    if (!list.length) return;
    box.appendChild(el("div", "subhead", "SINAVLAR · 7 GÜN"));
    list.forEach(function (x) { ul.appendChild(row(dayLabel(x.at), x.label, x.when)); });
    box.appendChild(ul);
  }

  function renderHomework(data) {
    var box = $("homework"), ul = el("ul", "list");
    box.textContent = "";
    $("cHomework").textContent = "";
    if (!data.canvas && !data.homework.length) return empty(box, "Canvas'a şu an ulaşılamadı.");
    if (!data.homework.length) return empty(box, "Bekleyen ödev yok. Keyfine bak efendim.");
    data.homework.forEach(function (h) {
      var title = h.url ? el("a", null, h.name) : el("span", null, h.name);
      if (h.url) { title.href = h.url; title.target = "_blank"; title.rel = "noopener noreferrer"; }
      var wrap = el("span");
      wrap.appendChild(title);
      var soon = !h.overdue && h.due - Date.now() < 864e5;
      if (h.overdue) wrap.appendChild(el("span", "tag late", "GECİKTİ"));
      else if (soon) wrap.appendChild(el("span", "tag soon", "YAKIN"));
      ul.appendChild(row(dayLabel(h.due), wrap, h.course + " · " + fTime.format(new Date(h.due)) + " · " + left(h.due), h.overdue ? "late" : ""));
    });
    box.appendChild(ul);
    if (!data.canvas) box.appendChild(el("div", "empty", "Bazı Canvas teslimleri eksik olabilir."));
    $("cHomework").textContent = data.homework.length + " ödev";
  }

  function renderGrades(data) {
    var box = $("grades"), gr = data.grades || {}, graded = gr.graded || [], totals = gr.totals || [];
    box.textContent = "";
    $("cNotlar").textContent = graded.length ? graded.length + " not" : "";
    if (!graded.length && !totals.length) return empty(box, data.canvas ? "Henüz girilmiş bir not görünmüyor." : "Canvas'a şu an ulaşılamadı.");
    if (graded.length) {
      var ul = el("ul", "list");
      graded.forEach(function (g) {
        var title = g.url ? el("a", null, g.name) : el("span", null, g.name), wrap = el("span");
        if (g.url) { title.href = g.url; title.target = "_blank"; title.rel = "noopener noreferrer"; }
        wrap.appendChild(title);
        wrap.appendChild(el("span", "tag", g.shown));
        ul.appendChild(row(g.at ? dayLabel(g.at) : "-", wrap, g.course));
      });
      box.appendChild(ul);
    }
    if (totals.length) {
      box.appendChild(el("h3", "subhead", "Derslerde güncel durum"));
      var tl = el("ul", "list");
      totals.forEach(function (t) {
        var li = row(t.course, t.shown);
        li.querySelector(".what").appendChild(finalButton(t.course));
        tl.appendChild(li);
      });
      box.appendChild(tl);
    }
  }

  // Final hesabı: düğme satırın altında bir kutu açar, tekrar basınca kapanır. Sonuç bir kez alınır, açık kutu yeniden sormaz.
  function finalButton(course) {
    var wrap = el("span", "finalBox"), b = el("button", "mini", "Final"), out = el("div", "toast"), done = false;
    b.type = "button";
    b.setAttribute("aria-expanded", "false");
    b.setAttribute("aria-label", course + " için finalden kaç alman gerektiği");
    out.hidden = true;
    wrap.appendChild(b); wrap.appendChild(out);
    b.addEventListener("click", function () {
      var open = b.getAttribute("aria-expanded") === "true";
      b.setAttribute("aria-expanded", open ? "false" : "true");
      out.hidden = open;
      if (open || done || b.disabled) return;
      b.disabled = true; out.textContent = "Canvas'a bakıyorum…";
      fetch("/panel/final", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ code: course }) })
        .then(function (res) { if (!res.ok) throw new Error("http"); return res.json(); })
        .then(function (r) { out.textContent = r.text || ""; done = true; })
        .catch(function () { out.textContent = "Final hesabını şu an yapamadım, biraz sonra yeniden dener misin?"; })   // done kalmaz: sonraki açılış yeniden sorar
        .finally(function () { b.disabled = false; });
    });
    return wrap;
  }
  // "Sil": ilk dokunuş "Emin misin?" diye sorar, ikincisi siler ve paneli yeniler (zaten silinmişse de yeniler).
  // Jarvis bir sonuç yazdıysa (fitness iptali) yazma çubuğunun üstünde görünür.
  // after: silince yalnız o bölümü yenilemek için (yoksa bütün panel yenilenir)
  function delButton(url, body, after, label, method) {   // iki dokunuşlu düğme; ödeme için "Ödedim" + POST
    label = label || "Sil";
    var b = el("button", "mini", label);
    b.type = "button";
    b.addEventListener("click", function () {
      if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "Emin misin?"; return; }
      b.disabled = true; b.textContent = "…";
      fetch(url, { method: method || "DELETE", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(function (res) { if (!res.ok && res.status !== 404) throw new Error("http"); return res.json().catch(function () { return {}; }); })
        .then(function (r) { if (r && r.text) note(r.text); (after || load)(); })
        .catch(function () { b.disabled = false; b.classList.remove("warn"); b.textContent = label; note("Jarvis'e ulaşılamadı, yeniden dener misin?"); });
    });
    return b;
  }
  function renderUpcoming(data) {
    var box = $("upcoming"), ul = el("ul", "list"), kinds = { tarih: "TARİH", hatirlatma: "HATIRLATMA", fitness: "FİTNESS", odeme: "ÖDEME" };
    box.textContent = "";
    $("cUpcoming").textContent = "";
    var gone = data.upcomingMissing || [];   // okunamayan kaynak: liste eksik olabilir, okunabilenler yine gösterilir
    function goneNote() { if (gone.length) box.appendChild(el("div", "empty", "Okunamadı: " + gone.join(", ") + ". Bu kayıtlar listede olmayabilir.")); }
    if (!data.upcoming.length) {
      empty(box, gone.length ? "Okunabilen kayıtlarda yaklaşan bir şey yok." : "Yaklaşan bir tarih, hatırlatma ya da randevu yok.");
      return goneNote();
    }
    data.upcoming.forEach(function (u) {
      var t = el("span"), w = el("span", "rem");
      if (kinds[u.kind]) t.appendChild(el("span", "kind", kinds[u.kind]));
      t.appendChild(document.createTextNode(u.text));
      w.appendChild(t);
      if (u.kind === "hatirlatma" && u.key) w.appendChild(delButton("/panel/reminder", { key: u.key }));
      if (u.kind === "tarih" && u.id) w.appendChild(delButton("/panel/date", { id: u.id }));
      if (u.kind === "fitness" && u.date) w.appendChild(delButton("/panel/fitness", { date: u.date }));   // sitede iptal edilir
      if (u.kind === "odeme" && u.id) w.appendChild(delButton("/panel/odeme", { id: u.id, ay: u.ay }, null, "Ödedim", "POST"));
      var li = row(dayLabel(u.at), w, u.allDay ? "" : fTime.format(new Date(u.at)) + " · " + left(u.at));
      if (u.mail) sourceMail(li, u.mail);
      ul.appendChild(li);
    });
    box.appendChild(ul);
    goneNote();
    $("cUpcoming").textContent = data.upcoming.length + " kayıt";
  }

  // Aklımda: saati olmayan yapılacaklar. ✓'ye dokununca yapıldı sayılır ve listeden düşer.
  // (Ayrı adı var: aynı adla yazılınca maillerin "3 sa önce" yazısını eziyordu.)
  function agoDays(ms) {
    var d = Math.floor((Date.now() - ms) / 864e5);
    return d <= 0 ? "bugün" : d === 1 ? "dün" : d + " gün önce";
  }
  // Düzenleme başladığında görülen kimliği koru. Başka cihazdan gelen değişiklik taslağı ezmez.
  var resumeItem, resumeBase, resumeEditing = false, resumeBusy = false;
  function renderResume(item) {
    resumeItem = item;
    $("resumeText").textContent = item ? item.text : item === null ? "Sıradaki adımını yazarak burada bırakabilirsin." : "Kaldığın yer okunamadı.";
    $("resumeEdit").textContent = item ? "Düzenle" : "Adım ekle";
    $("resumeEdit").disabled = item === undefined || resumeBusy;
    $("resumeDone").classList.toggle("hidden", !item);
    $("resumeDone").disabled = resumeBusy;
    $("resumeActions").classList.toggle("hidden", resumeEditing);
    $("resumeForm").classList.toggle("hidden", !resumeEditing);
    if (!$("welcomeCard").classList.contains("hidden") && lastData) welcomeTask(lastData);
  }
  $("resumeEdit").addEventListener("click", function () {
    if (resumeBusy || resumeItem === undefined) return;
    resumeEditing = true;
    resumeBase = resumeItem ? resumeItem.id : null;
    $("resumeInput").value = resumeItem ? resumeItem.text : "";
    $("resumeState").textContent = "";
    renderResume(resumeItem);
    $("resumeInput").focus();
  });
  $("resumeCancel").addEventListener("click", function () {
    if (resumeBusy) return;
    resumeEditing = false;
    $("resumeInput").value = $("resumeState").textContent = "";
    renderResume(resumeItem);
  });
  async function changeStep(action) {
    if (resumeBusy || resumeItem === undefined || (action === "done" && !resumeItem)) return;
    var done = action === "done", input = $("resumeInput"), state = $("resumeState");
    var body = { action: action, expected: done ? resumeItem.id : resumeBase };
    if (!done) body.text = input.value;
    resumeBusy = true;
    $("resumeForm").inert = true;
    state.textContent = "Kaydediliyor…";
    renderResume(resumeItem);
    try {
      var res = await fetch("/panel/resume", { method: "POST", headers: { Authorization: "Bearer " + key,
        "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.status === 401) { gate(RENEWED); return; }
      var data = await res.json();
      if (res.ok || data.conflict) {
        resumeItem = data.item;
        if (lastData) { lastData.resume = data.item; renderDeck(lastData); }
      }
      if (!res.ok) {
        state.textContent = data.conflict ? "Kayıt başka bir cihazda değişti. Güncel satırı kontrol et ve yeniden dene." : data.error || "Kaydedilemedi.";
        if (data.conflict && resumeEditing) resumeBase = resumeItem ? resumeItem.id : null;
        return;
      }
      resumeEditing = false;
      input.value = "";
      state.textContent = done ? "Tamamlandı." : "Sonraki adım kaydedildi.";
    } catch (e) { state.textContent = "Kaydı doğrulayamadım. Listeyi yenile."; }
    finally {
      resumeBusy = false;
      $("resumeForm").inert = false;
      renderResume(resumeItem);
    }
  }
  $("resumeForm").addEventListener("submit", function (ev) { ev.preventDefault(); changeStep("save"); });
  $("resumeDone").addEventListener("click", function () { changeStep("done"); });
  function welcomeTask(data) {
    var items = data.aklimda || [], task = items[items.length - 1];
    $("welcomeTask").textContent = data.resume ? "Kaldığın yer · " + data.resume.text :
      task ? "Aklımda · " + task.text : "Aklımda listesinde açık iş görünmüyor.";
  }
  function renderAklimda(data) {
    var box = $("aklimda"), list = data.aklimda || [];
    box.textContent = "";
    $("cAklimda").textContent = list.length ? list.length + " madde" : "";
    if (!list.length) return empty(box, "Liste boş. Yukarıya yaz ya da Jarvis'e söyle: \"aklımda kalsın, kitabı iade edeceğim\"");
    list.forEach(function (it) {
      var line = el("div", "ak");
      var b = el("button", "tick", "✓");
      b.type = "button"; b.title = "Yapıldı"; b.setAttribute("aria-label", "Yapıldı: " + it.text);
      b.addEventListener("click", function () {
        b.disabled = true; line.classList.add("done");
        fetch("/panel/aklimda", { method: "DELETE", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ id: it.id }) })
          .then(function (res) { if (!res.ok && res.status !== 404) throw new Error("http"); setTimeout(function () { vanish(line, load); }, 250); })
          .catch(function () { b.disabled = false; line.classList.remove("done"); $("akState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; });
      });
      line.appendChild(b);
      line.appendChild(el("span", "txt", it.text));
      line.appendChild(el("span", "age", agoDays(it.at)));
      box.appendChild(line);
    });
  }
  // Harcama bölümü: ayın toplamı, kategori payları, son kayıtlar ve hızlı ekleme (yalnız bugüne).
  // ‹ › geçmiş 12 aya gider; geçmiş ay salt okunur (form, Sil ve bütçe ayarı yok). Açılınca bu aydan başlar.
  var spendYm = null;
  function loadSpend(ym) {
    if (typeof ym === "string" || ym === null) spendYm = ym;   // delButton gibi argümansız çağrılar ayı korur
    $("spendState").textContent = "";
    fetch("/panel/harcama" + (spendYm ? "?ay=" + encodeURIComponent(spendYm) : ""), { headers: { Authorization: "Bearer " + key } })
      .then(function (res) { if (!res.ok) throw new Error("http"); return res.json(); })
      .then(renderSpend)
      .catch(function () { $("spendState").textContent = "Harcamalar okunamadı, yeniden dener misin?"; });
  }
  function renderSpend(d) {
    var cats = $("spendCats"), list = $("spendList"), cur = d.current !== false;
    $("spendMonth").textContent = d.month || "";
    $("spendPrev").disabled = !d.prev; $("spendPrev").dataset.ay = d.prev || "";
    $("spendNext").disabled = !d.next; $("spendNext").dataset.ay = d.next || "";
    $("spendTotalLab").textContent = cur ? "Bu ay toplam" : "Ay toplamı";
    $("spendForm").hidden = !cur;
    $("budgetEdit").hidden = !cur;
    if (!cur) { $("spendWarn").textContent = ""; closeBudget(); }
    $("budgetDel").textContent = "";
    if (cur && d.budget) $("budgetDel").appendChild(delButton("/panel/butce", {}, function () { closeBudget(); loadSpend(); }, "Kaldır"));
    $("spendTotal").textContent = d.totalText || "0 TL";
    var bud = $("spendBudget");
    bud.hidden = !d.budget;
    if (d.budget) {
      bud.classList.toggle("over", !!d.budget.over);
      $("spendBudgetBar").style.width = Math.max(2, Math.min(100, d.budget.pct)) + "%";
      $("spendBudgetText").textContent = d.budget.text;
    }
    cats.textContent = ""; list.textContent = "";
    if (!d.items || !d.items.length) { empty(list, cur ? "Bu ay kayıt yok. İlk harcamayı yukarıdan ekleyebilirsin." : "Bu ayda kayıt yok."); return; }
    (d.cats || []).forEach(function (c) {
      // Kategori bütçesi varsa çubuk bütçeye göre dolar, yoksa ayın toplamındaki paya göre
      var r = el("div", "spendCat"), bar = el("span", "bar"), fill = el("i"), lim = c.limit != null;
      fill.style.width = Math.max(2, Math.min(100, lim ? c.limitPct : c.pct)) + "%";
      if (lim && c.limitPct >= 100) fill.className = "over";
      bar.appendChild(fill);
      r.appendChild(el("span", "name", c.cat));
      r.appendChild(bar);
      r.appendChild(el("span", "amt", lim ? c.text + " / " + c.limit : c.text + " · %" + c.pct));
      cats.appendChild(r);
    });
    var ul = el("ul", "list");
    d.items.forEach(function (x) {
      var what = el("span");
      what.appendChild(el("span", null, x.text + " · " + x.cat));
      if (x.note) what.appendChild(el("span", "sub", x.note));
      if (cur) what.appendChild(delButton("/panel/harcama", { id: x.id }, loadSpend));
      ul.appendChild(row(x.day, what));
    });
    list.appendChild(ul);
  }
  $("spendPrev").addEventListener("click", function () { if (this.dataset.ay) loadSpend(this.dataset.ay); });
  $("spendNext").addEventListener("click", function () { if (this.dataset.ay) loadSpend(this.dataset.ay); });
  function closeBudget() { $("budgetForm").hidden = true; $("budgetBtn").setAttribute("aria-expanded", "false"); $("budgetState").textContent = ""; }
  $("budgetBtn").addEventListener("click", function () {
    var open = $("budgetForm").hidden;
    if (!open) return closeBudget();
    $("budgetForm").hidden = false; $("budgetBtn").setAttribute("aria-expanded", "true"); $("budgetAmount").focus();
  });
  $("budgetForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var a = $("budgetAmount"), btn = $("budgetForm").querySelector("button[type=submit]");
    btn.disabled = true; $("budgetState").textContent = "";
    fetch("/panel/butce", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ tutar: a.value }) })
      .then(function (res) { return res.json().then(function (r) { return { ok: res.ok, r: r }; }); })
      .then(function (x) {
        if (!x.ok) { $("budgetState").textContent = x.r.error || "Kaydedilemedi."; return; }
        a.value = ""; closeBudget(); loadSpend(); $("spendState").textContent = x.r.text || "";   // loadSpend önce temizler
      })
      .catch(function () { $("budgetState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; })
      .then(function () { btn.disabled = false; });
  });
  $("spendForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var a = $("spendAmount"), c = $("spendCat"), n = $("spendNote"), btn = $("spendForm").querySelector("button");
    btn.disabled = true; $("spendState").textContent = ""; $("spendWarn").textContent = "";
    fetch("/panel/harcama", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ tutar: a.value, kategori: c.value, not: n.value }) })
      .then(function (res) { return res.json().then(function (r) { return { ok: res.ok, r: r }; }); })
      .then(function (x) {
        if (!x.ok) { $("spendState").textContent = x.r.error || "Eklenemedi."; return; }
        $("spendWarn").textContent = (x.r.warn || []).join("\n");   // bütçe uyarısı (düz yazı)
        a.value = ""; c.value = ""; n.value = ""; loadSpend(); a.focus();
      })
      .catch(function () { $("spendState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; })
      .then(function () { btn.disabled = false; });
  });
  // Görevler bölümü: açık görevler ve adımları; veri yalnız açılınca okunur. Her yazma /panel/gorev üzerinden /gorev
  // komutuna gider (kurallar orada). Kapat ve Sil iki dokunuş ister. Görev ve adım metinleri textContent ile yazılır.
  var taskToday = "", planFor = 0;
  function taskDay(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "." + p[1] : ""; }
  function taskUtc(iso) { var p = iso.split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function taskBtn(label, fn) { var b = el("button", "mini", label); b.type = "button"; b.addEventListener("click", fn); return b; }
  function loadGorev() {
    fetch("/panel/gorev", { headers: { Authorization: "Bearer " + key } })
      .then(function (res) { if (!res.ok) throw new Error("http"); return res.json(); })
      .then(renderGorev)
      .catch(function () { empty($("taskList"), "Görevler okunamadı, yeniden dener misin?"); });
  }
  // done(r): başarılı yanıtla çağrılır; liste her yazmadan sonra yenilenir
  function taskSend(body, btn, done) {
    if (btn) btn.disabled = true;
    $("taskState").textContent = "";
    return fetch("/panel/gorev", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (res) { return res.json().then(function (r) { return { ok: res.ok, r: r }; }); })
      .then(function (x) {
        $("taskState").textContent = x.ok ? (x.r.text || "") : (x.r.error || "Yapılamadı.");
        if (!x.ok || body.op === "planla") $("taskState").scrollIntoView({ block: "nearest" });   // sonuç listenin üstünde; aşağıdan basan görsün
        if (x.ok && done) done(x.r);
        if (x.ok) loadGorev();
      })
      .catch(function () { $("taskState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; $("taskState").scrollIntoView({ block: "nearest" }); })
      .then(function () { if (btn) btn.disabled = false; });
  }
  function twoTap(label, body) {   // ilk dokunuş "Emin misin?" sorar
    var b = taskBtn(label, function () {
      if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "Emin misin?"; return; }
      taskSend(body, b);
    });
    return b;
  }
  // Adımın altında Kaydır (gün isteğe bağlı: boşsa ilk boş güne) ya da Hatırlat (saat, gün isteğe bağlı) formu
  function openTool(li, op, x, a) {
    var old = li.querySelector(".taskTool");
    if (old) { var same = old.dataset.op === op; old.remove(); if (same) return; }
    var f = el("form", "taskTool"), d = el("input"), t = el("input"), go1 = el("button", "mini", op === "kaydir" ? "Taşı" : "Kur");
    f.dataset.op = op;
    d.type = "date"; d.min = taskToday; d.max = x.son; d.setAttribute("aria-label", op === "kaydir" ? "Yeni gün (boşsa ilk boş gün)" : "Gün (boşsa bugün)");
    f.appendChild(d);
    if (op === "hatirlat") { t.type = "time"; t.required = true; t.setAttribute("aria-label", "Saat"); f.appendChild(t); }
    go1.type = "submit";
    f.appendChild(go1);
    f.appendChild(el("span", "sub", op === "kaydir" ? "Gün boşsa ilk boş güne" : "Gün boşsa bugün"));
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      taskSend({ op: op, id: x.id, n: a.n, gun: d.value, saat: op === "hatirlat" ? t.value : undefined }, go1);
    });
    li.appendChild(f);
    (op === "hatirlat" ? t : d).focus();
  }
  function renderGorev(d) {
    var list = $("taskList"), items = (d.items || []).slice().sort(function (p, q) { return p.son < q.son ? -1 : p.son > q.son ? 1 : p.id - q.id; });
    taskToday = d.today || "";
    $("taskDue").min = taskToday;
    $("cGorev").textContent = items.length ? String(items.length) : "";
    list.textContent = "";
    if (!items.length) { empty(list, "Açık görev yok. Yukarıdan bir görev ve son gün ekleyebilirsin." + (d.done ? " Kapanan: " + d.done : "")); return; }
    items.forEach(function (x) {
      var card = el("div", "task"), head = el("div", "taskHead"), left = Math.round((taskUtc(x.son) - taskUtc(taskToday)) / 864e5);
      var steps = x.adimlar || [], fin = steps.filter(function (a) { return a.bitti; }).length;
      head.appendChild(el("b", null, "#" + x.id + " " + x.hedef));
      head.appendChild(el("span", "taskDue" + (left <= 1 ? " soon" : ""), "son " + taskDay(x.son) + " · " + (left === 0 ? "bugün" : left === 1 ? "yarın" : left + " gün")));
      card.appendChild(head);
      var prog = el("div", "taskBar"), bar = el("span", "bar"), fill = el("i");
      fill.style.width = (steps.length ? Math.round(fin / steps.length * 100) : 0) + "%";
      bar.appendChild(fill); prog.appendChild(bar);
      prog.appendChild(el("span", "n", steps.length ? fin + "/" + steps.length + " adım" : "adım yok"));
      card.appendChild(prog);
      var ul = el("ul", "taskSteps");
      steps.forEach(function (a) {
        var li = el("li", "taskStep" + (a.bitti ? " done" : "")), what = el("span", "what");
        what.appendChild(el("span", null, a.n + ". " + a.metin));
        var meta = [a.dk ? a.dk + " dk" : "", a.gun ? taskDay(a.gun) + (!a.bitti && a.gun < taskToday ? " (geçti)" : "") : "",
          a.kayma ? "ertelendi ×" + a.kayma : "", !a.bitti && a.hat > Date.now() ? "🔔 " + fTime.format(new Date(a.hat)) + (dayLabel(a.hat) === "Bugün" ? "" : " · " + dayLabel(a.hat)) : ""].filter(Boolean).join(" · ");
        if (meta) what.appendChild(el("span", "sub", meta));
        li.appendChild(what);
        if (!a.bitti) {
          var tools = el("span", "taskTools");
          var done1 = taskBtn("Bitti", function () { taskSend({ op: "tamam", id: x.id, n: a.n }, done1); });
          tools.appendChild(done1);
          tools.appendChild(taskBtn("Kaydır", function () { openTool(li, "kaydir", x, a); }));
          tools.appendChild(taskBtn("Hatırlat", function () { openTool(li, "hatirlat", x, a); }));
          li.appendChild(tools);
        }
        ul.appendChild(li);
      });
      card.appendChild(ul);
      // Adım ekle: metin, süre (isteğe bağlı), gün (isteğe bağlı, son güne kadar)
      var f = el("form", "taskAdd"), m = el("input", "m"), dk = el("input"), g = el("input"), add = el("button", null, "Adım ekle");
      f.autocomplete = "off";
      m.type = "text"; m.required = true; m.maxLength = 100; m.placeholder = "Yeni adım"; m.setAttribute("aria-label", "Yeni adım");
      dk.type = "number"; dk.min = 5; dk.max = 600; dk.placeholder = "dk"; dk.setAttribute("aria-label", "Süre, dakika (isteğe bağlı)");
      g.type = "date"; g.min = taskToday; g.max = x.son; g.setAttribute("aria-label", "Gün (isteğe bağlı)");
      add.type = "submit";
      [m, dk, g, add].forEach(function (n) { f.appendChild(n); });
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        taskSend({ op: "adim", id: x.id, metin: m.value, dk: dk.value, gun: g.value }, add);
      });
      card.appendChild(f);
      var acts = el("div", "taskActs");
      var plan = taskBtn("Plan öner", function () {
        plan.textContent = "…";
        taskSend({ op: "planla", id: x.id }, plan, function (r) {
          if (!r.oneri) return;
          planFor = x.id;
          $("taskPlanText").textContent = r.text || "";
          $("taskState").textContent = "";
          $("taskPlan").hidden = false;
          $("taskPlan").scrollIntoView({ block: "nearest" });
        }).then(function () { plan.textContent = "Plan öner"; });
      });
      acts.appendChild(plan);
      acts.appendChild(twoTap("Kapat", { op: "bitti", id: x.id }));
      acts.appendChild(twoTap("Sil", { op: "sil", id: x.id }));
      card.appendChild(acts);
      list.appendChild(card);
    });
  }
  function closePlan() { $("taskPlan").hidden = true; $("taskPlanText").textContent = ""; planFor = 0; }
  $("taskPlanSave").addEventListener("click", function () { if (planFor) taskSend({ op: "planla_onayla", id: planFor }, this, closePlan); });
  $("taskPlanDrop").addEventListener("click", function () { if (planFor) taskSend({ op: "plan_vazgec", id: planFor }, this, closePlan); });
  $("taskForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var n = $("taskName"), d = $("taskDue");
    taskSend({ op: "ekle", hedef: n.value, son: d.value }, $("taskForm").querySelector("button"), function () { n.value = ""; d.value = ""; });
  });
  $("akForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var input = $("akInput"), text = input.value.trim();
    if (!text) return;
    input.disabled = true; $("akState").textContent = "";
    fetch("/panel/aklimda", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ text: text }) })
      .then(function (res) { return res.json().then(function (r) { return { ok: res.ok, r: r }; }); })
      .then(function (x) {
        if (!x.ok) { $("akState").textContent = x.r.error || "Eklenemedi."; return; }
        input.value = ""; load();
      })
      .catch(function () { $("akState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; })
      .then(function () { input.disabled = false; input.focus(); });
  });
`;
