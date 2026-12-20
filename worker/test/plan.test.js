import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { changePlans,readPlans,weekEvents } from "../src/plan.js";
import { trToMs,parseSchedule } from "../src/logic.js";
import { GUN_SCRIPT } from "../src/gun_paneli.js";
import { PANEL_KEY,handlePanel } from "../src/panel.js";

const at = trToMs(2026,12,13,10), H=3600000, D=24*H;
const create = {rev:0,action:"save",title:"Tez çalışması",at,end:at+H};
function mock() {
  const db=new Map();
  const storage={get:k=>structuredClone(db.get(k)),put:(k,v)=>db.set(k,structuredClone(v)),transaction:fn=>fn(storage)};
  const ctx={now:at,kv:{get:async k=>k===PANEL_KEY?"test":null,list:async()=>({keys:[{metadata:{at,rows:[["auto","ok",at],["rule","failed"],["bad","unknown"]]}}]})},
    pc:{call:async (op,body)=>{assert.equal(op,"plans");return changePlans(storage,body,at);}}};
  const request=(body,key="test")=>handlePanel(new Request("https://jarvis.test/panel/"+(body?"plans":"activity"),{
    method:body?"POST":"GET",headers:{Authorization:"Bearer "+key},body:JSON.stringify(body),
  }),ctx,{});
  return {storage,request};
}
test("plan ve işlem geçmişi yetki ister, gizli işlem ayrıntıları dönmez",async()=>{
  const {request}=mock();
  assert.equal((await request(create,"bad")).status,401);
  assert.equal((await request(undefined,"bad")).status,401);
  const events=(await (await request()).json()).events;
  assert.equal(events.length,2);
  assert.equal(events[0].ok,true);
  assert.equal(events[1].problem,true);
});
test("plan oluşturma, yarına taşıma, tamamlama ve silme eski sürümle tekrarlanamaz",async()=>{
  const {storage,request}=mock();
  const post=async body=>(await (await request(body)).json()).planner;
  const item=(await post(create)).items[0];
  assert.equal((await request(create)).status,409);
  const next=await post({...create,at:at+D,end:at+D+H,id:item.id,rev:1});
  assert.equal(next.items[0].at,at+D);
  const done=await post({action:"toggle",rev:2,id:item.id});
  assert.equal(done.items[0].done,true);
  assert.equal((await readPlans(storage,at+2*D)).items.length,0);
  assert.equal((await post({action:"delete",rev:3,id:item.id})).items.length,0);
});
test("plan girişinde yedi gün, metin ve süre sınırları denetlenir",async()=>{
  const {request}=mock();
  for(const extra of [{title:" "},{title:"x".repeat(121)},{at:at-D},{end:at},{end:at+D},{at:at+7*D,end:at+7*D+H},{id:"yok"},{action:"mark",id:"__proto__"}]){
    assert.equal((await request({...create,...extra})).status,400);
  }
});
const week=weekEvents({schedule:parseSchedule("Pazartesi 10:00-11:00 EE452 F1"),
  fitness:[{startMs:at+H,endMs:at+2*H,ref:"gizli"}],
  reminders:[{at,text:"Ara",key:"gizli"},{at:at+7*D,text:"Gelecek hafta"}],
  notes:[{kind:"tarih",day:"2026-12-16",text:"Final. Kaynak: gizli"}],
  homework:[{due:at+2*H,course:"EE452",name:"Proje",url:"https://example.org"}]},at);
