// Kullanım: node eval/run.js [--cases <dosya>] [--model <id>] [--max-calls <n>]
// Ayrıntı: eval/README.md
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MODEL } from "../src/brain.js";
import { DAILY_NEURONS } from "../src/kota.js";
import { parseCases, summarize } from "./lib.js";
import { makeModel, readConfig, runAll } from "./runner.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const pct = (a, b) => (b ? `%${Math.round((100 * a) / b)}` : "-");

function options(argv) {
  const o = { cases: null, model: MODEL, maxCalls: 30 };
  for (let i = 0; i < argv.length; i += 1) {
    const v = argv[i + 1];
    if (argv[i] === "--cases") { o.cases = v; i += 1; }
    else if (argv[i] === "--model") { o.model = v; i += 1; }
    else if (argv[i] === "--max-calls") { o.maxCalls = Number.parseInt(v, 10); i += 1; }
    else throw new Error(`bilinmeyen seçenek: ${argv[i]}`);
  }
  if (!Number.isInteger(o.maxCalls) || o.maxCalls < 0) throw new Error("--max-calls 0 ya da pozitif bir tam sayı olmalı");
  if (!o.model) throw new Error("--model boş olamaz");
  return o;
}

function loadCases(file) {
  const files = file ? [file] : [here("./cases.example.jsonl"), here("./cases.local.jsonl")].filter((f, i) => i === 0 || existsSync(f));
  const all = files.flatMap((f) => parseCases(readFileSync(f, "utf8"), f));
  const seen = new Set();
  for (const c of all) {
    if (seen.has(c.id)) throw new Error(`"${c.id}" kimliği iki dosyada da var`);
    seen.add(c.id);
  }
  return all;
}

function commit() {
  try { return execSync("git rev-parse --short HEAD", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return "nogit"; }
}

const got = (r) => JSON.stringify({ adimlar: r.observed?.steps ?? [], onay: r.observed?.pending ?? false, cevap: (r.replies ?? []).map((x) => x.slice(0, 160)), hata: r.errors });

async function main() {
  const o = options(process.argv.slice(2));
  const cases = loadCases(o.cases);
  const cfg = readConfig();
  const model = makeModel({ ...cfg, cacheDir: here("./.cache"), maxCalls: o.maxCalls });
  console.log(`${cases.length} vaka, model ${o.model}, en fazla ${o.maxCalls} yeni çağrı\n`);

  const results = await runAll(cases, model, { modelId: o.model });
  for (const r of results) console.log(`${r.outcome === "pass" ? "✓" : r.outcome === "skipped" ? "–" : "✗"} ${r.id}  ${r.outcome}`);

  const s = summarize(results);
  console.log("\nKategori        n   geçti");
  for (const [cat, v] of Object.entries(s.byCat).sort()) console.log(`${cat.padEnd(14)} ${String(v.n).padStart(3)}   ${pct(v.pass, v.n)}`);
  console.log(`${"TOPLAM".padEnd(14)} ${String(s.ran).padStart(3)}   ${pct(s.pass, s.ran)}`);

  const byId = new Map(cases.map((c) => [c.id, c]));
  const failed = results.filter((r) => !["pass", "skipped"].includes(r.outcome));
  if (failed.length) console.log("\nBaşarısız vakalar:");
  for (const r of failed) {
    const c = byId.get(r.id);
    console.log(`\n✗ ${r.id} (${r.outcome})\n  mesaj:    ${c.msg}\n  beklenen: ${JSON.stringify(c.expect)}\n  çıkan:    ${got(r)}`);
  }

  console.log(`\nortanca gecikme: ${s.medianMs === null ? "-" : `${Math.round(s.medianMs)} ms`}`);
  console.log(`yeni çağrı: ${model.calls}, bugünkü harcama: ${Math.round(model.neurons)} neuron (vaka başına maliyet: ${s.ran ? Math.round(s.neurons / s.ran) : "-"})`);
  console.log(`kalan kota tahmini: ${Math.round(DAILY_NEURONS - model.neurons)} neuron (Jarvis'in bugünkü kullanımı hariç)`);
  if (s.skipped) console.log(`atlanan vaka: ${s.skipped}${model.stopped ? " (günlük kota doldu, 03:00'te yenilenir)" : " (çağrı bütçesi doldu; yarın tekrar çalıştır, önbellekteki vakalar bedava)"}`);

  const day = new Date().toISOString().slice(0, 10), hash = commit();
  const dir = here("./results/");
  mkdirSync(dir, { recursive: true });
  const out = `${dir}${day}-${o.model.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}-${hash}.json`;
  writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), model: o.model, commit: hash, summary: s, results }, null, 2));
  console.log(`\nsonuç dosyası: ${out}`);
}

main().catch((err) => {
  console.error(`Hata: ${err?.message ?? err}`);
  process.exit(1);
});
