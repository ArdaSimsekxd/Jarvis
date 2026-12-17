// Planlayıcı değerlendirmesi: vaka okuma, puanlama, özet ve karşılaştırma (ağ yok, saf fonksiyonlar)
import { AI_DOWN } from "../src/brain.js";

export function parseCases(text, source) {
  const cases = [], seen = new Set();
  String(text).split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const where = `${source}:${i + 1}:`;
    let c;
    try {
      c = JSON.parse(line);
    } catch (err) {
      throw new Error(`${where} geçersiz JSON (${err.message})`);
    }
    for (const key of ["id", "cat", "msg"]) {
      if (typeof c?.[key] !== "string" || !c[key].trim()) throw new Error(`${where} "${key}" alanı eksik`);
    }
    if (!c.expect || typeof c.expect !== "object") throw new Error(`${where} "expect" alanı eksik`);
    if (seen.has(c.id)) throw new Error(`${where} "${c.id}" kimliği tekrar kullanılmış`);
    seen.add(c.id);
    cases.push(c);
  });
  return cases;
}

const REGEX = /^\/(.*)\/([a-z]*)$/s;

export function matchValue(pattern, value) {
  if (Array.isArray(pattern) || Array.isArray(value)) {
    if (!Array.isArray(pattern) || !Array.isArray(value) || pattern.length !== value.length) return false;
    return pattern.every((p, i) => matchValue(p, value[i]));
  }
  const m = REGEX.exec(String(pattern));
  return m ? new RegExp(m[1], m[2]).test(String(value)) : String(pattern) === String(value);
}

function scoreRun(expected, steps) {
  const used = new Set();
  let found = 0;
  for (const e of expected) {
    const i = steps.findIndex((s, k) => !used.has(k) && s.command === e.command && (e.args === undefined || matchValue(e.args, s.args)));
    if (i >= 0) { used.add(i); found += 1; }
  }
  if (found === expected.length) return steps.length > expected.length ? "extra" : "pass";
  if (found === 0 && steps.length) return "wrong";
  return "missed";
}

export function scoreCase(expect, observed) {
  const { steps = [], pending = false, replies = [] } = observed;
  if (replies.some((r) => r === AI_DOWN)) return "error";
  if (pending !== Boolean(expect.confirm)) return "bad-confirm";
  if (Array.isArray(expect.run)) {
    const r = scoreRun(expect.run, steps);
    if (r !== "pass") return r;
  }
  if (expect.say !== undefined) {
    if (steps.length) return "extra";
    if (typeof expect.say === "string" && !replies.some((r) => matchValue(expect.say, r))) return "wrong";
  }
  return "pass";
}

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

export function summarize(results) {
  const byCat = {}, byOutcome = {}, ms = [];
  let ran = 0, pass = 0, neurons = 0;
  for (const r of results) {
    byOutcome[r.outcome] = (byOutcome[r.outcome] ?? 0) + 1;
    neurons += r.neurons ?? 0;
    if (r.outcome === "skipped") continue;
    ran += 1;
    const cat = (byCat[r.cat] ??= { n: 0, pass: 0 });
    cat.n += 1;
    if (r.outcome === "pass") { pass += 1; cat.pass += 1; }
    ms.push(...(r.ms ?? []));
  }
  return { total: results.length, ran, pass, skipped: results.length - ran, byCat, byOutcome, medianMs: median(ms), neurons };
}

// Modelleri yan yana koyan markdown tablo. Aynı modelin birden çok çalıştırması varsa en yenisi alınır.
export function modelTable(runs) {
  const latest = new Map();
  for (const r of runs) if (!latest.has(r.model) || latest.get(r.model).at < r.at) latest.set(r.model, r);
  const rows = [...latest.values()].map((r) => ({ model: r.model, s: summarize(r.results) }))
    .sort((a, b) => (rate(b.s) ?? -1) - (rate(a.s) ?? -1));
  const n = (s, k) => s.byOutcome[k] ?? 0;
  const lines = [
    "| model | geçti | yanlış komut | kaçırdı | uydurma aksiyon | yanlış onay | hata | ortanca ms | neuron/vaka |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const { model, s } of rows) {
    const pct = s.ran ? `%${Math.round((100 * s.pass) / s.ran)} (${s.pass}/${s.ran})` : "-";
    const ms = s.medianMs === null ? "-" : Math.round(s.medianMs);
    const cost = s.ran ? Math.round(s.neurons / s.ran) : "-";
    lines.push(`| ${model.replace(/^@cf\//, "")} | ${pct} | ${n(s, "wrong")} | ${n(s, "missed")} | ${n(s, "extra")} | ${n(s, "bad-confirm")} | ${n(s, "error")} | ${ms} | ${cost} |`);
  }
  return lines.join("\n");
}

const rate = (s) => (s.ran ? s.pass / s.ran : null);
const catRate = (c) => (c?.n ? c.pass / c.n : null);

export function compareRuns(oldRun, newRun) {
  const a = summarize(oldRun.results), b = summarize(newRun.results);
  const old = new Map(oldRun.results.map((r) => [r.id, r.outcome]));
  const fixed = [], broken = [];
  for (const r of newRun.results) {
    const before = old.get(r.id);
    if (before === undefined || r.outcome === "skipped") continue;
    if (r.outcome === "pass" && before !== "pass") fixed.push(r.id);
    if (r.outcome !== "pass" && before === "pass") broken.push(r.id);
  }
  const byCat = {};
  for (const cat of new Set([...Object.keys(a.byCat), ...Object.keys(b.byCat)])) {
    byCat[cat] = { before: catRate(a.byCat[cat]), after: catRate(b.byCat[cat]) };
  }
  return { before: rate(a), after: rate(b), byCat, fixed, broken };
}
