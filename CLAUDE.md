# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Jarvis is a personal assistant for one university student (AGÜ, Kayseri) that talks over Telegram. The README is the user-facing manual (in Turkish). It lists every command and feature, so keep it in sync when behavior changes.

## Kurallar

- Her değişiklik ayrı bir dalda yapılır ve PR ile main'e alınır; main'e doğrudan push yapılmaz.
- Commit ve PR'dan önce testler çalıştırılır: `python -m unittest discover tests` ve `cd worker && node --test`
- `.env` ve hiçbir anahtar koda ya da sohbete yazılmaz; anahtarlar GitHub Secrets'ta durur.
- Kullanıcıya Türkçe ve kısa cevap ver.

## Commands

```bash
python -m unittest discover tests            # Python agents (stdlib only, no install needed)
python -m unittest tests.test_canvas_notifier # one Python test module
cd worker && node --test                     # Cloudflare Worker (node:test, no npm deps)
cd worker && node --test test/tram.test.js   # one worker test file
cd worker && node --test --test-name-pattern="komut ayrıştırma"   # by test name
python -m jarvis.agents.canvas_notifier      # run an agent locally (needs CANVAS_*/TELEGRAM_* env vars)
```

There is no build or lint step. Deployment happens only in CI. A push to `main` that touches `worker/**`, `scripts/deploy_worker.sh` or `deploy-worker.yml` runs the worker tests and then `scripts/deploy_worker.sh` (`wrangler@4 deploy`, uploads secrets, sets the Telegram webhook and the command menu). Do not deploy by hand.

## Architecture: two runtimes

**1. Python agents (`jarvis/`), run by GitHub Actions.** These are batch jobs: `canvas.yml` (Canvas and Zimbra IMAP mail every 10 min), `morning.yml` (08:00) and `evening.yml` (21:00). They use only the standard library. The exception is menu OCR, for which the workflow installs tesseract, pillow and numpy on demand. Every agent sends through `jarvis/channels/telegram.py`. Their memory of "already seen" events is a JSON file in `state/`, carried between runs by `actions/cache`. It is never committed. Tests point it elsewhere with `JARVIS_STATE_DIR`. When a new menu image arrives, `menu_import` commits `data/menu.json` to `main` from CI.

**2. The bot (`worker/`), a Cloudflare Worker on the free plan.** `src/index.js` is the hub:
- `fetch`: `/telegram` (a webhook checked against `WEBHOOK_SECRET`; the work runs in `waitUntil` and the handler answers `ok` at once), `/panel*` (the web panel / iPhone PWA), `/pc/*` (the Windows agent) and `/kestirme/<olay>?k=<key>` (iPhone Shortcuts automations: alarm stopped, arrived at school or home; `src/kestirme.js`, key in KV `kestirme:key`, answers with plain text the Shortcut can speak). `/kestirme/sor` is the "Hey Siri, Jarvis" endpoint: Siri's transcribed question goes through `appChat` like a panel message, and the reply comes back as speakable text (`speakable`/`spoken` in `src/ses.js`).
- `scheduled`: a 2-minute cron runs reminders, `runSchedule`, fitness booking, date scanning, quake, cargo, bus/tram crawling, the weather warning (`src/hava.js`, Open-Meteo, once at 07:00 for today and 21:00 for tomorrow, only when something notable is forecast), the initiative (`think`) and the 19:00 follow-ups in parallel. Each piece has its own `.catch`, so one failure does not stop the others.
- `runSchedule` makes the worker the real scheduler for the Python jobs. With `GH_TOKEN` (the `DISPATCH_TOKEN` secret) set, it fires `workflow_dispatch` on time, because GitHub's own cron can lag by hours. The workflow crons are only a fallback. The morning and evening jobs use an `actions/cache` marker so they send once a day. A cron fallback sends only inside the bot's own window (`jarvis/send_window.py`, which must match `MORNING_HOUR`/`MORNING_UNTIL`/`EVENING_HOUR` in `logic.js`; a test checks this). Without that check, a fallback that ran hours late used up the day's send at 02:00 and the real 21:00 run was skipped.
- Storage: KV (`env.KV`) uses prefixed keys such as `rem:` (one key per reminder), `mem:notes`, `fit:state`, `ai:*`, `sched:*`, `cache:*` and `panel:key`. Most modules export a `*_KEY` constant. The `PcHub` Durable Object (`src/pc.js`) holds the WebSocket to the PC agent, the panel chat log, Web Push subscriptions, the panel login lockout (the login code itself is derived from the panel key, `loginCode` in `panel.js`, so it stays fixed until `/panel yenile`) and a short-lived cache.
- The Python→worker bridge: `jarvis/recent_mail.py` writes `mail:recent` into KV through the Cloudflare REST API. That key must match `MAIL_KEY` in `worker/src/logic.js`. In the same way `jarvis/panel_inbox.py` queues every message the Canvas agent sends to Telegram under `panel:inbox` (`INBOX_KEY`, 1 h TTL, increasing `at` stamps); the cron's `relayInbox` reads it on every run but calls `PcHub` only with items under 15 min old, the `inbox` op in `PcHub` keeps the last relayed stamp so nothing is relayed twice, writes the new ones into the panel chat log and returns them for Web Push.

