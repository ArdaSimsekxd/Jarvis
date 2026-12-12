import test from "node:test";
import assert from "node:assert/strict";
import { handleMessage } from "../src/index.js";
import { dayEndRequest } from "../src/gunsonu.js";
import { trToMs } from "../src/logic.js";

const day = "2026-12-31";
function setup() {
  const db = new Map(), calls = [], requests = [], sent = [];
  const put = (kind, value) => db.set("study:" + kind + ":" + day, JSON.stringify(value));
  const goal = { daily: true, title: "Kitap & not", step: "10 sayfa", days: [day] };
  const ctx = {
    chatId: 42, now: trToMs(2026, 12, 31, 23, 59),
    kv: { get: async k => db.get(k) ?? null, put: async (k,v) => db.set(k,v) },
    pc: { call: async (op, body) => {
      calls.push([op, body.action]);
      return { item: op === "goal" ? goal : { text: "Deney <2>" } };
    } },
    canvas: async path => {
      requests.push(path);
      const id = Number(path.split("?")[0].split("/").at(-1));
      return { id, course_id: 7, name: "Lab <" + id + ">", submission: id === 2 ? { workflow_state: "submitted" } : {} };
    },
    ai: { chat: assert.fail }, send: async t => sent.push(t),
  };
  const ask = async text => {
    await handleMessage({ chat: { id: 42 }, text }, ctx);
    return sent.at(-1);
  };
  return { ctx, put, goal, calls, requests, db, ask };
}

test("akşam numaralarını korur, çalışma ve teslimi ayırır, güç komutu göndermez", async () => {
  const { ask, put, db, calls, requests } = setup();
  put("plan", ["7:1", "7:2", "7:3"]);
  put("review", ["7:3", "7:1"]);
  await ask("/calisma 1");
  const before = new Map(db);
  const text = await ask("Jarvis, günü kapatalım.");
  assert.match(text, /1\. Lab &lt;3&gt; · Çalışmayı bitirdin/);
  assert.match(text, /2\. Lab &lt;1&gt; · Çalışma kaldı/);
  assert.match(text, /Lab &lt;2&gt; · Çalışma durumu bilinmiyor · Canvas’ta teslim edildi/);
  assert.match(text, /Kitap &amp; not · 10 sayfa\nBugün tamamladın/);
  assert.match(text, /Deney &lt;2&gt;/);
  assert.deepEqual(calls, [["goal", "get"], ["resume", "get"]]);
  assert.equal(requests.length, 3);
  assert.deepEqual(db, before);
});

test("yanıtsız iş başarısız sayılmaz, düzeltme hemen görünür", async () => {
  const { ask, put, goal } = setup();
  put("review", ["7:1"]);
  goal.days = ["2026-12-30"];
  const text = await ask("Günü kapat");
  assert.match(text, /durumu bilinmiyor/);
  assert.match(text, /\/calisma 1/);
  assert.match(text, /Bugün için tamamlanma kaydı yok/);
  assert.doesNotMatch(text, /Çalışma kaldı|bitirdin/);
  await ask("/calisma hiçbiri");
  assert.match(await ask("/gunsonu"), /Çalışma kaldı/);
  await ask("/calisma hepsi");
  assert.match(await ask("/günsonu"), /Çalışmayı bitirdin/);
});

test("Türkiye gece yarısında eski cevap taşınmaz, eski proje bugün bitmiş görünmez", async () => {
  const { ctx, ask, put, goal, requests } = setup();
  put("review", ["7:1"]);
  await ask("/calisma hepsi");
  ctx.now += 60000;
  goal.daily = false;
  const text = await ask("Gün sonu özeti");
  assert.match(text, /01\.01\.2027/);
  assert.match(text, /kayıtlı çalışma planı yok/);
  assert.match(text, /daha önce tamamladın/);
  assert.doesNotMatch(text, /Bugün tamamladın|Çalışmayı bitirdin/);
  assert.equal(requests.length, 0);
});

test("kısmi hata, muafiyet ve farklı ödevin teslimi tamamlanma kanıtı oluşturmaz", async () => {
  const { ctx, ask, put } = setup();
  put("plan", ["7:1", "7:2", "7:3"]);
  ctx.canvas = async path => {
    if (path.includes("/1?")) throw Error("offline");
    if (path.includes("/2?")) return { id: 2, course_id: 7, submission: { excused: true } };
    return { id: 3, course_id: 9, submission: { workflow_state: "submitted" } };
  };
  const text = await ask("/gunsonu");
  assert.match(text, /Canvas’ta muaf/);
  assert.match(text, /ulaşamadım/);
  assert.doesNotMatch(text, /teslim edildi|Çalışma kaldı|Çalışmayı bitirdin/);
  assert.match(text, /10 sayfa/);
});

test("bozuk kayıt, çelişkili cevap ve ulaşılamayan kaynaklar ayrı ele alınır", async () => {
  const { ctx, ask, put, requests } = setup();
  put("review", ["7:1"]);
  put("answer", { done: ["7:1"], left: ["7:1"] });
  assert.match(await ask("/gunsonu"), /yanıtını doğrulayamadım/);
  put("plan", ["bozuk"]);
  ctx.pc = null;
  const text = await ask("/gunsonu");
  assert.match(text, /çalışma kayıtlarını doğrulayamadım/);
  assert.match(text, /hedef kaydını doğrulayamadım/);
  assert.equal(requests.length, 1);
});

test("bilgisayar komutları ve karma istekler gün sonu özetine yönlenmez", () => {
  for (const text of ["Bilgisayarı kapat", "/pc kapat", "Günü kapatma", "Günü kapat ve bilgisayarı kapat"]) {
    assert.equal(dayEndRequest(text), false);
  }
});
