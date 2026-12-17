// Kullanım: node eval/table.js <sonuç.json>...  (eval/results/ içindeki çalıştırmalar; her model için bir satır)
import { readFileSync } from "node:fs";
import { modelTable } from "./lib.js";

try {
  const files = process.argv.slice(2);
  if (!files.length) throw new Error("en az bir sonuç dosyası ver: node eval/table.js eval/results/*.json");
  console.log(modelTable(files.map((f) => JSON.parse(readFileSync(f, "utf8")))));
} catch (err) {
  console.error(`Hata: ${err?.message ?? err}`);
  process.exit(1);
}
