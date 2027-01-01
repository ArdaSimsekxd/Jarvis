#!/usr/bin/env bash
# Jarvis botunu Cloudflare'e kurar ve Telegram'ı ona bağlar. GitHub Actions içinde çalışır.
# Repo herkese açık olduğu için kayıtlara hesap kimliği ya da adres yazmamaya dikkat eder.
set -euo pipefail

: "${CLOUDFLARE_API_TOKEN:?eksik}" "${TELEGRAM_BOT_TOKEN:?eksik}" "${TELEGRAM_CHAT_ID:?eksik}"

CF=https://api.cloudflare.com/client/v4
cf() { curl -sS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" "$@"; }
fail() { echo "::error::$1"; exit 1; }

echo "1/6 Cloudflare hesabı bulunuyor"
ACCOUNT=$(cf "$CF/accounts" | jq -r '.result[0].id // empty')
[ -n "$ACCOUNT" ] || fail "Cloudflare hesabı okunamadı. CLOUDFLARE_API_TOKEN doğru mu, hesap e-postası doğrulandı mı?"
echo "::add-mask::$ACCOUNT"
export CLOUDFLARE_ACCOUNT_ID="$ACCOUNT"

echo "2/6 Hatırlatma deposu hazırlanıyor"
KV=$(cf "$CF/accounts/$ACCOUNT/storage/kv/namespaces?per_page=100" | jq -r '.result[]? | select(.title=="jarvis") | .id')
if [ -z "$KV" ]; then
  KV=$(cf -X POST "$CF/accounts/$ACCOUNT/storage/kv/namespaces" -d '{"title":"jarvis"}' | jq -r '.result.id // empty')
fi
[ -n "$KV" ] || fail "KV deposu oluşturulamadı. Anahtar 'Edit Cloudflare Workers' şablonuyla mı üretildi?"
echo "::add-mask::$KV"
sed -i "s/__KV_ID__/$KV/" worker/wrangler.toml
# Kaldırılan alarm özelliğinden kalan kayıt (alarm saati ve Telegram kullanıcı adı) silinir; yoksa bir şey olmaz.
cf -X DELETE "$CF/accounts/$ACCOUNT/storage/kv/namespaces/$KV/values/alarm" >/dev/null || true

echo "3/6 workers.dev adresi hazırlanıyor"
SUB=$(cf "$CF/accounts/$ACCOUNT/workers/subdomain" | jq -r '.result.subdomain // empty')
if [ -z "$SUB" ]; then
  SUB="jarvis-${ACCOUNT:0:10}"
  cf -X PUT "$CF/accounts/$ACCOUNT/workers/subdomain" -d "{\"subdomain\":\"$SUB\"}" | jq -e '.success' >/dev/null \
    || fail "workers.dev adresi oluşturulamadı."
fi
echo "::add-mask::$SUB"

echo "4/6 Bot yükleniyor"
WEBHOOK_SECRET=$(printf '%s' "jarvis-webhook-$TELEGRAM_BOT_TOKEN" | sha256sum | cut -c1-48)
echo "::add-mask::$WEBHOOK_SECRET"
cd worker
npx --yes wrangler@4 deploy
# DISPATCH_TOKEN varsa bot zamanlayıcı olur: Canvas/mail kontrolünü ve sabah özetini kendisi başlatır.
[ -n "${DISPATCH_TOKEN:-}" ] || echo "::notice::DISPATCH_TOKEN girilmemiş; zamanlama GitHub'ın kendi (gecikebilen) zamanlayıcısında kalıyor."
# Boş olanlar yüklenmez; böylece o özellik bot tarafında "henüz kurulmamış" olarak görünür.
jq -n --arg TELEGRAM_BOT_TOKEN "$TELEGRAM_BOT_TOKEN" --arg TELEGRAM_CHAT_ID "$TELEGRAM_CHAT_ID" --arg WEBHOOK_SECRET "$WEBHOOK_SECRET" \
  --arg GH_TOKEN "${DISPATCH_TOKEN:-}" --arg CANVAS_TOKEN "${CANVAS_TOKEN:-}" --arg CANVAS_BASE_URL "${CANVAS_BASE_URL:-}" \
  --arg SCHEDULE "${DERS_PROGRAMI:-}" --arg BOOKED_USERNAME "${BOOKED_USERNAME:-}" --arg BOOKED_PASSWORD "${BOOKED_PASSWORD:-}" \
  --arg TAVILY_API_KEY "${TAVILY_API_KEY:-}" --arg TRACK17_KEY "${TRACK17_KEY:-}" --arg GOOGLE_TTS_KEY "${GOOGLE_TTS_KEY:-}" --arg SORUN_KEY "${SORUN_KEY:-}" \
  --arg PROFIL "${PROFIL:-}" --arg GROQ_API_KEY "${GROQ_API_KEY:-}" --arg GEMINI_API_KEY "${GEMINI_API_KEY:-}" --arg ANTHROPIC_API_KEY "${ANTHROPIC_API_KEY:-}" \
  --arg GMAIL_ADRES "${GMAIL_ADRES:-}" --arg GMAIL_UYGULAMA_SIFRESI "${GMAIL_UYGULAMA_SIFRESI:-}" --arg GOOGLE_TAKVIM_ICS "${GOOGLE_TAKVIM_ICS:-}" \
  '$ARGS.named | with_entries(select(.value != ""))' > "$RUNNER_TEMP/secrets.json"
npx --yes wrangler@4 secret bulk "$RUNNER_TEMP/secrets.json"
rm -f "$RUNNER_TEMP/secrets.json"
cd ..

echo "5/6 Telegram bota bağlanıyor"
TG="https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN"
curl -sS "$TG/setWebhook" \
  --data-urlencode "url=https://jarvis.$SUB.workers.dev/telegram" \
  --data-urlencode "secret_token=$WEBHOOK_SECRET" \
  --data-urlencode 'allowed_updates=["message"]' | jq -e '.ok' >/dev/null \
  || fail "Telegram webhook ayarlanamadı."

echo "6/6 Komut menüsü ayarlanıyor"
curl -sS "$TG/setMyCommands" -H "Content-Type: application/json" -d '{"commands":[
  {"command":"odevler","description":"Bekleyen ve geciken ödevler"},
  {"command":"calisma","description":"Akşam çalışma listesini yanıtla: /calisma 1 3"},
  {"command":"notlar","description":"Son girilen notlar"},{"command":"final","description":"Finalden kaç almalıyım"},{"command":"devamsizlik","description":"Devamsızlık hakkım ne kadar kaldı"},{"command":"harcama","description":"Harcama kaydet: /harcama 85 yemek"},{"command":"odeme","description":"Düzenli ödemeler: kira, fatura, abonelik"},{"command":"gorev","description":"Son tarihli, adım adım görevler"},{"command":"teslim","description":"Telefon bildirimlerinin ayarı"},{"command":"odak","description":"Süreli çalışma (odak) oturumu"},{"command":"varlik","description":"Şu an masada mı, derste mi, yolda mı"},{"command":"yedek","description":"Kayıtlarımın yedeğini gönder"},
  {"command":"dersler","description":"Bugünün dersleri"},
  {"command":"fitness","description":"Fitness randevusu: /fitness salı 13:00-14:30"},
  {"command":"hafiza","description":"Hafızana kaydettiklerin"},
  {"command":"not","description":"Hafızana kaydet: /not dolabım 45 numara"},
  {"command":"aklimda","description":"Saatsiz yapılacaklar: /aklimda süt al"},
  {"command":"ani","description":"Anı defteri: her güne bir fotoğraf"},
  {"command":"tarihler","description":"Mail ve duyurulardaki yaklaşan tarihler"},
  {"command":"firsatlar","description":"Sana uygun yarışma ve programlar"},
  {"command":"ara","description":"İnternette ara: /ara soru"},
  {"command":"ozetle","description":"Bağlantıdaki sayfayı özetle"},
  {"command":"arastir","description":"Derin araştırma: kaynaklı rapor"},
  {"command":"izle","description":"Konu izle: yeni gelişme olunca haber"},
  {"command":"sesli","description":"Sesli cevap ve sesli günün özeti"},
  {"command":"izin","description":"Sormadan yaptığım küçük işler"},
  {"command":"panel","description":"Jarvis paneli: her şey tek ekranda"},
  {"command":"durum","description":"Jarvis durumu: işler, yapay zekâ, bilgisayar"},
  {"command":"kota","description":"Bugünkü yapay zekâ kotası: kaç mesaj kaldı"},
  {"command":"hava","description":"Kayseri hava durumu: /hava yarın"},
  {"command":"kestirme","description":"iPhone tetikleyicileri: alarm, okul, ev"},
  {"command":"siri","description":"Hey Siri, Jarvis: Siri ile sesli sor"},
  {"command":"inisiyatif","description":"Jarvis kendiliğinden yazar: durum, simdi, kapat"},
  {"command":"takip","description":"Söylediğin planların takibi"},
  {"command":"cevre","description":"Kişiler, sözlerin, doğum günleri, son konuşmalar"},
  {"command":"pc","description":"Bilgisayarın: /pc kilitle, /pc ekran, /pc kayıp, /pc bağla"},
  {"command":"el","description":"Fiyat takibi, ürün ve bilet karşılaştırma, form"},
  {"command":"ekran","description":"Ekranımda ne var: /ekran bu hata ne diyor"},
  {"command":"kamera","description":"Bilgisayar kamerasına bak: elimdeki ne"},
  {"command":"dosya","description":"Ders dosyalarına sor: PDF ya da slayt gönder"},
  {"command":"rutin","description":"Tek sözle birkaç iş: film zamanı"},
  {"command":"pilot","description":"Bir uygulamayı senin yerine kullanır"},
  {"command":"kumanda","description":"Öndeki pencereyi sözle kullan"},
  {"command":"gmail","description":"Gmail: oku, cevap taslağı yaz"},
  {"command":"takvim","description":"Google Takvim etkinliklerin"},
  {"command":"deprem","description":"Son depremler ve deprem uyarısı"},
  {"command":"kargo","description":"Kargo takibi: /kargo takip-numarası"},
  {"command":"eczane","description":"Bu gece nöbetçi eczaneler (Kayseri)"},
  {"command":"otobus","description":"Otobüs kaç dakikada gelir: /otobus 7548"},{"command":"cikis","description":"Derse yetişmek için ne zaman çıkmalıyım"},
  {"command":"tramvay","description":"Tramvay kaç dakikada gelir: /tramvay ildem"},
  {"command":"kisilik","description":"Jarvis konuşma tarzı: aç ya da kapat"},
  {"command":"yeni","description":"Yeni sohbet: önceki konuşmayı unut"},
  {"command":"tanima","description":"Jarvis seni nasıl tanıyor"},
  {"command":"hatalar","description":"Yanlış anladığım mesajlar"},
  {"command":"bul","description":"Telefonumu bul: iPhone çalar"},
  {"command":"mailler","description":"Okul mailine gelen son mailler"},
  {"command":"yemek","description":"Bugünün yemek menüsü"},
  {"command":"hatirlat","description":"Hatırlatma ekle: /hatirlat 15:00 kütüphane"},
  {"command":"hatirlatmalar","description":"Bekleyen hatırlatmalar"},
  {"command":"sil","description":"Hatırlatma sil: /sil 1"},
  {"command":"yardim","description":"Bütün komutlar"}
]}' | jq -e '.ok' >/dev/null || echo "::warning::Komut menüsü ayarlanamadı (bot yine de çalışır)."

echo "Kurulum tamam."