### The `ctx` object and commands

Every command handler is `cmdX(args, ctx) → reply` (an HTML string or `{photo, caption}`). `context(env)` in `index.js` builds `ctx`. Optional integrations (`ctx.ai`, `ctx.canvas`, `ctx.booked`, `ctx.dispatch`, `ctx.pc`, `ctx.webKey`, `ctx.cargoKey`) are `null` when their secret is missing. Handlers must check for that and reply "not set up" instead of throwing. Tests build fake `ctx` objects (`fakeKv()`, `send` collectors, fake `ai.chat`) rather than mocking `fetch` globally. Follow that pattern.

`runCommand` in `index.js` is the only dispatch table. It maps command names and their Turkish aliases to handlers.

### Natural language (`src/brain.js`)

The LLM (Workers AI, model in `wrangler.toml` `AI_MODEL`) never acts directly:
1. `plannerPrompt` + `PLAN_SCHEMA` (JSON mode) turn the message into actions from the fixed `ACTIONS` enum.
2. `toSteps` maps the actions to `run`/`say`/`confirm`/`reminder`/`rule` steps, which are ordinary slash commands sent through `runCommand`.
3. Destructive steps (delete, cancel, PC shutdown) become `confirm` and wait for "evet" (pending state in `ai:pending`, 10 min TTL).

When the AI is down, commands still work (`AI_DOWN` message).

The results of a natural-language message are not shown as raw command output. In `converse`, the text that run steps return (`done`) and that read steps return (`reads`) goes through `speakResults` in `sohbet.js`, which makes one chat-model call (`resultPrompt`) and gets a conversational reply. Confirm prompts, photos, private results and a full mail (`verbatim` steps) go out unchanged after that reply. If the chat model fails or there is not enough time left, the raw outputs are sent. No AI-written reply may suggest commands or internal action names (`NO_COMMANDS`, also in the planner and memory prompts); fixed texts that the brain itself writes (finder messages, `say` steps) follow the same rule. A planner `cevap` that still names an action (`leakedAction`, underscore names only) or a slash command is not sent and not kept; if the name is a parameter-free read (`LEAK_SAFE`), that action runs instead. Past Jarvis turns that name an action are hidden from the planner prompt, because the model repeats its earlier answers. A planner reply with no actions that only promises or refuses the job ("zaten gösterildi", "kontrol edeyim": `stalls`) triggers one retry with `RETRY_NOTE`; if the retry still only promises and asks nothing, `NOT_UNDERSTOOD` is sent. Before that retry, a plan with no actions falls back to `rescueAction`: a clear read request in the message itself ("kota ne durumda?", "kargom nerede?", "yarın yemekte ne var?", `RESCUE`: each entry has a `topic`, an `ask` and a `not` regex) runs that read, even if the planner chose chat. It fills the obvious parameter (today/tomorrow for `day` entries, never another day; the district for the pharmacy; the mail number; the tram stop name) and returns the action object. Messages with a change verb (`CHANGES`) are never guessed, and actions with side effects (ringing the phone) are not rescued. A short "evet" after a Jarvis question that offered to look something up (`offered`) rescues the previous user message. A bus question that names a stop number ("9. durak otobüsleri", "9. duraktayım", "durak 7548": `mentionedStop` in `bus.js`, `stopRescue`) runs `otobus` with that number when the planner chose chat or a web search about the stop. List positions come in many forms ("2.", "ikinci", "2. madde"); parse them with `listNumber` in `logic.js`. Names with Turkish case suffixes ("okula", "Cumhuriyet Meydanına") are matched through `stems`. A reply built from read data stays out of `ai:history`, like the data itself.

Open conversation goes a second way (`src/sohbet.js`). Whenever there are no actions, `chatAnswer` writes the reply in Jarvis's voice (a conversation partner that reads the mood, gives opinions and ties in what it knows; `chatPrompt`, `NO_DODGE`; the Iron Man butler phrases live in `PERSONA`), whether or not the planner set `sohbet: "evet"`; when it did not, the planner's short `cevap` (e.g. a question for missing info) goes in as `draft`. It makes a second, schema-free call through `ctx.ai.talk` (`aiTalk` in `index.js`, model `CHAT_MODEL`, falling back to `AI_MODEL` on error or empty output). That call carries the last 8 turns (`ai:history`, 2 h TTL, `/yeni` clears it) and a short user context: lessons, cached Canvas homework, Aklımda, matching memory notes. The planner still sees only the last 4 turns, cut to 300 chars. Models return text in different shapes (`response`, `choices[0].message.content`, `output`); always read it with `aiText` in `ai.js`.

