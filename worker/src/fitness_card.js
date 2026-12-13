// Panelin kendi renkleri, yazı tipleri ve DOM yardımcıları kullanılır.
export const FITNESS_STYLE = String.raw`
#fitnessCard { margin:auto; padding:18px; width:min(470px,95vw); max-height:90vh; max-height:90dvh; overflow:auto; overscroll-behavior:contain; background:#110d0f; color:var(--text); border:1px solid var(--sig-line); color-scheme:dark; font-size:14px; }
#fitnessCard::backdrop { background:rgba(0,0,0,.78); }
#fitnessCard .fitHead { display:flex; align-items:center; justify-content:space-between; font-size:19px; margin-bottom:10px; }
#fitnessCard .fitGrid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:5px; }
#fitnessCard button { padding:5px; font-size:14px; letter-spacing:0; text-transform:none; white-space:normal; }
#fitnessCard button[aria-pressed=true] { background:var(--sig-dim); border-color:var(--sig); color:#fff; }
#fitnessCard .fitDays { display:flex; overflow-x:auto; gap:6px; margin:10px 0; scroll-snap-type:x proximity; }
#fitnessCard .fitDays button { flex:0 0 82px; white-space:pre-line; scroll-snap-align:start; }
#fitnessCard .fitRow { width:100%; margin-top:6px; }
#fitnessCard .fitNote { margin:12px 0 7px; color:var(--text-2); line-height:1.45; }
#fitnessCard .fitSummary { border-top:1px solid var(--sig-line); margin-top:12px; padding-top:4px; }
#fitnessCard input { width:118px; min-height:42px; font-size:16px; margin-right:6px; }
`;

