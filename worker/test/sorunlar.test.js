import test from "node:test";
import assert from "node:assert/strict";
import { PROBLEM_DAYS, PROBLEM_MAX, addProblem, noteProblem, problemsSince, serveProblems } from "../src/sorunlar.js";

const DAY = 86400000;

test("sorun kaydı: sınırlar uygulanır", () => {
  const list = addProblem([], { kind: "rescued", msg: "a".repeat(400), reply: "b".repeat(600), detail: "c".repeat(300) }, 5);
  assert.equal(list.length, 1);
  assert.equal(list[0].at, 5);
  assert.equal(list[0].kind, "rescued");
  assert.equal(list[0].msg.length, 300);
  assert.equal(list[0].reply.length, 500);
  assert.equal(list[0].detail.length, 200);
});

test("sorun kaydı: eksik alanlar boş yazı olur", () => {
  assert.deepEqual(addProblem([], { kind: "ai-down" }, 1), [{ at: 1, kind: "ai-down", msg: "", reply: "", detail: "" }]);
});

test("sorun kaydı: bilinmeyen tür yok sayılır", () => {
  assert.deepEqual(addProblem([], { kind: "x" }, 1), []);
  assert.deepEqual(addProblem([], null, 1), []);
});

test("sorun kaydı: en fazla 100 ve 30 gün", () => {
  let list = [];
  for (let i = 1; i <= 120; i += 1) list = addProblem(list, { kind: "miss", msg: String(i) }, i);
  assert.equal(PROBLEM_MAX, 100);
  assert.equal(list.length, 100);
  assert.equal(list[0].msg, "21");
  const now = 100 * DAY;
  const old = [{ at: now - (PROBLEM_DAYS + 1) * DAY, kind: "miss", msg: "eski", reply: "", detail: "" }];
  assert.deepEqual(addProblem(old, { kind: "leak" }, now).map((p) => p.kind), ["leak"]);
});

test("sorun kaydı: since sonrası döner", () => {
  const list = [1, 2, 3].map((at) => ({ at, kind: "miss", msg: "", reply: "", detail: "" }));
  assert.deepEqual(problemsSince(list, 2).map((p) => p.at), [3]);
  assert.deepEqual(problemsSince(null, 0), []);
});

test("noteProblem: kayıt hata verirse sessiz kalır", async () => {
  const seen = [];
  await noteProblem({ problem: async (p) => { seen.push(p); } }, { kind: "miss" });
  assert.deepEqual(seen, [{ kind: "miss" }]);
  assert.equal(await noteProblem({ problem: async () => { throw new Error("yok"); } }, { kind: "miss" }), undefined);
  assert.equal(await noteProblem({}, { kind: "miss" }), undefined);
});

const KEY = "anahtar-123456";
const env = { SORUN_KEY: KEY, PC: {} };
const req = (path = "/sorunlar", { method = "GET", key = KEY } = {}) =>
  new Request(`https://j.example${path}`, { method, headers: key == null ? {} : { Authorization: `Bearer ${key}` } });
const reader = (seen = []) => async (since) => { seen.push(since); return { items: [{ at: 9, kind: "miss" }] }; };

test("/sorunlar: anahtar yoksa 404", async () => {
  assert.equal((await serveProblems(req(), { PC: {} }, reader())).status, 404);
  assert.equal((await serveProblems(req(), { SORUN_KEY: KEY }, reader())).status, 404);
});

test("/sorunlar: yanlış, eksik ya da farklı uzunlukta anahtar 401", async () => {
  for (const key of ["anahtar-123457", null, "a"]) assert.equal((await serveProblems(req("/sorunlar", { key }), env, reader())).status, 401, String(key));
});

test("/sorunlar: POST 405", async () => {
  assert.equal((await serveProblems(req("/sorunlar", { method: "POST" }), env, reader())).status, 405);
});

test("/sorunlar: doğru anahtarla liste döner", async () => {
  const seen = [];
  const res = await serveProblems(req("/sorunlar?since=7"), env, reader(seen));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { items: [{ at: 9, kind: "miss" }] });
  assert.deepEqual(seen, [7]);
});

test("/sorunlar: since sayı değilse 0", async () => {
  const seen = [];
  await serveProblems(req("/sorunlar?since=abc"), env, reader(seen));
  assert.deepEqual(seen, [0]);
});

test("/sorunlar: PcHub liste vermezse 502", async () => {
  const res = await serveProblems(req(), env, async () => ({ error: "hub" }));
  assert.equal(res.status, 502);
});
