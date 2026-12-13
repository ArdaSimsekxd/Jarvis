export const BUS_STYLE = String.raw`
#busCard { margin:auto; width:min(480px,95vw); max-height:90vh; max-height:90dvh; overflow:auto; overscroll-behavior:contain; padding:18px; color:var(--text); background:var(--bg); border:1px solid var(--sig-line); font-size:14px; color-scheme:dark; }
#busCard::backdrop { background:rgba(0,0,0,.78); }
#busCard .busBar, #busCard form { display:flex; gap:8px; align-items:center; justify-content:space-between; margin-bottom:10px; }
#busCard form input { min-width:0; flex:1; font-size:16px; min-height:44px; padding:8px; border:1px solid var(--line-2); background:var(--cell); color:var(--text); }
#busCard button { padding:6px 10px; letter-spacing:0; text-transform:none; font-size:14px; }
#busCard .busBar button { flex:1; }
#busCard h2 { font:600 20px var(--hud); margin:0 auto 0 0; }
#busCard .busBar h2 + button { flex:none; }
#busCard .busRow { display:flex; justify-content:flex-start; gap:12px; width:100%; padding:12px; margin:6px 0; text-align:left; background:var(--cell); white-space:normal; overflow-wrap:anywhere; }
#busCard .busCode { min-width:50px; color:var(--sig); font:700 20px var(--hud); }
#busCard .busInfo { margin:10px 0; color:var(--text-2); line-height:1.55; }
#busCard .busTimes { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; font-variant-numeric:tabular-nums; }
#busCard .busTimes span { background:var(--cell-2); padding:3px 7px; }
#busCard .busTimes span:first-child { background:var(--sig-dim); color:var(--text); border-left:2px solid var(--sig); }
`;

