import { PANEL_STYLE } from "./panel_stil.js";
import { PANEL_BODY } from "./panel_govde.js";
import { PANEL_JS_TEMEL } from "./panel_kod_temel.js";
import { PANEL_JS_AKIS } from "./panel_kod_akis.js";
import { PANEL_JS_IZGARA } from "./panel_kod_izgara.js";
import { PANEL_JS_DEFTER } from "./panel_kod_defter.js";
import { PANEL_JS_VERI } from "./panel_kod_veri.js";
import { PANEL_JS_SOHBET } from "./panel_kod_sohbet.js";
import { PANEL_JS_TEPKI } from "./panel_kod_tepki.js";
import { PANEL_JS_UYANDIRMA } from "./panel_kod_uyandirma.js";
import { PANEL_JS_SES } from "./panel_kod_ses.js";
import { PANEL_JS_CANLI } from "./panel_kod_canli.js";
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
${PANEL_STYLE}
</style>
</head>
<body data-view="chat" data-mode="panel">
${PANEL_BODY}
<script>
${PANEL_JS_TEMEL}
${PANEL_JS_AKIS}
${PANEL_JS_IZGARA}
${PANEL_JS_DEFTER}
${PANEL_JS_VERI}
${PANEL_JS_SOHBET}
${PANEL_JS_TEPKI}
${PANEL_JS_UYANDIRMA}
${PANEL_JS_SES}
${PANEL_JS_CANLI}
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
