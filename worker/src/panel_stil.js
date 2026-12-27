// Panelin bütün CSS'i (<style> içi); kart stilleri kendi dosyalarından gelir.
// panel_page.js'deki PANEL_HTML'in bir parçası; olduğu gibi yerine konur. String.raw: `${` yalnız parça eklemek için.
import { FITNESS_STYLE } from "./fitness_card.js";
import { BUS_STYLE } from "./bus_card.js";
import { GUN_STYLE } from "./gun_paneli.js";
export const PANEL_STYLE = String.raw`:root {
  /* Stalker paleti: siyaha yakın zemin, koyu kızıl çizgiler, tek sinyal rengi kan kırmızısı (--sig).
     --red tehlike rengidir; sinyalle karışmasın diye turuncuya kaçar */
  --bg: #080304; --cell: #12070A; --cell-2: #1A0A0E; --side: #050203;
  --line: #2C0D13; --line-2: #48131B;
  --text: #F3E8E8; --text-2: #C6A1A4; --text-3: #9E7477;
  --sig: #FF3040; --sig-dim: rgba(255, 48, 64, .12); --sig-line: rgba(255, 48, 64, .45); --sig-ink: #160204;
  --grid: rgba(255, 48, 64, .045);
  --amber: #E6AE4C; --red: #FF8040;
  /* Saira: okunaklı ama teknik metin yazısı. Rajdhani: etiketler, tuşlar ve rakamlar (HUD yazısı). Michroma: yalnızca JARVIS adı */
  --sans: "Saira", system-ui, -apple-system, "Segoe UI", sans-serif;
  --hud: "Rajdhani", "Saira", system-ui, sans-serif;
  --wide: "Michroma", "Eurostile", "Saira", sans-serif;
  --ease: cubic-bezier(.4, 0, .2, 1);
  --out: cubic-bezier(.16, 1, .3, 1);       /* hızlı başlar, yumuşak durur: açılan ve gelen her şey */
  --spring: cubic-bezier(.34, 1.45, .64, 1); /* hafif taşar: basılan tuşlar */
  --morph: cubic-bezier(.65, .05, .25, 1);   /* yavaş başlar, akar, yumuşak durur: görünüm ve bölüm geçişleri */
  --dur: .62s;
  --col: 720px;
  --pad: max(14px, calc((100% - var(--col)) / 2));
  --lvl: 0;
  /* Jarvis'in boyu: kısa ekranda göstergelere yer kalsın diye küçülür */
  --core: clamp(180px, calc(100vh - 600px), min(62vw, 260px));
}
* { box-sizing: border-box; }
/* Kaydırma çubuğu hiç görünmez (Windows'taki gri, oklu çubuk panelin koyu zeminine uymuyor); kaydırma yine çalışır */
* { scrollbar-width: none; }
*::-webkit-scrollbar { display: none; width: 0; height: 0; }
html { -webkit-text-size-adjust: 100%; }
html, body { margin: 0; height: 100%; }
body { overflow: hidden; color: var(--text);
  background: radial-gradient(ellipse 70% 60% at 50% 38%, rgba(150, 12, 26, .32), rgba(150, 12, 26, 0) 70%),
    linear-gradient(var(--grid) 1px, transparent 1px) 0 0 / 40px 40px, linear-gradient(90deg, var(--grid) 1px, transparent 1px) 0 0 / 40px 40px, var(--bg); font: 400 15px/1.5 var(--sans); -webkit-font-smoothing: antialiased; }
a { color: var(--sig); text-decoration: underline; text-decoration-color: var(--sig-line); text-underline-offset: 3px; transition: text-decoration-color .2s var(--ease); }
a:hover { text-decoration-color: var(--sig); }
:focus-visible { outline: 2px solid var(--sig); outline-offset: 2px; }
.hidden { display: none !important; }
svg.i { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; flex: 0 0 auto; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes fade { from { opacity: 0; } }
dialog[open]::backdrop { animation: fade .85s ease both; }
@keyframes rise { from { opacity: 0; transform: translateY(12px); } }
@keyframes vanish { to { opacity: 0; transform: scale(.97) translateY(-6px); filter: blur(3px); } }
#app .ak.gone, #app .list > li.gone { animation: vanish .55s var(--out) forwards; pointer-events: none; }
@keyframes drop { from { opacity: 0; transform: translateY(-8px) scale(.98); } }
@keyframes grow { from { transform: scaleX(0); } }
@keyframes pop { from { opacity: 0; transform: scale(.85); } }
/* Küçük etiketler: cihaz ön panelindeki baskı yazıları gibi */
.lab { font: 600 11.5px/1.2 var(--hud); letter-spacing: .16em; text-transform: uppercase; color: var(--text-3); transition: color .25s var(--ease); }

/* ---------- tuşlar ve kutular: keskin köşe, ince çizgi, tek renk vurgu; basınca hafifçe çöker ---------- */
button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 16px; cursor: pointer;
  font: 600 13.5px/1.2 var(--hud); letter-spacing: .08em; color: var(--text); background: var(--cell); border: 1px solid var(--line-2); border-radius: 3px;
  transition: background-color .18s var(--ease), border-color .18s var(--ease), color .18s var(--ease), box-shadow .25s var(--ease), transform .22s var(--spring);
  touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
button:hover { border-color: var(--text-3); }
button:active { background: var(--cell-2); transform: scale(.96); transition-duration: .06s; }
button:disabled { opacity: .4; cursor: default; transform: none; }
button.primary { background: var(--sig); border-color: var(--sig); color: var(--sig-ink); }
button.primary:hover { box-shadow: 0 0 0 4px var(--sig-dim); }
.mini { min-height: 34px; padding: 0 11px; font-size: 12px; letter-spacing: .14em; text-transform: uppercase; background: transparent; white-space: nowrap; flex: 0 0 auto; }
.mini:hover { color: var(--sig); border-color: var(--sig-line); }
.mini.warn { color: var(--red); border-color: var(--red); animation: pop .3s var(--spring); }
.mini.wide { display: flex; width: 100%; margin-top: 14px; min-height: 44px; }
@media (pointer: coarse) { .mini { min-height: 40px; } }
input[type=text], input[type=date], input[type=number], input[type=time] { min-width: 0; min-height: 48px; padding: 0 14px; font: 400 16px var(--sans); color: var(--text);
  background: var(--cell); border: 1px solid var(--line-2); border-radius: 3px; outline: none; color-scheme: dark;
  transition: border-color .2s var(--ease), box-shadow .3s var(--ease); }
input::placeholder { color: var(--text-3); }
input[type=text]:focus, input[type=date]:focus, input[type=number]:focus, input[type=time]:focus { border-color: var(--sig-line); box-shadow: 0 0 0 3px var(--sig-dim); }
.dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--text-3); flex: 0 0 auto; transition: background-color .3s var(--ease), box-shadow .3s var(--ease); }
.dot.on { background: var(--sig); box-shadow: 0 0 0 3px var(--sig-dim); animation: beat 2.4s ease-in-out infinite; }
.dot.off { background: var(--red); }
@keyframes beat { 50% { box-shadow: 0 0 0 5px rgba(255, 48, 64, 0); } }

/* ---------- küçük Jarvis (üst şerit, giriş ekranı) ---------- */
.jx { width: 26px; height: 26px; flex: 0 0 auto; overflow: visible; }
.jx-r { fill: none; stroke: var(--text-3); stroke-width: 2.4; stroke-dasharray: 1 2.665; }
.jx-a { fill: none; stroke: var(--sig); stroke-width: 2.4; stroke-linecap: round; }
.jx-s { transform-origin: 16px 16px; animation: spin 4.5s linear infinite; }
.jx-c { fill: var(--sig); transform-origin: 16px 16px; animation: breathe 2.8s ease-in-out infinite alternate; }
@keyframes breathe { from { transform: scale(.8); opacity: .75; } to { transform: scale(1.08); opacity: 1; } }
body.j-think .jx-s { animation-duration: .8s; }
body.j-listen .jx-c { animation-duration: .45s; }
body.j-off .jx-a { stroke: var(--text-3); }
body.j-off .jx-c { fill: var(--text-3); }

/* ---------- büyük Jarvis: parçacıklardan çizilir (tuval), saat ve durum yazısı üstünde ---------- */
.core { position: relative; display: block; width: var(--core); height: var(--core); min-height: 0; margin: 0 auto; padding: 0;
  border: 0; border-radius: 50%; background: none; color: var(--text); touch-action: none; -webkit-user-select: none; user-select: none; }
.core:hover { border: 0; }
.core:active { background: none; transform: scale(.985); }
.core:focus-visible { outline-offset: 6px; }
.halo { position: absolute; inset: -8%; border-radius: 50%; pointer-events: none;
  background: radial-gradient(closest-side, rgba(255, 48, 64, .11) 55%, rgba(255, 48, 64, 0) 100%); animation: halo 4.2s ease-in-out infinite alternate; }
@keyframes halo { from { opacity: .45; transform: scale(.96); } to { opacity: 1; transform: scale(1.02); } }
body.j-think .halo, body.j-listen .halo { animation-duration: .9s; }
body.j-off .halo { opacity: .25; animation: none; }
/* Tuval Jarvis'ten büyüktür: savrulan parçacıklar kenarda kesilmesin */
.core canvas { position: absolute; left: -10%; top: -10%; width: 120%; height: 120%; pointer-events: none; }
.clock { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-62%); text-align: center; pointer-events: none;
  font: 700 calc(var(--core) * .2)/1 var(--hud); letter-spacing: .02em; color: var(--text); }
.core.cv .clock { opacity: 0; }   /* parçacıklar çizerken saat yazısı yalnızca yedek */
.cstate { position: absolute; left: 0; right: 0; top: 61%; text-align: center; pointer-events: none;
  font: 600 11px var(--hud); letter-spacing: .26em; margin-right: -.26em; text-transform: uppercase; color: #ff8589; text-shadow: 0 1px 4px #000, 0 0 8px #000; transition: color .3s var(--ease); }
.cstate.swap { animation: swap .5s var(--out); }
@keyframes swap { from { opacity: 0; letter-spacing: .6em; } }
body.j-off .cstate { color: var(--red); }

/* ---------- uygulama: üst şerit, görünüm seçici ---------- */
#app { position: fixed; left: 0; right: 0; top: 0; height: 100vh; height: 100dvh; display: flex; flex-direction: column; }
/* Açılış animasyonu burada katman açar: z-index olmazsa menü ana ekranın altında kalır, düğmelerine basılamaz */
.top { position: relative; z-index: 40; flex: 0 0 auto; padding: calc(6px + env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) 6px max(10px, env(safe-area-inset-left)); border-bottom: 1px solid var(--line);
  animation: drop .6s var(--out) both; }
.topin { display: flex; align-items: center; gap: 10px; max-width: calc(var(--col) + 40px); margin: 0 auto; }
.minicore { width: 44px; min-height: 44px; padding: 0; border: 0; background: none; border-radius: 50%; }
.minicore:hover { border: 0; background: var(--cell); }
.ident { flex: 1 1 auto; min-width: 0; }
.brand { font: 400 12px/18px var(--wide); letter-spacing: .34em; color: var(--text); }
.state { display: flex; align-items: center; gap: 7px; font: 600 12px/16px var(--hud); letter-spacing: .12em; text-transform: uppercase; color: var(--text-2); transition: color .3s var(--ease); }
.state span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
body.j-listen .state, body.j-think .state, body.j-talk .state { color: var(--sig); }
.mute { flex: 0 0 auto; width: 44px; min-height: 44px; padding: 0; border: 0; background: none; border-radius: 3px; color: var(--text); }
.mute:hover { border: 0; background: var(--cell); }
.mute .no, .mute.off .on { display: none; }
#agendaBell.nodevice { position: relative; color: var(--amber); }
#agendaBell.nodevice::after { content: "!"; position: absolute; right: 4px; bottom: 6px; width: 14px; height: 14px; border-radius: 50%; background: var(--amber); color: #000; font: 700 10px/14px var(--hud); text-align: center; }
.mute.off .no { display: inline; }
.mute.off { color: var(--text-3); }
.sys { position: relative; flex: 0 0 auto; }
.sys summary { list-style: none; cursor: pointer; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 3px; color: var(--text); -webkit-tap-highlight-color: transparent; transition: background-color .2s var(--ease); }
.sys summary::-webkit-details-marker { display: none; }
.sys summary svg path { transition: transform .3s var(--out); transform-origin: 12px 12px; }
.sys[open] summary { background: var(--cell-2); }
.sys[open] summary svg path:first-child { transform: translateY(4px) rotate(45deg); }
.sys[open] summary svg path:last-child { transform: translateY(-4px) rotate(-45deg); }
.syspanel { max-height: calc(100dvh - 100px); overflow-y: auto; position: absolute; right: 0; top: calc(100% + 6px); z-index: 50; width: 268px; padding: 6px; display: grid; gap: 1px; transform-origin: top right;
  background: var(--cell); border: 1px solid var(--line-2); border-radius: 3px; box-shadow: 0 1px 2px rgba(0, 0, 0, .4), 0 16px 40px rgba(0, 0, 0, .55); animation: drop .28s var(--out); }
.syspanel > * { animation: rise .35s var(--out) both; }
.syspanel > :nth-child(2) { animation-delay: .03s; } .syspanel > :nth-child(4) { animation-delay: .06s; } .syspanel > :nth-child(5) { animation-delay: .09s; }
.syspanel > :nth-child(6) { animation-delay: .12s; } .syspanel > :nth-child(7) { animation-delay: .15s; } .syspanel > :nth-child(8) { animation-delay: .18s; }
.sysrow { display: flex; align-items: center; gap: 10px; padding: 8px 10px; font: 600 12px var(--hud); letter-spacing: .14em; text-transform: uppercase; color: var(--text-2); }
.syspanel hr { border: 0; border-top: 1px solid var(--line); margin: 4px 0; }
.syspanel button { width: 100%; justify-content: flex-start; text-align: left; border-color: transparent; background: none; font: 400 14.5px var(--sans); letter-spacing: 0; box-shadow: inset 0 0 0 var(--sig); }
.syspanel button:hover { background: var(--cell-2); border-color: transparent; box-shadow: inset 2px 0 0 var(--sig); padding-left: 20px; }
.syspanel button { transition: background-color .18s var(--ease), box-shadow .25s var(--out), padding-left .25s var(--out), transform .22s var(--spring); }
.foot { margin: 6px 10px 4px; font: 500 12px/1.4 var(--hud); letter-spacing: .03em; color: var(--text-3); }

/* Görünüm seçici: altındaki çizgi seçilen sekmeye kayar */
.modes { position: relative; flex: 0 0 auto; display: flex; gap: 4px; padding: 0 max(6px, env(safe-area-inset-left)); border-bottom: 1px solid var(--line); }
.modes button { position: relative; width: 112px; min-height: 42px; padding: 0; border: 0; border-radius: 0; background: none; color: var(--text-3); font-size: 12.5px; letter-spacing: .18em; text-transform: uppercase; }
.modes button:hover { color: var(--text); border: 0; background: none; }
.modes button:active { transform: none; }
.modes button.on { color: var(--text); }
.modes button.unread::after { content: ""; position: absolute; top: 10px; right: 10px; width: 6px; height: 6px; border-radius: 50%; background: var(--sig); animation: pop .4s var(--spring), beat 1.6s ease-in-out infinite; }
.mbar { position: absolute; left: max(6px, env(safe-area-inset-left)); bottom: -1px; width: 112px; height: 2px; background: var(--sig); pointer-events: none;
  transition: transform .45s var(--out); }
body[data-mode=konusma] .mbar { transform: translateX(116px); }

/* ---------- panel görünümü: Jarvis ve gösterge ızgarası; Konuşma'ya geçerken yana kayar ---------- */
.stage { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; overflow: clip; }   /* clip: odak kayınca bölüm yana kayıp öyle kalmasın */
.home, .log { transition: transform var(--dur) var(--morph), opacity .45s var(--ease), visibility 0s linear 0s; }
.home { position: absolute; inset: 0; display: flex; flex-direction: column; overflow-y: auto; overscroll-behavior: contain; }
body[data-mode=konusma] .home, body[data-mode=panel] .log { opacity: 0; visibility: hidden; pointer-events: none;
  transition: transform var(--dur) var(--morph), opacity .3s var(--ease), visibility 0s linear var(--dur); }
body[data-mode=konusma] .home { transform: translateX(-24%); }
body[data-mode=panel] .log { transform: translateX(24%); }
/* Telefonda bölüm açılınca panel geride hafifçe küçülür ve kararır */
body[data-mode=panel][data-view=sheet] .home { transform: scale(.95); opacity: .25; }
.hero { flex: 0 0 auto; padding: 14px 16px 14px; text-align: center; }
.quickActions { display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.quickActions .mini { color: var(--sig); border-color: var(--sig-line); }
.quickActions .mini:hover, .quickActions .mini:focus-visible { background: var(--sig-dim); border-color: var(--sig); }
@media (pointer: coarse) { .quickActions .mini { min-height: 44px; } }
@media (max-width: 410px) {
  .quickActions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 280px; margin-inline: auto; }
  .quickActions #guideNow { grid-column: 1 / -1; }
}
.greet { margin: 12px 0 2px; font: 300 21px/1.25 var(--sans); letter-spacing: -.005em; animation: rise .7s var(--out) both .15s; }
.date { font: 600 12px var(--hud); letter-spacing: .18em; text-transform: uppercase; color: var(--text-3); animation: rise .7s var(--out) both .22s; }
/* Izgara: hücreler arasındaki 1 piksellik boşluktan alttaki çizgi rengi görünür; boş kalan yüksekliği doldurur */
.deck { flex: 1 0 auto; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); grid-auto-rows: minmax(78px, 1fr); gap: 1px; width: 100%; max-width: calc(var(--col) + 2px); margin: 0 auto;
  background: var(--line); border-top: 1px solid var(--line); }
.cell { position: relative; grid-column: span 2; display: flex; flex-direction: column; align-items: flex-start; justify-content: space-between; gap: 6px; min-width: 0; min-height: 0;
  padding: 11px 13px; text-align: left; border: 0; border-radius: 0; background: var(--bg); font: inherit; letter-spacing: 0; color: var(--text); overflow: hidden;
  animation: boot .7s var(--out) both; transition: background-color .25s var(--ease), transform .22s var(--spring); }
.cell:hover { background: var(--cell); border: 0; }
.cell:active { transform: scale(.975); background: var(--cell-2); }
.cell.on { background: var(--cell-2); }
.cell.on .lab { color: var(--sig); }
.cell.w3 { grid-column: span 3; }
.cell.w4 { grid-column: span 4; }
/* Seçilen hücrenin üstünde soldan sağa bir çizgi uzar */
.cell::before { content: ""; position: absolute; left: 0; top: 0; width: 100%; height: 2px; background: var(--sig); transform: scaleX(0); transform-origin: left; transition: transform .5s var(--out); }
.cell.on::before { transform: scaleX(1); }
/* Üzerine gelince dört köşede nişangâh işaretleri belirir */
.cell::after { content: ""; position: absolute; inset: 6px; pointer-events: none; opacity: 0; transform: scale(1.06); transition: opacity .2s var(--ease), transform .35s var(--out);
  background: linear-gradient(var(--sig), var(--sig)) left top / 9px 1px no-repeat, linear-gradient(var(--sig), var(--sig)) left top / 1px 9px no-repeat,
    linear-gradient(var(--sig), var(--sig)) right top / 9px 1px no-repeat, linear-gradient(var(--sig), var(--sig)) right top / 1px 9px no-repeat,
    linear-gradient(var(--sig), var(--sig)) left bottom / 9px 1px no-repeat, linear-gradient(var(--sig), var(--sig)) left bottom / 1px 9px no-repeat,
    linear-gradient(var(--sig), var(--sig)) right bottom / 9px 1px no-repeat, linear-gradient(var(--sig), var(--sig)) right bottom / 1px 9px no-repeat; }
/* Fareyle üstüne gelince işaretler önce parçacıklardan kurulur (core.corners), çizgiler onlar inince belirir */
@media (hover: hover) { .cell:hover::after { opacity: .75; transform: none; transition: opacity .25s var(--ease) .2s, transform .35s var(--out) .2s; } .cell:hover .lab { color: var(--text-2); } }
.cell:focus-visible { outline-offset: -3px; }
@keyframes boot { 0% { opacity: 0; transform: translateY(14px); } 45% { opacity: .7; } 55% { opacity: .25; } 70% { opacity: 1; } 100% { opacity: 1; transform: none; } }
.cell:nth-child(2) { animation-delay: .05s; } .cell:nth-child(3) { animation-delay: .1s; } .cell:nth-child(4) { animation-delay: .15s; }
.cell:nth-child(5) { animation-delay: .2s; } .cell:nth-child(6) { animation-delay: .25s; } .cell:nth-child(7) { animation-delay: .3s; }
.cell:nth-child(8) { animation-delay: .35s; } .cell:nth-child(9) { animation-delay: .4s; }
.big { display: block; max-width: 100%; font: 700 34px/1 var(--hud); letter-spacing: .02em; font-variant-numeric: tabular-nums; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: clip; transition: color .4s var(--ease); }
.big.word { font: 500 15px/1.3 var(--sans); letter-spacing: 0; white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.big.mid { font-size: 26px; }   /* "85/100" telefonda üçte bir genişliğe sığsın */
.big.dim { color: var(--text-3); }
.big.now, .big.soon { color: var(--sig); }
.big.late { color: var(--red); }
/* Değer değişince yeni değer aşağıdan yuvarlanarak gelir */
.big.blip { animation: roll .6s var(--out); }
@keyframes roll { from { opacity: 0; transform: translateY(60%); filter: blur(3px); } }
.csub { max-width: 100%; font: 500 12.5px/1.35 var(--hud); letter-spacing: .03em; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color .4s var(--ease); }
.csub.late { color: var(--red); }
.csub.soon { color: var(--amber); }
.csub.yeni { color: var(--sig); }

/* ---------- konuşma görünümü: kayıt defteri. Solda kim ve saat, sağda yazı ---------- */
.log { position: absolute; inset: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; padding: 6px var(--pad) 14px; }
.log::before { content: ""; flex: 1 0 0; }   /* kısa konuşmada satırlar yazma çubuğunun üstünde durur */
.line { display: grid; grid-template-columns: 70px minmax(0, 1fr); column-gap: 12px; padding: 9px 0; }
.line.me { margin-top: 8px; padding-top: 15px; border-top: 1px solid var(--line); }
.day + .line.me { margin-top: 0; border-top: 0; padding-top: 9px; }
.who { display: flex; flex-direction: column; gap: 1px; padding-top: 2px; font: 600 12px/1.45 var(--hud); letter-spacing: .14em; text-transform: uppercase; color: var(--text-3); }
.line .who b { font-weight: 700; }
.line .shot { display: block; margin-top: 8px; width: 100%; max-width: 560px; aspect-ratio: 16 / 9; object-fit: contain; background: var(--sig-dim); border: 1px solid var(--line); cursor: zoom-in; }
.line.bot .who b { color: var(--sig); }
.who time { letter-spacing: .06em; }
.txt { min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.55; }
.line.me .txt { color: var(--text-2); }
.line.me .txt a { color: var(--text-2); }
.txt b, .txt strong { font-weight: 600; }
.txt code { font: 600 14.5px var(--hud); color: var(--sig); }
.line.wait .txt { color: var(--text-2); }
.line.wait .txt::after { content: ""; display: inline-block; width: .55em; height: 1.05em; margin-left: 4px; vertical-align: -.15em; background: var(--sig); animation: caret 1s steps(1) infinite; }
@keyframes caret { 50% { opacity: 0; } }
/* Yeni satır aşağıdan kayarak gelir; Jarvis'in cevabı yukarıdan aşağı satır satır basılır */
.line.new { animation: rise .45s var(--out) both; }
.line.new .who { animation: fade .5s var(--ease) both .05s; }
.line.bot.new .txt { animation: print .5s steps(8) both .08s; }
@keyframes print { from { clip-path: inset(0 0 100% 0); } to { clip-path: inset(0 0 0 0); } }
.day { display: flex; align-items: center; gap: 10px; margin: 16px 0 6px; font: 600 12px var(--hud); letter-spacing: .18em; text-transform: uppercase; color: var(--text-3); }
.day::before, .day::after { content: ""; flex: 1 1 auto; height: 1px; background: var(--line); animation: grow .8s var(--out) both; }
.day::before { transform-origin: right; }
.day::after { transform-origin: left; }

/* ---------- alt şerit: durum satırı, Otobüs/Tramvay tuşları, yazma çubuğu, mikrofon ---------- */
.dock { flex: 0 0 auto; border-top: 1px solid var(--line); padding: 8px max(12px, env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  animation: rise .6s var(--out) both .1s; }
.dockin { max-width: var(--col); margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
#micState { font: 600 13px/1.45 var(--hud); letter-spacing: .03em; color: var(--text-2); animation: rise .35s var(--out); }
#micState::before { content: "› "; color: var(--sig); }
#micPreview { max-height: 4.5em; overflow-y: auto; overflow-wrap: anywhere; line-height: 1.5; border-left: 2px solid var(--sig); padding-left: 10px; }
#micPreview:empty, #micState:empty, #wakeWrong[hidden], #wakeBtn[hidden] { display: none; }
#wakeWrong { align-self: flex-start; font: 600 12px/1 var(--hud); letter-spacing: .08em; text-transform: uppercase; color: var(--sig); background: none; border: 1px solid var(--line); padding: 7px 10px; cursor: pointer; }
/* Otobüs ve Tramvay: sohbetin parçası, yazma çubuğunun hemen üstünde hep görünür (bölüm açıkken de) */
.near { display: flex; gap: 6px; }
.key { min-height: 36px; padding: 0 12px 0 10px; gap: 7px; font-size: 12px; letter-spacing: .16em; text-transform: uppercase; color: var(--text-2); background: transparent; }
.key:hover { color: var(--text); border-color: var(--sig-line); }
.key svg.i { width: 15px; height: 15px; color: var(--sig); transition: transform .35s var(--spring); }
.key:hover svg.i { transform: translateY(-2px); }
@media (pointer: coarse) { .key { min-height: 40px; } }
.composer { display: flex; align-items: center; gap: 8px; }
.field { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; height: 52px; padding-right: 4px; background: var(--cell); border: 1px solid var(--line-2); border-radius: 3px;
  transition: border-color .2s var(--ease), box-shadow .3s var(--ease); }
.field:focus-within { border-color: var(--sig-line); box-shadow: 0 0 0 3px var(--sig-dim); }
.field input[type=text] { flex: 1 1 auto; min-width: 0; min-height: 44px; border: 0; background: none; box-shadow: none; }
/* Gönder ile mikrofon aynı yeri paylaşır: kutu boşken mikrofon, yazı varken gönder. Yan yana dursalar parmak mikrofona kayıyor.
   Kayıt ya da konuşma sürerken mikrofon da kalır (durdurmak için), araları açılır. */
.send { flex: 0 0 auto; width: 52px; height: 52px; min-height: 52px; padding: 0; border-radius: 50%; background: var(--sig); border-color: var(--sig); color: var(--sig-ink); animation: pop .25s var(--out); }
.send:hover { background: #FF6672; border-color: #FF6672; color: var(--sig-ink); box-shadow: 0 0 0 5px var(--sig-dim); }
.send:active { transform: scale(.9); }
.composer:has(#chatInput:placeholder-shown) .send { display: none; }
body:not(.talking) .composer:has(#chatInput:not(:placeholder-shown)) .mic:not(.rec) { display: none; }
.send + .mic { margin-left: 8px; }
.composer:has(#chatInput:placeholder-shown) .mic { margin-left: 0; }
.send svg.i { width: 22px; height: 22px; stroke-width: 2; transition: transform .3s var(--out); }
.send:hover svg.i { transform: translateX(3px); }
.mic { position: relative; flex: 0 0 auto; width: 52px; height: 52px; min-height: 52px; padding: 0; border-radius: 50%; background: var(--sig); border-color: var(--sig); color: var(--sig-ink);
  touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.mic:hover { background: #FF6672; border-color: #FF6672; box-shadow: 0 0 0 5px var(--sig-dim); }
.mic:active { transform: scale(.9); }
.mic svg.i { width: 22px; height: 22px; stroke-width: 2; }
/* Kayıt sırasında halka gerçek ses düzeyiyle büyür, dışarı doğru dalgalar yayılır */
.mic::after { content: ""; position: absolute; inset: -6px; border-radius: 50%; border: 2px solid var(--red); opacity: 0; transform: scale(calc(1 + var(--lvl) * .35)); transition: transform .09s linear, opacity .15s; pointer-events: none; }
.mic::before { content: ""; position: absolute; inset: -1px; border-radius: 50%; border: 1px solid var(--red); opacity: 0; pointer-events: none; }
.mic.rec { background: var(--red); border-color: var(--red); }
.mic.rec::after { opacity: .7; }
.mic.rec::before { animation: ping 1.4s var(--out) infinite; }
@keyframes ping { from { transform: scale(1); opacity: .8; } to { transform: scale(1.9); opacity: 0; } }
body.talking .mic:not(.rec) { animation: glow 1.4s ease-in-out infinite alternate; }
@keyframes glow { from { box-shadow: 0 0 0 2px var(--sig-dim); } to { box-shadow: 0 0 0 9px rgba(255, 48, 64, .05); } }

/* ---------- bölüm sayfası: basılan göstergeden büyüyerek açılır, kapanınca ona geri küçülür ----------
   Telefonda tam ekran, geniş ekranda sağda yan panel. Kapalıyken kırpma sınırı (--t, --r, --b, --l) göstergenin yeridir,
   JS her açılış ve kapanışta ayarlar; göstergesiz açılışta sağ kenardan açılır. */
.sheet { position: absolute; inset: 0; z-index: 30; overflow-y: auto; overscroll-behavior: contain; background: var(--bg);
  --t: 0px; --r: 0px; --b: 0px; --l: 100%;
  -webkit-clip-path: inset(var(--t) var(--r) var(--b) var(--l)); clip-path: inset(var(--t) var(--r) var(--b) var(--l)); visibility: hidden;
  transition: clip-path var(--dur) var(--morph), -webkit-clip-path var(--dur) var(--morph), visibility 0s linear var(--dur); }
body[data-view=sheet] .sheet { -webkit-clip-path: inset(0 0 0 0); clip-path: inset(0 0 0 0); visibility: visible;
  transition: clip-path var(--dur) var(--morph), -webkit-clip-path var(--dur) var(--morph), visibility 0s; }
/* İçerik çerçeve açılırken belirir; kapanırken önce içerik çekilir, sonra çerçeve küçülür */
.sheetbar, .sheetin { transition: opacity .4s var(--ease) .18s, transform .6s var(--out) .18s; }
body:not([data-view=sheet]) .sheetbar, body:not([data-view=sheet]) .sheetin { opacity: 0; transform: translateY(16px); transition: opacity .18s var(--ease), transform .3s var(--ease); }
/* Göstergeden bölümün yerine uçan ince çerçeve; köşelerinde nişangâh işaretleri, inince söner */
.morph { position: fixed; left: 0; top: 0; width: 0; height: 0; z-index: 45; pointer-events: none; opacity: 0;
  border: 1px solid var(--sig-line); background: rgba(255, 48, 64, .035);
  transition: left var(--dur) var(--morph), top var(--dur) var(--morph), width var(--dur) var(--morph), height var(--dur) var(--morph), opacity .3s var(--ease) .42s; }
/* Jarvis'ten kutulara uçan parçacıkların tuvali (tıklamaları engellemez) */
.beams { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 95; pointer-events: none; }
.beams[popover] { margin:0; padding:0; border:0; max-width:none; max-height:none; background:transparent; }
.beams::backdrop { background:transparent; pointer-events:none; }
dialog.assembling {
  -webkit-mask-image:var(--formed,linear-gradient(transparent,transparent));
  mask-image:var(--formed,linear-gradient(transparent,transparent));
  pointer-events:none;
}
.morph::after { content: ""; position: absolute; inset: -2px;
  background: linear-gradient(var(--sig), var(--sig)) left top / 14px 2px no-repeat, linear-gradient(var(--sig), var(--sig)) left top / 2px 14px no-repeat,
    linear-gradient(var(--sig), var(--sig)) right top / 14px 2px no-repeat, linear-gradient(var(--sig), var(--sig)) right top / 2px 14px no-repeat,
    linear-gradient(var(--sig), var(--sig)) left bottom / 14px 2px no-repeat, linear-gradient(var(--sig), var(--sig)) left bottom / 2px 14px no-repeat,
    linear-gradient(var(--sig), var(--sig)) right bottom / 14px 2px no-repeat, linear-gradient(var(--sig), var(--sig)) right bottom / 2px 14px no-repeat; }
.sheetbar { position: sticky; top: 0; z-index: 2; padding: 2px max(6px, calc((100% - var(--col)) / 2 - 8px)); background: var(--bg); border-bottom: 1px solid var(--line); }
.backbtn { position: relative; min-height: 44px; padding: 0 12px 0 6px; gap: 4px; border: 0; background: none; color: var(--text-2); font-size: 12px; letter-spacing: .18em; text-transform: uppercase; }
.backbtn:hover { color: var(--text); border: 0; background: none; }
.backbtn svg.i { transition: transform .3s var(--out); }
.backbtn:hover svg.i { transform: translateX(-3px); }
.backbtn .bl-d { display: none; }
.backbtn.unread::after { content: ""; position: absolute; top: 12px; right: 2px; width: 6px; height: 6px; border-radius: 50%; background: var(--sig); animation: pop .4s var(--spring); }
.sheetin { padding: 20px max(16px, calc((100% - var(--col)) / 2)) 40px; }
.panel { display: none; min-width: 0; }
.panel.active { display: block; }
.panel h2 { position: relative; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 22px; font: 600 25px/1.2 var(--sans); letter-spacing: -.01em; }
.panel h2::after { content: ""; position: absolute; left: 0; bottom: -10px; width: 30px; height: 2px; background: var(--sig); transform-origin: left; }
/* Bölüm açılınca başlık, çizgisi ve satırlar sırayla gelir (veri tazelenince yeniden oynamaz) */
.panel.fresh > * { animation: rise .6s var(--out) both .24s; }
.panel.fresh > :nth-child(2) { animation-delay: .3s; } .panel.fresh > :nth-child(3) { animation-delay: .35s; } .panel.fresh > :nth-child(4) { animation-delay: .4s; }
.panel.fresh > :nth-child(5) { animation-delay: .45s; } .panel.fresh > :nth-child(n+6) { animation-delay: .5s; }
.panel.fresh h2::after { animation: grow .8s var(--out) both .45s; }
.panel.fresh .list > li, .panel.fresh .ak, .panel.fresh .actions button { animation: rise .55s var(--out) both .34s; }
.panel.fresh .list > li:nth-child(2), .panel.fresh .ak:nth-child(2), .panel.fresh .actions button:nth-child(2) { animation-delay: .4s; }
.panel.fresh .list > li:nth-child(3), .panel.fresh .ak:nth-child(3), .panel.fresh .actions button:nth-child(3) { animation-delay: .46s; }
.panel.fresh .list > li:nth-child(4), .panel.fresh .ak:nth-child(4), .panel.fresh .actions button:nth-child(4) { animation-delay: .52s; }
.panel.fresh .list > li:nth-child(5), .panel.fresh .ak:nth-child(5), .panel.fresh .actions button:nth-child(5) { animation-delay: .58s; }
.panel.fresh .list > li:nth-child(n+6), .panel.fresh .ak:nth-child(n+6), .panel.fresh .actions button:nth-child(n+6) { animation-delay: .64s; }
.count { display: inline-flex; align-items: center; gap: 10px; font: 600 12px var(--hud); letter-spacing: .15em; text-transform: uppercase; color: var(--text-3); white-space: nowrap; }
.list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
.row { position: relative; display: grid; grid-template-columns: 78px minmax(0, 1fr); gap: 12px; align-items: baseline; padding: 13px 0; border-bottom: 1px solid var(--line); transition: background-color .2s var(--ease); }
.row::before { content: ""; position: absolute; left: -10px; top: 12px; bottom: 12px; width: 2px; background: var(--sig); transform: scaleY(0); transition: transform .3s var(--out); }
@media (hover: hover) { .row:hover::before { transform: none; } }
.when { font: 600 13px var(--hud); letter-spacing: .03em; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.what { min-width: 0; overflow-wrap: anywhere; }
.sub { display: block; margin-top: 3px; font-size: 13.5px; line-height: 1.45; color: var(--text-2); }
.kind { display: block; margin-bottom: 3px; font: 600 11.5px var(--hud); letter-spacing: .15em; color: var(--text-3); }
#flowToggle { width: 100%; margin-bottom: 12px; white-space: normal; min-height: 44px; }
#flowToggle[aria-expanded="true"] { border-color: var(--sig); color: var(--sig); }
#dayFlow .row { border-left: 2px solid var(--text-3); padding-left: 10px; }
#dayFlow .row.now { border-color: var(--sig); }
#dayFlow .row.overlap { border-color: var(--amber); }
.row.past { opacity: .42; }
.row.now .when { color: var(--sig); }
.row.late .when { color: var(--red); }
.tag { display: inline-block; margin-left: 8px; padding: 1px 6px; border: 1px solid currentColor; border-radius: 2px; font: 700 10.5px/1.5 var(--hud); letter-spacing: .12em; vertical-align: 2px; }
.tag.late { color: var(--red); }
.tag.soon { color: var(--amber); }
.empty { padding: 14px 0; color: var(--text-2); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.subhead { margin: 28px 0 10px; font: 600 12px var(--hud); letter-spacing: .16em; color: var(--text-3); }
.toast { min-height: 18px; margin-top: 10px; font: 600 13px/1.45 var(--hud); letter-spacing: .03em; color: var(--text-2); }
.toast:empty { min-height: 0; margin: 0; }
#menu li { padding: 12px 0; border-bottom: 1px solid var(--line); }

/* Aklımda, hatırlatmalar, mailler */
.profileRow { padding: 14px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
.profileBtns { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.profileEdit { display: grid; gap: 6px; margin-top: 10px; }
.profileEdit .toast { margin: 0; }
.profileEdit input { width: 100%; }
.resumeBox { padding: 14px; background: var(--cell); border-left: 2px solid var(--sig); margin: 0 0 18px; overflow-wrap: anywhere; }
.resumeBox .subhead { margin: 0 0 8px; color: var(--sig); }
.akform { display: flex; gap: 8px; margin-bottom: 16px; }
.spendTotal { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 4px 0 14px; border-bottom: 1px solid var(--line); }
.spendTotal b { font-family: Rajdhani, sans-serif; font-size: 30px; font-weight: 600; }
.spendBudget { display: grid; gap: 8px; padding: 12px 0 14px; border-bottom: 1px solid var(--line); }
.spendBudget .bar { height: 6px; background: var(--line); }
.spendBudget .bar i { display: block; height: 100%; background: var(--sig); }
.spendBudget.over .bar i { background: var(--red); }
.spendNav { display: inline-flex; align-items: center; gap: 8px; margin-left: 10px; vertical-align: middle; }
.spendNav .mini { min-width: 32px; padding: 4px 8px; }
.spendNav .mini:disabled { opacity: .3; }
.budgetEdit { display: grid; gap: 8px; padding: 10px 0 12px; border-bottom: 1px solid var(--line); }
.budgetEdit[hidden] { display: none; }
.budgetEdit > .mini { justify-self: start; }
#budgetForm { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
#budgetForm[hidden] { display: none; }
.spendForm[hidden] { display: none; }   /* geçmiş ay salt okunur; .spendForm grid'i hidden'ı ezmesin */
#budgetForm input { flex: 1 1 150px; min-width: 0; }
.spendBudget .txt { font-variant-numeric: tabular-nums; color: var(--text-2); }
.spendWarn { white-space: pre-line; color: var(--red); }
.spendWarn:empty { display: none; }
.spendCat .bar i.over { background: var(--red); }
.spendCat { display: grid; grid-template-columns: 90px 1fr 150px; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); }
.spendCat .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.spendCat .bar { height: 6px; background: var(--line); }
.spendCat .bar i { display: block; height: 100%; background: var(--sig); }
.spendCat .amt { font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
.spendForm { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 18px 0 6px; }
.taskForm { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 6px 0 0; }
.taskForm #taskName { grid-column: 1 / -1; }
@media (min-width: 700px) { .taskForm { grid-template-columns: 1fr 160px auto; } .taskForm #taskName { grid-column: auto; } }
.taskMsg { white-space: pre-line; }
.taskPlan { margin: 12px 0; padding: 12px; border: 1px solid var(--sig); }
.taskPlan[hidden] { display: none; }
.task { padding: 16px 0 12px; border-top: 1px solid var(--line); }
.taskHead { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
.taskHead b { min-width: 0; overflow-wrap: anywhere; }
.taskDue { flex: 0 0 auto; font: 600 12px var(--hud); letter-spacing: .1em; color: var(--text-2); white-space: nowrap; }
.taskDue.soon { color: var(--sig); }
.taskBar { display: flex; align-items: center; gap: 10px; margin: 8px 0 4px; }
.taskBar .bar { flex: 1 1 auto; height: 4px; background: var(--line); }
.taskBar .bar i { display: block; height: 100%; background: var(--sig); }
.taskBar .n { font: 600 12px var(--hud); color: var(--text-3); white-space: nowrap; }
.taskSteps { margin: 0; padding: 0; list-style: none; }
.taskStep { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px 12px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.taskStep .what { display: flex; flex-direction: column; flex: 1 1 200px; min-width: 0; overflow-wrap: anywhere; }
.taskStep .sub, .taskTool .sub { color: var(--text-3); font-size: 13px; }
.taskStep.done .what { color: var(--text-3); text-decoration: line-through; }
.taskTools, .taskActs { display: flex; flex-wrap: wrap; gap: 6px; }
.taskTool { display: flex; flex: 1 1 100%; flex-wrap: wrap; align-items: center; gap: 6px; }
.taskAdd { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin: 10px 0 8px; }
.taskAdd .m { grid-column: 1 / -1; }
.taskAdd input { min-width: 0; }
@media (min-width: 700px) { .taskAdd { grid-template-columns: 1fr 70px 150px auto; } .taskAdd .m { grid-column: auto; } }
.spendForm #spendNote, .spendForm button { grid-column: 1 / -1; }
@media (min-width: 700px) { .spendForm { grid-template-columns: 110px 1fr 2fr auto; } .spendForm #spendNote, .spendForm button { grid-column: auto; } }
#spendList .what .mini { display: flex; margin-top: 8px; }
.akform input { flex: 1 1 auto; }
#aklimda { border-top: 1px solid var(--line); }
#aklimda .empty { border-top: 0; }
.ak { display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 6px 0; border-bottom: 1px solid var(--line); transition: opacity .3s var(--ease); }
.ak .tick { position: relative; flex: 0 0 auto; width: 22px; height: 22px; min-height: 22px; padding: 0; border-radius: 2px; border: 1px solid var(--text-3); background: none; font-size: 12px; color: transparent; }
.ak .tick::after { content: ""; position: absolute; inset: -11px; }
.ak .tick:hover { color: var(--sig); border-color: var(--sig); }
.ak.done .tick { background: var(--sig); border-color: var(--sig); color: var(--sig-ink); animation: pop .35s var(--spring); }
.ak .txt { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; white-space: normal; transition: color .3s var(--ease); }
.ak.done .txt { text-decoration: line-through; color: var(--text-3); }
.ak .age { flex: 0 0 auto; font: 500 12px var(--hud); color: var(--text-3); }
.rem { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.cikisBox { margin: 14px 0 4px; }
.cikisBox .toast { white-space: pre-line; margin-top: 8px; }
.row .sub.hak.warn { color: var(--red); }
.row .mini.done { color: var(--sig); border-color: var(--sig-line); }
.what > .mini { display: flex; margin-top: 10px; }
.finalBox { display: block; margin-top: 10px; }
.finalBox .toast { white-space: pre-line; margin-top: 8px; }
.datebox { margin-bottom: 20px; }
.datebox .subhead { margin-top: 0; }
.mail b { display: block; font-weight: 600; }
.mailpre { margin-top: 6px; font-size: 14px; color: var(--text-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mail .mini, .mini.src { margin-top: 10px; }
.mail .mini { margin-right: 8px; }
.mutebox { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; animation: rise .3s var(--out); }
.mutebox .q { flex: 1 0 100%; font: 600 12px var(--hud); letter-spacing: .1em; text-transform: uppercase; color: var(--text-2); }
.mutebox .mini { margin: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.mailtext { margin-top: 10px; padding: 4px 0 4px 14px; border-left: 2px solid var(--sig-line); white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; line-height: 1.6; max-height: 60vh; overflow-y: auto; animation: rise .4s var(--out); }

/* bilgisayar: tuş takımı */
#welcomeCard { max-width: 390px; margin: 10px auto 0; text-align: left; padding: 10px 12px; background: var(--cell); border-left: 2px solid var(--sig); font-size: 14px; line-height: 1.45; overflow-wrap: anywhere; }
#welcomeCard strong { color: var(--sig); }
#welcomeClose { float: right; margin-left: 8px; }
#welcomeEvent { white-space: pre-line; color: var(--text-2); }
#welcomeTask { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
#welcomeToggle[aria-pressed=true] { color: var(--sig); }
.pcbox { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; padding: 13px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); font: 600 13px var(--hud); letter-spacing: .12em; text-transform: uppercase; }
.actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1px; background: var(--line); border: 1px solid var(--line); }
.actions button { min-height: 62px; border: 0; border-radius: 0; background: var(--bg); font-size: 12.5px; letter-spacing: .16em; text-transform: uppercase; }
.actions button:hover { background: var(--cell); color: var(--sig); }
.actions button:active { background: var(--cell-2); color: var(--sig); }

/* anı defteri kartı */
.anibox { display: flex; gap: 18px; align-items: center; margin-bottom: 14px; padding: 16px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.anithumb { flex: 0 0 auto; width: 62px; height: 74px; padding: 4px 4px 12px; background: #ece6d8; transform: rotate(-3deg); transition: transform .4s var(--spring);
  box-shadow: 0 1px 2px rgba(0, 0, 0, .5), 0 8px 18px rgba(0, 0, 0, .45); display: grid; place-items: center; font: 700 26px "Caveat", cursive; color: #9a8a74; }
.anibox:hover .anithumb { transform: rotate(2deg) scale(1.05); }
.anithumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.anitext { min-width: 0; }
.anibtns { display: flex; gap: 8px; flex-wrap: wrap; }
.anibtns button { flex: 1 1 auto; }
.aniform { display: grid; gap: 10px; margin-top: 14px; animation: rise .45s var(--out); }
.aniform img { max-width: 100%; max-height: 220px; justify-self: center; border: 5px solid #ece6d8; box-shadow: 0 8px 20px rgba(0, 0, 0, .55); }
.anirow { display: flex; gap: 8px; flex-wrap: wrap; }
.anirow input { flex: 1 1 140px; }
.aniwarn { color: var(--amber); font-size: 14px; }
.aniwarn:empty { display: none; }

/* ---------- giriş ve "bulundu" ---------- */
.gate { position: fixed; inset: 0; overflow-y: auto; display: grid; align-content: center; justify-items: center; gap: 8px; padding: 24px; text-align: center; }
.gate > * { animation: rise .7s var(--out) both; }
.gate > :nth-child(2) { animation-delay: .08s; } .gate > :nth-child(3), .gate > :nth-child(4) { animation-delay: .14s; }
.gate > :nth-child(5), .gate > :nth-child(6) { animation-delay: .2s; } .gate > :nth-child(n+7) { animation-delay: .26s; }
.gorb .jx { width: 56px; height: 56px; }
.gbrand { margin: 14px 0 18px; font: 400 13px var(--wide); letter-spacing: .42em; margin-right: -.42em; color: var(--text-2); }
.gate h1 { margin: 0; font: 600 24px/1.2 var(--sans); letter-spacing: -.01em; }
.gate p { margin: 6px 0 0; max-width: 360px; color: var(--text-2); }
.gate form { display: flex; gap: 8px; width: 100%; max-width: 360px; margin-top: 18px; }
.gate input { flex: 1 1 auto; text-align: center; font: 600 19px var(--hud); letter-spacing: .24em; text-transform: uppercase; }
/* Bağlanırken: giriş kayıtlı, kod kutusu gizli */
.gate .wait-only { display: none; }
.gate.wait .wait-only { display: block; }
.gate.wait .login-only { display: none; }
.gate #gateRetry { margin-top: 18px; }
.found { position: fixed; inset: 0; z-index: 90; display: grid; place-content: center; gap: 12px; padding: 24px; text-align: center; background: rgba(8, 3, 4, .96); animation: fade .3s var(--ease); }
.found b { font: 700 48px var(--hud); letter-spacing: .04em; color: var(--sig); animation: pop .5s var(--spring); }
.found span { font: 600 13px var(--hud); letter-spacing: .14em; text-transform: uppercase; color: var(--text-2); }

/* ---------- Anı defteri: sayfaları çevrilen kâğıt defter ---------- */
.bookwrap { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
  padding: calc(10px + env(safe-area-inset-top)) 12px calc(12px + env(safe-area-inset-bottom)); overflow: hidden;
  background: radial-gradient(900px 700px at 50% 45%, #0B2A80, var(--bg) 70%); }
.bookwrap.show { animation: bookin .35s var(--ease); }
@keyframes bookin { from { opacity: 0; transform: scale(.97); } }
.booktop, .bookbar { width: min(100%, 520px); display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.booktop { font-size: 12px; font-weight: 700; letter-spacing: .14em; color: var(--text-2); }
.quick { display: flex; gap: 6px; }
.bookbar input { flex: 1 1 auto; accent-color: var(--sig); }
.bookbar .mini { min-width: 44px; min-height: 40px; font-size: 18px; }
.bookhint { font-size: 12px; color: var(--text-3); }
.stage2 { touch-action: none; -webkit-user-select: none; user-select: none; padding-left: 6px; }
.book { position: relative; width: min(86vw, 430px, calc((100vh - 190px) * .72)); aspect-ratio: 3 / 4.15; perspective: 2200px; }
.book::before { content: ""; position: absolute; inset: 6px -6px -6px 6px; background: #d9cdb4; border-radius: 3px 10px 10px 3px; box-shadow: 0 30px 60px rgba(0, 0, 0, .65); }
.leaf { position: absolute; inset: 0; transform-origin: left center; transform-style: preserve-3d; -webkit-transform-style: preserve-3d;
  transition: transform .75s cubic-bezier(.22, .7, .22, 1); will-change: transform; }
.leaf > div { position: absolute; inset: 0; overflow: hidden; border-radius: 2px 8px 8px 2px; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
.leaf > .back { transform: rotateY(180deg); border-radius: 8px 2px 2px 8px; }
.leaf > div::after { content: ""; position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .75s;
  background: linear-gradient(to left, rgba(0, 0, 0, .28), rgba(0, 0, 0, 0) 55%); }
.leaf > .back::after { background: linear-gradient(to right, rgba(0, 0, 0, .3), rgba(255, 255, 255, .08) 60%); }
.leaf.turning > div::after { opacity: 1; }
.paper { background: radial-gradient(130% 90% at 60% 40%, #fbf6ea, #efe4cc 92%); color: #3a2f28; display: flex; flex-direction: column; align-items: center; padding: 18px 18px 14px 26px; }
.paper::before { content: ""; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(to right, rgba(80, 55, 30, .22), rgba(80, 55, 30, 0) 7%), repeating-linear-gradient(transparent 0 31px, rgba(120, 150, 180, .16) 31px 32px); }
.leaf > .back.paper { background: radial-gradient(130% 90% at 40% 40%, #f3ead6, #e4d6b8 92%); }
.pdate { position: relative; font: 700 30px "Caveat", cursive; line-height: 1; color: #4b3a2e; text-align: center; }
.pdate small { display: block; margin-top: 2px; font-size: 19px; font-weight: 500; color: #8a7461; }
.polaroid { position: relative; width: 74%; margin: 14px 0 10px; padding: 8px 8px 30px; background: #fff; box-shadow: 0 6px 18px rgba(60, 40, 20, .35); }
.polaroid.wide { width: 88%; }
.polaroid .ph { width: 100%; aspect-ratio: 4 / 5; background: #e9e2d3 center / cover no-repeat; }
.polaroid.wide .ph { aspect-ratio: 4 / 3; }
.polaroid::before, .polaroid::after { content: ""; position: absolute; top: -10px; width: 70px; height: 22px; box-shadow: 0 1px 3px rgba(0, 0, 0, .12); }
.polaroid::before { left: -14px; transform: rotate(-32deg); background: rgba(255, 48, 64, .45); }
.polaroid::after { right: -14px; transform: rotate(30deg); background: rgba(255, 197, 107, .45); }
.pcap { position: relative; max-height: 3.4em; overflow: hidden; overflow-wrap: anywhere; font: 500 25px/1.12 "Caveat", cursive; text-align: center; color: #2f2620; }
.pnum { position: absolute; bottom: 10px; right: 16px; font: 500 18px "Caveat", cursive; color: #9a8570; }
.pdel { position: absolute; top: 8px; right: 8px; z-index: 2; background: rgba(255, 255, 255, .55); color: #8a5a4a; border: 1px solid rgba(138, 90, 74, .35); }
.pdel.warn { background: #fff; color: #c0392b; border-color: #c0392b; }
.pend { justify-content: center; gap: 14px; text-align: center; }
.pend .big2 { position: relative; font: 700 34px/1.1 "Caveat", cursive; color: #4b3a2e; }
.pend button { position: relative; color: #2d5a78; border-color: rgba(45, 90, 120, .4); background: rgba(255, 255, 255, .55); }
.cover { background: radial-gradient(120% 90% at 30% 20%, #16222b, #07090b 70%); color: var(--sig); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; text-align: center; }
.cover::before { content: ""; position: absolute; inset: 14px 14px 14px 22px; border: 1px solid rgba(255, 48, 64, .3); border-radius: 3px; pointer-events: none; }
.cover::after { background: linear-gradient(to right, rgba(0, 0, 0, .45), rgba(0, 0, 0, 0) 9%) !important; opacity: 1 !important; }
.cover .crest { width: 84px; height: 84px; border-radius: 50%; border: 1px solid var(--sig-line); display: grid; place-items: center; font: 700 30px var(--sans); color: var(--text); }
.cover h3 { margin: 0; font: 700 17px var(--sans); letter-spacing: .26em; color: var(--text); }
.cover p { margin: 0; font: 500 26px "Caveat", cursive; color: #cfe8f5; }
.cover .meta { font-size: 12px; font-weight: 600; letter-spacing: .1em; color: var(--text-2); }
.pback { justify-content: center; }
.pback .mark { position: relative; font: 700 56px var(--sans); color: rgba(75, 58, 46, .08); }


/* ---------- geniş ekran: ortada büyük Jarvis, göstergeler iki yanda, altta yalnızca sohbet çubuğu ----------
   Soldaki bir gösterge basılınca bölümü solda (soldaki sütun ve orta), sağdakininki sağda yerinde yoktan var olur; sohbet çubuğuna
   basınca sohbet solda aynı biçimde açılır. Jarvis o sırada parçacıklarla öbür yandaki sütuna kayıp küçülür, o yandaki göstergeler
   dağılır (data-side: yüzeyin tarafı). Kapanınca Jarvis ortaya döner, göstergeler parçacıklarla yeniden toplanır. */
.logx { display: none; }
@media (min-width: 1100px) {
  :root { --sidew: clamp(250px, 21vw, 330px); --core: clamp(220px, min(calc(100vh - 390px), calc((100vw - 2 * var(--sidew)) * .8)), 680px); }
  .modes { display: none; }
  .home { display: grid; grid-template-columns: var(--sidew) minmax(0, 1fr) var(--sidew); grid-template-rows: repeat(20, minmax(0, 1fr)); grid-auto-flow: row dense; overflow: hidden;
    transform: none !important; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important; }
  .deck { display: contents; }
  /* İki sütunda da 5 gösterge, her biri 20 satırın 4ü */
  .deck .cell { grid-column: 1; grid-row: span 4; padding: 12px 16px; gap: 3px; background: rgba(5, 2, 3, .6); border: 0; border-right: 1px solid var(--line-2); border-bottom: 1px solid var(--line-2);
    transition: background-color .25s var(--ease), transform .22s var(--spring), filter .5s var(--ease) .3s, scale .6s var(--out) .3s, visibility 0s; }
  .deck .cell.rt { grid-column: 3; grid-row: span 4; border-right: 0; border-left: 1px solid var(--line-2); }
  .deck .cell:hover { background: var(--cell); }
  .deck .cell:active, .deck .cell.on { background: var(--cell-2); }
  /* Açılış animasyonu (boot) opaklığı ve transform'u tutar; göstergeler bu yüzden filter ve scale ile söner */
  body[data-side] .deck .cell { filter: opacity(0); scale: .94; visibility: hidden; pointer-events: none;
    transition: background-color .25s var(--ease), filter .3s var(--ease), scale .3s var(--ease), visibility 0s linear .3s; }
  .big { font-size: 31px; }
  .hero { grid-column: 2; grid-row: 1 / -1; align-self: center; padding: 10px 16px; transform-origin: 50% calc(10px + var(--core) / 2); }
  body[data-side=l] .hero { transform: translateX(calc(50vw - var(--sidew) / 2)) scale(var(--hs, .5)); }
  body[data-side=r] .hero { transform: translateX(calc(var(--sidew) / 2 - 50vw)) scale(var(--hs, .5)); }
  .greet, .date { transition: filter .4s var(--ease) .3s; }
  /* Jarvis yer değiştirirken (jmove) yalnızca uçan parçacıkları görünür; hale ve durum yazısı varınca belirir */
  .halo { transition: filter .5s var(--ease); }
  .cstate { transition: color .3s var(--ease), filter .5s var(--ease); }
  body.jmove .halo, body.jmove .cstate { filter: opacity(0); transition: none; }
  #welcomeCard { max-height: 22vh; overflow-y: auto; }
  /* Hızlı işlemler de sütunlar gibi: Jarvis kayınca hemen gizlenir (parçacıkları park() dağıtır), dönünce parçacıklar inerken belirir */
  #welcomeCard, .quickActions { transition: filter .5s var(--ease) .3s, scale .6s var(--out) .3s; }
  body[data-side] #welcomeCard, body[data-side] .quickActions { visibility: hidden; filter: opacity(0); scale: .94; transition: none; }
  body[data-side] .greet, body[data-side] .date { filter: opacity(0); transition: filter .2s var(--ease); }
  /* Pencere açıkken Jarvis sağ sütunda: pencere kalan alanın ortasında durur, karartma Jarvis'in sütununu örtmez */
  body[data-side=l] dialog:is(#dayPanel, #busCard, #fitnessCard) { right: var(--sidew); }
  body[data-side=l] dialog:is(#dayPanel, #busCard, #fitnessCard)::backdrop { background: linear-gradient(90deg, rgba(0, 0, 0, .8) calc(100% - clamp(250px, 21vw, 330px) - 80px), rgba(0, 0, 0, .25) calc(100% - clamp(250px, 21vw, 330px))); }
  .sheet { left: 0; right: var(--sidew); background: var(--side); border-right: 1px solid var(--line-2); box-shadow: 24px 0 48px rgba(0, 0, 0, .3); }
  body[data-sheet=r] .sheet { left: var(--sidew); right: 0; border-right: 0; border-left: 1px solid var(--line-2); box-shadow: -24px 0 48px rgba(0, 0, 0, .3); }
  .sheetbar { background: var(--side); }
  /* Bölüm ve sohbet göstergeden büyümez: kendi yerinde yoktan var olur. Jarvis'in parçacıkları çerçeveyi kurarken yüzey yukarıdan
     aşağı belirir; kapanınca yerinde söner, parçacıklara dağılır. */
  .sheet { -webkit-clip-path: inset(0 0 100% 0); clip-path: inset(0 0 100% 0); opacity: 0;
    transition: opacity .32s var(--ease), clip-path 0s linear .32s, -webkit-clip-path 0s linear .32s, visibility 0s linear .32s; }
  body[data-view=sheet] .sheet { -webkit-clip-path: inset(0 0 0 0); clip-path: inset(0 0 0 0); opacity: 1;
    transition: clip-path .6s var(--out) .24s, -webkit-clip-path .6s var(--out) .24s, opacity .35s var(--ease) .24s, visibility 0s; }
  body[data-mode] .log { right: var(--sidew); z-index: 31; transform: none; padding: 52px max(24px, calc((100% - var(--col)) / 2)) 14px;
    background: var(--side); border-right: 1px solid var(--line-2); box-shadow: 24px 0 48px rgba(0, 0, 0, .3);
    opacity: 0; visibility: hidden; pointer-events: none; -webkit-clip-path: inset(0 0 100% 0); clip-path: inset(0 0 100% 0);
    transition: opacity .32s var(--ease), clip-path 0s linear .32s, -webkit-clip-path 0s linear .32s, visibility 0s linear .32s; }
  body[data-mode][data-view=log] .log { opacity: 1; visibility: visible; pointer-events: auto; -webkit-clip-path: inset(0 0 0 0); clip-path: inset(0 0 0 0);
    transition: clip-path .6s var(--out) .24s, -webkit-clip-path .6s var(--out) .24s, opacity .35s var(--ease) .24s, visibility 0s; }
  .logx { display: inline-flex; position: absolute; top: 6px; right: calc(var(--sidew) + 14px); z-index: 32; opacity: 0; visibility: hidden;
    transition: opacity .2s var(--ease), visibility 0s linear .2s; }
  body[data-view=log] .logx { opacity: 1; visibility: visible; transition: opacity .3s var(--ease) .5s, visibility 0s; }
  /* Sohbet kapalıyken gelen cevap: yazma çubuğunda nokta yanar */
  .field.unread { position: relative; }
  .field.unread::after { content: ""; position: absolute; top: -4px; right: -4px; width: 9px; height: 9px; border-radius: 50%; background: var(--sig); animation: pop .4s var(--spring), beat 1.6s ease-in-out infinite; }
  .backbtn .bl-m { display: none; }
  .backbtn .bl-d { display: inline; }
}
/* "Hareketi azalt" bilerek yok sayılır: kullanıcı geçişleri ve hareketli Jarvis'i istiyor; Windows'ta "Animasyon efektleri"
   kapalıyken Chrome her sayfaya "hareketi azalt" der ve panel donuk kalıyordu. */
${FITNESS_STYLE}
${BUS_STYLE}
${GUN_STYLE}`;
