import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { FITNESS_CARD } from "../src/fitness_card.js";
import { pickerPrompt } from "../src/fitness_picker.js";

function card(mode, day, bookings = []) {
  const requests = [];
  const el = (tag, cls, text) => ({
    tag, text, children: [],
    set textContent(value) { this.children=[]; this.text=value; },
    get firstChild(){ return this.children[0]; },
    appendChild(n){ this.children.push(n); },
    setAttribute(k,v){ this[k]=v; },
    showModal(){ this.open=true; },
    close(){ this.open=false; },
  });
  const box = el("dialog"), bubble = el("div");
  const days = ["Pazartesi","Salı","Çarşamba","Perşembe"].map((name,i)=>({
    label:name+" "+(14+i)+".12",date:"2026-12-"+(14+i),day:i+1,
  }));
  const reveals=[];
  const sandbox = {
    revealPanel:()=>reveals.push(true),
    el, $:()=>box, key:"mock", location:{search:""}, drawing:false,
    bubble(){}, remember(){}, load(){},
    fetch:async (url,opts)=>{
      assert.equal(url,"/panel/fitness");
      const body=JSON.parse(opts.body);
      requests.push(body);
      return {json:async()=>body.action==="open" ?
        {days,bookings,token:"t",now:Date.parse("2026-12-13"),until:Date.parse("2026-12-27")} :
        {lines:["Tamam"]}};
    },
  };
  vm.runInNewContext(FITNESS_CARD,sandbox);
  sandbox.fitnessBubble(bubble,pickerPrompt({mode,day}));
  function flatten(n){ return [n,...n.children.flatMap(flatten)]; }
  const find=text=>flatten(box).find(n=>n.text===text);
  function click(text){
    const b=find(text);
    assert.ok(b && !b.disabled,text);
    return b.onclick();
  }
  return {requests,click,find,reveals};
}

test("sohbet kartı günler arasında seçimleri saklar ve kaldırılan seansı göndermez",async()=>{
  const {requests,click,find,reveals}=card("book",-1);
  await new Promise(setImmediate);
  assert.ok(reveals.length);
  click("13:00");
  click("Salı\n15.12"); click("11:30");
  click("Çarşamba\n16.12"); click("10:00");
  assert.ok(find("3 randevu al"));
  click("Perşembe\n17.12");
  assert.ok(!find("10:00"));
  click("Çarşamba 16.12 10:00–11:30  ×");
  assert.deepEqual(requests,[{action:"open"}]);
  await click("2 randevu al");
  assert.deepEqual(requests[1].picks,[{date:"2026-12-14",time:"13:00"},{date:"2026-12-15",time:"11:30"}]);
});

test("salı kartında açık seçim gerekir, tüm günlerden iki iptal gönderilebilir",async()=>{
  const bookings=["Pazartesi 14.12","Salı 15.12"].map(s=>({label:s+" 13:00–14:30"}));
  const {requests,click,find}=card("cancel",2,bookings);
  await new Promise(setImmediate);
  assert.ok(!find(bookings[0].label));
  assert.ok(find("Seçim bekleniyor").disabled);
  click(bookings[1].label); click("Tüm günleri göster"); click(bookings[0].label);
  await click("2 randevuyu iptal et");
  assert.deepEqual(requests[1].picks,[{index:1},{index:0}]);
});