test("hafta Türkiye saatinde başlar, dış kayıtları değiştirmeden işaretler",async()=>{
  assert.deepEqual(week.map(x=>x.kind),["reminder","fitness","due","lesson","date"]);
  assert.ok(!JSON.stringify(week).includes("gizli"));
  const {request}=mock();
  const {id,at}=week[1];
  for (let rev=0;rev<=1;rev++){
    const result=await (await request({rev,action:"mark",id,at})).json();
    assert.equal(result.planner.marks.length,1-rev);
  }
});
// Sunucu tarafı anahtarı crypto.subtle ile özetler; tek bir tur yetmez, açık istekler bitene kadar beklenir.
const inflight=[];
const track=p=>{inflight.push(p);return p;};
async function settle(){
  for(;;){await new Promise(setImmediate);if(!inflight.length)return;await Promise.allSettled(inflight.splice(0));}
}
function ui(){
  const {request}=mock(), nodes=new Map(), signals=[];
  const el=(tag,cls,text)=>({
    tag,cls,text,style:{},classList:{toggle(){},remove(){}},children:[],appendChild(n){this.children.push(n);},setAttribute(k,v){this[k]=v;},
    set textContent(t){this.text=t;this.children=[];},get textContent(){return this.text;},
    close(){this.open=false;},showModal(){this.open=true;},focus(){},
  });
  const $=k=>{if(!nodes.has(k))nodes.set(k,el("div"));return nodes.get(k);};
  const fmt=opts=>new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",...opts});
  const reveals=[];
  const sandbox={revealPanel:(node,quick)=>reveals.push(quick),$,el,key:"test",core:{signal:v=>signals.push(v)},fTime:fmt({hour:"2-digit",minute:"2-digit"}),fDay:fmt({day:"numeric"}),fDate:fmt({weekday:"long"}),
    fetch:async(url,opts)=>track(request(opts.body?JSON.parse(opts.body):undefined))};
  vm.runInNewContext(GUN_SCRIPT,sandbox);
  const flat=n=>[n,...n.children.flatMap(flat)];
  const all=()=>flat($("dayPanel"));
  const click=t=>{const n=all().find(n=>n.text===t && n.onclick);assert.ok(n,t);n.onclick();};
  const refresh=(now=at)=>sandbox.dayUI.refresh({week,planner:{rev:0,items:[],marks:[]},canvas:true,now});
  refresh();
  return {$,all,click,signals,refresh,reveals};
}
test("haftada boş aralıktan form açılır, düzenleme sırasında yenileme taslağı korur, sonuç Günüm'de görünür",async()=>{
  const {$,all,click,refresh,signals,reveals}=ui();
  $("weekNow").onclick();
  const gap=all().find(n=>n.cls==="dpGap");
  assert.ok(gap);gap.onclick();
  assert.equal(reveals.length,2);
  const fields=all().filter(n=>n.tag==="input");
  fields[0].value="Kitap oku";
  refresh();
  assert.equal(reveals.length,2);
  assert.equal(fields[0].value,"Kitap oku");
  all().find(n=>n.tag==="form").onsubmit({preventDefault(){}});
  await settle();
  assert.ok(all().some(n=>n.text==="Kitap oku"));
  $("dayPanel").onclose();
  assert.deepEqual(signals,["alert","ok"]);
  click("Tamamla");await settle();
  assert.ok(all().some(n=>n.text==="Plan · Tamamlandı"));
  click("Özet");click("Akşam");
  assert.ok(all().some(n=>n.text==="1 / 4 tamamlandı"));
});
test("bildirim merkezi öncelikleri ve işlemleri gösterir, akşam özeti saatle değişir",async()=>{
  const {$,all,refresh}=ui();
  assert.equal($("agendaBadge").textContent,"2");
  $("agendaBell").onclick();await settle();
  assert.ok(all().some(n=>n.text==="Proje"));
  assert.ok(all().some(n=>String(n.text).includes("Otomatik fitness")));
  assert.equal($("briefTitle").textContent,"Sabah özeti");
  refresh(at+9*H);
  assert.equal($("briefTitle").textContent,"Akşam özeti");
});

test("dünün açık planı taşınabilir, günü geçti diye tamamlanmaz",async()=>{
  const {storage,request}=mock();
  await request(create);
  const next=await readPlans(storage,at+D);
  assert.equal(next.items[0].done,false);
  const moved=await changePlans(storage,{...create,id:next.items[0].id,rev:1,at:at+D,end:at+D+H},at+D);
  assert.equal(moved.planner.items[0].at,at+D);
  assert.equal((await readPlans(storage,at+9*D)).items.length,0);
});

test("gecikmiş Canvas teslimi bildirimlerde kalır, etkinlikler gece yarısında doğru güne düşer",()=>{
  const start=trToMs(2027,1,1);
  const result=weekEvents({reminders:[{at:start-1,text:"Dün"},{at:start,text:"Bugün"},{at:start+D*7,text:"Haftaya"}],
    homework:[{name:"Gecikti",due:start-H}]},start);
  assert.deepEqual(result.map(x=>x.title),["Gecikti","Bugün"]);
});

test("birden çok gün süren tarih haftalık takvimde her gününde görünür; until'siz not eskisi gibi",()=>{
  const start=trToMs(2026,12,10);
  const notes=[
    {kind:"tarih",day:"2026-12-12",until:"2026-12-13",text:"Kongre: Cumartesi 12.12 – Pazar 13.12. Kaynak: mail"},
    {kind:"tarih",day:"2026-12-08",until:"2026-12-11",text:"Fuar: Salı 08.12 – Cuma 11.12. Kaynak: mail"},
    {kind:"tarih",day:"2026-12-15",until:"2026-12-20",text:"Sergi. Kaynak: mail"},
    {kind:"tarih",day:"2026-12-14",text:"Vize: Pazartesi 14.12. Kaynak: mail"},
    {kind:"tarih",day:"2026-12-11",until:"bozuk",text:"Tek gün. Kaynak: mail"},
    {kind:"tarih",day:"2026-12-11",until:"2026-12-10",text:"Ters. Kaynak: mail"},
  ];
  const rows=weekEvents({notes},start).map(x=>[x.title.split(":")[0],new Date(x.at+3*H).toISOString().slice(5,10),x.allDay]);
  assert.deepEqual(rows,[
    ["Fuar","12-10",true],["Fuar","12-11",true],["Tek gün","12-11",true],["Ters","12-11",true],
    ["Kongre","12-12",true],["Kongre","12-13",true],["Vize","12-14",true],
    ["Sergi","12-15",true],["Sergi","12-16",true],
  ]);
  const ids=weekEvents({notes},start).map(x=>x.id);
  assert.equal(new Set(ids).size,ids.length,"her günün satırı ayrı kimlikte");
});
