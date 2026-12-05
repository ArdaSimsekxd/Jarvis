// Jarvis panelinin sayfası. Sayfa veri içermez: verileri adresin # kısmındaki gizli anahtarla /panel/api'den okur.
// Bütün yazılar textContent ile basılır (mail konusu gibi dışarıdan gelen yazılar HTML olarak çalışmaz).
// Tasarım: film HUD'u. Kömür siyahı zemin, tek buz mavisi vurgu, saç teli çizgiler. Ana menünün ortasında büyük,
// hareketli Jarvis çekirdeği ve altında sohbet; aşağıda bölümlerin listesi, her bölüm ayrı bir sayfada açılır.
// Jarvis'in küçük simgesi üst şeritte, sohbet düğmesinde ve her cevabın yanında durur; dinlerken, düşünürken
// ve cevap verirken hepsi birlikte tepki verir. Başlıklar Michroma (Eurostile geleneği), metin IBM Plex.
const PAGE = String.raw`<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#07090b">
<meta name="color-scheme" content="dark">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Jarvis">
<title>Jarvis</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%2307090b'/%3E%3Ccircle cx='32' cy='32' r='20' fill='none' stroke='%23324049' stroke-width='2.5'/%3E%3Cpath d='M32 12a20 20 0 0 1 20 20' fill='none' stroke='%238ecdf0' stroke-width='3' stroke-linecap='round'/%3E%3Ccircle cx='32' cy='32' r='3.5' fill='%23e4ebef'/%3E%3C/svg%3E">
<link rel="apple-touch-icon" href="/panel/icon-180.png">
<link rel="manifest" href="/panel/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@300;400;500;600&family=Michroma&display=swap" rel="stylesheet">
<style>
:root {
  --bg: #07090b; --surface: #0c1013; --surface-2: #121820;
  --line: rgba(170, 205, 225, .12); --line-2: rgba(170, 205, 225, .24);
  --text: #e4ebef; --text-2: #9aa8b1; --text-3: #707e87;
  --ice: #8ecdf0; --ice-dim: rgba(142, 205, 240, .12); --ice-line: rgba(142, 205, 240, .38);
  --amber: #e6ae4c; --red: #ef6b5c; --green: #7fd1a7;
  --sans: "IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
  --mono: "IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  --wide: "Michroma", "Eurostile", "IBM Plex Sans", sans-serif;
  --r: 6px;
  --ease: cubic-bezier(.2, .7, .2, 1);
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
html, body { margin: 0; }
body {
  min-height: 100vh; min-height: 100dvh; color: var(--text); font: 400 16px/1.5 var(--sans); -webkit-font-smoothing: antialiased;
  background: radial-gradient(120% 60% at 50% 18%, #0d141a 0%, var(--bg) 60%) fixed, var(--bg);
  padding: 0 0 calc(40px + env(safe-area-inset-bottom));
}
body[data-view=page] { padding-bottom: calc(168px + env(safe-area-inset-bottom)); }
a { color: var(--ice); text-decoration: none; }
a:hover { text-decoration: underline; text-underline-offset: 3px; }
:focus-visible { outline: 2px solid var(--ice); outline-offset: 2px; }
.wrap { max-width: 1156px; margin: 0 auto; padding-left: max(18px, env(safe-area-inset-left)); padding-right: max(18px, env(safe-area-inset-right)); }
.hidden { display: none !important; }
svg.i { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; flex: 0 0 auto; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes breathe { from { transform: scale(.82); opacity: .75; } to { transform: scale(1.08); opacity: 1; } }
@keyframes rise { from { opacity: 0; transform: translateY(8px); } }

/* ---------- Jarvis'in küçük simgesi: her yerde ---------- */
.jx { width: 26px; height: 26px; flex: 0 0 auto; overflow: visible; }
.jx-r { fill: none; stroke: var(--text-3); stroke-width: 2.4; stroke-dasharray: 1 2.665; }
.jx-a { fill: none; stroke: var(--ice); stroke-width: 2.4; stroke-linecap: round; }
.jx-s { transform-origin: 16px 16px; animation: spin 4.5s linear infinite; }
.jx-c { fill: var(--ice); transform-origin: 16px 16px; animation: breathe 2.8s ease-in-out infinite alternate; }
body.j-think .jx-s { animation-duration: .8s; }
body.j-listen .jx-c { animation-duration: .45s; }

/* ---------- üst şerit ---------- */
.top { position: sticky; top: 0; z-index: 45; background: rgba(7, 9, 11, .9); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--line); }
.topin { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: calc(10px + env(safe-area-inset-top)); padding-bottom: 10px; }
.topl { display: flex; align-items: center; gap: 4px; min-width: 0; }
.back { display: none; min-height: 40px; padding: 0 10px 0 2px; gap: 2px; border-color: transparent; color: var(--ice); font: 500 15px var(--sans); }
.back:hover { border-color: transparent; }
body[data-view=page] .back { display: inline-flex; }
.brand { display: inline-flex; align-items: center; gap: 12px; font: 400 14px var(--wide); letter-spacing: .42em; color: var(--text); }
button.brand { min-height: 40px; padding: 0 6px; border-color: transparent; background: none; }
button.brand:hover { border-color: transparent; }
.stat { display: inline-flex; align-items: center; gap: 7px; font: 500 11px var(--mono); letter-spacing: .12em; text-transform: uppercase; color: var(--text-2); }
.dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--text-3); flex: 0 0 auto; }
.dot.on { background: var(--green); }
.dot.off { background: var(--red); }
.sys { position: relative; }
.sys summary { list-style: none; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 8px 0 12px;
  border: 1px solid var(--line); border-radius: 999px; -webkit-tap-highlight-color: transparent; }
.sys summary::-webkit-details-marker { display: none; }
.sys summary svg.i { width: 16px; height: 16px; color: var(--text-3); transition: transform .2s var(--ease); }
.sys[open] summary { border-color: var(--line-2); }
.sys[open] summary svg.i { transform: rotate(180deg); }
.syspanel { position: absolute; right: 0; top: calc(100% + 8px); z-index: 50; width: 248px; padding: 6px; display: grid; gap: 4px;
  background: var(--surface); border: 1px solid var(--line-2); border-radius: 10px; box-shadow: 0 18px 50px rgba(0, 0, 0, .6); animation: rise .18s var(--ease); }
.sysrow { display: flex; align-items: center; gap: 10px; padding: 9px 10px; font-size: 14px; color: var(--text-2); }
.sysrow + .sysrow { border-top: 1px solid var(--line); }
.syspanel hr { border: 0; border-top: 1px solid var(--line); margin: 2px 0; width: 100%; }
.syspanel button { width: 100%; justify-content: flex-start; text-align: left; border-color: transparent; }
.syspanel button:hover { background: var(--ice-dim); border-color: transparent; }

/* ---------- ana menü: ortada büyük Jarvis ---------- */
.home { text-align: center; padding-top: 18px; }
.date { font: 500 12px var(--mono); letter-spacing: .18em; text-transform: uppercase; color: var(--ice); }
.core { position: relative; width: min(74vw, 340px); aspect-ratio: 1; margin: 12px auto 0; cursor: pointer; -webkit-tap-highlight-color: transparent; border-radius: 50%; }
.core:focus-visible { outline-offset: 6px; }
.halo, .sweep { position: absolute; border-radius: 50%; pointer-events: none; }
.halo { inset: -6%; background: radial-gradient(closest-side, rgba(142, 205, 240, .1) 58%, rgba(142, 205, 240, 0) 100%); animation: halo 4.2s ease-in-out infinite alternate; }
@keyframes halo { from { opacity: .45; transform: scale(.97); } to { opacity: 1; transform: scale(1.02); } }
.sweep { inset: 10%; background: conic-gradient(rgba(142, 205, 240, .03) 0deg, rgba(142, 205, 240, 0) 8deg 280deg, rgba(142, 205, 240, .14) 360deg); animation: spin 7s linear infinite; }
.coresvg { position: relative; display: block; width: 100%; height: 100%; overflow: visible; }
.coresvg circle { fill: none; }
.c-ticks, .c-seg, .c-dots, .c-scan, .c-think, .c-breath, .c-ripple { transform-origin: 200px 200px; }
.c-ticks { animation: spin 180s linear infinite; }
.t-min { stroke: var(--line-2); stroke-width: 7; stroke-dasharray: 1.4 8.4437; }
.t-maj { stroke: var(--text-2); stroke-width: 14; stroke-dasharray: 2.6 95.837; }
.c-line { stroke: var(--line); stroke-width: 1; }
.c-seg { animation: spin 70s linear infinite reverse; }
.seg { stroke: var(--ice); stroke-opacity: .5; stroke-width: 3; stroke-dasharray: 170 22 64 22 36 22 250 22 96 22 150 22 80 27.31; }
.c-dots { animation: spin 110s linear infinite; }
.dots { stroke: var(--text-3); stroke-width: 2.2; stroke-linecap: round; stroke-dasharray: .01 12.818; }
.c-track { stroke: var(--line); stroke-width: 1.2; }
.c-sec { stroke: var(--ice); stroke-width: 2; stroke-dasharray: 841.95; stroke-dashoffset: 841.95; }
.c-scan { animation: spin 9s linear infinite; }
.scan { stroke: var(--ice); stroke-opacity: .85; stroke-width: 1.6; stroke-dasharray: 90 287 40 337; }
.c-think { opacity: 0; animation: spin .9s linear infinite; transition: opacity .3s; }
.think { stroke: var(--ice); stroke-width: 3.5; stroke-linecap: round; stroke-dasharray: 150 604; }
.c-breath { stroke: var(--ice); stroke-opacity: .4; stroke-width: 1; animation: breath 3.6s ease-in-out infinite alternate; }
@keyframes breath { from { transform: scale(1); opacity: .35; } to { transform: scale(1.04); opacity: 1; } }
.c-ripple { stroke: var(--ice); stroke-width: 1.6; opacity: 0; }
.c-disc { fill: url(#discG) !important; stroke: var(--line-2); stroke-width: 1; transition: stroke .3s; }
.cface { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; pointer-events: none; }
.cname { font: 400 13px var(--wide); letter-spacing: .42em; margin-right: -.42em; color: var(--text); }
.core .clock { margin: 10px 0 9px; font: 300 clamp(30px, 9vw, 40px)/1 var(--mono); letter-spacing: .02em; color: var(--text); }
.cstate { font: 400 9px var(--wide); letter-spacing: .26em; margin-right: -.26em; color: var(--ice); }
/* Jarvis'in hâlleri: dinliyor (mikrofon), düşünüyor (cevap bekleniyor), yanıtladı */
body.j-think .c-think { opacity: 1; }
body.j-think .halo, body.j-listen .halo { animation-duration: .9s; }
body.j-listen .c-ripple { animation: ripple 1.8s ease-out infinite; }
body.j-listen .c-ripple.r2 { animation-delay: .9s; }
@keyframes ripple { from { transform: scale(1); opacity: .8; } to { transform: scale(1.5); opacity: 0; } }
body.j-speak .c-disc { stroke: var(--ice); }
body.j-speak .c-breath { animation-duration: .6s; }
body.j-off .cstate { color: var(--red); }
body.j-off .c-scan, body.j-off .sweep { opacity: .3; }
.home h1 { margin: 16px 0 8px; font: 300 clamp(26px, 6.6vw, 42px)/1.15 var(--sans); letter-spacing: -.012em; color: var(--text); }
.home p { margin: 0 auto; max-width: 46ch; font-size: 15px; color: var(--text-2); }

/* ---------- ana menüdeki bölüm listesi ---------- */
.menu { max-width: 760px; margin: 44px auto 0; }
.menuhead { display: flex; align-items: center; gap: 14px; margin-bottom: 6px; font: 400 10.5px var(--wide); letter-spacing: .3em; color: var(--text-3); }
.menuhead::after { content: ""; flex: 1 1 auto; height: 1px; background: var(--line); }
.items { display: grid; }
button.item { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto 16px; align-items: center; gap: 14px; width: 100%; min-height: 72px;
  padding: 12px 4px; text-align: left; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; background: none; }
button.item:hover { background: rgba(142, 205, 240, .04); }
button.item:active { background: var(--ice-dim); }
.iic { width: 44px; height: 44px; display: grid; place-items: center; border: 1px solid var(--line-2); border-radius: 12px; color: var(--ice); }
.it { min-width: 0; }
.it b { display: block; font: 500 16px/1.3 var(--sans); color: var(--text); }
.is { display: block; margin-top: 3px; font: 400 13.5px/1.4 var(--sans); color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ic { font: 500 13px var(--mono); letter-spacing: .04em; color: var(--text-2); white-space: nowrap; }
.ic.alert { color: var(--red); } .ic.warn { color: var(--amber); } .ic.ok { color: var(--green); } .ic.now { color: var(--ice); }
.chev { width: 16px !important; height: 16px !important; color: var(--text-3); }

/* ---------- bölüm sayfaları ---------- */
body[data-view=home] .pages, body[data-view=page] .home, body[data-view=page] .menu { display: none; }
.pages { max-width: 820px; margin: 0 auto; padding-top: 22px; }
.panel { display: none; position: relative; min-width: 0; padding-top: 16px; border-top: 1px solid var(--line); }
.panel.active { display: block; animation: rise .25s var(--ease); }
.panel::before { content: ""; position: absolute; top: -1px; left: 0; width: 28px; height: 1px; background: var(--ice); }
.panel h2 { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 0 22px; min-height: 36px;
  font: 400 14px var(--wide); letter-spacing: .26em; color: var(--text); }
.count { display: inline-flex; align-items: center; gap: 10px; white-space: nowrap; font: 500 11px var(--mono); letter-spacing: .08em; color: var(--text-3); }
.list { list-style: none; margin: 0; padding: 0; }
.row { display: grid; grid-template-columns: 86px minmax(0, 1fr); gap: 14px; align-items: baseline; padding: 12px 0; border-bottom: 1px solid var(--line); }
.row:first-child { padding-top: 0; }
.row:last-child { border-bottom: 0; padding-bottom: 0; }
.when { font: 500 12px/1.6 var(--mono); letter-spacing: .04em; text-transform: uppercase; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.what { min-width: 0; overflow-wrap: anywhere; }
.sub { display: block; margin-top: 3px; font-size: 13.5px; line-height: 1.45; color: var(--text-2); }
.kind { display: block; margin-bottom: 2px; font: 500 10px var(--mono); letter-spacing: .16em; color: var(--text-3); }
.row.past { opacity: .4; }
.row.now .when { color: var(--ice); }
.row.now .what { color: var(--text); }
.row.late .when { color: var(--red); }
.tag { display: inline-block; margin-left: 8px; padding: 0 6px; border: 1px solid currentColor; border-radius: 3px; font: 500 10px/1.6 var(--mono); letter-spacing: .1em; vertical-align: 2px; }
.late { color: var(--red); }
.soon { color: var(--amber); }
.empty { padding: 2px 0; font-size: 14.5px; color: var(--text-3); }
.subhead { margin: 20px 0 10px; font: 500 10.5px var(--mono); letter-spacing: .18em; text-transform: uppercase; color: var(--text-3); }
.toast { min-height: 20px; margin-top: 10px; font-size: 14px; color: var(--text-2); }
.toast:empty { min-height: 0; margin: 0; }

/* ---------- düğmeler ve kutular ---------- */
button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 40px; padding: 0 14px; cursor: pointer;
  font: 500 14px/1.2 var(--sans); color: var(--text); background: transparent; border: 1px solid var(--line-2); border-radius: var(--r);
  transition: border-color .15s var(--ease), background-color .15s var(--ease), color .15s var(--ease); touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
button:hover { border-color: var(--ice-line); }
button:active { background: var(--ice-dim); }
button:disabled { opacity: .4; cursor: default; }
button.primary { background: var(--ice); border-color: var(--ice); color: #061017; font-weight: 600; }
button.primary:hover { background: #a6d9f5; }
.mini { min-height: 30px; padding: 0 10px; font: 500 11px/1 var(--mono); letter-spacing: .1em; text-transform: uppercase; color: var(--ice); border-color: var(--ice-line); white-space: nowrap; flex: 0 0 auto; }
.mini.warn { color: var(--red); border-color: var(--red); }
.mini.wide { display: flex; width: 100%; margin-top: 16px; min-height: 40px; }
@media (pointer: coarse) { .mini { min-height: 36px; } }
input[type=text], input[type=date] { min-width: 0; min-height: 44px; padding: 0 12px; font: 400 16px var(--sans); color: var(--text);
  background: var(--surface); border: 1px solid var(--line-2); border-radius: var(--r); outline: none; color-scheme: dark;
  transition: border-color .15s var(--ease), box-shadow .15s var(--ease); }
input::placeholder { color: var(--text-3); }
input[type=text]:focus, input[type=date]:focus { border-color: var(--ice); box-shadow: 0 0 0 3px rgba(142, 205, 240, .14); }

/* ---------- Aklımda, hatırlatmalar, mailler ---------- */
.akform { display: flex; gap: 8px; margin-bottom: 14px; }
.akform input { flex: 1 1 auto; }
.ak { display: flex; align-items: center; gap: 14px; padding: 9px 0; border-bottom: 1px solid var(--line); }
.ak:last-child { border-bottom: 0; }
.ak .tick { position: relative; flex: 0 0 auto; width: 24px; height: 24px; min-height: 24px; padding: 0; border-radius: 50%; font-size: 13px; color: transparent; }
.ak .tick::after { content: ""; position: absolute; inset: -10px; }
.ak .tick:hover { color: var(--ice); }
.ak.done .tick { background: var(--ice); border-color: var(--ice); color: #061017; }
.ak .txt { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.ak.done .txt { text-decoration: line-through; color: var(--text-3); }
.ak .age { flex: 0 0 auto; font: 500 11px var(--mono); letter-spacing: .06em; text-transform: uppercase; color: var(--text-3); }
.rem { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.datebox { margin-bottom: 20px; padding-bottom: 16px; border-bottom: 1px dashed var(--line-2); }
.datebox .subhead { margin-top: 0; }
.mail b { display: block; font-weight: 500; }
.mailpre { margin-top: 6px; font-size: 14px; color: var(--text-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mail .mini { margin-top: 10px; }
.mailtext { margin-top: 10px; padding: 12px 14px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; line-height: 1.65;
  background: var(--surface); border-left: 1px solid var(--ice); max-height: 60vh; overflow-y: auto; }
#menu li { padding: 9px 0; border-bottom: 1px solid var(--line); }
#menu li:first-child { padding-top: 0; }
#menu li:last-child { border-bottom: 0; }

/* ---------- bilgisayar ---------- */
.pcbox { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
.actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.actions button { min-height: 48px; }

/* ---------- anı defteri kartı ---------- */
.anibox { display: flex; gap: 18px; align-items: center; margin-bottom: 16px; }
.anithumb { flex: 0 0 auto; width: 62px; height: 74px; padding: 4px 4px 12px; background: #ece6d8; transform: rotate(-3deg);
  box-shadow: 0 8px 20px rgba(0, 0, 0, .55); display: grid; place-items: center; font: 700 26px "Caveat", cursive; color: #9a8a74; }
.anithumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.anitext { min-width: 0; }
.anibtns { display: flex; gap: 8px; flex-wrap: wrap; }
.anibtns button { flex: 1 1 auto; }
.aniform { display: grid; gap: 10px; margin-top: 14px; }
.aniform img { max-width: 100%; max-height: 220px; justify-self: center; border: 5px solid #ece6d8; box-shadow: 0 8px 20px rgba(0, 0, 0, .55); }
.anirow { display: flex; gap: 8px; flex-wrap: wrap; }
.anirow input { flex: 1 1 140px; }
.aniwarn { color: var(--amber); font-size: 14px; }
.aniwarn:empty { display: none; }

footer { margin-top: 40px; text-align: center; font: 500 11px var(--mono); letter-spacing: .1em; text-transform: uppercase; color: var(--text-3); }

/* ---------- sohbet: ana menüde Jarvis'in altında, bölüm sayfalarında ekranın altında ---------- */
.dock { position: fixed; left: 0; right: 0; bottom: var(--kb, 0px); z-index: 40; pointer-events: none;
  padding: 22px max(12px, env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  background: linear-gradient(to top, var(--bg) 55%, rgba(7, 9, 11, 0)); }
.dockin { max-width: 760px; margin: 0 auto; pointer-events: auto; overflow: hidden; background: var(--surface); border: 1px solid var(--line-2);
  border-radius: 14px; box-shadow: 0 -12px 44px rgba(0, 0, 0, .5); transition: border-color .15s var(--ease); }
.dockin:focus-within { border-color: var(--ice-line); }
.convo { display: none; border-bottom: 1px solid var(--line); }
.dock.open .convo { display: block; animation: rise .22s var(--ease); }
body[data-view=home] .dock { position: relative; left: auto; right: auto; bottom: auto; z-index: 1; margin-top: 26px; padding: 0; background: none; }
body[data-view=home] .dockin { box-shadow: none; }
body[data-view=home] .convo { display: block; animation: none; }
body[data-view=home] #convoToggle { display: none; }
.quick { display: flex; gap: 6px; }
.chatlog { display: flex; flex-direction: column; gap: 10px; max-height: min(50vh, 460px); max-height: min(calc(var(--vvh, 100vh) * .45), 460px);
  overflow-y: auto; overscroll-behavior: contain; padding: 14px; text-align: left; }
body[data-view=home] .chatlog { max-height: min(40vh, 380px); }
.dockbar { display: flex; gap: 6px; padding: 8px 8px 0; overflow-x: auto; scrollbar-width: none; }
.dockbar::-webkit-scrollbar { display: none; }
.chip { position: relative; flex: 0 0 auto; min-height: 34px; padding: 0 12px 0 10px; gap: 7px; border-radius: 999px; white-space: nowrap;
  font: 500 13.5px/1 var(--sans); color: var(--text-2); }
.chip:hover { color: var(--text); }
.chip svg.i { width: 16px; height: 16px; }
.chip .jx { width: 18px; height: 18px; }
.chip .caret { width: 14px; height: 14px; margin-left: -2px; color: var(--text-3); transition: transform .2s var(--ease); }
.dock.open #convoToggle { color: var(--ice); border-color: var(--ice-line); background: var(--ice-dim); }
.dock.open #convoToggle .caret { color: var(--ice); transform: rotate(180deg); }
#convoToggle.unread::after { content: ""; position: absolute; top: -2px; right: -2px; width: 10px; height: 10px; border-radius: 50%;
  background: var(--ice); border: 2px solid var(--surface); }
@media (pointer: coarse) { .chip { min-height: 38px; } }
.msg { max-width: 86%; padding: 9px 12px; border-radius: 12px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; line-height: 1.5; }
.msg.me { align-self: flex-end; background: var(--ice-dim); border: 1px solid rgba(142, 205, 240, .24); border-bottom-right-radius: 4px; }
.msg.bot { position: relative; align-self: flex-start; max-width: calc(86% - 32px); margin-left: 32px; background: var(--surface-2); border: 1px solid var(--line); border-bottom-left-radius: 4px; }
/* Jarvis'in her cevabının yanında küçük simgesi; beklerken döner */
.msg.bot::before { content: ""; position: absolute; left: -32px; top: 4px; width: 22px; height: 22px;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='14' fill='none' stroke='%23707e87' stroke-width='2.4' stroke-dasharray='1 2.665'/%3E%3Cpath d='M16 4a12 12 0 0 1 12 12' fill='none' stroke='%238ecdf0' stroke-width='2.4' stroke-linecap='round'/%3E%3Ccircle cx='16' cy='16' r='4.2' fill='%238ecdf0'/%3E%3C/svg%3E") center / contain no-repeat; }
.msg.bot.wait::before { animation: spin 1s linear infinite; }
.msg.wait { color: var(--text-3); }
.msg code { font: 13px var(--mono); color: var(--ice); }
#micState { margin: 0; padding: 8px 14px 0; font-size: 13px; text-align: left; }
#micState:empty { display: none; }
.chatform { display: flex; align-items: center; gap: 4px; padding: 6px; }
.chatform input[type=text] { flex: 1 1 auto; border: 0; background: transparent; padding: 0 10px; }
.chatform input[type=text]:focus { box-shadow: none; }
.ico { width: 44px; min-height: 44px; padding: 0; border-color: transparent; color: var(--text-2); }
.ico:hover { color: var(--text); border-color: var(--line-2); }
.ico.primary { color: #061017; border-color: var(--ice); }
.ico.primary:hover { color: #061017; }
.mic { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.mic.rec { color: var(--red); border-color: var(--red); background: rgba(239, 107, 92, .12); animation: rec 1.1s ease-in-out infinite; }
body.talking .mic:not(.rec) { color: var(--ice); border-color: var(--ice); background: var(--ice-dim); }
@keyframes rec { 50% { border-color: rgba(239, 107, 92, .25); } }

/* ---------- giriş ve "bulundu" ---------- */
.gate { min-height: 82vh; min-height: 82dvh; max-width: 456px; margin: 0 auto; display: grid; align-content: center; justify-items: center; gap: 8px; text-align: center; }
.gate .brand { margin-bottom: 28px; }
.gate h1 { margin: 0; font: 400 12px var(--wide); letter-spacing: .3em; color: var(--text-2); }
.gate p { margin: 6px 0 0; color: var(--text-2); }
.gate form { display: flex; gap: 8px; width: 100%; margin-top: 18px; }
.gate input { flex: 1 1 auto; text-align: center; font: 500 18px var(--mono); letter-spacing: .2em; text-transform: uppercase; }
/* Bağlanırken: giriş kayıtlı, kod kutusu gizli */
.gate .wait-only { display: none; }
.gate.wait .wait-only { display: block; }
.gate.wait .login-only { display: none; }
.gate #gateRetry { margin-top: 18px; }
.found { position: fixed; inset: 0; z-index: 90; display: grid; place-content: center; gap: 12px; padding: 24px; text-align: center; background: rgba(7, 9, 11, .95); }
.found b { font: 400 20px var(--wide); letter-spacing: .32em; color: var(--ice); }
.found span { color: var(--text-2); }

/* ---------- Anı defteri: sayfaları çevrilen kâğıt defter ---------- */
.bookwrap { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
  padding: calc(10px + env(safe-area-inset-top)) 12px calc(12px + env(safe-area-inset-bottom)); overflow: hidden;
  background: radial-gradient(900px 700px at 50% 45%, #121a20, var(--bg) 70%); }
.bookwrap.show { animation: bookin .35s var(--ease); }
@keyframes bookin { from { opacity: 0; transform: scale(.97); } }
.booktop, .bookbar { width: min(100%, 520px); display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.booktop { font: 400 11px var(--wide); letter-spacing: .2em; color: var(--text-2); }
.bookbar input { flex: 1 1 auto; accent-color: #8ecdf0; }
.bookbar .mini { min-width: 44px; min-height: 40px; font-size: 18px; }
.bookhint { font: 500 11px var(--mono); letter-spacing: .12em; text-transform: uppercase; color: var(--text-3); }
.stage { touch-action: none; -webkit-user-select: none; user-select: none; padding-left: 6px; }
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
.polaroid::before { left: -14px; transform: rotate(-32deg); background: rgba(142, 205, 240, .42); }
.polaroid::after { right: -14px; transform: rotate(30deg); background: rgba(230, 174, 76, .42); }
.pcap { position: relative; max-height: 3.4em; overflow: hidden; overflow-wrap: anywhere; font: 500 25px/1.12 "Caveat", cursive; text-align: center; color: #2f2620; }
.pnum { position: absolute; bottom: 10px; right: 16px; font: 500 18px "Caveat", cursive; color: #9a8570; }
.pdel { position: absolute; top: 8px; right: 8px; z-index: 2; background: rgba(255, 255, 255, .55); color: #8a5a4a; border-color: rgba(138, 90, 74, .35); }
.pdel.warn { background: #fff; color: #c0392b; border-color: #c0392b; }
.pend { justify-content: center; gap: 14px; text-align: center; }
.pend .big2 { position: relative; font: 700 34px/1.1 "Caveat", cursive; color: #4b3a2e; }
.pend button { position: relative; color: #2b5d74; border-color: rgba(43, 93, 116, .45); background: rgba(255, 255, 255, .55); }
.cover { background: radial-gradient(120% 90% at 30% 20%, #1b242b, #0a0e11 70%); color: var(--ice); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; text-align: center; }
.cover::before { content: ""; position: absolute; inset: 14px 14px 14px 22px; border: 1px solid rgba(142, 205, 240, .28); border-radius: 3px; pointer-events: none; }
.cover::after { background: linear-gradient(to right, rgba(0, 0, 0, .45), rgba(0, 0, 0, 0) 9%) !important; opacity: 1 !important; }
.cover .crest { width: 84px; height: 84px; border-radius: 50%; border: 1px solid var(--ice-line); display: grid; place-items: center; font: 400 28px var(--wide); color: var(--text); }
.cover h3 { margin: 0; font: 400 17px var(--wide); letter-spacing: .32em; color: var(--text); }
.cover p { margin: 0; font: 500 26px "Caveat", cursive; color: #cfe6f2; }
.cover .meta { font: 500 11px var(--mono); letter-spacing: .16em; text-transform: uppercase; color: var(--text-3); }
.pback { justify-content: center; }
.pback .mark { position: relative; font: 400 56px var(--wide); letter-spacing: 0; color: rgba(75, 58, 46, .08); }

@media (min-width: 960px) {
  .wrap { padding-left: 32px; padding-right: 32px; }
  .home { padding-top: 30px; }
  .core { width: 380px; }
  .menu { max-width: none; }
  .items { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  button.item { border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; min-height: 86px; }
  button.item:hover { border-color: var(--ice-line); }
  .pages { padding-top: 34px; }
}
@media (max-width: 420px) {
  .row { grid-template-columns: 74px minmax(0, 1fr); gap: 12px; }
  .stat .lbl { display: none; }
  body[data-view=page] .brand .bt { display: none; }
}
/* "Hareketi azalt" açıkken (Windows'ta animasyonlar kapalıyken de böyle görünür) geçişler ve açılma efektleri durur;
   Jarvis'in kendi yavaş dönüşleri kullanıcı isteğiyle sürer. */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: .01ms !important; }
  .panel.active, .dock.open .convo, .syspanel, .bookwrap.show, .mic.rec { animation: none !important; }
}
</style>
</head>
<body data-view="home">
<div id="gate" class="wrap gate hidden">
  <div class="brand"><svg class="jx" viewBox="0 0 32 32" aria-hidden="true"><circle class="jx-r" cx="16" cy="16" r="14"/><g class="jx-s"><path class="jx-a" d="M16 4a12 12 0 0 1 12 12"/></g><circle class="jx-c" cx="16" cy="16" r="4.2"/></svg>JARVIS</div>
  <h1 class="login-only">GİRİŞ</h1>
  <h1 class="wait-only">BAĞLANIYOR</h1>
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
    <div class="wrap topin">
      <div class="topl">
        <button type="button" class="back" id="back" aria-label="Ana menüye dön"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Menü</button>
        <button type="button" class="brand" id="brandBtn" aria-label="Jarvis ana menü"><svg class="jx" viewBox="0 0 32 32" aria-hidden="true"><circle class="jx-r" cx="16" cy="16" r="14"/><g class="jx-s"><path class="jx-a" d="M16 4a12 12 0 0 1 12 12"/></g><circle class="jx-c" cx="16" cy="16" r="4.2"/></svg><span class="bt">JARVIS</span></button>
      </div>
      <details class="sys" id="sys">
        <summary aria-label="Sistem durumu ve ayarlar"><span class="stat"><span class="dot" id="dotLive"></span><span class="lbl">Canlı</span></span><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>
        <div class="syspanel">
          <div class="sysrow"><span class="dot" id="dotCanvas"></span>Canvas</div>
          <div class="sysrow"><span class="dot" id="dotPc"></span>Bilgisayar</div>
          <hr>
          <button type="button" id="notify">Bildirimler</button>
          <button type="button" id="voiceReply" class="keep">Sesli cevap: açık</button>
          <button type="button" id="voicePick" class="keep" title="Türkçe sesler arasında geçer">Ses: otomatik</button>
          <button type="button" id="findPhone">Telefonumu bul</button>
          <button type="button" id="refresh">Yenile</button>
        </div>
      </details>
    </div>
  </header>

  <div class="wrap">
    <section class="home" id="home">
      <div class="date" id="date"></div>
      <div class="core" id="core" role="button" tabindex="0" aria-label="Jarvis'le sesli konuş">
        <div class="halo"></div>
        <div class="sweep"></div>
        <svg class="coresvg" viewBox="0 0 400 400" aria-hidden="true">
          <defs><radialGradient id="discG" cx="50%" cy="42%" r="60%"><stop offset="0" stop-color="#111b22"/><stop offset="1" stop-color="#07090b"/></radialGradient></defs>
          <g class="c-ticks"><circle class="t-min" cx="200" cy="200" r="188"/><circle class="t-maj" cx="200" cy="200" r="188"/></g>
          <circle class="c-line" cx="200" cy="200" r="172"/>
          <g class="c-seg"><circle class="seg" cx="200" cy="200" r="160"/></g>
          <g class="c-dots"><circle class="dots" cx="200" cy="200" r="147"/></g>
          <circle class="c-track" cx="200" cy="200" r="134"/>
          <circle class="c-sec" id="secArc" cx="200" cy="200" r="134" transform="rotate(-90 200 200)"/>
          <g class="c-scan"><circle class="scan" cx="200" cy="200" r="120"/></g>
          <g class="c-think"><circle class="think" cx="200" cy="200" r="120"/></g>
          <circle class="c-ripple" cx="200" cy="200" r="104"/>
          <circle class="c-ripple r2" cx="200" cy="200" r="104"/>
          <circle class="c-breath" cx="200" cy="200" r="104"/>
          <circle class="c-disc" cx="200" cy="200" r="98"/>
        </svg>
        <div class="cface"><div class="cname">JARVIS</div><div class="clock" id="clock">--:--</div><div class="cstate" id="coreState">HAZIR</div></div>
      </div>
      <h1 id="greet">Sistemler hazırlanıyor</h1>
      <p id="summary">Veriler yükleniyor…</p>
    </section>

    <div class="dock" id="dock">
      <div class="dockin">
        <div class="convo" id="convo">
          <div class="chatlog" id="chatlog" aria-live="polite"></div>
        </div>
        <div class="toast" id="micState" aria-live="polite"></div>
        <div class="dockbar">
          <button type="button" class="chip" id="convoToggle" aria-expanded="false" aria-controls="convo" title="Konuşma geçmişini aç ya da kapat"><svg class="jx" viewBox="0 0 32 32" aria-hidden="true"><circle class="jx-r" cx="16" cy="16" r="14"/><g class="jx-s"><path class="jx-a" d="M16 4a12 12 0 0 1 12 12"/></g><circle class="jx-c" cx="16" cy="16" r="4.2"/></svg>Sohbet<svg class="i caret" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button>
          <button type="button" class="chip" id="bus" title="Yakınımdaki durağa gelen otobüsler (konumunu bir kez kullanır)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14"/><path d="M8 18v3"/><path d="M16 18v3"/><path d="M8.5 14.5h.01"/><path d="M15.5 14.5h.01"/></svg>Otobüs</button>
          <button type="button" class="chip" id="tram" title="Yakınımdaki tramvay durağı (konumunu bir kez kullanır)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8"/><path d="M12 2v4"/><rect x="6" y="6" width="12" height="12" rx="3"/><path d="M6 12h12"/><path d="M9 18l-2 3"/><path d="M15 18l2 3"/></svg>Tramvay</button>
        </div>
        <form class="chatform" id="chatForm" autocomplete="off">
          <input type="text" id="chatInput" placeholder="Jarvis'e yaz…" maxlength="1000" aria-label="Jarvis'e mesaj" enterkeyhint="send">
          <button type="button" id="mic" class="ico mic" aria-label="Basılı tut ve konuş" title="Basılı tut ve konuş (ya da dokun, konuş, yeniden dokun)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M18.5 11a6.5 6.5 0 0 1-13 0"/><path d="M12 17.5V21"/></svg></button>
          <button type="submit" class="ico primary" aria-label="Gönder"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5"/><path d="M5.5 11.5L12 5l6.5 6.5"/></svg></button>
        </form>
      </div>
    </div>

    <nav class="menu" id="menuList" aria-label="Bölümler">
      <div class="menuhead">BÖLÜMLER</div>
      <div class="items">
        <button type="button" class="item" data-go="s-bugun"><span class="iic"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M8 3v4"/><path d="M16 3v4"/></svg></span><span class="it"><b>Bugün</b><span class="is" id="mBugun">Dersler</span></span><span class="ic" id="nBugun"></span><svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
        <button type="button" class="item" data-go="s-odev"><span class="iic"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 14l2 2 4-4"/></svg></span><span class="it"><b>Ödevler</b><span class="is" id="mOdev">Canvas ödevleri</span></span><span class="ic" id="nOdev"></span><svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
        <button type="button" class="item" data-go="s-yakin"><span class="iic"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/></svg></span><span class="it"><b>Yaklaşanlar</b><span class="is" id="mYakin">Tarihler ve randevular</span></span><span class="ic" id="nYakin"></span><svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
        <button type="button" class="item" data-go="s-hatir"><span class="iic"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg></span><span class="it"><b>Hatırlatmalar</b><span class="is" id="mHatir">Bekleyen hatırlatmalar</span></span><span class="ic" id="nHatir"></span><svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
        <button type="button" class="item" data-go="s-mail"><span class="iic"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg></span><span class="it"><b>Son mailler</b><span class="is" id="mMail">Okul maili ve duyurular</span></span><span class="ic" id="nMail"></span><svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
        <button type="button" class="item" data-go="s-akl"><span class="iic"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h10"/><path d="M10 12h10"/><path d="M10 18h10"/><path d="M4 6l1.2 1.2L7 5"/><path d="M4 12l1.2 1.2L7 11"/><path d="M4 18l1.2 1.2L7 17"/></svg></span><span class="it"><b>Aklımda</b><span class="is" id="mAkl">Saati olmayan yapılacaklar</span></span><span class="ic" id="nAkl"></span><svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
        <button type="button" class="item" data-go="s-yemek"><span class="iic"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v18"/><path d="M4 3v5a3 3 0 0 0 6 0V3"/><path d="M17 21V3c-2.2 0-3.5 2.6-3.5 6.5S15 14 17 14"/></svg></span><span class="it"><b>Yemekhane</b><span class="is" id="mYemek">Günün menüsü</span></span><span class="ic" id="nYemek"></span><svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
        <button type="button" class="item" data-go="s-pc"><span class="iic"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8"/><path d="M12 16v4"/></svg></span><span class="it"><b>Bilgisayar</b><span class="is" id="mPc">Kilitle, uyut, ses</span></span><span class="ic" id="nPc"></span><svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
        <button type="button" class="item" data-go="s-ani"><span class="iic"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/></svg></span><span class="it"><b>Anı defteri</b><span class="is" id="mAni">Her güne bir fotoğraf</span></span><span class="ic" id="nAni"></span><svg class="i chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
      </div>
    </nav>

    <main class="pages" id="pages">
      <section class="panel" id="s-bugun"><h2>BUGÜN <span class="count" id="cLessons"></span></h2><div id="lessons"></div></section>
      <section class="panel" id="s-odev"><h2>ÖDEVLER <span class="count" id="cHomework"></span></h2><div id="homework"></div></section>
      <section class="panel" id="s-yakin"><h2>YAKLAŞANLAR <span class="count" id="cUpcoming"></span></h2><div id="upcoming"></div></section>
      <section class="panel" id="s-hatir"><h2>HATIRLATMALAR <span class="count"><span id="cReminders"></span><button type="button" class="mini" id="addReminder">+ Ekle</button></span></h2><div id="reminders"></div></section>
      <section class="panel" id="s-mail"><h2>SON MAİLLER <span class="count" id="cMails"></span></h2><div id="mails"></div></section>
      <section class="panel" id="s-akl"><h2>AKLIMDA <span class="count" id="cAklimda"></span></h2>
        <form class="akform" id="akForm" autocomplete="off">
          <input type="text" id="akInput" placeholder="Aklında kalsın: süt al, kitabı iade et…" maxlength="300" aria-label="Aklımda listesine ekle">
          <button type="submit">Ekle</button>
        </form>
        <div class="toast" id="akState" aria-live="polite"></div>
        <div id="aklimda"></div>
      </section>
      <section class="panel" id="s-yemek"><h2>YEMEKHANE</h2><div id="menu"></div></section>
      <section class="panel" id="s-pc"><h2>BİLGİSAYAR</h2>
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
      <section class="panel" id="s-ani"><h2>ANI DEFTERİ <span class="count" id="cAni"></span></h2>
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
    </main>
    <footer id="foot"></footer>
  </div>
</div>
<div class="bookwrap hidden" id="book" role="dialog" aria-modal="true" aria-label="Anı defteri">
  <div class="booktop"><span id="bookPos">ANI DEFTERİ</span><span class="quick"><button type="button" class="mini" id="bookSound" aria-label="Sayfa sesi">Ses açık</button><button type="button" class="mini" id="bookClose">Kapat</button></span></div>
  <div class="stage" id="stage"><div class="book" id="bookPages"></div></div>
  <div class="bookbar"><button type="button" class="mini" id="bookPrev" aria-label="Önceki sayfa">‹</button><input type="range" id="bookRange" min="0" max="0" value="0" aria-label="Sayfaya git"><button type="button" class="mini" id="bookNext" aria-label="Sonraki sayfa">›</button></div>
  <div class="bookhint">Sayfayı parmağınla çevir ya da kenarına dokun</div>
</div>
<div class="found hidden" id="found" role="status"><b>BULUNDU</b><span>Bildirimler durdu.</span></div>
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
  var fSec = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, second: "2-digit" });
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
  function ago(ms) {
    var m = Math.round((Date.now() - ms) / 6e4);
    if (m < 60) return m + " dk önce";
    if (m < 1440) return Math.floor(m / 60) + " sa önce";
    return dayLabel(ms);
  }
  function empty(box, text) { box.textContent = ""; box.appendChild(el("div", "empty", text)); }
  function row(when, title, sub, cls) {
    var li = el("li", "row" + (cls ? " " + cls : ""));
    li.appendChild(el("span", "when", when));
    var w = el("span", "what");
    if (title instanceof Node) w.appendChild(title); else w.appendChild(document.createTextNode(title));
    if (sub) w.appendChild(el("span", "sub", sub));
    li.appendChild(w);
    return li;
  }

  var SEC_LEN = 841.95;   // saniye yayının çevresi (2π·134)
  function tick() {
    var d = new Date(), s = Number(fSec.format(d)) || 0;
    $("clock").textContent = fTime.format(d);
    $("secArc").style.strokeDashoffset = String(SEC_LEN * (1 - s / 60));   // Jarvis'in çevresindeki saniye yayı
    $("date").textContent = fDate.format(d);
  }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  // Ana menüdeki bölüm listesi: her satırda kısa bir özet ve sayı
  function setItem(k, text, count, tone) {
    $("m" + k).textContent = text;
    var n = $("n" + k);
    n.textContent = count || "";
    n.className = "ic" + (tone ? " " + tone : "");
  }
  function summarize(data) {
    var now = Date.now(), L = data.lessons || {}, today = L.today || [];
    var cur = today.filter(function (x) { return x.startMs <= now && now < x.endMs; })[0];
    var nxt = today.filter(function (x) { return x.startMs > now; })[0];
    var rest = today.filter(function (x) { return x.endMs > now; }).length;
    var tomorrow = L.next && L.next.lessons && L.next.lessons[0];
    setItem("Bugun",
      cur ? "Şu an " + cur.code + (cur.room ? " · " + cur.room : "") + " · " + cur.end + "'e kadar"
        : nxt ? "Sıradaki " + nxt.code + " · " + nxt.start + (nxt.room ? " · " + nxt.room : "")
        : tomorrow ? "Bugün ders kalmadı · " + L.next.label + " " + tomorrow.start + " " + tomorrow.code
        : "Bugün ders yok",
      today.length ? rest + "/" + today.length : "", cur ? "now" : "");

    var hw = data.homework || [];
    var late = hw.filter(function (h) { return h.overdue; }).length;
    var soon = hw.filter(function (h) { return !h.overdue && h.due - now < 864e5; }).length;
    var first = hw.filter(function (h) { return !h.overdue; })[0];
    setItem("Odev",
      !data.canvas && !hw.length ? "Canvas'a şu an ulaşılamadı"
        : !hw.length ? "Bekleyen ödev yok"
        : (late ? late + " gecikmiş · " : "") + (first ? first.name + " · " + dayLabel(first.due) : "teslim edilmeyi bekliyor"),
      hw.length ? pad2(hw.length) : "", late ? "alert" : soon ? "warn" : "");

    var up = data.upcoming || [];
    setItem("Yakin", up.length ? dayLabel(up[0].at) + " · " + up[0].text : "Yaklaşan bir şey yok", up.length ? pad2(up.length) : "");

    var rs = data.reminders || [], dates = (data.dates || []).length;
    setItem("Hatir",
      (rs.length ? "Sıradaki: " + rs[0].text + " · " + dayLabel(rs[0].at) + " " + fTime.format(new Date(rs[0].at)) : "Bekleyen hatırlatma yok")
        + (dates ? " · maillerde " + dates + " tarih" : ""),
      rs.length ? pad2(rs.length) : "");

    var ms = data.mails || [];
    setItem("Mail", ms.length ? (ms[0].subject || "(konu yok)") + " · " + (ms[0].at ? ago(ms[0].at) : ms[0].from) : "Mail bilgisi yok", ms.length ? pad2(ms.length) : "");

    var ak = data.aklimda || [];
    setItem("Akl", ak.length ? ak.slice(0, 3).map(function (x) { return x.text; }).join(" · ") : "Liste boş", ak.length ? pad2(ak.length) : "");

    var menu = data.menu || [];
    setItem("Yemek", menu.length ? menu.slice(0, 3).join(" · ") : "Bugün için menü bilgisi yok");

    var s = data.ani || {};
    setItem("Ani", (s.today ? "Bugünün sayfası hazır" : "Bugün henüz fotoğraf yok") + (s.streak >= 2 ? " · " + s.streak + " gün üst üste" : ""),
      s.count ? s.count + " sayfa" : "");
  }

  function renderLessons(data) {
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
    $("cHomework").textContent = data.homework.length + " ödev";
  }

  function renderUpcoming(data) {
    var box = $("upcoming"), ul = el("ul", "list"), kinds = { tarih: "TARİH", hatirlatma: "HATIRLATMA", fitness: "FİTNESS" };
    box.textContent = "";
    $("cUpcoming").textContent = "";
    if (!data.upcoming.length) return empty(box, "Yaklaşan bir tarih, hatırlatma ya da randevu yok.");
    data.upcoming.forEach(function (u) {
      var t = el("span");
      if (kinds[u.kind]) t.appendChild(el("span", "kind", kinds[u.kind]));
      t.appendChild(document.createTextNode(u.text));
      ul.appendChild(row(dayLabel(u.at), t, u.allDay ? "" : fTime.format(new Date(u.at)) + " · " + left(u.at)));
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
      document.body.style.overflow = "hidden";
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
    document.body.style.overflow = "";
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
      var go = d.deg < -75 || (fast && d.deg < -12);
      if (go) rustle();
      animate(d.leaf, go ? -180 : 0, function () { if (go) bk.cur++; bk.busy = false; layout(); });
    } else {
      var back = d.deg > -105 || (fast && d.deg > -168);
      if (back) rustle();
      animate(d.leaf, back ? 0 : -180, function () { if (back) bk.cur--; bk.busy = false; layout(); });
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
      var b = el("button", "mini", "Sil");
      b.type = "button";
      b.addEventListener("click", function () {
        if (!b.classList.contains("warn")) { b.classList.add("warn"); b.textContent = "Emin misin?"; return; }
        b.disabled = true; b.textContent = "…";
        fetch("/panel/reminder", { method: "DELETE", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ key: r.key }) })
          .then(function (res) { if (!res.ok) throw new Error("http"); load(); })
          .catch(function () { b.disabled = false; b.classList.remove("warn"); b.textContent = "Sil"; });
      });
      w.appendChild(b);
      ul.appendChild(row(dayLabel(r.at), w, fTime.format(new Date(r.at)) + " · " + left(r.at) + (r.auto ? " · maildeki tarihten" : "")));
    });
    box.appendChild(ul);
  }
  $("addReminder").addEventListener("click", function () {
    var input = $("chatInput");
    input.placeholder = "Örnek: yarın 15:00'te kütüphaneye gitmeyi hatırlat";
    openConvo(true);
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
  function openMail(m, box, btn) {
    if (mailBody[m.id]) { fillMail(box, mailBody[m.id]); btn.textContent = "KISALT"; return; }
    btn.disabled = true; btn.textContent = "…";
    fetch("/panel/mail?id=" + encodeURIComponent(m.id), { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { return res.json().then(function (d) { if (!res.ok) throw new Error(d.error || ""); return d.mail; }); })
      .then(function (full) {
        mailBody[m.id] = full;
        btn.disabled = false;
        if (mailOpen[m.id]) { fillMail(box, full); btn.textContent = "KISALT"; }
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
          if (mailOpen[m.id]) return openMail(m, body, b);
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

  var pcOnline = false;
  function renderPc(data) {
    var pc = data.pc, dot = $("pcDot"), text = $("pcText");
    pcOnline = Boolean(pc && pc.online);
    dot.className = "dot " + (pcOnline ? "on" : "off");
    $("dotPc").className = "dot " + (pcOnline ? "on" : "off");
    text.textContent = !pc || !pc.paired ? "Bağlı değil (Telegram'da /pc bağla)" : pcOnline ? "Çevrimiçi" : "Kapalı ya da uykuda";
    setItem("Pc", !pc || !pc.paired ? "Bağlı değil · Telegram'da /pc bağla" : pcOnline ? "Çevrimiçi · kilitle, uyut, sesi ayarla" : "Kapalı ya da uykuda",
      pc && pc.paired ? (pcOnline ? "AÇIK" : "KAPALI") : "", pcOnline ? "ok" : "");
    Array.prototype.forEach.call(document.querySelectorAll(".actions button"), function (b) { b.disabled = !pcOnline; });
  }

  function render(data) {
    $("greet").textContent = data.greeting + ".";
    $("dotCanvas").className = "dot " + (data.canvas ? "on" : "off");
    var left = renderLessons(data);
    renderHomework(data); renderUpcoming(data); renderReminders(data); renderAklimda(data); renderAni(data); renderMails(data); renderMenu(data); renderPc(data);
    var late = data.homework.filter(function (h) { return h.overdue; }).length;
    var soon = data.homework.filter(function (h) { return !h.overdue && h.due - Date.now() < 3 * 864e5; }).length;
    var parts = [];
    parts.push(left ? "Bugün " + left + " dersin daha var" : data.lessons.next ? "Bugün dersin kalmadı; " + data.lessons.next.label.toLowerCase() + " ilk ders " + data.lessons.next.lessons[0].start : "Bugün dersin yok");
    if (late) parts.push(late + " ödevin gecikmiş");
    if (soon) parts.push(soon + " ödevin 3 gün içinde teslim");
    if (!late && !soon) parts.push("yakın teslim yok");
    $("summary").textContent = parts.join(", ") + ".";
    summarize(data);
    $("foot").textContent = "Son güncelleme " + fTime.format(new Date()) + " · 3 dakikada bir yenilenir";
  }

  // Kod kutusu yalnızca anahtar yoksa ya da sunucu anahtarı reddettiyse (/panel yenile) çıkar.
  function gate(text) {
    $("app").classList.add("hidden");
    $("gate").classList.remove("hidden", "wait");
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
  function bubble(who, html, cls) {
    var m = el("div", "msg " + who + (cls ? " " + cls : ""));
    if (who === "bot") m.appendChild(rich(html)); else m.textContent = html;
    $("chatlog").appendChild(m);
    if (who === "me") stick = true;   // yeni soru sorunca her zaman en alta
    keepBottom();
    return m;
  }
  function remember(who, text) {
    history.push({ w: who, t: text });
    history = history.slice(-40);
    try { localStorage.setItem(CHAT, JSON.stringify(history)); } catch (e) {}
  }
  function drawChat() {
    stick = true;
    $("chatlog").textContent = "";
    history.forEach(function (h) { bubble(h.w, h.t); });
    if (!history.length) bubble("bot", "Merhaba efendim. Ne yapmamı istersin? Örnek: <i>bu hafta beni ne bekliyor?</i>, <i>yarın 15:00'te kütüphaneyi hatırlat</i>, <i>bilgisayarı kilitle</i>");
  }
  drawChat();

  // Yazma çubuğu ekranın altında hep durur; konuşma geçmişi üstünde açılıp kapanır.
  // Sohbet, Otobüs ve Tramvay düğmeleri çubuğun üstünde hep görünür.
  function openConvo(on) {
    var dock = $("dock");
    if (on) $("convoToggle").classList.remove("unread");
    if (on === dock.classList.contains("open")) return;
    dock.classList.toggle("open", on);
    $("convoToggle").setAttribute("aria-expanded", on ? "true" : "false");
    if (on) { stick = true; keepBottom(); }
  }
  $("convoToggle").addEventListener("click", function () { openConvo(!$("dock").classList.contains("open")); });
  $("chatInput").addEventListener("focus", function () { openConvo(true); });
  // Konuşma küçüldükten sonra kutu hâlâ odaktaysa focus yeniden gelmez; dokunuş da açsın
  $("chatInput").addEventListener("click", function () { openConvo(true); });
  // iPhone'da klavye açılınca çubuk klavyenin üstüne çıkar, geçmiş görünür alana sığar
  function viewport() {
    var v = window.visualViewport, root = document.documentElement;
    if (!v) return;
    root.style.setProperty("--kb", Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop)) + "px");
    root.style.setProperty("--vvh", Math.round(v.height) + "px");
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", viewport);
    window.visualViewport.addEventListener("scroll", viewport);
    viewport();
  }
  // Dışarıya dokunma: sistem menüsü kapanır, açık konuşma küçülür.
  // Dinleyici document'ta değil #app'te: iPhone Safari düz bir yazıya ya da boşluğa dokununca
  // document'a click göndermez, tıklanabilir bir atası olan öğelerde gönderir.
  $("app").addEventListener("click", function (ev) {
    var sys = $("sys"), dock = $("dock"), t = ev.target;
    if (sys.open && (!sys.contains(t) || t.closest(".syspanel button:not(.keep)"))) sys.open = false;
    // "+ Ekle" konuşmayı bilerek açar; ona dokununca kapanmasın
    if (dock.classList.contains("open") && !dock.contains(t) && !t.closest("#addReminder")) openConvo(false);
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape" || !$("book").classList.contains("hidden")) return;
    if ($("sys").open) $("sys").open = false;
    else if ($("dock").classList.contains("open")) openConvo(false);
    else if (view !== "home") back();
  });

  // ---------- sayfalar: ana menü (Jarvis + sohbet + bölüm listesi) ve her bölüm için ayrı sayfa ----------
  // Adres değişmez (gizli anahtar # kısmında durur); geçmişe yalnızca durum yazılır, telefonun geri hareketi çalışır.
  // Not: buradaki "history" sohbet geçmişi; tarayıcınınki window.history.
  var view = "home", homeY = 0;
  function go(v, push) {
    if (!$(v) || !$(v).classList.contains("panel")) v = "home";
    if (v === view) return;
    if (!$("book").classList.contains("hidden")) closeBook();
    if (view === "home") homeY = window.scrollY;
    view = v;
    document.body.setAttribute("data-view", v === "home" ? "home" : "page");
    Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (p) { p.classList.toggle("active", p.id === v); });
    openConvo(false);
    $("convoToggle").classList.remove("unread");
    if ($("sys").open) $("sys").open = false;
    if (push) { try { window.history.pushState({ v: v }, ""); } catch (e) {} }
    window.scrollTo(0, v === "home" ? homeY : 0);
  }
  function back() {
    var st = window.history.state;
    if (st && st.v && st.v !== "home") window.history.back(); else go("home", false);
  }
  window.addEventListener("popstate", function (ev) { go(ev.state && ev.state.v ? ev.state.v : "home", false); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-go]"), function (b) {
    b.addEventListener("click", function () { go(b.getAttribute("data-go"), true); });
  });
  $("back").addEventListener("click", back);
  $("brandBtn").addEventListener("click", function () { if (view === "home") window.scrollTo({ top: 0, behavior: "smooth" }); else back(); });

  // ---------- Jarvis'in hâlleri: büyük çekirdek ve her yerdeki küçük simgeler birlikte tepki verir ----------
  // talk: Jarvis sesli konuşuyor (çekirdek "speak" gibi parlar ama okuma bitene kadar sürer)
  var J_LABEL = { idle: "HAZIR", listen: "DİNLİYOR", think: "DÜŞÜNÜYOR", speak: "YANITLADI", talk: "KONUŞUYOR" }, jTimer = null;
  function jarvis(s) {
    clearTimeout(jTimer);
    document.body.classList.remove("j-listen", "j-think", "j-speak", "j-talk");
    if (s === "talk") document.body.classList.add("j-speak", "j-talk");
    else if (s !== "idle") document.body.classList.add("j-" + s);
    $("coreState").textContent = document.body.classList.contains("j-off") && s === "idle" ? "BAĞLANTI YOK" : J_LABEL[s];
    if (s === "speak") jTimer = setTimeout(function () { jarvis(pending ? "think" : "idle"); }, 2400);
  }
  function online(on) {
    document.body.classList.toggle("j-off", !on);
    if (!/\bj-(listen|think|speak)\b/.test(document.body.className)) jarvis("idle");
  }

  // Ortak geçmiş: telefondaki ve bilgisayardaki panel aynı konuşmayı görür. Cevap beklenirken dokunulmaz.
  var pending = 0;
  function syncChat() {
    if (!key || pending) return;
    fetch("/panel/chat", { headers: { Authorization: "Bearer " + key }, cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (r) {
        if (!r || !Array.isArray(r.log) || pending) return;
        var log = r.log.filter(function (h) { return h && (h.w === "me" || h.w === "bot") && typeof h.t === "string"; }).map(function (h) { return { w: h.w, t: h.t }; });
        if (JSON.stringify(log) === JSON.stringify(history)) return;
        history = log.slice(-40);
        try { localStorage.setItem(CHAT, JSON.stringify(history)); } catch (e) {}
        drawChat();
        // Başka cihazdan yeni cevap geldiyse ve konuşma kapalıysa Sohbet düğmesinde nokta yanar
        var last = history[history.length - 1];
        if (last && last.w === "bot" && view !== "home" && !$("dock").classList.contains("open")) $("convoToggle").classList.add("unread");
      })
      .catch(function () {});
  }

  // ---------- sesli komut: kayıt tarayıcıda WAV'a (16 kHz, tek kanal) çevrilir, Jarvis yazıya çevirip cevaplar ----------
  var rec = null, recStart = 0, MAX_REC_MS = 60000, convo = null, voiceBusy = false;
  var END_SILENCE_MS = 1300, NO_SPEECH_MS = 8000, VAD_MIN = 0.012;
  var CONVO_HINT = "Konuşma modu: dinliyorum… Bitirmek için mikrofona dokun ya da \"teşekkürler\" de.";
  function micState(t) { $("micState").textContent = t || ""; }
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
  // Ses düzeyi (kök ortalama kare; her 4. örnek yeter)
  function level(data) {
    var s = 0, n = 0;
    for (var i = 0; i < data.length; i += 4) { s += data[i] * data[i]; n++; }
    return n ? Math.sqrt(s / n) : 0;
  }
  // Konuşma modunda sessizliği dinler. Eşik, kaydın en sessiz anına göre ayarlanır (oda gürültüsü).
  // Konuşma başladıktan sonra END_SILENCE_MS susulunca "gönder", hiç konuşulmazsa NO_SPEECH_MS sonra "yok" der.
  function vad(r, data, ms) {
    var v = level(data);
    r.t += ms;
    r.floor = Math.min(r.floor, v);
    if (v > Math.max(VAD_MIN, r.floor * 3)) { r.run += ms; if (r.run >= 150) r.heard = true; r.quiet = 0; }
    else { r.run = 0; r.quiet += ms; }
    if (r.heard && r.quiet >= END_SILENCE_MS) return "send";
    if (!r.heard && r.t >= NO_SPEECH_MS) return "none";
    return "";
  }
  function closeAc(ac) { try { var p = ac.close(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  // reuse: konuşma modunda bir önceki turun ses bağlamı (iPhone yeni bağlamı ancak bir dokunuşun içinde açar)
  function startRec(reuse) {
    if (rec) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !AC) { endConvo(); micState("Bu tarayıcı mikrofonu desteklemiyor."); return; }
    var ac = reuse || new AC();   // dokunuşun içinde açılmalı (iPhone)
    var me = rec = { ac: ac, chunks: [], stream: null, node: null, src: null, timer: null, auto: !!reuse, t: 0, floor: 1, run: 0, quiet: 0, heard: false };
    recStart = Date.now();
    $("mic").classList.add("rec");
    jarvis("listen");
    micState(reuse ? CONVO_HINT : "Dinliyorum… Bırakınca gönderirim.");
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      if (rec !== me) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      me.stream = stream;
      me.src = ac.createMediaStreamSource(stream);
      me.node = ac.createScriptProcessor(4096, 1, 1);
      me.node.onaudioprocess = function (e) {
        if (rec !== me) return;
        var data = e.inputBuffer.getChannelData(0);
        me.chunks.push(new Float32Array(data));
        if (!me.auto) return;
        var heard = vad(me, data, e.inputBuffer.duration * 1000);
        if (heard === "send") stopRec(true);
        else if (heard === "none") endConvo("Bir şey duymadım; konuşmayı kapattım.");
      };
      me.src.connect(me.node); me.node.connect(ac.destination);
      if (ac.resume) ac.resume();
      me.timer = setTimeout(function () { if (rec === me) stopRec(true); }, MAX_REC_MS);
      // Konuşma modunda mikrofon sessizce açılamadıysa (ses gelmiyorsa) beklemeden kapanır
      if (reuse) me.watch = setTimeout(function () { if (rec === me && !me.chunks.length) endConvo("Mikrofonu yeniden açamadım; konuşmak için mikrofona dokun."); }, 4000);
    }).catch(function () {
      if (rec !== me) return;
      endConvo();
      cleanup();
      micState("Mikrofon izni yok. iPhone'da Ayarlar > Safari > Mikrofon'dan izin ver, sonra yeniden dene.");
    });
  }
  function cleanup() {
    var r = rec;
    rec = null;
    $("mic").classList.remove("rec");
    if (document.body.classList.contains("j-listen")) jarvis("idle");
    if (!r) return null;
    clearTimeout(r.timer); clearTimeout(r.watch);
    try { if (r.node) { r.node.disconnect(); r.node.onaudioprocess = null; } if (r.src) r.src.disconnect(); } catch (e) {}
    // Mikrofon kapanmadan iPhone sesi ahizeden kısık çalar: cevap okunmadan önce mutlaka kapatılır
    if (r.stream) r.stream.getTracks().forEach(function (t) { t.stop(); });
    var rate = r.ac.sampleRate;
    if (!convo || convo.ac !== r.ac) closeAc(r.ac);
    return { chunks: r.chunks, rate: rate };
  }
  function stopRec(send) {
    var took = Date.now() - recStart, r = cleanup();
    if (!r || !send) { if (!convo) micState(""); return; }
    if (!r.chunks.length || (!convo && took < 600)) { if (convo) endConvo("Mikrofonu duyamadım; konuşmayı kapattım."); else micState("Çok kısa oldu. Basılı tutup konuş."); return; }
    micState(convo ? "Düşünüyorum… Bitirmek için mikrofona dokun." : "");
    sendVoice(wav(r.chunks, r.rate));
  }
  function sendVoice(body) {
    var c = convo;
    openConvo(true);
    var mine = bubble("me", "🎙 …"), waiting = bubble("bot", "Dinledim, düşünüyorum…", "wait");
    voiceBusy = true;
    pending++;
    jarvis("think");
    fetch("/panel/voice", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "audio/wav" }, body: body })
      .then(function (res) { if (res.status === 401) throw new Error("yetki"); return res.json(); })
      .then(function (res) {
        waiting.remove();
        if (res.text) { mine.textContent = "🎙 " + res.text; remember("me", "🎙 " + res.text); } else mine.remove();
        (res.replies && res.replies.length ? res.replies : [res.error || "Tamam."]).forEach(function (h) { bubble("bot", h); remember("bot", h); });
        var live = c && convo === c;   // konuşma sürüyor mu (bu arada mikrofona dokunulup kapatılmadıysa)
        if (live && !res.text) { endConvo("Seni duyamadım; konuşmayı kapattım."); return; }
        if (live) {
          micState(res.end ? "" : "Konuşuyorum… Araya girmek için mikrofona dokun.");
          // Cevap okununca yeniden dinler; "teşekkürler" dendiyse vedalaşıp kapanır
          say(res.say, function () {
            if (convo !== c) return;
            if (res.end) endConvo("");
            else setTimeout(function () { if (convo === c && !rec) startRec(c.ac); }, 250);
          });
        } else if (!c && voiceOn && res.say) say(res.say);
        else jarvis("speak");
      })
      .catch(function (err) {
        waiting.remove(); mine.remove();
        if (c && convo === c) endConvo("");
        jarvis("idle");
        if (err.message === "yetki") return gate("Giriş süren dolmuş. Telegram'da /panel yazıp gelen kodu gir.");
        bubble("bot", "Jarvis'e ulaşılamadı, biraz sonra yeniden dener misin?");
      })
      .then(function () { voiceBusy = false; pending--; });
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
  // Büyük Jarvis'e dokununca konuşma başlar; konuşurken dokununca biter
  function coreTap() {
    if (convo) { endConvo("Konuşmayı kapattım."); return; }
    if (voiceBusy) return;
    wakeSpeech();
    startRec();
    beginConvo();
  }
  // Basılı tut: bırakınca gönderir (cevap "Sesli cevap" açıksa okunur). Kısa dokunuş: konuşma modu.
  // Konuşma modunda: Jarvis konuşurken dokunmak sözünü keser ve dinlemeye geçer; dinlerken ya da düşünürken dokunmak bitirir.
  $("mic").addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    if (convo) {
      if (talking) hush();   // okuma biter, konuşma modu yeniden dinler
      else endConvo("Konuşmayı kapattım.");
      return;
    }
    if (voiceBusy) return;
    wakeSpeech();
    startRec();
  });
  $("mic").addEventListener("pointerup", function (ev) {
    ev.preventDefault();
    if (!rec || rec.auto) return;
    if (Date.now() - recStart < 350) { beginConvo(); return; }
    stopRec(true);
  });
  $("mic").addEventListener("pointercancel", function () { if (rec && !rec.auto) stopRec(false); });
  $("mic").addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
  $("core").addEventListener("click", coreTap);
  $("core").addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); coreTap(); } });
  // Uygulamadan çıkınca konuşma kapanır (mikrofon arka planda açık kalmasın)
  document.addEventListener("visibilitychange", function () { if (document.hidden && (convo || rec)) { endConvo(""); if (rec) stopRec(false); } });

  // ---------- sesli cevap: iPhone'un kendi Türkçe sesi (internet ve kota gerekmez) ----------
  var VOICE = "jarvis-ses", VOICE_NAME = "jarvis-ses-adi", voiceOn = true, voiceName = "";
  try { voiceOn = localStorage.getItem(VOICE) !== "0"; voiceName = localStorage.getItem(VOICE_NAME) || ""; } catch (e) {}
  var synth = window.speechSynthesis || null, Utter = window.SpeechSynthesisUtterance || null, sayTimer = null, sayEnd = null, talking = false, speechReady = false;
  function trVoices() {
    return synth ? synth.getVoices().filter(function (v) { return /^tr/i.test(v.lang); }) : [];
  }
  // Seçilen ses; yoksa en kaliteli Türkçe ses (Gelişmiş/Premium), o da yoksa ilk Türkçe ses
  function pickVoice() {
    var list = trVoices(), i;
    for (i = 0; i < list.length; i++) if (list[i].name === voiceName) return list[i];
    for (i = 0; i < list.length; i++) if (/premium|enhanced|geli[sş]mi[sş]|y[uü]ksek/i.test(list[i].name + " " + (list[i].voiceURI || ""))) return list[i];
    return list[0] || null;
  }
  // iPhone sesli okumayı ancak bir dokunuşun içinde ilk kez başlatır: boş bir sözle kilidi açılır
  function wakeSpeech() {
    if (!synth || !Utter) return;
    if (talking) hush();
    if (speechReady) return;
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
    if (f) f(skip);
  }
  // Cümle cümle okur (uzun tek parça iPhone'da yarıda kesilebiliyor); bitince done çağrılır
  function say(text, done) {
    var finished = false;
    function end(skip) {
      if (finished) return;
      finished = true; talking = false;
      if (sayEnd === end) sayEnd = null;
      clearTimeout(sayTimer);
      if (document.body.classList.contains("j-talk")) jarvis("idle");
      if (done && skip !== true) done();
    }
    if (!synth || !Utter || !text) { jarvis("speak"); end(); return; }
    hush(true);
    var parts = (String(text).match(/[^.!?…\n]+[.!?…]*/g) || []).map(function (p) { return p.trim(); }).filter(Boolean);
    if (!parts.length) { end(); return; }
    var voice = pickVoice();
    talking = true;
    sayEnd = end;
    jarvis("talk");
    parts.forEach(function (p, i) {
      var u = new Utter(p);
      u.lang = voice ? voice.lang : "tr-TR";
      if (voice) u.voice = voice;
      if (i === parts.length - 1) { u.onend = end; u.onerror = end; }
      synth.speak(u);
    });
    // iPhone bazen bitiş haberini vermez: tahmini süre dolunca yine devam edilir
    sayTimer = setTimeout(end, 3000 + String(text).length * 90);
  }
  function voiceLabels() {
    $("voiceReply").textContent = "Sesli cevap: " + (voiceOn ? "açık" : "kapalı");
    var v = pickVoice();
    $("voicePick").textContent = "Ses: " + (v ? v.name : synth ? "Türkçe ses yok" : "desteklenmiyor");
  }
  $("voiceReply").addEventListener("click", function () {
    voiceOn = !voiceOn;
    try { localStorage.setItem(VOICE, voiceOn ? "1" : "0"); } catch (e) {}
    if (!voiceOn && talking) hush();
    voiceLabels();
  });
  // Türkçe sesler arasında sırayla geçer ve yeni sesle kısa bir örnek okur
  $("voicePick").addEventListener("click", function () {
    var list = trVoices();
    if (!list.length) { voiceLabels(); return; }
    var cur = list.indexOf(pickVoice());
    voiceName = list[(cur + 1) % list.length].name;
    try { localStorage.setItem(VOICE_NAME, voiceName); } catch (e) {}
    voiceLabels();
    wakeSpeech();
    say("Merhaba, ben Jarvis. Bu sesle konuşacağım.");
  });
  if (synth && synth.addEventListener) synth.addEventListener("voiceschanged", voiceLabels);
  voiceLabels();

  function ask(payload, waitText) {
    openConvo(true);
    var waiting = bubble("bot", waitText || "Düşünüyorum…", "wait");
    pending++;
    jarvis("think");
    return fetch("/panel/chat", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { if (r.status === 401) throw new Error("yetki"); return r.json(); })
      .then(function (r) {
        waiting.remove();
        (r.replies && r.replies.length ? r.replies : ["Tamam."]).forEach(function (h) { bubble("bot", h); remember("bot", h); });
        jarvis("speak");
      })
      .catch(function (err) {
        waiting.remove();
        jarvis("idle");
        if (err.message === "yetki") return gate("Giriş süren dolmuş. Telegram'da /panel yazıp gelen kodu gir.");
        bubble("bot", "Jarvis'e ulaşılamadı, biraz sonra yeniden dener misin?");
      })
      .then(function () { pending--; });
  }
  $("chatForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var input = $("chatInput"), text = input.value.trim();
    if (!text) return;
    input.value = "";
    bubble("me", text); remember("me", text);
    ask({ text: text });
  });
  // Otobüs ve Tramvay düğmeleri: o anki konumla en yakın durak. Konum yalnızca o soru için gönderilir, saklanmaz.
  function nearby(id, only, label, wait) {
    var b = $(id);
    if (!navigator.geolocation) { micState("Bu tarayıcı konumu desteklemiyor."); return; }
    b.disabled = true;
    micState("Konumunu alıyorum…");
    navigator.geolocation.getCurrentPosition(function (pos) {
      micState(""); b.disabled = false;
      bubble("me", label); remember("me", label);
      ask({ location: { lat: pos.coords.latitude, lon: pos.coords.longitude }, only: only }, wait);
    }, function (err) {
      b.disabled = false;
      micState(err && err.code === 1
        ? "Konum izni yok. iPhone'da Ayarlar > Gizlilik > Konum Servisleri > Safari Web Siteleri'nden izin ver, sonra yeniden dene."
        : "Konumunu alamadım. Biraz sonra yeniden dener misin?");
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }
  $("bus").addEventListener("click", function () { nearby("bus", "bus", "🚌 Yakınımdaki otobüsler", "En yakın durağa bakıyorum…"); });
  $("tram").addEventListener("click", function () { nearby("tram", "tram", "🚋 Yakınımdaki tramvay", "En yakın tramvay durağına bakıyorum…"); });

  // Canlı bağlantı: yeni bir şey olunca Jarvis haber verir, ekran hemen yenilenir.
  var sock = null, wait = 2000, pinger = null;
  function live() {
    if (!key || !("WebSocket" in window) || (sock && sock.readyState <= 1)) return;
    try { sock = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/panel/live?k=" + encodeURIComponent(key)); }
    catch (e) { return; }
    sock.onopen = function () {
      wait = 2000;
      $("dotLive").className = "dot on";
      clearInterval(pinger);
      pinger = setInterval(function () { try { sock.send("ping"); } catch (e) {} }, 30000);
    };
    sock.onmessage = function (ev) {
      if (ev.data === "pong") return;
      var d = {};
      try { d = JSON.parse(ev.data); } catch (e) { return; }
      if (d.tip === "yenile") load();
      if (d.tip === "bulundu") $("foot").textContent = "Telefon bulundu, bildirimler durdu.";
      if (d.tip === "pc") renderPc({ pc: { paired: true, online: d.online } });
    };
    sock.onclose = function () {
      $("dotLive").className = "dot off";
      clearInterval(pinger);
      if (!document.hidden) setTimeout(live, wait);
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
  var swReady = ("serviceWorker" in navigator) ? navigator.serviceWorker.register("/panel/sw.js", { scope: "/panel" }).catch(function () { return null; }) : Promise.resolve(null);
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", function (ev) {
      if (ev.data && ev.data.tip === "yenile") load();
      if (ev.data && ev.data.tip === "bulundu") found();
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
    $("foot").textContent = "Telefon aranıyor…";
    fetch("/panel/bul", { method: "POST", headers: { Authorization: "Bearer " + key } })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        var tmp = new DOMParser().parseFromString("<p>" + (r.text || r.error || "Tamam.") + "</p>", "text/html");
        $("foot").textContent = tmp.body.textContent;
      })
      .catch(function () { $("foot").textContent = "Jarvis'e ulaşılamadı."; })
      .then(function () { b.disabled = false; });
  });
  function notifyState() {
    var b = $("notify");
    if (!("Notification" in window) || !("PushManager" in window)) { b.textContent = "Bildirimler"; return; }
    if (Notification.permission === "granted") {
      swReady.then(function (reg) { return reg && reg.pushManager.getSubscription(); }).then(function (sub) {
        b.textContent = sub ? "Bildirimler açık ✓" : "Bildirimleri aç";
      });
    } else if (Notification.permission === "denied") b.textContent = "Bildirimler kapalı";
    else b.textContent = "Bildirimleri aç";
  }
  $("notify").addEventListener("click", function () {
    var toast = function (t) { $("foot").textContent = t; window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }); };
    var standalone = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    if (!("Notification" in window) || !("PushManager" in window)) {
      return toast(standalone ? "Bu cihaz bildirimleri desteklemiyor (iOS 16.4 ve üstü gerekir)." : "Bildirimler için önce Safari'de paylaş düğmesinden Ana Ekrana Ekle'yi seç, sonra uygulamayı ana ekrandan aç.");
    }
    Notification.requestPermission().then(function (perm) {
      if (perm !== "granted") throw new Error("izin");
      return Promise.all([swReady, fetch("/panel/push-key", { headers: { Authorization: "Bearer " + key } }).then(function (r) { return r.json(); })]);
    }).then(function (x) {
      var reg = x[0], k = x[1];
      if (!reg || !k.publicKey) throw new Error("hazir degil");
      return reg.pushManager.getSubscription().then(function (old) {
        return old || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(k.publicKey) });
      });
    }).then(function (sub) {
      return fetch("/panel/push", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ sub: sub.toJSON() }) });
    }).then(function (r) {
      toast(r.ok ? "Bildirimler açıldı. Deneme bildirimi gönderildi." : "Bildirim kaydı olmadı.");
      notifyState();
    }).catch(function (err) {
      toast(err.message === "izin" ? "Bildirim izni verilmedi. Ayarlar > Bildirimler > Jarvis'ten açabilirsin." : "Bildirimler açılamadı, biraz sonra yeniden dener misin?");
      notifyState();
    });
  });

  var loading = false;
  function load() {
    if (!key) return gate();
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
        $("app").classList.remove("hidden");
        render(data);
        online(true);
        syncChat();
      })
      .catch(function (err) {
        if (err.message === "yetki") return gate("Bu bağlantı artık geçerli değil. Telegram'da Jarvis'e /panel yazıp yeni bağlantıyı aç.");
        online(false);
        $("foot").textContent = "Jarvis'e ulaşılamadı, yeniden deneniyor…";
        if ($("app").classList.contains("hidden")) waiting();
        if (!document.hidden) retryLater();   // gizliyken beklenir; sayfaya dönülünce visibilitychange yükler
      })
      .then(function () { loading = false; });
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
  try { window.history.replaceState({ v: "home" }, ""); } catch (e) {}
  tick();
  setInterval(tick, 1000);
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