Jarvis also speaks unasked. `src/inisiyatif.js` runs at 10:30, 14:00, 18:00 and 22:00 (skipping minutes that are multiples of 10, when the bus crawl spends subrequests, and skipping when 70% of the day's quota is used). It builds a plain-text snapshot (`snapshot`) and asks the model with `THINK_SCHEMA` whether to say something. The model mostly stays silent, and it never acts: suggestions are phrased as questions. The snapshot carries no mail contents, so outside text cannot steer an unsolicited message; links are stripped from the reply. The planner's optional `takip_soru`/`takip_tarih` fields capture plans the user mentions ("yarın hocaya mail atacağım"); `src/takip.js` asks about them at 19:00 on that day, together with Aklımda items older than 3 days. Messages Jarvis sends on its own are written to `ai:history` with `rememberOwn`, so a reply like "evet, kur" has context.

Voice: Whisper (`SPEECH_MODEL`) gets `vad_filter` and an `initial_prompt` built from the course codes (`speechHint` in `src/ses.js`); `cleanTranscript` drops its silence hallucinations. The panel's mic button only dictates: tap, speak, tap again, and `/panel/voice?yazi=1` returns the text, which goes into the input box; nothing is sent until the user presses send (a dictated message is posted with `sesli: true`, so `/panel/chat` also returns `say`). Only the conversation mode (a tap on the core) sends on silence: `/panel/voice` returns `say` (speakable text) and `end` (a goodbye like "teşekkürler", answered without the LLM). Workers AI has no Turkish TTS, so with `GOOGLE_TTS_KEY` the panel reads `say` aloud with Google's Chirp 3 HD Turkish voices (`cloudSpeech` in `src/ses.js`, at `SPEAKING_RATE`; `CLOUD_VOICES` comes to the page as `voices`). The page sends the chosen voice (`?ses=` on `/panel/voice`, `ses` in the chat body), so the MP3 comes back as `audio` in the same reply (`withAudio` in `panel.js`); `/panel/say` (base64 MP3) is only the fallback. Without the key, or when both fail, it falls back to the phone's own `speechSynthesis`. The `#mute` button in the top bar and the menu's `voiceReply` are one setting (`voiceOn`); when off, conversation mode shows the reply and listens again without speaking.

Every Workers AI call goes through `aiRun` in `index.js`, never `env.AI.run` directly. `aiRun` estimates the call's neurons (`src/kota.js`: reported `usage` tokens × `PRICES`, or a length-based guess) and adds them to a daily counter in `PcHub` (`aiuse` op, UTC day, so it resets at 03:00 TR like Cloudflare's free allocation). Crossing 80% sends one Telegram warning; error 3036 marks the day full. `/durum` shows the counter. When you change a model in `wrangler.toml`, add its price to `PRICES` (a test checks). The chat reply is markdown-lite, converted by `chatHtml` after `esc()`. If the chat call fails, the planner's short `cevap` is sent.

### Adding a feature end to end

A new bot capability usually touches all of these:
- a module in `worker/src/`
- a `runCommand` entry in `index.js`
- the `HELP` text in `logic.js`
- (for natural language) the `ACTIONS` enum, the planner prompt and `toSteps` in `brain.js`
- the `setMyCommands` list in `scripts/deploy_worker.sh`
- the README command table and the "Yapı" section
- a test file in `worker/test/`

Background work goes into the `scheduled` `Promise.all`. A new secret also has to be added to `deploy-worker.yml` env and to the `jq` secrets list in `deploy_worker.sh`.

### Panel and PC agent

