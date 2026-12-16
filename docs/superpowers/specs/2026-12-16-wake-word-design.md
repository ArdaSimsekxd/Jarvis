# "Jarvis" wake word: design

Date: 2026-12-17 · Status: draft, waiting for owner approval

## Intent and why

The panel runs full screen in its own Edge window on the owner's right
monitor (`jarvis_ekran.ps1`, which starts Edge with its own profile and
`--autoplay-policy=no-user-gesture-required`). Today a conversation starts only
when the owner taps the core (`coreTap()` in `worker/src/panel_page.js`), which
then records through `getUserMedia` and sends the clip to Whisper on Workers AI.

The owner wants two things:

1. **Learn how a small speech model is built end to end** by watching Claude
   build one: data, features, a CNN, training, evaluation and running it on a
   device. Claude does all of the work. The owner learns from the finished
   code, the commits and the measured results, not from lessons or exercises.
2. **Start Jarvis hands free** by saying "Jarvis" at the right screen, instead
   of reaching for the mouse.

Success: saying "Jarvis" at the desk starts the same conversation a tap starts,
without Jarvis waking up on its own often enough to be annoying, and the owner
can follow how each stage works by reading the repo.

## Goals

- A small CNN wake-word detector built from scratch (log-mel features + CNN),
  trained in PyTorch, for the word "Jarvis" as the owner pronounces it in
  Turkish (close to "Cervis").
- Inference inside the panel page in plain JavaScript, with no new runtime
  dependency.
- A measured result: miss rate and false wakes per hour, computed by a
  streaming evaluation that behaves like the JS detector.
- Code the owner can read to understand the pipeline: one module per stage,
  each with a short comment on why it is built that way, and a results table.

## Non-goals

