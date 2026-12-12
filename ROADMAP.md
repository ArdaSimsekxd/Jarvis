# JARVIS Master Plan

**Hedef** — Sabah bilgisayarını açtığında gününü toparlayabilmek, gün içinde karar verirken ikinci bir görüş almak ve akşam kaldığın yeri kaybetmeden günü kapatmak. Jarvis neyi bildiğini, hangi bilgiye ulaşamadığını ve bir öneriyi neden yaptığını açıkça söylemeli.

Bu dosya ilk sürümün iş listesidir. Başlangıç noktası [#142](https://github.com/ArdaSimsekxd/Jarvis/pull/142) sonrasındaki koddur. Bir özellik için kod bulunması kullanıcının cihazında etkin olduğu anlamına gelmez.

## Bugün hangi parçalar hazır?

| Alan | Mevcut dayanak | Eksik kalan bağlantı |
| --- | --- | --- |
| Günlük düzen | [Sabah özeti](jarvis/agents/morning_summary.py), [çalışma planı](jarvis/study_plan.py), [akşam değerlendirmesi](jarvis/study_review.py), [gün sonu](worker/src/gunsonu.js) | Günlük ve haftalık özetin gerçek panelde kontrolü |
| Gün içinde eşlik | [Günüm](worker/src/gunum.js), [inisiyatif](worker/src/inisiyatif.js), [takip](worker/src/takip.js) | Günde dört değerlendirme fırsatı var. Canlı kullanımda öneri tekrarlarını değerlendirmek gerekiyor. |
| Danışmanlık | [İkinci görüş](worker/src/karar.js), [sohbet](worker/src/sohbet.js), [profil](worker/src/tanima.js), [düzeltmeler](worker/src/hatalar.js) | Canlı modelin eksik bilgiyle nasıl davrandığı ve karşı görüşü nasıl tarttığı sınanmalı. |
| Cihazlar ve ses | [Windows ajanı](pc/jarvis_pc.py), [panel](worker/src/panel_page.js), [ses](worker/src/ses.js) | Bilgisayar bağlantısı ve ortak sohbet var. Yeniden bağlanma ile gerçek oturum başlangıcını ayırmak ve ses hızını cihazda ölçmek gerekiyor. |
| Güvenilirlik | [İşlem geçmişi](worker/src/islemler.js), [fitness](worker/src/fitness.js), [sağlık](worker/src/saglik.js), [kota](worker/src/kota.js) | Her yeni akışta eksik veri, bağlantı kaybı, çift tetikleme ve yanlış başarı bildirimi sınanmalı. |

## İlk sürümün sıralı görevleri

İşaretli satırlar bu daldaki kod ve testlerle tamamlanan işleri gösterir. Her PR ilgili satırı ve test kanıtını günceller. Gerçek cihaz gerektiren kontroller ayrıca işaretlenir.

### 1. Gün içinde rehberlik

- [x] **01 · Şimdi ne yapayım?** Panelde, Telegram'da ve sesli sohbette aynı soruya aynı programla aynı öneri verilir. 30 dakika isteyen kişiye daha uzun bir iş aralığı verilmez. Devam eden ders, spor, yaklaşan teslim ve eksik veri dikkate alınır. [Plan testleri](worker/test/gunum.test.js) ve [panel testleri](worker/test/panel.test.js).
- [x] **02 · Bilgisayara dönüş** — Kullanıcı açarsa Windows oturumunun ilk bağlantısında panelde son açık iş ve sıradaki etkinlik gösterilir. Bir ağ kesintisi veya aynı gün yeniden bağlanma ikinci bir karşılama üretmez. Panel kapalıysa bildirim gönderilmez. [Ajan](tests/test_pc_agent.py), [bağlantı](worker/test/pc.test.js) ve [panel](worker/test/panel.test.js) testleri geçti. İlk bağlantı ayrımı için Windows ajanı v5 gerekir. Fiziksel cihaz kontrolü 09. adımda.
- [x] **03 · Kaldığım yer** — “Burada bırakıyorum” ile bir sonraki adımı kullanıcı kaydeder. Telefondan ve bilgisayardan aynı satıra ulaşır. “Tamamlandı” sonrasında öneri kaybolur. Pencere başlıkları, dosyalar veya ekran görüntüleri kendiliğinden toplanmaz. [Cihazlar arası kayıt](worker/test/resume.test.js) ve [panelde çakışma](worker/test/panel.test.js) simülasyonları geçer. Fiziksel cihaz kontrolü 09. adımda.

### 2. Danışmanlık ve kişisel hedefler

- [x] **04 · İkinci görüş** — “Birlikte karar verelim” isteğinde Jarvis hedefi, seçenekleri, sakıncaları ve kendi önerisinin gerekçesini açıklar. Eksik kritik bilgiyi sorar. Testte kullanıcının fikri değişince yalnızca onu memnun etmek için gerekçesini değiştirmez. [Danışma testleri](worker/test/karar.test.js) sabit model yanıtları kullanır. Canlı modelin öneri kalitesi ayrıca değerlendirilecek.
- [x] **05 · Okul dışı hedefler** — Bir proje veya alışkanlık için haftalık hedef ve ilk adım seçilir. Kullanıcının aktif seçmediği eski projeler önerilmez. Aynı gün tamamlanan adım tekrar çıkmaz. [Hedef testleri](worker/test/hedef.test.js) proje ve alışkanlık ayrımını, hafta değişimini ve eşzamanlı kayıtları doğrular.
- [x] **06 · Faydalı inisiyatif** — “Bugün önerme” tüm isteğe bağlı rehber önerilerini Türkiye saatiyle ertesi güne kadar susturur. Kurulu hatırlatmalar ve işlem sonuçları iletilmeye devam eder. Aynı konu anahtarıyla gelen öneriler farklı sözcüklerle de engellenir. [İnisiyatif](worker/test/inisiyatif.test.js), [karşılama](worker/test/panel.test.js) ve [özet](tests/test_study_review.py) testleri bu davranışı sınar. Konu eşleştirmesi canlı modelde ayrıca değerlendirilecek.

### 3. Günü kapatma ve süreklilik

- [x] **07 · Gün sonu** — “Günü kapat” isteği ders çalışmasını ve kişisel hedefleri birlikte özetler. Tamamlanma kullanıcı beyanına veya doğrulanmış sonuca dayanır. Yanıtsız iş başarısız sayılmaz. Bilgisayarın kapanması engellenmez. [Gün sonu testleri](worker/test/gunsonu.test.js) akşam sırasını, yanıt düzeltmesini, kısmi Canvas verisini ve Türkiye gece yarısını sınar.
- [x] **08 · Haftalık değerlendirme** — İsteğe bağlı tek özette tamamlanan, ertelenen ve durumu bilinmeyen işler ayrılır. Jarvis gelecek hafta için tek değişiklik önerir. Uyku ve sağlık gibi ölçülmemiş bilgilerden sonuç çıkarmaz. [Hafta testleri](worker/test/hafta.test.js) yıl geçişini, eksik veriyi ve panel sohbetini kapsar.
- [ ] **09 · Cihazda ses ve süreklilik** — Windows ve telefonda beşer konuşma turunda son kelimeden ilk duyulan sese kadar süreyi ölç. Kısa duraksama, söz kesme ve ağ kopmasını dene. Ham ses veya konuşma içeriğini ölçüm kayıtlarına yazma.
- [ ] **10 · Sürüm kontrolü** — Python ve Worker testlerini çalıştır. Sahte hizmetlerle eskimiş fitness listesi, kısmi Canvas yanıtı, başarısız kayıt, çift bağlantı ve gece yarısını sınayarak sonuçları belgele. Panelde bir günlük akışı cihazda doğrula. Açık hata ve maliyetleri listele.

**09–10 durumu** — Ölçüm aracı ve otomatik testler hazır. Windows ve telefon üzerinde gerçek ölçümler ile canlı günlük akış bekliyor. [Sürüm kontrol raporu](SURUM-KONTROLU.md).

## Kapsam ve maliyet

- **01–03** mevcut Worker, panel ve Windows bağlantısıyla yapılabilir. İlk adımda yeni model çağrısı veya zamanlayıcı yok. Her sorguda mevcut takvim kaynakları ve Aklımda okunur. Önbellek boşsa Canvas isteği yapılabilir. Sesli kullanımda mevcut yazıya çevirme ve seslendirme maliyeti sürer.
- **04–06** için önce mevcut sohbet çağrısı ve inisiyatif saatleri kullanılır. Daha sık sorgulama eklemeden önce `/kota` ve `/inisiyatif` ile tüketim ve tekrarlar kontrol edilir. Kullanıcıya ait kararlar kendiliğinden işleme dönüşmez.
- **07–10** için öncelik mevcut akşam mesajıdır. Haftalık yorum ayrı model çağrısı gerektirirse kota yetersizken yalnız doğrulanmış sayılar sunulur. Cihaz denemesi ölçülmeden hız taahhüdü verilmez.

Gerçek maliyet kullanım miktarına ve bağlı hizmetlere göre değişir. Yeni ücretli servis, sürekli dinleme veya ek cihaz izleme bu plana dahil değildir. Bir hata veri kaybına ya da yanlış bir gerçek işleme yol açabiliyorsa sıradaki özellikten önce ele alınır.

**Bitiş ölçütü** — On görev doğrulandığında ilk sürüm kapanır. Yeni fikirler otomatik olarak listeye eklenmez. Sonraki kapsam kullanım deneyimine göre birlikte seçilir.