export const BUS_CARD = String.raw`
  var busLink = /[?&]bus=([^&]*)/.exec(location.search);
  function busBubble(t, html) {
    var match = /^🚌 Durak seç(?: · (.{1,40}))?$/.exec(html);
    if (!match) return;
    var b = el("button","mini wide","Durakları göster");
    b.onclick = function(){ openBus(match[1] || ""); };
    t.appendChild(b);
    if (!drawing) b.onclick();
  }
  function openBus(query) {
    var box = $("busCard");
    if (box.open) return;
    box.textContent = "";
    var seq = 0;
    function add(parent,tag,cls,text) {
      var node = el(tag,cls,text);
      parent.appendChild(node);
      return node;
    }
    function button(parent,label,fn,cls) {
      var b = add(parent,"button",cls,label);
      b.type = "button"; b.onclick = fn;
      return b;
    }
    var head = add(box,"div","busBar");
    add(head,"h2",null,"Kayseri · Otobüs");
    button(head,"Kapat",function(){box.close();});
    var form = add(box,"form"), input = add(form,"input");
    input.type = "search"; input.maxLength = 40;
    input.placeholder = "Durak adı veya numarası";
    input.setAttribute("aria-label",input.placeholder);
    input.value = query;
    add(form,"button","primary","Ara").type="submit";
    form.onsubmit = function(e){
      e.preventDefault();
      var q=input.value.trim();
      browse(q ? {action:"search",query:q} : {action:"saved"});
    };
    var tabs = add(box,"div","busBar");
    button(tabs,"Kayıtlı duraklar",function(){input.value=""; browse({action:"saved"});});
    button(tabs,"Yakınımdakiler",locate);
    var pane = add(box,"div");
    pane.setAttribute("aria-live","polite");
    function note(text){add(pane,"div","busInfo",text);}
    function valid(id){return box.open && box.firstChild===head && id===seq;}
    function reset(){pane.textContent=""; box.scrollTop=0; return ++seq;}
    async function request(body,render,back) {
      var id=reset(), data;
      note("Yükleniyor…");
      try {
        var r=await fetch("/panel/bus",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body)});
        data=r.status===401 ? {error:"Panel oturumunu yenile."} : await r.json();
      } catch(e) {data={error:"Bağlantı kurulamadı."};}
      if (!valid(id)) return;
      pane.textContent="";
      revealPanel(box,true);
      if (data.error) {
        if (back) button(pane,"‹ Geri",back);
        note(data.error);
        button(pane,"Tekrar dene",function(){request(body,render,back);});
        return;
      }
      render(data);
    }
    function locate(){
      var id=reset();
      if (!navigator.geolocation) return note("Konum desteklenmiyor. Durak adıyla arayabilirsin.");
      note("Yakın duraklar için konum alınıyor…");
      navigator.geolocation.getCurrentPosition(function(p){
        if (valid(id)) browse({action:"near",lat:p.coords.latitude,lon:p.coords.longitude});
      },function(){
        if (valid(id)) { reset(); note("Konum alınamadı. Durak adı veya numarasıyla arayabilirsin."); }
      },{timeout:12000,maximumAge:30000,enableHighAccuracy:true});
    }
    function browse(body){
      request(body,function(data){
        var stops=data.stops;
        function list(){
          reset(); revealPanel(box,true);
          if (!stops.length) {
            note(body.action==="saved" ? "Kayıtlı durağın yok. Örneğin AGÜ veya 7548 yazarak ara." :
              body.action==="near" ? "Yakında bilinen durak yok. Tabeladaki numarayı ara." : "Durak bulunamadı. Başka bir ad veya numara dene.");
            return;
          }
          note(({saved:"Kayıtlı duraklar",near:"Yakındaki bilinen duraklar",search:"Arama sonuçları"})[body.action]+" · Bir durak seç");
          stops.forEach(function(s){
            var row=button(pane,"",function(){arrivals(s,list);},"busRow");
            add(row,"strong","busCode",s.id);
            add(row,"span",null,stopLabel(s)+(s.meters!=null?" · "+s.meters+" m":""));
          });
        }
        list();
      });
    }
    function stopLabel(s){return [s.label,s.name!==s.label && s.name].filter(Boolean).join(" · ") || "Durak";}
    function arrivals(stop,back){
      function reload(){arrivals(stop,back);}
      request({action:"arrivals",id:stop.id},function(data){
        var bar=add(pane,"div","busBar");
        button(bar,"‹ Duraklar",back);
        button(bar,"Yenile",reload);
        add(pane,"strong",null,stop.id+" · "+stopLabel(stop));
        note(data.updated+" itibarıyla tahmini varışlar · 30 sn önbellek");
        if (!data.lines.length) note("Bu durakta şu an yaklaşan otobüs görünmüyor.");
        else note("Bugünkü kalkış tarifesi için hat seç.");
        data.lines.forEach(function(line){
          var row=button(pane,"",function(){schedule(line,reload);},"busRow");
          add(row,"strong","busCode",line.code);
          var info=add(row,"span");
          add(info,"span",null,line.name);
          var times=add(info,"span","busTimes");
          line.times.forEach(function(t){add(times,"span",null,t.min===0?"Geliyor":t.min+" dk · "+t.time);});
        });
        var lookup=add(pane,"form"), code=add(lookup,"input");
        code.placeholder="Hat no. (ör. 250)"; code.maxLength=5;
        code.setAttribute("aria-label","Hat numarası");
        add(lookup,"button",null,"Tarife").type="submit";
        lookup.onsubmit=function(e){
          e.preventDefault();
          if (code.value.trim()) schedule({code:code.value.trim()},reload);
        };
      },back);
    }
    function schedule(line,back){
      request({action:"schedule",code:line.code},function(data){
        button(pane,"‹ Yaklaşan otobüsler",back);
        note(line.code+" · Bugün ("+data.day+") · Türkiye saati");
        add(pane,"strong",null,"Hat uçlarından kalkış saatleri");
        note("Seçtiğin durağa varış saati farklıdır.");
        if (!data.runs.length) note("Bugün tarifeli sefer yok.");
        data.runs.forEach(function(run,i){
          var next=run.find(function(t){return t>=data.now;});
          note((i+1)+". yön · "+(next?"Sıradaki kalkış "+next:"Bugün kalkış kalmadı"));
          add(pane,"div",null,run.join("  "));
        });
      },back);
    }
    box.showModal();
    revealPanel(box);
    browse(query ? {action:"search",query:query} : {action:"saved"});
  }
`;