- Lessons, exercises or skeletons for the owner to fill in (owner's decision).
- iPhone or Telegram. Always-on microphone in iPhone Safari is not practical.
  This is for the desktop panel only.
- Saying the command in the same breath ("Jarvis, hava nasıl"). In the first
  version the owner says "Jarvis", the core reacts, then the owner speaks
  (owner's decision). Handing the detector's audio to the recorder is a
  possible follow-up.
- Recognising who is speaking (speaker verification).
- More than one wake word, or a user-configurable word.
- Quantization (int8) or other model compression. Possible follow-up.
- Changing what happens after the conversation starts (recording, Whisper,
  replies stay as they are).

## Anti-goals (failure even if it works technically)

- Jarvis waking up by itself during normal speech, video or music often
  enough that the owner turns it off.
- Any audio leaving the computer before the wake word is detected.
- Breaking or slowing the existing tap-to-talk flow, or the phone panel.
- Adding a third-party script or CDN to the panel page, which carries the
  login key.
- Adding non-stdlib dependencies to Jarvis's Python side (`jarvis/`, `pc/`).
- Publishing the model trained on the owner's voice in the public Jarvis repo.

## Constraints

- Budget zero. Free tools only (PyTorch on the owner's CPU, optional Kaggle).
- The Jarvis repo is public. The panel page is one self-contained script
  served by the Worker (`worker/src/panel_page.js`). No asset binding exists in
  `wrangler.toml`.
- The panel opens the microphone with
  `{ channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }`.
  Live audio goes through this browser processing.
- Laptop CPU must stay comfortable: the detector runs continuously.
- The owner has to record their own voice and desk audio once (about 100
  "Jarvis" clips and some ordinary speech). Claude prepares the page and the
  script; the recording itself cannot be automated.

## Approaches considered

1. **Pretrained audio embedding + small classifier (openWakeWord style).**
   Fast and accurate, but most of the model arrives pretrained, so it shows
   little of how such a model is built. Rejected as the main path. Kept as an
   optional comparison at the end.
2. **Small CNN from scratch, trained in Python, inference in hand-written JS.**
   Chosen by the owner. Every stage is visible in the code. Fits the panel's
   no-dependency style.
3. Runtime variants for approach 2 that were rejected:
   - onnxruntime-web or TensorFlow.js: third-party script on the page that holds
     the login key, and around 10 MB extra download.
   - Running the model in the Python PC agent: breaks the single-file
     Telegram install, and the microphone would have to be shared with Edge.

## Decided design

### Two repositories

- **New private repo `jarvis-wake`** (owner's GitHub): data tools, features,
  model, training, evaluation, export, the upload script and a results table.
  Python with PyTorch, numpy, soundfile, edge-tts. Recordings live in an
  ignored `data/` folder and are never committed.
- **Jarvis repo**: the JS detector inside the panel, the weights route and
  tests. No Python training code and no weights (owner's decision).

### Where the weights live (owner's decision)

`jarvis-wake` has an upload script that writes the exported weights JSON into
Cloudflare KV under one key (for example `wake:model`) with `wrangler kv key put`.
The Worker serves that key from a panel route behind the panel login. When the
key is missing, the panel hides the wake-word toggle. Deploys of Jarvis do not
touch the key.

### Audio and features (Claude's call)

- 16 kHz mono, float32.
- Window 1.0 s. Frame 25 ms (400 samples), hop 10 ms (160 samples), Hann
  window, FFT size 512, 40 mel bands (approximately 20 Hz to 7.6 kHz),
  `log(mel + 1e-6)`. Gives 98 frames × 40 bands per window.
- Per-band mean/variance normalisation with statistics computed on the
  training set and exported with the weights.

### Model (Claude's call)

Three blocks of `Conv2d 3×3 → BatchNorm → ReLU → MaxPool 2×2` with 16, 32, 64
channels, then global average pooling, then `Linear(64 → 1)` and a sigmoid.
Roughly 25k parameters. BatchNorm is folded into the convolutions at export so
the JS side only needs conv, ReLU, max-pool, average and one dense layer.

### Data

- **Positives, synthetic**: "Jarvis" and close spellings ("Cervis", "Carvis")
  spoken by Edge's Turkish neural voices through `edge-tts`, with varied rate
  and pitch.
- **Positives, real**: about 100 recordings of the owner saying "Jarvis" at
  the desk, at different distances, volumes and times of day.
- **Negatives**: the owner reading ordinary Turkish text; confusable words
  ("servis", "ceviz", "cevap", "Paris", "Davis"); Turkish speech from a free
  corpus; music; room noise; recordings of what usually plays at the desk
  (videos, games).
- **Recording**: a small local HTML page in `jarvis-wake/record/` opened in
  Edge, using exactly the panel's `getUserMedia` constraints, saving 16 kHz WAV
  files.
- **Augmentation**: noise mixing at 0–20 dB SNR, gain change, time shift
  inside the window.
- **Browser processing mismatch** (Claude's call): synthetic and corpus audio
  stay clean, so they do not match the browser's echo cancellation, noise
  suppression and auto gain. We accept that for training volume. Every test
  and threshold number comes only from audio recorded through the record page,
  and the desk negatives are recorded through it too. If real-audio scores lag
  far behind, a sample of the synthetic clips is played through the speakers
  and re-recorded.
- **Split**: the test set comes from recording sessions not used in training
  (a different day), so the score reflects new audio, not memory.

### Evaluation

- Offline, in Python, streaming like the JS detector: slide a 1 s window every
  100 ms over long recordings, apply the threshold and a 2 s refractory period
  after each detection.
- Metrics: miss rate on held-out real positives; false wakes per hour on at
  least 1 hour of negative audio that includes the owner's own speech and
  desk audio.
- Targets: miss rate under 10 % at desk distance, and at most 1 false wake
  per hour. The threshold is chosen from these curves.
- Each model version gets one row in `jarvis-wake/RESULTS.md`: data used,
  miss rate, false wakes per hour, threshold.

### Panel integration

- A menu toggle "Uyandırma sözü" in the panel, off by default and stored in
  `localStorage`. Shown only when `getUserMedia` exists, the device is not a
  phone and the weights route returns a model.
- When on, the panel keeps one microphone stream open and runs the detector
  every 100 ms over the last 1 s of audio.
- On detection it calls the same entry point as a tap (`coreTap()`), with the
  existing visual feedback. The owner then speaks as after a tap.
- The detector pauses while a conversation or recording is active, while
  Jarvis is speaking, and when the page is hidden.
- After a wake, a "yanlış uyandı" button saves the last 3 s of audio as a WAV
  download on the computer, for retraining. Nothing is uploaded.
- Parity test in `worker/test`: the JS log-mel and JS forward pass must match
  Python outputs saved as fixtures, within a small tolerance. The fixtures use
  a small random-weight model and a synthetic tone, not the owner's voice, so
  they can live in the public repo.

### Stages

1. `jarvis-wake` repo, recording page, TTS generation, corpus download.
2. Owner records positives and negatives with the page (one sitting, plus a
   second session on another day for the test set).
3. Features, model, training, streaming evaluation, threshold.
4. Export and KV upload script.
5. JS detector, weights route, parity tests, panel toggle, "yanlış uyandı".
6. Live use at the desk for a few days; retrain with saved false wakes added
   as negatives.
7. Optional: an openWakeWord-style model on the same data, compared with the
   same evaluation.

If the targets are not met after a few rounds (Claude's call): stage 5 still
ships, behind the toggle that is off by default, with a stricter threshold. The
project counts as done when the targets are met or the owner decides the
result is good enough.

## Left to the builder

- Exact file layout in `jarvis-wake` beyond `record/`, `data/`, `RESULTS.md`.
- Which free Turkish speech and noise corpus to download, given license and
  size.
- Whether to use `ScriptProcessorNode` (as the panel does today) or an
  `AudioWorklet` for the always-on stream.
- The panel route name for the weights.
