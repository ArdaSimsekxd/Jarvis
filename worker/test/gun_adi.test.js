import assert from "node:assert/strict";
import { test } from "node:test";
import { toSteps } from "../src/beyin_adimlar.js";
import { trToMs } from "../src/logic.js";

const NOW = trToMs(2026, 11, 14, 11, 10);   // Cumartesi
const day = (message, tarih) => toSteps([{ ad: "yemek", tarih }], NOW, message)[0].args;

test("gün adı: model bir gün kaydırırsa söylenen güne düzeltilir", () => {
  assert.equal(day("pazartesi menüsü ve hava durumu", "2026-11-17"), "16.11.2026");
  assert.equal(day("peki salı?", "2026-11-18"), "17.11.2026");
  assert.equal(day("haftaya salıya bak", "2026-11-23"), "24.11.2026");   // hafta değişmez
  assert.equal(day("pazar günü ne var", "2026-11-16"), "15.11.2026");
});

test("gün adı: doğru, uzak ya da belirsiz tarihe dokunulmaz", () => {
  assert.equal(day("pazartesi menüsü", "2026-11-16"), "16.11.2026");
  assert.equal(day("cuma sınavına çalışacağım", "2026-11-14"), "14.11.2026");        // bugün seçildi
  assert.equal(day("cumadan bir gün önce", "2026-11-19"), "19.11.2026");
  assert.equal(day("cuma sınavım var, yarın ne yemek var", "2026-11-15"), "15.11.2026");
  assert.equal(day("pazartesi ve salı", "2026-11-17"), "17.11.2026");
  assert.equal(day("pazara gideceğim", "2026-11-16"), "16.11.2026");
  assert.equal(day("Salih'e sor", "2026-11-18"), "18.11.2026");
  assert.equal(day("yemekte ne var", "2026-11-18"), "18.11.2026");
});
