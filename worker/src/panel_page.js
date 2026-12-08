// Jarvis panelinin sayfası. Sayfa veri içermez: verileri adresin # kısmındaki gizli anahtarla /panel/api'den okur.
// Bütün yazılar textContent ile basılır (mail konusu gibi dışarıdan gelen yazılar HTML olarak çalışmaz).
// Tasarım: önce sohbet. Ekranın kendisi Jarvis'le konuşma; günün özeti (sıradaki ders, en yakın ödev, yaklaşan
// randevu, yemek) Jarvis'in bugünkü ilk mesajı olarak kart hâlinde durur. Bölümler üstteki düğmelerden açılır:
// telefonda sohbetin üstüne gelen bir sayfa, geniş ekranda sağda bir yan panel. Koyu mor-gri zemin, tek lavanta
// vurgu, DM Sans. Üstteki küçük küre Jarvis'in kendisi: dinlerken, düşünürken ve konuşurken tepki verir.
const PAGE = String.raw`<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#141218">
<meta name="color-scheme" content="dark">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Jarvis">
<title>Jarvis</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23141218'/%3E%3Ccircle cx='32' cy='32' r='20' fill='none' stroke='%233D3649' stroke-width='2.5'/%3E%3Cpath d='M32 12a20 20 0 0 1 20 20' fill='none' stroke='%23B9A4FF' stroke-width='3' stroke-linecap='round'/%3E%3Ccircle cx='32' cy='32' r='5' fill='%23B9A4FF'/%3E%3C/svg%3E">
<link rel="apple-touch-icon" href="/panel/icon-180.png">
<link rel="manifest" href="/panel/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root {
  --bg: #141218; --surface: #201D27; --surface-2: #2A2633; --side: #17151C;
  --line: #2F2A38; --line-2: #3D3649;
  --text: #F2EFF7; --text-2: #A7A0B5; --text-3: #8C859A;
  --acc: #B9A4FF; --acc-ink: #1A1523; --acc-dim: rgba(185, 164, 255, .14); --acc-line: rgba(185, 164, 255, .45);
  --green: #6EE7A8; --red: #FF8A80; --amber: #FFC56B;
  --sans: "DM Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
  --ease: cubic-bezier(.2, .7, .2, 1);
  --col: 760px;
  --pad: max(12px, calc((100% - var(--col)) / 2));
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
html, body { margin: 0; height: 100%; }
body { overflow: hidden; background: var(--bg); color: var(--text); font: 400 16px/1.5 var(--sans); -webkit-font-smoothing: antialiased; }
a { color: var(--acc); text-decoration: none; }
a:hover { text-decoration: underline; text-underline-offset: 3px; }
:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }
.hidden { display: none !important; }
svg.i { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; flex: 0 0 auto; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes rise { from { opacity: 0; transform: translateY(8px); } }

/* ---------- düğmeler ve kutular ---------- */
button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 16px; cursor: pointer;
  font: 500 15px/1.2 var(--sans); color: var(--text); background: var(--surface); border: 1px solid var(--line); border-radius: 999px;
  transition: border-color .15s var(--ease), background-color .15s var(--ease), color .15s var(--ease), box-shadow .15s var(--ease);
  touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
button:hover { border-color: var(--acc-line); }
button:active { background: var(--surface-2); }
button:disabled { opacity: .45; cursor: default; }
button.primary { background: var(--acc); border-color: var(--acc); color: var(--acc-ink); font-weight: 600; }
.mini { min-height: 34px; padding: 0 12px; font-size: 13px; font-weight: 600; color: var(--acc); background: var(--acc-dim); border-color: transparent; white-space: nowrap; flex: 0 0 auto; }
.mini.warn { color: var(--acc-ink); background: var(--red); }
.mini.wide { display: flex; width: 100%; margin-top: 12px; min-height: 44px; }
@media (pointer: coarse) { .mini { min-height: 38px; } }
input[type=text], input[type=date] { min-width: 0; min-height: 48px; padding: 0 16px; font: 400 16px var(--sans); color: var(--text);
  background: var(--surface); border: 1px solid var(--line); border-radius: 999px; outline: none; color-scheme: dark;
  transition: border-color .15s var(--ease); }
input::placeholder { color: var(--text-3); }
input[type=text]:focus, input[type=date]:focus { border-color: var(--acc-line); }
.dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--text-3); flex: 0 0 auto; }
.dot.on { background: var(--green); }
.dot.off { background: var(--red); }

/* ---------- Jarvis: küçük küre (üst şeritte ve giriş ekranında) ---------- */
.orb { width: 34px; height: 34px; overflow: visible; }
.o-ring { fill: none; stroke: var(--line-2); stroke-width: 2; stroke-dasharray: 1.5 3.2; }
.o-spin { transform-origin: 20px 20px; animation: spin 5s linear infinite; }
.o-arc { fill: none; stroke: var(--acc); stroke-width: 2.4; stroke-linecap: round; }
.o-core { fill: var(--acc); transform-origin: 20px 20px; animation: breathe 2.8s ease-in-out infinite alternate; }
.o-ripple { fill: none; stroke: var(--acc); stroke-width: 1.5; opacity: 0; transform-origin: 20px 20px; }
@keyframes breathe { from { transform: scale(.8); opacity: .75; } to { transform: scale(1.08); opacity: 1; } }
@keyframes ripple { from { transform: scale(1); opacity: .9; } to { transform: scale(2.1); opacity: 0; } }
body.j-think .o-spin { animation-duration: .7s; }
body.j-listen .o-ripple { animation: ripple 1.6s ease-out infinite; }
body.j-listen .o-core { animation-duration: .45s; }
body.j-speak .core { box-shadow: 0 0 0 3px var(--acc-dim); }
body.j-talk .o-core { animation-duration: .6s; }
body.j-off .o-arc { stroke: var(--text-3); }
body.j-off .o-core { fill: var(--text-3); }

/* ---------- uygulama: üst şerit, düğmeler, sohbet, yazma çubuğu ---------- */
#app { position: fixed; left: 0; right: 0; top: 0; height: 100vh; height: 100dvh; display: flex; flex-direction: column; }
.top { flex: 0 0 auto; padding: calc(8px + env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) 6px max(12px, env(safe-area-inset-left)); }
.topin { max-width: var(--col); margin: 0 auto; display: flex; align-items: center; gap: 12px; }
.core { position: relative; flex: 0 0 auto; width: 44px; height: 44px; min-height: 44px; padding: 0; border-radius: 50%; background: var(--surface); border-color: transparent; }
.who { flex: 1 1 auto; min-width: 0; }
.who h1 { margin: 0; font: 600 17px/22px var(--sans); }
.state { display: flex; align-items: center; gap: 6px; font-size: 12.5px; line-height: 17px; color: var(--text-2); }
.state span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
body.j-listen .state, body.j-think .state, body.j-talk .state { color: var(--acc); }
.sys { position: relative; flex: 0 0 auto; }
.sys summary { list-style: none; cursor: pointer; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; color: var(--text); -webkit-tap-highlight-color: transparent; }
.sys summary::-webkit-details-marker { display: none; }
.sys summary svg.i { width: 22px; height: 22px; }
.sys[open] summary { background: var(--surface); }
.syspanel { position: absolute; right: 0; top: calc(100% + 8px); z-index: 50; width: 264px; padding: 6px; display: grid; gap: 2px;
  background: var(--surface); border: 1px solid var(--line-2); border-radius: 18px; box-shadow: 0 18px 50px rgba(0, 0, 0, .55); animation: rise .18s var(--ease); }
.sysrow { display: flex; align-items: center; gap: 10px; padding: 9px 12px; font-size: 14px; color: var(--text-2); }
.syspanel hr { border: 0; border-top: 1px solid var(--line); margin: 4px 6px; }
.syspanel button { width: 100%; justify-content: flex-start; text-align: left; border-color: transparent; background: none; border-radius: 12px; font-size: 14.5px; }
.syspanel button:hover { background: var(--surface-2); border-color: transparent; }
.foot { margin: 4px 12px 6px; font-size: 12px; color: var(--text-3); }

.stage { position: relative; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.chips { flex: 0 0 auto; display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding: 4px var(--pad) 10px; }
.chips::-webkit-scrollbar { display: none; }
.chip { flex: 0 0 auto; min-height: 40px; padding: 0 14px 0 12px; gap: 7px; font-size: 14px; white-space: nowrap; }
.chip svg.i { width: 17px; height: 17px; color: var(--acc); }
.chip.on { background: var(--acc-dim); border-color: var(--acc-line); }
.chip .dot:not(.on):not(.off) { display: none; }
@media (pointer: coarse) { .chip { min-height: 44px; } }
.badge { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: var(--acc); color: var(--acc-ink); font-size: 12px; font-weight: 700; line-height: 20px; text-align: center; }
.badge:empty { display: none; }
.badge.late { background: var(--red); }

.feed { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 12px; padding: 6px var(--pad) 12px; }
.feed::before { content: ""; flex: 1 0 0; }   /* kısa konuşmada mesajlar yazma çubuğunun üstünde durur */
.msg { max-width: 82%; padding: 10px 14px; border-radius: 18px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15.5px; line-height: 1.45; }
.msg.new { animation: rise .2s var(--ease); }
.msg.me { align-self: flex-end; background: var(--acc); color: var(--acc-ink); border-bottom-right-radius: 6px; font-weight: 500; }
.msg.me a { color: var(--acc-ink); text-decoration: underline; }
.msg.bot { position: relative; align-self: flex-start; max-width: calc(90% - 36px); margin-left: 36px; background: var(--surface); border-top-left-radius: 6px; }
/* Jarvis'in her cevabının yanında küçük küresi; beklerken döner */
.msg.bot::before { content: ""; position: absolute; left: -36px; top: 0; width: 28px; height: 28px; border-radius: 50%;
  background: var(--surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='9' fill='none' stroke='%233D3649' stroke-width='2' stroke-dasharray='1.6 2.6'/%3E%3Cpath d='M12 3a9 9 0 0 1 9 9' fill='none' stroke='%23B9A4FF' stroke-width='2.4' stroke-linecap='round'/%3E%3Ccircle cx='12' cy='12' r='3' fill='%23B9A4FF'/%3E%3C/svg%3E") center / 18px no-repeat; }
.msg.bot.wait { color: var(--text-2); }
.msg.bot.wait::before { animation: spin 1s linear infinite; }
.msg b, .msg strong { font-weight: 600; }
.msg code { font: 13.5px ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: var(--acc); }
.msg.me code { color: var(--acc-ink); }
.day { align-self: center; padding: 2px 0; font-size: 12px; color: var(--text-3); }

/* ---------- günün özeti: Jarvis'in bugünkü ilk mesajı ---------- */
.brief { display: flex; flex-direction: column; gap: 12px; }
.brief .msg { white-space: normal; width: min(calc(100% - 36px), 440px); max-width: none; padding: 12px; }
.bhi { margin: 0 2px 10px; }
.bcard { background: var(--surface-2); border-radius: 14px; padding: 0 12px; }
button.brow { display: flex; width: 100%; min-height: 58px; align-items: center; gap: 10px; padding: 9px 0; border: 0; border-radius: 0; background: none;
  text-align: left; font-weight: 400; }
button.brow + button.brow { border-top: 1px solid var(--line-2); }
button.brow:hover { border-color: var(--line-2); background: none; }
button.brow:hover .bt b { color: var(--acc); }
.brow svg.i { width: 18px; height: 18px; color: var(--acc); }
.bt { flex: 1 1 auto; min-width: 0; }
.bt b { display: block; font-size: 14.5px; font-weight: 600; line-height: 19px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color .15s var(--ease); }
.bs { display: block; font-size: 12.5px; line-height: 17px; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bv { flex: 0 0 auto; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }
.bv.soon, .bv.now { color: var(--acc); }
.bv.late { color: var(--red); }

#micState { flex: 0 0 auto; width: 100%; max-width: calc(var(--col) + 24px); margin: 0 auto; padding: 0 16px 6px; font-size: 13px; line-height: 1.4; color: var(--text-2); }
#micState:empty { display: none; }
/* Otobüs ve Tramvay: sohbetin parçası, yazma çubuğunun hemen üstünde hep görünür (bölüm açıkken de) */
.near { flex: 0 0 auto; display: flex; gap: 8px; width: 100%; max-width: calc(var(--col) + 24px); margin: 0 auto;
  padding: 2px max(12px, env(safe-area-inset-right)) 2px max(12px, env(safe-area-inset-left)); }
.composer { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; width: 100%; max-width: calc(var(--col) + 24px); margin: 0 auto;
  padding: 4px max(12px, env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); }
.pill { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; height: 52px; padding: 0 4px 0 4px; background: var(--surface); border: 1px solid var(--line); border-radius: 26px;
  transition: border-color .15s var(--ease); }
.pill:focus-within { border-color: var(--acc-line); }
.pill input[type=text] { flex: 1 1 auto; min-height: 44px; border: 0; background: none; padding: 0 12px; }
.send { flex: 0 0 auto; width: 44px; min-height: 44px; padding: 0; border: 0; background: none; color: var(--acc); }
.send:hover { background: var(--acc-dim); }
.mic { flex: 0 0 auto; width: 52px; height: 52px; min-height: 52px; padding: 0; border-radius: 50%; background: var(--acc); border-color: var(--acc); color: var(--acc-ink);
  touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.mic:hover { background: #CBBAFF; border-color: #CBBAFF; }
.mic svg.i { width: 24px; height: 24px; stroke-width: 2; }
.mic.rec { background: var(--red); border-color: var(--red); animation: rec 1.1s ease-in-out infinite; }
@keyframes rec { 50% { box-shadow: 0 0 0 8px rgba(255, 138, 128, .2); } }
body.talking .mic:not(.rec) { box-shadow: 0 0 0 4px var(--acc-dim); }

/* ---------- bölüm sayfası: telefonda sohbetin üstüne gelir, geniş ekranda sağda durur ---------- */
.sheet { position: absolute; inset: 0; z-index: 30; display: none; overflow-y: auto; overscroll-behavior: contain; background: var(--bg); }
body[data-view=sheet] .sheet { display: block; animation: rise .22s var(--ease); }
.sheetbar { position: sticky; top: 0; z-index: 2; padding: 2px var(--pad) 2px; background: var(--bg); }
.backbtn { position: relative; min-height: 44px; padding: 0 14px 0 6px; gap: 2px; border-color: transparent; background: none; color: var(--acc); font-weight: 600; }
.backbtn:hover { border-color: transparent; background: var(--acc-dim); }
.backbtn .bl-d { display: none; }
.backbtn.unread::after { content: ""; position: absolute; top: 8px; right: 4px; width: 9px; height: 9px; border-radius: 50%; background: var(--acc); }
.sheetin { padding: 2px max(16px, calc((100% - var(--col)) / 2)) 36px; }
.panel { display: none; min-width: 0; }
.panel.active { display: block; }
.panel h2 { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 4px 0 16px; min-height: 36px; font: 700 26px/1.2 var(--sans); letter-spacing: -.01em; }
.count { display: inline-flex; align-items: center; gap: 10px; font-size: 13px; font-weight: 500; letter-spacing: 0; color: var(--text-2); white-space: nowrap; }
.list { list-style: none; margin: 0; padding: 0 14px; background: var(--surface); border-radius: 18px; }
.row { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 12px; align-items: baseline; padding: 13px 0; border-top: 1px solid var(--line); }
.row:first-child { border-top: 0; }
.when { font-size: 13px; font-weight: 600; color: var(--text-2); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.what { min-width: 0; overflow-wrap: anywhere; }
.sub { display: block; margin-top: 2px; font-size: 13.5px; line-height: 1.45; color: var(--text-2); }
.kind { display: block; margin-bottom: 2px; font-size: 11px; font-weight: 700; letter-spacing: .08em; color: var(--text-3); }
.row.past { opacity: .45; }
.row.now .when { color: var(--acc); }
.row.late .when { color: var(--red); }
.tag { display: inline-block; margin-left: 8px; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: .04em; vertical-align: 2px; }
.tag.late { background: rgba(255, 138, 128, .16); color: var(--red); }
.tag.soon { background: rgba(255, 197, 107, .16); color: var(--amber); }
.empty { padding: 16px; font-size: 15px; color: var(--text-2); background: var(--surface); border-radius: 18px; }
.subhead { margin: 22px 4px 10px; font-size: 12px; font-weight: 700; letter-spacing: .08em; color: var(--text-3); }
.toast { min-height: 20px; margin-top: 10px; font-size: 14px; color: var(--text-2); }
.toast:empty { min-height: 0; margin: 0; }
#menu li { padding: 12px 0; border-top: 1px solid var(--line); }
#menu li:first-child { border-top: 0; }

/* Aklımda, hatırlatmalar, mailler */
.akform { display: flex; gap: 8px; margin-bottom: 14px; }
.akform input { flex: 1 1 auto; }
#aklimda { padding: 0 14px; background: var(--surface); border-radius: 18px; }
#aklimda .empty { padding: 16px 0; background: none; }
.ak { display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 6px 0; border-top: 1px solid var(--line); }
.ak:first-child { border-top: 0; }
.ak .tick { position: relative; flex: 0 0 auto; width: 26px; height: 26px; min-height: 26px; padding: 0; border-radius: 50%; border: 2px solid var(--line-2); background: none; font-size: 13px; color: transparent; }
.ak .tick::after { content: ""; position: absolute; inset: -10px; }
.ak .tick:hover { color: var(--acc); border-color: var(--acc-line); }
.ak.done .tick { background: var(--acc); border-color: var(--acc); color: var(--acc-ink); }
.ak .txt { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.ak.done .txt { text-decoration: line-through; color: var(--text-3); }
.ak .age { flex: 0 0 auto; font-size: 12px; color: var(--text-3); }
.rem { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.datebox { margin-bottom: 18px; }
.datebox .subhead { margin-top: 0; }
.mail b { display: block; font-weight: 600; }
.mailpre { margin-top: 6px; font-size: 14px; color: var(--text-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mail .mini { margin-top: 10px; }
.mailtext { margin-top: 10px; padding: 12px 14px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; line-height: 1.6;
  background: var(--surface-2); border-radius: 12px; max-height: 60vh; overflow-y: auto; }

/* bilgisayar */
.pcbox { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; padding: 14px 16px; background: var(--surface); border-radius: 18px; }
.actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.actions button { min-height: 54px; border-radius: 16px; }

/* anı defteri kartı */
.anibox { display: flex; gap: 18px; align-items: center; margin-bottom: 14px; padding: 16px; background: var(--surface); border-radius: 18px; }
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

/* ---------- giriş ve "bulundu" ---------- */
.gate { position: fixed; inset: 0; overflow-y: auto; display: grid; align-content: center; justify-items: center; gap: 8px; padding: 24px; text-align: center; }
.gorb { width: 76px; height: 76px; margin-bottom: 18px; border-radius: 50%; background: var(--surface); display: grid; place-items: center; }
.gorb .orb { width: 56px; height: 56px; }
.gate h1 { margin: 0; font: 700 26px/1.2 var(--sans); }
.gate p { margin: 6px 0 0; max-width: 380px; color: var(--text-2); }
.gate form { display: flex; gap: 8px; width: 100%; max-width: 380px; margin-top: 18px; }
.gate input { flex: 1 1 auto; text-align: center; font-weight: 600; letter-spacing: .18em; text-transform: uppercase; }
/* Bağlanırken: giriş kayıtlı, kod kutusu gizli */
.gate .wait-only { display: none; }
.gate.wait .wait-only { display: block; }
.gate.wait .login-only { display: none; }
.gate #gateRetry { margin-top: 18px; }
.found { position: fixed; inset: 0; z-index: 90; display: grid; place-content: center; gap: 12px; padding: 24px; text-align: center; background: rgba(20, 18, 24, .96); }
.found b { font: 700 30px var(--sans); color: var(--acc); }
.found span { color: var(--text-2); }

/* ---------- Anı defteri: sayfaları çevrilen kâğıt defter ---------- */
.bookwrap { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
  padding: calc(10px + env(safe-area-inset-top)) 12px calc(12px + env(safe-area-inset-bottom)); overflow: hidden;
  background: radial-gradient(900px 700px at 50% 45%, #221d2b, var(--bg) 70%); }
.bookwrap.show { animation: bookin .35s var(--ease); }
@keyframes bookin { from { opacity: 0; transform: scale(.97); } }
.booktop, .bookbar { width: min(100%, 520px); display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.booktop { font-size: 12px; font-weight: 700; letter-spacing: .14em; color: var(--text-2); }
.quick { display: flex; gap: 6px; }
.bookbar input { flex: 1 1 auto; accent-color: #B9A4FF; }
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
.polaroid::before { left: -14px; transform: rotate(-32deg); background: rgba(185, 164, 255, .45); }
.polaroid::after { right: -14px; transform: rotate(30deg); background: rgba(255, 197, 107, .45); }
.pcap { position: relative; max-height: 3.4em; overflow: hidden; overflow-wrap: anywhere; font: 500 25px/1.12 "Caveat", cursive; text-align: center; color: #2f2620; }
.pnum { position: absolute; bottom: 10px; right: 16px; font: 500 18px "Caveat", cursive; color: #9a8570; }
.pdel { position: absolute; top: 8px; right: 8px; z-index: 2; background: rgba(255, 255, 255, .55); color: #8a5a4a; border: 1px solid rgba(138, 90, 74, .35); }
.pdel.warn { background: #fff; color: #c0392b; border-color: #c0392b; }
.pend { justify-content: center; gap: 14px; text-align: center; }
.pend .big2 { position: relative; font: 700 34px/1.1 "Caveat", cursive; color: #4b3a2e; }
.pend button { position: relative; color: #4a3a86; border-color: rgba(74, 58, 134, .4); background: rgba(255, 255, 255, .55); }
.cover { background: radial-gradient(120% 90% at 30% 20%, #2a2335, #120f17 70%); color: var(--acc); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; text-align: center; }
.cover::before { content: ""; position: absolute; inset: 14px 14px 14px 22px; border: 1px solid rgba(185, 164, 255, .3); border-radius: 3px; pointer-events: none; }
.cover::after { background: linear-gradient(to right, rgba(0, 0, 0, .45), rgba(0, 0, 0, 0) 9%) !important; opacity: 1 !important; }
.cover .crest { width: 84px; height: 84px; border-radius: 50%; border: 1px solid var(--acc-line); display: grid; place-items: center; font: 700 30px var(--sans); color: var(--text); }
.cover h3 { margin: 0; font: 700 17px var(--sans); letter-spacing: .26em; color: var(--text); }
.cover p { margin: 0; font: 500 26px "Caveat", cursive; color: #ddd2ff; }
.cover .meta { font-size: 12px; font-weight: 600; letter-spacing: .1em; color: var(--text-2); }
.pback { justify-content: center; }
.pback .mark { position: relative; font: 700 56px var(--sans); color: rgba(75, 58, 46, .08); }

/* ---------- geniş ekran: sohbet ortada, bölüm sayfası sağda yan panel ---------- */
@media (min-width: 1000px) {
  body[data-view=sheet] #app { right: 460px; }
  .sheet { position: fixed; top: 0; right: 0; bottom: 0; left: auto; width: 460px; border-left: 1px solid var(--line); background: var(--side); }
  body[data-view=sheet] .sheet { animation: none; }
  .sheetbar { padding: calc(8px + env(safe-area-inset-top)) 14px 2px; background: var(--side); }
  .sheetin { padding: 2px 20px 36px; }
  .backbtn .bl-m { display: none; }
  .backbtn .bl-d { display: inline; }
  #app { left: 232px; }
  .chips { position: fixed; top: 0; bottom: 0; left: 0; width: 232px; flex-direction: column; gap: 2px; overflow-x: hidden; overflow-y: auto;
    padding: calc(20px + env(safe-area-inset-top)) 12px 16px; border-right: 1px solid var(--line); background: var(--side); }
  .chips::before { content: "Bölümler"; padding: 0 12px 10px; font-size: 12px; font-weight: 700; letter-spacing: .08em; color: var(--text-3); }
  .chips .chip { justify-content: flex-start; min-height: 44px; border-color: transparent; background: none; border-radius: 12px; }
  .chips .chip:hover { background: var(--surface); border-color: transparent; }
  .chips .chip.on { background: var(--acc-dim); border-color: transparent; }
  .chips .chip .badge, .chips .chip .dot { margin-left: auto; }
}
/* "Hareketi azalt" açıkken geçişler ve açılma efektleri durur; Jarvis'in kendi yavaş dönüşleri sürer. */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: .01ms !important; }
  .msg.new, .sheet, .syspanel, .bookwrap.show, .mic.rec, body[data-view=sheet] .sheet { animation: none !important; }
}
</style>
</head>
<body data-view="chat">
<div id="gate" class="gate hidden">
  <div class="gorb"><svg class="orb" viewBox="0 0 40 40" aria-hidden="true"><circle class="o-ring" cx="20" cy="20" r="15"/><g class="o-spin"><path class="o-arc" d="M20 5a15 15 0 0 1 15 15"/></g><circle class="o-core" cx="20" cy="20" r="4.5"/></svg></div>
  <h1 class="login-only">Jarvis'e giriş</h1>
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
      <button type="button" class="core" id="core" aria-label="Jarvis'le sesli konuş" title="Dokun ve konuş; Jarvis susunca cevaplar"><svg class="orb" viewBox="0 0 40 40" aria-hidden="true"><circle class="o-ripple" cx="20" cy="20" r="9"/><circle class="o-ring" cx="20" cy="20" r="15"/><g class="o-spin"><path class="o-arc" d="M20 5a15 15 0 0 1 15 15"/></g><circle class="o-core" cx="20" cy="20" r="4.5"/></svg></button>
      <div class="who">
        <h1>Jarvis</h1>
        <div class="state" aria-live="polite"><span class="dot" id="dotLive"></span><span id="coreState">Bağlanıyor</span></div>
      </div>
      <details class="sys" id="sys">
        <summary aria-label="Menü ve ayarlar"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16"/><path d="M4 16h16"/></svg></summary>
        <div class="syspanel">
          <div class="sysrow"><span class="dot" id="dotCanvas"></span>Canvas</div>
          <div class="sysrow"><span class="dot" id="dotPc"></span>Bilgisayar</div>
          <hr>
          <button type="button" id="notify">Bildirimler</button>
          <button type="button" id="voiceReply" class="keep">Sesli cevap: açık</button>
          <button type="button" id="voicePick" class="keep" title="Türkçe sesler arasında geçer">Ses: otomatik</button>
          <button type="button" id="findPhone">Telefonumu bul</button>
          <button type="button" id="refresh">Yenile</button>
          <p class="foot" id="foot"></p>
        </div>
      </details>
    </div>
  </header>

  <div class="stage">
    <nav class="chips" aria-label="Bölümler">
      <button type="button" class="chip" data-go="s-bugun"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M8 3v4"/><path d="M16 3v4"/></svg>Dersler</button>
      <button type="button" class="chip" data-go="s-odev"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 14l2 2 4-4"/></svg>Ödevler<span class="badge" id="nOdev"></span></button>
      <button type="button" class="chip" data-go="s-yakin"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9 2h6"/></svg>Yaklaşanlar</button>
      <button type="button" class="chip" data-go="s-hatir"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>Hatırlatmalar<span class="badge" id="nHatir"></span></button>
      <button type="button" class="chip" data-go="s-mail"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>Mailler</button>
      <button type="button" class="chip" data-go="s-akl"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h10"/><path d="M10 12h10"/><path d="M10 18h10"/><path d="M4 6l1.2 1.2L7 5"/><path d="M4 12l1.2 1.2L7 11"/><path d="M4 18l1.2 1.2L7 17"/></svg>Aklımda<span class="badge" id="nAkl"></span></button>
      <button type="button" class="chip" data-go="s-yemek"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v18"/><path d="M4 3v5a3 3 0 0 0 6 0V3"/><path d="M17 21V3c-2.2 0-3.5 2.6-3.5 6.5S15 14 17 14"/></svg>Yemek</button>
      <button type="button" class="chip" data-go="s-pc"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8"/><path d="M12 16v4"/></svg>Bilgisayar<span class="dot" id="nPc"></span></button>
      <button type="button" class="chip" data-go="s-ani"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/></svg>Anı defteri</button>
    </nav>

    <main class="feed" id="chatlog" aria-live="polite">
      <div class="brief hidden" id="brief">
        <div class="day" id="briefDay">Bugün</div>
        <div class="msg bot"><p class="bhi" id="briefHi">Günün özeti:</p><div class="bcard" id="briefRows"></div></div>
      </div>
    </main>

    <section class="sheet" id="sheet" aria-label="Bölüm">
      <div class="sheetbar"><button type="button" class="backbtn" id="back" aria-label="Sohbete dön"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span class="bl-m">Sohbet</span><span class="bl-d">Kapat</span></button></div>
      <div class="sheetin">
        <section class="panel" id="s-bugun"><h2>Dersler <span class="count" id="cLessons"></span></h2><div id="lessons"></div></section>
        <section class="panel" id="s-odev"><h2>Ödevler <span class="count" id="cHomework"></span></h2><div id="homework"></div></section>
        <section class="panel" id="s-yakin"><h2>Yaklaşanlar <span class="count" id="cUpcoming"></span></h2><div id="upcoming"></div></section>
        <section class="panel" id="s-hatir"><h2>Hatırlatmalar <span class="count"><span id="cReminders"></span><button type="button" class="mini" id="addReminder">+ Ekle</button></span></h2><div id="reminders"></div></section>
        <section class="panel" id="s-mail"><h2>Son mailler <span class="count" id="cMails"></span></h2><div id="mails"></div></section>
        <section class="panel" id="s-akl"><h2>Aklımda <span class="count" id="cAklimda"></span></h2>
          <form class="akform" id="akForm" autocomplete="off">
            <input type="text" id="akInput" placeholder="Aklında kalsın: süt al, kitabı iade et…" maxlength="300" aria-label="Aklımda listesine ekle">
            <button type="submit">Ekle</button>
          </form>
          <div class="toast" id="akState" aria-live="polite"></div>
          <div id="aklimda"></div>
        </section>
        <section class="panel" id="s-yemek"><h2>Yemekhane</h2><div id="menu"></div></section>
        <section class="panel" id="s-pc"><h2>Bilgisayar</h2>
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

  <div id="micState" aria-live="polite"></div>
  <div class="near" aria-label="Yakınımdaki duraklar">
    <button type="button" class="chip" id="bus" title="Yakınımdaki durağa gelen otobüsler (konumunu bir kez kullanır)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14"/><path d="M8 18v3"/><path d="M16 18v3"/></svg>Otobüs</button>
    <button type="button" class="chip" id="tram" title="Yakınımdaki tramvay durağı (konumunu bir kez kullanır)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8"/><path d="M12 2v4"/><rect x="6" y="6" width="12" height="12" rx="3"/><path d="M6 12h12"/><path d="M9 18l-2 3"/><path d="M15 18l2 3"/></svg>Tramvay</button>
  </div>
  <form class="composer" id="chatForm" autocomplete="off">
    <div class="pill">
      <input type="text" id="chatInput" placeholder="Jarvis'e yaz…" maxlength="1000" aria-label="Jarvis'e mesaj" enterkeyhint="send">
      <button type="submit" class="send" aria-label="Gönder"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5"/><path d="M5.5 11.5L12 5l6.5 6.5"/></svg></button>
    </div>
    <button type="button" id="mic" class="mic" aria-label="Basılı tut ve konuş" title="Basılı tut ve konuş (ya da dokun, konuş, Jarvis susunca cevaplar)"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M18.5 11a6.5 6.5 0 0 1-13 0"/><path d="M12 17.5V21"/></svg></button>
  </form>
</div>
<div class="bookwrap hidden" id="book" role="dialog" aria-modal="true" aria-label="Anı defteri">
  <div class="booktop"><span id="bookPos">ANI DEFTERİ</span><span class="quick"><button type="button" class="mini" id="bookSound" aria-label="Sayfa sesi">Ses açık</button><button type="button" class="mini" id="bookClose">Kapat</button></span></div>
  <div class="stage2" id="stage"><div class="book" id="bookPages"></div></div>
  <div class="bookbar"><button type="button" class="mini" id="bookPrev" aria-label="Önceki sayfa">‹</button><input type="range" id="bookRange" min="0" max="0" value="0" aria-label="Sayfaya git"><button type="button" class="mini" id="bookNext" aria-label="Sonraki sayfa">›</button></div>
  <div class="bookhint">Sayfayı parmağınla çevir ya da kenarına dokun</div>
</div>
<div class="found hidden" id="found" role="status"><b>Bulundu</b><span>Bildirimler durdu.</span></div>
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
  function wide() { return Boolean(window.matchMedia && window.matchMedia("(min-width: 1000px)").matches); }
  var view = "chat";

  // ---------- üstteki düğmelerde sayılar ----------
  function badge(id, n, tone) {
    var b = $(id);
    b.textContent = n ? String(n) : "";
    b.className = "badge" + (tone ? " " + tone : "");
  }
  function counts(data) {
    var hw = data.homework || [], late = hw.filter(function (h) { return h.overdue; }).length;
    badge("nOdev", hw.length, late ? "late" : "");
    badge("nHatir", (data.reminders || []).length);
    badge("nAkl", (data.aklimda || []).length);
  }

  // ---------- günün özeti: Jarvis'in bugünkü ilk mesajı, her satırı kendi bölümünü açar ----------
  var brief = $("brief"), lastData = null, KINDS = { tarih: "Tarih", hatirlatma: "Hatırlatma", fitness: "Fitness" };
  function briefRow(to, title, sub, value, tone) {
    var b = el("button", "brow");
    b.type = "button";
    var icon = document.querySelector(".chip[data-go=\"" + to + "\"] svg");
    if (icon && icon.cloneNode) b.appendChild(icon.cloneNode(true));
    var t = el("span", "bt");
    t.appendChild(el("b", null, title));
    if (sub) t.appendChild(el("span", "bs", sub));
    b.appendChild(t);
    if (value) b.appendChild(el("span", "bv" + (tone ? " " + tone : ""), value));
    b.addEventListener("click", function () { go(to, true); });
    return b;
  }
  function renderBrief(data) {
    if (data) lastData = data; else data = lastData;
    if (!data) return;
    var now = Date.now(), box = $("briefRows");
    box.textContent = "";
    $("briefDay").textContent = "Bugün · " + fDate.format(new Date(now));
    $("briefHi").textContent = (data.greeting || "Merhaba efendim") + ". Günün özeti:";

    var L = data.lessons || {}, today = L.today || [];
    var cur = today.filter(function (x) { return x.startMs <= now && now < x.endMs; })[0];
    var nxt = today.filter(function (x) { return x.startMs > now; })[0];
    var tom = L.next && L.next.lessons && L.next.lessons[0];
    var place = function (x) { return x.code + (x.room ? " · " + x.room : ""); };
    if (cur) box.appendChild(briefRow("s-bugun", place(cur), "Şu an · " + cur.end + "'e kadar", "Şimdi", "now"));
    else if (nxt) box.appendChild(briefRow("s-bugun", place(nxt), short(nxt.startMs) + " sonra", nxt.start, nxt.startMs - now < 36e5 ? "soon" : ""));
    else if (tom) box.appendChild(briefRow("s-bugun", place(tom), "Bugün ders kalmadı · " + L.next.label, tom.start));
    else box.appendChild(briefRow("s-bugun", "Bugün ders yok", "", ""));

    var hw = data.homework || [], late = hw.filter(function (h) { return h.overdue; }).length;
    var first = hw.filter(function (h) { return !h.overdue; })[0];
    if (first) box.appendChild(briefRow("s-odev", first.name, first.course + (late ? " · " + late + " ödev gecikti" : ""), short(first.due), first.due - now < 864e5 ? "soon" : ""));
    else if (late) box.appendChild(briefRow("s-odev", late + " ödev gecikti", hw[0].name, "Gecikti", "late"));
    else box.appendChild(briefRow("s-odev", data.canvas ? "Bekleyen ödev yok" : "Canvas'a şu an ulaşılamadı", "", ""));

    var up = (data.upcoming || [])[0];
    if (up) box.appendChild(briefRow("s-yakin", up.text, KINDS[up.kind] || "Yaklaşan", dayLabel(up.at) + (up.allDay ? "" : " " + fTime.format(new Date(up.at)))));

    var menu = data.menu || [];
    if (menu.length) box.appendChild(briefRow("s-yemek", menu.slice(0, 2).join(", "), "Yemekhane", ""));
    brief.classList.remove("hidden");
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

  var pcOnline = false, pcState = null;
  function renderPc(data) {
    var pc = data.pc;
    pcState = pc;
    pcOnline = Boolean(pc && pc.online);
    $("pcDot").className = "dot " + (pcOnline ? "on" : "off");
    $("dotPc").className = "dot " + (pcOnline ? "on" : "off");
    $("nPc").className = "dot" + (pc && pc.paired ? (pcOnline ? " on" : " off") : "");
    $("pcText").textContent = !pc || !pc.paired ? "Bağlı değil (Telegram'da /pc bağla)" : pcOnline ? "Çevrimiçi" : "Kapalı ya da uykuda";
    Array.prototype.forEach.call(document.querySelectorAll(".actions button"), function (b) { b.disabled = !pcOnline; });
    refreshState();
  }

  function render(data) {
    $("dotCanvas").className = "dot " + (data.canvas ? "on" : "off");
    renderLessons(data);
    renderHomework(data); renderUpcoming(data); renderReminders(data); renderAklimda(data); renderAni(data); renderMails(data); renderMenu(data); renderPc(data);
    counts(data);
    renderBrief(data);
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
  var drawing = false;   // geçmiş yeniden çizilirken mesajlar kayarak girmez, yalnızca yenileri
  function bubble(who, html, cls) {
    var m = el("div", "msg " + who + (cls ? " " + cls : "") + (drawing ? "" : " new"));
    if (who === "bot") m.appendChild(rich(html)); else m.textContent = html;
    $("chatlog").appendChild(m);
    if (who === "me") stick = true;   // yeni soru sorunca her zaman en alta
    keepBottom();
    return m;
  }
  function remember(who, text) {
    history.push({ w: who, t: text, at: Date.now() });
    history = history.slice(-60);
    try { localStorage.setItem(CHAT, JSON.stringify(history)); } catch (e) {}
  }
  // Günün özeti bugünkü ilk mesajın önüne konur: bugün henüz konuşulmadıysa en altta, açılışta ilk görülen şey olur
  function drawChat() {
    stick = true;
    var log = $("chatlog"), at = history.length;
    log.textContent = "";
    for (var i = 0; i < history.length; i++) if (isToday(history[i].at)) { at = i; break; }
    drawing = true;
    if (at > 0) log.appendChild(el("div", "day", "Önceki konuşmalar"));
    history.forEach(function (h, i) { if (i === at) log.appendChild(brief); bubble(h.w, h.t); });
    if (at === history.length) log.appendChild(brief);
    drawing = false;
    if (!history.length) bubble("bot", "Ne yapmamı istersin efendim? Örnek: <i>bu hafta beni ne bekliyor?</i>, <i>yarın 15:00'te kütüphaneyi hatırlat</i>, <i>bilgisayarı kilitle</i>");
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
    if (ev.key !== "Escape" || !$("book").classList.contains("hidden")) return;
    if ($("sys").open) $("sys").open = false;
    else if (view !== "chat") back();
  });

  // ---------- bölüm sayfaları: üstteki düğmeler ve özet kartının satırları açar ----------
  // Adres değişmez (gizli anahtar # kısmında durur); geçmişe yalnızca durum yazılır, telefonun geri hareketi çalışır.
  // Not: buradaki "history" sohbet geçmişi; tarayıcınınki window.history.
  function go(v, push) {
    if (v !== "chat" && !($(v) && $(v).classList.contains("panel"))) v = "chat";
    if (v === view) return;
    var from = view;
    if (!$("book").classList.contains("hidden")) closeBook();
    view = v;
    document.body.setAttribute("data-view", v === "chat" ? "chat" : "sheet");
    Array.prototype.forEach.call(document.querySelectorAll(".panel"), function (p) { p.classList.toggle("active", p.id === v); });
    Array.prototype.forEach.call(document.querySelectorAll(".chip[data-go]"), function (c) { c.classList.toggle("on", c.getAttribute("data-go") === v); });
    if ($("sys").open) $("sys").open = false;
    if (v === "chat") { $("back").classList.remove("unread"); keepBottom(); } else $("sheet").scrollTop = 0;
    if (push) {
      try {
        // Bir bölümden ötekine geçmek geçmişe yeni adım eklemez: geri hareketi hep sohbete döner
        if (from === "chat") window.history.pushState({ v: v }, ""); else window.history.replaceState({ v: v }, "");
      } catch (e) {}
    }
  }
  function back() {
    var st = window.history.state;
    if (st && st.v && st.v !== "chat") window.history.back(); else go("chat", false);
  }
  // Soru sorulunca cevap görünsün: telefonda açık bölüm kapanır (geniş ekranda yan panel açık kalır)
  function showChat() { if (view !== "chat" && !wide()) back(); }
  window.addEventListener("popstate", function (ev) { go(ev.state && ev.state.v ? ev.state.v : "chat", false); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-go]"), function (b) {
    b.addEventListener("click", function () { if (view === b.getAttribute("data-go")) back(); else go(b.getAttribute("data-go"), true); });
  });
  $("back").addEventListener("click", back);

  // ---------- Jarvis'in hâlleri: üstteki küre ve durum yazısı birlikte tepki verir ----------
  // talk: Jarvis sesli konuşuyor (küre "speak" gibi parlar ama okuma bitene kadar sürer)
  var J_LABEL = { listen: "Dinliyorum…", think: "Düşünüyorum…", speak: "Yanıtladı", talk: "Konuşuyor…" }, jTimer = null, isLive = false;
  function stateText() {
    var t = document.body.classList.contains("j-off") ? "Bağlantı yok" : isLive ? "Canlı" : "Bağlı";
    if (pcState && pcState.paired) t += " · bilgisayar " + (pcState.online ? "açık" : "kapalı");
    return t;
  }
  function jarvis(s) {
    clearTimeout(jTimer);
    document.body.classList.remove("j-listen", "j-think", "j-speak", "j-talk");
    if (s === "talk") document.body.classList.add("j-speak", "j-talk");
    else if (s !== "idle") document.body.classList.add("j-" + s);
    $("coreState").textContent = s === "idle" ? stateText() : J_LABEL[s];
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
        history = log;
        try { localStorage.setItem(CHAT, JSON.stringify(history)); } catch (e) {}
        drawChat();
        // Başka cihazdan yeni cevap geldiyse ve telefonda bir bölüm açıksa geri düğmesinde nokta yanar
        var last = history[history.length - 1];
        if (last && last.w === "bot" && view !== "chat" && !wide()) $("back").classList.add("unread");
      })
      .catch(function () {});
  }

  // ---------- sesli komut: kayıt tarayıcıda WAV'a (16 kHz, tek kanal) çevrilir, Jarvis yazıya çevirip cevaplar ----------
  var rec = null, recStart = 0, MAX_REC_MS = 60000, convo = null, voiceBusy = false;
  var END_SILENCE_MS = 1300, NO_SPEECH_MS = 8000, VAD_MIN = 0.012;
  var CONVO_HINT = "Konuşma modu: dinliyorum… Bitirmek için mikrofona dokun ya da \"teşekkürler\" de.";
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
    showChat();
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
        if (err.message === "yetki") return gate(RENEWED);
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
  // Üstteki küreye dokununca konuşma başlar; konuşurken dokununca biter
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
    showChat();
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
        if (err.message === "yetki") return gate(RENEWED);
        bubble("bot", "Jarvis'e ulaşılamadı, biraz sonra yeniden dener misin?");
      })
      .then(function () { pending--; });
  }
  $("chatForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var input = $("chatInput"), text = input.value.trim();
    if (!text) return;
    input.value = "";
    input.placeholder = "Jarvis'e yaz…";
    showChat();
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
      if (ev.data === "pong") return;
      var d = {};
      try { d = JSON.parse(ev.data); } catch (e) { return; }
      if (d.tip === "yenile") load();
      if (d.tip === "bulundu") note("Telefon bulundu, bildirimler durdu.");
      if (d.tip === "pc") renderPc({ pc: { paired: true, online: d.online } });
    };
    sock.onclose = function () {
      isLive = false;
      liveDot();
      refreshState();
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
    if (!("Notification" in window) || !("PushManager" in window)) { b.textContent = "Bildirimler"; return; }
    if (Notification.permission === "granted") {
      swReady.then(function (reg) { return reg && reg.pushManager.getSubscription(); }).then(function (sub) {
        b.textContent = sub ? "Bildirimler açık ✓" : "Bildirimleri aç";
      });
    } else if (Notification.permission === "denied") b.textContent = "Bildirimler kapalı";
    else b.textContent = "Bildirimleri aç";
  }
  $("notify").addEventListener("click", function () {
    var standalone = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    if (!("Notification" in window) || !("PushManager" in window)) {
      return note(standalone ? "Bu cihaz bildirimleri desteklemiyor (iOS 16.4 ve üstü gerekir)." : "Bildirimler için önce Safari'de paylaş düğmesinden Ana Ekrana Ekle'yi seç, sonra uygulamayı ana ekrandan aç.");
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
      note(r.ok ? "Bildirimler açıldı. Deneme bildirimi gönderildi." : "Bildirim kaydı olmadı.");
      notifyState();
    }).catch(function (err) {
      note(err.message === "izin" ? "Bildirim izni verilmedi. Ayarlar > Bildirimler > Jarvis'ten açabilirsin." : "Bildirimler açılamadı, biraz sonra yeniden dener misin?");
      notifyState();
    });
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

  var loading = false;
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
        $("app").classList.remove("hidden");
        render(data);
        online(true);
        syncChat();
      })
      .catch(function (err) {
        if (err.message === "yetki") { key = ""; return restore(RENEWED); }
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
  try { window.history.replaceState({ v: "chat" }, ""); } catch (e) {}
  // Özet kartındaki kalan süreler dakikada bir güncellenir (veri yeniden istenmez)
  setInterval(function () { if (!document.hidden) renderBrief(); }, 60000);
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
