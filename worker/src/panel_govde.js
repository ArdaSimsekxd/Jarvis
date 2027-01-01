// Panelin HTML gövdesi (<body> içi, <script> öncesi): giriş kapısı, Jarvis, ızgara, bölümler, menü.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
export const PANEL_BODY = String.raw`<div id="gate" class="gate hidden">
  <div class="gorb"><svg class="jx" viewBox="0 0 32 32" aria-hidden="true"><circle class="jx-r" cx="16" cy="16" r="14"/><g class="jx-s"><path class="jx-a" d="M16 4a12 12 0 0 1 12 12"/></g><circle class="jx-c" cx="16" cy="16" r="4.2"/></svg></div>
  <div class="gbrand">JARVIS</div>
  <h1 class="login-only">Giriş</h1>
  <h1 class="wait-only">Bağlanıyor</h1>
  <p id="gateText" class="login-only">Telegram'da Jarvis'e <b>/panel</b> yaz ve gelen kodu buraya gir.</p>
  <p class="wait-only">Jarvis'e şu an ulaşılamadı, kendiliğinden yeniden deniyorum. Girişin kayıtlı, kod gerekmez.</p>
  <button type="button" id="gateRetry" class="wait-only">Şimdi dene</button>
  <form id="loginForm" class="login-only" autocomplete="off">
    <input type="text" id="code" placeholder="ABCD-EFGH" maxlength="12" autocapitalize="characters" spellcheck="false" aria-label="Giriş kodu">
    <button type="submit" class="primary">Giriş</button>
  </form>
  <p id="loginMsg" class="toast login-only"></p>
</div>

<div id="app" class="hidden">
  <header class="top">
    <div class="topin">
      <button type="button" class="minicore" id="coreMini" aria-label="Jarvis'le sesli konuş" title="Dokun ve konuş"><svg class="jx" viewBox="0 0 32 32" aria-hidden="true"><circle class="jx-r" cx="16" cy="16" r="14"/><g class="jx-s"><path class="jx-a" d="M16 4a12 12 0 0 1 12 12"/></g><circle class="jx-c" cx="16" cy="16" r="4.2"/></svg></button>
      <div class="ident">
        <div class="brand">JARVIS</div>
        <div class="state" aria-live="polite"><span class="dot" id="dotLive"></span><span id="liveText">Bağlanıyor</span></div>
      </div>
      <button type="button" class="mute" id="agendaBell" aria-label="Bildirim merkezi" aria-haspopup="dialog" aria-controls="dayPanel" title="Bildirim merkezi"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20a2.3 2.3 0 0 0 4 0M12 2v1"/></svg><span id="agendaBadge"></span></button>
      <button type="button" class="mute" id="mute" aria-pressed="false" aria-label="Sesli cevap" title="Sesli cevap açık: susturmak için dokun"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path class="on" d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/><path class="no" d="M16 9.5l5 5M21 9.5l-5 5"/></svg></button>
      <details class="sys" id="sys">
        <summary aria-label="Menü ve ayarlar"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16"/><path d="M4 16h16"/></svg></summary>
        <div class="syspanel">
          <div class="sysrow"><span class="dot" id="dotCanvas"></span>Canvas</div>
          <div class="sysrow"><span class="dot" id="dotPc"></span>Bilgisayar</div>
          <hr>
          <button type="button" data-go="s-profile">Hafızayı yönet</button>
          <button type="button" id="notify">Bildirimler</button>
          <button type="button" id="voiceReply" class="keep">Sesli cevap: açık</button>
          <button type="button" id="voicePick" class="keep" title="Türkçe sesler arasında geçer">Ses: otomatik</button>
          <button type="button" id="voiceMeasure" class="keep" aria-pressed="false">Yanıt süresini ölç · 5 tur</button>
          <p class="foot" id="voiceStats" aria-live="polite" hidden></p>
          <button type="button" id="bargeBtn" class="keep" title="Konuşma modunda Jarvis konuşurken söze girince susar ve seni dinler. iPhone'da kulaklıkla aç: hoparlörde mikrofon açıkken ses kısılır.">Sesle araya gir: açık</button>
          <button type="button" id="wakeBtn" class="keep" hidden title="Bu sekme açıkken &quot;Jarvis&quot; deyince konuşma modu başlar. Mikrofon açık kalır; ses bu tarayıcıdan çıkmaz, yalnızca model sunucudan iner.">Uyandırma sözü: kapalı</button>
          <button type="button" id="ringBtn" class="keep" title="Jarvis kendiliğinden bir şey yazınca (mail, hatırlatma, bulunan tarih) zil çalar">Zil sesi: açık</button>
          <button type="button" id="teslimDers" class="keep" hidden title="Ders sırasında gelen bildirimler ders bitince telefona gelir; hatırlatma, çıkış uyarısı ve deprem beklemez. Hepsi sohbette hemen durur.">Derste bildirim bekletme: açık</button>
          <button type="button" id="teslimSinir" class="keep" hidden title="Telefona günde gelen en fazla bildirim; dokununca sıradakine geçer. Hatırlatma, çıkış uyarısı ve deprem sayılmaz.">Günlük bildirim sınırı: 15</button>
          <button type="button" id="findPhone">Telefonumu bul</button>
          <button type="button" id="refresh">Yenile</button>
          <p class="foot" id="foot"></p>
        </div>
      </details>
    </div>
  </header>
  <nav class="modes" aria-label="Görünüm">
    <button type="button" id="mPanel" class="on">Panel</button>
    <button type="button" id="mTalk">Konuşma</button>
    <span class="mbar" aria-hidden="true"></span>
  </nav>

  <div class="stage">
    <section class="home" id="home" aria-label="Panel">
      <div class="hero" id="hero">
        <button type="button" class="core" id="core" aria-label="Jarvis'le sesli konuş" title="Dokun ve konuş; Jarvis susunca cevaplar">
          <span class="halo"></span>
          <canvas id="coreCv" aria-hidden="true"></canvas>
          <span class="clock" id="clock" aria-hidden="true">--:--</span>
          <span class="cstate" id="coreState">Hazır</span>
        </button>
        <p class="greet" id="greet">Sistemler hazırlanıyor</p>
        <div class="date" id="date"></div>
        <aside id="welcomeCard" class="hidden" aria-live="polite">
          <button type="button" id="welcomeClose" class="mini" aria-label="Karşılamayı kapat">Kapat</button>
          <strong>Tekrar hoş geldin</strong>
          <div id="welcomeTask"></div>
          <div id="welcomeEvent"></div>
        </aside>
        <button type="button" id="dayBrief" aria-haspopup="dialog" aria-controls="dayPanel"><b id="briefTitle">Günün özeti</b><span id="briefText">Görüntüle</span></button>
        <div class="quickActions" role="group" aria-label="Hızlı işlemler">
          <button class="mini" id="guideNow" type="button">Şimdi ne yapayım?</button>
          <button class="mini" id="dayNow" type="button" aria-haspopup="dialog" aria-controls="dayPanel">Günüm</button>
          <button class="mini" id="weekNow" type="button" aria-haspopup="dialog" aria-controls="dayPanel">Takvim</button>
          <button class="mini" id="fitnessNow" type="button" aria-haspopup="dialog" aria-controls="fitnessCard">Fitness</button>
          <button class="mini" id="transportNow" type="button" aria-haspopup="dialog" aria-controls="busCard">Ulaşım</button>
          <button class="mini" id="spendNow" type="button">Harcama</button>
          <button class="mini" id="taskNow" type="button">Görevler</button>
        </div>
      </div>
      <div class="deck" id="deck">
        <button type="button" class="cell w4" data-go="s-bugun"><span class="lab" id="kDersLab">Sıradaki ders</span><span class="big dim" id="kDers">--:--</span><span class="csub" id="kDersSub"></span></button>
        <button type="button" class="cell" data-go="s-odev"><span class="lab">Ödev</span><span class="big dim" id="kOdev">-</span><span class="csub" id="kOdevSub"></span></button>
        <button type="button" class="cell w3" data-go="s-yakin"><span class="lab">Yaklaşan</span><span class="big word" id="kYakin">-</span><span class="csub" id="kYakinSub"></span></button>
        <button type="button" class="cell w3" data-go="s-yemek"><span class="lab">Yemekhane</span><span class="big word" id="kYemek">-</span><span class="csub" id="kYemekSub"></span></button>
        <button type="button" class="cell" data-go="s-hatir"><span class="lab">Hatırlatma</span><span class="big dim" id="kHatir">-</span><span class="csub" id="kHatirSub"></span></button>
        <button type="button" class="cell rt" data-go="s-mail"><span class="lab">Bugün mail</span><span class="big dim" id="kMail">-</span><span class="csub" id="kMailSub"></span></button>
        <button type="button" class="cell rt" data-go="s-notlar"><span class="lab">Notlar</span><span class="big dim" id="kNot">-</span><span class="csub" id="kNotSub"></span></button>
        <button type="button" class="cell rt" data-go="s-akl"><span class="lab">Aklımda</span><span class="big dim" id="kAkl">-</span><span class="csub" id="kAklSub"></span></button>
        <button type="button" class="cell rt" data-go="s-pc"><span class="lab">Bilgisayar</span><span class="big word" id="kPc">-</span><span class="csub" id="kPcSub"></span></button>
        <button type="button" class="cell rt" data-go="s-ani"><span class="lab">Anı defteri</span><span class="big word" id="kAni">-</span><span class="csub" id="kAniSub"></span></button>
      </div>
    </section>

    <main class="log" id="chatlog" aria-live="polite"></main>
    <button type="button" class="backbtn logx" id="logClose" aria-label="Sohbeti kapat"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Kapat</button>

    <section class="sheet" id="sheet" aria-label="Bölüm">
      <div class="sheetbar"><button type="button" class="backbtn" id="back" aria-label="Bölümü kapat"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span class="bl-m">Geri</span><span class="bl-d">Kapat</span></button></div>
      <div class="sheetin">
        <section class="panel" id="s-bugun"><h2>Dersler <span class="count" id="cLessons"></span></h2><button class="mini" id="flowToggle" type="button" aria-expanded="false" aria-controls="dayFlow">Gün akışını göster</button><div id="dayFlow" hidden></div><div class="cikisBox"><button class="mini" id="cikisNow" type="button">Ne zaman çıkmalıyım?</button><div class="toast" id="cikisText" aria-live="polite"></div></div><div id="lessons"></div><div id="exams"></div></section>
        <section class="panel" id="s-odev"><h2>Ödevler <span class="count" id="cHomework"></span></h2><div id="homework"></div></section>
        <section class="panel" id="s-yakin"><h2>Yaklaşanlar <span class="count" id="cUpcoming"></span></h2><div id="upcoming"></div></section>
        <section class="panel" id="s-hatir"><h2>Hatırlatmalar <span class="count"><span id="cReminders"></span><button type="button" class="mini" id="addReminder">+ Ekle</button></span></h2><div id="reminders"></div></section>
        <section class="panel" id="s-mail"><h2>Son mailler <span class="count" id="cMails"></span></h2><div class="toast" id="mailState" aria-live="polite"></div><div id="mails"></div></section>
        <section class="panel" id="s-notlar"><h2>Notlar <span class="count" id="cNotlar"></span></h2><div id="grades"></div></section>
        <section class="panel" id="s-akl"><h2>Aklımda <span class="count" id="cAklimda"></span></h2>
          <section class="resumeBox">
            <h3 class="subhead">Kaldığım yer</h3>
            <div id="resumeText"></div>
            <div class="profileBtns" id="resumeActions">
              <button class="mini" type="button" id="resumeEdit">Adım ekle</button>
              <button class="mini hidden" type="button" id="resumeDone">Tamamlandı</button>
            </div>
            <form id="resumeForm" class="profileEdit hidden" autocomplete="off">
              <input id="resumeInput" type="text" required maxlength="300" placeholder="Örn. Raporun sonuç bölümünü yaz" aria-label="Kaldığım yer ve sonraki adım">
              <div class="profileBtns"><button type="submit" class="mini primary">Kaydet</button><button class="mini" type="button" id="resumeCancel">Vazgeç</button></div>
            </form>
            <div class="toast" id="resumeState" role="status"></div>
          </section>
          <form class="akform" id="akForm" autocomplete="off">
            <input type="text" id="akInput" placeholder="Aklında kalsın: süt al, kitabı iade et…" maxlength="300" aria-label="Aklımda listesine ekle">
            <button type="submit">Ekle</button>
          </form>
          <div class="toast" id="akState" aria-live="polite"></div>
          <div id="aklimda"></div>
        </section>
        <section class="panel" id="s-harcama">
          <h2>Harcama <span class="spendNav"><button class="mini" id="spendPrev" type="button" aria-label="Önceki ay">‹</button><span class="count" id="spendMonth"></span><button class="mini" id="spendNext" type="button" aria-label="Sonraki ay">›</button></span></h2>
          <div class="spendTotal"><span class="lab" id="spendTotalLab">Bu ay toplam</span><b id="spendTotal">-</b></div>
          <div class="spendBudget" id="spendBudget" hidden><span class="bar"><i id="spendBudgetBar"></i></span><span class="txt" id="spendBudgetText"></span></div>
          <div class="budgetEdit" id="budgetEdit">
            <button class="mini" id="budgetBtn" type="button" aria-expanded="false" aria-controls="budgetForm">Bütçe</button>
            <form id="budgetForm" autocomplete="off" hidden>
              <input type="text" id="budgetAmount" inputmode="decimal" required maxlength="12" placeholder="Aylık bütçe (TL)" aria-label="Aylık bütçe (TL)">
              <button type="submit">Kaydet</button>
              <span id="budgetDel"></span>
            </form>
            <div class="toast" id="budgetState" role="status"></div>
          </div>
          <div id="spendCats"></div>
          <form class="spendForm" id="spendForm" autocomplete="off">
            <input type="text" id="spendAmount" inputmode="decimal" required maxlength="12" placeholder="Tutar (TL)" aria-label="Tutar (TL)">
            <input type="text" id="spendCat" required maxlength="30" placeholder="Kategori" aria-label="Kategori, tek kelime">
            <input type="text" id="spendNote" maxlength="80" placeholder="Not (isteğe bağlı)" aria-label="Not, isteğe bağlı">
            <button type="submit">Ekle</button>
          </form>
          <div class="toast" id="spendState" role="status"></div>
          <div class="spendWarn" id="spendWarn" role="status"></div>
          <h3 class="subhead">Son kayıtlar</h3>
          <div id="spendList"></div>
        </section>
        <section class="panel" id="s-gorev">
          <h2>Görevler <span class="count" id="cGorev"></span></h2>
          <form class="taskForm" id="taskForm" autocomplete="off">
            <input type="text" id="taskName" required maxlength="100" placeholder="Görev (ör. EE452 projesi)" aria-label="Görev">
            <input type="date" id="taskDue" required aria-label="Son gün">
            <button type="submit">Ekle</button>
          </form>
          <div class="toast taskMsg" id="taskState" role="status"></div>
          <div class="taskPlan" id="taskPlan" hidden>
            <div class="taskMsg" id="taskPlanText"></div>
            <div class="taskActs"><button class="mini" type="button" id="taskPlanSave">Kaydet</button><button class="mini" type="button" id="taskPlanDrop">Vazgeç</button></div>
          </div>
          <div id="taskList"></div>
        </section>
        <section class="panel" id="s-profile">
          <h2>Hafızam <button type="button" class="mini" id="profileReload">Yenile</button></h2>
          <div id="profileStatus" class="toast" role="status"></div>
          <div id="profileRows"></div>
        </section>
        <section class="panel" id="s-yemek"><h2>Yemekhane</h2><div id="menu"></div></section>
        <section class="panel" id="s-pc"><h2>Bilgisayar</h2>
          <button type="button" class="mini wide" id="welcomeToggle" aria-pressed="false">Bağlanınca karşıla · Kapalı</button>
          <p class="toast">Bu tarayıcıda açıkken günde bir kez son işini ve sıradaki etkinliği gösterir.</p>
          <div class="pcbox"><span class="dot" id="pcDot"></span><span id="pcText">Bilinmiyor</span></div>
          <div class="actions">
            <button type="button" data-is="kilitle">Kilitle</button>
            <button type="button" data-is="ekran">Ekran</button>
            <button type="button" data-is="uyku">Uyku</button>
            <button type="button" data-is="ses" data-arg="kis" aria-label="Sesi kıs">Ses −</button>
            <button type="button" data-is="medya" data-arg="oynat" aria-label="Müziği oynat ya da duraklat"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14l9-7z"/><path d="M17 5v14"/><path d="M21 5v14"/></svg></button>
            <button type="button" data-is="ses" data-arg="ac" aria-label="Sesi aç">Ses +</button>
          </div>
          <div class="toast" id="toast"></div>
        </section>
        <section class="panel" id="s-ani"><h2>Anı defteri <span class="count" id="cAni"></span></h2>
          <div class="anibox">
            <div class="anithumb" id="aniThumb">J</div>
            <div class="anitext"><div id="aniStatus">Her güne bir fotoğraf</div><div class="sub" id="aniSub"></div></div>
          </div>
          <div class="anibtns"><button type="button" id="aniAdd">Bugünü ekle</button><button type="button" id="aniOpen">Defteri aç</button></div>
          <form class="aniform hidden" id="aniForm" autocomplete="off">
            <img id="aniPreview" alt="Seçilen fotoğraf">
            <input type="text" id="aniCap" maxlength="200" placeholder="Bugün nasıldı? (isteğe bağlı)" aria-label="Fotoğrafın notu">
            <div class="anirow"><input type="date" id="aniDay" aria-label="Gün"><button type="submit" id="aniSave" class="primary">Kaydet</button><button type="button" id="aniCancel">Vazgeç</button></div>
            <div class="aniwarn" id="aniWarn"></div>
          </form>
          <div class="toast" id="aniState" aria-live="polite"></div>
          <input type="file" id="aniFile" accept="image/*" class="hidden">
        </section>
      </div>
    </section>
  </div>

  <div class="dock">
    <div class="dockin">
      <div id="micPreview" dir="auto"></div>
      <div id="micState" aria-live="polite"></div>
      <button type="button" id="wakeWrong" hidden title="Son 3 saniyeyi bu cihaza indirir (sunucuya gitmez)">Yanlış uyandı</button>
      <div class="tools">
        <div class="near" aria-label="Yakınımdaki duraklar">
          <button type="button" class="key" id="bus" title="Yakınımdaki durağa gelen otobüsler (konumunu bir kez kullanır)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14"/><path d="M8 18v3"/><path d="M16 18v3"/></svg>Otobüs</button>
          <button type="button" class="key" id="tram" title="Yakınımdaki tramvay durağı (konumunu bir kez kullanır)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8"/><path d="M12 2v4"/><rect x="6" y="6" width="12" height="12" rx="3"/><path d="M6 12h12"/><path d="M9 18l-2 3"/><path d="M15 18l2 3"/></svg>Tramvay</button>
        </div>
        <button type="button" id="mic" class="mic" aria-label="Dokun, konuş, bitince yeniden dokun" title="Dokun ve konuş, bitince yeniden dokun: söylediğin yazma çubuğuna yazılır, kontrol edip gönderirsin"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M18.5 11a6.5 6.5 0 0 1-13 0"/><path d="M12 17.5V21"/></svg></button>
      </div>
      <form class="composer" id="chatForm" autocomplete="off">
        <div class="field">
          <input type="text" id="chatInput" placeholder="Jarvis'e yaz…" maxlength="1000" aria-label="Jarvis'e mesaj" enterkeyhint="send">
        </div>
        <button type="submit" class="send" aria-label="Gönder"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg></button>
      </form>
    </div>
  </div>
</div>
<div class="bookwrap hidden" id="book" role="dialog" aria-modal="true" aria-label="Anı defteri">
  <div class="booktop"><span id="bookPos">ANI DEFTERİ</span><span class="quick"><button type="button" class="mini" id="bookSound" aria-label="Sayfa sesi">Ses açık</button><button type="button" class="mini" id="bookClose">Kapat</button></span></div>
  <div class="stage2" id="stage"><div class="book" id="bookPages"></div></div>
  <div class="bookbar"><button type="button" class="mini" id="bookPrev" aria-label="Önceki sayfa">‹</button><input type="range" id="bookRange" min="0" max="0" value="0" aria-label="Sayfaya git"><button type="button" class="mini" id="bookNext" aria-label="Sonraki sayfa">›</button></div>
  <div class="bookhint">Sayfayı parmağınla çevir ya da kenarına dokun</div>
</div>
<div class="morph" id="morph" aria-hidden="true"></div>
<canvas class="beams" id="beamCv" aria-hidden="true"></canvas>
<div class="found hidden" id="found" role="status"><b>Bulundu</b><span>Bildirimler durdu.</span></div>

<dialog id="dayPanel" aria-label="Günlük plan ve bildirimler"></dialog>
<dialog id="busCard" aria-label="Otobüs durakları"></dialog>
<dialog id="fitnessCard" aria-label="Fitness randevuları"></dialog>`;
