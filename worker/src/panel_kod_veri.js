// Mailler, menü, karşılama, PC durumu, render ve giriş kapısı.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
import { GUN_SCRIPT } from "./gun_paneli.js";
export const PANEL_JS_VERI = String.raw`  // Açılan mailler 3 dakikalık yenilemede açık kalır; metin bir kez indirilir.
  var MAIL_SHOW = 5, mailOpen = {}, mailBody = {}, mailAll = false;
  function fillMail(box, m) {
    box.textContent = "";
    box.appendChild(el("div", "mailtext", m.text || "(Bu mailde yazı yok.)"));
    if (m.files && m.files.length) box.appendChild(el("div", "sub", "Ek: " + m.files.join(", ")));
  }
  // open: hangi mailler açık (kart ya da tarih satırları), closed: kapalıyken düğmenin yazısı
  function openMail(m, box, btn, entering, open, closed) {
    open = open || mailOpen; closed = closed || "DEVAMINI GÖSTER";
    if (mailBody[m.id]) { fillMail(box, mailBody[m.id]); btn.textContent = "KISALT"; if (entering) revealPanel(box,true); return; }
    btn.disabled = true; btn.textContent = "…";
    fetch("/panel/mail?id=" + encodeURIComponent(m.id), { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || ""); return d.mail; }); })
      .then(function (full) {
        mailBody[m.id] = full;
        btn.disabled = false;
        if (open[m.id]) { fillMail(box, full); btn.textContent = "KISALT"; if (entering) revealPanel(box,true); }
      })
      .catch(function (err) {
        open[m.id] = false; btn.disabled = false; btn.textContent = closed;
        btn.setAttribute("aria-expanded", "false");
        box.textContent = "";
        box.appendChild(el("div", "empty", err.message || "Mail açılamadı, biraz sonra yeniden dene."));
      });
  }
  // Tarihin bulunduğu mail ya da duyuru: satırın altında tamamı açılır (Yaklaşanlar ve Hatırlatmalar)
  var srcOpen = {};
  function sourceMail(li, id) {
    var closed = /^c\d+-\d+$/.test(id) ? "DUYURUYU GÖSTER" : "MAİLİ GÖSTER";
    var b = el("button", "mini src", closed), body = el("div"), m = { id: id };
    b.type = "button";
    b.setAttribute("aria-expanded", String(Boolean(srcOpen[id])));
    b.addEventListener("click", function () {
      srcOpen[id] = !srcOpen[id];
      b.setAttribute("aria-expanded", String(srcOpen[id]));
      if (srcOpen[id]) return openMail(m, body, b, false, srcOpen, closed);
      body.textContent = "";
      b.textContent = closed;
    });
    li.lastChild.appendChild(b);
    li.lastChild.appendChild(body);
    if (srcOpen[id]) openMail(m, body, b, false, srcOpen, closed);
  }
  function renderMails(data) {
    var box = $("mails"), ul = el("ul", "list"), list = data.mails || [];
    box.textContent = "";
    $("cMails").textContent = list.length ? list.length + " mail" : "";
    if (!list.length) return empty(box, "Mail bilgisi yok. Mail ajanı 10 dakikada bir son mailleri buraya aktarır.");
    list.slice(0, mailAll ? list.length : MAIL_SHOW).forEach(function (m) {
      var w = el("span", "mail");
      w.appendChild(el("b", null, m.subject || "(konu yok)"));
      w.appendChild(el("span", "sub", m.from));
      var body = el("div", "mailbody");
      if (m.preview) body.appendChild(el("div", "mailpre", m.preview));
      w.appendChild(body);
      if (m.more) {
        var b = el("button", "mini", "DEVAMINI GÖSTER");
        b.type = "button";
        b.addEventListener("click", function () {
          mailOpen[m.id] = !mailOpen[m.id];
          if (mailOpen[m.id]) return openMail(m, body, b, true);
          body.textContent = "";
          if (m.preview) body.appendChild(el("div", "mailpre", m.preview));
          b.textContent = "DEVAMINI GÖSTER";
        });
        w.appendChild(b);
        if (mailOpen[m.id]) openMail(m, body, b);
      }
      var li = row(m.at ? ago(m.at) : "", w);
      if (!/^c\d+-\d+$/.test(m.id)) muteButton(li, w, m);   // Canvas duyurusu mail ajanından gelmez
      ul.appendChild(li);
    });
    box.appendChild(ul);
    if (list.length > MAIL_SHOW) {
      var more = el("button", "mini wide", mailAll ? "DAHA AZ GÖSTER" : "TÜM MAİLLER (" + list.length + ")");
      more.type = "button";
      more.addEventListener("click", function () { mailAll = !mailAll; renderMails(data); });
      box.appendChild(more);
    }
    renderMuted(box, data.muted || []);
  }
  function muteButton(li, w, m) {
    var b = el("button", "mini", "İLGİLENMİYORUM"), pick = null;
    b.type = "button";
    b.setAttribute("aria-expanded", "false");
    b.addEventListener("click", function () {
      if (pick) { pick.remove(); pick = null; b.setAttribute("aria-expanded", "false"); return; }
      pick = el("div", "mutebox");
      pick.setAttribute("role", "group");
      pick.setAttribute("aria-label", "Ne gelmesin: " + (m.subject || "bu mail"));
      pick.appendChild(el("span", "q", "Bundan sonra ne gelmesin?"));
      [["from", "BU GÖNDERENDEN: " + m.from], ["subject", "BU KONUDA"]].forEach(function (o) {
        var c = el("button", "mini", o[1]);
        c.type = "button";
        if (o[0] === "subject") c.title = m.subject;
        c.addEventListener("click", function () {
          Array.prototype.forEach.call(pick.querySelectorAll("button"), function (x) { x.disabled = true; });
          c.textContent = "…";
          $("mailState").textContent = "";
          fetch("/panel/mute", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id, by: o[0] }) })
            .then(function (res) { return res.json().catch(function () { return {}; }).then(function (d) { if (!res.ok) throw new Error(d.error || ""); }); })
            .then(function () {
              $("mailState").textContent = o[0] === "from" ? "Tamam, " + m.from + " artık gelmeyecek." : "Tamam, bu konuda mail artık gelmeyecek.";
              core.unmake(li.getBoundingClientRect());   // mail parçacıklara dağılıp listeden çıkar
              li.remove();
              load();
            })
            .catch(function (err) {
              Array.prototype.forEach.call(pick.querySelectorAll("button"), function (x) { x.disabled = false; });
              c.textContent = o[1];
              $("mailState").textContent = err.message || "Jarvis'e ulaşılamadı, yeniden dener misin?";
            });
        });
        pick.appendChild(c);
      });
      var no = el("button", "mini", "VAZGEÇ");
      no.type = "button";
      no.addEventListener("click", function () { pick.remove(); pick = null; b.setAttribute("aria-expanded", "false"); b.focus(); });
      pick.appendChild(no);
      w.appendChild(pick);
      b.setAttribute("aria-expanded", "true");
      pick.querySelector("button").focus();
    });
    w.appendChild(b);
  }
  // Susturulanlar: GERİ AL ile yeniden gelir
  function renderMuted(box, muted) {
    if (!muted.length) return;
    box.appendChild(el("div", "subhead", "İLGİLENMEDİKLERİN (" + muted.length + ")"));
    var ul = el("ul", "list");
    muted.forEach(function (x) {
      var w = el("span", "rem"), t = el("span");
      t.appendChild(document.createTextNode(x.label));
      w.appendChild(t);
      var b = el("button", "mini", "GERİ AL");
      b.type = "button";
      b.setAttribute("aria-label", "Geri al: " + x.label);
      b.addEventListener("click", function () {
        b.disabled = true; b.textContent = "…";
        fetch("/panel/mute", { method: "DELETE", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ by: x.by, k: x.k }) })
          .then(function (res) { if (!res.ok && res.status !== 404) throw new Error("http"); $("mailState").textContent = x.label + " bundan sonra yine gelecek."; load(); })
          .catch(function () { b.disabled = false; b.textContent = "GERİ AL"; $("mailState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; });
      });
      w.appendChild(b);
      ul.appendChild(row(x.by === "from" ? "Gönderen" : "Konu", w));
    });
    box.appendChild(ul);
  }

  function renderMenu(data) {
    var box = $("menu"), ul = el("ul", "list");
    box.textContent = "";
    if (!data.menu.length) return empty(box, "Bugün için menü bilgisi yok.");
    data.menu.forEach(function (m) { ul.appendChild(el("li", null, m)); });
    box.appendChild(ul);
  }

  // Yalnızca bu tarayıcıda açılır. Günlük gösterim hakkı bütün panellerde ortaktır.
  var welcomeKey = "jarvis-pc-welcome", welcomeOn = false, welcomeBusy = false, welcomeTimer;
  try { welcomeOn = localStorage.getItem(welcomeKey) === "1"; } catch (e) {}
  function welcomeLabel() {
    $("welcomeToggle").textContent = "Bağlanınca karşıla · " + (welcomeOn ? "Açık" : "Kapalı");
    $("welcomeToggle").setAttribute("aria-pressed", String(welcomeOn));
  }
  function hideWelcome() {
    clearTimeout(welcomeTimer);
    $("welcomeCard").classList.add("hidden");
    $("welcomeTask").textContent = $("welcomeEvent").textContent = "";
  }
  function welcomeVisible() {
    return welcomeOn && pcOnline && key && !document.hidden && !$("app").classList.contains("hidden") &&
      view === "chat" && (wide() || mode === "panel");
  }
  function maybeWelcome() {
    if (!welcomeVisible() || welcomeBusy || !lastData || !lastData.pc || !lastData.pc.welcome) return;
    welcomeBusy = true;
    fetch("/panel/welcome", { method: "POST", headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (result) {
        if (!result) return;
        if (lastData.pc) lastData.pc.welcome = false;
        if (!result.show || !welcomeVisible()) return;
        var now = Date.now();
        var events = lastData.dayFlow || [];
        var current = events.find(function (e) { return e.at <= now && now < e.end; });
        var next = events.find(function (e) { return e.at > now; });
        var lines = [];
        if (current) lines.push("Şu an · " + current.title + " · " + fTime.format(current.end) + " bitiş");
        if (next) lines.push("Sırada · " + fTime.format(next.at) + " " + next.title);
        welcomeTask(lastData);
        $("welcomeEvent").textContent = lines.join("\n") || "Bugün sırada başka kayıt görünmüyor.";
        if (!lastData.canvas) $("welcomeEvent").textContent += "\nCanvas bilgileri eksik olabilir.";
        $("welcomeCard").classList.remove("hidden");
        welcomeTimer = setTimeout(hideWelcome, 120000);
      })
      .catch(function () {})
      .finally(function () { welcomeBusy = false; });
  }
  $("welcomeClose").addEventListener("click", hideWelcome);
  $("welcomeToggle").addEventListener("click", function () {
    welcomeOn = !welcomeOn;
    try { localStorage.setItem(welcomeKey, welcomeOn ? "1" : "0"); } catch (e) {}
    welcomeLabel();
    if (welcomeOn) { maybeWelcome(); load(); } else hideWelcome();
  });
  welcomeLabel();
  var pcOnline = false, pcState = null;
  function renderPc(data) {
    var pc = data.pc;
    pcState = pc;
    pcOnline = Boolean(pc && pc.online);
    if (!pcOnline) hideWelcome();
    $("pcDot").className = "dot " + (pcOnline ? "on" : "off");
    $("dotPc").className = "dot " + (pcOnline ? "on" : "off");
    deckPc(pc);
    $("pcText").textContent = !pc || !pc.paired ? "Bağlı değil (Telegram'da /pc bağla)" : pcOnline ? "Çevrimiçi" : "Kapalı ya da uykuda";
    Array.prototype.forEach.call(document.querySelectorAll(".actions button"), function (b) { b.disabled = !pcOnline; });
    refreshState();
  }

${GUN_SCRIPT}
  function render(data) {
    dayUI.refresh(data);
    $("dotCanvas").className = "dot " + (data.canvas ? "on" : "off");
    renderLessons(data);
    renderHomework(data); renderGrades(data); renderUpcoming(data); renderReminders(data); renderAklimda(data); renderAni(data); renderMails(data); renderMenu(data); renderPc(data);
    renderDeck(data);
    renderResume(data.resume);
    maybeWelcome();
    setCloud(data.voices);
    $("foot").textContent = "Son güncelleme " + fTime.format(new Date()) + " · 3 dakikada bir yenilenir";
  }

  // Kod kutusu yalnızca anahtar yoksa ya da sunucu anahtarı reddettiyse (/panel yenile) çıkar.
  function gate(text) {
    if ($("dayPanel").open === true) $("dayPanel").close();
    if (view === "s-profile") clearProfile();
    $("app").classList.add("hidden");
    $("gate").classList.remove("hidden", "wait");
    revealPanel($("gate"));
    if (text) $("gateText").textContent = text;
  }
  // Anahtar kayıtlıyken bağlantı hatası giriş sayılmaz: kod sorulmaz, sayfa kendiliğinden yeniden dener.
  // iPhone uygulaması arka plandan dönerken ilk istek sık sık düşer; eskiden bu an kod ekranı açılıyordu.
  function waiting() {
    $("app").classList.add("hidden");
    $("gate").classList.remove("hidden");
    $("gate").classList.add("wait");
  }
  var retryTimer = null;
  var retryWait = 2000;
  function retryLater() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(load, retryWait);
    retryWait = Math.min(retryWait * 2, 60000);
  }
  $("gateRetry").addEventListener("click", function () { retryWait = 2000; load(); });

  $("loginForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var code = $("code").value.trim();
    if (!code) return;
    $("loginMsg").textContent = "Kontrol ediliyor…";
    fetch("/panel/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code }) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (!r.key) { $("loginMsg").textContent = r.error || "Giriş olmadı."; return; }
        key = r.key;
        try { localStorage.setItem(STORE, key); } catch (e) {}
        $("loginMsg").textContent = "";
        load(); live();
      })
      .catch(function () { $("loginMsg").textContent = "Jarvis'e ulaşılamadı."; });
  });

  // Bot cevapları Telegram'ın sınırlı HTML'iyle gelir: yalnızca kalın, eğik, kod ve bağlantı kopyalanır.
  var ALLOWED = { b: "b", strong: "b", i: "i", em: "i", u: "u", s: "s", code: "code", pre: "pre", a: "a" };
  function rich(html) {
    var doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
    var out = document.createDocumentFragment();
    (function walk(node, into) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) return into.appendChild(document.createTextNode(n.nodeValue));
        if (n.nodeType !== 1 || /^(script|style|iframe|object|embed)$/i.test(n.tagName)) return;
        var tag = ALLOWED[n.tagName.toLowerCase()];
        if (!tag) return walk(n, into);
        var e = document.createElement(tag);
        if (tag === "a") {
          var h = n.getAttribute("href") || "";
          if (/^https?:\/\//i.test(h)) { e.href = h; e.target = "_blank"; e.rel = "noopener noreferrer"; }
        }
        walk(n, e);
        into.appendChild(e);
      });
    })(doc.body.firstChild, out);
    return out;
  }
`;
