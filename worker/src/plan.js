import { dateKey, lessonsFor, trParts, trToMs } from "./logic.js";

const DAY = 86400000;
const KEY = "panelPlans";
const midnight = now => {
  const {y,m,d} = trParts(now);
  return trToMs(y,m,d);
};

// Yalnız gösterim alanlarını gönder. Rezervasyon numaraları ve hatırlatma anahtarları panel takvimine taşınmaz.
export function weekEvents({schedule,names,fitness=[],reminders=[],notes=[],homework=[]}, now) {
  const start = midnight(now), end = start + 7 * DAY;
  const rows = [];
  function add(kind, at, title, extra = {}) {
    if (!Number.isFinite(at) || at < (kind==="due" ? start-14*DAY : start) || at >= end || !title) return;
    title = String(title).slice(0,180);
    let hash = 0;
    for (const ch of title+"|"+(extra.detail || "")+"|"+(extra.url || "")) hash = Math.imul(hash,31) + ch.codePointAt(0) | 0;
    const id = kind + "-" + at + "-" + (hash >>> 0);
    if (!rows.some(r => r.id === id)) rows.push({id,kind,at,title,...extra});
  }
  for (let i=0; schedule && i<7; i++) {
    for (const x of lessonsFor(schedule,start+i*DAY,names)) {
      add("lesson",x.startMs,x.name || x.code,{end:x.endMs,detail:x.room});
    }
  }
  for (const x of fitness) add("fitness",x.startMs,"Fitness",{end:x.endMs});
  for (const x of reminders) add("reminder",x.at,x.text);
  for (const n of notes) {
    if (n.kind !== "tarih" || typeof n.day !== "string") continue;
    // Birden çok gün süren olay (until) her gününde görünür; add bu haftanın dışındaki günleri atar
    const last = /^\d{4}-\d{2}-\d{2}$/.test(n.until ?? "") && n.until > n.day ? n.until : n.day;
    const [y,m,d] = n.day.split("-").map(Number);
    for (let i=0; i<=14; i++) {
      const at = trToMs(y,m,d+i);
      if (!Number.isFinite(at) || dateKey(at) > last || (i === 0 && dateKey(at) !== n.day)) break;
      add("date",at,String(n.text).split(". Kaynak:")[0],{allDay:true});
    }
  }
  for (const x of homework) add("due",x.due,x.name,{detail:x.course,url:x.url});
  return rows.sort((a,b)=>a.at-b.at);
}

export async function readPlans(storage, now) {
  const state = await storage.get(KEY) || {rev:0,items:[],marks:[]};
  const start = midnight(now);
  return {
    rev:state.rev,
    items:state.items.filter(x=>x.at>=start || (!x.done && x.at>=start-7*DAY)),
    marks:state.marks.filter(x=>x.at>=start-(x.id.startsWith("due-") ? 14*DAY : 0)),
  };
}

// İki sekme aynı planı açmışsa eski form yeni değişikliği ezemez.
export async function changePlans(storage, body, now) {
  return storage.transaction(async tx => {
    const state = await readPlans(tx, now);
    if (body?.rev !== state.rev) return {error:"Planlar değişti. Takvimi yenileyip tekrar dene.",conflict:true};
    const start = midnight(now), until = start + 7*DAY;
    const valid = t => Number.isSafeInteger(t) && t%60000 === 0 && t>=start && t<until;
    const invalid = {error:"Planın başlığını, gününü ve saatlerini kontrol et."};
    const {action,id,title,at,end} = body;
    const item = state.items.find(x=>x.id===id);
    if (action === "mark") {
      if (typeof id!=="string" || !Number.isSafeInteger(at) || at<start-(id.startsWith("due-")?14*DAY:0) || at>=until ||
          !/^(lesson|fitness|date|due|reminder)-\d+-\d+$/.test(id) || Number(id.split("-")[1])!==at) return invalid;
      const marked = state.marks.some(x=>x.id===id);
      state.marks = state.marks.filter(x=>x.id!==id);
      if (!marked) {
        if (state.marks.length>=300) return {error:"Bu haftaki işaret sınırına ulaştın."};
        state.marks.push({id,at});
      }
    } else if (action === "save") {
      if (typeof title!=="string" || !title.trim() || title.length>120 || !valid(at) ||
          !Number.isSafeInteger(end) || end%60000 || end<=at || end>midnight(at)+DAY || (id!=null && !item)) return invalid;
      if (item) Object.assign(item,{title:title.trim(),at,end});
      else {
        if (state.items.length>=100) return {error:"Bu haftaki plan sınırına ulaştın."};
        state.items.push({id:crypto.randomUUID(),kind:"plan",title:title.trim(),at,end,done:false});
      }
    } else if (action==="toggle" && item) item.done=!item.done;
    else if (action==="delete" && item) state.items=state.items.filter(x=>x!==item);
    else return invalid;
    state.rev++;
    await tx.put(KEY,state);
    return {planner:state};
  });
}