export const FITNESS_CARD = String.raw`
  var fitnessLink = /[?&]fitness=(book|cancel|move)(?:&day=([0-6]))?/.exec(location.search);
  var fitnessModes = {book:"Randevu al", move:"Saati değiştir", cancel:"İptal et"};
  var fitnessWeek = ["Pazar","Pazartesi","Salı","Çarşamba","Perşembe","Cuma","Cumartesi"];
  function fitnessBubble(t, html) {
    var parts = String(html).split(" · ");
    if (parts[0] !== "🏋️ Fitness") return;
    var mode = Object.keys(fitnessModes).find(function(m){ return fitnessModes[m] === parts[1]; });
    if (!mode) return;
    var b = el("button","mini wide","Randevu kartını aç");
    b.onclick = function(){ openFitness(mode,fitnessWeek.indexOf(parts[2])); };
    t.appendChild(b);
    if (!drawing) b.onclick();
  }

  async function openFitness(mode, day) {
    var box = $("fitnessCard");
    if (box.open) return;
    var busy = false, data, picks = [], index = -1, date, focusDay = day;
    var times = ["08:30","10:00","11:30","13:00","14:30","16:00","17:30","19:00","20:30"];
    function add(parent,tag,cls,text) {
      var node = el(tag,cls,text);
      parent.appendChild(node);
      return node;
    }
    function btn(parent,label,click,selected,cls) {
      var b = add(parent,"button",cls,label);
      b.type = "button";
      b.onclick = click;
      if (selected != null) b.setAttribute("aria-pressed",String(selected));
      return b;
    }
    function head(title) {
      box.textContent = "";
      var row = add(box,"div","fitHead");
      add(row,"strong",null,title);
      btn(row,"Kapat",function(){ box.close(); }).disabled = busy;
    }
    function note(text) { return add(box,"div","fitNote",text); }
    async function request(body) {
      var r = await fetch("/panel/fitness", {method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body)});
      if (r.status === 401) return {error:"Panel oturumunu yenile."};
      return r.json();
    }
    function done(result) {
      revealPanel(box,true);
      busy = false;
      head("Fitness");
      if (result.error) note(result.error);
      else result.lines.forEach(note);
      btn(box,"Güncel listeyi aç",function(){ box.close(); openFitness(mode,day); },null,"fitRow");
    }
    async function confirm() {
      if (busy || !picks.length) return;
      busy = true;
      head("Fitness");
      note("Siteye gönderiyorum. Sonuçları kontrol ediyorum…");
      var result;
      try { result = await request({action:"confirm",token:data.token,mode:mode,picks:picks}); }
      catch(e) { result = {error:"Yanıt alınamadı. Tekrar denemeden önce siteyi kontrol et."}; }
      done(result);
      var text = result.error || result.lines.join("\n");
      bubble("bot",text);
      remember("bot",text);
      load();
    }
    function selectDate() {
      var first = data.days.find(function(d){ return (focusDay < 0 || d.day === focusDay) && Date.parse(d.date+"T22:29:00+03:00") > data.now; });
      date = (first || data.days[0]).date;
    }
    function draw() {
      head("Fitness");
      var tabs = add(box,"div","fitGrid");
      Object.keys(fitnessModes).forEach(function(m){
        btn(tabs,fitnessModes[m],function(){
          if (m === mode) return;
          mode = m; picks = []; index = -1; focusDay = -1; selectDate(); draw(); revealPanel(box,true);
        },m === mode);
      });
      var book = mode === "book", move = mode === "move", rows = data.bookings;
      var left = Math.max(0,3-rows.length);
      if (book) {
        note(rows.length+" mevcut · "+picks.length+" seçili · "+(left-picks.length)+" hak kaldı");
        rows.forEach(function(r){ note(r.label); });
        if (!left) { note("Üç hakkın dolu. Mevcut seanslarını değiştirebilir veya iptal edebilirsin."); return; }
        note("Gün seç · Diğer günler için yana kaydır");
        var days = add(box,"div","fitDays"), current;
        data.days.forEach(function(d){
          var b = btn(days,d.label.replace(" ","\n")+(picks.some(function(p){return p.date === d.date;})?" ✓":""),function(){date=d.date;draw();revealPanel(box,true);},date===d.date);
          if (date === d.date) current = b;
        });
        days.scrollLeft = current.offsetLeft - days.offsetLeft - days.clientWidth/3;
      } else {
        note(move ? "Saatini değiştireceğin seansı seç." : "İptal edeceğin seansları seç. En fazla 3 seçim yapabilirsin.");
        var shown = 0;
        rows.forEach(function(r,i){
          if (focusDay >= 0 && !r.label.startsWith(fitnessWeek[focusDay]+" ")) return;
          shown++;
          var selected = move ? index===i : picks.some(function(p){return p.index===i;});
          btn(box,(selected?"✓ ":"")+r.label,function(){
            if (move) { index=i; date=r.date; picks=[]; }
            else if (selected) picks=picks.filter(function(p){return p.index!==i;});
            else picks.push({index:i});
            draw(); if (move) revealPanel(box,true);
          },selected,"fitRow").disabled = !move && !selected && picks.length>=3;
        });
        if (!shown) note(focusDay>=0 ? fitnessWeek[focusDay]+" için randevu bulunamadı." : "Yaklaşan randevun yok.");
        if (focusDay>=0) btn(box,"Tüm günleri göster",function(){focusDay=-1;draw();revealPanel(box,true);},null,"fitRow");
        if (!shown || (move && index<0)) return;
      }
      var minutes = book ? 90 : move ? rows[index].minutes : 0;
      function range(t) {
        var end = Number(t.slice(0,2))*60+Number(t.slice(3))+minutes;
        return t+"–"+String(Math.floor(end/60)).padStart(2,"0")+":"+String(end%60).padStart(2,"0");
      }
      var chosen = picks.find(function(p){return p.date===date;});
      function valid(t) {
        var start = Date.parse(date+"T"+t+":00+03:00");
        return start>data.now && start<=data.until && start+minutes*60000<Date.parse(date+"T00:00:00+03:00")+86400000 && (book || t!==rows[index].time);
      }
      function choose(t) {
        if (!valid(t)) return;
        picks = picks.filter(function(p){return p.date!==date;});
        picks.push(book ? {date:date,time:t} : {date:date,time:t,index:index});
        draw();
      }
      if (book && rows.some(function(r){return r.date===date;})) note("Bu gün için zaten randevun var.");
      else if (book && !chosen && picks.length>=left) note("Başka bir gün seçmek için bir seçimi kaldır.");
      else if (book || move) {
        note("Önerilen başlangıç saatleri · "+minutes+" dk · Kontenjanı site onaylar.");
        var grid = add(box,"div","fitGrid");
        times.forEach(function(t){
          btn(grid,t,function(){choose(t);},!!chosen && chosen.time===t).disabled=!valid(t);
        });
        var custom = add(box,"div","fitRow"), input = add(custom,"input");
        input.type="time"; input.setAttribute("aria-label","Farklı başlangıç saati");
        var use = btn(custom,"Saati seç",function(){choose(input.value);});
        use.disabled=true;
        input.oninput=function(){use.disabled=!valid(input.value);};
      }
      var summary = add(box,"div","fitSummary");
      picks.forEach(function(p){
        var label = book ? data.days.find(function(d){return d.date===p.date;}).label+" "+range(p.time) : rows[p.index].label+(move?" → "+range(p.time):"");
        btn(summary,label+"  ×",function(){picks=picks.filter(function(x){return x!==p;});draw();},null,"fitRow").setAttribute("aria-label",label+" seçimini kaldır");
      });
      var action = book ? picks.length+" randevu al" : move ? "Değişikliği onayla" : picks.length+" randevuyu iptal et";
      btn(summary,picks.length?action:"Seçim bekleniyor",confirm,null,"primary fitRow").disabled=!picks.length;
    }
    box.oncancel=function(e){ if (busy) e.preventDefault(); };
    head("Fitness"); note("Sitedeki randevularını kontrol ediyorum…");
    box.showModal();
    revealPanel(box);
    var loading = box.firstChild;
    try { data = await request({action:"open"}); }
    catch(e) { data = {error:"Randevular yüklenemedi."}; }
    if (!box.open || box.firstChild!==loading) return;
    if (data.error) return done(data);
    selectDate(); draw(); revealPanel(box,true);
  }
`;