- `src/panel.js` serves the panel's data API. `src/panel_page.js` is one large `String.raw` HTML/JS template, so do not use `${` in it. Its `PANEL_VERSION` is a hash of the page; `/panel/api` returns it as `v`, and an open page whose version differs reloads itself. Untrusted text (mail subjects and similar) must be rendered with `textContent`. The panel's secret key lives in the URL `#` fragment.
- The page looks like a device front panel: black, one ice-blue signal colour, hairline grids, square corners, Saira for text and Rajdhani for labels and numerals. The old round Jarvis core (`#core`) is drawn from particles on a canvas (`#coreCv`, the `core` module in the page script): rings, the seconds arc and the clock digits are particles on springs, the pointer scatters them, a tap sends a wave (a finger drag does not start the conversation: `core.dragged()`), and `core.text()` morphs the clock each minute. The core also looks around: `core.look()`/`away()` follow the mouse and the hovered cell (per-layer `DEPTH` parallax; the `AIM` marker and the scan arc lock onto the target), and `core.reach()` (clicks inside `#app`), `absorb()` (a sent message) and `emit()` (a new reply) draw particle streams on the full-page `#beamCv` overlay, whose loop runs only while a stream is alive. It draws only while visible (`wake()`), and `#clock` stays as a hidden fallback. It reacts to the `j-*` body classes and to the live mic level from `meter()` (`--lvl` and `core.level`). Below the core, the `.deck` grid of `.cell[data-go]` buttons (`renderDeck`) opens sections. The chat (`#chatlog`) is a transcript, not bubbles. On a phone, `body[data-mode]` switches between Panel and Konuşma (`setMode`; `showChat()` switches to Konuşma). Sections (`.panel`) open in `#sheet`: full screen on a phone, a right-hand drawer on screens ≥1100px, where the panel column sits fixed on the left and must fit without scrolling (`--core` shrinks with the viewport height). Views and sections change with transitions, so a closed sheet keeps its last `.panel.active`. On a phone a section grows out of the tapped cell and shrinks back into it: `morph()` in `go()` sets the sheet's closed `clip-path` (`--t`/`--r`/`--b`/`--l`) to the cell's box and `fly()` moves the `#morph` frame from the cell to the sheet. On wide screens (`wide()`) nothing crosses the chat: the drawer materializes in place. `core.make()` gathers particles on `#beamCv` into its edge, header line and corner marks while the sheet prints in top-down (CSS in the ≥1100px block), `core.unmake()` dissolves it, and a click inside the drawer sparks in place (`core.spark()`) instead of streaming from the core. A short look (`hold`, after a click, a sent message or a reply) ends in the idle gaze unless the pointer is on a cell (`over`). The core's functions share one scope, so a new helper must not reuse a name like `frame` (the draw loop); a test checks for duplicates. `.fresh` replays the section's entry animation for 1.4 s after it opens. The page ignores `prefers-reduced-motion` on purpose: the user wants the motion, and Chrome reports "reduce" whenever Windows' animation effects are off. `go()` keeps the view in `history.state` so the phone's back gesture closes a section. Element IDs that `panel.test.js` drives (`gate`, `gateText`, `app`, `core`, `mic`, `micState`, `voicePick`, `voiceReply`) must keep their names. `PANEL = "kapali"` in `wrangler.toml` closes the whole panel (`closedPanel` in `panel.js`).
- `pc/jarvis_pc.py` is the Windows agent. Users download it through `/pc bağla`. The worker fetches it from `raw.githubusercontent.com/.../main/pc/jarvis_pc.py` and fills in the `PAIRING = ""` line (`injectPairing`), so changes reach users only after they merge to `main`. Bump `VERSION` on protocol changes. It runs only allowlisted operations, never arbitrary commands. Keep it that way.

## Constraints that shape the code

- **Time zone:** all local time is Turkey, fixed UTC+3 with no DST. In JS, use `trToMs`, `trParts` and `dateKey` from `logic.js`, never the host's local time. In Python, use `LOCAL_TZ` from `canvas_notifier.py`. Quiet hours (00:00–07:00) are defined twice and must stay in sync: `QUIET_FROM`/`QUIET_UNTIL` in `jarvis/agents/canvas_notifier.py` and in `worker/src/logic.js`.
- **Cloudflare free-plan limits** explain many constants:
  - 50 subrequests per invocation (`MAX_COURSES`)
  - ~10 ms CPU (`MAX_PHOTO_BYTES`)
  - 1,000 KV `list` calls a day (the panel caches data for 3–10 min)
  - Telegram's 30 s retry window (`AI_TIMEOUT_MS`, PC `WAIT_MS`)
  - the daily Workers AI quota

  Keep new features inside these limits.
- **The repo is public:** Actions logs are world-readable. Never log mail subjects, addresses, account IDs or personal data. The worker's `console.*` output goes to Workers Logs (`[observability]` in `wrangler.toml`, private to the account, query strings redacted); the same rule applies there. `deploy_worker.sh` runs `::add-mask::` on IDs. Personal data such as the class schedule (`DERS_PROGRAMI`) lives only in secrets.
- **Telegram output** is `parse_mode: HTML`. Escape interpolated text with `esc()` (JS `logic.js`, Python `canvas_notifier.esc`). The Python sender falls back to plain text on a 400 error.
- **Language:** user-facing strings, code comments, test names, commit messages and branch names are all in Turkish. Commits use a short subject, often `Area: what changed` (e.g. `Tramvay: her peronu gittiği yönle göster`), plus an explanatory body. Branch names are short Turkish slugs (e.g. `tram-yon`).
- Bus/tram (`bus.js`, `tram.js`) and pharmacy (`pharmacy.js`) scrape unofficial site endpoints. When they break, the fix is usually in the request shape (headers, cookies, body), and the tests capture the expected request.
