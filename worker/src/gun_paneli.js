export const GUN_STYLE = String.raw`
#agendaBell { position:relative; }
#agendaBadge { position:absolute; top:0; right:0; min-width:17px; padding:1px 4px; font:700 12px var(--hud); color:var(--bg); background:var(--sig); border-radius:12px; }
#agendaBadge:empty { display:none; }
#agendaBell.unread::before { content:""; position:absolute; width:8px; height:8px; border-radius:50%; background:var(--sig); left:3px; top:5px; }
#dayPanel .noticeBody { white-space:pre-wrap; overflow-wrap:anywhere; margin-top:8px; }
#dayPanel .noticeBody a { padding:0; text-decoration:underline; }
#dayPanel summary { cursor:pointer; }
#dayBrief { margin:9px auto 0; width:min(100%,410px); display:flex; padding:7px 12px; gap:12px; min-height:42px; background:var(--cell); border:1px solid var(--line-2); text-transform:none; letter-spacing:0; justify-content:space-between; }
#dayBrief b { color:var(--sig); font:600 14px var(--hud); white-space:nowrap; }
#dayBrief span { font:400 13px var(--sans); overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
body[data-side] #dayBrief { visibility:hidden; }
#dayPanel { width:min(680px,96vw); max-height:90vh; max-height:90dvh; margin:auto; padding:0; border:1px solid var(--sig-line); background:var(--bg); color:var(--text); color-scheme:dark; overflow:auto; overscroll-behavior:contain; font:400 15px/1.45 var(--sans); }
#dayPanel::backdrop { background:rgba(0,0,0,.8); }
#dayPanel button, #dayPanel a { min-height:40px; padding:6px 11px; letter-spacing:.02em; font:600 15px var(--hud); text-transform:none; }
#dayPanel .dpTop { position:sticky; top:0; z-index:1; background:var(--bg); padding:12px 16px 0; border-bottom:1px solid var(--line-2); }
#dayPanel .dpBar { display:flex; align-items:center; flex-wrap:wrap; gap:6px; }
#dayPanel .dpBar > strong { min-width:0; flex:1; font:600 20px var(--hud); overflow-wrap:anywhere; }
#dayPanel .dpTabs { display:flex; margin-top:8px; }
#dayPanel .dpTabs button { flex:1; padding:4px; background:none; border-color:transparent; color:var(--text-2); }
#dayPanel button[aria-pressed=true] { color:var(--sig); border-color:var(--sig-line); background:var(--sig-dim); }
#dayPanel .dpTabs button[aria-pressed=true] { border-color:transparent transparent var(--sig); }
#dayPanel .dpBody { padding:16px; }
#dayPanel .dpRow { --accent:var(--text-3); padding:10px 12px; margin:8px 0; border-left:2px solid var(--accent); background:var(--cell); overflow-wrap:anywhere; }
#dayPanel .urgent { --accent:var(--sig); }
#dayPanel .soon { --accent:#ffb062; }
#dayPanel .tip { --accent:#7abaff; }
#dayPanel .done { --accent:#75d7ad; }
#dayPanel .dpMeta { font:600 14px/1.45 var(--hud); color:var(--accent,var(--text-2)); letter-spacing:.03em; }
#dayPanel .dpRow .dpBar { margin-top:8px; }
#dayPanel .dpLine { display:grid; grid-template-columns:68px minmax(0,1fr); gap:6px; }
#dayPanel time { padding-top:18px; font:600 18px var(--hud); font-variant-numeric:tabular-nums; }
#dayPanel time small { display:block; color:var(--text-2); }
#dayPanel .dpWeek { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:4px; margin-bottom:16px; }
#dayPanel .dpWeek button { display:flex; flex-direction:column; padding:6px 0; gap:2px; font-size:13px; }
#dayPanel .dpWeek b { font-size:21px; }
#dayPanel .dpWeek small { color:var(--text-2); font-size:12px; }
#dayPanel .dpNote { color:var(--text-2); font-size:13px; margin:10px 0; }
#dayPanel .dpGap { width:100%; border:1px dashed var(--line-2); color:var(--text-2); background:transparent; }
#dayPanel .dpForm { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
#dayPanel .dpForm label { min-width:0; color:var(--text-2); }
#dayPanel .dpFull { grid-column:1/-1; }
#dayPanel input { display:block; width:100%; min-width:0; margin-top:5px; padding:10px; background:var(--cell); color:var(--text); border:1px solid var(--line-2); font-size:16px; }
#dayPanel > .dpNote { padding:0 16px; }
#dayPanel .dpError { color:var(--red); margin-top:8px; }
#dayPanel progress { width:100%; accent-color:var(--sig); height:7px; }
@media(max-width:410px) { .quickActions .mini { padding:0 5px; letter-spacing:.08em; } #dayPanel .dpBody { padding:12px; } }
@media(min-width:1100px) {
  /* Kaydırma kutusu Jarvis'in taşan ışığını ve halkalarını düz bir çizgiyle keserdi; kart kendi içinde kayar */
  .hero { max-height:100%; min-height:0; }
  @media(max-height:640px) { .hero { overflow-y:auto; } }   /* Jarvis en küçük boyda bile sığmıyorsa tuşlar kaybolmasın */
  .hero #welcomeCard { max-height:12vh; }
  .quickActions { gap:6px; }
  .quickActions .mini { padding-inline:8px; letter-spacing:.08em; }
}
`;

