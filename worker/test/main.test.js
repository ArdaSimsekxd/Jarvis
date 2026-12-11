import test from "node:test";
import assert from "node:assert/strict";
import * as main from "../src/main.js";

// Yerel çalışma zamanı (wrangler dev) girişte handler ya da Durable Object olmayan bir dışa aktarım görünce başlamıyor
test("giriş dosyası yalnızca Worker'ı ve Durable Object'i dışa aktarır", () => {
  assert.deepEqual(Object.keys(main).sort(), ["PcHub", "default"]);
  assert.equal(typeof main.default.fetch, "function");
  assert.equal(typeof main.default.scheduled, "function");
});
