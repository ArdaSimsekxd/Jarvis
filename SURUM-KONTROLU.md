# İlk sürüm kontrolü · 12 Aralık 2026

**Durum** — Otomatik testler geçti. Windows ve telefon ölçümleri ile gerçek panelde bir günlük kullanım henüz doğrulanmadı. İlk sürümün cihaz onayı açık.

## Doğrulama

Yerelde `python -m unittest discover tests` ile 110 Python testi, `cd worker && node --test` ile 460 Worker testi geçti. `git diff HEAD --check` hata vermedi. Aşağıdaki kontrollerde saat, cihaz ve dış hizmetler simüle edildi.

| Senaryo | Gözlenen sonuç | Test |
| --- | --- | --- |
| Eski fitness listesi, eksik Canvas | Görünen teslim korunuyor. Boş zaman önerilmiyor. | [Günüm](worker/test/gunum.test.js) |
| Hedef yazılamadı veya iki cihaz aynı anda yazdı | Hatalı kayıt başarı sayılmıyor. Eski sürüm yeni hedefi kapatamıyor. | [Hedef](worker/test/hedef.test.js) |
| İki panel, yeniden bağlantı, gece yarısı | Karşılama yalnız bir kez gösteriliyor. Türkiye günü değişince yeni oturum ayrılıyor. | [Bilgisayar](worker/test/pc.test.js) |
| Kısmi ödev yanıtı ve yıl geçişi | Muafiyet teslim sayılmıyor. Dünkü çalışma bugün tamamlanmış görünmüyor. | [Gün sonu](worker/test/gunsonu.test.js) |
| Panelde bir gün | Panelin sohbet adresine sabah hedef seçimi, öğlen adım tamamlama, akşam çalışma bildirimi ve iki özet gönderildi. | [Hafta](worker/test/hafta.test.js) |
| Windows ve iPhone ses akışı | İki tarayıcı profili için beşer turda tek başlangıç sayıldı. Kısa duraksama kaydı bölmedi. Söz kesme, ses oynatma ve ölçümü temizleme sınandı. | [Panel](worker/test/panel.test.js) |
| Ağ hatası ve yanıtsız istek | Yeni tur açılabiliyor. Otomatik tekrar yok. Geç gelen ses çalınmıyor. | [Panel](worker/test/panel.test.js) |

## Gerçek cihazda kalan kontroller

1. Panel menüsünde sesli cevabı aç. **Yanıt süresini ölç · 5 tur** düğmesine bas. Küreyle konuşma modunu başlat.
2. Her cihazda beş kısa konuşma turu yap. Bir turda cümlenin ortasında kısa duraksama ver. Bir diğerinde Jarvis konuşurken araya gir. Telefonda sesle araya girmeyi deneyeceksen kulaklık kullan ve ayarı aç.
3. Menüde görünen beş süreyi ve ortancayı kaydet. Araç son algılanan konuşma parçasından tarayıcının oynatma başlangıcına kadar geçen süreyi ölçer. Sesin hoparlörden çıkışını ayrıca dinleyerek kontrol et. Başlangıç olayı gelmezse o tur sayılmaz. Simülasyon süreleri cihaz ölçümü olarak kullanılmaz.
4. Ölçüm dışında yalnız bilgi isteyen bir soruyla bağlantıyı kesip geri getir. Yeniden konuşulabildiğini ve önceki isteğin kendiliğinden tekrarlanmadığını kontrol et. Gerçek bir işlem istendiğinde bağlantı koparsa tekrar göndermeden önce sonucu doğrula.
5. Normal bir günde sabah karşılama ve program, gün içinde “Şimdi ne yapayım?”, akşam “Günü kapat” ve “Haftayı değerlendir” akışını kontrol et. Aynı gün ikinci cihazda karşılama ve kayıtların tutarlılığını doğrula.

| Cihaz | Beş tur ve ortanca | Duraksama, söz kesme, ağ | Günlük kullanım |
| --- | --- | --- | --- |
| Windows | Ölçülmedi | Bekliyor | Bekliyor |
| Telefon | Ölçülmedi | Bekliyor | Bekliyor |

## Sınırlar ve maliyet

- Haftalık değerlendirme istek başına en fazla 21 çalışma kaydı ve bir etkin hedef okur. Yeni zamanlayıcı, Canvas isteği veya model çağrısı eklenmedi. Günlük çalışma kimlikleri ve cevapları sekiz gün saklanır. Önceden silinen veriler geri gelmez. Kapatılan hedefin geçmişi özette yer almaz.
- Ses ölçümü yalnızca sayfanın belleğinde süreleri tutar. Temizlemek veya sayfayı yenilemek ölçümleri siler. Ölçüm için ham ses veya metin kaydedilmez. Normal konuşma akışındaki yazıya çevirme, model, sohbet geçmişi ve seslendirme işlemleri sürer.
- Tarayıcı ses tamponu, ortam gürültüsü ve Bluetooth gecikmesi ölçümü etkileyebilir. Ağ kesildiğinde tarayıcının 75 saniyede beklemeyi bırakması sunucudaki işlemi geri almaz.
- Denenen otomatik senaryolarda açık hata kalmadı. Gerçek cihaz performansı, canlı hizmet maliyeti ve günlük kullanım doğrulanmadan hız veya sürüm onayı verilemez.
