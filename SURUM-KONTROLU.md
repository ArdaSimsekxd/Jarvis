# Sürüm kontrolü · 2 Ocak 2027

**Durum** — Otomatik testler geçti. Windows ve telefon ölçümleri, gerçek panelde bir günlük kullanım ve bildirimlerin cihazda teslimi henüz doğrulanmadı. İlk sürümün cihaz onayı açık. İlk sürüm kontrolünün 12 Aralık hâli git geçmişinde duruyor; bu sürüm ondan sonra eklenen akışları da kapsar ([yol haritası](ROADMAP.md), "İlk sürümden sonra eklenenler").

## Doğrulama

Yerelde `python -m unittest discover tests` ile 144 Python testi, `cd worker && node --test` ile 1060 Worker testi geçti. `git diff HEAD --check` ve `npx wrangler@4 deploy --dry-run` hata vermedi. Aşağıdaki kontrollerde saat, cihaz ve dış hizmetler simüle edildi.

| Senaryo | Gözlenen sonuç | Test |
| --- | --- | --- |
| Eski fitness listesi, eksik Canvas | Görünen teslim korunuyor. Boş zaman önerilmiyor. | [Günüm](worker/test/gunum.test.js) |
| Hedef yazılamadı veya iki cihaz aynı anda yazdı | Hatalı kayıt başarı sayılmıyor. Eski sürüm yeni hedefi kapatamıyor. | [Hedef](worker/test/hedef.test.js) |
| İki panel, yeniden bağlantı, gece yarısı | Karşılama yalnız bir kez gösteriliyor. Türkiye günü değişince yeni oturum ayrılıyor. | [Bilgisayar](worker/test/pc.test.js) |
| Kısmi ödev yanıtı ve yıl geçişi | Muafiyet teslim sayılmıyor. Dünkü çalışma bugün tamamlanmış görünmüyor. | [Gün sonu](worker/test/gunsonu.test.js) |
| Panelde bir gün | Panelin sohbet adresine sabah hedef seçimi, öğlen adım tamamlama, akşam çalışma bildirimi ve iki özet gönderildi. | [Hafta](worker/test/hafta.test.js) |
| Windows ve iPhone ses akışı | İki tarayıcı profili için beşer turda tek başlangıç sayıldı. Kısa duraksama kaydı bölmedi. Söz kesme, ses oynatma ve ölçümü temizleme sınandı. | [Panel](worker/test/panel.test.js) |
| Ağ hatası ve yanıtsız istek | Yeni tur açılabiliyor. Otomatik tekrar yok. Geç gelen ses çalınmıyor. | [Panel](worker/test/panel.test.js) |

### İlk sürümden sonra eklenen akışlar

| Senaryo | Gözlenen sonuç | Test |
| --- | --- | --- |
| Bildirim derste, gece ya da panel açıkken geldi | Kritik olan hemen gidiyor. Normal olan ders bitince ya da 07:00'de bırakılıyor, düşük öncelikliler tek özette birleşiyor, süresi geçen düşüyor. Telefonda panel görünürken yalnız kritik bildirim gidiyor; masaüstü panel telefonu susturmuyor. | [akilli_teslim](worker/test/akilli_teslim.test.js) |
| Bildirim hiçbir telefona ulaşmadı ya da teslim işi çöktü | Telegram'dan gidiyor; yalnız bilgisayar tarayıcısının alması yetmiyor. PcHub'daki teslim işi çökerse eski yol çalışıyor ve bildirim hemen gidiyor. | [app](worker/test/app.test.js), [varlik](worker/test/varlik.test.js) |
| Kayıt okunamadı ya da bozuk | Görev ve bütçe kaydının üstüne yazılmıyor, okuma hatası kullanıcıya söyleniyor. Görev numarası yeniden kullanılmıyor. | [gorev_kayip](worker/test/gorev_kayip.test.js), [kayit_guvenligi](worker/test/kayit_guvenligi.test.js) |
| Aynı anda gelen yazmalar, KV gecikmesi | Art arda iki kayıt kaybolmuyor; PcHub'daki yazmalar sıraya giriyor. | [kayit_guvenligi](worker/test/kayit_guvenligi.test.js) |
| İki soru aynı anda onay bekliyor | Ödeme ve görev soruları birbirini ezmiyor; yeni soru yalnız komut örnekleriyle gidiyor. Sesli kumandanın onayı başka bir sorunun yerine geçmiyor. | [gorev_takip](worker/test/gorev_takip.test.js), [odeme](worker/test/odeme.test.js), [kumanda](worker/test/kumanda.test.js) |
| Yedekten geri yükleme | Bozuk ya da bilinmeyen kayıt bütün dosyayı reddediyor, onaysız hiçbir şey yazılmıyor. Yarıda kalan geri yükleme söyleniyor; hemen sonra eklenen harcama kaybolmuyor. | [yedek](worker/test/yedek.test.js), [kayit_guvenligi](worker/test/kayit_guvenligi.test.js) |
| Dünya modelinin bir kaynağı okunamadı | Kaynak eksik yazılıyor, hata atılmıyor; dış istek ve yazma yapılmıyor. Boş vakit bilinmiyorsa görev gecikme kuralı susuyor. | [dunya](worker/test/dunya.test.js), [gorev_takip](worker/test/gorev_takip.test.js) |
| Son günleri yakın iki görev, cevapsız kalan adım | Görevler boş vakti birlikte paylaşıyor; tek tek sığıp birlikte sığmayan görev uyarı veriyor. Günü geçmiş adım akşam yeniden soruluyor. | [gorev_takip](worker/test/gorev_takip.test.js) |
| Okunan mail ya da sayfa yazısı bir işlem istedi | Ajan döngüsü yalnız kullanıcının istediği türde tek bir yazma seçebiliyor ve o da onaya gidiyor. Kota %70'in üstündeyken, bilinmezken ya da süre geçmişken döngü açılmıyor. | [ajan_dongu](worker/test/ajan_dongu.test.js) |
| Asıl model çöktü ya da kota doldu | Groq yedeğine okunan bilgi, fotoğraf ve taslak gitmiyor; yedek de yoksa eski mesaj gidiyor. Anlamsal arama hata, kota ya da süre dolunca kelime aramasına düşüyor. | [groq](worker/test/groq.test.js), [anlam](worker/test/anlam.test.js) |
| Bilgisayarda form, fiyat ve kumanda işleri | Form onayı yalnız açık komutla, riskli kumanda adımı ancak "evet"le ve bir kez gidiyor. Yarım anlaşılan cümle çalıştırılmıyor; sayfa yazısı kaçışlanıyor. | [el](worker/test/el.test.js), [kumanda](worker/test/kumanda.test.js) |

