// Panel sayfasının içinde çalışır: "Jarvis" uyandırma kelimesi için log-mel özellikleri ve küçük CNN.
// Ağırlıklar bu depoda yok; model JSON'u sunucudan gelir.
export const WAKE_DETECTOR = String.raw`
  var WAKE_N = 16000, WAKE_FRAME = 400, WAKE_HOP = 160, WAKE_FFT = 512, WAKE_BANDS = 40, WAKE_FRAMES = 98;
  var WAKE_STEP = 1600, WAKE_REFRACTORY = 32000;
  var wakeTables = null;

  function wakeInit() {
    if (wakeTables) return wakeTables;
    var hann = new Float64Array(WAKE_FRAME), cosT = new Float64Array(WAKE_FFT / 2), sinT = new Float64Array(WAKE_FFT / 2);
    var i, k, b;
    for (i = 0; i < WAKE_FRAME; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WAKE_FRAME);
    for (i = 0; i < WAKE_FFT / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / WAKE_FFT); sinT[i] = -Math.sin(2 * Math.PI * i / WAKE_FFT); }
    function mel(f) { return 2595 * Math.log(1 + f / 700) / Math.LN10; }
    function inv(m) { return 700 * (Math.pow(10, m / 2595) - 1); }
    var lo = mel(20), hi = mel(7600), pts = [];
    for (i = 0; i < WAKE_BANDS + 2; i++) pts.push(inv(lo + (hi - lo) * i / (WAKE_BANDS + 1)));
    var bins = WAKE_FFT / 2 + 1, fb = [];
    for (b = 0; b < WAKE_BANDS; b++) {
      var row = new Float64Array(bins);
      for (k = 0; k < bins; k++) {
        var f = k * 16000 / WAKE_FFT;
        var up = (f - pts[b]) / (pts[b + 1] - pts[b]), down = (pts[b + 2] - f) / (pts[b + 2] - pts[b + 1]);
        row[k] = Math.max(0, Math.min(up, down));
      }
      fb.push(row);
    }
    var rev = new Uint16Array(WAKE_FFT);
    for (i = 0; i < WAKE_FFT; i++) { var r = 0; for (k = 0; k < 9; k++) if (i & (1 << k)) r |= 1 << (8 - k); rev[i] = r; }
    wakeTables = { hann: hann, cosT: cosT, sinT: sinT, fb: fb, rev: rev, re: new Float64Array(WAKE_FFT), im: new Float64Array(WAKE_FFT) };
    return wakeTables;
  }

  // 512 noktalı radix-2 FFT, yerinde (re/im).
  function wakeFft(t) {
    var re = t.re, im = t.im, n = WAKE_FFT, i, j, size, half, step, k, a, b, wr, wi, xr, xi;
    for (i = 0; i < n; i++) {
      j = t.rev[i];
      if (j > i) { xr = re[i]; re[i] = re[j]; re[j] = xr; xi = im[i]; im[i] = im[j]; im[j] = xi; }
    }
    for (size = 2; size <= n; size *= 2) {
      half = size / 2; step = n / size;
      for (i = 0; i < n; i += size) {
        for (k = 0; k < half; k++) {
          wr = t.cosT[k * step]; wi = t.sinT[k * step];
          a = i + k; b = a + half;
          xr = re[b] * wr - im[b] * wi; xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
  }

  // 16000 örnek -> [98][40] log-mel, zaman ana eksen.
  function wakeLogMel(audio) {
    var t = wakeInit(), out = new Float32Array(WAKE_FRAMES * WAKE_BANDS), pw = new Float64Array(WAKE_FFT / 2 + 1);
    var f, i, b, k, s, off;
    for (f = 0; f < WAKE_FRAMES; f++) {
      off = f * WAKE_HOP;
      for (i = 0; i < WAKE_FFT; i++) { t.re[i] = i < WAKE_FRAME ? audio[off + i] * t.hann[i] : 0; t.im[i] = 0; }
      wakeFft(t);
      for (k = 0; k < pw.length; k++) pw[k] = t.re[k] * t.re[k] + t.im[k] * t.im[k];
      for (b = 0; b < WAKE_BANDS; b++) {
        s = 0;
        for (k = 0; k < pw.length; k++) s += pw[k] * t.fb[b][k];
        out[f * WAKE_BANDS + b] = Math.log(s + 1e-6);
      }
    }
    return out;
  }

  function wakeB64(s) {
    var bin = atob(s), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    var v = new DataView(u.buffer), out = new Float32Array(u.length >> 2);
    for (i = 0; i < out.length; i++) out[i] = v.getFloat32(i * 4, true);
    return out;
  }

  // Bozuk ya da yanlış boyutlu modelde null döner.
  function wakeModel(json) {
    try {
      if (!json || json.format !== 1 || !Array.isArray(json.mean) || json.mean.length !== 40 || !Array.isArray(json.std) || json.std.length !== 40) return null;
      if (!Array.isArray(json.convs) || json.convs.length !== 3) return null;
      var outs = [16, 32, 64], ins = [1, 16, 32], convs = [];
      for (var i = 0; i < 3; i++) {
        var c = json.convs[i];
        if (!c || c.out !== outs[i] || c.in !== ins[i] || typeof c.w !== "string" || !Array.isArray(c.b) || c.b.length !== c.out) return null;
        var w = wakeB64(c.w);
        if (w.length !== c.out * c.in * 9) return null;
        convs.push({ out: c.out, in: c.in, w: w, b: Float32Array.from(c.b) });
      }
      var d = json.dense;
      if (!d || !Array.isArray(d.w) || d.w.length !== 64 || typeof d.b !== "number") return null;
      return { threshold: json.threshold, mean: json.mean, std: json.std, convs: convs, dw: Float32Array.from(d.w), db: d.b };
    } catch (e) { return null; }
  }

  // 3x3 evrişim (dolgu 1) + ReLU + 2x2 maxpool (aşağı yuvarlar). x: [in][h][w].
  function wakeLayer(c, x, h, w) {
    var oh = h >> 1, ow = w >> 1, y = new Float32Array(c.out * oh * ow), o, ci, ky, kx, r, q, v, best, py, px, sum;
    var conv = new Float32Array(h * w);
    for (o = 0; o < c.out; o++) {
      conv.fill(c.b[o]);
      for (ci = 0; ci < c.in; ci++) {
        for (ky = 0; ky < 3; ky++) for (kx = 0; kx < 3; kx++) {
          var wt = c.w[((o * c.in + ci) * 3 + ky) * 3 + kx], base = ci * h * w;
          for (r = 0; r < h; r++) {
            var sr = r + ky - 1;
            if (sr < 0 || sr >= h) continue;
            var q0 = kx === 0 ? 1 : 0, q1 = kx === 2 ? w - 1 : w, ro = r * w, so = base + sr * w + kx - 1;
            for (q = q0; q < q1; q++) conv[ro + q] += wt * x[so + q];
          }
        }
      }
      for (py = 0; py < oh; py++) for (px = 0; px < ow; px++) {
        best = 0;
        for (r = 0; r < 2; r++) for (q = 0; q < 2; q++) { v = conv[(py * 2 + r) * w + px * 2 + q]; if (v > best) best = v; }
        y[(o * oh + py) * ow + px] = best;
      }
    }
    return y;
  }

  // feats: [98][40] log-mel. Dönen değer 0..1 arası olasılık.
  function wakeScore(model, feats) {
    var x = new Float32Array(WAKE_FRAMES * WAKE_BANDS), i, h = WAKE_FRAMES, w = WAKE_BANDS;
    for (i = 0; i < x.length; i++) x[i] = (feats[i] - model.mean[i % WAKE_BANDS]) / model.std[i % WAKE_BANDS];
    for (i = 0; i < 3; i++) { x = wakeLayer(model.convs[i], x, h, w); h >>= 1; w >>= 1; }
    var z = model.db, c, s, n = h * w;
    for (c = 0; c < 64; c++) { s = 0; for (i = 0; i < n; i++) s += x[c * n + i]; z += model.dw[c] * s / n; }
    return 1 / (1 + Math.exp(-z));
  }

  // Halka tampon + 100 ms'de bir puan; tetikten sonra 2 sn (örnek sayısıyla) susar.
  function wakeDetector(model) {
    var ring = new Float32Array(WAKE_N), total = 0, lastHit = -WAKE_REFRACTORY;
    return {
      push: function (samples) {
        var hit = false;
        for (var i = 0; i < samples.length; i++) {
          ring[total % WAKE_N] = samples[i];
          total++;
          if (total % WAKE_STEP || total < WAKE_N || total - lastHit < WAKE_REFRACTORY) continue;
          var win = new Float32Array(WAKE_N);
          for (var j = 0; j < WAKE_N; j++) win[j] = ring[(total + j) % WAKE_N];
          if (wakeScore(model, wakeLogMel(win)) >= model.threshold) { hit = true; lastHit = total; }
        }
        return hit;
      },
      reset: function () { ring.fill(0); total = 0; lastHit = -WAKE_REFRACTORY; },
    };
  }
`;
