// Kullanım: node eval/compare.js <eski.json> <yeni.json>  (eval/results/ içindeki iki çalıştırma)
import { readFileSync } from "node:fs";
import { compareRuns } from "./lib.js";

const pct = (x) => (x === null ? "  -" : `%${String(Math.round(100 * x)).padStart(3)}`);

try {
  const [a, b] = process.argv.slice(2);
  if (!a || !b) throw new Error("iki sonuç dosyası ver: node eval/compare.js <eski.json> <yeni.json>");
  const [oldRun, newRun] = [a, b].map((f) => JSON.parse(readFileSync(f, "utf8")));
  const c = compareRuns(oldRun, newRun);
  console.log(`eski: ${oldRun.model} @ ${oldRun.commit}\nyeni: ${newRun.model} @ ${newRun.commit}\n`);
  console.log(`${"TOPLAM".padEnd(14)} ${pct(c.before)} → ${pct(c.after)}`);
  for (const [cat, v] of Object.entries(c.byCat).sort()) console.log(`${cat.padEnd(14)} ${pct(v.before)} → ${pct(v.after)}`);
  console.log(`\ndüzelenler: ${c.fixed.join(", ") || "-"}`);
  console.log(`bozulanlar: ${c.broken.join(", ") || "-"}`);
} catch (err) {
  console.error(`Hata: ${err?.message ?? err}`);
  process.exit(1);
}