## Gerçek cihazda kalan kontroller

1. Panel menüsünde sesli cevabı aç. **Yanıt süresini ölç · 5 tur** düğmesine bas. Küreyle konuşma modunu başlat.
2. Her cihazda beş kısa konuşma turu yap. Bir turda cümlenin ortasında kısa duraksama ver. Bir diğerinde Jarvis konuşurken araya gir. Telefonda sesle araya girmeyi deneyeceksen kulaklık kullan ve ayarı aç.
3. Menüde görünen beş süreyi ve ortancayı kaydet. Araç son algılanan konuşma parçasından tarayıcının oynatma başlangıcına kadar geçen süreyi ölçer. Sesin hoparlörden çıkışını ayrıca dinleyerek kontrol et. Başlangıç olayı gelmezse o tur sayılmaz. Simülasyon süreleri cihaz ölçümü olarak kullanılmaz.
4. Ölçüm dışında yalnız bilgi isteyen bir soruyla bağlantıyı kesip geri getir. Yeniden konuşulabildiğini ve önceki isteğin kendiliğinden tekrarlanmadığını kontrol et. Gerçek bir işlem istendiğinde bağlantı koparsa tekrar göndermeden önce sonucu doğrula.
5. Normal bir günde sabah karşılama ve program, gün içinde “Şimdi ne yapayım?”, akşam “Günü kapat” ve “Haftayı değerlendir” akışını kontrol et. Aynı gün ikinci cihazda karşılama ve kayıtların tutarlılığını doğrula.
6. Bir ders gününde akıllı teslimi izle: derste gelen normal bildirimin ders bitince telefona düştüğünü, kritik bildirimin beklemediğini kontrol et. Akşam `/teslim` ile sayaçlara bak.
7. Telefonda bildirim aboneliği yokken bir bildirim tetikle ve Telegram'dan geldiğini doğrula. Bildirimleri gizleyen ama aboneliği duran bir telefon sunucudan fark edilemez; bunu elle kontrol et.

| Cihaz | Beş tur ve ortanca | Duraksama, söz kesme, ağ | Günlük kullanım | Bildirim teslimi |
| --- | --- | --- | --- | --- |
| Windows | Ölçülmedi | Bekliyor | Bekliyor | Bekliyor |
| Telefon | Ölçülmedi | Bekliyor | Bekliyor | Bekliyor |

## Sınırlar ve maliyet

- Haftalık değerlendirme istek başına en fazla 21 çalışma kaydı ve bir etkin hedef okur. Yeni zamanlayıcı, Canvas isteği veya model çağrısı eklenmedi. Günlük çalışma kimlikleri ve cevapları sekiz gün saklanır. Önceden silinen veriler geri gelmez. Kapatılan hedefin geçmişi özette yer almaz.
- Ses ölçümü yalnızca sayfanın belleğinde süreleri tutar. Temizlemek veya sayfayı yenilemek ölçümleri siler. Ölçüm için ham ses veya metin kaydedilmez. Normal konuşma akışındaki yazıya çevirme, model, sohbet geçmişi ve seslendirme işlemleri sürer.
- Tarayıcı ses tamponu, ortam gürültüsü ve Bluetooth gecikmesi ölçümü etkileyebilir. Ağ kesildiğinde tarayıcının 75 saniyede beklemeyi bırakması sunucudaki işlemi geri almaz.
- Dış hizmetler (Gemini ses tanıma, Groq, Claude, Gmail, Google Takvim, Tavily, Web Push servisleri) testlerde sahte yanıtlarla sınandı. Claude sohbeti anahtar eklenmediği için canlıda hiç denenmedi. Canlı davranış ve maliyet ayrıca doğrulanmalı.
- Denenen otomatik senaryolarda açık hata kalmadı. Gerçek cihaz performansı, canlı hizmet maliyeti ve günlük kullanım doğrulanmadan hız veya sürüm onayı verilemez.
