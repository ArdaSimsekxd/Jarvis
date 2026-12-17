import { WAKE_DETECTOR } from "./uyandirma.js";
import { PARTICLE_PAGES } from "./parcacik.js";
import { GUN_SCRIPT, GUN_STYLE } from "./gun_paneli.js";
import { BUS_CARD, BUS_STYLE } from "./bus_card.js";
import { FITNESS_STYLE, FITNESS_CARD } from "./fitness_card.js";
// Jarvis panelinin sayfası. Sayfa veri içermez: verileri adresin # kısmındaki gizli anahtarla /panel/api'den okur.
// Bütün yazılar textContent ile basılır (mail konusu gibi dışarıdan gelen yazılar HTML olarak çalışmaz).
// Tasarım: bir cihazın ön paneli gibi. Siyaha yakın zemin, tek sinyal rengi (kan kırmızısı), ince çizgili ızgara, keskin köşeler;
// yazılar Saira (metin) ve Rajdhani (etiketler, tuşlar, rakamlar). Ortadaki kızıl küre ve saat hareketli
// parçacıklardan çizilir: imleç üstünden geçince parçacıklar savrulur, gidince yeniden birleşir; dinlerken gerçek ses
// düzeyiyle büyür, düşünürken hızlanır. Altında bölümleri açan gösterge hücreleri, konuşma ise bir kayıt defteri gibi
// (balon yok). Telefonda Panel ve Konuşma iki görünüm; geniş ekranda yan yana, açılan bölüm sağda. Geçişler animasyonlu.
const PAGE = String.raw`<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#080304">
<meta name="color-scheme" content="dark">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Jarvis">
<title>Jarvis</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%2307090b'/%3E%3Ccircle cx='16' cy='16' r='11' fill='none' stroke='%236c7a83' stroke-width='2' stroke-dasharray='1 2.4'/%3E%3Cpath d='M16 5a11 11 0 0 1 11 11' fill='none' stroke='%238ecdf0' stroke-width='2.4' stroke-linecap='round'/%3E%3Ccircle cx='16' cy='16' r='4' fill='%238ecdf0'/%3E%3C/svg%3E">
<link rel="apple-touch-icon" href="/panel/icon-180.png">
<link rel="manifest" href="/panel/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=Michroma&family=Rajdhani:wght@500;600;700&family=Saira:wght@300;400;500;600&display=swap" rel="stylesheet">
<style>
:root {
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
input[type=text], input[type=date] { min-width: 0; min-height: 48px; padding: 0 14px; font: 400 16px var(--sans); color: var(--text);
  background: var(--cell); border: 1px solid var(--line-2); border-radius: 3px; outline: none; color-scheme: dark;
  transition: border-color .2s var(--ease), box-shadow .3s var(--ease); }
input::placeholder { color: var(--text-3); }
input[type=text]:focus, input[type=date]:focus { border-color: var(--sig-line); box-shadow: 0 0 0 3px var(--sig-dim); }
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
.top { flex: 0 0 auto; padding: calc(6px + env(safe-area-inset-top)) max(10px, env(safe-area-inset-right)) 6px max(10px, env(safe-area-inset-left)); border-bottom: 1px solid var(--line);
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
.stage { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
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
.dockin { max-width: var(--col); margin: 0 auto; display: grid; gap: 8px; }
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
.field input[type=text] { flex: 1 1 auto; min-height: 44px; border: 0; background: none; box-shadow: none; }
.send { flex: 0 0 auto; width: 44px; min-height: 44px; padding: 0; border: 0; background: none; color: var(--text-2); }
.send:hover { color: var(--sig); background: none; }
.send svg.i { transition: transform .3s var(--out); }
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
.datebox { margin-bottom: 20px; }
.datebox .subhead { margin-top: 0; }
.mail b { display: block; font-weight: 600; }
.mailpre { margin-top: 6px; font-size: 14px; color: var(--text-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mail .mini { margin-top: 10px; }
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
${GUN_STYLE}
</style>
</head>
<body data-view="chat" data-mode="panel">
<div id="gate" class="gate hidden">
  <div class="gorb"><svg class="jx" viewBox="0 0 32 32" aria-hidden="true"><circle class="jx-r" cx="16" cy="16" r="14"/><g class="jx-s"><path class="jx-a" d="M16 4a12 12 0 0 1 12 12"/></g><circle class="jx-c" cx="16" cy="16" r="4.2"/></svg></div>
  <div class="gbrand">JARVIS</div>
  <h1 class="login-only">Giriş</h1>
  <h1 class="wait-only">Bağlanıyor</h1>
  <p id="gateText" class="login-only">Telegram'da Jarvis'e <b>/panel</b> yaz ve gelen kodu buraya gir.</p>
  <p class="wait-only">Jarvis'e şu an ulaşılamadı, kendiliğinden yeniden deniyorum. Girişin kayıtlı, kod gerekmez.</p>
  <button type="button" id="gateRetry" class="wait-only">Şimdi dene</button>
  <form id="loginForm" class="login-only" autocomplete="off">
    <input type="text" id="code" placeholder="ABCD-EFGH" maxlength="12" autocapitalize="characters" spellcheck="false" aria-label="Giriş kodu">
    <button type="submit" class="primary">Giriş</button>
  </form>
  <p id="loginMsg" class="toast login-only"></p>
</div>

<div id="app" class="hidden">
  <header class="top">
    <div class="topin">
      <button type="button" class="minicore" id="coreMini" aria-label="Jarvis'le sesli konuş" title="Dokun ve konuş"><svg class="jx" viewBox="0 0 32 32" aria-hidden="true"><circle class="jx-r" cx="16" cy="16" r="14"/><g class="jx-s"><path class="jx-a" d="M16 4a12 12 0 0 1 12 12"/></g><circle class="jx-c" cx="16" cy="16" r="4.2"/></svg></button>
      <div class="ident">
        <div class="brand">JARVIS</div>
        <div class="state" aria-live="polite"><span class="dot" id="dotLive"></span><span id="liveText">Bağlanıyor</span></div>
      </div>
      <button type="button" class="mute" id="agendaBell" aria-label="Bildirim merkezi" aria-haspopup="dialog" aria-controls="dayPanel" title="Bildirim merkezi"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20a2.3 2.3 0 0 0 4 0M12 2v1"/></svg><span id="agendaBadge"></span></button>
      <button type="button" class="mute" id="mute" aria-pressed="false" aria-label="Sesli cevap" title="Sesli cevap açık: susturmak için dokun"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path class="on" d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/><path class="no" d="M16 9.5l5 5M21 9.5l-5 5"/></svg></button>
      <details class="sys" id="sys">
        <summary aria-label="Menü ve ayarlar"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16"/><path d="M4 16h16"/></svg></summary>
        <div class="syspanel">
          <div class="sysrow"><span class="dot" id="dotCanvas"></span>Canvas</div>
          <div class="sysrow"><span class="dot" id="dotPc"></span>Bilgisayar</div>
          <hr>
          <button type="button" data-go="s-profile">Hafızayı yönet</button>
          <button type="button" id="notify">Bildirimler</button>
          <button type="button" id="voiceReply" class="keep">Sesli cevap: açık</button>
          <button type="button" id="voicePick" class="keep" title="Türkçe sesler arasında geçer">Ses: otomatik</button>
          <button type="button" id="voiceMeasure" class="keep" aria-pressed="false">Yanıt süresini ölç · 5 tur</button>
          <p class="foot" id="voiceStats" aria-live="polite" hidden></p>
          <button type="button" id="bargeBtn" class="keep" title="Konuşma modunda Jarvis konuşurken söze girince susar ve seni dinler. iPhone'da kulaklıkla aç: hoparlörde mikrofon açıkken ses kısılır.">Sesle araya gir: açık</button>
          <button type="button" id="wakeBtn" class="keep" hidden title="Bu sekme açıkken &quot;Jarvis&quot; deyince konuşma modu başlar. Mikrofon açık kalır; ses bu tarayıcıdan çıkmaz, yalnızca model sunucudan iner.">Uyandırma sözü: kapalı</button>
          <button type="button" id="ringBtn" class="keep" title="Jarvis kendiliğinden bir şey yazınca (mail, hatırlatma, bulunan tarih) zil çalar">Zil sesi: açık</button>
          <button type="button" id="findPhone">Telefonumu bul</button>
          <button type="button" id="refresh">Yenile</button>
          <p class="foot" id="foot"></p>
        </div>
      </details>
    </div>
  </header>
  <nav class="modes" aria-label="Görünüm">
    <button type="button" id="mPanel" class="on">Panel</button>
    <button type="button" id="mTalk">Konuşma</button>
    <span class="mbar" aria-hidden="true"></span>
  </nav>

  <div class="stage">
    <section class="home" id="home" aria-label="Panel">
      <div class="hero" id="hero">
        <button type="button" class="core" id="core" aria-label="Jarvis'le sesli konuş" title="Dokun ve konuş; Jarvis susunca cevaplar">
          <span class="halo"></span>
          <canvas id="coreCv" aria-hidden="true"></canvas>
          <span class="clock" id="clock" aria-hidden="true">--:--</span>
          <span class="cstate" id="coreState">Hazır</span>
        </button>
        <p class="greet" id="greet">Sistemler hazırlanıyor</p>
        <div class="date" id="date"></div>
        <aside id="welcomeCard" class="hidden" aria-live="polite">
          <button type="button" id="welcomeClose" class="mini" aria-label="Karşılamayı kapat">Kapat</button>
          <strong>Tekrar hoş geldin</strong>
          <div id="welcomeTask"></div>
          <div id="welcomeEvent"></div>
        </aside>
        <button type="button" id="dayBrief" aria-haspopup="dialog" aria-controls="dayPanel"><b id="briefTitle">Günün özeti</b><span id="briefText">Görüntüle</span></button>
        <div class="quickActions" role="group" aria-label="Hızlı işlemler">
          <button class="mini" id="guideNow" type="button">Şimdi ne yapayım?</button>
          <button class="mini" id="dayNow" type="button" aria-haspopup="dialog" aria-controls="dayPanel">Günüm</button>
          <button class="mini" id="weekNow" type="button" aria-haspopup="dialog" aria-controls="dayPanel">Takvim</button>
          <button class="mini" id="fitnessNow" type="button" aria-haspopup="dialog" aria-controls="fitnessCard">Fitness</button>
          <button class="mini" id="transportNow" type="button" aria-haspopup="dialog" aria-controls="busCard">Ulaşım</button>
        </div>
      </div>
      <div class="deck" id="deck">
        <button type="button" class="cell w4" data-go="s-bugun"><span class="lab" id="kDersLab">Sıradaki ders</span><span class="big dim" id="kDers">--:--</span><span class="csub" id="kDersSub"></span></button>
        <button type="button" class="cell" data-go="s-odev"><span class="lab">Ödev</span><span class="big dim" id="kOdev">-</span><span class="csub" id="kOdevSub"></span></button>
        <button type="button" class="cell w3" data-go="s-yakin"><span class="lab">Yaklaşan</span><span class="big word" id="kYakin">-</span><span class="csub" id="kYakinSub"></span></button>
        <button type="button" class="cell w3" data-go="s-yemek"><span class="lab">Yemekhane</span><span class="big word" id="kYemek">-</span><span class="csub" id="kYemekSub"></span></button>
        <button type="button" class="cell" data-go="s-hatir"><span class="lab">Hatırlatma</span><span class="big dim" id="kHatir">-</span><span class="csub" id="kHatirSub"></span></button>
        <button type="button" class="cell rt" data-go="s-mail"><span class="lab">Bugün mail</span><span class="big dim" id="kMail">-</span><span class="csub" id="kMailSub"></span></button>
        <button type="button" class="cell rt" data-go="s-notlar"><span class="lab">Notlar</span><span class="big dim" id="kNot">-</span><span class="csub" id="kNotSub"></span></button>
        <button type="button" class="cell rt" data-go="s-akl"><span class="lab">Aklımda</span><span class="big dim" id="kAkl">-</span><span class="csub" id="kAklSub"></span></button>
        <button type="button" class="cell rt" data-go="s-pc"><span class="lab">Bilgisayar</span><span class="big word" id="kPc">-</span><span class="csub" id="kPcSub"></span></button>
        <button type="button" class="cell rt" data-go="s-ani"><span class="lab">Anı defteri</span><span class="big word" id="kAni">-</span><span class="csub" id="kAniSub"></span></button>
      </div>
    </section>

    <main class="log" id="chatlog" aria-live="polite"></main>
    <button type="button" class="backbtn logx" id="logClose" aria-label="Sohbeti kapat"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Kapat</button>

    <section class="sheet" id="sheet" aria-label="Bölüm">
      <div class="sheetbar"><button type="button" class="backbtn" id="back" aria-label="Bölümü kapat"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span class="bl-m">Geri</span><span class="bl-d">Kapat</span></button></div>
      <div class="sheetin">
        <section class="panel" id="s-bugun"><h2>Dersler <span class="count" id="cLessons"></span></h2><button class="mini" id="flowToggle" type="button" aria-expanded="false" aria-controls="dayFlow">Gün akışını göster</button><div id="dayFlow" hidden></div><div id="lessons"></div></section>
        <section class="panel" id="s-odev"><h2>Ödevler <span class="count" id="cHomework"></span></h2><div id="homework"></div></section>
        <section class="panel" id="s-yakin"><h2>Yaklaşanlar <span class="count" id="cUpcoming"></span></h2><div id="upcoming"></div></section>
        <section class="panel" id="s-hatir"><h2>Hatırlatmalar <span class="count"><span id="cReminders"></span><button type="button" class="mini" id="addReminder">+ Ekle</button></span></h2><div id="reminders"></div></section>
        <section class="panel" id="s-mail"><h2>Son mailler <span class="count" id="cMails"></span></h2><div id="mails"></div></section>
        <section class="panel" id="s-notlar"><h2>Notlar <span class="count" id="cNotlar"></span></h2><div id="grades"></div></section>
        <section class="panel" id="s-akl"><h2>Aklımda <span class="count" id="cAklimda"></span></h2>
          <section class="resumeBox">
            <h3 class="subhead">Kaldığım yer</h3>
            <div id="resumeText"></div>
            <div class="profileBtns" id="resumeActions">
              <button class="mini" type="button" id="resumeEdit">Adım ekle</button>
              <button class="mini hidden" type="button" id="resumeDone">Tamamlandı</button>
            </div>
            <form id="resumeForm" class="profileEdit hidden" autocomplete="off">
              <input id="resumeInput" type="text" required maxlength="300" placeholder="Örn. Raporun sonuç bölümünü yaz" aria-label="Kaldığım yer ve sonraki adım">
              <div class="profileBtns"><button type="submit" class="mini primary">Kaydet</button><button class="mini" type="button" id="resumeCancel">Vazgeç</button></div>
            </form>
            <div class="toast" id="resumeState" role="status"></div>
          </section>
          <form class="akform" id="akForm" autocomplete="off">
            <input type="text" id="akInput" placeholder="Aklında kalsın: süt al, kitabı iade et…" maxlength="300" aria-label="Aklımda listesine ekle">
            <button type="submit">Ekle</button>
          </form>
          <div class="toast" id="akState" aria-live="polite"></div>
          <div id="aklimda"></div>
        </section>
        <section class="panel" id="s-profile">
          <h2>Hafızam <button type="button" class="mini" id="profileReload">Yenile</button></h2>
          <div id="profileStatus" class="toast" role="status"></div>
          <div id="profileRows"></div>
        </section>
        <section class="panel" id="s-yemek"><h2>Yemekhane</h2><div id="menu"></div></section>
        <section class="panel" id="s-pc"><h2>Bilgisayar</h2>
          <button type="button" class="mini wide" id="welcomeToggle" aria-pressed="false">Bağlanınca karşıla · Kapalı</button>
          <p class="toast">Bu tarayıcıda açıkken günde bir kez son işini ve sıradaki etkinliği gösterir.</p>
          <div class="pcbox"><span class="dot" id="pcDot"></span><span id="pcText">Bilinmiyor</span></div>
          <div class="actions">
            <button type="button" data-is="kilitle">Kilitle</button>
            <button type="button" data-is="ekran">Ekran</button>
            <button type="button" data-is="uyku">Uyku</button>
            <button type="button" data-is="ses" data-arg="kis" aria-label="Sesi kıs">Ses −</button>
            <button type="button" data-is="medya" data-arg="oynat" aria-label="Müziği oynat ya da duraklat"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14l9-7z"/><path d="M17 5v14"/><path d="M21 5v14"/></svg></button>
            <button type="button" data-is="ses" data-arg="ac" aria-label="Sesi aç">Ses +</button>
          </div>
          <div class="toast" id="toast"></div>
        </section>
        <section class="panel" id="s-ani"><h2>Anı defteri <span class="count" id="cAni"></span></h2>
          <div class="anibox">
            <div class="anithumb" id="aniThumb">J</div>
            <div class="anitext"><div id="aniStatus">Her güne bir fotoğraf</div><div class="sub" id="aniSub"></div></div>
          </div>
          <div class="anibtns"><button type="button" id="aniAdd">Bugünü ekle</button><button type="button" id="aniOpen">Defteri aç</button></div>
          <form class="aniform hidden" id="aniForm" autocomplete="off">
            <img id="aniPreview" alt="Seçilen fotoğraf">
            <input type="text" id="aniCap" maxlength="200" placeholder="Bugün nasıldı? (isteğe bağlı)" aria-label="Fotoğrafın notu">
            <div class="anirow"><input type="date" id="aniDay" aria-label="Gün"><button type="submit" id="aniSave" class="primary">Kaydet</button><button type="button" id="aniCancel">Vazgeç</button></div>
            <div class="aniwarn" id="aniWarn"></div>
          </form>
          <div class="toast" id="aniState" aria-live="polite"></div>
          <input type="file" id="aniFile" accept="image/*" class="hidden">
        </section>
      </div>
    </section>
  </div>

  <div class="dock">
    <div class="dockin">
      <div id="micPreview" dir="auto"></div>
      <div id="micState" aria-live="polite"></div>
      <button type="button" id="wakeWrong" hidden title="Son 3 saniyeyi bu cihaza indirir (sunucuya gitmez)">Yanlış uyandı</button>
      <div class="near" aria-label="Yakınımdaki duraklar">
        <button type="button" class="key" id="bus" title="Yakınımdaki durağa gelen otobüsler (konumunu bir kez kullanır)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14"/><path d="M8 18v3"/><path d="M16 18v3"/></svg>Otobüs</button>
        <button type="button" class="key" id="tram" title="Yakınımdaki tramvay durağı (konumunu bir kez kullanır)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8"/><path d="M12 2v4"/><rect x="6" y="6" width="12" height="12" rx="3"/><path d="M6 12h12"/><path d="M9 18l-2 3"/><path d="M15 18l2 3"/></svg>Tramvay</button>
      </div>
      <form class="composer" id="chatForm" autocomplete="off">
        <div class="field">
          <input type="text" id="chatInput" placeholder="Jarvis'e yaz…" maxlength="1000" aria-label="Jarvis'e mesaj" enterkeyhint="send">
          <button type="submit" class="send" aria-label="Gönder"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg></button>
        </div>
        <button type="button" id="mic" class="mic" aria-label="Dokun, konuş, bitince yeniden dokun" title="Dokun ve konuş, bitince yeniden dokun: söylediğin yazma çubuğuna yazılır, kontrol edip gönderirsin"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M18.5 11a6.5 6.5 0 0 1-13 0"/><path d="M12 17.5V21"/></svg></button>
      </form>
    </div>
  </div>
</div>
<div class="bookwrap hidden" id="book" role="dialog" aria-modal="true" aria-label="Anı defteri">
  <div class="booktop"><span id="bookPos">ANI DEFTERİ</span><span class="quick"><button type="button" class="mini" id="bookSound" aria-label="Sayfa sesi">Ses açık</button><button type="button" class="mini" id="bookClose">Kapat</button></span></div>
  <div class="stage2" id="stage"><div class="book" id="bookPages"></div></div>
  <div class="bookbar"><button type="button" class="mini" id="bookPrev" aria-label="Önceki sayfa">‹</button><input type="range" id="bookRange" min="0" max="0" value="0" aria-label="Sayfaya git"><button type="button" class="mini" id="bookNext" aria-label="Sonraki sayfa">›</button></div>
  <div class="bookhint">Sayfayı parmağınla çevir ya da kenarına dokun</div>
</div>
<div class="morph" id="morph" aria-hidden="true"></div>
<canvas class="beams" id="beamCv" aria-hidden="true"></canvas>
<div class="found hidden" id="found" role="status"><b>Bulundu</b><span>Bildirimler durdu.</span></div>

<dialog id="dayPanel" aria-label="Günlük plan ve bildirimler"></dialog>
<dialog id="busCard" aria-label="Otobüs durakları"></dialog>
<dialog id="fitnessCard" aria-label="Fitness randevuları"></dialog>
<script>
(function () {
  "use strict";
  var STORE = "jarvis-panel-key";
  var BUILD = "__SURUM__";   // sunucu sayfayı gönderirken doldurur

  // Jarvis'in yeni sürümü kurulduysa sayfa kendini yeniler (ana ekrandaki uygulama eski sayfada kalmasın).
  // Dakikada en fazla bir kez: bir sorun olursa döngüye girmez.
  function stale(v) {
    if (!v || v === BUILD) return false;
    try {
      if (Date.now() - Number(sessionStorage.getItem("jarvis-yenilendi") || 0) < 60000) return false;
      sessionStorage.setItem("jarvis-yenilendi", String(Date.now()));
    } catch (e) { return false; }
    location.reload();
    return true;
  }
  var key = location.hash.replace(/^#/, "");
  try {
    if (key) localStorage.setItem(STORE, key); else key = localStorage.getItem(STORE) || "";
  } catch (e) { /* gizli sekme: yalnızca adresteki anahtar */ }

  var TZ = "Europe/Istanbul";
  var fTime = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  var fDate = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  var fDay = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit" });
  var fKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function dayLabel(ms) {
    var k = fKey.format(new Date(ms)), now = Date.now();
    if (k === fKey.format(new Date(now))) return "Bugün";
    if (k === fKey.format(new Date(now + 864e5))) return "Yarın";
    return fDay.format(new Date(ms));
  }
  function left(ms) {
    var d = ms - Date.now(), a = Math.abs(d), m = Math.round(a / 6e4), h = Math.floor(m / 60), day = Math.floor(h / 24);
    var t = day >= 2 ? day + " gün" : h >= 1 ? h + " sa " + (m % 60) + " dk" : m + " dk";
    return d < 0 ? t + " geçti" : t;
  }
  // Kısa kalan süre (özet kartında sağdaki değer): "1g 9sa", "5sa 3dk", "12 dk"
  function short(ms) {
    var m = Math.max(0, Math.round((ms - Date.now()) / 6e4)), h = Math.floor(m / 60), d = Math.floor(h / 24);
    return d >= 1 ? d + "g " + (h % 24) + "sa" : h >= 1 ? h + "sa " + (m % 60) + "dk" : m + " dk";
  }
  function ago(ms) {
    var m = Math.round((Date.now() - ms) / 6e4);
    if (m < 60) return m + " dk önce";
    if (m < 1440) return Math.floor(m / 60) + " sa önce";
    return dayLabel(ms);
  }
  function isToday(ms) { return Boolean(ms) && fKey.format(new Date(ms)) === fKey.format(new Date()); }
  function empty(box, text) { box.textContent = ""; box.appendChild(el("div", "empty", text)); }
  function row(when, title, sub, cls) {
    var li = el("li", "row" + (cls ? " " + cls : ""));
    li.appendChild(el("span", "when", when));
    var w = el("span", "what");
    if (typeof title === "string") w.appendChild(document.createTextNode(title)); else w.appendChild(title);
    if (sub) w.appendChild(el("span", "sub", sub));
    li.appendChild(w);
    return li;
  }
  // Geniş ekranda bölüm sayfası sohbetin yanında durur; telefonda sohbetin üstünü kapatır
  function wide() { return Boolean(window.matchMedia && window.matchMedia("(min-width: 1100px)").matches); }
  var view = "chat";

  // ---------- büyük Jarvis: binlerce küçük parçacık ----------
  // Halkalar, saniye yayı ve ortadaki saat tuvale parçacıklarla çizilir. Her parçacık bir yayla kendi yerine bağlıdır:
  // imleç (telefonda parmak) üstünden geçince savrulur, gidince yerine döner ve şekil yeniden birleşir. Dokununca
  // dalga gibi dağılır; dakika değişince saatin parçacıkları yeni rakamlara akar. Dinlerken mikrofona gelen ses
  // halkaları büyütür, düşünürken halkalar hızlanır ve iç yay döner, konuşurken parlar, bağlantı yokken söner.
  // Yalnızca görünürken çizer: telefonda Konuşma'dayken, bir bölüm açıkken ya da uygulama arka plandayken durur.
  var core = (function () {
    var nop = function () {};
    var none = { assemble: nop, signal: nop, word: nop, text: nop, wake: nop, level: nop, burst: nop, pulse: nop, look: nop, away: nop, reach: nop, absorb: nop, emit: nop, make: nop, unmake: nop, move: nop, feel: nop, corners: nop, spark: nop, shown: function () { return false; }, dragged: function () { return false; } };
    var cv = $("coreCv"), host = $("core"), g = null;
    try { g = window.requestAnimationFrame && cv.getContext ? cv.getContext("2d") : null; } catch (e) { g = null; }
    if (!g) return none;
    host.classList.add("cv");
    var TAU = Math.PI * 2, CAP = 10400, N = 0;
    var hx = new Float32Array(CAP), hy = new Float32Array(CAP), ha = new Float32Array(CAP), fr = new Float32Array(CAP);
    var x = new Float32Array(CAP), y = new Float32Array(CAP), vx = new Float32Array(CAP), vy = new Float32Array(CAP);
    var sz = new Float32Array(CAP), al = new Float32Array(CAP), rn = new Float32Array(CAP);
    var gp = new Uint8Array(CAP), cl = new Uint8Array(CAP), bk = new Uint8Array(CAP), order = new Uint16Array(CAP);
    // Parça grupları ve dönme hızları (tur/saniye; eksi: ters yön)
    var STILL = 0, TICKS = 1, SEG = 2, DOTS = 3, SCAN = 4, THINK = 5, RIBBON = 6, TRACK = 7, TEXT = 8, DUST = 9, AIM = 10, GLOBE = 11, G = 12;
    var SPEED = [0, 1 / 180, -1 / 70, 1 / 110, 1 / 9, 1 / 0.9, 0, 0, 0, 1 / 40, 0, 0];
    // Derinlik: Jarvis bir yere bakınca iç katmanlar dıştakilerden çok kayar (göz gibi; birim, tam bakışta)
    var DEPTH = [1.5, 1, 2.5, 3, 5, 5, 6, 4, 9, 7, 0, 7];
    var rot = new Float32Array(G), gc = new Float32Array(G), gs = new Float32Array(G), gr = new Float32Array(G), ga = new Float32Array(G);
    // Koordinatlar 400 birimlik bir kare içinde, merkez (200, 200); tuval her yandan 40 birim taşar
    function add(r, a, grp, c, size, alpha) {
      if (N >= CAP) return;
      var i = N++, s = Math.random() * TAU, d = 120 + Math.random() * 160;
      hx[i] = Math.cos(a) * r; hy[i] = Math.sin(a) * r; ha[i] = a;
      fr[i] = ((a / TAU + 0.25) % 1 + 1) % 1;   // tepeden saat yönünde kesir (saniye yayı)
      gp[i] = grp; cl[i] = c; sz[i] = size; al[i] = alpha; rn[i] = Math.random();
      // Açılışta dağınık başlar, yerine toplanır
      x[i] = 200 + hx[i] + Math.cos(s) * d; y[i] = 200 + hy[i] + Math.sin(s) * d;
    }
    // Bir yay boyunca eşit aralıklı parçacıklar (len radyan, step birim)
    function arc(r, from, len, step, grp, c, size, alpha) {
      var n = Math.max(1, Math.round(len * r / step));
      for (var k = 0; k < n; k++) add(r, from + len * (k + 0.5) / n, grp, c, size, alpha);
    }
    // Prototipteki ince ölçek, yörüngeler ve iki tarama yayı.
    var k, j;
    for (k = 0; k < 180; k++) {
      var n = k % 15 === 0 ? 6 : k % 5 === 0 ? 3 : 2;
      for (j = 0; j < n; j++) add(189 + j * 1.6, k * TAU / 180, TICKS, 0, 1.1, n === 6 ? 0.65 : 0.25);
    }
    arc(217, 0, TAU, 3.5, STILL, 1, 1.2, 0.35);
    arc(182, 0, TAU, 3.5, DOTS, 1, 1.2, 0.45);
    arc(167, 0, TAU, 2.8, TRACK, 0, 1.2, 0.13);
    for (k = 0; k < 4; k++) arc(189, k * TAU / 4, 0.39, 1.7, SEG, 0, 1.6, 0.6);
    arc(167, 0, 0.75, 1.8, SCAN, 0, 1.6, 0.85);
    arc(167, Math.PI, 0.33, 1.8, SCAN, 0, 1.6, 0.85);
    arc(170, 0, 1.25, 1.7, THINK, 0, 1.8, 1);
    arc(170, Math.PI, 1.25, 1.7, THINK, 0, 1.8, 1);
    // Nişan işareti: dış halkanın üstünde, Jarvis'in baktığı ya da basılan kutuyu gösterir
    arc(205, -0.17, 0.34, 1.5, AIM, 0, 1.6, 1);
    arc(208.5, -0.1, 0.2, 1.5, AIM, 0, 1.6, 1);
    add(199.5, 0, AIM, 0, 2.2, 1); add(202, -0.012, AIM, 0, 2, 1); add(202, 0.012, AIM, 0, 2, 1);
    for (k = 0; k < 520; k++) add(95 + Math.random() * 139, Math.random() * TAU, DUST, 0, 0.6 + Math.random() * 1.6, Math.random() * 0.65);

    // Her çizginin düğümleri de fizik motorunun parçacıklarıdır. Saat için 2800 nokta ayır.
    var orbTime = 0, strands = [];
    var small = !wide(), meridians = small ? 32 : 48, ribbons = small ? 24 : 36;
    var gx = new Float32Array(CAP), gy = new Float32Array(CAP), gz = new Float32Array(CAP);
    function strand(group, index, count, samples) {
      var q = index / count, b = q * TAU;
      strands.push({ start: N, length: samples });
      for (var j = 0; j < samples; j++) {
        var a = TAU * j / samples, i = N;
        add(140, a, group, 0, 0.8 + Math.random() * 0.9, group === GLOBE ? 0.24 : 0.45);
        if (group === GLOBE) {
          gx[i] = Math.cos(a); gy[i] = Math.sin(a) * Math.cos(b); gz[i] = Math.sin(a) * Math.sin(b);
          hx[i] = 3 * b + 2 * a; hy[i] = 6 * a + b;
        } else {
          gx[i] = Math.cos(a); gy[i] = Math.sin(a); gz[i] = q;
        }
      }
    }
    for (k = 0; k < meridians; k++) strand(GLOBE, k, meridians, 52);
    var ribbonStart = N;
    for (k = 0; k < ribbons; k++) strand(RIBBON, k, ribbons, 68);
    var T0 = N, TN = Math.min(2800, CAP - N);   // kalan parçacıklar saatin rakamlarını çizer
    for (k = 0; k < TN; k++) add(Math.random() * 30, Math.random() * TAU, TEXT, 2, 1.35, 0);

    // Saat: yazı gizli bir tuvale çizilir, dolu pikseller parçacıkların yeni yeri olur. Noktalar soldan sağa
    // sıralanır; böylece dakika değişince parçacıklar yakınlarındaki yeni rakama akar.
    var tc = document.createElement("canvas"), tg = null, face = "";
    function text(str) {
      face = str;
      var pts = [];
      try {
        if (!tg) { tc.width = 400; tc.height = 160; tg = tc.getContext("2d"); }
        var fs = 112, font = function (p) { return "700 " + p + "px Rajdhani, Saira, sans-serif"; };
        tg.clearRect(0, 0, 400, 160);
        tg.font = font(fs);
        var w = tg.measureText(str).width;
        if (w > 330) tg.font = font(Math.floor(fs * 330 / w));
        tg.fillStyle = "#fff"; tg.textAlign = "center"; tg.textBaseline = "middle";
        tg.fillText(str, 200, 84);
        var d = tg.getImageData(0, 0, 400, 160).data;
        for (var sx = 0; sx < 400; sx += 2) for (var sy = 0; sy < 160; sy += 2) if (d[(sy * 400 + sx) * 4 + 3] > 120) pts.push(sx / 2 - 100, sy / 2 - 50);
      } catch (e) { return; }
      var m = pts.length / 2;
      if (!m) return;
      // Nokta fazlaysa eşit aralıkla seçilir; azsa artan parçacıklar görünmeden bir noktanın üstünde bekler
      for (var i = 0; i < TN; i++) {
        var p = T0 + i, q = m > TN ? Math.floor(i * m / TN) : i % m;
        hx[p] = pts[q * 2]; hy[p] = pts[q * 2 + 1];
        al[p] = i < m ? 0.95 : 0;
        vx[p] += (Math.random() - 0.5) * 3; vy[p] += (Math.random() - 0.5) * 3;
      }
      wake();
    }
    if (document.fonts && document.fonts.load) document.fonts.load("700 66px Rajdhani").then(function () { if (face) text(face); }, function () {});

    // Fizik: her parçacık yerine bir yayla çekilir, imleç yakınındakileri iter (biraz da döndürür ve sürükler)
    var px = 0, py = 0, pOn = false, pvx = 0, pvy = 0, down = null, moved = false;
    var signalAge=0, warning=false, voicePeak=0;
    var lvl = 0, lvlT = 0, think = 0, R = 50, K = 0.045, DAMP = 0.86;
    // Bakış (gzx, gzy: -1..1) ve nişan: look 0 boşta gezinir, 1 imlece bakar, 2 bir kutuya kilitlenir.
    // hold: basılan kutuya, yazılan mesaja ya da cevaba kısa bir süre bakma; bitince imleç bir kutunun üstünde değilse (over)
    // bakış serbest kalır. Yoksa Jarvis ilk cevaptan sonra oraya kilitli kalıyor, tarayan ışığı da dönmüyordu.
    var gzx = 0, gzy = 0, tgx = 0, tgy = 0, look = 0, aimA = -Math.PI / 2, aimOn = 0, hold = 0, flash = 0, over = false;
    function turn(d) { return d - TAU * Math.round(d / TAU); }
    function step(now) {
      var b = document.body.classList, off = b.contains("j-off"), thinking = b.contains("j-think"), speaking = b.contains("j-speak");
      var mult = off ? 0.3 : thinking ? 4 : 1, i, q;
      if (signalAge>0) signalAge--;
      voicePeak *= 0.88;
      var amp = b.contains("j-listen") ? lvlT : speaking ? Math.max(voicePeak, speechLevel()) : 0;
      lvl += (amp - lvl) * 0.25;
      think += ((thinking ? 1 : 0) - think) * 0.08;
      // Boştayken bakış yavaşça gezinir; imleç Jarvis'in üstündeyse karşıya (sana) bakar
      var wx = tgx, wy = tgy;
      if (pOn) { wx = 0; wy = 0; } else if (!look) { wx = 0.34 * Math.sin(now / 2300) + 0.12 * Math.sin(now / 870 + 1); wy = 0.28 * Math.sin(now / 3100 + 2) + 0.1 * Math.sin(now / 1270); }
      gzx += (wx - gzx) * 0.07; gzy += (wy - gzy) * 0.07;
      if (!look && !hold) aimA = Math.atan2(gzy, gzx);
      if (hold && !--hold && !over) look = 0;
      aimOn += ((look === 2 || hold ? 1 : 0) - aimOn) * 0.09;
      flash *= 0.93;
      for (q = 0; q < G; q++) {
        if (q === AIM) rot[q] += turn(aimA - rot[q]) * 0.14;
        else rot[q] += SPEED[q] * TAU / 60 * (q === THINK ? 1 : q === SCAN && thinking ? 2.5 : mult);
        // Bir kutuya bakarken tarayan ışık oraya kilitlenir
        if (q === SCAN && !thinking && aimOn > 0.02) rot[q] += turn(aimA - 0.375 - rot[q]) * 0.12 * aimOn;
        gc[q] = Math.cos(rot[q]); gs[q] = Math.sin(rot[q]); gr[q] = 1; ga[q] = off ? 0.55 : 1;
      }
      ga[AIM] *= 0.2 + 0.8 * aimOn;
      gr[TICKS] = 1 + lvl * 0.04; gr[SEG] = 1 + lvl * 0.07; gr[DOTS] = 1 + lvl * 0.05;
      ga[THINK] = think; ga[SCAN] *= 1 - think * 0.5;
      orbTime += 0.008 * (off ? 0.3 : 1 + think * 2);
      var t = orbTime, radius = 144 * (1 + lvl * 0.14 - think * 0.16 + (speaking ? 0.018 * Math.sin(now / 90) : 0.032 * Math.sin(t * 2.6)));
      pvx *= 0.7; pvy *= 0.7;
      for (i = 0; i < N; i++) {
        var gq = gp[i], tx, ty;
        var dep = DEPTH[gq];
        if (gq === TEXT) {
          tx = 200 + hx[i] + gzx * dep; ty = 200 + hy[i] + gzy * dep;
          if (lvl > 0.02) { tx += Math.sin(now / 37 + rn[i] * 40) * lvl * 2.5; ty += Math.cos(now / 41 + rn[i] * 50) * lvl * 2.5; }
        } else if (gq === GLOBE) {
          // Dönüş açısını kürenin derinliği ve yüzey dalgasıyla değiştir.
          var X = gx[i], Y = gy[i], Z = gz[i];
          var wave = Math.sin(Y * 4.4 + t * 1.3 + Z * 3) + 0.52 * Math.cos(X * 5.2 - t * 1.6 - Z * 3.1) +
            0.32 * Math.sin(Y * 7 + X * 4 + t * 2);
          var angle = wave * 0.74 + 0.42 * Math.sin(3 * Z + t) + t * 0.26 + gzx * 0.14;
          var scale = radius * (0.932 + 0.064 * Math.sin(hx[i] + t) + 0.041 * Math.cos(hy[i] - t * 2) + 0.025 * Math.sin(5 * X - 6 * Y + t));
          var ca = Math.cos(angle), sa = Math.sin(angle);
          tx = 200 + (X * ca - Y * sa) * scale + gzx * dep;
          ty = 200 + (X * sa + Y * ca) * scale + gzy * dep;
        } else if (gq === RIBBON) {
          var u = ha[i], v = gz[i];
          var band = radius * (0.85 + 0.105 * Math.sin(u * 3 + t + v * 3.3) +
            0.053 * Math.sin(u * 5 - t * 1.2 + v * 4) + 0.065 * Math.cos(2 * u + t * 1.7 - v * 4) +
            0.014 * Math.sin(u * 10 + v * 9));
          tx = 200 + gx[i] * band + gzx * dep; ty = 200 + gy[i] * band + gzy * dep;
        } else {
          var m = gr[gq];
          // Baktığı kutunun yönünde halkalar hafifçe dışarı şişer
          if (aimOn > 0.02 && gq !== DUST && gq !== AIM) { var c = Math.cos(ha[i] + rot[gq] - aimA); if (c > 0) { c = c * c; m += aimOn * 0.04 * c * c * c; } }
          tx = 200 + (hx[i] * gc[gq] - hy[i] * gs[gq]) * m + gzx * dep; ty = 200 + (hx[i] * gs[gq] + hy[i] * gc[gq]) * m + gzy * dep;
        }
        var ax = (tx - x[i]) * K, ay = (ty - y[i]) * K;
        if (pOn) {
          var ex = x[i] - px, ey = y[i] - py, d2 = ex * ex + ey * ey;
          if (d2 < R * R) {
            // Her parçacık kendi açısıyla ve gücüyle kaçar: delik düzgün bir daire değil, kırık parçalar olur
            var d = Math.sqrt(d2) + 0.01, f = 1 - d / R, jt = (rn[i] - 0.5) * 1.2;
            f = f * f * 4 * (0.35 + rn[i]);
            ax += (ex - ey * jt) / d * f + pvx * f * 0.05;
            ay += (ey + ex * jt) / d * f + pvy * f * 0.05;
          }
        }
        vx[i] = (vx[i] + ax) * DAMP; vy[i] = (vy[i] + ay) * DAMP;
        x[i] += vx[i]; y[i] += vy[i];
      }
    }

    // Çizim: parçacıklar renk ve parlaklığa göre kovalara ayrılır, her kova tek seferde boyanır
    var COL = ["#FF3040", "#A0131F", "#FFE2DE"], DIM = ["#7C2028", "#5C161C", "#A07E80"];
    var cnt = new Uint16Array(27), pos = new Uint16Array(27), cw = 0, dpr = 1, disc = null;
    function discGrad(c) {
      var d = c.createRadialGradient(200, 200, 0, 200, 200, 232);
      d.addColorStop(0, "#260710"); d.addColorStop(0.44, "#660913");
      d.addColorStop(0.62, "#8a0a1655"); d.addColorStop(1, "#ce111100");
      return d;
    }
    // Savrulan komşuları uzun çizgilerle bağlama. Taşınırken iplikler son parçalarla birlikte belirir.
    function drawOrb(c, glow, brightness) {
      if (!c.globalAlpha) return;
      c.save();
      c.globalAlpha *= Math.min(1, brightness);
      c.fillStyle = glow; c.fillRect(-32, -32, 464, 464);
      c.globalCompositeOperation = "lighter";
      for (var k = 0; k < strands.length; k++) {
        var line = strands[k], start = line.start, rim = start >= ribbonStart;
        c.strokeStyle = rim ? (k % 7 ? "#ff302552" : "#ff685b95") : "#ff282a45";
        c.lineWidth = rim ? 1.12 : 0.86;
        c.beginPath();
        var last = start + line.length - 1;
        var gap = true;
        // Kapalı eğriyi iki komşunun orta noktaları arasında yumuşat.
        for (var j = -1; j < line.length; j++) {
          var i = j < 0 ? last : start + j, next = i === last ? start : i + 1;
          var dx = x[next] - x[i], dy = y[next] - y[i];
          if (dx * dx + dy * dy > (rim ? 1400 : 4200)) { gap = true; continue; }
          if (gap) c.moveTo(x[i] + dx / 2, y[i] + dy / 2);
          else c.quadraticCurveTo(x[i], y[i], x[i] + dx / 2, y[i] + dy / 2);
          gap = false;
        }
        c.stroke();
      }
      c.restore();
    }
    function draw(now) {
      var w = cv.clientWidth || 0;
      if (w !== cw) { cw = w; dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr); disc = null; }
      if (!cw) return;
      var cls = document.body.classList, s = cw / 480 * dpr, i, a, key;
      var bright = (cls.contains("j-speak") ? 1.12 + 0.18 * Math.sin(now / 130) : 1) + flash;
      var sweep = rot[SCAN] + 0.75, secF = (Date.now() % 60000) / 60000;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.clearRect(0, 0, cv.width, cv.height);
      g.setTransform(s, 0, 0, s, 40 * s, 40 * s);
      if (!disc) disc = discGrad(g);
      // Yer değiştirirken burada yalnızca inmiş parçacıklar çizilir; küre son 400 ms'de, yapı kurulurken belirir
      var moving = fB && now < fEnd;
      g.save(); g.translate(gzx * 6, gzy * 6);
      if (moving) g.globalAlpha = Math.max(0, 1 - (fEnd - now) / 400);
      drawOrb(g, disc, ga[GLOBE] * bright);
      g.restore();
      cnt.fill(0);
      for (i = 0; i < N; i++) {
        var q = gp[i];
        if (!al[i] || moving && now < fDe[i] + fDu[i]) { bk[i] = 0; cnt[0]++; continue; }
        a = al[i] * ga[q];
        if (q === TRACK) a = (fr[i] <= secF ? 0.46 : 0.13) * ga[q];   // geçen saniyeler parlak
        else if (q === GLOBE) a *= 0.54 + 0.46 * gz[i];
        else if (q < SCAN) {   // tarayan ışığın arkasındaki halkalar parlar
          var dd = ((sweep - ha[i] - rot[q]) % TAU + TAU) % TAU;
          if (dd < 0.9) a += (1 - dd / 0.9) * 0.4 * ga[q];
        }
        a = a * bright + Math.min(0.5, (Math.abs(vx[i]) + Math.abs(vy[i])) * 0.06);   // savrulan parçacık parlar
        key = a <= 0.03 ? 0 : cl[i] * 9 + Math.min(8, Math.ceil(a * 8));
        bk[i] = key; cnt[key]++;
      }
      if (signalAge>0 && !moving) {
        var phase=1-signalAge/60;
        g.save();
        g.strokeStyle=warning ? "#ff2038" : "#fff1d0";
        g.lineWidth=warning ? 4 : 2;
        g.globalAlpha=(1-phase)*0.85;
        g.beginPath(); g.arc(200,200,warning ? 172+12*Math.sin(phase*TAU*2) : 88+phase*142,0,TAU); g.stroke();
        g.restore();
      }
      var sum = 0;
      for (key = 0; key < 27; key++) { pos[key] = sum; sum += cnt[key]; }
      for (i = 0; i < N; i++) { key = bk[i]; if (key) order[pos[key]++] = i; }
      var colors = cls.contains("j-off") ? DIM : COL;
      for (key = 1; key < 27; key++) {
        var c = cnt[key];
        if (!c) continue;
        var end = pos[key];
        g.fillStyle = colors[(key / 9) | 0];
        g.globalAlpha = (key % 9) / 8;
        g.beginPath();
        for (var o = end - c; o < end; o++) { i = order[o]; var h = sz[i]; g.rect(x[i] - h / 2, y[i] - h / 2, h, h); }
        g.fill();
      }
    }

    // Döngü: fizik saniyede 60 adım (120 Hz ekranda da aynı hızda), çizim her karede
    var running = false, last = 0, acc = 0;
    function visible() { return !document.hidden && !$("app").classList.contains("hidden") && (wide() || (mode === "panel" && view === "chat")); }
    function frame(now) {
      if (!visible()) { running = false; return; }
      var dt = last ? Math.min(100, now - last) : 16.7, steps = 0;
      last = now; acc += dt;
      while (acc >= 16.6 && steps < 4) { step(now); acc -= 16.7; steps++; }
      if (steps === 4) acc = 0;
      draw(now);
      window.requestAnimationFrame(frame);
    }
    function wake() { if (running || !visible()) return; running = true; last = 0; acc = 16.7; window.requestAnimationFrame(frame); }

    function at(ev) {
      var r = cv.getBoundingClientRect();
      return [(ev.clientX - r.left) / (r.width || 1) * 480 - 40, (ev.clientY - r.top) / (r.height || 1) * 480 - 40];
    }
    function feel(ev) {
      var p = at(ev);
      if (pOn) { pvx = p[0] - px; pvy = p[1] - py; }
      px = p[0]; py = p[1]; pOn = true;
      if (down && Math.abs(ev.clientX - down[0]) + Math.abs(ev.clientY - down[1]) > 14) moved = true;
      wake();
    }
    host.addEventListener("pointermove", feel);
    host.addEventListener("pointerdown", function (ev) { var p = at(ev); down = [ev.clientX, ev.clientY]; moved = false; px = p[0]; py = p[1]; pvx = pvy = 0; pOn = true; wake(); });
    host.addEventListener("pointerup", function (ev) { down = null; if (ev.pointerType !== "mouse") pOn = false; });
    host.addEventListener("pointerleave", function () { pOn = false; down = null; });
    host.addEventListener("pointercancel", function () { pOn = false; down = null; });
    function burst(bx, by, power) {
      for (var i = 0; i < N; i++) {
        var ex = x[i] - bx, ey = y[i] - by, d = Math.sqrt(ex * ex + ey * ey) + 0.01, f = power * (0.4 + rn[i]) * Math.exp(-d / 110);
        vx[i] += ex / d * f; vy[i] += ey / d * f;
      }
      wake();
    }

    // Jarvis'in ekrandaki merkezi ve yarıçapı (en çok yarım saniyede bir ölçülür)
    var spot = null, spotAt = 0;
    function center() {
      var t = Date.now();
      if (!spot || t - spotAt > 500) { var r = host.getBoundingClientRect(); spot = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; spotAt = t; }
      return spot;
    }
    // Bir noktaya bakar: strong ise oraya kilitlenir (nişan işareti ve tarayan ışık o yönü gösterir)
    function lookAt(cx, cy, strong) {
      var c = center(), dx = cx - c.x, dy = cy - c.y, d = Math.sqrt(dx * dx + dy * dy) || 1, k = strong ? 1 : Math.min(1, d / 700);
      tgx = dx / d * k; tgy = dy / d * k; aimA = Math.atan2(dy, dx); look = strong ? 2 : 1;
      wake();
    }
    function mid(r) { return [r.left + r.width / 2, r.top + r.height / 2]; }

    // ---------- akış: Jarvis'ten bir kutuya (ya da kutudan Jarvis'e) uçan parçacıklar ----------
    // Sayfanın üstündeki saydam bir tuvale çizilir; yalnızca akış sürerken çalışır.
    var bc = $("beamCv"), bg = null, beams = [], bRun = false, bLast = 0;
    try { bg = bc.getContext("2d"); } catch (e) { bg = null; }
    // a: başlangıç noktası listesi üreten işlev, b: varış; inward: Jarvis'e doğru (varınca Jarvis parlar)
    function stream(from, to, n, inward) {
      if (!bg) return;
      var parts = [];
      for (var k = 0; k < n; k++) {
        var A = from(k), B = to(k), dx = B[0] - A[0], dy = B[1] - A[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
        var bend = (Math.random() - 0.5) * 0.5 * len;   // her parçacık kendi kavisiyle uçar
        parts.push({ ax: A[0], ay: A[1], bx: B[0], by: B[1], cx: (A[0] + B[0]) / 2 - dy / len * bend, cy: (A[1] + B[1]) / 2 + dx / len * bend,
          delay: Math.random() * 220, dur: 480 + Math.random() * 320 });
      }
      var end = 0;
      parts.forEach(function (q) { end = Math.max(end, q.delay + q.dur); });
      beams.push({ parts: parts, age: 0, end: end, hit: to(-1), inward: inward, done: false });
      runBeams();
    }
    function runBeams() { if (!bRun) { bRun = true; bLast = 0; window.requestAnimationFrame(beamFrame); } }
    // ---------- yer değiştirme: Jarvis parçalarına ayrılıp yeni yerine akar, orada parçacık parçacık yeniden kurulur ----------
    // Her görünen parçacık eski yerinden (fAx, fAy) yeni yerine gider: fDe kalkış, fDu süre. Kalkışlar dağınıktır (hedefe bakan
    // kenar önce): Jarvis bir bütün olarak kaymaz, kenarından çözülür. Yolda parçacıklar iki merkezi birleştiren eksene (fC)
    // toplanıp bir akış olur (fJ: akıştaki yanal yeri), sonra yeni yerlerine açılır. Varış noktası her karede parçacığın Jarvis'teki
    // o anki yeridir (halkalar dönse de iniş kesintisiz); vardığı an Jarvis'in kendi tuvaline geçer, yapı inenlerle kurulur.
    // Küre eski yerinde söner (fO), yenisinde son parçacıklarla belirir (draw()).
    var fAx = new Float32Array(CAP), fAy = new Float32Array(CAP), fJ = new Float32Array(CAP), fDe = new Float64Array(CAP), fDu = new Float32Array(CAP);   // fDe: performance.now(), günler sonra da hassas
    var fB = null, fO = null, fT0 = 0, fEnd = 0, fC = [0, 0, 1, 0], fGrad = null;
    function onScreen(r, i) { var k = r.width / 400; return [r.left + x[i] * k, r.top + y[i] * k]; }
    function fpos(i, now) {
      var B = onScreen(fB, i), t = (now - fDe[i]) / fDu[i];
      if (t <= 0) return [fAx[i], fAy[i]];
      var e = ease(Math.min(1, t)), px = fAx[i] + (B[0] - fAx[i]) * e, py = fAy[i] + (B[1] - fAy[i]) * e;
      // Eksene uzaklık yolun ortasında en az (akış), uçlarda tam (Jarvis'in biçimi)
      var dx = fC[2] - fC[0], dy = fC[3] - fC[1], L = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / L, ny = dx / L;
      var off = (px - fC[0]) * nx + (py - fC[1]) * ny, s = Math.sin(Math.PI * e), to = off * (1 - 0.6 * s) + fJ[i] * s;
      return [px + (to - off) * nx, py + (to - off) * ny];
    }
    // a, b: Jarvis'in eski ve yeni kutusu; dönen değer süredir (ms). Yarıda kesilirse yoldaki parçacıklar bulundukları yerden yeni hedefe döner.
    function move(a, b) {
      if (!bg || !a || !b || !(a.width > 0) || !(b.width > 0)) return 0;
      var now = window.performance.now(), live = fB && now < fEnd, end = now;
      var ax = a.left + a.width / 2, ay = a.top + a.height / 2, bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var dx = bx - ax, dy = by - ay, L = Math.sqrt(dx * dx + dy * dy) || 1;
      for (var i = 0; i < N; i++) {
        var A = live && now < fDe[i] + fDu[i] ? fpos(i, now) : onScreen(a, i);
        var p = Math.max(-1, Math.min(1, ((A[0] - ax) * dx + (A[1] - ay) * dy) / L / (a.width / 2)));   // 1: hedefe bakan kenar
        fAx[i] = A[0]; fAy[i] = A[1]; fJ[i] = (Math.random() - 0.5) * 0.12 * a.width;
        fDe[i] = now + (1 - p) * 110 + Math.random() * 200;
        fDu[i] = 520 + Math.random() * 300;
        end = Math.max(end, fDe[i] + fDu[i]);
      }
      fC = [ax, ay, bx, by]; fO = live ? null : a; fB = b; fT0 = now; fEnd = end;
      flash = Math.max(flash, 0.35);
      runBeams(); wake();
      return end - now;
    }
    // Yoldaki parçacıklar renk ve parlaklık kümelerine ayrılıp küme küme boyanır. İz yok: izler akışta üst üste binip çizgi gibi
    // görünüyordu. Soluk olanlar yolda çizilmez, inince belirir. Çıkış yerindeki küre ilk 300 ms'de söner.
    var FA = [0.25, 0.55, 0.9];
    function drawFlight(now) {
      if (!fB || now >= fEnd) return;
      var k = fB.width / 400, h = Math.max(1.3, 1.6 * k), i, j, a, P, q = [[], [], [], [], [], [], [], [], []];
      if (fO && now - fT0 < 300) {
        if (!fGrad) fGrad = discGrad(bg);
        bg.save(); bg.globalAlpha = 1 - (now - fT0) / 300; bg.translate(fO.left, fO.top); bg.scale(fO.width / 400, fO.width / 400);
        drawOrb(bg, fGrad, ga[GLOBE]); bg.restore();
      }
      for (i = 0; i < N; i++) {
        a = al[i] * ga[gp[i]];
        if (a < 0.05 || now >= fDe[i] + fDu[i]) continue;
        P = fpos(i, now); q[cl[i] * 3 + (a < 0.3 ? 0 : a < 0.65 ? 1 : 2)].push(P[0] - h / 2, P[1] - h / 2);
      }
      for (j = 0; j < 9; j++) {
        if (!q[j].length) continue;
        bg.globalAlpha = FA[j % 3]; bg.fillStyle = COL[(j / 3) | 0]; bg.beginPath();
        for (i = 0; i < q[j].length; i += 2) bg.rect(q[j][i], q[j][i + 1], h, h);
        bg.fill();
      }
    }
    function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function at2(q, t) { var u = 1 - t; return [u * u * q.ax + 2 * u * t * q.cx + t * t * q.bx, u * u * q.ay + 2 * u * t * q.cy + t * t * q.by]; }
    var assembly=null;
    function finishAssembly() {
      if (!assembly) return;
      assembly.clear();
      assembly=null;
      if (bc.hasAttribute("popover")) {
        if (bc.matches(":popover-open")) bc.hidePopover();
        bc.removeAttribute("popover");
      }
    }
    function assemble(job) {
      if (!bg || !job.node.open) return;
      if (assembly && assembly.node===job.node && job.quick) return;
      finishAssembly();
      assembly=job;
      job.node.classList.add("assembling");
      // Maske parçacıkları da kesmesin. Tuvali pencerenin üstünde, ayrı ve tıklanamaz tut.
      if (bc.parentNode!==document.body) document.body.appendChild(bc);
      if (bc.showPopover) {
        bc.setAttribute("popover","manual");
        try { bc.showPopover(); } catch (_) { bc.removeAttribute("popover"); }
      }
      runBeams();
    }
    function beamFrame(now) {
      var layer = assembly ? document.body : document.querySelector && document.querySelector("dialog[open]") || document.body;
      if (bc.parentNode !== layer && layer.appendChild) layer.appendChild(bc);
      var dt = bLast ? Math.min(50, now - bLast) : 16, w = window.innerWidth, h = window.innerHeight, d = Math.min(2, window.devicePixelRatio || 1);
      bLast = now;
      if (bc.width !== Math.round(w * d) || bc.height !== Math.round(h * d)) { bc.width = Math.round(w * d); bc.height = Math.round(h * d); }
      bg.setTransform(d, 0, 0, d, 0, 0);
      bg.clearRect(0, 0, w, h);
      bg.strokeStyle = "#FF3040"; bg.fillStyle = "#FFE2DE"; bg.lineCap = "round";
      beams.forEach(function (b) {
        b.age += dt;
        bg.beginPath();
        var heads = [];
        b.parts.forEach(function (q) {
          var t = (b.age - q.delay) / q.dur;
          if (t <= 0 || t >= 1.25) return;
          var p1 = ease(Math.min(1, t)), p0 = ease(Math.max(0, Math.min(1, t) - 0.035)), A = at2(q, p0), B = at2(q, p1);
          bg.moveTo(A[0], A[1]); bg.lineTo(B[0], B[1]);
          if (t < 1) heads.push(B);
        });
        var fade = b.age > b.end ? Math.max(0, 1 - (b.age - b.end) / 260) : 1;
        bg.globalAlpha = 0.6 * fade; bg.lineWidth = 1; bg.stroke();
        bg.globalAlpha = fade;
        heads.forEach(function (H) { bg.fillRect(H[0] - 1, H[1] - 1, 2, 2); });
        // Varış: hedefte bir halka açılır (Jarvis'e varınca Jarvis parlar)
        var since = b.age - b.end + 160;
        if (since > 0 && since < 420) {
          var k = since / 420;
          bg.globalAlpha = 0.8 * (1 - k); bg.lineWidth = 1.2;
          bg.beginPath(); bg.arc(b.hit[0], b.hit[1], 4 + k * (b.inward ? 26 : 20), 0, TAU); bg.stroke();
          if (b.inward && !b.done) { b.done = true; flash = 0.6; burst(200, 200, 3); }
        }
        if (b.age > b.end + 420) b.gone = true;
      });
      drawDust(dt);
      drawFlight(now);
      if (assembly) {
        var keep=false;
        try { keep=assembly.draw(bg,dt); }
        finally { if (!keep) finishAssembly(); }
      }
      bg.globalAlpha = 1;
      beams = beams.filter(function (b) { return !b.gone; });
      dust = dust.filter(function (f) { return !f.gone; });
      if (assembly || beams.length || dust.length || fB && now < fEnd) window.requestAnimationFrame(beamFrame);
      else {
        bRun = false;
        bg.setTransform(1, 0, 0, 1, 0, 0);
        bg.clearRect(0, 0, bc.width, bc.height);
        if (bc.parentNode !== document.body && document.body.appendChild) document.body.appendChild(bc);
      }
    }
    // Jarvis'in kenarından, hedefe dönük yarım daireden çıkan noktalar
    function rim(tx, ty) {
      return function () {
        var c = center(), a = Math.atan2(ty - c.y, tx - c.x) + (Math.random() - 0.5) * 1.1, r = c.r * (0.55 + Math.random() * 0.4);
        return [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r];
      };
    }
    // ---------- yoktan var etme: bilgisayarda sağdaki bölümü Jarvis kendi parçacıklarıyla kurar ----------
    // Parçacıklar bölümün yerinde havada belirir, toplanıp sol kenarı, üst şeridin çizgisini ve köşe işaretlerini çizer;
    // yüzey bu sırada yukarıdan aşağı belirir (CSS). Kapanınca bölüm parçacıklara dağılıp söner. Hiçbiri sohbetin üstünden geçmez.
    var dust = [];
    // Çerçevenin noktaları; gap: kenar boyunca noktalar arası piksel (büyüdükçe daha az parçacık)
    // Bir doğru boyunca d piksel arayla noktalar
    function seg(pts, x0, y0, x1, y1, d) {
      var n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / d));
      for (var k = 0; k <= n; k++) pts.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]);
    }
    // Dört köşedeki nişangâh işaretleri: kenardan s içeride, L uzunluğunda
    function brackets(pts, r, s, L, d) {
      [[r.left + s, r.top + s, 1, 1], [r.right - s, r.top + s, -1, 1], [r.left + s, r.bottom - s, 1, -1], [r.right - s, r.bottom - s, -1, -1]].forEach(function (c) {
        seg(pts, c[0], c[1], c[0] + c[2] * L, c[1], d);
        seg(pts, c[0], c[1], c[0], c[1] + c[3] * L, d);
      });
      return pts;
    }
    function edges(r, bar, gap) {
      var pts = [];
      seg(pts, r.left + 0.5, r.top, r.left + 0.5, r.bottom, gap);
      seg(pts, r.right - 0.5, r.top, r.right - 0.5, r.bottom, gap);   // soldaki yüzeyin iç kenarı sağdadır
      if (bar > 0) seg(pts, r.left, r.top + bar, r.right, r.top + bar, gap * 1.4);
      return brackets(pts, r, 8, 16, 3);
    }
    function inside(r, pad) { return [r.left + pad + Math.random() * (r.width - 2 * pad), r.top + pad + Math.random() * (r.height - 2 * pad)]; }
    // list: [başlangıç, varış] çiftleri. inward: belirip yerine oturur, stay ms kalır, sonra söner; değilse yol boyunca söner.
    // spread: parçacıkların en geç kaç ms sonra yola çıkacağı; base: yol süresi (verilmezse içe 380, dışa 520 ms ve üstü)
    function scatter(list, inward, stay, spread, base, frame) {
      if (!bg || !list.length) return;
      var end = 0, parts = list.map(function (p) {
        var A = p[0], B = p[1], dx = B[0] - A[0], dy = B[1] - A[1], len = Math.sqrt(dx * dx + dy * dy) || 1, bend = (Math.random() - 0.5) * 0.6 * len;
        var q = { ax: A[0], ay: A[1], bx: B[0], by: B[1], cx: (A[0] + B[0]) / 2 - dy / len * bend, cy: (A[1] + B[1]) / 2 + dx / len * bend,
          delay: Math.random() * spread, dur: (base || (inward ? 380 : 520)) + Math.random() * (base ? base / 2 : 260), hot: Math.random() < 0.22 };
        end = Math.max(end, q.delay + q.dur);
        return q;
      });
      dust.push({ frame:frame, parts: parts, age: 0, inward: inward, stay: stay, end: end + (inward ? stay + 360 : 0) });
      runBeams();
    }
    function drawDust(dt) {
      dust.forEach(function (f) {
        f.age += dt;
        f.parts.forEach(function (q) {
          var t = (f.age - q.delay) / q.dur;
          if (t <= 0) return;
          var u = Math.min(1, t), a = f.inward ? (t < 1 ? t * 3 : 1 - (f.age - q.delay - q.dur - f.stay) / 360) : 1 - u;
          if (a <= 0) return;
          var p = at2(q, f.inward ? 1 - Math.pow(1 - u, 3) : u * (2 - u));
          bg.globalAlpha = Math.min(1, a) * (q.hot ? 1 : 0.7);
          bg.fillStyle = q.hot ? "#FFE2DE" : "#FF3040";
          bg.fillRect(p[0] - 0.9, p[1] - 0.9, 1.8, 1.8);
        });
        if (f.age > f.end) f.gone = true;
      });
    }
    // Bölümün içinden ya da bir tuştan dışarı savrulan parçacıklar (dağılma ve kıvılcım)
    function blowOut(points, reach, drift, spread) {
      scatter(points.map(function (A) {
        var a = Math.random() * TAU, d = reach * (0.35 + Math.random() * 0.65);
        return [A, [A[0] + Math.cos(a) * d + drift[0], A[1] + Math.sin(a) * d + drift[1]]];
      }), false, 0, spread);
    }
    // Uzanma: Jarvis'in o yöne bakan yüzü öne fırlar
    function reachTo(tx, ty) {
      lookAt(tx, ty, true);
      hold = 80;
      var ux = Math.cos(aimA), uy = Math.sin(aimA);
      for (var i = 0; i < N; i++) {
        var ex = x[i] - 200, ey = y[i] - 200, d = Math.sqrt(ex * ex + ey * ey) + 0.01, c = (ex * ux + ey * uy) / d;
        if (c > 0.55) { var f = 7 * (c - 0.55) / 0.45 * (0.4 + rn[i]); vx[i] += ux * f; vy[i] += uy * f; }
      }
    }
    return {
      assemble: assemble, text: text, wake: wake, shown: visible,
      // İmlece ya da üzerine gelinen kutuya bakar; away: yeniden kendi başına gezinir
      look: function (cx, cy, strong) { if (strong) over = true; if (strong || look !== 2) lookAt(cx, cy, strong); },
      away: function () { over = false; look = 0; },
      // Bir kutuya basılınca: o yöne uzanır ve kutuya parçacık akıtır (kutu küçükse daha az parçacık)
      reach: function (box, big) {
        if (!box || !(box.width > 0)) return;
        var m = mid(box);
        reachTo(m[0], m[1]);
        stream(rim(m[0], m[1]), function () { return [box.left + box.width * (0.2 + Math.random() * 0.6), box.top + box.height * (0.25 + Math.random() * 0.5)]; }, big ? 56 : 26, false);
      },
      // Yazılan mesaj yazma çubuğundan Jarvis'e akar
      absorb: function (box) {
        if (!box || !(box.width > 0)) return;
        var c = center(), m = mid(box);
        lookAt(m[0], m[1], true); hold = 50;
        stream(function () { return [box.left + Math.random() * box.width, box.top + Math.random() * box.height]; },
          function (k) { return k < 0 ? [c.x, c.y] : [c.x + (Math.random() - 0.5) * c.r * 0.5, c.y + (Math.random() - 0.5) * c.r * 0.5]; }, 40, true);
      },
      // Jarvis'in cevabı Jarvis'ten yeni satıra akar
      emit: function (box) {
        if (!box || !(box.width > 0)) return;
        var m = mid(box);
        lookAt(m[0], m[1], true); hold = 70;
        stream(rim(m[0], m[1]), function () { return [box.left + Math.random() * Math.min(box.width, 260), box.top + 6 + Math.random() * Math.min(box.height, 22)]; }, 40, false);
      },
      // Bilgisayarda bölüm sağda yoktan var olur (r: bölümün kutusu, bar: üst şeridin yüksekliği).
      // quick: bir bölümden ötekine geçerken; çerçeve zaten açık, daha az parçacıkla yeniden kurulur.
      make: function (r, bar, quick, framed) {
        if (!bg || !r || !(r.width > 0)) return;
        var gap = quick ? 11 : 7, pts = edges(r, bar, gap);
        if (framed) {
          seg(pts, r.left, r.top + 1, r.right, r.top + 1, gap);
          seg(pts, r.left, r.bottom - 1, r.right, r.bottom - 1, gap);
          // Hızlı sekme değişimlerinde önceki çerçeveler yeni içeriğin üstünde kalmasın.
          dust = dust.filter(function(f){return !f.frame;});
        }
        var m = mid(r), list = pts.map(function (p) { return [inside(r, 24), p]; });
        for (var k = 0; k < (quick ? 0 : 90); k++) { var B = inside(r, 50); list.push([[B[0] + (Math.random() - 0.5) * 80, B[1] + (Math.random() - 0.5) * 80], B]); }
        scatter(list, true, quick ? 120 : 260, quick ? 90 : 200, quick && framed ? 210 : 0, framed);
        // Jarvis önce basılan kutuya uzanır, hemen ardından sağa döner ve parlar: bölümü o kuruyor
        setTimeout(function () { lookAt(m[0], m[1], true); hold = 75; flash = Math.max(flash, 0.35); }, quick ? 0 : 140);
      },
      // Kapanış: bölüm yerinde parçacıklara dağılıp söner (hafifçe yukarı). n: içinden savrulan parçacık sayısı (gösterge için az)
      unmake: function (r, n) {
        if (!bg || !r || !(r.width > 0)) return;
        var pts = edges(r, 0, 12);
        for (var k = 0; k < (n || 110); k++) pts.push(inside(r, 20));
        blowOut(pts, 60, [0, -24], 160);
      },
      // İmleç bir göstergeye gelince köşe işaretleri çevreden uçan parçacıklarla kurulur, çıkınca parçacıklara dağılır
      // (CSS'teki işaretler parçacıklar indikten sonra belirir)
      corners: function (r, on) {
        if (!bg || !r || !(r.width > 0)) return;
        var pts = brackets([], r, 6, 9, 1.5);
        if (on) scatter(pts.map(function (P) { var a = Math.random() * TAU, d = 12 + Math.random() * 30; return [[P[0] + Math.cos(a) * d, P[1] + Math.sin(a) * d], P]; }), true, 120, 90, 200);
        else blowOut(pts, 26, [0, 0], 50);
      },
      // Bilgisayarda Jarvis yer değiştirir (a, b: eski ve yeni kutusu): parçacıklar yeni yere uçup orada birleşir
      move: move,
      // Bilgisayarda sağdaki bölümün içinde basılan tuş: akış sohbetin üstünden geçmesin diye parçacıklar yerinde kıvılcımlanır
      spark: function (box) {
        if (!bg || !box || !(box.width > 0)) return;
        var pts = [];
        for (var k = 0; k < 22; k++) pts.push([box.left + Math.random() * box.width, box.top + Math.random() * box.height]);
        blowOut(pts, 34, [0, 0], 60);
      },
      level: function (v) { lvlT = v; },
      // Açık pencere sayfanın kalanını inert yapar, Jarvis imleci kendisi duyamaz: belgeden gelen hareket buraya aktarılır
      feel: function (ev) {
        var r = host.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) { pOn = false; return; }
        feel(ev);
      },
      word: function () { voicePeak=0.85; },
      signal: function (kind) {
        warning=kind==="alert"; signalAge=60;
        if(!warning) flash=0.65;
        wake();
      },
      // Dokunuş: dokunulan yerden dalga (klavyeyle basılınca ortadan)
      burst: function (ev) { var p = ev && ev.detail && typeof ev.clientX === "number" ? at(ev) : [200, 200]; burst(p[0], p[1], 11); },
      pulse: function () { burst(200, 200, 5); },
      // Parmakla parçacıklarla oynandıysa dokunuş sayılmaz (konuşma başlamaz)
      dragged: function () { var m = moved; moved = false; return m; },
    };
  })();

  // ---------- panel: Jarvis'in altındaki gösterge ızgarası. Her hücre kendi bölümünü açar ----------
  // Değer değişince rakam bir kez titreşir (ekran tazelenmesi gibi); değişmeyen değer kıpırdamaz.
${PARTICLE_PAGES}
${WAKE_DETECTOR}
  var lastData = null, KINDS = { tarih: "Tarih", hatirlatma: "Hatırlatma", fitness: "Fitness" };
  function put(id, text, cls) {
    var n = $(id), t = String(text), was = n.textContent;
    n.textContent = t;
    n.className = cls + (was && was !== t && was !== "-" && was !== "--:--" ? " blip" : "");
  }
  function sub(id, text, tone) { var n = $(id); n.textContent = text || ""; n.className = "csub" + (tone ? " " + tone : ""); }
  function deckPc(pc) {
    var on = Boolean(pc && pc.online), paired = Boolean(pc && pc.paired);
    put("kPc", !paired ? "Bağlı değil" : on ? "Açık" : "Kapalı", "big word" + (on ? " now" : paired ? "" : " dim"));
    sub("kPcSub", !paired ? "Telegram'da /pc bağla" : on ? "Kilitle, uyut, ses" : "Uykuda ya da kapalı");
  }
  function renderDeck(data) {
    if (data) lastData = data; else data = lastData;
    if (!data) return;
    var now = Date.now();
    $("greet").textContent = data.greeting || "Merhaba efendim";
    $("date").textContent = fDate.format(new Date(now));

    // Ders: şu anki, sıradaki ya da bir sonraki günün ilki
    var L = data.lessons || {}, today = L.today || [];
    var cur = today.filter(function (x) { return x.startMs <= now && now < x.endMs; })[0];
    var nxt = today.filter(function (x) { return x.startMs > now; })[0];
    var tom = L.next && L.next.lessons && L.next.lessons[0];
    var place = function (x) { return x.code + (x.room ? " · " + x.room : ""); };
    if (cur) {
      $("kDersLab").textContent = "Şu an derste · bitiş";
      put("kDers", cur.end, "big now");
      sub("kDersSub", place(cur) + " · " + short(cur.endMs) + " kaldı");
    } else if (nxt) {
      $("kDersLab").textContent = "Sıradaki ders";
      put("kDers", nxt.start, "big" + (nxt.startMs - now < 36e5 ? " soon" : ""));
      sub("kDersSub", place(nxt) + " · " + short(nxt.startMs) + " sonra");
    } else if (tom) {
      $("kDersLab").textContent = L.next.label + " · ilk ders";
      put("kDers", tom.start, "big");
      sub("kDersSub", place(tom));
    } else {
      $("kDersLab").textContent = "Ders";
      put("kDers", "--:--", "big dim");
      sub("kDersSub", "Bugün ders yok");
    }

    var hw = data.homework || [], late = hw.filter(function (h) { return h.overdue; }).length;
    var first = hw.filter(function (h) { return !h.overdue; })[0];
    put("kOdev", String(hw.length), "big" + (late ? " late" : hw.length ? "" : " dim"));
    if (late) sub("kOdevSub", late + " gecikti", "late");
    else if (first) sub("kOdevSub", "En yakın " + short(first.due), first.due - now < 864e5 ? "soon" : "");
    else sub("kOdevSub", data.canvas ? "Bekleyen yok" : "Canvas'a ulaşılamadı");

    var up = (data.upcoming || [])[0];
    put("kYakin", up ? up.text : "Boş", "big word" + (up ? "" : " dim"));
    sub("kYakinSub", up ? dayLabel(up.at) + (up.allDay ? "" : " " + fTime.format(new Date(up.at))) + " · " + (KINDS[up.kind] || "Kayıt") : "Tarih ya da randevu yok");

    var menu = data.menu || [];
    put("kYemek", menu.length ? menu.slice(0, 2).join(", ") : "Menü yok", "big word" + (menu.length ? "" : " dim"));
    sub("kYemekSub", menu.length > 2 ? "+" + (menu.length - 2) + " çeşit daha" : menu.length ? "Bugün" : "");

    var rems = data.reminders || [], dates = data.dates || [];
    put("kHatir", String(rems.length), "big" + (rems.length ? "" : " dim"));
    sub("kHatirSub", rems[0] ? dayLabel(rems[0].at) + " " + fTime.format(new Date(rems[0].at)) : dates.length ? dates.length + " tarih bekliyor" : "Bekleyen yok", !rems[0] && dates.length ? "soon" : "");

    var mails = data.mails || [], fresh = mails.filter(function (m) { return isToday(m.at); }).length;
    put("kMail", String(fresh), "big" + (fresh ? "" : " dim"));
    sub("kMailSub", mails[0] && mails[0].at ? "Son: " + ago(mails[0].at) : "Mail bilgisi yok");

    var gr = data.grades || {}, g0 = (gr.graded || [])[0], t0 = (gr.totals || [])[0], gShown = g0 ? g0.shown : t0 ? t0.shown : "";
    var gNew = Boolean(g0 && g0.at && Date.now() - g0.at < 864e5), gWas = $("kNot").textContent;
    put("kNot", gShown || "Not yok", "big" + (gShown.length > 7 ? " word" : "") + (gShown ? "" : " dim"));
    sub("kNotSub", (gNew ? "Yeni · " : "") + (g0 ? g0.course + " · " + g0.name : t0 ? t0.course + " ortalaması" : data.canvas ? "Henüz girilmiş not yok" : "Canvas'a ulaşılamadı"), gNew ? "yeni" : "");
    // Açıkken yeni not geldi: değer kutuda parçacıklarla kurulur
    if (gNew && gWas !== "-" && gWas !== $("kNot").textContent) { var nc = document.querySelector('.cell[data-go="s-notlar"]').getBoundingClientRect(); if (nc.width > 0) core.make(nc, 0, true); }

    var ak = data.aklimda || [];
    put("kAkl", String(ak.length), "big" + (ak.length ? "" : " dim"));
    sub("kAklSub", data.resume ? "Kaldığın yer · " + data.resume.text : ak[0] ? ak[0].text : "Liste boş");

    deckPc(data.pc);
    // Hiçbir cihaz bildirim almıyorsa zil uyarır (otomatik bildirimlerin Telegram yedeği yok)
    var bell = $("agendaBell"), noDevice = data.pushDevices === 0;
    bell.classList.toggle("nodevice", noDevice);
    bell.title = noDevice ? "Bildirimler hiçbir cihaza gitmiyor: dokun, Bildirim testi'ne bas" : "Bildirim merkezi";

    var a = data.ani || {};
    put("kAni", a.today ? "Bugün tamam" : "Bugün boş", "big word" + (a.today ? " now" : ""));
    sub("kAniSub", a.streak >= 2 ? a.streak + " gün üst üste" : a.count ? a.count + " sayfa" : "İlk sayfayı aç");
  }

  $("flowToggle").onclick = function () {
    var open = $("dayFlow").hidden;
    $("dayFlow").hidden = !open;
    $("lessons").hidden = open;
    this.setAttribute("aria-expanded", String(open));
    this.textContent = open ? "Yalnızca dersleri göster" : "Gün akışını göster";
    if (lastData) renderFlow(lastData);
    revealPanel($(open ? "dayFlow" : "lessons"),true);
  };

  function renderFlow(data) {
    var box = $("dayFlow"), now = Date.now(), ul = el("ul", "list");
    if (box.hidden) return;
    box.textContent = "";
    (data.dayFlow || []).forEach(function (x) {
      var active = x.at <= now && now < x.end;
      var title = el("span", null, x.title);
      if (x.conflict) title.appendChild(el("span", "tag soon", "ÇAKIŞMA"));
      var detail = x.detail + (x.end ? " · " + fTime.format(x.at) + "–" + fTime.format(x.end) : "");
      var cls = active ? "now" : (x.end || x.at) <= now ? "past" : "";
      ul.appendChild(row(fTime.format(x.at), title, detail + (active ? " · ŞU AN" : ""), cls + (x.conflict ? " overlap" : "")));
    });
    if (ul.childElementCount) box.appendChild(ul);
    else empty(box, "Bugün için gösterilecek kayıt yok.");
    if (!data.canvas) box.appendChild(el("div", "empty", "Bazı Canvas teslimleri eksik olabilir."));
  }

  function renderLessons(data) {
    renderFlow(data);
    var box = $("lessons"), now = Date.now(), list = data.lessons.today, ul = el("ul", "list"), n = 0;
    box.textContent = "";
    list.forEach(function (x) {
      var cls = x.endMs < now ? "past" : (x.startMs <= now ? "now" : "");
      if (x.endMs >= now) n++;
      ul.appendChild(row(x.start, (x.name ? x.name + " " : "") + x.code, (x.room ? x.room + " · " : "") + x.start + "–" + x.end + (cls === "now" ? " · ŞU AN" : ""), cls));
    });
    if (list.length) box.appendChild(ul); else box.appendChild(el("div", "empty", "Bugün ders yok."));
    if (data.lessons.next) {
      box.appendChild(el("div", "subhead", data.lessons.next.label.toUpperCase()));
      var ul2 = el("ul", "list");
      data.lessons.next.lessons.forEach(function (x) {
        ul2.appendChild(row(x.start, (x.name ? x.name + " " : "") + x.code, x.room || ""));
      });
      box.appendChild(ul2);
    }
    $("cLessons").textContent = list.length ? n + " / " + list.length : "";
    return n;
  }

  function renderHomework(data) {
    var box = $("homework"), ul = el("ul", "list");
    box.textContent = "";
    $("cHomework").textContent = "";
    if (!data.canvas && !data.homework.length) return empty(box, "Canvas'a şu an ulaşılamadı.");
    if (!data.homework.length) return empty(box, "Bekleyen ödev yok. Keyfine bak efendim.");
    data.homework.forEach(function (h) {
      var title = h.url ? el("a", null, h.name) : el("span", null, h.name);
      if (h.url) { title.href = h.url; title.target = "_blank"; title.rel = "noopener noreferrer"; }
      var wrap = el("span");
      wrap.appendChild(title);
      var soon = !h.overdue && h.due - Date.now() < 864e5;
      if (h.overdue) wrap.appendChild(el("span", "tag late", "GECİKTİ"));
      else if (soon) wrap.appendChild(el("span", "tag soon", "YAKIN"));
      ul.appendChild(row(dayLabel(h.due), wrap, h.course + " · " + fTime.format(new Date(h.due)) + " · " + left(h.due), h.overdue ? "late" : ""));
    });
    box.appendChild(ul);
    if (!data.canvas) box.appendChild(el("div", "empty", "Bazı Canvas teslimleri eksik olabilir."));
    $("cHomework").textContent = data.homework.length + " ödev";
  }

  function renderGrades(data) {
    var box = $("grades"), gr = data.grades || {}, graded = gr.graded || [], totals = gr.totals || [];
    box.textContent = "";
    $("cNotlar").textContent = graded.length ? graded.length + " not" : "";
    if (!graded.length && !totals.length) return empty(box, data.canvas ? "Henüz girilmiş bir not görünmüyor." : "Canvas'a şu an ulaşılamadı.");
    if (graded.length) {
      var ul = el("ul", "list");
      graded.forEach(function (g) {
        var title = g.url ? el("a", null, g.name) : el("span", null, g.name), wrap = el("span");
        if (g.url) { title.href = g.url; title.target = "_blank"; title.rel = "noopener noreferrer"; }
        wrap.appendChild(title);
        wrap.appendChild(el("span", "tag", g.shown));
        ul.appendChild(row(g.at ? dayLabel(g.at) : "-", wrap, g.course));
      });
      box.appendChild(ul);
    }
    if (totals.length) {
      box.appendChild(el("h3", "subhead", "Derslerde güncel durum"));
      var tl = el("ul", "list");
      totals.forEach(function (t) { tl.appendChild(row(t.course, t.shown)); });
      box.appendChild(tl);
    }
  }

  // "Sil": ilk dokunuş "Emin misin?" diye sorar, ikincisi siler ve paneli yeniler (zaten silinmişse de yeniler).
  // Jarvis bir sonuç yazdıysa (fitness iptali) yazma çubuğunun üstünde görünür.
  function delButton(url, body) {
    var b = el("button", "mini", "Sil");
    b.type = "button";
    b.addEventListener("click", function () {
      if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "Emin misin?"; return; }
      b.disabled = true; b.textContent = "…";
      fetch(url, { method: "DELETE", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(function (res) { if (!res.ok && res.status !== 404) throw new Error("http"); return res.json().catch(function () { return {}; }); })
        .then(function (r) { if (r && r.text) note(r.text); load(); })
        .catch(function () { b.disabled = false; b.classList.remove("warn"); b.textContent = "Sil"; });
    });
    return b;
  }
  function renderUpcoming(data) {
    var box = $("upcoming"), ul = el("ul", "list"), kinds = { tarih: "TARİH", hatirlatma: "HATIRLATMA", fitness: "FİTNESS" };
    box.textContent = "";
    $("cUpcoming").textContent = "";
    if (!data.upcoming.length) return empty(box, "Yaklaşan bir tarih, hatırlatma ya da randevu yok.");
    data.upcoming.forEach(function (u) {
      var t = el("span"), w = el("span", "rem");
      if (kinds[u.kind]) t.appendChild(el("span", "kind", kinds[u.kind]));
      t.appendChild(document.createTextNode(u.text));
      w.appendChild(t);
      if (u.kind === "hatirlatma" && u.key) w.appendChild(delButton("/panel/reminder", { key: u.key }));
      if (u.kind === "tarih" && u.id) w.appendChild(delButton("/panel/date", { id: u.id }));
      if (u.kind === "fitness" && u.date) w.appendChild(delButton("/panel/fitness", { date: u.date }));   // sitede iptal edilir
      ul.appendChild(row(dayLabel(u.at), w, u.allDay ? "" : fTime.format(new Date(u.at)) + " · " + left(u.at)));
    });
    box.appendChild(ul);
    $("cUpcoming").textContent = data.upcoming.length + " kayıt";
  }

  // Aklımda: saati olmayan yapılacaklar. ✓'ye dokununca yapıldı sayılır ve listeden düşer.
  // (Ayrı adı var: aynı adla yazılınca maillerin "3 sa önce" yazısını eziyordu.)
  function agoDays(ms) {
    var d = Math.floor((Date.now() - ms) / 864e5);
    return d <= 0 ? "bugün" : d === 1 ? "dün" : d + " gün önce";
  }
  // Düzenleme başladığında görülen kimliği koru. Başka cihazdan gelen değişiklik taslağı ezmez.
  var resumeItem, resumeBase, resumeEditing = false, resumeBusy = false;
  function renderResume(item) {
    resumeItem = item;
    $("resumeText").textContent = item ? item.text : item === null ? "Sıradaki adımını yazarak burada bırakabilirsin." : "Kaldığın yer okunamadı.";
    $("resumeEdit").textContent = item ? "Düzenle" : "Adım ekle";
    $("resumeEdit").disabled = item === undefined || resumeBusy;
    $("resumeDone").classList.toggle("hidden", !item);
    $("resumeDone").disabled = resumeBusy;
    $("resumeActions").classList.toggle("hidden", resumeEditing);
    $("resumeForm").classList.toggle("hidden", !resumeEditing);
    if (!$("welcomeCard").classList.contains("hidden") && lastData) welcomeTask(lastData);
  }
  $("resumeEdit").addEventListener("click", function () {
    if (resumeBusy || resumeItem === undefined) return;
    resumeEditing = true;
    resumeBase = resumeItem ? resumeItem.id : null;
    $("resumeInput").value = resumeItem ? resumeItem.text : "";
    $("resumeState").textContent = "";
    renderResume(resumeItem);
    $("resumeInput").focus();
  });
  $("resumeCancel").addEventListener("click", function () {
    if (resumeBusy) return;
    resumeEditing = false;
    $("resumeInput").value = $("resumeState").textContent = "";
    renderResume(resumeItem);
  });
  async function changeStep(action) {
    if (resumeBusy || resumeItem === undefined || (action === "done" && !resumeItem)) return;
    var done = action === "done", input = $("resumeInput"), state = $("resumeState");
    var body = { action: action, expected: done ? resumeItem.id : resumeBase };
    if (!done) body.text = input.value;
    resumeBusy = true;
    $("resumeForm").inert = true;
    state.textContent = "Kaydediliyor…";
    renderResume(resumeItem);
    try {
      var res = await fetch("/panel/resume", { method: "POST", headers: { Authorization: "Bearer " + key,
        "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.status === 401) { gate(RENEWED); return; }
      var data = await res.json();
      if (res.ok || data.conflict) {
        resumeItem = data.item;
        if (lastData) { lastData.resume = data.item; renderDeck(lastData); }
      }
      if (!res.ok) {
        state.textContent = data.conflict ? "Kayıt başka bir cihazda değişti. Güncel satırı kontrol et ve yeniden dene." : data.error || "Kaydedilemedi.";
        if (data.conflict && resumeEditing) resumeBase = resumeItem ? resumeItem.id : null;
        return;
      }
      resumeEditing = false;
      input.value = "";
      state.textContent = done ? "Tamamlandı." : "Sonraki adım kaydedildi.";
    } catch (e) { state.textContent = "Kaydı doğrulayamadım. Listeyi yenile."; }
    finally {
      resumeBusy = false;
      $("resumeForm").inert = false;
      renderResume(resumeItem);
    }
  }
  $("resumeForm").addEventListener("submit", function (ev) { ev.preventDefault(); changeStep("save"); });
  $("resumeDone").addEventListener("click", function () { changeStep("done"); });
  function welcomeTask(data) {
    var items = data.aklimda || [], task = items[items.length - 1];
    $("welcomeTask").textContent = data.resume ? "Kaldığın yer · " + data.resume.text :
      task ? "Aklımda · " + task.text : "Aklımda listesinde açık iş görünmüyor.";
  }
  function renderAklimda(data) {
    var box = $("aklimda"), list = data.aklimda || [];
    box.textContent = "";
    $("cAklimda").textContent = list.length ? list.length + " madde" : "";
    if (!list.length) return empty(box, "Liste boş. Yukarıya yaz ya da Jarvis'e söyle: \"aklımda kalsın, kitabı iade edeceğim\"");
    list.forEach(function (it) {
      var line = el("div", "ak");
      var b = el("button", "tick", "✓");
      b.type = "button"; b.title = "Yapıldı"; b.setAttribute("aria-label", "Yapıldı: " + it.text);
      b.addEventListener("click", function () {
        b.disabled = true; line.classList.add("done");
        fetch("/panel/aklimda", { method: "DELETE", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ id: it.id }) })
          .then(function (res) { if (!res.ok && res.status !== 404) throw new Error("http"); setTimeout(load, 500); })
          .catch(function () { b.disabled = false; line.classList.remove("done"); $("akState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; });
      });
      line.appendChild(b);
      line.appendChild(el("span", "txt", it.text));
      line.appendChild(el("span", "age", agoDays(it.at)));
      box.appendChild(line);
    });
  }
  $("akForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var input = $("akInput"), text = input.value.trim();
    if (!text) return;
    input.disabled = true; $("akState").textContent = "";
    fetch("/panel/aklimda", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ text: text }) })
      .then(function (res) { return res.json().then(function (r) { return { ok: res.ok, r: r }; }); })
      .then(function (x) {
        if (!x.ok) { $("akState").textContent = x.r.error || "Eklenemedi."; return; }
        input.value = ""; load();
      })
      .catch(function () { $("akState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; })
      .then(function () { input.disabled = false; input.focus(); });
  });

  // ---------- Anı defteri: her güne bir fotoğraf, sayfaları çevrilen bir defter ----------
  var MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  var fWeek = new Intl.DateTimeFormat("tr-TR", { timeZone: "UTC", weekday: "long" });
  function dayParts(d) { var p = d.split("-").map(Number); return { y: p[0], m: p[1], d: p[2] }; }
  function dayTitle(d) { var p = dayParts(d); return p.d + " " + MONTHS[p.m - 1] + " " + p.y; }
  function weekday(d) { var p = dayParts(d); return fWeek.format(new Date(Date.UTC(p.y, p.m - 1, p.d))); }
  var aniUrls = {};
  function aniPhoto(d, v) {
    var id = d + "." + v;
    if (!aniUrls[id]) {
      aniUrls[id] = fetch("/panel/ani/foto?d=" + d + "&v=" + encodeURIComponent(v), { headers: { Authorization: "Bearer " + key } })
        .then(function (res) { if (!res.ok) throw new Error("http"); return res.blob(); })
        .then(function (b) { return URL.createObjectURL(b); })
        .catch(function (err) { delete aniUrls[id]; throw err; });
    }
    return aniUrls[id];
  }
  var aniSum = null, aniDays = null;
  function renderAni(data) {
    var s = data.ani || { count: 0, today: false, streak: 0, last: null };
    aniSum = s;
    $("cAni").textContent = s.count ? s.count + " sayfa" : "";
    $("aniStatus").textContent = s.today ? "Bugünün sayfası hazır ✓" : "Bugün henüz fotoğraf yok";
    $("aniSub").textContent = s.streak >= 2 ? s.streak + " gün üst üste" : s.last ? "Son sayfa: " + dayTitle(s.last.d) : "İlk sayfanı bugün aç. Telegram'da fotoğrafın altına \"anı\" yazman da yeter.";
    $("aniAdd").textContent = s.today ? "Bugünü değiştir" : "Bugünü ekle";
    var thumb = $("aniThumb");
    if (!s.last) { thumb.textContent = "J"; thumb.removeAttribute("data-id"); return; }
    if (thumb.getAttribute("data-id") === s.last.d + s.last.v) return;
    thumb.setAttribute("data-id", s.last.d + s.last.v);
    aniPhoto(s.last.d, s.last.v).then(function (u) { thumb.textContent = ""; var im = el("img"); im.alt = dayTitle(s.last.d); im.src = u; thumb.appendChild(im); }).catch(function () {});
  }

  // Fotoğraf seçilince küçültülür (en uzun kenar 1440 px, JPEG): yükleme hızlı olur, defter yer kaplamaz
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var s = Math.min(1, 1440 / Math.max(im.naturalWidth, im.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(im.naturalWidth * s)); c.height = Math.max(1, Math.round(im.naturalHeight * s));
        var g = c.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        (function enc(q) {
          c.toBlob(function (b) {
            if (!b) return reject(new Error("resim"));
            if (b.size > 1400000 && q > .5) return enc(q - .13);
            resolve(b);
          }, "image/jpeg", q);
        })(.85);
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error("resim")); };
      im.src = url;
    });
  }
  function blobB64(b) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1] || ""); };
      r.onerror = function () { reject(new Error("okuma")); };
      r.readAsDataURL(b);
    });
  }
  function aniList() {
    return fetch("/panel/ani", { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { if (!res.ok) throw new Error("http"); return res.json(); })
      .then(function (r) { aniDays = r.days || []; return aniDays; });
  }
  var aniBlob = null;
  function aniWarn() {
    var d = $("aniDay").value, has = (aniDays || []).some(function (x) { return x.d === d; });
    $("aniWarn").textContent = has ? "Bu günün sayfası zaten var; fotoğrafı yenisiyle değişecek." : "";
  }
  $("aniAdd").addEventListener("click", function () { $("aniFile").value = ""; $("aniFile").click(); });
  $("aniFile").addEventListener("change", function () {
    var f = $("aniFile").files && $("aniFile").files[0];
    if (!f) return;
    $("aniState").textContent = "Fotoğraf hazırlanıyor…";
    shrink(f).then(function (b) {
      aniBlob = b;
      var old = $("aniPreview").src; if (old && old.indexOf("blob:") === 0) URL.revokeObjectURL(old);
      $("aniPreview").src = URL.createObjectURL(b);
      var today = fKey.format(new Date());
      $("aniDay").value = today; $("aniDay").max = today;
      $("aniCap").value = "";
      $("aniForm").classList.remove("hidden");
      revealPanel($("aniForm"),true);
      $("aniState").textContent = "";
      aniWarn();
      aniList().then(aniWarn).catch(function () {});
      $("aniCap").focus();
    }).catch(function () { $("aniState").textContent = "Bu fotoğrafı açamadım. Başka bir fotoğraf dener misin?"; });
  });
  $("aniDay").addEventListener("change", aniWarn);
  $("aniCancel").addEventListener("click", function () { $("aniForm").classList.add("hidden"); aniBlob = null; $("aniState").textContent = ""; });
  $("aniForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!aniBlob) return;
    var btn = $("aniSave"), d = $("aniDay").value;
    btn.disabled = true; $("aniState").textContent = "Deftere yapıştırılıyor…";
    blobB64(aniBlob).then(function (img) {
      return fetch("/panel/ani", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ d: d, cap: $("aniCap").value, img: img }) });
    }).then(function (res) { return res.json().then(function (r) { return { ok: res.ok, r: r }; }); })
      .then(function (x) {
        if (!x.ok) { $("aniState").textContent = x.r.error || "Kaydedilemedi."; return; }
        $("aniForm").classList.add("hidden"); aniBlob = null;
        $("aniState").textContent = dayTitle(d) + " sayfası deftere eklendi.";
        load();
      })
      .catch(function () { $("aniState").textContent = "Jarvis'e ulaşılamadı, yeniden dener misin?"; })
      .then(function () { btn.disabled = false; });
  });

  // Sayfa sesi: kısa bir kâğıt hışırtısı (Web Audio ile üretilir, dosya yok)
  var SOUND = "jarvis-ani-ses", soundOn = true, actx = null;
  try { soundOn = localStorage.getItem(SOUND) !== "0"; } catch (e) {}
  function soundLabel() { $("bookSound").textContent = soundOn ? "Ses açık" : "Ses kapalı"; }
  function rustle() {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      var len = Math.floor(actx.sampleRate * .32), buf = actx.createBuffer(1, len, actx.sampleRate), ch = buf.getChannelData(0);
      for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
      var src = actx.createBufferSource(), bp = actx.createBiquadFilter(), g = actx.createGain(), t = actx.currentTime;
      src.buffer = buf; bp.type = "bandpass"; bp.Q.value = .8;
      bp.frequency.setValueAtTime(1800, t); bp.frequency.linearRampToValueAtTime(4200, t + .28);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .04); g.gain.exponentialRampToValueAtTime(.001, t + .32);
      src.connect(bp); bp.connect(g); g.connect(actx.destination); src.start(t);
    } catch (e) {}
  }
  $("bookSound").addEventListener("click", function () {
    soundOn = !soundOn; soundLabel();
    try { localStorage.setItem(SOUND, soundOn ? "1" : "0"); } catch (e) {}
    rustle();
  });

  var bk = { pages: [], els: {}, cur: 0, busy: false };
  function paperFace(cls) { return el("div", "face paper " + (cls || "")); }
  function backFace() { var f = el("div", "face back paper pback"); f.appendChild(el("div", "mark", "J")); return f; }
  function buildLeaf(i) {
    var pg = bk.pages[i], leaf = el("div", "leaf"), front;
    if (pg.t === "cover") {
      front = el("div", "face cover");
      front.appendChild(el("div", "crest", "J"));
      front.appendChild(el("h3", null, "ANI DEFTERİ"));
      front.appendChild(el("p", null, "Her gün bir sayfa"));
      var days = bk.pages.length - 2;
      front.appendChild(el("div", "meta", days ? days + " sayfa" + (aniSum && aniSum.streak >= 2 ? " · " + aniSum.streak + " gün üst üste" : "") : "Henüz boş"));
    } else if (pg.t === "end") {
      front = paperFace("pend");
      var today = fKey.format(new Date()), has = bk.pages.some(function (p) { return p.d === today; });
      front.appendChild(el("div", "big2", has ? "Bugünün sayfası tamam ✓" : "Bugünün sayfası boş"));
      front.appendChild(el("div", "pcap", has ? "Yarın yeni bir sayfa seni bekliyor." : "Bir fotoğraf çek, defter seni bekliyor."));
      var add = el("button", null, has ? "Fotoğrafı değiştir" : "Fotoğraf ekle");
      add.type = "button";
      add.addEventListener("click", function () { closeBook(); $("aniFile").value = ""; $("aniFile").click(); });
      front.appendChild(add);
    } else {
      front = paperFace();
      var date = el("div", "pdate", dayTitle(pg.d));
      date.appendChild(el("small", null, weekday(pg.d)));
      front.appendChild(date);
      var pol = el("div", "polaroid"), ph = el("div", "ph");
      pol.style.transform = "rotate(" + (i % 2 ? 1.6 : -1.8) + "deg)";
      pol.appendChild(ph); front.appendChild(pol);
      if (pg.cap) front.appendChild(el("div", "pcap", pg.cap));
      front.appendChild(el("div", "pnum", String(i)));
      var del = el("button", "mini pdel", "Sil");
      del.type = "button"; del.setAttribute("aria-label", dayTitle(pg.d) + " sayfasını sil");
      var armed = null;
      del.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (!armed) { del.classList.add("warn"); del.textContent = "Silinsin mi?"; armed = setTimeout(function () { armed = null; del.classList.remove("warn"); del.textContent = "Sil"; }, 3000); return; }
        clearTimeout(armed); del.disabled = true;
        fetch("/panel/ani", { method: "DELETE", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ d: pg.d }) })
          .then(function (res) { if (!res.ok && res.status !== 404) throw new Error("http"); removePage(i); load(); })
          .catch(function () { del.disabled = false; del.textContent = "Sil"; del.classList.remove("warn"); armed = null; });
      });
      front.appendChild(del);
      pg.ph = ph; pg.pol = pol;
    }
    leaf.appendChild(front);
    leaf.appendChild(backFace());
    return leaf;
  }
  function leafAt(i) { if (!bk.els[i]) bk.els[i] = buildLeaf(i); return bk.els[i]; }
  function loadPhoto(i) {
    var pg = bk.pages[i];
    if (!pg || !pg.d || pg.loaded) return;
    leafAt(i);
    pg.loaded = true;
    aniPhoto(pg.d, pg.v).then(function (u) {
      var probe = new Image();
      probe.onload = function () { if (probe.naturalWidth > probe.naturalHeight * 1.1) pg.pol.classList.add("wide"); pg.ph.style.backgroundImage = "url(\"" + u + "\")"; };
      probe.src = u;
    }).catch(function () { pg.loaded = false; });
  }
  // Yalnızca açık sayfa, altındaki ve bir önceki (çevrilmiş) sayfa sahnede durur
  function layout() {
    var box = $("bookPages"), n = bk.pages.length;
    box.textContent = "";
    [bk.cur + 1, bk.cur, bk.cur - 1].forEach(function (i) {
      if (i < 0 || i >= n) return;
      var leaf = leafAt(i);
      leaf.classList.remove("turning");
      leaf.style.transition = "none";
      leaf.style.zIndex = String(n - i);
      leaf.style.transform = i < bk.cur ? "rotateY(-180deg)" : "rotateY(0deg)";
      leaf.style.visibility = i < bk.cur ? "hidden" : "visible";
      box.appendChild(leaf);
    });
    void box.offsetWidth;
    [bk.cur - 1, bk.cur, bk.cur + 1, bk.cur + 2].forEach(loadPhoto);
    var pg = bk.pages[bk.cur];
    $("bookPos").textContent = pg.t === "cover" ? "ANI DEFTERİ" : pg.t === "end" ? "SON SAYFA" : bk.cur + " / " + (n - 2) + " · " + dayTitle(pg.d).toUpperCase();
    $("bookRange").max = String(n - 1); $("bookRange").value = String(bk.cur);
    $("bookPrev").disabled = bk.cur === 0; $("bookNext").disabled = bk.cur === n - 1;
  }
  function animate(leaf, deg, done) {
    leaf.style.transition = "";
    leaf.classList.add("turning");
    var finished = false;
    function end() { if (finished) return; finished = true; leaf.removeEventListener("transitionend", onEnd); done(); }
    function onEnd(ev) { if (ev.target === leaf && ev.propertyName === "transform") end(); }
    leaf.addEventListener("transitionend", onEnd);
    setTimeout(end, 900);
    leaf.style.transform = "rotateY(" + deg + "deg)";
  }
  function next() {
    if (bk.busy || bk.cur >= bk.pages.length - 1) return;
    bk.busy = true; rustle();
    animate(leafAt(bk.cur), -180, function () { bk.cur++; bk.busy = false; layout(); });
  }
  function prev() {
    if (bk.busy || bk.cur <= 0) return;
    bk.busy = true; rustle();
    var leaf = leafAt(bk.cur - 1);
    leaf.style.visibility = "visible";
    void leaf.offsetWidth;
    animate(leaf, 0, function () { bk.cur--; bk.busy = false; layout(); });
  }
  function jump(i) { if (bk.busy || i === bk.cur) return; bk.cur = Math.max(0, Math.min(bk.pages.length - 1, i)); layout(); }
  function removePage(i) {
    bk.pages.splice(i, 1);
    bk.els = {};
    bk.pages.forEach(function (p) { p.loaded = false; });
    if (bk.cur >= bk.pages.length) bk.cur = bk.pages.length - 1;
    layout();
  }
  function openBook() {
    var b = $("aniOpen");
    b.disabled = true;
    aniList().then(function (days) {
      bk.pages = [{ t: "cover" }].concat(days.map(function (x) { return { t: "day", d: x.d, cap: x.cap, v: x.v }; }), [{ t: "end" }]);
      bk.els = {}; bk.busy = false;
      var target = days.length ? days.length : 1;
      bk.cur = 0;
      $("book").classList.remove("hidden"); $("book").classList.add("show");
      revealPanel($("stage"));
      soundLabel();
      layout();
      // Kapak açılır ve defter en son sayfadan başlar: kapağın altına son sayfa konur
      if (target !== 1) {
        var box = $("bookPages"), first = leafAt(1), under = leafAt(target);
        if (first.parentNode === box) box.removeChild(first);
        under.style.transition = "none"; under.style.transform = "rotateY(0deg)"; under.style.visibility = "visible"; under.style.zIndex = "1";
        box.insertBefore(under, box.firstChild);
      }
      loadPhoto(target);
      bk.busy = true;
      setTimeout(function () {
        rustle();
        animate(leafAt(0), -180, function () { bk.cur = target; bk.busy = false; layout(); });
      }, 450);
    }).catch(function () { $("aniState").textContent = "Defter açılamadı, yeniden dener misin?"; })
      .then(function () { b.disabled = false; });
  }
  function closeBook() {
    $("book").classList.add("hidden"); $("book").classList.remove("show");
    $("bookPages").textContent = "";
    bk.els = {};
  }
  $("aniOpen").addEventListener("click", openBook);
  $("bookClose").addEventListener("click", closeBook);
  $("bookNext").addEventListener("click", next);
  $("bookPrev").addEventListener("click", prev);
  $("bookRange").addEventListener("input", function () { jump(Number($("bookRange").value)); });
  $("bookRange").addEventListener("change", rustle);
  document.addEventListener("keydown", function (ev) {
    if ($("book").classList.contains("hidden")) return;
    if (ev.key === "Escape") closeBook();
    if (ev.key === "ArrowRight") next();
    if (ev.key === "ArrowLeft") prev();
  });
  // Parmakla çevirme: sayfa parmağı izler; yarıdan fazla çevrilince kendiliğinden tamamlanır
  var drag = null;
  $("stage").addEventListener("pointerdown", function (ev) {
    if (bk.busy || ev.target.closest("button")) return;
    drag = { x: ev.clientX, t: Date.now(), w: $("bookPages").offsetWidth, leaf: null, mode: null, deg: 0 };
    try { $("stage").setPointerCapture(ev.pointerId); } catch (e) {}
  });
  $("stage").addEventListener("pointermove", function (ev) {
    if (!drag) return;
    var dx = ev.clientX - drag.x;
    if (!drag.mode) {
      if (Math.abs(dx) < 8) return;
      if (dx < 0 && bk.cur < bk.pages.length - 1) drag.mode = "next";
      else if (dx > 0 && bk.cur > 0) drag.mode = "prev";
      else return;
      drag.leaf = leafAt(drag.mode === "next" ? bk.cur : bk.cur - 1);
      drag.leaf.style.transition = "none";
      drag.leaf.style.visibility = "visible";
      drag.leaf.classList.add("turning");
    }
    var f = Math.max(0, Math.min(1, Math.abs(dx) / (drag.w * 1.05)));
    drag.deg = drag.mode === "next" ? (dx < 0 ? -180 * f : 0) : (dx > 0 ? -180 + 180 * f : -180);
    drag.leaf.style.transform = "rotateY(" + drag.deg + "deg)";
  });
  function endDrag(ev) {
    if (!drag) return;
    var d = drag; drag = null;
    if (!d.mode) {
      var r = $("bookPages").getBoundingClientRect(), x = (ev.clientX - r.left) / r.width;
      if (ev.type === "pointerup" && Date.now() - d.t < 500) { if (x > .55) next(); else if (x < .4) prev(); }
      return;
    }
    var fast = Date.now() - d.t < 280;
    bk.busy = true;
    if (d.mode === "next") {
      var go2 = d.deg < -75 || (fast && d.deg < -12);
      if (go2) rustle();
      animate(d.leaf, go2 ? -180 : 0, function () { if (go2) bk.cur++; bk.busy = false; layout(); });
    } else {
      var back2 = d.deg > -105 || (fast && d.deg > -168);
      if (back2) rustle();
      animate(d.leaf, back2 ? 0 : -180, function () { if (back2) bk.cur--; bk.busy = false; layout(); });
    }
  }
  $("stage").addEventListener("pointerup", endDrag);
  $("stage").addEventListener("pointercancel", endDrag);

  // Bütün bekleyen hatırlatmalar. SİL'e iki kez dokununca silinir (yanlışlıkla silinmesin).
  // Maillerde ve duyurularda bulunan tarihler: Jarvis kendiliğinden hatırlatma kurmaz, HATIRLAT'a basınca kurar.
  var dateDone = {};   // kurulanlar: depo listesi birkaç saniye geç güncellenebilir, düğme yeniden çıkmasın
  function renderDates(box, all) {
    var dates = all.filter(function (d) { return !dateDone[d.id]; });
    if (!dates.length) return;
    var wrap = el("div", "datebox"), ul = el("ul", "list");
    wrap.appendChild(el("div", "subhead", "MAİLLERDE BULUNAN TARİHLER"));
    dates.forEach(function (d) {
      var w = el("span", "rem");
      w.appendChild(el("span", null, d.text));
      var b = el("button", "mini", "Hatırlat");
      b.type = "button";
      b.title = "3 gün, 1 gün ve 2 saat önce hatırlatır";
      b.addEventListener("click", function () {
        b.disabled = true; b.textContent = "…";
        fetch("/panel/date", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ id: d.id }) })
          .then(function (res) { return res.json().then(function (r) { if (!res.ok && res.status !== 409) throw new Error(r.error || ""); }); })
          .then(function () { dateDone[d.id] = true; b.textContent = "Kuruldu ✓"; setTimeout(load, 1500); })
          .catch(function (err) { b.disabled = false; b.textContent = "Hatırlat"; b.title = err.message || "Kurulamadı, yeniden dene"; });
      });
      w.appendChild(b);
      ul.appendChild(row(dayLabel(d.at), w, (d.allDay ? "" : fTime.format(new Date(d.at)) + " · ") + left(d.at) + (d.source ? " · " + d.source : "")));
    });
    wrap.appendChild(ul);
    box.appendChild(wrap);
  }
  function renderReminders(data) {
    var box = $("reminders"), ul = el("ul", "list"), list = data.reminders || [];
    box.textContent = "";
    renderDates(box, data.dates || []);
    $("cReminders").textContent = list.length ? list.length + " hatırlatma" : "";
    if (!list.length) {
      box.appendChild(el("div", "empty", "Bekleyen hatırlatma yok. Eklemek için yaz: \"yarın 15:00'te kütüphaneye gitmeyi hatırlat\""));
      return;
    }
    list.forEach(function (r) {
      var w = el("span", "rem");
      w.appendChild(el("span", null, r.text));
      w.appendChild(delButton("/panel/reminder", { key: r.key }));
      ul.appendChild(row(dayLabel(r.at), w, fTime.format(new Date(r.at)) + " · " + left(r.at) + (r.auto ? " · maildeki tarihten" : "")));
    });
    box.appendChild(ul);
  }
  // "+ Ekle": hatırlatma Jarvis'e yazılarak kurulur; yazma çubuğu örnekle açılır
  $("addReminder").addEventListener("click", function () {
    var input = $("chatInput");
    input.placeholder = "Örnek: yarın 15:00'te kütüphaneye gitmeyi hatırlat";
    showChat();
    input.focus();
  });

  // Son mailler: konu, gönderen ve kısa önizleme. "DEVAMINI GÖSTER" mailin tamamını getirir.
  // Açılan mailler 3 dakikalık yenilemede açık kalır; metin bir kez indirilir.
  var MAIL_SHOW = 5, mailOpen = {}, mailBody = {}, mailAll = false;
  function fillMail(box, m) {
    box.textContent = "";
    box.appendChild(el("div", "mailtext", m.text || "(Bu mailde yazı yok.)"));
    if (m.files && m.files.length) box.appendChild(el("div", "sub", "Ek: " + m.files.join(", ")));
  }
  function openMail(m, box, btn, entering) {
    if (mailBody[m.id]) { fillMail(box, mailBody[m.id]); btn.textContent = "KISALT"; if (entering) revealPanel(box,true); return; }
    btn.disabled = true; btn.textContent = "…";
    fetch("/panel/mail?id=" + encodeURIComponent(m.id), { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || ""); return d.mail; }); })
      .then(function (full) {
        mailBody[m.id] = full;
        btn.disabled = false;
        if (mailOpen[m.id]) { fillMail(box, full); btn.textContent = "KISALT"; if (entering) revealPanel(box,true); }
      })
      .catch(function (err) {
        mailOpen[m.id] = false; btn.disabled = false; btn.textContent = "DEVAMINI GÖSTER";
        box.textContent = "";
        box.appendChild(el("div", "empty", err.message || "Mail açılamadı, biraz sonra yeniden dene."));
      });
  }
  function renderMails(data) {
    var box = $("mails"), ul = el("ul", "list"), list = data.mails || [];
    box.textContent = "";
    $("cMails").textContent = list.length ? list.length + " mail" : "";
    if (!list.length) return empty(box, "Mail bilgisi yok. Mail ajanı 10 dakikada bir son mailleri buraya aktarır.");
    list.slice(0, mailAll ? list.length : MAIL_SHOW).forEach(function (m) {
      var w = el("span", "mail");
      w.appendChild(el("b", null, m.subject || "(konu yok)"));
      w.appendChild(el("span", "sub", m.from));
      var body = el("div", "mailbody");
      if (m.preview) body.appendChild(el("div", "mailpre", m.preview));
      w.appendChild(body);
      if (m.more) {
        var b = el("button", "mini", "DEVAMINI GÖSTER");
        b.type = "button";
        b.addEventListener("click", function () {
          mailOpen[m.id] = !mailOpen[m.id];
          if (mailOpen[m.id]) return openMail(m, body, b, true);
          body.textContent = "";
          if (m.preview) body.appendChild(el("div", "mailpre", m.preview));
          b.textContent = "DEVAMINI GÖSTER";
        });
        w.appendChild(b);
        if (mailOpen[m.id]) openMail(m, body, b);
      }
      ul.appendChild(row(m.at ? ago(m.at) : "", w));
    });
    box.appendChild(ul);
    if (list.length > MAIL_SHOW) {
      var more = el("button", "mini wide", mailAll ? "DAHA AZ GÖSTER" : "TÜM MAİLLER (" + list.length + ")");
      more.type = "button";
      more.addEventListener("click", function () { mailAll = !mailAll; renderMails(data); });
      box.appendChild(more);
    }
  }

  function renderMenu(data) {
    var box = $("menu"), ul = el("ul", "list");
    box.textContent = "";
    if (!data.menu.length) return empty(box, "Bugün için menü bilgisi yok.");
    data.menu.forEach(function (m) { ul.appendChild(el("li", null, m)); });
    box.appendChild(ul);
  }

  // Yalnızca bu tarayıcıda açılır. Günlük gösterim hakkı bütün panellerde ortaktır.
  var welcomeKey = "jarvis-pc-welcome", welcomeOn = false, welcomeBusy = false, welcomeTimer;
  try { welcomeOn = localStorage.getItem(welcomeKey) === "1"; } catch (e) {}
  function welcomeLabel() {
    $("welcomeToggle").textContent = "Bağlanınca karşıla · " + (welcomeOn ? "Açık" : "Kapalı");
    $("welcomeToggle").setAttribute("aria-pressed", String(welcomeOn));
  }
  function hideWelcome() {
    clearTimeout(welcomeTimer);
    $("welcomeCard").classList.add("hidden");
    $("welcomeTask").textContent = $("welcomeEvent").textContent = "";
  }
  function welcomeVisible() {
    return welcomeOn && pcOnline && key && !document.hidden && !$("app").classList.contains("hidden") &&
      view === "chat" && (wide() || mode === "panel");
  }
  function maybeWelcome() {
    if (!welcomeVisible() || welcomeBusy || !lastData || !lastData.pc || !lastData.pc.welcome) return;
    welcomeBusy = true;
    fetch("/panel/welcome", { method: "POST", headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (result) {
        if (!result) return;
        if (lastData.pc) lastData.pc.welcome = false;
        if (!result.show || !welcomeVisible()) return;
        var now = Date.now();
        var events = lastData.dayFlow || [];
        var current = events.find(function (e) { return e.at <= now && now < e.end; });
        var next = events.find(function (e) { return e.at > now; });
        var lines = [];
        if (current) lines.push("Şu an · " + current.title + " · " + fTime.format(current.end) + " bitiş");
        if (next) lines.push("Sırada · " + fTime.format(next.at) + " " + next.title);
        welcomeTask(lastData);
        $("welcomeEvent").textContent = lines.join("\n") || "Bugün sırada başka kayıt görünmüyor.";
        if (!lastData.canvas) $("welcomeEvent").textContent += "\nCanvas bilgileri eksik olabilir.";
        $("welcomeCard").classList.remove("hidden");
        welcomeTimer = setTimeout(hideWelcome, 120000);
      })
      .catch(function () {})
      .finally(function () { welcomeBusy = false; });
  }
  $("welcomeClose").addEventListener("click", hideWelcome);
  $("welcomeToggle").addEventListener("click", function () {
    welcomeOn = !welcomeOn;
    try { localStorage.setItem(welcomeKey, welcomeOn ? "1" : "0"); } catch (e) {}
    welcomeLabel();
    if (welcomeOn) { maybeWelcome(); load(); } else hideWelcome();
  });
  welcomeLabel();
  var pcOnline = false, pcState = null;
  function renderPc(data) {
    var pc = data.pc;
    pcState = pc;
    pcOnline = Boolean(pc && pc.online);
    if (!pcOnline) hideWelcome();
    $("pcDot").className = "dot " + (pcOnline ? "on" : "off");
    $("dotPc").className = "dot " + (pcOnline ? "on" : "off");
    deckPc(pc);
    $("pcText").textContent = !pc || !pc.paired ? "Bağlı değil (Telegram'da /pc bağla)" : pcOnline ? "Çevrimiçi" : "Kapalı ya da uykuda";
    Array.prototype.forEach.call(document.querySelectorAll(".actions button"), function (b) { b.disabled = !pcOnline; });
    refreshState();
  }

${GUN_SCRIPT}
  function render(data) {
    dayUI.refresh(data);
    $("dotCanvas").className = "dot " + (data.canvas ? "on" : "off");
    renderLessons(data);
    renderHomework(data); renderGrades(data); renderUpcoming(data); renderReminders(data); renderAklimda(data); renderAni(data); renderMails(data); renderMenu(data); renderPc(data);
    renderDeck(data);
    renderResume(data.resume);
    maybeWelcome();
    setCloud(data.voices);
    $("foot").textContent = "Son güncelleme " + fTime.format(new Date()) + " · 3 dakikada bir yenilenir";
  }

  // Kod kutusu yalnızca anahtar yoksa ya da sunucu anahtarı reddettiyse (/panel yenile) çıkar.
  function gate(text) {
    if ($("dayPanel").open === true) $("dayPanel").close();
    if (view === "s-profile") clearProfile();
    $("app").classList.add("hidden");
    $("gate").classList.remove("hidden", "wait");
    revealPanel($("gate"));
    if (text) $("gateText").textContent = text;
  }
  // Anahtar kayıtlıyken bağlantı hatası giriş sayılmaz: kod sorulmaz, sayfa kendiliğinden yeniden dener.
  // iPhone uygulaması arka plandan dönerken ilk istek sık sık düşer; eskiden bu an kod ekranı açılıyordu.
  function waiting() {
    $("app").classList.add("hidden");
    $("gate").classList.remove("hidden");
    $("gate").classList.add("wait");
  }
  var retryTimer = null;
  var retryWait = 2000;
  function retryLater() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(load, retryWait);
    retryWait = Math.min(retryWait * 2, 60000);
  }
  $("gateRetry").addEventListener("click", function () { retryWait = 2000; load(); });

  $("loginForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var code = $("code").value.trim();
    if (!code) return;
    $("loginMsg").textContent = "Kontrol ediliyor…";
    fetch("/panel/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code }) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (!r.key) { $("loginMsg").textContent = r.error || "Giriş olmadı."; return; }
        key = r.key;
        try { localStorage.setItem(STORE, key); } catch (e) {}
        $("loginMsg").textContent = "";
        load(); live();
      })
      .catch(function () { $("loginMsg").textContent = "Jarvis'e ulaşılamadı."; });
  });

  // Bot cevapları Telegram'ın sınırlı HTML'iyle gelir: yalnızca kalın, eğik, kod ve bağlantı kopyalanır.
  var ALLOWED = { b: "b", strong: "b", i: "i", em: "i", u: "u", s: "s", code: "code", pre: "pre", a: "a" };
  function rich(html) {
    var doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
    var out = document.createDocumentFragment();
    (function walk(node, into) {
      Array.prototype.forEach.call(node.childNodes, function (n) {
        if (n.nodeType === 3) return into.appendChild(document.createTextNode(n.nodeValue));
        if (n.nodeType !== 1 || /^(script|style|iframe|object|embed)$/i.test(n.tagName)) return;
        var tag = ALLOWED[n.tagName.toLowerCase()];
        if (!tag) return walk(n, into);
        var e = document.createElement(tag);
        if (tag === "a") {
          var h = n.getAttribute("href") || "";
          if (/^https?:\/\//i.test(h)) { e.href = h; e.target = "_blank"; e.rel = "noopener noreferrer"; }
        }
        walk(n, e);
        into.appendChild(e);
      });
    })(doc.body.firstChild, out);
    return out;
  }

  // ---------- sohbet: ekranın kendisi. Geçmiş telefondaki ve bilgisayardaki panelde ortak ----------
  var CHAT = "jarvis-chat";
  var history = [];
  try { history = JSON.parse(localStorage.getItem(CHAT) || "[]"); } catch (e) { history = []; }
  // Sohbet hep en son mesajda durur. Panel ilk açılışta gizli olduğu için (giriş ekranı) o anki kaydırma işe yaramaz;
  // kutu görünür olunca, yazı tipleri yüklenince ve içerik büyüdükçe yeniden en alta inilir.
  // Kullanıcı eski mesajları okumak için yukarı kaydırdıysa yerinden oynatılmaz.
  var stick = true;
  function toBottom() { var c = $("chatlog"); c.scrollTop = c.scrollHeight; }
  function keepBottom() { if (stick) { toBottom(); requestAnimationFrame(toBottom); } }
  $("chatlog").addEventListener("scroll", function () {
    var c = $("chatlog");
    if (c.clientHeight) stick = c.scrollHeight - c.scrollTop - c.clientHeight < 40;
  }, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(keepBottom).observe($("chatlog"));
  if (window.MutationObserver) new MutationObserver(keepBottom).observe($("chatlog"), { childList: true, subtree: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(keepBottom);
  var drawing = false;   // geçmiş yeniden çizilirken satırlar kayarak girmez, yalnızca yenileri
  // Konuşma bir kayıt defteri gibi: solda kim ve saat, sağda yazı. at verilmezse şimdiki saat yazılır, 0 ise saat yazılmaz.
${FITNESS_CARD}
${BUS_CARD}
  function bubble(who, html, cls, at) {
    var m = el("div", "line " + who + (cls ? " " + cls : "") + (drawing ? "" : " new"));
    var w = el("div", "who"), when = at === undefined ? Date.now() : at;
    w.appendChild(el("b", null, who === "bot" ? "Jarvis" : "Sen"));
    if (when) w.appendChild(el("time", null, fTime.format(new Date(when))));
    var t = el("div", "txt");
    if (who === "bot") t.appendChild(rich(html)); else t.textContent = html;
    if (who === "bot") { fitnessBubble(t,html); busBubble(t,html); }
    m.appendChild(w);
    m.appendChild(t);
    m.txt = t;
    $("chatlog").appendChild(m);
    if (who === "me") stick = true;   // yeni soru sorunca her zaman en alta
    else if (!drawing && cls !== "wait") unread();
    keepBottom();
    if (who === "bot" && !drawing && cls !== "wait" && core.shown() && (!wide() || view === "log")) core.emit(t.getBoundingClientRect());
    return m;
  }
  function remember(who, text) {
    history.push({ w: who, t: text, at: Date.now() });
    history = history.slice(-60);
    try { localStorage.setItem(CHAT, JSON.stringify(history)); } catch (e) {}
  }
  // Günler arasına tarih çizgisi girer
  function drawChat() {
    stick = true;
    var log = $("chatlog"), day = "";
    log.textContent = "";
    drawing = true;
    history.forEach(function (h) {
      var k = h.at ? fKey.format(new Date(h.at)) : "";
      if (k && k !== day) {
        day = k;
        log.appendChild(el("div", "day", (isToday(h.at) ? "Bugün · " : "") + fDate.format(new Date(h.at))));
      }
      bubble(h.w, h.t, "", h.at || 0);
    });
    if (!history.length) bubble("bot", "Ne yapmamı istersin efendim? Örnek: <i>bu hafta beni ne bekliyor?</i>, <i>yarın 15:00'te kütüphaneyi hatırlat</i>, <i>bilgisayarı kilitle</i>");
    drawing = false;
  }
  drawChat();

  // iPhone'da klavye açılınca uygulama görünen alana sığar: yazma çubuğu klavyenin hemen üstünde durur
  function viewport() {
    var v = window.visualViewport, app = $("app");
    if (!v) return;
    app.style.height = Math.round(v.height) + "px";
    app.style.top = Math.round(v.offsetTop) + "px";
    keepBottom();
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", viewport);
    window.visualViewport.addEventListener("scroll", viewport);
    viewport();
  }
  // Dışarıya dokunma: menü kapanır.
  // Dinleyici document'ta değil #app'te: iPhone Safari düz bir yazıya ya da boşluğa dokununca
  // document'a click göndermez, tıklanabilir bir atası olan öğelerde gönderir.
  $("app").addEventListener("click", function (ev) {
    var sys = $("sys"), t = ev.target;
    if (sys.open && (!sys.contains(t) || t.closest(".syspanel button:not(.keep)"))) sys.open = false;
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape" || document.querySelector("dialog[open]") || !$("book").classList.contains("hidden")) return;
    if ($("sys").open) $("sys").open = false;
    else if (view !== "chat") back();
  });

  // ---------- bölüm sayfaları: üstteki düğmeler ve özet kartının satırları açar ----------
  // Adres değişmez (gizli anahtar # kısmında durur); geçmişe yalnızca durum yazılır, telefonun geri hareketi çalışır.
  // Not: buradaki "history" sohbet geçmişi; tarayıcınınki window.history.
  var freshTimer = null;
  function cellOf(v) { var c = document.querySelector('.cell[data-go="' + v + '"]'); return c ? c.getBoundingClientRect() : null; }
  // Bölümün kapalıyken kırpma sınırı: göstergenin yeri (bölümün kendi kutusuna göre); gösterge yoksa sağ kenar
  function clipTo(box) {
    var sh = $("sheet"), s = sh.getBoundingClientRect();
    var px = function (n, max) { return Math.max(0, Math.min(max, n)) + "px"; };
    var ok = box && box.width > 0;
    sh.style.setProperty("--t", ok ? px(box.top - s.top, s.height) : "0px");
    sh.style.setProperty("--b", ok ? px(s.bottom - box.bottom, s.height) : "0px");
    sh.style.setProperty("--l", ok ? px(box.left - s.left, s.width) : "100%");
    sh.style.setProperty("--r", ok ? px(s.right - box.right, s.width) : "0px");
  }
  // İnce çerçeve bir kutudan ötekine uçar (inince söner)
  function fly(a, b) {
    var m = $("morph");
    if (!a || !b || !(a.width > 0) || !(b.width > 0)) return;
    var put = function (r) { m.style.left = r.left + "px"; m.style.top = r.top + "px"; m.style.width = r.width + "px"; m.style.height = r.height + "px"; };
    m.style.transition = "none"; put(a); m.style.opacity = "1";
    void m.offsetWidth;
    m.style.transition = ""; put(b); m.style.opacity = "0";
  }
  // Telefonda açılış: kırpma sınırı geçişsiz olarak basılan göstergeye konur, bölüm oradan büyür; kapanış: o göstergeye küçülür.
  // Bilgisayarda yüzey (bölüm ya da sohbet) kendi tarafında Jarvis'in parçacıklarıyla yoktan var olur, kapanınca yerinde dağılır
  // (yüzeyin belirmesi CSS'te). old: kapanan yüzeyin kutusu (taraf değişmeden önce ölçülür)
  function morph(from, v, old) {
    try {
      var sh = $("sheet");
      if (wide()) {
        var r = v === "chat" ? null : surface(v).getBoundingClientRect(), same = old && r && old.left === r.left && old.right === r.right;
        if (old && !same) core.unmake(old);
        if (r) core.make(r, v === "log" ? 0 : sh.querySelector(".sheetbar").offsetHeight, !!same);
        return;
      }
      if (v !== "chat") revealPanel(sh,from !== "chat");
      else core.unmake(sh.getBoundingClientRect());
      if (from === "chat") {
        var box = cellOf(v);
        sh.style.transition = "none";
        clipTo(box);
        void sh.offsetWidth;
        sh.style.transition = "";
        fly(box, sh.getBoundingClientRect());
      } else if (v === "chat") {
        var dest = cellOf(from);
        clipTo(dest);
        fly(sh.getBoundingClientRect(), dest);
      } else fly(cellOf(v), sh.getBoundingClientRect());   // bir bölümden ötekine
    } catch (e) {}
  }
  function surface(v) { return v === "log" ? $("chatlog") : $("sheet"); }
  // Bilgisayarda yüzeyin tarafı: sağ sütundaki göstergenin (.rt) bölümü sağda, ötekiler ve sohbet solda açılır
  function place(v) {
    if (!wide()) { park(""); return; }
    var side = "";
    if (v === "log") side = "l";
    else if (v !== "chat") {
      var c = document.querySelector('.cell[data-go="' + v + '"]');
      side = c && c.classList.contains("rt") ? "r" : "l";
      document.body.setAttribute("data-sheet", side);   // kapanınca da kalır: bölüm söndüğü yerde söner
    }
    park(side);
  }
  // Jarvis'in yeri: side yüzeyin tarafı, Jarvis öbür yandaki sütuna geçip küçülür; "" ortaya döner. Jarvis kaymaz: yeri anında
  // değişir, parçacıkları eski yerinden yenisine uçup orada yeniden birleşir (core.move); hale ve durum yazısı o sırada gizlenir.
  // Geçtiği sütundaki göstergeler parçacıklara dağılır, ortaya dönünce ayrıldığı sütundakiler yeniden toplanır (CSS'te data-side ile)
  var moveTimer = null;
  function park(side) {
    var b = document.body, was = b.getAttribute("data-side") || "";
    if (side === was) return;
    if (!wide()) { b.removeAttribute("data-side"); return; }
    var c = $("core"), a = c.getBoundingClientRect(), cells = document.querySelectorAll(".deck .cell");
    var cw = cells.length ? cells[0].offsetWidth : 300, hs = Math.min(1, (cw - 20) / ((c.offsetWidth || 1) * 1.2));
    var col = function (s) { return Array.prototype.filter.call(cells, function (x) { return x.classList.contains("rt") === (s === "l"); }); };
    if (!was) col(side).forEach(function (x) { core.unmake(x.getBoundingClientRect(), 24); });
    else if (!side) col(was).forEach(function (x) { var r = x.getBoundingClientRect(); setTimeout(function () { core.make(r, 0, true); }, 280); });
    // Jarvis'in altındaki hızlı işlemler (Fitness, Ulaşım…) her tuşuyla ayrı dağılır; dönüşte Jarvis ortaya oturunca ölçülüp toplanır
    var quickBits = function () { return document.querySelectorAll("#welcomeCard, .quickActions .mini"); };
    if (!was) Array.prototype.forEach.call(quickBits(), function (x) { core.unmake(x.getBoundingClientRect(), 14); });
    else if (!side) setTimeout(function () { if (b.hasAttribute("data-side")) return; Array.prototype.forEach.call(quickBits(), function (x) { core.make(x.getBoundingClientRect(), 0, true); }); }, 280);
    $("hero").style.setProperty("--hs", String(hs));
    if (side) b.setAttribute("data-side", side); else b.removeAttribute("data-side");
    b.classList.add("jmove");
    clearTimeout(moveTimer);
    var d = core.move(a, c.getBoundingClientRect());   // .hero'nun transform'u geçişsiz: yeni yer hemen ölçülür
    moveTimer = setTimeout(function () { b.classList.remove("jmove"); }, (d || 0) + 150);   // .hero'nun transform'u geçişsiz: yeni yer hemen ölçülür
  }
  // Pencereler (Günüm, Takvim, Fitness, Ulaşım): bilgisayarda açılınca Jarvis sağ sütuna geçer, pencere solda ve ortada parçacıklarla
  // kurulur; kapanınca pencere yerinde parçacıklara dağılır, Jarvis ortaya döner. Sohbet ya da bölüm açıkken Jarvis zaten kenardadır.
  var dialogPark = false, dialogBox = new WeakMap();
  function keepBox(d) { var r = d.getBoundingClientRect(); if (r.width > 0) dialogBox.set(d, r); }
  if (typeof MutationObserver === "function") new MutationObserver(function (recs) {
    recs.forEach(function (m) {
      var d = m.target;
      if (d.tagName !== "DIALOG") return;   // <details> da open taşır
      if (d.open) { window.requestAnimationFrame(function () { if (d.open) keepBox(d); }); return; }
      core.unmake(dialogBox.get(d), 160);   // kapalı pencere ölçülemez: son görülen kutusu
    });
    var open = !!document.querySelector("dialog[open]"), body = document.body;
    if (open && !dialogPark && !body.hasAttribute("data-side") && wide()) { dialogPark = true; park("l"); }
    else if (!open && dialogPark) { dialogPark = false; park(""); }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
  document.querySelectorAll("dialog").forEach(function (d) {
    // Kapat'a basmadan ya da Esc'ten hemen önce: içerik geldikçe pencerenin boyu değişir
    ["pointerdown", "keydown"].forEach(function (e) { d.addEventListener(e, function () { keepBox(d); }, true); });
  });
  // Profil yalnızca bu bölüm açıkken alınır. Gecikmiş istekler yeni ekranı değiştiremez.
  var profileSession = 0, profileBusy = false;
  function clearProfile() {
    profileSession++;
    profileBusy = false;
    $("profileRows").inert = false;
    $("profileRows").textContent = "";
    $("profileStatus").textContent = "";
    $("profileReload").disabled = false;
  }
  async function loadProfile(change, status) {
    if (view !== "s-profile" || profileBusy) return;
    var session = profileSession, msg = status || $("profileStatus");
    var opts = { cache: "no-store", headers: { Authorization: "Bearer " + key } };
    if (change) {
      opts.method = "POST";
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(change);
    }
    profileBusy = true;
    $("profileReload").disabled = true;
    $("profileRows").inert = true;
    msg.textContent = change ? "Kaydediliyor…" : "Hafıza okunuyor…";
    try {
      var res = await fetch("/panel/profile", opts);
      if (session !== profileSession) return;
      if (res.status === 401) { gate(RENEWED); return; }
      var data = await res.json();
      if (session !== profileSession) return;
      if (!res.ok) { msg.textContent = data.error || "İşlem yapılamadı."; return; }
      renderProfile(data);
      $("profileStatus").textContent = !change ? "" : change.action === "remove" ? "Bilgi silindi." : "Bilgi kaydedildi.";
    } catch (e) {
      if (session === profileSession) msg.textContent = "Sonucu doğrulayamadım. Listeyi yenile.";
    } finally {
      if (session === profileSession) {
        profileBusy = false;
        $("profileReload").disabled = false;
        $("profileRows").inert = false;
      }
    }
  }
  function renderProfile(data) {
    var root = $("profileRows"), full = data.fixed.length >= data.limit;
    root.textContent = "";
    function button(parent, label, click, cls) {
      var b = el("button", cls || "mini", label);
      b.type = "button";
      b.addEventListener("click", function () { if (!profileBusy) click(); });
      parent.appendChild(b);
      return b;
    }
    function editor(row, action, index, text) {
      var remove = action === "remove";
      root.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
      $("profileStatus").textContent = "";
      row.textContent = "";
      var form = el("form", "profileEdit"), actions = el("div", "profileBtns"), msg = el("div", "toast");
      form.autocomplete = "off";
      msg.setAttribute("role", "status");
      var input = el("input");
      if (remove) {
        form.appendChild(el("div", null, text));
        form.appendChild(el("strong", null, "Bu bilgi profilden silinsin mi?"));
      } else {
        input.type = "text";
        input.value = text;
        input.required = true;
        input.placeholder = "Örn. Kısa cevapları severim";
        input.setAttribute("aria-label", action === "add" ? "Yeni bilgi" : "Bilgiyi düzenle");
        form.appendChild(input);
        form.appendChild(el("div", "toast", "En fazla " + data.maxLine + " karakter"));
      }
      var submit = el("button", remove ? "mini warn" : "mini primary", remove ? "Evet, sil" : "Kaydet");
      submit.type = "submit";
      actions.appendChild(submit);
      button(actions, "Vazgeç", function () { renderProfile(data); });
      form.appendChild(actions);
      form.appendChild(msg);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        loadProfile({ action: action, index: index, revision: data.revision, value: input.value }, msg);
      });
      row.appendChild(form);
      if (!remove) input.focus();
    }
    function group(title, items, offset, learned) {
      root.appendChild(el("h3", "subhead", title));
      if (learned && items.length) root.appendChild(el("p", "toast", "Düzelttiğin çıkarımlar sabit bilgilerine taşınır."));
      if (!items.length) root.appendChild(el("div", "empty", learned ? "Henüz bir çıkarım yok." : "Henüz sabit bilgi yok."));
      items.forEach(function (text, i) {
        var row = el("div", "profileRow"), actions = el("div", "profileBtns");
        row.appendChild(el("div", null, text));
        button(actions, "Düzenle", function () { editor(row, "edit", offset + i, text); }).disabled = learned && full;
        button(actions, "Sil", function () { editor(row, "remove", offset + i, text); });
        row.appendChild(actions);
        root.appendChild(row);
      });
    }
    group("Senin eklediklerin · " + data.fixed.length + "/" + data.limit, data.fixed, 0, false);
    var add = el("div");
    root.appendChild(add);
    if (full) add.appendChild(el("p", "toast", "Yeni bilgi eklemek veya çıkarımı düzeltmek için bir sabit bilgiyi sil."));
    else button(add, "+ Bilgi ekle", function () { editor(add, "add", null, ""); }, "mini wide");
    group("Jarvis’in çıkarımları", data.learned, data.fixed.length, true);
  }
  $("profileReload").addEventListener("click", function () { loadProfile(); });

  function go(v, push) {
    if (v === "log" ? !wide() : v !== "chat" && !($(v) && $(v).classList.contains("panel"))) v = "chat";
    if (v === view) return;
    var from = view, old = null;
    if (!$("book").classList.contains("hidden")) closeBook();
    try { if (wide() && from !== "chat") old = surface(from).getBoundingClientRect(); } catch (e) {}
    place(v);
    morph(from, v, old);
    if (from === "s-profile") clearProfile();
    view = v;
    if (v === "s-profile") loadProfile();
    document.body.setAttribute("data-view", v === "chat" || v === "log" ? v : "sheet");
    if (v !== "chat" && v !== "log") {
      Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (p) { p.classList.remove("active", "fresh"); });
      var pn = $(v);
      void pn.offsetWidth;   // açılış animasyonu her açılışta yeniden oynasın
      pn.classList.add("active", "fresh");
      clearTimeout(freshTimer);
      freshTimer = setTimeout(function () { pn.classList.remove("fresh"); }, 1400);
    }
    Array.prototype.forEach.call(document.querySelectorAll(".cell[data-go]"), function (c) { c.classList.toggle("on", c.getAttribute("data-go") === v); });
    if ($("sys").open) $("sys").open = false;
    if (v === "chat") { maybeWelcome(); $("back").classList.remove("unread"); keepBottom(); core.wake(); }
    else if (v === "log") { document.querySelector(".field").classList.remove("unread"); stick = true; keepBottom(); }
    else $("sheet").scrollTop = 0;
    if (push) {
      try {
        // Bir yüzeyden ötekine geçmek geçmişe yeni adım eklemez: geri hareketi hep panele döner
        if (from === "chat") window.history.pushState({ v: v }, ""); else window.history.replaceState({ v: v }, "");
      } catch (e) {}
    }
  }
  function back() {
    var st = window.history.state;
    if (st && st.v && st.v !== "chat") window.history.back(); else go("chat", false);
  }
  // Pencere bilgisayar genişliğine geçince ya da ondan çıkınca Jarvis'in yeri yeniden kurulur (telefonda sohbet ayrı görünümdür)
  try {
    var wideMq = window.matchMedia("(min-width: 1100px)"), onWide = function () { if (view === "log" && !wide()) go("chat", false); else place(view); };
    if (wideMq.addEventListener) wideMq.addEventListener("change", onWide); else if (wideMq.addListener) wideMq.addListener(onWide);
  } catch (e) {}
  // Telefonda iki görünüm: Panel (Jarvis ve göstergeler) ve Konuşma. Geniş ekranda sohbet, alttaki çubuğa basınca solda açılır.
  var mode = "panel";
  function setMode(m) {
    if (m === mode) return;
    mode = m;
    if (mode === "panel") maybeWelcome();
    document.body.setAttribute("data-mode", m);
    if (!wide()) revealPanel($("home").parentElement,true);
    $("mPanel").classList.toggle("on", m === "panel");
    $("mTalk").classList.toggle("on", m === "konusma");
    if (m === "konusma") { $("mTalk").classList.remove("unread"); stick = true; keepBottom(); } else core.wake();
  }
  // Görünmeyen yere yeni cevap gelince: Konuşma sekmesinde ya da açık bölümün geri tuşunda nokta yanar (bilgisayarda yazma çubuğunda)
  function unread() {
    if (wide()) { if (view !== "log") document.querySelector(".field").classList.add("unread"); return; }
    if (mode !== "konusma") $("mTalk").classList.add("unread");
    if (view !== "chat") $("back").classList.add("unread");
  }
  // Soru sorulunca cevap görünsün: telefonda açık bölüm kapanır ve Konuşma'ya geçilir, bilgisayarda sohbet solda açılır
  function showChat() {
    if (wide()) { go("log", true); return; }
    if (view !== "chat") back();
    setMode("konusma");
  }
  $("mPanel").addEventListener("click", function () { if (view !== "chat") back(); setMode("panel"); });
  $("mTalk").addEventListener("click", showChat);
  // Bilgisayarda alttaki sohbet çubuğuna basınca ya da yazmaya başlayınca sohbet açılır
  ["focus", "click", "input"].forEach(function (e) { $("chatInput").addEventListener(e, function () { if (wide() && view !== "log") showChat(); }); });
  $("logClose").addEventListener("click", back);
  window.addEventListener("popstate", function (ev) { go(ev.state && ev.state.v ? ev.state.v : "chat", false); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-go]"), function (b) {
    b.addEventListener("click", function () { if (view === b.getAttribute("data-go")) back(); else go(b.getAttribute("data-go"), true); });
  });
  $("back").addEventListener("click", back);

  // ---------- Jarvis kutulara tepki verir: imlece ve üzerine gelinen kutuya bakar, basılan kutuya uzanıp parçacık akıtır ----------
  // Basılırken Jarvis görünüyor muydu: telefonda bölüm açılınca Jarvis'in üstü kapanır, akış yine de çıkar
  var coreSeen = null;
  $("app").addEventListener("pointerdown", function () { coreSeen = core.shown(); }, true);
  $("app").addEventListener("click", function (ev) {
    var t = ev && ev.target, seen = coreSeen === null ? core.shown() : coreSeen;
    coreSeen = null;
    if (!seen || !t || !t.closest || t.closest("#core, #mic, .composer")) return;
    var hit = t.closest(".cell, button, summary, a, .row");
    if (!hit) return;
    // Bilgisayarda açık bölümün ya da sohbetin içine basılınca akış Jarvis'ten yüzeyin üstünden geçmesin: yerinde kıvılcımlanır
    if (wide() && hit.closest("#sheet, #chatlog")) core.spark(hit.getBoundingClientRect());
    else core.reach(hit.getBoundingClientRect(), hit.classList.contains("cell"));
  });
  Array.prototype.forEach.call(document.querySelectorAll(".cell"), function (c) {
    c.addEventListener("pointerenter", function (ev) {
      var r = c.getBoundingClientRect();
      core.look(r.left + r.width / 2, r.top + r.height / 2, true);
      if (ev.pointerType === "mouse") core.corners(r, true);
    });
    c.addEventListener("pointerleave", function (ev) { core.away(); if (ev.pointerType === "mouse") core.corners(c.getBoundingClientRect(), false); });
  });
  // Bilgisayarda bakışı imleci izler; imleç pencereden çıkınca kendi başına gezinir
  document.addEventListener("pointermove", function (ev) {
    if (ev.pointerType === "mouse") core.look(ev.clientX, ev.clientY, false);
    if (document.querySelector("dialog[open]")) core.feel(ev);
  });
  document.documentElement.addEventListener("mouseleave", function () { core.away(); });

  // ---------- Jarvis'in hâlleri: üstteki küre ve durum yazısı birlikte tepki verir ----------
  // talk: Jarvis sesli konuşuyor (küre "speak" gibi parlar ama okuma bitene kadar sürer)
  var J_LABEL = { listen: "Dinliyorum…", think: "Düşünüyorum…", speak: "Yanıtladı", talk: "Konuşuyor…" }, jTimer = null, isLive = false;
  var J_WORD = { listen: "Dinliyorum", think: "Düşünüyorum", speak: "Yanıtladı", talk: "Konuşuyor" };
  function stateText() {
    var t = document.body.classList.contains("j-off") ? "Bağlantı yok" : isLive ? "Canlı" : "Bağlı";
    if (pcState && pcState.paired) t += " · PC " + (pcState.online ? "açık" : "kapalı");
    return t;
  }
  function jarvis(s) {
    clearTimeout(jTimer);
    document.body.classList.remove("j-listen", "j-think", "j-speak", "j-talk");
    if (s === "talk") document.body.classList.add("j-speak", "j-talk");
    else if (s !== "idle") document.body.classList.add("j-" + s);
    $("liveText").textContent = s === "idle" ? stateText() : J_LABEL[s];
    var cs = $("coreState"), word = s === "idle" ? (document.body.classList.contains("j-off") ? "Bağlantı yok" : "Hazır") : J_WORD[s];
    if (cs.textContent !== word) { cs.textContent = word; cs.classList.remove("swap"); void cs.offsetWidth; cs.classList.add("swap"); }
    if (s === "listen") core.pulse();
    if (s === "speak") jTimer = setTimeout(function () { jarvis(pending ? "think" : "idle"); }, 2400);
  }
  function refreshState() { if (!/\bj-(listen|think|speak)\b/.test(document.body.className)) jarvis("idle"); }
  function liveDot() { $("dotLive").className = "dot" + (document.body.classList.contains("j-off") ? " off" : isLive ? " on" : ""); }
  function online(on) {
    document.body.classList.toggle("j-off", !on);
    liveDot();
    refreshState();
  }

  // Ortak geçmiş: telefondaki ve bilgisayardaki panel aynı konuşmayı görür. Cevap beklenirken dokunulmaz.
  var pending = 0;
  function syncChat() {
    if (!key || pending) return;
    fetch("/panel/chat", { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (r) {
        if (!r || !Array.isArray(r.log) || pending) return;
        var log = r.log.filter(function (h) { return h && (h.w === "me" || h.w === "bot") && typeof h.t === "string"; })
          .map(function (h) { return { w: h.w, t: h.t, at: Number(h.at) || 0 }; }).slice(-60);
        var same = log.length === history.length && log.every(function (h, i) { return h.w === history[i].w && h.t === history[i].t; });
        if (same) return;
        var seen = history.length ? Number(history[history.length - 1].at) || 0 : 0;
        var fresh = seen ? log.filter(function (h) { return h.at > seen; }) : [];
        history = log;
        try { localStorage.setItem(CHAT, JSON.stringify(history)); } catch (e) {}
        drawChat();
        // Başka cihazdan yeni cevap geldiyse ve telefonda görünmüyorsa nokta yanar (ilk açılıştaki eski konuşma sayılmaz)
        var last = history[history.length - 1];
        if (seen && last && last.w === "bot" && last.at > seen) unread();
        // Araya senin mesajın girmediyse kendiliğinden gelmiştir; açılıştaki ilk eşitlemede çalmaz (kapalıyken gelenler)
        if (synced && fresh.length && fresh.every(function (h) { return h.w === "bot"; })) incoming(fresh.length);
      })
      .catch(function () {})
      .then(function () { synced = true; });
  }

  // ---------- zil: Jarvis kendiliğinden bir şey yazınca kısa bir zil çalar, arka plandayken sekmede sayı görünür ----------
  var RING = "jarvis-zil", ringOn = true, bell = null, synced = false, missed = 0, TITLE = document.title;
  try { ringOn = localStorage.getItem(RING) !== "0"; } catch (e) {}
  // İki notalı, sönen bir zil; bir kez üretilir. Tarayıcı sesi ancak sayfaya bir kez dokunulduysa çalar.
  function ring() {
    if (!ringOn || typeof Audio !== "function") return;
    if (!bell) {
      var rate = 16000, n = rate, s = new Float32Array(n), i, t;
      for (i = 0; i < n; i++) {
        t = i / rate;
        s[i] = 0.35 * Math.exp(-6 * t) * Math.sin(2 * Math.PI * 988 * t) + (t > 0.14 ? 0.35 * Math.exp(-5 * (t - 0.14)) * Math.sin(2 * Math.PI * 1319 * t) : 0);
      }
      bell = new Audio(URL.createObjectURL(wav([s], rate)));
    }
    try { bell.currentTime = 0; var p = bell.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  function incoming(n) {
    ring();
    if (document.hidden) { missed += n; document.title = "(" + missed + ") " + TITLE; }
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && missed) { missed = 0; document.title = TITLE; } });
  function ringLabel() { $("ringBtn").textContent = "Zil sesi: " + (ringOn ? "açık" : "kapalı"); }
  $("ringBtn").addEventListener("click", function () {
    ringOn = !ringOn;
    try { localStorage.setItem(RING, ringOn ? "1" : "0"); } catch (e) {}
    ringLabel();
    ring();   // açılınca nasıl çaldığı duyulsun
  });
  ringLabel();

  // ---------- sesli komut: kayıt tarayıcıda WAV'a (16 kHz, tek kanal) çevrilir, Jarvis yazıya çevirip cevaplar ----------
  var rec = null, recStart = 0, MAX_REC_MS = 60000, convo = null, voiceBusy = false, dictated = false;
  var QUICK_END_MS = 750, END_SILENCE_MS = 1000, NO_SPEECH_MS = 8000, VAD_MIN = 0.012;
  var CONVO_HINT = "Konuşma modu: dinliyorum… Bitirmek için mikrofona dokun ya da \"teşekkürler\" de.";
  var BARGE_HINT = "Konuşuyorum… Araya girmek için konuşman yeterli.";
  // Sesle araya girme: Jarvis konuşurken mikrofon açık kalır, konuşmaya başlayınca susar. iPhone'un kendi hoparlöründe
  // mikrofon açıkken ses ahizeye geçip kısılıyor (WebKit hatası); orada varsayılan kapalı, kulaklıkla menüden açılır.
  var BARGE = "jarvis-araya-gir", IOS = false, bargeOn;
  try { IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); } catch (e) {}
  bargeOn = !IOS;
  try { var bargeSaved = localStorage.getItem(BARGE); if (bargeSaved) bargeOn = bargeSaved === "1"; } catch (e) {}
  function bargeLabel() { $("bargeBtn").textContent = "Sesle araya gir: " + (bargeOn ? "açık" : "kapalı"); }
  $("bargeBtn").addEventListener("click", function () {
    bargeOn = !bargeOn;
    try { localStorage.setItem(BARGE, bargeOn ? "1" : "0"); } catch (e) {}
    bargeLabel();
  });
  bargeLabel();
  // ---------- uyandırma sözü: masaüstünde açık sekmede "Jarvis" denince konuşma modu başlar; ses tarayıcıdan çıkmaz ----------
  var UY = "jarvis-uyandirma", uyOn = false, uyTried = false, uyDet = null, uyKeep = [], uyKeepN = 0, uyClip = null, uyTimer = null;
  var uyStream = null, uyAc = null, uyProc = null, uyResume = null, uyGen = 0;
  function uyLabel() { $("wakeBtn").textContent = "Uyandırma sözü: " + (uyOn ? "açık" : "kapalı"); }
  function uyHideWrong() { clearTimeout(uyTimer); $("wakeWrong").hidden = true; }
  function uyStop() {
    uyOn = false; uyGen++; uyLabel(); uyHideWrong();
    if (uyResume) { document.removeEventListener("pointerdown", uyResume); document.removeEventListener("keydown", uyResume); uyResume = null; }
    try { if (uyProc) { uyProc.onaudioprocess = null; uyProc.disconnect(); } } catch (e) {}
    try { if (uyStream) uyStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { if (uyAc) uyAc.close(); } catch (e) {}
    uyProc = uyStream = uyAc = null; uyKeep = []; uyKeepN = 0;
    if (uyDet) uyDet.reset();
  }
  function uyFeed(ev) {
    // Konuşma, kayıt, okuma ya da gizli sekme sürerken dinlenmez (Jarvis'in kendi sesi ve sohbet tetiklemesin)
    if (rec || convo || voiceBusy || document.hidden || document.body.classList.contains("j-speak")) { uyDet.reset(); uyKeep = []; uyKeepN = 0; return; }
    var c = new Float32Array(ev.inputBuffer.getChannelData(0));
    uyKeep.push(c); uyKeepN += c.length;
    while (uyKeep.length > 1 && uyKeepN - uyKeep[0].length >= 48000) uyKeepN -= uyKeep.shift().length;
    if (!uyDet.push(c)) return;
    uyClip = uyKeep.slice();   // "Yanlış uyandı" için son ~3 saniye
    coreTap();
    $("wakeWrong").hidden = false;
    clearTimeout(uyTimer);
    uyTimer = setTimeout(uyHideWrong, 10000);
  }
  function uyStart() {
    var my = ++uyGen;   // hızlı aç-kapa-aç: eski isteğin akışı geç gelirse bırakılır
    uyOn = true; uyLabel();
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
      if (my !== uyGen || !uyOn) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      var AC = window.AudioContext || window.webkitAudioContext;
      uyStream = stream;
      uyAc = new AC({ sampleRate: 16000 });
      uyProc = uyAc.createScriptProcessor(2048, 1, 1);
      uyProc.onaudioprocess = uyFeed;
      uyAc.createMediaStreamSource(stream).connect(uyProc);
      uyProc.connect(uyAc.destination);
      if (uyAc.state === "suspended") {
        // Tarayıcı ses bağlamını ilk dokunuşa kadar askıda tutabilir
        uyResume = function () {
          document.removeEventListener("pointerdown", uyResume); document.removeEventListener("keydown", uyResume);
          uyResume = null;
          if (uyAc) uyAc.resume();
        };
        document.addEventListener("pointerdown", uyResume);
        document.addEventListener("keydown", uyResume);
      }
    }).catch(function (e) {
      if (my !== uyGen) return;
      uyStop();
      if (e && e.name === "NotAllowedError") {
        try { localStorage.setItem(UY, "0"); } catch (x) {}
        note("Uyandırma sözü için mikrofon izni gerekli.");
      } else note("Uyandırma sözü başlatılamadı (" + ((e && e.name) || "bilinmeyen hata") + ").");
    });
  }
  $("wakeBtn").addEventListener("click", function () {
    if (uyOn) uyStop(); else uyStart();
    try { localStorage.setItem(UY, uyOn ? "1" : "0"); } catch (e) {}
  });
  $("wakeWrong").addEventListener("click", function () {
    var clip = uyClip;
    uyHideWrong();
    if (convo) endConvo("");   // yanlışlıkla başlayan konuşma sürmesin
    if (!clip) return;
    // Kayıt yalnızca bu cihaza iner; sunucuya gitmez
    var a = document.createElement("a"), u = URL.createObjectURL(wav(clip, 16000));
    a.href = u;
    a.download = "yanlis-uyanma-" + new Date().toISOString().replace(/[:.]/g, "-") + ".wav";
    a.click();
    setTimeout(function () { try { URL.revokeObjectURL(u); } catch (e) {} }, 4000);
  });
  // Giriş yapıldıktan sonra bir kez: masaüstünde (fare var, iPhone değil) ve model sunucuda varsa düğme görünür
  function uyBoot() {
    if (uyTried) return;
    uyTried = true;
    $("wakeBtn").hidden = true;
    var hover = false;
    try { hover = !!(window.matchMedia && window.matchMedia("(hover: hover)").matches); } catch (e) {}
    if (IOS || !hover || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    fetch("/panel/uyandirma", { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var m = j && wakeModel(j);
        if (!m || typeof m.threshold !== "number" || !isFinite(m.threshold)) return;
        uyDet = wakeDetector(m);
        $("wakeBtn").hidden = false; uyLabel();
        var saved = null;
        try { saved = localStorage.getItem(UY); } catch (e) {}
        if (saved === "1") uyStart();
      })
      .catch(function () {});
  }
  function micState(t) { $("micState").textContent = t || ""; }
  // Menüden yapılan işlerin sonucu (bildirimler, telefonumu bul): yazma çubuğunun üstünde kısa bir süre görünür
  var noteTimer = null;
  function note(t) {
    micState(t);
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () { if ($("micState").textContent === t) micState(""); }, 9000);
  }
  function wav(chunks, rate) {
    var n = 0, i, j;
    for (i = 0; i < chunks.length; i++) n += chunks[i].length;
    var all = new Float32Array(n), at = 0;
    for (i = 0; i < chunks.length; i++) { all.set(chunks[i], at); at += chunks[i].length; }
    var ratio = rate / 16000, len = Math.floor(n / ratio), pcm = new Int16Array(len);
    for (i = 0; i < len; i++) {
      var from = Math.floor(i * ratio), to = Math.min(n, Math.floor((i + 1) * ratio)), sum = 0, c = 0;
      for (j = from; j < to; j++) { sum += all[j]; c++; }
      var v = Math.max(-1, Math.min(1, c ? sum / c : 0));
      pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    var buf = new ArrayBuffer(44 + pcm.length * 2), d = new DataView(buf);
    function str(o, t) { for (var k = 0; k < t.length; k++) d.setUint8(o + k, t.charCodeAt(k)); }
    str(0, "RIFF"); d.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 16000, true);
    d.setUint32(28, 32000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, "data"); d.setUint32(40, pcm.length * 2, true);
    for (i = 0; i < pcm.length; i++) d.setInt16(44 + i * 2, pcm[i], true);
    return new Blob([buf], { type: "audio/wav" });
  }
  // Kaydı 16 kHz'e tarayıcının kendi örnekleyicisiyle indirir (daha temiz ses, Whisper daha iyi anlar); olmazsa wav() ortalar
  function encode(chunks, rate) {
    var OAC = window.OfflineAudioContext;
    if (!OAC || rate === 16000) return Promise.resolve(wav(chunks, rate));
    try {
      var n = 0, at = 0, i;
      for (i = 0; i < chunks.length; i++) n += chunks[i].length;
      var oc = new OAC(1, Math.max(1, Math.ceil(n * 16000 / rate)), 16000), buf = oc.createBuffer(1, n, rate), ch = buf.getChannelData(0);
      for (i = 0; i < chunks.length; i++) { ch.set(chunks[i], at); at += chunks[i].length; }
      var s = oc.createBufferSource();
      s.buffer = buf; s.connect(oc.destination); s.start(0);
      return oc.startRendering().then(function (out) { return wav([out.getChannelData(0)], 16000); }, function () { return wav(chunks, rate); });
    } catch (e) { return Promise.resolve(wav(chunks, rate)); }
  }
  // Ses düzeyi (kök ortalama kare; her 4. örnek yeter)
  function level(data) {
    var s = 0, n = 0;
    for (var i = 0; i < data.length; i += 4) { s += data[i] * data[i]; n++; }
    return n ? Math.sqrt(s / n) : 0;
  }
  // Konuşma modunda sessizliği dinler. Eşik, kaydın en sessiz anına göre ayarlanır (oda gürültüsü).
  // Temiz sessizlikte erken bitir. Uzun duraksama veya arka plan sesi varsa bir saniyeyi koru.
  // İsteğe bağlı ölçüm. Yalnızca bu sayfanın belleğinde beş süre tutulur.
  var measure = null;
  $("voiceMeasure").addEventListener("click", function () {
    measure = measure ? null : { times: [] };
    $("voiceMeasure").setAttribute("aria-pressed", measure ? "true" : "false");
    $("voiceMeasure").textContent = measure ? "Ölçümü durdur ve temizle" : "Yanıt süresini ölç · 5 tur";
    $("voiceStats").hidden = !measure;
    $("voiceStats").textContent = measure ? "Sesli cevabı açıp konuşma modunda 5 tur konuş. Oynatma başlangıcı ölçülür." : "";
  });
  function markSpeech(r) {
    if (measure && measure.times.length < 5) r.lastSpeech = { session: measure, at: performance.now() };
  }
  function playbackStart(mark) {
    if (!mark || mark.session !== measure || mark.used || measure.times.length >= 5) return;
    mark.used = true;
    var times = measure.times;
    times.push(Math.round(performance.now() - mark.at));
    var full = times.length === 5;
    $("voiceStats").textContent = times.length + "/5 · " + times.join(" · ") + " ms" +
      (full ? " · Ortanca " + times.slice().sort(function (a, b) { return a - b; })[2] + " ms" : "");
    if (full) {
      $("voiceMeasure").textContent = "Ölçümü temizle";
      $("voiceMeasure").setAttribute("aria-pressed", "false");
    }
  }
  function vad(r, v, ms) {
    r.t += ms;
    r.floor = Math.min(r.floor, v);
    if (v > Math.max(VAD_MIN, r.floor * 3)) {
      markSpeech(r);
      if (r.heard && r.quiet >= 400) r.pauses = true;
      r.run += ms;
      if (r.run >= 150) r.heard = true;
      r.quiet = 0;
    } else { r.run = 0; r.quiet += ms; }
    r.silent = v < VAD_MIN / 2 ? (r.silent || 0) + ms : 0;
    if (r.heard && (r.quiet >= END_SILENCE_MS || (!r.pauses && r.silent >= QUICK_END_MS))) {
      // Yalnızca sondaki çok düşük seviyeli sesi kısalt. Son heceye en az 250 ms pay bırak.
      var trim = Math.max(0, Math.floor((r.silent - 250) / ms));
      if (trim) r.chunks.splice(-trim);
      return "send";
    }
    if (!r.heard && r.t >= NO_SPEECH_MS) return "none";
    return "";
  }
  // Jarvis konuşurken araya girildi mi: yankının kalanı tetiklemesin diye eşik yüksek, ses 0,3 saniye sürmeli
  function barged(r, v, ms) {
    r.floor = Math.min(r.floor, v);
    r.run = v > Math.max(VAD_MIN * 3, r.floor * 6) ? r.run + ms : 0;
    return r.run >= 300;
  }
  // Araya girme kaydı asıl dinlemeye döner. heard: kullanıcı araya girdi, sözünün başı kayıtta kalır; değilse Jarvis
  // sözünü bitirdi, o ana kadarki ses (Jarvis'in yankısı) atılır.
  function listen(r, heard) {
    r.barge = false;
    if (!heard) r.chunks = [];
    r.t = 0; r.run = 0; r.quiet = 0; r.silent = 0; r.pauses = false; r.heard = !!heard;
    clearTimeout(r.timer);   // 1 dakikalık sınır Jarvis'in konuştuğu süreyi saymasın
    r.timer = setTimeout(function () { if (rec === r) stopRec(true); }, MAX_REC_MS);
    jarvis("listen");
    micState(CONVO_HINT);
  }
  function closeAc(ac) { try { var p = ac.close(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  // reuse: konuşma modunda bir önceki turun ses bağlamı (iPhone yeni bağlamı ancak bir dokunuşun içinde açar)
  // barge: Jarvis konuşurken açılan kayıt; yalnızca araya girilip girilmediğini dinler (listen ile asıl dinlemeye döner)
  // Aynı Whisper yolundan yalnızca yazı iste. Ara sonuçlar komut veya sohbet kaydı olmaz.
  function previewSpeech(r, volume, seconds) {
    if (r.barge || r.noPreview || !key) return;
    r.elapsed = (r.elapsed || 0) + seconds;
    if (volume >= VAD_MIN) r.spoken = true;
    if (!r.spoken || r.preview || r.elapsed < 1.2) return;
    r.elapsed = 0;
    r.spoken = false;
    var end = r.chunks.length, start = r.anchor || 0;
    var control = r.preview = new AbortController();
    var timeout = setTimeout(function () { control.abort(); }, 4500);
    // Kısa bölümü bağlamıyla tekrar tanı. Uzun kayıtta her defasında başa dönme.
    var chunks = r.chunks.slice(start, end);
    Promise.resolve().then(function () {
      return encode(chunks, r.ac.sampleRate);
    }).then(function (body) {
      if (rec !== r || control.signal.aborted) return null;
      return fetch("/panel/voice?yazi=1", { method: "POST", signal: control.signal,
        headers: { Authorization: "Bearer " + key, "Content-Type": "audio/wav" }, body: body })
        .then(function (res) {
          if (!res.ok) throw new Error("preview");
          return res.json();
        });
    }).then(function (res) {
      if (rec !== r || control.signal.aborted || !res || !res.text) return;
      var words = (r.prefix || []).concat(res.text.trim().split(/\s+/));
      if (chunks.length * seconds >= 5) { r.anchor = end; r.prefix = words; }
      var box = $("micPreview"), i = 0;
      var previous = r.visible || [];
      while (i < previous.length && previous[i] === words[i]) i++;
      clearTimeout(r.wordTimer);
      function reveal() {
        if (rec !== r) return;
        r.visible = words.slice(0, ++i);
        box.textContent = r.visible.join(" ");
        box.scrollTop = box.scrollHeight;
        if (i < words.length) r.wordTimer = setTimeout(reveal, 95);
      }
      reveal();
    }).catch(function () {
      r.noPreview = true;   // Asıl kayıt ve son çözümleme devam eder.
    }).finally(function () { clearTimeout(timeout); r.preview = null; });
  }
  function startRec(reuse, barge) {
    if (rec) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !AC) { endConvo(); micState("Bu tarayıcı mikrofonu desteklemiyor."); return; }
    var ac = reuse || new AC();   // dokunuşun içinde açılmalı (iPhone)
    var me = rec = { ac: ac, chunks: [], stream: null, node: null, src: null, timer: null, auto: !!reuse, barge: !!barge, t: 0, floor: 1, run: 0, quiet: 0, heard: false };
    recStart = Date.now();
    $("mic").classList.add("rec");
    if (!barge) {
      jarvis("listen");
      micState(reuse ? CONVO_HINT : "Dinliyorum… Bitince mikrofona yeniden dokun.");
    }
    // Tek kanal; yankı ve gürültü süzülür, kısık ses yükseltilir (Whisper daha iyi anlar)
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
      if (rec !== me) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      me.stream = stream;
      me.src = ac.createMediaStreamSource(stream);
      me.node = ac.createScriptProcessor(4096, 1, 1);
      me.node.onaudioprocess = function (e) {
        if (rec !== me) return;
        var data = e.inputBuffer.getChannelData(0);
        me.chunks.push(new Float32Array(data));
        var volume = level(data);
        meter(volume);
        if (!me.auto) {
          if (window.AbortController) previewSpeech(me, volume, e.inputBuffer.duration);
          return;
        }
        if (me.barge) {
          // Kullanıcı konuşmaya başladı: sözünün başı (son ~0,4 sn) kalır, Jarvis susar, kayıt sürer
          if (barged(me, volume, e.inputBuffer.duration * 1000)) { me.chunks = me.chunks.slice(-5); listen(me, true); markSpeech(me); hush(); }
          return;
        }
        var heard = vad(me, volume, e.inputBuffer.duration * 1000);
        if (heard === "send") stopRec(true);
        else if (heard === "none") endConvo("Bir şey duymadım; konuşmayı kapattım.");
        else if (window.AbortController) previewSpeech(me, volume, e.inputBuffer.duration);
      };
      me.src.connect(me.node); me.node.connect(ac.destination);
      if (ac.resume) ac.resume();
      me.timer = setTimeout(function () { if (rec === me && !me.barge) stopRec(true); }, MAX_REC_MS);
      // Konuşma modunda mikrofon sessizce açılamadıysa (ses gelmiyorsa) beklemeden kapanır
      if (reuse) me.watch = setTimeout(function () { if (rec === me && !me.chunks.length) endConvo("Mikrofonu yeniden açamadım; konuşmak için mikrofona dokun."); }, 4000);
    }).catch(function () {
      if (rec !== me) return;
      endConvo();
      cleanup();
      micState("Mikrofon izni yok. iPhone'da Ayarlar > Safari > Mikrofon'dan izin ver, sonra yeniden dene.");
    });
  }
  // Mikrofona gelen sesin düzeyi: mikrofon tuşunun halkası ve Jarvis'in çevresindeki halka gerçek sesle büyür
  function meter(v) {
    var l = Math.min(1, v * 14);
    core.level(l);
    try { document.documentElement.style.setProperty("--lvl", l.toFixed(2)); } catch (e) {}
  }
  function cleanup() {
    var r = rec;
    rec = null;
    meter(0);
    $("mic").classList.remove("rec");
    if (document.body.classList.contains("j-listen")) jarvis("idle");
    if (!r) return null;
    clearTimeout(r.timer); clearTimeout(r.watch);
    clearTimeout(r.wordTimer);
    if (r.preview) r.preview.abort();
    $("micPreview").textContent = "";
    try { if (r.node) { r.node.disconnect(); r.node.onaudioprocess = null; } if (r.src) r.src.disconnect(); } catch (e) {}
    // Mikrofon kapanmadan iPhone sesi ahizeden kısık çalar: cevap okunmadan önce mutlaka kapatılır
    if (r.stream) r.stream.getTracks().forEach(function (t) { t.stop(); });
    var rate = r.ac.sampleRate;
    if (!convo || convo.ac !== r.ac) closeAc(r.ac);
    return { chunks: r.chunks, rate: rate, mark: r.lastSpeech };
  }
  // Kayıt biter. Konuşma modunda Jarvis'e gider; mikrofon düğmesiyle alınan kayıt yalnızca yazıya çevrilir.
  function stopRec(send) {
    var took = Date.now() - recStart, r = cleanup(), c = convo;
    if (!r || !send) { if (!convo) micState(""); return; }
    if (!r.chunks.length || (!convo && took < 600)) { if (convo) endConvo("Mikrofonu duyamadım; konuşmayı kapattım."); else micState("Çok kısa oldu. Mikrofona dokun, konuş, bitince yeniden dokun."); return; }
    micState(convo ? "Düşünüyorum… Bitirmek için mikrofona dokun." : "Yazıya çeviriyorum…");
    voiceBusy = true;   // kayıt hazırlanırken yeni kayıt başlamasın
    encode(r.chunks, r.rate).then(function (body) { if (c) sendVoice(body, c, r.mark); else dictate(body); });
  }
  // Mikrofon düğmesi: söylenen yazma çubuğuna yazılır, gönderilmez. Kullanıcı doğruluğunu görür, düzeltir, kendisi gönderir.
  function dictate(body) {
    jarvis("think");
    fetch("/panel/voice?yazi=1", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "audio/wav" }, body: body })
      .then(function (res) { if (res.status === 401) throw new Error("yetki"); return res.json(); })
      .then(function (res) {
        jarvis("idle");
        if (!res.text) { micState(res.error || "Bir şey duyamadım. Yeniden dener misin?"); return; }
        var input = $("chatInput"), was = String(input.value || "").trim();
        input.value = was ? was + " " + res.text : res.text;
        dictated = true;
        micState("Söylediğini yazdım. Doğruysa gönder, değilse düzelt.");
        if (window.matchMedia && window.matchMedia("(hover: hover)").matches) { try { input.focus(); } catch (e) {} }
      })
      .catch(function (err) {
        jarvis("idle");
        if (err.message === "yetki") return gate(RENEWED);
        micState("Sesi yazıya çeviremedim. Birazdan yeniden dener misin?");
      })
      .then(function () { voiceBusy = false; });
  }
  function sendVoice(body, c, mark) {
    var mine = bubble("me", "🎙 …"), waiting = bubble("bot", "Dinledim, düşünüyorum…", "wait");
    voiceBusy = true;
    pending++;
    jarvis("think");
    var ses = cloudVoice();
    // Bağlantı askıda kalırsa mikrofon kilitlenmesin. İşlem sunucuda yürümüş olabilir.
    var control = window.AbortController ? new AbortController() : undefined;
    var limit;
    var deadline = new Promise(function (_, reject) {
      limit = setTimeout(function () {
        reject(new Error("timeout"));
        if (control) control.abort();
      }, 75000);
    });
    var response = fetch("/panel/voice" + (ses ? "?ses=" + encodeURIComponent(ses) : ""), { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "audio/wav" }, signal: control && control.signal, body: body })
      .then(function (res) { if (res.status === 401) throw new Error("yetki"); return res.json(); });
    Promise.race([response, deadline])
      .then(function (res) {
        waiting.remove();
        if (res.text) { mine.txt.textContent = "🎙 " + res.text; remember("me", "🎙 " + res.text); } else mine.remove();
        (res.replies && res.replies.length ? res.replies : [res.error || "Tamam."]).forEach(function (h) { bubble("bot", h); remember("bot", h); });
        var live = c && convo === c;   // konuşma sürüyor mu (bu arada mikrofona dokunulup kapatılmadıysa)
        if (live && !res.text) { endConvo("Seni duyamadım; konuşmayı kapattım."); return; }
        if (live) {
          // Sesle araya girme açıksa mikrofon Jarvis konuşurken de açık kalır (okumadan önce açılır: iPhone ses yolunu bir kez değiştirsin)
          var barge = bargeOn && voiceOn && !!res.say && !res.end;
          if (barge) startRec(c.ac, true);
          if (voiceOn) micState(res.end ? "" : barge ? BARGE_HINT : "Konuşuyorum… Araya girmek için mikrofona dokun.");
          // Cevap okununca yeniden dinler; "teşekkürler" dendiyse vedalaşıp kapanır. Ses kapalıysa okumadan hemen dinler.
          say(voiceOn ? res.say : "", function () {
            if (convo !== c) return;
            if (res.end) endConvo("");
            else if (rec) { if (rec.barge) listen(rec); }   // mikrofon zaten açık: Jarvis sustu, dinlemeye geçer
            else setTimeout(function () { if (convo === c && !rec) startRec(c.ac); }, 250);
          }, res.audio, mark);
        } else if (!c && voiceOn && res.say) say(res.say, null, res.audio);
        else jarvis("speak");
      })
      .catch(function (err) {
        waiting.remove(); mine.remove();
        if (c && convo === c) endConvo("");
        jarvis("idle");
        if (err.message === "yetki") return gate(RENEWED);
        bubble("bot", "Yanıtı alamadım. İşlem istediysen tekrar göndermeden önce sonucunu kontrol et.");
      })
      .finally(function () { clearTimeout(limit); voiceBusy = false; pending--; });
  }

  // ---------- konuşma modu: bir dokunuşla başlar; Jarvis sustuğunu anlar, cevabı sesli söyler ve yeniden dinler ----------
  function beginConvo() {
    if (!rec) return;
    convo = { ac: rec.ac };
    rec.auto = true;
    document.body.classList.add("talking");
    micState(CONVO_HINT);
  }
  function endConvo(msg) {
    var c = convo;
    convo = null;
    document.body.classList.remove("talking");
    if (rec) stopRec(false);
    else if (c) closeAc(c.ac);
    if (talking) hush(true);
    if (msg !== undefined) micState(msg);
  }
  // Üstteki küreye dokununca konuşma başlar; konuşurken dokununca biter
  function coreTap() {
    if (convo) { endConvo("Konuşmayı kapattım."); return; }
    if (voiceBusy) return;
    wakeSpeech();
    startRec();
    beginConvo();
  }
  // Mikrofon: dokun, konuş, yeniden dokun. Söylenen yazma çubuğuna yazılır; Jarvis'e ancak gönder'e basınca gider.
  // Konuşma modunda: Jarvis konuşurken dokunmak sözünü keser ve dinlemeye geçer; dinlerken ya da düşünürken dokunmak bitirir.
  $("mic").addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    if (convo) {
      if (talking) hush();   // okuma biter, konuşma modu yeniden dinler
      else endConvo("Konuşmayı kapattım.");
      return;
    }
    if (rec) { stopRec(true); return; }
    if (voiceBusy) return;
    wakeSpeech();
    startRec();
  });
  $("mic").addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
  $("core").addEventListener("click", function (ev) {
    if (core.dragged()) return;
    core.burst(ev);
    coreTap();
  });
  $("coreMini").addEventListener("click", coreTap);
  // Uygulamadan çıkınca konuşma kapanır (mikrofon arka planda açık kalmasın)
  document.addEventListener("visibilitychange", function () { if (document.hidden && (convo || rec)) { endConvo(""); if (rec) stopRec(false); } });

  // ---------- sesli cevap: Google'ın Türkçe sesi (Jarvis'te anahtar varsa), yoksa telefonun kendi Türkçe sesi ----------
  var VOICE = "jarvis-ses", VOICE_NAME = "jarvis-sesi", voiceOn = true, voiceName = "";
  try { voiceOn = localStorage.getItem(VOICE) !== "0"; voiceName = localStorage.getItem(VOICE_NAME) || ""; } catch (e) {}
  var synth = window.speechSynthesis || null, Utter = window.SpeechSynthesisUtterance || null, sayTimer = null, sayEnd = null, talking = false, speechReady = false;
  var cloud = [], CLOUD = "google:";   // Google sesleri /panel/api'den gelir (voices)
  // Google sesini çalan tek ses öğesi: iPhone onu bir dokunuşun içinde bir kez çaldırınca sonradan da çalar
  var player = typeof Audio === "function" ? new Audio() : null, playerReady = false;
  function trVoices() {
    return synth ? synth.getVoices().filter(function (v) { return /^tr/i.test(v.lang); }) : [];
  }
  // Seçenekler: önce Google sesleri, sonra telefonun Türkçe sesleri
  function voiceList() {
    var out = [];
    if (player) cloud.forEach(function (n) { out.push({ id: CLOUD + n, name: n + " (Google)", cloud: n }); });
    trVoices().forEach(function (v) { out.push({ id: v.name, name: v.name, dev: v }); });
    return out;
  }
  // Seçilen ses; yoksa Google'ın ilk sesi, o da yoksa telefonun en kaliteli Türkçe sesi (Gelişmiş/Premium/Natural)
  function pickVoice() {
    var list = voiceList(), i;
    for (i = 0; i < list.length; i++) if (list[i].id === voiceName) return list[i];
    for (i = 0; i < list.length; i++) if (list[i].cloud) return list[i];
    for (i = 0; i < list.length; i++) if (/premium|enhanced|geli[sş]mi[sş]|y[uü]ksek|natural/i.test(list[i].name + " " + (list[i].dev.voiceURI || ""))) return list[i];
    return list[0] || null;
  }
  // Sesli cevap açıkken seçili Google sesi: Jarvis cevabın sesini aynı yanıtta gönderir (ayrı istek beklenmez)
  function cloudVoice() { var v = voiceOn && pickVoice(); return (v && v.cloud) || ""; }
  function setCloud(list) {
    var next = Array.isArray(list) ? list.filter(function (x) { return typeof x === "string"; }) : [];
    if (next.join() === cloud.join()) return;
    cloud = next;
    voiceLabels();
  }
  // iPhone sesi ancak bir dokunuşun içinde ilk kez başlatır: telefonun sesi boş bir sözle, ses öğesi kısa bir sessizlikle açılır
  function wakeSpeech() {
    if (talking) hush();
    if (player && !playerReady) {
      playerReady = true;
      try { player.src = URL.createObjectURL(wav([new Float32Array(1600)], 16000)); var p = player.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
    }
    if (!synth || !Utter || speechReady) return;
    var u = new Utter(" ");
    u.volume = 0;
    synth.speak(u);
    speechReady = true;
  }
  // Okumayı keser. Okumanın devamı (done) çağrılır; skip verilirse çağrılmaz.
  function hush(skip) {
    var f = sayEnd;
    sayEnd = null;
    clearTimeout(sayTimer);
    if (synth) synth.cancel();
    if (player) { try { player.pause(); } catch (e) {} }
    if (f) f(skip);
  }
  // Cevabı okur; bitince done çağrılır. audio: Jarvis'in cevapla birlikte gönderdiği Google sesi (base64 MP3)
  // MP3 dalgasını ayrı çöz. Çalar ve ses çıkışı, ölçüm desteklenmese bile aynı şekilde çalışır.
  var voiceWave=null;
  function speechLevel(){
    if(!voiceWave || !player || player.paused) return 0;
    var start=Math.floor(player.currentTime*voiceWave.rate), samples=voiceWave.samples;
    var sum=0;
    for(var i=start;i<start+320 && i<samples.length;i+=4) sum+=samples[i]*samples[i];
    return Math.min(1,Math.sqrt(sum/80)*6);
  }
  async function measureSpeech(mp3,end){
    try {
      if(!window.OfflineAudioContext || !mp3 || mp3.length>3000000) return;
      var bytes=Uint8Array.from(atob(mp3),function(ch){return ch.charCodeAt(0);});
      var decoder=new window.OfflineAudioContext(1,1,16000);
      var buffer=await decoder.decodeAudioData(bytes.buffer);
      if(sayEnd===end && player && !player.paused) voiceWave={samples:buffer.getChannelData(0),rate:buffer.sampleRate};
    } catch(e) { /* Tarayıcı MP3 çözemezse temel konuşma hareketi sürer. */ }
  }
  function say(text, done, audio, mark) {
    var finished = false;
    function started() { if (!finished && sayEnd === end) playbackStart(mark); }
    function end(skip) {
      if (finished) return;
      finished = true; talking = false; voiceWave=null;
      if (sayEnd === end) sayEnd = null;
      clearTimeout(sayTimer);
      if (player) { player.onplaying = null; player.onended = null; player.onerror = null; }
      if (document.body.classList.contains("j-talk")) jarvis("idle");
      if (done && skip !== true) done();
    }
    var v = pickVoice(), cloudName = v && v.cloud;
    if (!text || (!cloudName && (!synth || !Utter))) { jarvis("speak"); end(); return; }
    hush(true);
    talking = true;
    sayEnd = end;
    jarvis("talk");
    if (cloudName) cloudSay(String(text), cloudName, end, audio, started); else devSay(String(text), v && v.dev, end, started);
  }
  // Telefonun sesi: cümle cümle okur (uzun tek parça iPhone'da yarıda kesilebiliyor)
  function devSay(text, voice, end, started) {
    var parts = (text.match(/[^.!?…\n]+[.!?…]*/g) || []).map(function (p) { return p.trim(); }).filter(Boolean);
    if (!synth || !Utter || !parts.length) { end(); return; }
    parts.forEach(function (p, i) {
      var u = new Utter(p);
      u.lang = voice ? voice.lang : "tr-TR";
      u.rate = 1.1;   // telefonun sesi de varsayılan hızda ağır kalıyor
      if (voice) u.voice = voice;
      u.onboundary=function(){if(sayEnd===end) core.word();};
      if (i === 0) u.onstart = started;
      if (i === parts.length - 1) { u.onend = end; u.onerror = end; }
      synth.speak(u);
    });
    // iPhone bazen bitiş haberini vermez: tahmini süre dolunca yine devam edilir
    clearTimeout(sayTimer);
    sayTimer = setTimeout(end, 3000 + text.length * 90);
  }
  // Google sesi: MP3'ü Jarvis hazırlar, ses öğesi çalar. Gelmezse ya da çalınamazsa telefonun sesi okur.
  function cloudSay(text, name, end, audio, started) {
    var gone = false;
    function fallback() {
      if (gone || sayEnd !== end) return;
      gone = true;
      if (player) { player.onended = null; player.onerror = null; try { player.pause(); } catch (e) {} }
      if (player) player.onplaying = null;
      devSay(text, null, end, started);
    }
    function start(mp3) {
      if (gone || sayEnd !== end) return;   // bu arada susturuldu ya da telefonun sesine geçildi
      if (!mp3) { fallback(); return; }
      clearTimeout(sayTimer);
      player.onplaying = function(){started(); measureSpeech(mp3,end);};
      player.onended = function () { end(); };
      player.onerror = fallback;
      player.src = "data:audio/mpeg;base64," + mp3;
      var p = player.play();
      if (p && p.catch) p.catch(fallback);
      sayTimer = setTimeout(end, 5000 + text.length * 110);   // bitiş haberi gelmezse
    }
    if (audio) { start(audio); return; }
    sayTimer = setTimeout(fallback, 12000);
    fetch("/panel/say", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ text: text, voice: name }) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (r) { start(r && r.audio); })
      .catch(fallback);
  }
  function voiceLabels() {
    $("voiceReply").textContent = "Sesli cevap: " + (voiceOn ? "açık" : "kapalı");
    $("mute").classList.toggle("off", !voiceOn);
    $("mute").setAttribute("aria-pressed", voiceOn ? "false" : "true");
    $("mute").title = voiceOn ? "Sesli cevap açık: susturmak için dokun" : "Sesli cevap kapalı: açmak için dokun";
    var v = pickVoice();
    $("voicePick").textContent = "Ses: " + (v ? v.name : synth ? "Türkçe ses yok" : "desteklenmiyor");
  }
  function toggleVoice() {
    voiceOn = !voiceOn;
    try { localStorage.setItem(VOICE, voiceOn ? "1" : "0"); } catch (e) {}
    if (!voiceOn && talking) hush();
    voiceLabels();
  }
  $("voiceReply").addEventListener("click", toggleVoice);
  $("mute").addEventListener("click", toggleVoice);
  // Sesler arasında sırayla geçer ve yeni sesle kısa bir örnek okur
  $("voicePick").addEventListener("click", function () {
    var list = voiceList(), now = pickVoice(), cur = -1, i;
    if (!list.length) { voiceLabels(); return; }
    for (i = 0; i < list.length; i++) if (now && list[i].id === now.id) cur = i;
    voiceName = list[(cur + 1) % list.length].id;
    try { localStorage.setItem(VOICE_NAME, voiceName); } catch (e) {}
    voiceLabels();
    wakeSpeech();
    say("Merhaba, ben Jarvis. Bu sesle konuşacağım.");
  });
  if (synth && synth.addEventListener) synth.addEventListener("voiceschanged", voiceLabels);
  voiceLabels();

  function ask(payload, waitText) {
    showChat();
    var waiting = bubble("bot", waitText || "Düşünüyorum…", "wait");
    pending++;
    jarvis("think");
    return fetch("/panel/chat", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { if (r.status === 401) throw new Error("yetki"); return r.json(); })
      .then(function (r) {
        waiting.remove();
        (r.replies && r.replies.length ? r.replies : ["Tamam."]).forEach(function (h) { bubble("bot", h); remember("bot", h); });
        if (payload.sesli && voiceOn && r.say) say(r.say, null, r.audio); else jarvis("speak");
      })
      .catch(function (err) {
        waiting.remove();
        jarvis("idle");
        if (err.message === "yetki") return gate(RENEWED);
        bubble("bot", "Jarvis'e ulaşılamadı, biraz sonra yeniden dener misin?");
      })
      .then(function () { pending--; });
  }
  $("fitnessNow").addEventListener("click", function () { openFitness("book", -1); });
  $("transportNow").addEventListener("click", function () { openBus(""); });
  $("guideNow").addEventListener("click", function () {
    var b = $("guideNow"), text = "Şimdi ne yapayım?";
    if (b.disabled) return;
    b.disabled = true;
    bubble("me", text); remember("me", text);
    ask({ text: text }, "Programına bakıyorum…").finally(function () { b.disabled = false; });
  });
  // Mikrofonla yazılan mesaj gönderilince cevabı da sesli okunur ("Sesli cevap" açıksa)
  $("chatInput").addEventListener("input", function () { if (!String($("chatInput").value || "").trim()) dictated = false; });
  $("chatForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var input = $("chatInput"), text = input.value.trim(), spoke = dictated && voiceOn;
    if (!text) return;
    dictated = false;
    if (spoke) wakeSpeech();   // gönder dokunuşunun içinde: iPhone cevabı sonra sesli okuyabilsin
    input.value = "";
    input.placeholder = "Jarvis'e yaz…";
    showChat();
    bubble("me", text); remember("me", text);
    if (core.shown()) core.absorb($("chatInput").getBoundingClientRect());
    ask(spoke ? { text: text, sesli: true, ses: cloudVoice() || undefined } : { text: text });
  });
  // Otobüs ve Tramvay düğmeleri: o anki konumla en yakın durak. Konum yalnızca o soru için gönderilir, saklanmaz.
  function nearby(id, only, label, wait) {
    var b = $(id);
    if (!navigator.geolocation) { micState("Bu tarayıcı konumu desteklemiyor."); return; }
    b.disabled = true;
    micState("Konumunu alıyorum…");
    navigator.geolocation.getCurrentPosition(function (pos) {
      micState(""); b.disabled = false;
      showChat();
      bubble("me", label); remember("me", label);
      ask({ location: { lat: pos.coords.latitude, lon: pos.coords.longitude }, only: only }, wait);
    }, function (err) {
      b.disabled = false;
      micState(err && err.code === 1
        ? "Konum izni yok. iPhone'da Ayarlar > Gizlilik > Konum Servisleri > Safari Web Siteleri'nden izin ver, sonra yeniden dene."
        : "Konumunu alamadım. Biraz sonra yeniden dener misin?");
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }
  $("bus").addEventListener("click", function () { nearby("bus", "bus", "Yakınımdaki otobüsler", "En yakın durağa bakıyorum…"); });
  $("tram").addEventListener("click", function () { nearby("tram", "tram", "Yakınımdaki tramvay", "En yakın tramvay durağına bakıyorum…"); });

  // Canlı bağlantı: yeni bir şey olunca Jarvis haber verir, ekran hemen yenilenir.
  var sock = null, wait = 2000, pinger = null;
  function live() {
    if (!key || !("WebSocket" in window) || (sock && sock.readyState <= 1)) return;
    try { sock = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/panel/live?k=" + encodeURIComponent(key)); }
    catch (e) { return; }
    sock.onopen = function () {
      wait = 2000;
      isLive = true;
      liveDot();
      refreshState();
      clearInterval(pinger);
      pinger = setInterval(function () { try { sock.send("ping"); } catch (e) {} }, 30000);
    };
    sock.onmessage = function (ev) {
      if (ev.data === "pong" || ev.data === "notice-ready") return;
      var d = {};
      try { d = JSON.parse(ev.data); } catch (e) { return; }
      if (d.tip === "live-notice") { displayLiveNotice(d); return; }
      if (d.tip === "yenile") { if (loading) refreshQueued = true; else load(); }
      if (d.tip === "bulundu") note("Telefon bulundu, bildirimler durdu.");
      if (d.tip === "pc") {
        renderPc({ pc: { paired: true, online: d.online } });
        if (d.online && welcomeOn && !document.hidden) {
          if (loading) refreshQueued = true; else load();
        }
      }
    };
    sock.onclose = function (event) {
      isLive = false;
      liveDot();
      refreshState();
      clearInterval(pinger);
      if (!document.hidden || (liveNoticesEnabled() && event?.code !== 4000 && event?.code !== 4001)) setTimeout(live, wait);
      wait = Math.min(wait * 2, 60000);
    };
  }

  // Bildirimler (iPhone'da yalnızca Ana Ekrana eklenmiş uygulamada çalışır)
  function b64ToBytes(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    var bin = atob(s + "===".slice((s.length + 3) % 4)), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Bildirimden gelindi: false, "" (bildirim merkezi) ya da açılacak bölüm ("s-notlar"…)
  var noticeLink = /[?&]bildirim=1(?:&|$)/.test(location.search) ? ((location.search.match(/[?&]bolum=(s-[a-z]+)/) || [])[1] || "") : false;
  function openNotice(bolum) {
    var box = document.querySelector("dialog[open]");
    if (box) box.close();
    if (bolum && $(bolum) && $(bolum).classList.contains("panel")) go(bolum, true);
    else $("agendaBell").click();
  }
  async function registerPanelWorker() {
    if (!navigator.serviceWorker) return null;
    try {
      var reg = await navigator.serviceWorker.register("/panel/sw.js", {scope:"/panel"});
      return reg.active && reg.active.state === "activated" ? reg : await navigator.serviceWorker.ready;
    } catch (_) { return null; }
  }
  var swReady = registerPanelWorker();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (ev) {
      if (ev.data && ev.data.tip === "yenile") load();
      if (ev.data && ev.data.tip === "bulundu") found();
      if (ev.data && ev.data.tip === "bildirim") {
        if (key && lastData) openNotice(ev.data.bolum || "");
        else if (!lastData) noticeLink=ev.data.bolum || "";
      }
    });
  }

  // Telefonumu bul: bildirime dokunulunca çaldırma durur.
  function found() {
    if (!key) return;
    fetch("/panel/found", { method: "POST", headers: { Authorization: "Bearer " + key } }).catch(function () {});
    var box = $("found");
    box.classList.remove("hidden");
    setTimeout(function () { box.classList.add("hidden"); }, 3500);
  }
  if (/[?&]bul=1/.test(location.search)) {
    try { window.history.replaceState(null, "", "/panel" + location.hash); } catch (e) {}
    setTimeout(found, 300);
  }
  $("findPhone").addEventListener("click", function () {
    var b = $("findPhone");
    b.disabled = true;
    note("Telefon aranıyor…");
    fetch("/panel/bul", { method: "POST", headers: { Authorization: "Bearer " + key } })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        var tmp = new DOMParser().parseFromString("<p>" + (r.text || r.error || "Tamam.") + "</p>", "text/html");
        note(tmp.body.textContent);
      })
      .catch(function () { note("Jarvis'e ulaşılamadı."); })
      .then(function () { b.disabled = false; });
  });
  function notifyState() {
    var b = $("notify");
    b.textContent = b.disabled ? "Bildirim deneniyor…" :
      !window.Notification ? "Bildirimler" :
      Notification.permission === "denied" ? "Bildirimler kapalı" :
      Notification.permission === "granted" ? (liveNoticesEnabled() ? "Açık sekme · Yeniden dene" : "Bildirim testi") : "Bildirimleri aç";
    if ($("pushTestButton")) $("pushTestButton").disabled = b.disabled;
  }
  function pushReport(text) {
    $("notify").pushReport = text;
    var report = $("pushReport");
    if (report && $("dayPanel").open) {
      report.hidden = false;
      report.textContent = text;
    } else note(text);
  }
  async function pushWait(job) {
    var timer;
    try {
      return await Promise.race([job, new Promise(function(_,reject){
        timer=setTimeout(function(){reject(new Error("timeout"));},15000);
      })]);
    } finally { clearTimeout(timer); }
  }
  async function pushRequest(sub) {
    var opts = {headers:{Authorization:"Bearer "+key},cache:"no-store"};
    if (sub) {
      opts.method="POST";
      opts.headers["Content-Type"]="application/json";
      opts.body=JSON.stringify({sub:sub.toJSON()});
    }
    var r=await fetch(sub ? "/panel/push" : "/panel/push-key",opts);
    if (r.status===401) throw new Error("session");
    if (r.status===400) throw new Error(sub ? "invalid" : "config");
    if (!r.ok) throw new Error("server");
    return r.json();
  }
  // Yalnız bu tarayıcıda Web Push aboneliği kurulamadığında, açık panelin bağlantısını kullan.
  var liveNoticeKey="jarvis-live-notices", liveOnly=false;
  function useLiveNotices(on) {
    liveOnly=on;
    try {
      if (on) localStorage.setItem(liveNoticeKey,"1");
      else localStorage.removeItem(liveNoticeKey);
    } catch (_) {}
  }
  function liveNoticesEnabled() {
    if (!window.Notification || Notification.permission!=="granted") return false;
    try { return localStorage.getItem(liveNoticeKey)==="1"; } catch (_) { return liveOnly; }
  }
  async function displayLiveNotice(message) {
    if (!liveNoticesEnabled() || !key) return;
    try {
      var reg=await pushWait(swReady);
      if (!reg || !liveNoticesEnabled()) return;
      await reg.showNotification(message.title || "Jarvis",{
        body:message.body,tag:"jarvis-live-"+message.id,renotify:false,
        icon:"/panel/icon-180.png",data:{url:/^\/panel\?bildirim=1(&bolum=s-[a-z]+)?$/.test(message.url||"") ? message.url : "/panel?bildirim=1"}
      });
    } catch (_) { note("Yeni mesajın var. Bildirim merkezini aç."); }
  }
  function testLiveChannel() {
    return new Promise(function(resolve) {
      if (typeof sock==="undefined" || !sock || sock.readyState!==1) return resolve(false);
      var ws=sock, timer=setTimeout(function(){done(false);},4000);
      function done(ok) {
        clearTimeout(timer);
        ws.removeEventListener("message",reply);
        resolve(ok);
      }
      function reply(ev) { if (ev.data==="notice-ready") done(true); }
      ws.addEventListener("message",reply);
      try { ws.send("notice-test"); } catch (_) { done(false); }
    });
  }
  // Tarayıcı bildirimi "gösterdim" der ama Windows'ta bildirimler kapalıysa hiçbir şey çıkmaz; sayfa bunu göremez, yalnız söyler.
  var SHOW_HINT=" Görünmediyse Windows Ayarlar › Sistem › Bildirimler açık olsun, tarayıcına izin ver ve Rahatsız Etme'yi kapat.";
  // Brave'de push servisi varsayılan olarak kapalıdır; abonelik AbortError ile düşer.
  function braveHint() {
    return navigator.brave ? " Brave'de brave://settings/privacy sayfasında “Push mesajlaşma için Google hizmetlerini kullan”ı açıp Brave'i yeniden başlat." : "";
  }
  async function subscribePanel(manager,bytes) {
    var options={userVisibleOnly:true,applicationServerKey:bytes};
    try { return await pushWait(manager.subscribe(options)); }
    catch (err) {
      if (err.name!=="AbortError") throw err;
      pushReport("Tarayıcı aboneliği kesildi. Yeniden bağlanılıyor…");
      await new Promise(function(resolve){setTimeout(resolve,900);});
      return await pushWait(manager.getSubscription()) || await pushWait(manager.subscribe(options));
    }
  }
  async function testPush() {
    if (!window.Notification || !navigator.serviceWorker || !window.PushManager) {
      return "Bu pencerede web bildirimi desteklenmiyor. iPhone’da Jarvis’i Safari’den Ana Ekran’a ekleyip oradan aç.";
    }
    var reg, stage="Bildirim izni kontrol edilemedi.";
    try {
      var perm=Notification.permission;
      if (perm==="default") perm=await Notification.requestPermission();
      if (perm!=="granted") return perm==="denied" ? "Site ayarlarında Jarvis bildirimlerine izin ver." : "Bildirim izni seçilmedi.";
      stage="Jarvis arka plan servisi başlatılamadı. Sayfayı yenile.";
      try { reg=await pushWait(swReady); }
      catch (_) { swReady=registerPanelWorker(); return stage; }
      if (!reg) reg=await pushWait(swReady=registerPanelWorker());
      if (!reg || !reg.pushManager) return stage;
      stage="Jarvis bildirim anahtarı alınamadı.";
      var config=await pushWait(pushRequest());
      var bytes=b64ToBytes(config.publicKey);
      if (bytes.length!==65 || bytes[0]!==4) return "Jarvis bildirim anahtarı geçersiz.";
      var manager=reg.pushManager;
      stage="Tarayıcıdaki bildirim kaydı okunamadı.";
      var sub=await pushWait(manager.getSubscription());
      var old=sub && sub.options && sub.options.applicationServerKey;
      var changed=old && (old.byteLength!==bytes.length || new Uint8Array(old).some(function(v,i){return v!==bytes[i];}));
      for (var attempt=0;attempt<2;attempt++) {
        if (sub && (changed || attempt || (sub.expirationTime && sub.expirationTime<=Date.now()))) {
          stage="Eski bildirim kaydı yenilenemedi.";
          await pushWait(sub.unsubscribe());
          sub=null;
        }
        stage="Tarayıcı abonelik oluşturamadı.";
        if (!sub) {
          try { sub=await subscribePanel(manager,bytes); }
          catch (err) {
            if (err.name==="AbortError" && Notification.permission==="granted") {
              useLiveNotices(true);
              var connected=await testLiveChannel();
              stage="Tarayıcı aboneliği kurulamadı. Canlı bağlantı henüz doğrulanmadı.";
              if (connected) {
                try {
                  await pushWait(reg.showNotification("Jarvis · Canlı bildirim testi",{
                    body:"Jarvis açık ve bağlıyken bildirim alabilirsin.",data:{url:"/panel?bildirim=1"}
                  }));
                } catch (_) {
                  return "Canlı bağlantı kuruldu ama tarayıcı bildirimi gösteremedi. Sistem bildirimlerini kontrol et.";
                }
                return "Canlı bildirimler açık: Jarvis sekmesi açık ve bağlıyken bildirim gelir. Sekme kapalıyken gelmesi için tarayıcı aboneliği gerekiyor (AbortError)."+braveHint()+SHOW_HINT;
              }
            }
            throw err;
          }
        }
        stage="Jarvis bu tarayıcının bildirim kaydını tamamlayamadı.";
        var result=await pushWait(pushRequest(sub));
        if (result.sent) useLiveNotices(false);
        if (result.sent) return "Deneme bu cihazın bildirim servisine gönderildi."+SHOW_HINT;
        if (!result.expired) break;
      }
      stage=result.expired ? "Yeni aboneliği bildirim servisi kabul etmedi." :
        "Uzak bildirim gönderilemedi"+(result.status ? " (HTTP "+result.status+")" : "")+".";
    } catch (err) {
      if (err.message==="session") return "Jarvis oturumu geçersiz. Tekrar giriş yap.";
      if (err.message==="config") return "Sunucuda bildirim servisi yapılandırılmamış.";
      if (err.message==="server") stage="Jarvis bildirim sunucusu isteği tamamlayamadı.";
      if (err.message==="invalid") stage="Jarvis bu tarayıcının aboneliğini kabul etmedi.";
      if (err.message==="timeout") stage+=" Zaman aşımı.";
      if (err.name==="AbortError" || err.name==="NotAllowedError" || err.name==="InvalidStateError") stage+=" ("+err.name+")";
      if (err.name==="AbortError") stage+=braveHint();
    }
    // Yerel deneme yalnızca gösterimi sınar, uzaktan gönderimi doğrulamaz.
    if (reg && reg.showNotification && Notification.permission==="granted") {
      try {
        await pushWait(reg.showNotification("Jarvis · Yerel test",{body:"Uzaktan bildirim kurulamadı. Bu deneme yalnızca tarayıcıdan geldi."}));
        return stage+" Yerel test tarayıcıya iletildi. Uzaktan bildirim doğrulanamadı."+SHOW_HINT;
      } catch (_) { return stage+" Yerel test de başarısız. Sistem bildirimlerini kontrol et."; }
    }
    return stage;
  }
  $("notify").addEventListener("click", async function () {
    var b=$("notify");
    if (b.disabled) return;
    b.disabled=true;
    notifyState();
    pushReport("Bu cihazda bildirim deneniyor…");
    try { pushReport(await testPush()); }
    finally { b.disabled=false; notifyState(); }
  });

  // Kayıtlı anahtar yoksa (Safari bir hafta açılmayan sitenin hafızasını silebiliyor) sunucunun bıraktığı giriş
  // çerezinden geri alınır; çerez de yoksa ya da /panel yenile ile eskidiyse kod sorulur.
  var RENEWED = "Giriş artık geçerli değil (/panel yenile yazılmış). Telegram'da Jarvis'e /panel yazıp gelen kodu gir.";
  var restoring = false;
  function restore(text) {
    if (restoring) return;
    restoring = true;
    fetch("/panel/session", { cache: "no-store", credentials: "same-origin" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (r) {
        restoring = false;
        if (!r || !r.key) return gate(text);
        key = r.key;
        try { localStorage.setItem(STORE, key); } catch (e) {}
        load(); live();
      })
      .catch(function () { restoring = false; gate(text); });
  }

  var loading = false, refreshQueued = false;
  function load() {
    if (!key) return restore();
    if (loading) return;
    loading = true;
    fetch("/panel/api", { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) {
        if (res.status === 401) { try { localStorage.removeItem(STORE); } catch (e) {} throw new Error("yetki"); }
        if (!res.ok) throw new Error("http " + res.status);
        return res.json();
      })
      .then(function (data) {
        if (stale(data.v)) return;
        clearTimeout(retryTimer);
        retryWait = 2000;
        $("gate").classList.add("hidden");
        var entering = $("app").classList.contains("hidden");
        $("app").classList.remove("hidden");
        render(data);
        if (entering && noticeLink === false && !fitnessLink && !busLink) revealPanel($("home").parentElement);
        online(true);
        if (noticeLink !== false) {
          var bolum = noticeLink;
          noticeLink=false;
          openNotice(bolum);
          try { window.history.replaceState(null, "", "/panel" + location.hash); } catch(e) {}
        }
        if (busLink) {
          var query = "";
          try { query = decodeURIComponent(busLink[1]).slice(0,40); } catch(e) {}
          busLink = null;
          openBus(query);
        }
        if (fitnessLink) {
          openFitness(fitnessLink[1],fitnessLink[2] ? Number(fitnessLink[2]) : -1);
          fitnessLink = null;
        }
        syncChat();
        uyBoot();
      })
      .catch(function (err) {
        if (err.message === "yetki") { key = ""; return restore(RENEWED); }
        online(false);
        $("foot").textContent = "Jarvis'e ulaşılamadı, yeniden deneniyor…";
        if ($("app").classList.contains("hidden")) waiting();
        if (!document.hidden) retryLater();   // gizliyken beklenir; sayfaya dönülünce visibilitychange yükler
      })
      .then(function () {
        loading = false;
        if (refreshQueued) { refreshQueued = false; if (!document.hidden) load(); }
      });
  }

  Array.prototype.forEach.call(document.querySelectorAll(".actions button"), function (b) {
    b.addEventListener("click", function () {
      var toast = $("toast");
      b.disabled = true;
      toast.textContent = "İletiliyor…";
      fetch("/panel/pc", {
        method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({ is: b.getAttribute("data-is"), arg: b.getAttribute("data-arg") || "" }),
      }).then(function (r) { return r.json(); })
        .then(function (r) { toast.textContent = r.text || r.error || "Tamam."; })
        .catch(function () { toast.textContent = "Jarvis'e ulaşılamadı."; })
        .then(function () { b.disabled = !pcOnline; });
    });
  });

  $("refresh").addEventListener("click", load);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { load(); live(); } });
  window.addEventListener("online", function () { retryWait = 2000; load(); live(); });
  try { window.history.replaceState({ v: "chat" }, ""); } catch (e) {}
  // Jarvis'in ortasındaki saat: dakika değişince parçacıklar yeni rakama akar (saniye yayını tuval kendisi çizer)
  function tick() {
    var t = fTime.format(new Date());
    if ($("clock").textContent !== t) { $("clock").textContent = t; core.text(t); }
    core.wake();
  }
  tick();
  setInterval(function () { if (!document.hidden) tick(); }, 1000);
  // Göstergelerdeki kalan süreler dakikada bir güncellenir (veri yeniden istenmez)
  setInterval(function () { if (!document.hidden) { renderDeck(); if (lastData) renderFlow(lastData); } }, 60000);
  setInterval(function () { if (!document.hidden) load(); }, 180000);
  load();
  live();
  notifyState();
})();
</script>
</body>
</html>`;

// Sayfanın sürümü içeriğinden hesaplanır: sayfa değişip yeniden kurulunca değişir. Açık kalmış eski sayfa
// /panel/api'den gelen sürümü kendi sürümüyle karşılaştırır, farklıysa kendini yeniler.
function fnv(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
export const PANEL_VERSION = fnv(PAGE);
export const PANEL_HTML = PAGE.replace("__SURUM__", PANEL_VERSION);
