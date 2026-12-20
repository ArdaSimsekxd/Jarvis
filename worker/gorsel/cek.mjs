// Paneli başsız Chrome'da açıp adım adım ekran görüntüsü alır. Önce sunucu.mjs çalışmalı.
// Kullanım: node gorsel/cek.mjs adimlar.json [klasör]   (W=390 H=844 ile telefon boyu)
// Adımlar: {"wait":ms} {"js":"ifade"} {"click":[x,y]} {"move":[x,y]} {"shot":"ad"}
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const steps = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const out = process.argv[3] || path.join(os.tmpdir(), "jarvis-gorsel");
fs.mkdirSync(out, { recursive: true });
const W = +(process.env.W || 1920), H = +(process.env.H || 1080);
const CHROME = process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => fs.existsSync(p));
if (!CHROME) throw new Error("Chrome bulunamadı: CHROME ortam değişkenine yolunu yaz.");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "jarvis-chrome-"));
// Sahte mikrofon (bip sesi), izin sormadan: mikrofon ve çekirdeğin ses bantları da çekilebilsin
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=9333", "--user-data-dir=" + profile, `--window-size=${W},${H}`, "--hide-scrollbars", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let target;
  for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch("http://127.0.0.1:9333/json")).json()).find((t) => t.type === "page"); } catch {} }
  if (!target) throw new Error("Chrome açılmadı.");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
    if (d.method === "Runtime.exceptionThrown") console.log("sayfa hatası:", d.params.exceptionDetails?.exception?.description?.split("\n")[0]);
  };
  const send = (method, params = {}) => new Promise((r) => { ws.send(JSON.stringify({ id: ++id, method, params })); waiting.set(id, r); });
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
  // Kullanıcının Windows'unda animasyonlar kapalı: Chrome "reduce" bildirir, panel yine de oynatmalı
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await send("Page.navigate", { url: process.env.URL || "http://localhost:8799/panel#k" });
  for (const s of steps) {
    if (s.wait) await sleep(s.wait);
    if (s.js) { const r = await send("Runtime.evaluate", { expression: s.js, returnByValue: true }); console.log("js:", JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.text)); }
    if (s.move) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: s.move[0], y: s.move[1] });
    if (s.click) for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: s.click[0], y: s.click[1], button: "left", clickCount: 1 });
    if (s.shot) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      const file = path.join(out, `${s.shot}-${W}x${H}.png`);
      fs.writeFileSync(file, Buffer.from(r.result.data, "base64"));
      console.log("görüntü:", file);
    }
  }
  ws.close();
} finally {
  chrome.kill();
}
