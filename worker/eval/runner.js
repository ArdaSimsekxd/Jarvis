// Planlayıcı değerlendirmesi: gerçek converse() sahte bir ctx ile çalışır, model Workers AI'a REST ile gider.
// Hiçbir komut gerçekten çalışmaz; yalnızca "hangi komut çalışacaktı" kaydedilir.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HISTORY_KEY, MODEL, converse } from "../src/brain.js";
import { aiChat } from "../src/index.js";
import { callNeurons, isQuotaError } from "../src/kota.js";
import { PENDING_KEY, trToMs } from "../src/logic.js";
import { scoreCase } from "./lib.js";

export const DEFAULT_NOW = trToMs(2026, 11, 14, 11, 10);   // Cumartesi 14.11.2026 11:10, brain.test.js ile aynı
const DAY = 86400000;

export function readConfig(env = process.env) {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID, token = env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) throw new Error("CLOUDFLARE_ACCOUNT_ID ve CLOUDFLARE_API_TOKEN ortam değişkenlerini ayarla (bkz. eval/README.md)");
  return { accountId, token };
}

// Jarvis'in 20 sn'lik AI_TIMEOUT_MS'inden kısa: geç gelen cevap bir sonraki vakanın hanesine yazılmasın
export function makeModel({ accountId, token, cacheDir, maxCalls, fetchFn = fetch, timeoutMs = 19000 }) {
  mkdirSync(cacheDir, { recursive: true });
  // Repo herkese açık: hata metnine adres, hesap kimliği ya da anahtar girmesin
  const clean = (text) => String(text ?? "").replace(/https?:\/\/\S+/g, "").split(accountId).join("***").split(token).join("***").trim();
  let ms = [], errors = [], neurons = 0, skip = false;
  const m = {
    calls: 0, neurons: 0, stopped: false, maxCalls,
    async run(model, input) {
      const file = join(cacheDir, createHash("sha256").update(model + "\n" + JSON.stringify(input)).digest("hex") + ".json");
      try {
        const hit = JSON.parse(readFileSync(file, "utf8"));
        // Önbellekteki cevap ilk çağrının ölçülen gecikmesini ve maliyetini taşır; kotaya ve bütçeye sayılmaz
        if (typeof hit.ms === "number") ms.push(hit.ms);
        neurons += callNeurons(model, input, hit.result);
        return hit.result;
      } catch {}   // yok ya da bozuk: yeniden iste
      if (m.calls >= m.maxCalls) {   // bütçe yalnız yeni çağrıyı durdurur; önbellekteki vakalar bedava
        skip = true;
        throw new Error("çağrı bütçesi doldu");
      }
      const started = Date.now(), signal = AbortSignal.timeout(timeoutMs);
      let res, body;
      try {
        res = await fetchFn(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify(input),
          signal,
        });
        body = await res.json().catch(() => null);
      } catch (err) {
        const e = new Error(signal.aborted ? `zaman aşımı (${timeoutMs} ms)` : `ağ hatası: ${clean(err?.message)}`);
        errors.push(e.message);
        throw e;
      }
      if (!res.ok || body?.success === false) {
        const code = body?.errors?.[0]?.code;
        const e = new Error(`HTTP ${res.status}${code ? ` (${code})` : ""}: ${clean(body?.errors?.[0]?.message) || "bilinmeyen hata"}`);
        errors.push(e.message);
        if (isQuotaError(e)) m.stopped = true;
        throw e;
      }
      const took = Date.now() - started, result = body?.result;
      writeFileSync(file, JSON.stringify({ result, ms: took }));
      const n = callNeurons(model, input, result);
      m.calls += 1;
      m.neurons += n;
      neurons += n;
      ms.push(took);
      return result;
    },
    take() {
      const out = { ms, errors, neurons, skip };
      ms = []; errors = []; neurons = 0; skip = false;
      return out;
    },
  };
  return m;
}

function memoryKv() {
  const meta = new Map(), values = new Map();
  return {
    async put(key, value, opts) { meta.set(key, opts?.metadata); values.set(key, value); },
    async get(key) { return values.get(key) ?? null; },
    async delete(key) { meta.delete(key); values.delete(key); },
    async list({ prefix }) {
      const keys = [...meta.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name, metadata: meta.get(name) }));
      return { keys, list_complete: true };
    },
  };
}

function parseNow(text) {
  if (!text) return DEFAULT_NOW;
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(text);
  if (!m) throw new Error(`"now" YYYY-MM-DD HH:MM biçiminde olmalı: ${text}`);
  return trToMs(...m.slice(1).map(Number));
}

// Bütün vakalar aynı başlangıç verisini görür: ders programı, iki hatırlatma, fitness rezervasyonu açık
function seedReminders(now) {
  const day = Math.floor((now + 3 * 3600000) / DAY) * DAY - 3 * 3600000;   // TR gece yarısı
  return [
    { at: day + DAY + 9 * 3600000, text: "İlaç iç" },
    { at: day + 2 * DAY + 14 * 3600000, text: "Hocaya mail at" },
  ].map((r) => ({ key: `rem:${r.at}:seed`, ev: null, ...r }));
}

export async function runCase(c, model, { modelId = MODEL } = {}) {
  const now = parseNow(c.now), kv = memoryKv(), steps = [];
  const env = { AI: { run: model.run }, AI_MODEL: modelId };   // PC ve KV yok: canlı kota sayacına bir şey yazılmaz
  let n = 0;
  const ctx = {
    now, chatId: "42", kv,
    send: async () => true, typing: async () => {}, record: () => {},
    id: () => `id${n++}`,
    schedule: { 1: [{ start: "09:00", end: "10:50", code: "EE452", room: "B201", note: "" }] },
    fetchMenu: async () => ({ days: { "2026-11-16": ["Mercimek çorbası", "Tavuk sote"] } }),
    booked: true,
    reminders: async () => seedReminders(now),
    ai: { chat: (messages, options) => aiChat(env, messages, options) },   // talk yok: sohbet modeli çağrılmaz
  };
  if (c.history?.length) {
    await kv.put(HISTORY_KEY, JSON.stringify(c.history.map((h) => ({ t: now - 5 * 60000, ...h }))));
  }
  const run = async (step) => { steps.push({ command: step.command, args: step.args ?? "" }); return "tamam"; };
  let replies;
  try {
    replies = (await converse(c.msg, ctx, run)).map((r) => (typeof r === "string" ? r : String(r?.caption ?? r?.text ?? "")));
  } catch (err) {
    const { skip, ...t } = model.take();
    return { id: c.id, cat: c.cat, outcome: "error", observed: { steps, pending: false }, replies: [], ...t, errors: [...t.errors, String(err?.message ?? err)] };
  }
  const observed = { steps, pending: (await kv.get(PENDING_KEY)) !== null, replies };
  const { ms, errors, neurons, skip } = model.take();
  const outcome = skip ? "skipped" : errors.length ? "error" : scoreCase(c.expect, observed);
  return { id: c.id, cat: c.cat, outcome, observed: { steps, pending: observed.pending }, replies, ms, errors, neurons };
}

export async function runAll(cases, model, opts = {}) {
  const results = [];
  for (const c of cases) {
    if (model.stopped) {
      results.push({ id: c.id, cat: c.cat, outcome: "skipped", observed: null, replies: [], ms: [], errors: [], neurons: 0 });
      continue;
    }
    results.push(await runCase(c, model, opts));
  }
  return results;
}