export const GUN_SCRIPT = String.raw`
  var dayUI = (function(){
    var DAY=86400000, MIN=60000, box=$("dayPanel"), data, state, rows=[], base, now, page="today", day=0;
    var saved=false, busy=false, editing=false, area, status, epoch=0, lastAlarm="", currentRev=0;
    var seen=0;
    try {seen=Number(localStorage.getItem("jarvis-notice-seen")) || 0;} catch(e){}
    var kinds={lesson:"Ders",plan:"Plan",date:"Takvim",fitness:"Randevu",due:"Teslim",reminder:"Hatırlatma"};
    var titles={today:"Günüm",week:"Hafta",summary:"Özet",alerts:"Bildirimler"};
    function clock(t){return fTime.format(new Date(t));}
    function dayKey(t){return new Date(t+180*MIN).toISOString().slice(0,10);}
    function dayStart(t){return Date.parse(dayKey(t)+"T00:00:00+03:00");}
    function dateText(t){return fDay.format(new Date(t));}
    function add(root,tag,cls,text){
      var node=el(tag,cls,text); root.appendChild(node); return node;
    }
    function button(root,title,fn,cls){
      var b=add(root,"button",cls,title); b.type="button";
      b.onclick=function(){if(!busy) fn();}; return b;
    }
    function note(text){return add(area,"p","dpNote",text);}
    function bar(title){
      var b=add(area,"div","dpBar"); add(b,"strong",null,title); return b;
    }
    function card(root,style,meta,title){
      var row=add(root,"div","dpRow "+style);
      add(row,"div","dpMeta",meta); add(row,"div",null,title);
      return row;
    }
    function items(i){return rows.filter(function(x){return x.at>=base+i*DAY && x.at<base+(i+1)*DAY;});}
    function pendingRow(x){return !x.done && !x.allDay && (x.end || x.at)>now;}
    function urgent(x){return x.kind==="due" && !x.done && x.at<=now+DAY;}
    function soon(x){return pendingRow(x) && x.kind!=="due" && x.at<=now+60*MIN;}
    function evening(){return now>=base+18*60*MIN || now<base+5*60*MIN;}
    function refresh(d) {
      if(!d || !Number.isFinite(d.now)) return;
      var updated=d.noticeAt && d.noticeAt>seen && d.noticeAt!==(data && data.noticeAt);
      data=d;
      now=d.now;
      base=dayStart(now);
      if (!state || !d.planner || d.planner.rev>=state.rev) state=d.planner;
      var marks=new Set(state ? state.marks.map(function(m){return m.id;}) : []);
      rows=(d.week || []).map(function(x){return Object.assign({},x,{done:marks.has(x.id)});})
        .concat(state ? state.items : []).sort(function(a,b){return a.at-b.at;});
      rows.forEach(function(x){
        x.conflict=!!x.end && !x.done && rows.some(function(y){return x!==y && !y.done && y.end && x.at<y.end && y.at<x.end;});
      });
      var today=items(0), next=today.find(pendingRow), count=today.filter(function(x){return x.done;}).length;
      $("briefTitle").textContent=evening()?"Akşam özeti":now<base+12*60*MIN?"Sabah özeti":"Günün özeti";
      $("briefText").textContent=evening()?count+" tamamlandı · "+(today.length-count)+" işaretlenmedi":
        next ? clock(next.at)+" · "+next.title : today.length ? today.length+" kayıt · "+count+" tamamlandı" : "Planını oluştur";
      var alarms=rows.filter(urgent), total=alarms.length+rows.filter(soon).length;
      $("agendaBadge").textContent=total ? String(total) : "";
      $("agendaBell").classList.toggle("unread",d.noticeAt>seen);
      $("agendaBell").setAttribute("aria-label","Bildirim merkezi · "+total+" öncelikli kayıt");
      var token=alarms.map(function(x){return x.id;}).join("|");
      if(token && lastAlarm!==token) core.signal("alert");
      lastAlarm=token;
      if(box.open===true && !editing && !busy && (page!=="alerts" || updated)) draw(null);
    }
    function open(view){
      if(!data) return;
      page=view; day=0; editing=false;
      var switching=box.open;
      if(!switching) box.showModal();
      draw(switching);
    }
    function draw(quick=true){
      if(quick!==null) revealPanel(box,quick);
      epoch++; editing=false; currentRev=state && state.rev;
      box.textContent=""; box.scrollTop=0;
      var head=add(box,"div","dpTop"), line=add(head,"div","dpBar");
      add(line,"strong",null,fDate.format(new Date(base)));
      button(line,"Kapat",function(){box.close();});
      var tabs=add(head,"div","dpTabs");
      Object.keys(titles).forEach(function(k){
        button(tabs,titles[k],function(){open(k);}).setAttribute("aria-pressed",String(page===k));
      });
      status=add(head,"div","dpError"); status.setAttribute("role","status");
      area=add(box,"div","dpBody");
      if(page==="alerts") alerts();
      else if(page==="summary") summary(evening());
      else timeline();
      if(!data.canvas) add(box,"div","dpNote","Canvas verileri eksik olabilir.");
      if(!state) add(box,"div","dpNote","Kişisel planlara şu anda erişilemiyor.");
    }
    function detail(x){
      return kinds[x.kind]+(x.detail?" · "+x.detail:"");
    }
    function actions(row,x){
      var a=add(row,"div","dpBar");
      if(state){
        button(a,x.done?"Geri al":x.kind==="plan"?"Tamamla":"Bitti işaretle",function(){
          save({action:x.kind==="plan"?"toggle":"mark",id:x.id,at:x.at});
        });
        if(x.kind==="plan"){
          button(a,"Düzenle",function(){editor(x,x.at);});
          if(!x.done) button(a,"Ertele",function(){editor(x,Math.max(x.at,Math.ceil(now/MIN)*MIN)+30*MIN);});
        }
      }
      if(x.kind==="fitness") button(a,"Randevular",function(){box.close();openFitness("move",new Date(x.at+180*MIN).getUTCDay());});
      if(x.kind==="due" && x.url && /^https:\/\//.test(x.url)){
        var link=add(a,"a",null,"Canvas’ta aç ↗"); link.href=x.url;link.target="_blank";link.rel="noopener noreferrer";
      }
    }
    function timeline(){
      if(page==="week"){
        var grid=add(area,"div","dpWeek");
        for(let i=0;i<7;i++){
          var t=base+i*DAY, list=items(i);
          var b=button(grid,"",function(){day=i;draw();});
          b.setAttribute("aria-pressed",String(day===i));
          b.setAttribute("aria-label",dateText(t)+" · "+list.length+" kayıt");
          add(b,"span",null,i===0?"Bugün":["Paz","Pzt","Sal","Çar","Per","Cum","Cmt"][new Date(t+180*MIN).getUTCDay()]);
          add(b,"b",null,dayKey(t).slice(-2));
          add(b,"small",null,list.length ? list.length+" kayıt":"—");
        }
      }
      var start=base+day*DAY, entries=items(day), next=entries.find(pendingRow);
      var top=bar(page==="week"?dateText(start):"Günüm");
      if(state) button(top,"+ Plan ekle",function(){editor(null,Math.min(start+DAY-30*MIN,Math.max(start+9*60*MIN,Math.ceil(now/(15*MIN))*15*MIN)));},"primary");
      if(!entries.length) note("Bu gün için kayıt görünmüyor.");
      function show(x){
        var active=!x.done && x.at<=now && x.end>now;
        var label=x.done?"Tamamlandı":x.allDay?"Gün boyu":active?"Şimdi":x===next?"Sıradaki":x.at<now?"Saati geçti":"Bekliyor";
        var wrap=add(area,"div","dpLine"), time=add(wrap,"time",null,x.allDay?"Tüm gün":clock(x.at));
        if(x.end) add(time,"small",null,clock(x.end));
        var r=card(wrap,x.done?"done":x.conflict||urgent(x)?"urgent":active||x===next?"soon":"",detail(x)+" · "+label+(x.conflict?" · Çakışma":""),x.title);
        actions(r,x);
      }
      var cursor=Math.max(start+8*60*MIN,Math.ceil(now/(15*MIN))*15*MIN), limit=start+22*60*MIN;
      function gap(to){
        var from=cursor, until=Math.min(to,limit);
        if(!state || page!=="week" || until-from<15*MIN) return;
        button(area,"+ "+clock(from)+" – "+clock(until)+" boş",function(){editor(null,from,"",Math.min(until-from,60*MIN));},"dpGap");
      }
      entries.forEach(function(x){
        if(!x.allDay && !x.done){gap(x.at); cursor=Math.max(cursor,x.end || x.at+MIN);}
        show(x);
      });
      gap(limit);
      if(!day) {
        var unfinished=rows.filter(function(x){return x.kind==="plan" && x.at<base && !x.done;});
        if(unfinished.length) bar("Önceki günlerden kalanlar");
        unfinished.forEach(function(x){
          var row=card(area,"soon",dateText(x.at)+" · "+clock(x.at),x.title);
          button(row,"Bugüne taşı",function(){editor(x,base+(x.at-dayStart(x.at)));});
          button(row,"Tamamla",function(){save({action:"toggle",id:x.id});});
        });
      }
      note("Bitti işareti yalnız Jarvis’te görünür. Ders, teslim, randevu ve hatırlatma kayıtlarını değiştirmez.");
    }
    function editor(x,at,title,duration){
      revealPanel(box,true);
      editing=true;
      var length=duration || (x ? x.end-x.at : 30*MIN);
      area.textContent=""; status.textContent=""; box.scrollTop=0;
      bar(x?"Planı düzenle":"Yeni kişisel plan");
      note("Türkiye saati · Bu kayıt yalnızca panel takvimine eklenir.");
      var form=add(area,"form","dpForm");
      function field(label,type,value,cls){
        var n=add(add(form,"label",cls,label),"input");
        n.type=type; n.required=true; n.value=value; return n;
      }
      var name=field("Başlık","text",x?x.title:title||"","dpFull"); name.maxLength=120;
      var date=field("Gün","date",dayKey(at),"dpFull"); date.min=dayKey(base); date.max=dayKey(base+6*DAY);
      var from=field("Başlangıç","time",clock(at)), to=field("Bitiş","time",clock(at+length));
      var warn=add(form,"div","dpNote dpFull");
      function values(){
        var start=Date.parse(date.value+"T"+from.value+":00+03:00");
        var end=Date.parse(date.value+"T"+to.value+":00+03:00")+(to.value==="00:00"?DAY:0);
        var conflicts=rows.filter(function(y){return (!x || x.id!==y.id) && !y.done && y.end && start<y.end && y.at<end;});
        warn.textContent=!(start<end)?"Bitişi başlangıçtan sonraya ayarla.":conflicts.length?"Çakışıyor · "+conflicts.map(function(y){return y.title;}).join(", "):"";
        return {action:"save",id:x?x.id:null,title:name.value.trim(),at:start,end:end};
      }
      form.oninput=values; values();
      var buttons=add(form,"div","dpBar dpFull");
      add(buttons,"button","primary","Kaydet").type="submit";
      button(buttons,"Vazgeç",draw);
      if(x) button(buttons,"Sil",function(){if(window.confirm("Bu kişisel plan silinsin mi?")) save({action:"delete",id:x.id});});
      form.onsubmit=function(e){
        e.preventDefault(); var v=values();
        if(!v.title || !(v.at<v.end)) {status.textContent="Başlığı ve saatleri kontrol et.";return;}
        save(v);
      };
      name.focus();
    }
    async function save(body){
      if(busy || !state) return;
      busy=true; status.style.color=""; status.textContent="Kaydediliyor…";
      try {
        var r=await fetch("/panel/plans",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(Object.assign({rev:currentRev},body))});
        var result=await r.json();
        if(!r.ok || !result.planner){
          status.textContent=result.error || "Kaydedilemedi.";
          if(result.conflict) {button(status,"Yenile",function(){editing=false;load();open("today");});load();}
          return;
        }
        data.planner=result.planner;
        refresh(data);
        if(body.action==="save"){day=Math.max(0,Math.min(6,Math.floor((body.at-base)/DAY)));page=day?"week":"today";}
        draw();
        saved=true;
        status.textContent=body.action==="delete"?"Plan silindi.":"Kaydedildi.";
        status.style.color="var(--text-2)";
      } catch(e){status.textContent="Yanıt alınamadı. Tekrar denemeden önce paneli yenile.";}
      finally {busy=false;}
    }
    function suggestion(){
      var task=(data.aklimda || [])[0];
      var next=items(0).find(pendingRow);
      var start=Math.max(base+8*60*MIN,Math.ceil(now/(15*MIN))*15*MIN);
      var end=base+22*60*MIN;
      for(var x of items(0)){
        if(x.done || x.allDay || (x.end || x.at)<start) continue;
        if(x.at-start>=30*MIN) break;
        start=Math.max(start,x.end || x.at+MIN);
      }
      if(state && task && start+30*MIN<=end){
        var row=card(area,"tip","Jarvis önerisi · "+clock(start)+" – "+clock(start+30*MIN),task.text);
        button(row,"Planla",function(){editor(null,start,task.text.slice(0,120));});
      } else if(next){
        var r=card(area,"tip","Jarvis önerisi",next.at<=now?"Devam eden etkinliğine odaklan.":"Sıradaki etkinliğin için hazırlık yap. "+clock(next.at)+" · "+next.title);
        button(r,"Günümü aç",function(){open("today");});
      } else {
        var free=card(area,"tip","Jarvis önerisi","Yarının ilk önceliğini belirle.");
        button(free,"Yarını aç",function(){page="week";day=1;draw();});
      }
    }
    function summary(pm){
      area.textContent="";
      var tabs=add(area,"div","dpBar");
      [false,true].forEach(function(v){
        button(tabs,v?"Akşam":"Sabah",function(){summary(v);revealPanel(box,true);}).setAttribute("aria-pressed",String(v===pm));
      });
      var today=items(0), done=today.filter(function(x){return x.done;}), remaining=today.filter(function(x){return !x.done;});
      note(pm?"Günün kapanışı":"Güne başlangıç");
      bar(pm?done.length+" / "+today.length+" tamamlandı":today.length+" kayıt · "+today.filter(function(x){return x.kind==="due";}).length+" teslim");
      if(today.length){
        var progress=add(area,"progress"); progress.max=today.length; progress.value=done.length; progress.setAttribute("aria-label","Tamamlanan kayıtlar");
      }
      function mini(x){
        var row=card(area,x.done?"done":x.conflict||urgent(x)?"urgent":"", (x.allDay?"Tüm gün":clock(x.at))+" · "+detail(x)+(x.conflict?" · Çakışma":""),x.title);
        if(pm && x.at<base+DAY && !x.done && x.kind==="plan" && state) button(row,"Yarına taşı",function(){editor(x,x.at+DAY);});
      }
      if(pm){
        if(done.length){note("Tamamladıkların");done.forEach(mini);}
        note(remaining.length?"Henüz işaretlenmeyenler":"Açık kayıt görünmüyor.");
        remaining.forEach(mini);
        var tomorrow=items(1).filter(function(x){return !x.done;});
        var t=bar("Yarın · "+tomorrow.length+" kayıt");
        button(t,"Takvime bak",function(){page="week";day=1;draw();});
        tomorrow.slice(0,3).forEach(mini);
      } else {
        suggestion();
        note("Bugünün programı");today.forEach(mini);
      }
      button(area,"Günümü aç",function(){open("today");},"dpGap");
    }
    var NOTICE_GO={"s-notlar":"Notlar'a git","s-odev":"Ödevlere git","s-mail":"Maile git","s-hatir":"Hatırlatmalara git","s-yemek":"Yemekhaneye git"};
    async function notices(view) {
      var head=bar("Jarvis bildirimleri");
      button(head,"Yenile",draw);
      var testButton=button(head,"Bildirim testi",function(){ $("notify").click(); });
      testButton.id="pushTestButton";
      testButton.disabled=$("notify").disabled;
      var report=add(area,"div","dpNote",$("notify").pushReport ||
        (typeof liveNoticesEnabled==="function" && liveNoticesEnabled() ? "Bildirimler için Jarvis sekmesini açık ve bağlı tut." : ""));
      report.id="pushReport";
      report.setAttribute("role","status");
      report.hidden=!report.textContent;
      var list=add(area,"div"), loading=add(list,"div","dpNote","Bildirimler yükleniyor…");
      try {
        var r=await fetch("/panel/notices",{headers:{Authorization:"Bearer "+key},cache:"no-store"});
        var result=await r.json();
        if(view!==epoch || editing || !box.open) return;
        if(!r.ok || !Array.isArray(result.items)) throw Error();
        var items=result.items.slice().reverse();
        loading.textContent=items.length?"Son "+items.length+" mesaj":"Henüz bildirim yok.";
        function show(start){
          items.slice(start,start+5).forEach(function(x,i){
            var row=add(list,"details","dpRow "+(x.at>seen?"tip":""));
            var summary=add(row,"summary");
            add(summary,"span","dpMeta",dateText(x.at)+" "+clock(x.at)+(x.at>seen?" · Yeni":""));
            var body=add(row,"div","noticeBody");
            body.appendChild(rich(x.t));
            add(summary,"div",null,body.textContent.split("\n")[0].slice(0,100));
            if(x.s && NOTICE_GO[x.s]) button(row,NOTICE_GO[x.s],function(){openNotice(x.s);});
            row.open=start===0 && i===0;
          });
          if(items.length>start+5){
            var more=button(list,"Daha eski bildirimler",function(){more.remove();show(start+5);},"dpGap");
          }
        }
        show(0);
        if(items.length){
          seen=Math.max(seen,items[0].at);
          $("agendaBell").classList.remove("unread");
          try{localStorage.setItem("jarvis-notice-seen",String(seen));}catch(e){}
        }
      } catch(e){loading.textContent="Bildirimler alınamadı. Tekrar dene.";}
    }
    async function alerts(){
      var view=epoch;
      notices(view);
      var due=rows.filter(urgent), upcoming=rows.filter(soon);
      function entry(x){
        var row=card(area,x.kind==="due"?"urgent":"soon",detail(x)+(x.kind==="due" && x.at<now?" · Gecikti":"")+" · "+dateText(x.at)+" "+clock(x.at),x.title);
        actions(row,x);
      }
      bar("Öncelikli teslimler");
      if(!due.length) note("Önümüzdeki 24 saat için teslim görünmüyor.");
      due.forEach(entry);
      bar("Şimdi ve önümüzdeki saat");
      if(!upcoming.length) note("Yaklaşan etkinlik görünmüyor.");
      upcoming.forEach(entry);
      suggestion();
      var recent=bar("Son 24 saat");
      button(recent,"Yenile",draw);
      var loading=note("İşlemler yükleniyor…");
      try {
        var response=await fetch("/panel/activity",{headers:{Authorization:"Bearer "+key},cache:"no-store"});
        var result=await response.json();
        if(epoch!==view || !box.open || editing) return;
        if(!response.ok || !Array.isArray(result.events)) throw Error();
        loading.textContent=result.events.length?"İşlem geçmişi · En fazla bir dakika gecikebilir.":"Kayıtlı işlem yok.";
        result.events.forEach(function(x){
          var row=card(area,x.ok?"done":x.problem?"urgent":"soon",dateText(x.at)+" "+clock(x.at)+" · "+x.result,x.title+(x.slot?" · "+dateText(x.slot)+" "+clock(x.slot):""));
          if(x.slot) button(row,"Randevular",function(){box.close();openFitness("book",-1);});
        });
      } catch(e){loading.textContent="İşlemler alınamadı. Yeniden dene.";}
    }
    box.onclose=function(){if(saved) core.signal("ok");saved=false;};
    box.oncancel=function(e){if(busy)e.preventDefault();};
    $("agendaBell").onclick=function(){open("alerts");};
    $("dayNow").onclick=function(){open("today");};
    $("weekNow").onclick=function(){open("week");};
    $("dayBrief").onclick=function(){open("summary");};
    return {refresh:refresh};
  })();
`;
