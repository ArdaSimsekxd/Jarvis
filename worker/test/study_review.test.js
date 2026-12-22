import test from "node:test";
import assert from "node:assert/strict";
import { handleMessage } from "../src/index.js";
import { trToMs } from "../src/logic.js";

function setup() {
  const data = new Map([["study:review:2026-12-31", '["1:1","1:2","2:1"]']]);
  const ctx = {
    chatId: 4, now: trToMs(2026, 12, 31, 23, 59),
    kv: { get: async k => data.get(k) ?? null, put: async (k, v) => data.set(k, v) },
  };
  const ask = async text => {
    let reply;
    await handleMessage({ chat: { id: 4 }, text }, { ...ctx, send: async t => { reply = t; } });
    return reply;
  };
  return { ask, ctx, data, answer: () => JSON.parse(data.get("study:answer:2026-12-31") ?? "null") };
}

test("akşam sırası korunur, düzeltme önceki cevabın yerini alır", async () => {
  const { ask, answer } = setup();
  assert.match(await ask("/çalışma 3, 1"), /2\/3/);
  assert.deepEqual(answer(), { done: ["1:1", "2:1"], left: ["1:2"] });
  await ask("/calisma hiçbiri");
  assert.equal(answer().left.length, 3);
  await ask("/calisma hepsi");
  assert.deepEqual(answer().left, []);
});

test("geçersiz numara ve gece yarısından sonraki cevap kayıt oluşturmaz", async () => {
  const { ask, ctx, answer } = setup();
  assert.match(await ask("/calisma 1 4"), /listesinden/);
  assert.equal(answer(), null);
  ctx.now += 60000;
  assert.match(await ask("/calisma 1"), /süresi gece yarısı doldu/);
  assert.equal(answer(), null);
});

test("gece yarısından sonra: dünkü liste varsa süre doldu denir ve hiçbir şey yazılmaz, yoksa eski mesaj", async () => {
  const { ask, ctx, data } = setup();
  ctx.now = trToMs(2027, 1, 1, 0, 20);
  const before = new Map(data);
  let puts = 0;
  const put = ctx.kv.put;
  ctx.kv.put = async (k, v) => { puts++; return put(k, v); };
  const late = "Dünkü çalışma listesinin yanıt süresi gece yarısı doldu, yanıtını kaydetmedim. Kalanları bugünkü planda değerlendireceğim.";
  for (const text of ["/calisma 1", "/calisma hepsi", "/calisma hiçbiri"]) assert.equal(await ask(text), late);
  assert.equal(puts, 0, "dünkü kayda ya da bugüne yazılmaz");
  assert.deepEqual(data, before);
  // Dünkü liste yoksa (ya da bozuksa) eski mesaj aynen
  const none = "Bugüne ait akşam çalışma listesi yok. Liste geldikten sonra yanıtlayabilirsin.";
  data.set("study:review:2026-12-31", "[]");
  assert.equal(await ask("/calisma 1"), none);
  data.delete("study:review:2026-12-31");
  assert.equal(await ask("/calisma 1"), none);
  // Bugünün listesi gelince gün içi yanıt eskisi gibi
  data.set("study:review:2027-01-01", '["3:1","3:2"]');
  assert.match(await ask("/calisma 2"), /✅ 1\/2 çalışma tamamlandı/);
  assert.deepEqual(JSON.parse(data.get("study:answer:2027-01-01")), { done: ["3:2"], left: ["3:1"] });
  assert.equal(data.get("study:answer:2026-12-31"), undefined);
});

test("yazma başarısızsa tamamlandı denmez", async () => {
  const { ask, ctx } = setup();
  ctx.kv.put = async () => { throw Error("err"); };
  assert.match(await ask("/calisma hepsi"), /doğrulayamadım/);
});

test("çalışma: komut yardımda (numara, hepsi, hiçbiri örneğiyle), parçalama sınırında ve Telegram menüsünde", async () => {
  const { HELP, HELP_PARTS, HELP_MAX } = await import("../src/logic.js");
  const { readFileSync } = await import("node:fs");
  const line = HELP.split("\n").find((l) => l.startsWith("/calisma "));
  assert.equal(line, "/calisma 1 3 — akşam çalışma listesinde bitirdiklerini numarayla bildir (hepsi: <code>/calisma hepsi</code>, hiçbiri: <code>/calisma hiçbiri</code>; gece yarısına kadar)");
  assert.equal(HELP_PARTS.join("\n\n"), HELP);
  const part = HELP_PARTS.find((p) => p.includes(line));
  assert.ok(part, "satır tek bir parçanın içinde, bölünmemiş");
  for (const p of HELP_PARTS) assert.ok(p.length <= HELP_MAX, String(p.length));
  const root = new URL("../../", import.meta.url);
  const menu = /setMyCommands" -H "Content-Type: application\/json" -d '([^']*)'/.exec(readFileSync(new URL("scripts/deploy_worker.sh", root), "utf8"));
  const commands = JSON.parse(menu[1]).commands;
  const entry = commands.find((c) => c.command === "calisma");
  assert.ok(entry && entry.description.length <= 256 && /^[a-z0-9_]{1,32}$/.test(entry.command));
  assert.equal(new Set(commands.map((c) => c.command)).size, commands.length, "menüde tekrar yok");
  // Yardımdaki örnekler gerçekten çalışır
  const { ask, answer } = setup();
  assert.match(await ask("/calisma 1 3"), /2\/3/);
  assert.match(await ask("/calisma hepsi"), /3\/3/);
  assert.match(await ask("/calisma hiçbiri"), /0\/3/);
  assert.equal(answer().left.length, 3);
});
