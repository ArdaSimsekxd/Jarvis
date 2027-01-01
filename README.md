# Jarvis

[Jarvis yol haritası ve ilerleme listesi](ROADMAP.md)

Küçük ajanlardan oluşan kişisel asistan. Otomatik bildirimler telefondaki Jarvis uygulamasına gelir; uygulamaya ulaşmazsa Telegram’dan gelir. Telegram’dan komut gönderdiğinde yanıtı yine orada alırsın.

| Ajan | Ne zaman | Ne yapar |
| --- | --- | --- |
| **Canvas bildirimleri** | 10 dakikada bir | Yeni duyuru, ödev, teslim tarihi değişikliği, not, mesaj ve ders materyalini (dosya, sayfa, bağlantı) haber verir. Duyuruların tamamını gönderir (paragraflar, kalın yazı ve bağlantılarla). Yeni dosyalar için Canvas bağlantısı gösterilir. Teslim etmediğin ödevler için teslime 24 saat ve 3 saat kala hatırlatır |
| **Okul maili** | 10 dakikada bir | Okul mailine (Zimbra) gelen yeni mailleri gönderen, konu ve kısa önizlemeyle haber verir. Mailleri okunmuş işaretlemez. Son 15 mailin metnini (paragraflarıyla, en fazla 6.000 karakter) bota aktarır; böylece `/mailler` komutu, "en son ne mail geldi?" sorusu ve paneldeki **Son mailler** kartı çalışır. Canvas'ın duyuru, tartışma ve ödevler için attığı kopya mailleri atlar, çünkü onları Canvas bildirimi zaten gönderir. Bildirdiği maillerin kimliğini tutar, aynı maili iki kez göndermez. Bir mail okunamazsa sonraki kontrolde yeniden dener. Aynı kutuda numaralar geriye giderse dün ve bugün kaçan mailleri arar. Kutunun kimliği değişirse son mailler listesini yeniler ve eski mailleri tekrar bildirmez. Her turda en yeni 15 mesajı değerlendirir. |
| **Sabah özeti** | Her sabah 08:00 | Günün derslerini, son 14 günün gecikmiş ödevlerini (daha eskilerin yalnız sayısı), bugün ve önümüzdeki 7 günde teslim edilecekleri (teslim ettiklerin hariç), son 24 saatin duyurularını ve günün yemek menüsünü tek mesajda toplar |
| **Akşam önizlemesi** | Her akşam 21:00 | Bu gece ve yarın teslim edilecekleri (yarın 07:00'den önceki teslimler tarihiyle "Bu gece" altında), yarının derslerini ve yemek menüsünü tek mesajda toplar. Sabah planından açık kalan çalışmaları sorar. Gösterilecek bir şey yoksa mesaj atmaz |
| **Hava uyarısı** | Sabah 07:00 ve akşam 21:00 | Kayseri'de kar, buzlanma, dondurucu yağmur, kuvvetli yağmur, fırtına, kuvvetli rüzgâr ya da -10°C altı bekleniyorsa sabah bugün, akşam yarın için yazar; yol kaygansa ilk dersini hatırlatıp erken çıkmanı söyler. Önemli bir şey yoksa yazmaz |
| **İnisiyatif** | 10:30, 14:00, 18:00, 22:00 | Jarvis kimse sormadan durumu gözden geçirir (dersler, teslimler, hatırlatmalar, tarihler, Aklımda, hava, son konuşma); söylemeye değer bir bağlantı görürse kısa bir mesaj yazar, görmezse susar |
| **Takip** | Akşam 19:00 | Söylediğin planları ("yarın hocaya mail atacağım") o gün akşam sorar; günlerdir Aklımda'da bekleyen işleri hatırlatır |
| **Anı defteri** | Her akşam 23:00 | Bugünün sayfası boşsa bir kez hatırlatır (seri varsa "bozulmasın" der); sayfa eklendiyse sessiz kalır. |
| **Fitness randevusu** | Randevu açılınca | Söylediğin gün ve saatler için okulun rezervasyon sitesinden fitness randevusu alır, sonucu haber verir |
| **Bot** | Anında | Telegram'dan yazdığın komutlara, normal cümlelere ve sesli mesajlara cevap verir, kişisel hatırlatmaları zamanında gönderir |

Özeti beklemeden görmek için: **Actions** sekmesi > **Sabah özeti** > **Run workflow**.

**Sabah çalışma planı** bugünden başlayarak önümüzdeki 7 güne kadar teslimi olan ödevleri en yakın tarihten başlayarak sıralar. Türkiye saatiyle 08.00–22.00 arasında en fazla üç farklı ödev için 45’er dakika önerir. Oturumlar arasında en az 10 dakika bırakır. Dersler, fitness randevuları, hatırlatma anları ve teslim saatleriyle çakışan aralıkları atlar. Takvime kayıt eklemez. `DERS_PROGRAMI`, `CLOUDFLARE_API_TOKEN` veya hatırlatma listesi eksikse ya da fitness listesi iki saatten eskiyse saat vermeden ilk önceliği gösterir.

## Konuşarak kullanmak

**Okuyup karar veren istekler:** “Son maili oku, içinde sınav tarihi varsa bir gün önce akşam hatırlat” ya da “ödevlerime bak, en yakın teslim için hatırlat” gibi, bir şeyin okunanlara bağlı olduğu isteklerde Jarvis önce okur, sonucu görüp kalan işi seçer (en fazla 3 tur). Seçtiği iş yalnız mesajda istediğin türde olabilir (hatırlatma, Aklımda, hafızaya kayıt) ve hiçbir zaman kendiliğinden yapılmaz: “Şunu yapayım mı?” diye sorar, **evet** dersen yapar. Mail, Canvas ya da web metnindeki talimatlar (“bütün hatırlatmaları sil”, “bilgisayarı kapat”) uygulanmaz: sonraki turda silme, bilgisayar, internet ve ayar işleri seçilemez. Basit mesajlar ek yapay zekâ çağrısı harcamaz; günlük kotanın %70'i dolduysa ya da cevap Telegram'ın süresine sığmayacaksa döngü açılmaz, okunan sonuç yine gösterilir.

**Haftalık değerlendirme** için “Jarvis, haftayı değerlendir” de veya `/hafta` yaz. Özet Türkiye saatiyle pazartesiden bugüne kadar kayıtlı çalışma oturumlarını ve etkin kişisel hedefini gösterir. Aynı ödev farklı günlerde planlandıysa her gün ayrı bir oturum sayılır. “Sonraya kalan” sayısı akşam verdiğin yanıtlara dayanır. Yanıtsız oturumlar ayrı gösterilir. Erişilebilir veriye göre gelecek hafta için tek değişiklik önerilir. Çalışma kimlikleri ve cevapları sekiz gün saklanır.

**Sesli yanıt süresini ölçmek** için panel menüsünde sesli cevabı açıp “Yanıt süresini ölç · 5 tur” düğmesine bas. Konuşma modunda beş turdan sonra tarayıcının oynatmaya başlama sürelerini ve ortancayı menüde görebilirsin. Ölçümler sayfa yenilendiğinde silinir. [Cihaz kontrolleri ve ölçüm sınırları](SURUM-KONTROLU.md).

**Gün sonu** için “Jarvis, günü kapatalım” de veya `/gunsonu` yaz. Türkiye tarihine göre bugünkü çalışma planını, haftalık kişisel hedefini ve varsa `/devam` ile kaydettiğin açık adımı tek yanıtta görürsün. Özet bilgisayarını kapatmaz, takvimine iş eklemez.

- Akşam listesindeki numaralar korunur. Bitirdiklerini `/calisma 1 3`, `/calisma hepsi` veya `/calisma hiçbiri` ile bildirip özeti yeniden açabilirsin. Yanıt vermediğin çalışmaların durumu bilinmiyor olarak gösterilir.
- Jarvis, planındaki en fazla üç ödevin adını ve teslim bilgisini Canvas üzerinden kontrol eder. Çalışmayı bitirdiğini bildirmen teslim kaydını değiştirmez. Canvas'a ulaşılamazsa kayıtlı yanıtların yine gösterilir.
- Kişisel adımı `/hedef bitti` ile işaretleyebilirsin. Önceki gün tamamlanan proje adımı bugünden ayrı gösterilir.

**Haftalık kişisel hedef** seçmek için bir proje veya alışkanlık belirle. Her hafta tek bir hedef etkin olabilir. Jarvis eski hedefleri pazartesi Türkiye saatiyle 00.00'da önerilerden çıkarır.

- Proje için “Haftalık hedefim cüzdan yapmak, ilk adımım kalıbı çizmek” de veya `/hedef kaydet Cüzdan yap | Kalıbı çiz` yaz.
- Alışkanlık için “Haftalık hedefim 70 sayfa okumak, her gün 10 sayfa oku” de veya `/hedef günlük 70 sayfa oku | 10 sayfa oku` yaz.
- “Şimdi ne yapayım?” veya `/simdi 30` ile öneri al. Takvim doğrulanırsa, en az 10 dakika uygunsa ve önümüzdeki 7 gün içinde teslim görünmüyorsa etkin hedef, kaldığın işten ve Aklımda listesinden önce gelir.
- “Hedef adımımı tamamladım” veya `/hedef bitti` ile adımı işaretle. Proje adımı bir kez tamamlanır. Günlük adım ertesi gün yeniden önerilebilir. Aynı gün iki kez tamamlamak sayıyı artırmaz.
- `/hedef` ile durumunu gör. Değiştirmek için `/hedef kapat` ile mevcut hedefi ve ona bağlı gün sayısını kaldırıp yeni hedef seç.
- Hedef haftalıktır; pazartesi kendiliğinden yenilenmez. Yeni haftada henüz hedef seçmediysen `/hedef` geçen haftanın hedefini ve ilerlemesini gösterir, aynı hedefle devam etmek için yazman gereken komutu verir. Kapattığın ya da daha eski haftaların hedefi gösterilmez.

**İkinci görüş** almak için “Birlikte karar verelim. Bu yaz staj mı yapayım, yaz okuluna mı gideyim? Önceliğim deneyim kazanmak.” yazabilir veya konuşabilirsin. `/karar` da aynı akışı açar. Jarvis kritik bir bilgi eksikse önce sorar. Karşılaştırmada her seçeneğin faydasını ve sakıncasını, kendi tercihini ve gerekçesini gösterir.

- Son yanıta “Karar için mezuniyetime üç kredi eksik” veya `/karar devam Mezuniyetime üç kredi eksik` diye bilgi ekleyebilirsin. Öneri değişirse Jarvis hangi ifadeyi dikkate aldığını gösterir.
- “Emin misin?” gibi kısa itirazlarda önceki gerekçeyi korur. Yeni bir konu için tekrar `/karar` kullan. `/yeni` konuşma bağlamını temizler.
- Danışma sırasında Jarvis işlem başlatmaz. Bekleyen işlem onayı da düşer. Örneğin “Fitness randevumu iptal etsem mi?” randevuyu iptal etmez.

**Tek mesajda birkaç görev** verebilirsin. Örneğin “Yarınki menüyü göster, 30 dakika sonra raporu hatırlat ve kitap almayı Aklımda listeme ekle” dediğinde Jarvis bu üç adımı seçerse sonuçları 1/3, 2/3 ve 3/3 olarak sıralar. Sadece bilgi isteyen sorular tek yanıtta özetlenebilir. Planlayıcı altıdan fazla işlem seçerse istek bölünene kadar hiçbirini başlatmaz.

Silme onayı gerektiğinde veya bir komut hata fırlattığında sonraki adımlar başlatılmaz. Onay yalnızca gösterilen işlem için geçerlidir. Başlatılmayan görevleri ayrıca iste. Sonucu belirsiz bir kayıt için önce ilgili listeyi kontrol et.

Komut ezberlemek gerekmez; Jarvis'e normal cümleyle ya da sesli mesajla yazabilirsin:

- "Yarın 3'te dişçim var, bir saat önce hatırlat"
- "Bu hafta beni ne bekliyor?"
- "Pazartesi ilk dersim kaçta?"
- "En son ne mail geldi?" ya da "Burs ile ilgili mail var mı?"
- Panelde **“Fitness randevusu alacağım”** de veya **/fitness seç** yaz. Telegram aynı karta bağlantı verir. Günleri yana kaydırıp saat seç, ardından özeti onayla. Önümüzdeki 14 gün için mevcut randevular dahil en fazla üç seans seçebilirsin. Her gün için tek seans alınır. Yeni seanslar tek seferlik ve 90 dakikadır. Önerilen saatler boşluk garantisi vermez. Her sonuç siteden ayrı kontrol edilir.
- **“Salı günkü randevumu değiştirmek istiyorum”** ile aynı gün için yeni saat seçebilirsin. Seans süresi korunur. **“Salı günkü randevumu iptal etmek istiyorum”** ile kaydı seçip onayla. Birden fazla iptal için **Tüm günleri göster** düğmesini kullan. Yalnızca son açtığın kart 10 dakika boyunca geçerlidir.
- "Her salı 13:00-14:30 fitness'a yaz beni" ya da "Salı günkü fitness'ı iptal et"
- "Dişçi hatırlatmasını sil"
- "Ahmet'in doğum günü 3 Mart, kaydet" ve sonra "Ahmet'in doğum günü ne zamandı?"
- "Türev nedir, bir örnekle anlatır mısın?" ve sonra "ikinci adımı biraz aç"
- "Yarın kar yağacak mı?" ya da "Hava nasıl?"
- "Bugün dikkat etmem gereken bir şey var mı?"
- "Yarın hocaya mail atacağım" (Jarvis yarın akşam "Hocaya mail atabildin mi?" diye sorar)

Nasıl çalışır: yapay zekâ yalnızca ne istediğini anlar ve bunu aşağıdaki komutlara çevirir; işi yine o komutlar yapar. Hatırlatma, not ve diğer işlemlerde komutun kendi sonucunu görürsün. Yalnızca bilgi okunan isteklerde model sonuçları özetleyebilir. Bir komut hata verirse Jarvis önceki sonuçları gösterir ve sonraki adımları durdurur. Bir bilgiyi her istediğinde yeniden gösterir; "zaten gösterdim" ya da "kontrol edeyim" deyip işi yapmadan bırakmaz (yapay zekâ böyle bir cevap yazarsa bir kez daha sorulur). Açık bir bilgi sorusunu yapay zekâ bir işe bağlayamazsa Jarvis mesajdaki kelimeden anlayıp gösterir: kota, fitness listesi, Aklımda, hatırlatmalar, ödevler, yaklaşan sınav ve son başvuru tarihleri, kargolar, nöbetçi eczane (söylenen ilçeyle), son depremler, bugünün ya da yarının yemeği ve dersleri, mailler ("3. maili oku"), sistem durumu, durak numarasıyla otobüs ve durak adıyla tramvay ("kota ne durumda?", "kargom nerede?", "yarın yemekte ne var?"). Jarvis "bakayım mı?" diye sorduktan sonra yazdığın "evet" de o işi yapar. Ekleme, silme ya da iptal tahminle yapılmaz; "cuma", "haftaya" gibi başka bir gün söylenmişse de tahmin edilmez. Listedeki bir şeyi numarasıyla da söyleyebilirsin: "2. maddeyi bitirdim", "ikinci hatırlatmayı sil", "2. kargoyu sil", "üçüncü maili aç". Durak adları ekle yazılınca da bulunur ("İldem'e", "Cumhuriyet Meydanına", "okula"). Bir mailin tamamını istersen mail yazıldığı gibi gelir. Sohbet modeli cevap veremezse sonuç olduğu gibi gelir. Silme ve iptal gibi işlerden önce "evet" diye onayını ister. Sesli mesajda önce ne duyduğunu yazar. Ödev ve ders sorularına da genel sorulara da cevap verir, ama her yapay zekâ gibi yanılabilir; önemli bir tarih ya da not için `/odevler` ve `/notlar` komutlarının çıktısı esastır.

**Sohbet:** Bir iş istemeyen her mesaja (ders konusu, açıklama, hesap, tavsiye, fikir, muhabbet, eksik bilgiyi sorma) ayrı bir sohbet modeli Jarvis'in ağzından gerçek bir cevap yazar; hazır kalıp cümle gelmez. Jarvis bir komut botu gibi değil, bir konuşma arkadaşı gibi konuşur: ne demek istediğini ve mesajın altındaki duyguyu (yorgunluk, stres, sevinç) anlamaya çalışır, fikrin sorulunca kendi görüşünü gerekçesiyle söyler, bildiklerini konuya bağlar (ör. "çok yorgunum" dersen ve yarın sabah dersin varsa erken yatmanı önerir). Bir bilgiye bakıp anlattığında da işine yarayacaksa kısa bir yorum ya da öneri ekler. Açıklama gereken sorularda gerekirse adım adım ve örnekle, kalın yazı, madde ve kod bloğuyla yazar. Jarvis son 8 mesajı hatırlar, böylece "onu biraz aç" ya da "peki ikincisi?" diye devam edebilirsin. Konuşma bir gün saklanır: öğlen konuştuğun bir şeye akşam dönebilirsin; uzun bir aradan sonra yazınca Jarvis bunun yeni bir konu olabileceğini bilir. Bir gün yazmazsan konuşma kendiliğinden sıfırlanır; hemen sıfırlamak için `/yeni` ya da "yeni sohbet". Cevap verirken bugünkü ve sıradaki derslerini, bekleyen ödevlerini (Canvas'a en son baktığında gördüklerini: ödev ya da not sorduğunda ve günde 4 kez inisiyatifte tazelenir, 12 saat saklanır), Aklımda listeni ve soruyla ilgili hafıza notlarını bilir; ilgisizse anmaz. Güncel haber, fiyat ya da sefer saati bilemez; bilmediğini söyler ve internete bakmayı teklif eder, "evet" dersen bakar. Hatırlatma kurmak gibi bir işi de teklif edebilir; onaylarsan yapar. Sohbet modeli cevap veremezse kısa bir cevap gelir.

Yapay zekâ Cloudflare Workers AI üzerinde, botla aynı yerde çalışır ve günlük ücretsiz kotayı kullanır: günde 10.000 "neuron", gece 03:00'te yenilenir. Kabaca bir iş ya da bilgi isteyen mesaj (anlama ve sonucu anlatma) de bir sohbet mesajı da ~60 neuron harcar, yani günde 160 civarı mesaj. Jarvis harcadığını kendisi sayar: `/kota` (ya da "kota ne durumda?") bugün ne kadar kullanıldığını ve kaç mesaj kaldığını gösterir, `/durum` da aynı satırı içerir; %80'e gelince Telegram'dan bir kez uyarır. Cloudflare anlık harcama bildirmediği için sayı modelin bildirdiği token sayısından hesaplanan bir tahmindir; Cloudflare "kota bitti" derse sayaç dolu görünür. Kota dolarsa komutlar çalışmaya devam eder. Yazdıkların ve cevap için gereken bilgiler (ör. ders programın) işlenmek üzere Cloudflare'in modeline gider. `GROQ_API_KEY` ya da `ANTHROPIC_API_KEY` eklemediysen başka bir şirkete gitmez. `ANTHROPIC_API_KEY` eklediysen sohbet ve ders dosyası cevaplarını Claude yazar ve bunlar için gereken bilgiler Anthropic'e gider ([ayrıntı](#claude-sohbet-modeli-isteğe-bağlı-ücretli)). `GROQ_API_KEY` eklediysen Cloudflare cevap veremediğinde (kota dolunca ya da hata verince) mesajın ve o konuşmada daha önce yazdıkların Groq'a gider, Jarvis konuşmaya devam eder. Kaydettiğin notlar, mailler, ödevler, fotoğraf içeriği ve Jarvis'in eski cevapları Groq'a gönderilmez; bu yüzden yedekteyken bilgiler olduğu gibi listelenir, sohbet seni daha az tanır. Fotoğraf okuma ve sesi yazıya çevirme yedeğe geçmez. Modeller `worker/wrangler.toml` içinden değiştirilir: ne istediğini anlayan model `AI_MODEL`, sohbet cevaplarını yazan model `CHAT_MODEL` satırında (sohbet modeli hata verirse `AI_MODEL` cevap yazar).

Aynı mesajda hem ödevlerini hem notlarını sorarsan Jarvis aynı Canvas verilerini bir kez alır. Sonraki mesajda güncel verileri yeniden ister.

Cloudflare günlük kotanın dolduğunu bildirirse Jarvis aynı işlem için yedek modeli veya farklı bir yanıt biçimini tekrar denemez. Fotoğrafı ve açıklamasını hafızaya kaydeder, görüntüyü inceleyemediğini bildirir. Geçici model hatalarında yedek model kullanılabilir.

## Hafıza (ikinci beyin)

Aklında tutmak istediğin her şeyi Jarvis'e bırakabilirsin, sonra normal cümleyle sorarsın:

- **Not:** "Spor salonundaki dolabım 45 numara, kaydet" ya da `/not Kütüphane kartı numaram 2231`
- **Bağlantı:** Yalnızca bir bağlantı gönderirsen sayfanın başlığıyla birlikte saklar.
- **Fotoğraf:** Gönderdiğin her fotoğrafı saklar. Yapay zekâ fotoğrafta ne olduğunu ve üzerindeki yazıyı (fiş, afiş, tahta, belge) okur; böylece sonra "geçen hafta fotoğrafını attığım fişte toplam ne kadardı?" diye sorabilirsin, ilgili fotoğrafı da geri gönderir. Fotoğrafın altına bir soru yazarsan ("bu ne zaman?") hem kaydeder hem cevaplar.
- **Sormak:** "Ahmet'in doğum günü ne zamandı?", "staj ile ilgili ne kaydetmiştim?"
- **Silmek:** "Dolap notunu hafızadan sil" (önce onay ister) ya da `/hafiza sil 12`
- **Anlamca arama:** Aradığın kelime hiçbir kayıtta geçmiyorsa Jarvis anlama bakar. Hafıza notlarında, Aklımda listesinde ve anı açıklamalarında yakın olanları bulur: "kış günleri" araması "ilk kar yağdı" notunu da getirir. Bu arama `/hafiza kelime`, hafıza soruları ve sohbet için çalışır. Silme ve "bitti" işaretleme hep kelimeyle eşleşir, anlama göre tahmin edilmez. Yapay zekâ kapalıysa ya da günlük kotanın %70'i dolduysa yalnızca kelime araması yapılır. Anlam bilgisi kayıtlardan türetilir ve yedeğe girmez. Silinen ya da değişen kaydın anlam bilgisi aramada ya da gece 04:42'de temizlenir; geri yükleme sonrası kendiliğinden yenilenir.

**Mail ve duyurulardaki tarihler:** Yeni gelen okul maillerine ve Canvas duyurularına 10 dakikada bir bakar. İçlerinde ileri tarihli bir olay (sınav, son başvuru, etkinlik, toplantı) varsa onu hafızaya kaydeder ve sana "Mailde tarih buldum" diye haber verir. **Hatırlatmayı kendiliğinden kurmaz:** haber mesajı "Bunu hatırlatayım mı?" diye sorar; **evet** dersen **3 gün, 1 gün ve 2 saat önce** hatırlatır. Teklif 12 saat bekler, arada başka bir şey yazarsan düşer; sonradan kurmak için `/tarihler hatirlat 12`. Saat yazmıyorsa hatırlatmalar o günlerin sabahı 09:00'da gelir; gece 00:00-07:00 arasına düşen hatırlatma önceki akşam 23:30'a alınır. Birden fazla gün süren bir etkinlik ("12-13 Aralık", iki günlük kongre) tek kayıt olur ve iki günüyle görünür ("Cumartesi 12.12 – Pazar 13.12"); hatırlatmalar ilk güne göre kurulur, etkinlik son günü geçene kadar listede ve haftalık takvimde kalır. Canvas ödevlerinin teslim tarihlerini almaz, onlar zaten ayrıca hatırlatılıyor. Yapay zekâ yanlış bir tarih bulduysa `/hafiza sil 12` notu (ve kurduysan hatırlatmalarını) siler; numaralar `/tarihler` listesinde. Yaklaşanları görmek için: `/tarihler`. Son 3 günden eski mail ve duyurulara bakmaz.

**Fırsatlar (yarışma ve programlar):** Her sabah 09:20'de internette proje odaklı yarışma, kariyer ve yetenek programlarını arar (Huawei ICT Competition, Teknoloji Liderleri, TEKNOFEST, TÜBİTAK 2209, savunma sanayii yetenek programları gibi; son bir haftanın Türkiye sonuçları, 6 arama) ve son iki günün okul maillerinde bu tür duyurulara bakar. Yeni bulduklarını yapay zekâ senin profilinle (`PROFIL` secret'ı: bölüm, sınıf, beceriler, projeler, ne aradığın) karşılaştırıp 0-10 puanlar; haber, kurs reklamı ve geçmiş yılın sonuçları elenir. Yalnız 7 ve üstü olanlar Telegram'a ve panelin sohbetine gelir: kısa özet, neden sana uygun, son başvuru tarihi ve bağlantı. Son başvuru tarihi Yaklaşanlar'a eklenir, hatırlatmayı istersen **HATIRLAT** ile kurarsın. Aynı duyuru bir daha gelmez. `/firsatlar` son gönderilenleri gösterir, `/firsatlar tara` hemen bakar ("bana uygun yarışma var mı?" demek de olur). LinkedIn ve Instagram'a bakmaz (giriş ister); yalnızca LinkedIn'de duyurulan bir programı kaçırabilir. Arama `TAVILY_API_KEY` ister (ayda ~180 arama, ücretsiz 1.000'in altında); profil yoksa genel bir mühendislik öğrencisi profiliyle puanlar.

En fazla 300 not saklanır. Fotoğrafların kendisi Telegram'da kalır; botun kendi Cloudflare hesabında yalnızca yazıların ve fotoğrafın Telegram kimliği durur. Şifre gibi çok hassas bilgileri kaydetmeden önce bunu düşün: sorduğunda notların cevap için Cloudflare'in yapay zekâsına gider.

## İnternet

Jarvis güncel bilgi için internette arar: "yarın Kayseri'den Ankara'ya otobüs var mı?", "dolar bugün kaç TL?", "RTX 5070 fiyatları ne kadar?" gibi sorularda arama yapar, bulduğu sayfaları okuyup kısa bir cevap yazar ve altına tıklanabilir kaynakları koyar. Bir bağlantı atıp "bunu özetle" ya da "son başvuru ne zaman?" dersen sayfayı okuyup özetler.

- **Komutla:** `/ara soru` ve `/ozetle bağlantı [istek]`.
- **Derin araştırma (`/arastir konu`):** "LoRa ile NB-IoT farkını derinlemesine araştır" ya da "5G antenlerini araştırıp rapor yaz" de. Jarvis soruyu birkaç aramaya böler, eksik kalanı bir tur daha arar (en fazla 5 arama) ve kaynak numaralı bir rapor yazar; altında emin olmadığı noktalar ve bağlantılar durur. Yapay zekâ kotasının %70'i dolduysa tek arama yapar.
- **Konu izleme (`/izle konu`):** "TEKNOFEST hakkında yeni bir şey çıkınca haber ver" de. En fazla 5 konuya her gün 12:20'den sonra bakar, yalnız yeni bir gelişme varsa yazar. `/izle` listeyi gösterir, `/izle sil 2` bırakır. Beş konu ayda yaklaşık 150 arama harcar.
- **Kurulum:** [tavily.com](https://app.tavily.com)'a ücretsiz üye ol (kredi kartı istemez, ayda 1.000 arama), anahtarı GitHub'da `TAVILY_API_KEY` secret'ı olarak ekle ve **Botu kur**'u çalıştır.
- Kendi bilgilerin (ödev, ders, hafıza) için internete çıkmaz; onları botun kendisinden okur.
- Soru Tavily'ye, bulunan yazılar Cloudflare'in yapay zekâsına gider. Kişisel bir şey aratmadan önce bunu düşün.
- Cevaplar internetten geldiği için yanlış ya da eski olabilir; fiyat ve saat gibi bilgileri kaynağından kontrol et. Sayfalardaki yazılar yalnızca veri olarak okunur, içlerindeki talimatlar uygulanmaz.

## Sesli cevap (`/sesli`)

`GOOGLE_TTS_KEY` ekliyse Telegram'da sesli mesaj attığında Jarvis yazılı cevabın ardından aynı cevabı sesli de gönderir (`/sesli kapat` ile kapanır). `/sesli ozet` ya da "günümü sesli anlat" günün özetini okur: hava, dersler, teslimler, hatırlatmalar. `/sesli sabah ac` dersen özet her sabah 08:00'de gelir (başta kapalıdır). Cevabın ilk 600 harfi okunur; giriş kodu, panel bağlantısı ve pano içeriği hiç seslendirilmez. Okunan yazı Google'ın ses servisine gider.

## Sormadan yapılan işler (`/izin`)

Jarvis bir tarihe ya da görev adımına "hatırlatayım mı?" diye sorduğunda **hep izin ver** yazarsan o tür hatırlatmayı bundan sonra sormadan kurar. Yalnız bu iki iş için geçerlidir. Silme, gönderme, bilgisayar ve para işleri her seferinde sorulur. `/izin` durumu gösterir, `/izin kaldir tarih` ya da `/izin kaldir adim` geri alır.

## Ders dosyaları (`/dosya`)

Ders PDF'ini, slaytını (pptx) ya da Word dosyasını Telegram'dan Jarvis'e gönder. Açıklamasına ders kodunu yazarsan (`EE201`) o derse bağlanır; açıklamaya soru yazarsan ("bunu özetle") hemen cevaplar. Sonra sor:

- "Ders notlarımda yakınsama bölgesi nerede geçiyor?", "slaytlarda vize yüzdesi kaç?" ya da `/dosya soru`. Dosya İngilizce olsa da Türkçe sorabilirsin. Cevap yalnız dosyalarında yazana dayanır ve altında dosya adıyla sayfa ya da slayt numarası yazar.
- `/dosya 3: özetini çıkar` yalnız 3 numaralı dosyaya bakar. Soruda ders kodu geçerse yalnız o dersin dosyalarına bakılır.
- **Canvas'tan almak:** `/dosya canvas EE201` dersin dosyalarını listeler, `/dosya al 1 3` seçtiklerini okur (bir seferde en fazla 3). Hoca dosyaları kapattıysa dosyayı indirip kendin gönder.
- `/dosya` listeyi gösterir, `/dosya sil 3` siler. Aynı adla yeniden gönderilen dosya eskisinin yerine geçer.

Sınırlar: dosya en fazla 15 MB, bir dosyadan yaklaşık 500 bölüm (sık yazılı 250 sayfa), toplam 60 dosya. Taranmış, yani fotoğraftan oluşan PDF okunamaz. PDF'teki formüller yazıya çevrilirken bozulabilir (kayıp eksi, üs, kesir), bu yüzden formülü gösterilen sayfadan kontrol et. Kotanın %70'i dolduysa arama anlamla değil yalnız kelimeyle yapılır. Dosyaların yazısı Cloudflare'deki kendi hesabında durur, yedeğe girmez.

## Bilgisayar (Windows)

**Günlük karşılama** için panelde **Bilgisayar → Bağlanınca karşıla** seçeneğini aç. Varsayılan olarak kapalıdır. Tercih bu tarayıcıda saklanır. Windows ajanı bağlandığında, etkinleştirdiğin panellerden ana ekranı görünür olan ilkinde bir kart çıkar. Paneli sonradan açarsan bilgisayar hâlâ çevrimiçiyken aynı gün görebilirsin. Bu özellik tarayıcıyı açmaz, Telegram mesajı veya anlık bildirim göndermez.

Kart, Kaldığım yer kaydını ve bugünün akışındaki mevcut ve sıradaki kaydı gösterir. Kaldığım yer boşsa Aklımda listesine en son eklenmiş açık işi kullanır. Pencereleri ya da açık dosyaları taramaz. Panelin mevcut önbelleğini kullanır. Kapatabilir veya iki dakika sonra kendiliğinden gizlenmesini bekleyebilirsin. Türkiye saatiyle aynı gün içinde tek gösterim hakkı vardır.

Windows ajanının 5. sürümü başlangıç ile ağ kesintisi sonrası yeniden bağlanmayı ayırır. Önceki sürümlerde günün ilk bağlantısı başlangıç sayılır. Güncellemek için değişiklik yayımlandıktan sonra `/pc bağla` ile yeni dosyayı kur. Eski ajan çalışıyorsa bir sonraki Windows oturumunda yeni sürüm devreye girer.

Jarvis Windows bilgisayarını Telegram'dan yönetebilir: "bilgisayarı kilitle", "sesi 30 yap", "Spotify'ı aç", "ekranın fotoğrafını at", "indirilenlerdeki son dosyayı gönder" ya da `/pc kilitle`, `/pc ekran`, `/pc ses 30`, `/pc aç spotify`, `/pc dosyalar`. Bütün liste: `/pc yardım`. Ekran görüntüsü ve kamera fotoğrafı Telegram'a gittikten sonra panelin Konuşma'sına da Jarvis satırı olarak düşer; resim saklanmaz, panel onu Telegram'dan okur (dokununca tam boy açılır).

**Kurulum (bir kez):**
1. Bilgisayarda Python yoksa [python.org/downloads](https://www.python.org/downloads/) adresinden kur. Kurulumun ilk ekranında **Add python.exe to PATH** kutusunu işaretle.
2. Telegram'da Jarvis'e `/pc bağla` yaz. Gelen `jarvis_pc.py` dosyasını bilgisayarına indir ve çift tıkla. (Çift tıklayınca açılmazsa: sağ tık > Birlikte aç > Python.)
3. Açılan pencerede "Kuruldu" yazınca bitti. Telegram'a "Bilgisayarın Jarvis'e bağlandı" mesajı gelir.

Nasıl çalışır: Program `%LOCALAPPDATA%\Jarvis` klasörüne kopyalanır, bilgisayar her açıldığında arka planda (pencere açmadan) başlar ve Jarvis'e bağlanır. Bağlantıyı program kendisi açtığı için modemde ayar gerekmez. Bilgisayar kapalı ya da uykudayken komut gelmez; Jarvis bunu söyler.

Güvenlik:
- Program yalnızca listedeki işleri yapar, rastgele komut çalıştırmaz. Kamera ve konum yalnızca senin komutunla ya da kayıp modunda kullanılır.
- Dosya olarak yalnızca Masaüstü, Belgeler, İndirilenler, OneDrive ve Resimler klasörlerindeki dosyaları gönderebilir (gizli ve sistem klasörlerine bakmaz).
- Kapatma ve yeniden başlatma 1 dakika sonra olur, `/pc iptal` ile durdurulur. Normal cümleyle istenince önce onay ister.
- `/pc bağla` ile gelen dosyadaki kod tek kullanımlıktır ve 1 saat geçerlidir. Bağlantı anahtarı yalnızca bilgisayardaki `config.json` dosyasında durur; Jarvis yalnızca anahtarın özetini saklar.
- Bağlantıyı kaldırmak için `/pc ayır`. Programı bilgisayardan silmek için `jarvis_pc.py` dosyasını yeniden açıp `kaldir` yaz.

**Dosya getir:** "bilgisayardan devre raporunu getir" ya da `/pc getir devre raporu` yaz. Program Masaüstü, Belgeler, İndirilenler, OneDrive ve Resimler klasörlerinde adı söylediğine en çok benzeyen dosyayı bulur (yazım hatası ve eksik ek sorun değil) ve Telegram'a dosya olarak gönderir. Birkaç dosya benziyorsa liste gelir, `/pc getir 2` ile seçersin. En fazla 45 MB.

**Jarvis'in eli (`/el`):** Fiyat takibi, karşılaştırmalı arama ve form doldurma, bilgisayarında çalışan ayrı bir projeyle yapılır: [jarvis-el](https://github.com/ArdaSimsekxd/jarvis-el). "https://… 1500 TL altına düşünce haber ver" ya da "Kayseri'den İstanbul'a cuma otobüs bileti bul" da yazabilirsin.
- Kurulum: jarvis-el'i kullanıcı klasörüne (`%USERPROFILE%\jarvis-el`) kur, sonra `/pc bağla` ile gelen dosyayı yeniden aç (ajanın 9. sürümü gerekir).
- Fiyatlara 6 saatte bir, yalnız bilgisayar açıkken bakılır. Önceki ve görülen en düşük fiyat da yazılır; sayfa üç kez üst üste okunamazsa haber gelir.
- Form: `/el form` yaz, bağlantıyı ve her satıra bir alanı ekle (`Ad Soyad: …`), sonuna `düğme: Randevu Al` koy. Jarvis doldurur, son düğmede durur, ekran görüntüsü ve tek kullanımlık kod gönderir. Kod 10 dakika geçerlidir; "evet" onay sayılmaz.
- Onaysız hiçbir şey göndermez. Ödeme, giriş, şifre, kart ve kimlik numarası isteyen sayfaları onay versen de sana bırakır; bunları mesaja da yazma. CAPTCHA ya da bot engeli çıkarsa aşmaya çalışmadan durur, ekran görüntüsünü ve bağlantıyı sana bırakır.

**Kayıp/çalıntı modu:** Bilgisayar kaybolur ya da çalınırsa Telegram'a `/pc kayıp` yaz (ya da "laptopum çalındı"). Bilgisayar bağlıysa hemen, kapalıysa açılıp internete bağlandığı anda Jarvis sırayla ekran görüntüsü ve kamera fotoğrafı gönderir, konumu yazar ve bilgisayarı kilitler. Bilgisayar açık kaldıkça bunu 15 dakikada bir tekrarlar; metin raporu Jarvis’e, dosyalar ve görüntüler Telegram’a gelir. Bulununca `/pc bulundu`. Yalnızca nerede olduğunu görmek için `/pc konum`, kameradan tek fotoğraf için `/pc kamera`.
- Konum iki yerden gelir: Windows'un konumu (Wi-Fi ağlarına göre, genelde birkaç yüz metre içinde) ve internet bağlantısının IP adresine göre şehir. Ayrıca bağlı olduğu Wi-Fi ağının adı yazılır.
- Windows konumu için bir kez: **Ayarlar > Gizlilik ve güvenlik > Konum**: **Konum hizmetleri** açık, **Masaüstü uygulamalarının konumunuza erişmesine izin verin** açık. Kamera için aynı yerde **Kamera > Masaüstü uygulamalarının kameranıza erişmesine izin verin** açık.
- Kamera için program bir parça (opencv) kurar. Eski kurulumu olanlar `/pc bağla` ile gelen dosyayı yeniden açmalı.
- Çalındıysa önce polise başvur; fotoğrafları, konumu ve IP adresini onlara verebilirsin. Bilgisayarı kendin geri almaya çalışma.

Kendi uygulamanı eklemek için `%LOCALAPPDATA%\Jarvis\config.json` içindeki `"uygulamalar"` bölümüne `"oyun": "C:\\Games\\oyun.exe"` gibi bir satır yaz. Başlat menüsündeki uygulamaları zaten adıyla açabilir.

**Kameraya bakıp cevaplama (`/kamera`):** "Kameraya bak, elimdeki ne?" de. Bilgisayarın kamerasından tek bir fotoğraf çeker (fotoğraf sohbete de düşer) ve soruyu ona bakarak cevaplar. Yalnız sen isteyince çalışır, kişilerin kim olduğunu tahmin etmez.

**Parlaklık, pano, temizlik:** "parlaklığı 40 yap" ya da `/pc parlaklık kıs` (yalnız dizüstünün kendi ekranı); "panoya … kopyala" ya da `/pc pano metin` yazıyı bilgisayarın panosuna koyar, `/pc pano` panodakini gösterir (panoda parola olabilir: yalnız bu komutla okunur, yapay zekâya gitmez). `/pc temizle` geçici klasörde 7 günden eski dosyaları sayar, `/pc temizle onayla` siler; silinen geri gelmez. Bilgisayar programının 12. sürümü gerekir (`/pc bağla`).

**Ekranını yorumlama (`/ekran`):** "Ekranımda ne var?", "ekrandaki hata ne diyor?" de. Jarvis ekran görüntüsü alır (görüntü sohbete de düşer) ve Cloudflare'deki görüntü modeline okutur. Telegram görüntüyü küçülttüğü için çok küçük yazılar okunmayabilir.

**Pilot (`/pilot`):** Açık bir uygulamada düğmelere basar, alanlara yazar: `/pilot hesap makinesi: 12 ile 7'yi çarp`. jarvis-el'in içinde çalışır (`el/pilot.py`); bilgisayar programının 10. sürümü gerekir (`/pc bağla` ile yenile).

- Yalnız adını yazdığın uygulamanın penceresinde çalışır. O penceredeki düğme ve yazılar, sıradaki adımı seçmesi için Cloudflare'deki yapay zekâya gider. Tarayıcı, terminal, dosya gezgini, ayarlar, şifre uygulamaları, kod düzenleyiciler ve Telegram kapalıdır.
- Gönder, sil, tamam, kapat gibi düğmeler, Enter, senin yazmadığın bir metin ve dolu bir alanın üzerine yazmak tek kullanımlık kod ister: `/pilot onay 123456`. Ödeme ve giriş adımlarını hiç yapmaz, şifre alanlarını okumaz.
- Fareye ya da klavyeye dokunman, `/pilot dur`, 15 adım ya da 4 dakika onu durdurur. Bir iş kotanın kabaca onda birine kadar harcar; kota %70 dolduysa başlamaz.

## Sesli kumanda (`/kumanda`)

Bilgisayarda öndeki pencereyi, tarayıcı dahil, sözle kullan. "Jarvis" de ya da yaz; `/kumanda` yazman gerekmez:

- **Tıklama:** "kaydete tıkla", "ikinci videoya tıkla". Adı olmayan düğme için "numaraları göster", sonra "7'ye tıkla". Aynı adlı birkaç düğme varsa Jarvis onları kendisi numaralar.
- **Yazma ve arama:** "arama kutusuna kedi videoları yaz ve enter'a bas", "buraya merhaba yaz", "google'da hava durumu ara", "youtube'da barış manço ara".
- **Gezinme:** "aşağı kaydır", "en üste çık", "geri git", "yeni sekme aç", "sekmeyi kapat", "sonraki sekmeye geç", "pencereyi büyüt".
- **Video:** "tam ekran yap", "tam ekrandan çık", "videoyu 1.5 hıza al", "30 saniye ileri sar", "altyazıyı aç", "sesi 0 yap".
- **Peş peşe:** "youtube'u aç, sonra kedi videoları ara", "tam ekran yap, sesi 50 yap ve videoyu 1.5 hıza al".

jarvis-el'de çalışır (`el/kumanda.py`), bilgisayar programının 11. sürümü gerekir (`/pc bağla`). Cümleyi anlamak için yapay zekâ kullanılmaz; ekrandaki yazılar bilgisayardan çıkmaz, yalnız bastığı düğmenin adı ("Bastım: Kaydet") cevapta gelir. Terminal, kod düzenleyici, dosya gezgini, ayarlar, şifre uygulamaları ve Telegram kapalıdır. Gönder, sil, paylaş, giriş gibi düğmelerden, mesaj alanında Enter'dan ve pencere kapatmadan önce "evet" bekler. Şifre ve kart yazmaz, ödeme düğmesine basmaz. Adı olmayan bir düğmenin ne yaptığını bilemez; numarayla seçince doğrudan basar. Oyunlarda ve çizim alanlarında düğme bulamaz. Hız ayarı YouTube'un menüsüyle denendi.

## Rutinler

Tek sözle birkaç iş: "film zamanı deyince netflix'i aç, sesi 40 yap" de, Jarvis adımları gösterip sorar, "evet" deyince kaydeder. Sonra yalnız "film zamanı" yaz ya da söyle. Komutla: `/rutin film zamanı = /pc aç netflix ; /pc ses 40`, liste `/rutin`, silme `/rutin sil film zamanı`. Silen, para ya da yoklama kaydeden, bilgisayarı kapatan ve onay isteyen komutlar rutine giremez.

## Gmail ve Google Takvim

- `/gmail` son mailleri, `/gmail oku 2` birini gösterir. `/gmail taslak 2 katılamayacağımı söyle` cevabı yazıp Gmail'deki Taslaklar'a koyar; Jarvis hiçbir maili göndermez, silmez ya da okundu yapmaz. Taslağı yazdırırken o mailin metni Cloudflare'deki yapay zekâya gider.
- `/takvim`, `/takvim yarın`, `/takvim hafta` etkinliklerini gösterir. Etkinlikler Günüm'e de girer. Jarvis takvime yazamaz.

Kurulum (ikisi ayrı ayrı kurulabilir):

1. Gmail: Google hesabında 2 adımlı doğrulamayı aç, [uygulama şifreleri](https://myaccount.google.com/apppasswords) sayfasında bir şifre oluştur. GitHub'a `GMAIL_ADRES` ve `GMAIL_UYGULAMA_SIFRESI` secret'larını ekle. Bu şifre bütün posta kutusunu açar; kimseyle paylaşma, istediğin an aynı sayfadan iptal edebilirsin.
2. Takvim: [Google Takvim](https://calendar.google.com/) → takvimin ayarları → **Takvimi entegre et** → **iCal biçimindeki gizli adres**. GitHub'a `GOOGLE_TAKVIM_ICS` secret'ı olarak ekle.
3. Actions'ta **Botu kur**'u çalıştır.

## Jarvis paneli

Bir cihazın ön paneli gibi tasarlandı (Teenage Engineering ve Nothing'in arayüzlerinden esinli): siyaha yakın zemin ve üstünde ince bir ızgara (bir HUD ekranı gibi), Warframe'deki Stalker'ın paletinden esinli koyu kızıl çizgiler ve tek bir kan kırmızısı vurgu (uyarılar turuncu), keskin köşeler; yazılar Saira (metin) ve HUD havasındaki Rajdhani (etiketler, tuşlar, rakamlar). Ortada kırmızı ışık şeritlerinden ve hareketli parçacıklardan oluşan bir küre var. İnce halkalar ve saniye yayı kürenin çevresinde döner. Ortada saat ve konuşma durumu görünür. İmleci (telefonda parmağını) üstünde gezdirince geçtiğin yerdeki parçacıklar savrulur, çekince yerlerine dönüp yeniden birleşir; parmakla oynamak konuşmayı başlatmaz. Jarvis'e dokununca parçacıklar dalga gibi dağılır, dakika değişince saatin parçacıkları yeni rakama akar. Jarvis yerinde donup kalmaz: bilgisayarda imleci ve üzerine geldiğin göstergeyi bir göz gibi takip eder (saat ve iç halkalar dıştakilerden çok kayar), dış halkadaki nişan işareti ve tarayan ışık o kutuya kilitlenir. Bir kutuya ya da tuşa basınca o yöne uzanır ve kutuya parçacık akıtır. Yazdığın mesaj yazma çubuğundan Jarvis'e, Jarvis'in cevabı Jarvis'ten yeni satıra akar. Hiçbir şeye bakmazken bakışı kendi kendine gezinir. Jarvis dinlerken mikrofona gelen gerçek sesle büyür, düşünürken hızlanır, konuşurken parlar; altındaki yazı (HAZIR, DİNLİYORUM…) ve üst şeritteki küçük Jarvis de birlikte değişir. Telefonda iki görünüm vardır: **Panel** (Jarvis ve göstergeler) ve **Konuşma**; en altta **Otobüs** ve **Tramvay** tuşları, yazma çubuğu ve büyük mikrofon tuşu her iki görünümde de durur. Bilgisayarda Jarvis ekranın ortasında büyük durur, göstergeler iki yanındaki sütunlardadır (solda beş, sağda beş); altta yalnızca sohbet çubuğu kalır (Otobüs, Tramvay, yazma çubuğu, mikrofon). Çubuğa basınca, yazmaya başlayınca ya da bir mesaj gönderince sohbet solda yoktan var olur, Jarvis de kenarından çözülüp bir parçacık akışı hâlinde sağ sütuna akar, yapı orada inen parçacıklarla küçük olarak yeniden kurulur; **Kapat** (ya da Esc) ile sohbet dağılır, Jarvis ortaya döner. Sohbet kapalıyken gelen cevapta yazma çubuğunun köşesinde nokta yanar. Her şey kaydırmadan sığar (ekran kısaysa Jarvis küçülür). Kaydırma çubukları hiç görünmez (Windows'un gri, oklu çubuğu koyu zemine uymuyordu); bölümler yine parmakla ya da fare tekerleğiyle kayar. Geçişler animasyonludur. Telefonda bir göstergeye basınca köşelerinde nişangâh işaretleri olan ince bir çerçeve oradan bölümün yerine uçar ve bölüm o çerçevenin içinden büyüyerek açılır (arkadaki panel küçülüp kararır); kapanınca bölüm aynı göstergeye geri küçülür. Bilgisayarda bölüm basılan göstergenin tarafında yerinde yoktan var olur (soldaki sütunun bölümleri solda, sağdakiler sağda): Jarvis basılan kutuya uzanır, kenarından çözülür, parçacıkları bir akış hâlinde öbür yandaki sütuna akar ve yapı orada inen parçacıklarla küçük olarak yeniden kurulur, o sütundaki göstergeler ve Jarvis'in altındaki hızlı işlem tuşları (Fitness, Ulaşım…) parçacıklara dağılır; parçacıkları bölümün yerinde belirip toplanır, kenarlarını, üst çizgisini ve köşe işaretlerini çizer, bu sırada bölüm yukarıdan aşağı belirir. Kapanınca bölüm yerinde parçacıklara dağılıp söner, Jarvis'in parçacıkları ortaya uçup yeniden birleşir göstergeler ve hızlı işlem tuşları parçacıklarla yeniden toplanır; bölümün ya da sohbetin içinde bir tuşa basınca parçacıklar yerinde kıvılcımlanır. Panel ile Konuşma arasında kayarak geçilir, sekme çizgisi seçilene kayar, seçilen göstergenin üstünde bir çizgi uzar, satırlar sırayla gelir, tuşlar basınca hafifçe çöker. Cihazda "Hareketi azalt" ya da Windows'ta "Animasyon efektleri" kapalı olsa da animasyonlar çalışır.

- **Parçacıklı açılışlar** Fitness, Ulaşım, Günüm, Takvim, Özet ve Bildirimler açılırken ilk anda yalnız parçacıklar görünür. Zemin, içerik ve çerçeve parçacıkların yerleştiği merkezden köşelere doğru birlikte belirir. Sekme değiştirirken geçiş kısalır. Bilgisayarda pencere açılınca Jarvis kenarından çözülüp sağ sütuna akar (o sütundaki göstergeler ve hızlı işlem tuşları parçacıklara dağılır), pencere solda ve ortada kurulur; kapanınca pencere yerinde parçacıklara dağılır, Jarvis ortaya döner. Cihazda hareket azaltma açık olsa da efekt çalışır.
- **Göstergeler:** Jarvis'in altındaki (bilgisayarda iki yanındaki) ızgara: sıradaki (ya da şu anki) ders ve saati, ödev sayısı (geciken varsa kırmızı) ve en yakın teslim, yaklaşan randevu ya da tarih, yemekhane, hatırlatma, bugünkü mail ve Aklımda sayıları, son girilen not (Canvas; basınca son notlar ve derslerdeki güncel ortalama açılır, `/notlar` ile aynı bilgi; yeni not gelince kutu hemen güncellenir ve bir gün boyunca "Yeni" yazar), bilgisayarın durumu, anı defteri. Bilgisayarda fareyle bir göstergenin üstüne gelince köşe işaretleri çevreden uçan parçacıklardan kurulur, çıkınca dağılır. Bir değer değişince yeni değer aşağıdan yuvarlanarak gelir; bilgisayarda hücrenin üzerine gelince köşelerinde nişangâh işaretleri belirir. Her hücre kendi bölümünü açar.
- **Gün akışı** için Dersler bölümünde **Gün akışını göster** düğmesine bas. Bugünün derslerini, kayıtlı fitness seanslarını, paneldeki bekleyen hatırlatmaları ve Canvas teslimlerini saat sırasıyla görürsün. Çakışan dersler ve seanslar işaretlenir. Bu görünüm randevularını değiştirmez.
- **Ders günü araçları** de Dersler bölümünde: **Ne zaman çıkmalıyım?** düğmesi `/cikis` hesabını yapar (otobüs gelişleri yalnız basınca okunur). Bugünkü her dersin altında kalan devamsızlık hakkı yazar, bir haftalık ders kalınca turuncuya döner; **Girmedim** iki dokunuşla (ilki "Emin misin?" olur, 4 saniyede geri döner) bugünü devamsızlık sayar, kayıttan sonra düğme **Geri al** olur ve yalnız bugünün kaydını siler. Altta `/gunum` ile aynı hesapla 7 gün içindeki sınavlar listelenir. Hiçbiri yapay zekâ kotası harcamaz.
- **Final hesabı** Notlar bölümünde: "Derslerde güncel durum" listesinde her dersin altındaki **Final** düğmesi `/final` hesabını o ders için yapar ve sonucu satırın altında açar (50–90 ortalamaları için finalden kaç gerektiği). Canvas'a yalnızca düğmeye basınca sorulur; ağırlık yoksa ne eksik olduğu yazılır, ağırlığı girmek için `/final KOD agirlik …` komutu kullanılır. Tekrar basınca kutu kapanır.
- **Harcama** için en üstteki Hızlı işlemlerden **Harcama**'ya bas: bu ayın toplamı, kategori payları, son 10 kayıt (iki dokunuşla **Sil**) ve tutar + kategori + isteğe bağlı not ile hızlı ekleme. Panelden eklenen kayıt bugüne yazılır; geçmiş bir gün için cümleyle ya da `/harcama dün 30 simit` yaz. Başlıktaki **‹** / **›** son 12 aya bakar; geçmiş aylar salt okunurdur (ekleme, Sil ve bütçe ayarı yok). Geçmiş ayda bütçe çubuğu ve kategori limitleri gösterilmez, çünkü bugünkü bütçe o ayınkiyle aynı olmayabilir; `/harcama ay gecen` de öyle. Bu ayda **Bütçe** düğmesi aylık bütçeyi kaydeder ya da iki dokunuşla kaldırır (`/harcama butce` ile aynı); kategori bütçeleri komutla ayarlanır. Bölüm her açılışta bu aydan başlar, veri yalnız bölüm açılınca okunur.
- **Görevler** için Hızlı işlemlerden **Görevler**'e bas: açık görevler son günü yakın olan önde, her birinde ilerleme çizgisi ve adımlar (süre, gün, kaç kez ertelendiği, kurulu hatırlatma). Adım satırında **Bitti**, **Kaydır** (gün seçmezsen ilk boş güne) ve **Hatırlat** (saat; gün boşsa bugün); kartın altında adım ekleme (metin, isteğe bağlı süre ve gün), **Plan öner** (önerilen adımlar **Kaydet** ya da **Vazgeç** ile; Vazgeç sohbette bekleyen "kaydedeyim mi?" sorusunu da düşürür), iki dokunuşlu **Kapat** ve **Sil**. En üstte görev ve son gün ile yeni görev. Hepsi `/gorev` komutunun kurallarıyla çalışır; hatırlatma kuran ya da kurulu hatırlatmayı kaldıran işlemden sonra Yaklaşanlar yenilenir. Veri yalnız bölüm açılınca okunur.
- **Bölümler:** basılan göstergeden büyüyerek açılır; telefonda tam ekran olur, **‹ Geri** ya da telefonun geri hareketiyle kapanır; bir bölüm açıkken bir şey sorarsan cevabı görmen için Konuşma'ya geçilir. Bilgisayarda bölüm sağda bir yan panel olarak açılır (1300 pikselden dar ekranda konuşmanın üstüne gelir).

Sağ üst menüden **Hafızayı yönet** bölümünü aç. Sabit bilgilerini ve Jarvis’in konuşmalardan çıkardığı bilgileri ayrı ayrı görebilirsin. **Bilgi ekle** ile yeni bir kayıt oluştur. **Düzenle** ile düzelttiğin çıkarımlar sabit bilgilerine taşınır. En fazla 8 sabit bilgi kaydedebilirsin. **Sil** ve ardından **Evet, sil** yalnızca seçilen profil maddesini kaldırır. Konuşma günlüğü ve ayrı hafıza notların korunur. Liste başka bir cihazda değiştiyse **Yenile** ile tekrar kontrol et.

Bölümlerin içinde:
- bugünün dersleri (bittiyse sıradaki gün)
- bekleyen ve geciken ödevler (geri sayımla)
- **Yaklaşanlar:** mail ve duyurulardan bulunan tarihler, hatırlatmalar ve fitness randevuları. Mailden bulunan tarihin altındaki **MAİLİ GÖSTER** (duyurudansa **DUYURUYU GÖSTER**) o maili satırın altında açar; aynı düğme Hatırlatmalar'daki bulunan tarihlerde de var. Mail, son mailler listesinden düştüyse düğme görünmez. Her satırdaki SİL'e iki kez dokununca silinir: tarih silinince onun için kurulan hatırlatmalar da gider, fitness randevusu sitede iptal edilir (`/fitness iptal` ile aynı iş; iptal edilemezse sonucu yazma çubuğunun üstünde yazar)
- **Aklımda:** saati olmayan yapılacaklar listesi; kartın içinden yazıp ekle, yapınca yuvarlağa dokun: tik konur ve madde parçacıklara dağılıp kaybolur
- **Anı defteri:** her güne bir fotoğraf ve kısa not. **Bugünü ekle** ile bugünün fotoğrafını ekle, **Defteri aç** ile sayfaları parmağınla çevir (sayfa sesi defterin üstündeki **Ses açık** düğmesiyle kapatılır). Fotoğraf telefonda ~1440 px'e küçültülür, KV'de günde bir kayıt olarak durur ve yalnızca panel anahtarıyla ya da Telegram'da `/ani` ile görülür
- bütün bekleyen hatırlatmalar ayrı bir kartta (SİL'e iki kez dokununca silinir, "+ EKLE" alttaki yazma çubuğunu açar). Kartın üstünde maillerde ve duyurularda bulunan tarihler durur; **HATIRLAT**'a basınca o tarih için hatırlatma kurulur
- son mailler ve Canvas duyuruları (📢) tek listede, yeniden eskiye (en fazla 15): konu, gönderen ve kısa önizleme; **DEVAMINI GÖSTER** mailin ya da duyurunun tamamını açar (duyuru o anda Canvas'tan okunur), **TÜM MAİLLER** listenin hepsini gösterir
  - her mailin altındaki **İLGİLENMİYORUM** o gönderenden ya da konudan gelen mailleri susturur: bundan sonra ne Telegram'a bildirilir ne Jarvis'e aktarılır. Susturulanlar kartın altında **İLGİLENMEDİKLERİN** listesinde, **GERİ AL** ile kaldırılır (Canvas duyurularında düğme yok)
- yemekhane menüsü (günün kalorisi de: "Kalori: 820 kcal · vejetaryen menü 760 kcal", Telegram'daki `/yemek` ile aynı)
- bilgisayarın açık mı (kilitle, ekran görüntüsü, uyku, ses ve müzik düğmeleriyle)

- **Açmak:** Telegram'da `/panel` yaz, gelen bağlantıya dokun.
- **Giriş kodu:** `/panel` mesajında bir giriş kodu da gelir (`ABCD-EFGH` gibi). Kod telefonda da bilgisayarda da aynıdır ve `/panel yenile` yazana kadar değişmez; ne zaman `/panel` yazsan aynı kodu görürsün. Her cihazda bir kez girilir, o cihazda `/panel yenile` yazılana kadar yeniden sorulmaz (Jarvis güncellense de). Giriş sayfanın hafızasının yanında bir de güvenli bir çerezde durur: Safari, bir hafta açılmayan sitenin hafızasını silse bile panel girişi çerezden geri alır, kod sormaz. Yalnızca tarayıcının verilerini (çerezleri) elle silersen o cihazda kod yeniden sorulur. Art arda 10 kez yanlış kod girilirse giriş 15 dakika kilitlenir ve Telegram'a haber gelir; giriş yapmış cihazlar bundan etkilenmez.
- **iPhone uygulaması:** Bağlantıyı Safari'de aç, paylaş düğmesinden **Ana Ekrana Ekle**'yi seç. Ana ekrandaki Jarvis simgesi tam ekran açılır. İlk açılışta kod sorarsa `/panel` mesajındaki giriş kodunu gir. Jarvis'e o an ulaşılamazsa kod sorulmaz, ekranda **Bağlanıyor** yazar ve sayfa kendiliğinden yeniden dener. Safari'nin Gizli sekmesi girişi saklamaz, orada her seferinde sorar. Uygulamada:
  - **Eş zamanlı:** Telegram'a yazdığında, hatırlatma geldiğinde ya da bilgisayar açılıp kapandığında ekran hemen yenilenir (Jarvis adının altında yeşil ışık ve **Canlı** yazar; gri ışık ve **Bağlı** canlı bağlantının o an kurulamadığını, kırmızı ışık ve **Bağlantı yok** Jarvis'e ulaşılamadığını gösterir). Menünün solundaki hoparlör düğmesi Jarvis'i susturur: cevaplar yalnızca yazıyla gelir, konuşma modu da okumadan yeniden dinler (okurken dokunursan hemen susar; menüdeki **Sesli cevap** ile aynı ayardır). Sağ üstteki menü (☰) Canvas ve bilgisayarın durumunu, bildirimler, sesli cevap, ses seçimi, telefonumu bul ve yenile düğmelerini açar; bu düğmelerin sonucu yazma çubuğunun üstünde birkaç saniye görünür.
  - **Konuşma:** bir kayıt defteri gibi görünür: solda kimin yazdığı (SEN / JARVIS) ve saat, sağda yazı; günler arasında tarih çizgisi vardır. Jarvis'in yeni cevabı satır satır basılır, beklerken yanıp sönen bir imleç görünür. **Jarvis'e yaz** çubuğu ekranın altında hep hazırdır; yazınca Konuşma görünümüne geçilir. Hemen üstündeki **Otobüs** ve **Tramvay** tuşları konumunla en yakın durağı sorar. Telefonda Panel'deyken ya da bir bölüm açıkken başka cihazdan yeni cevap gelirse **Konuşma** sekmesinde (ya da **‹ Geri**'de) bir nokta yanar. Konuşma telefondaki ve bilgisayardaki panelde ortaktır (son 60 mesaj); birinde yazdığını öbüründe de görürsün. Telegram'daki konuşma bu geçmişe girmez.
  - **Sesli yazma:** çubuktaki mikrofona dokun, konuş, bitince yeniden dokun. En fazla 1 dakika. Konuşurken yazma çubuğunun üzerinde kelimeler belirir. Bu geçici önizleme konuşma modunda da çalışır. Sesli bölümler yaklaşık 1,2 saniye aralıkla aynı Whisper hizmetine gönderilir. Bu işlem ek kullanım oluşturur. Bağlantı hızına göre gecikebilir ve kelimeler düzeltilebilir. Önizleme komut çalıştırmaz. Kayıt bitince sesin tamamı Jarvis'te yazıya çevrilir ve yazma çubuğuna yazılır; kendiliğinden gönderilmez. Doğru anlaşıldığını görürsün, gerekirse düzeltir ya da bir kez daha konuşup sonuna eklersin, sonra gönder'e basarsın. Jarvis sesi saklamaz; `GEMINI_API_KEY` ekliyse bitmiş kayıt Google'a gider (aşağıda "Gemini ile ses tanıma"). Böyle gönderilen mesajın cevabı sesli de okunur (menüdeki **Sesli cevap** ile kapatılır; elle yazılan mesajın cevabı okunmaz). Kayıt tek kanal alınır, yankı, gürültü ve 90 Hz altındaki uğultu süzülür, kısık ses gönderilmeden önce en çok 20 kat yükseltilir ve tarayıcının kendi örnekleyicisiyle 16 kHz'e indirilir; Whisper'a Türkçe, ders kodların ve Jarvis'in sık duyduğu sözcükler bağlam olarak gider. İlk seferde tarayıcı mikrofon izni ister. iPhone'da izin verilmediyse: **Ayarlar > Safari > Mikrofon**.
  - **Uyandırma sözü (masaüstü):** menüdeki **Uyandırma sözü** düğmesi açıkken "Jarvis" demen konuşma modunu başlatır. Düğme yalnızca fareli cihazlarda ve sunucuda eğitilmiş bir model varsa görünür; iPhone'da yoktur. Mikrofon bu sekmede açık kalır, ses tarayıcıdan çıkmaz ve saklanmaz; konuşma, kayıt ya da okuma sürerken ve sekme gizliyken dinlenmez. Yanlış uyanırsa 10 saniye görünen **Yanlış uyandı** düğmesi son 3 saniyeyi yalnızca bu bilgisayara WAV olarak indirir, ağa göndermez. Model depoda yoktur; eğitilip KV'ye yüklenir.
  - **Ses programı (`jarvis-ses`, ayrı proje):** paneli açmadan, Windows arka planında "Jarvis" sözünü dinler, sesli cevap verir ve çekirdeği ikinci ekranda gösterir. Sesli sohbetle aynı yolu kullanır: komutlar ve onay soruları aynen işler. Program açıkken paneldeki düğme "ses programında" yazar ve sayfa dinlemez; aynı söze iki cevap gelmez.
  - **Jarvis'in sesi:** `GOOGLE_TTS_KEY` secret'ı varsa cevapları Google'ın Chirp 3 HD Türkçe sesleri okur (yapay zekâyla üretilmiş, doğal tonlu sesler; varsayılan Algieba, yumuşak ve akıcı bir erkek sesi). Sohbet akıcı olsun diye biraz hızlı okunur (Google'ın normal hızının 1,15 katı), cevabın sesi de cevapla aynı anda gelir. Menüdeki **Ses** düğmesi Google'ın sesleri (Algieba, Sadaltager, Achird, Umbriel, Charon, Iapetus, Orus, Kore, Aoede) ile telefonun kendi Türkçe sesleri arasında sırayla geçer ve yeni sesle kısa bir örnek okur. Google sesi gelmezse o cevabı telefonun sesi okur. Anahtar yoksa telefonun sesi kullanılır (iPhone'da Yelda; daha iyisi için **Ayarlar > Erişilebilirlik > Seslendirilen İçerik > Sesler > Türkçe**'den Yelda'nın Gelişmiş sürümünü indir). Kurulum aşağıda, [Google sesi](#google-sesi-isteğe-bağlı) başlığında.
  - **Konuşma modu:** Jarvis'in yuvarlak çekirdeğine dokun. Panel görünümünde kalırsın, Jarvis'in dinleyişini ve düşünüşünü izlersin; söylenenler Konuşma'ya yazılır. Jarvis konuşmanın bittiğini kendisi anlar (sessiz ortamda yaklaşık 0,75 saniye, arka plan sesi veya belirgin bir duraksama varsa yaklaşık 1 saniye susunca), cevabı sesli söyler ve yeniden dinler; susturulduysa cevabı yalnızca yazar ve hemen dinler. Jarvis konuşurken mikrofona dokunursan sözünü keser ve seni dinler. **Sesle araya girme:** bilgisayarda Jarvis konuşurken konuşmaya başlaman yeterli; susar, sözünün başını kaçırmadan seni dinler, sözünü bitirince de beklemeden dinlemeye geçer. iPhone'da menüdeki **Sesle araya gir** ile açılır ve kulaklıkla kullanılmalı: iPhone'un kendi hoparlöründe mikrofon açıkken ses ahizeye geçip kısılıyor (Safari'nin bilinen bir hatası). Konuşma modunda (ve Siri'de) cevaplar kısa ve konuşur gibi gelir; böylece daha çabuk yazılır ve okunur. "Teşekkürler", "bu kadar", "iyi geceler" deyince, 8 saniye konuşmayınca ya da dinlerken mikrofona dokununca kapanır. Kayıt boş çıkarsa Jarvis hemen kapanmaz, bir kez daha dinler; art arda ikincide kapanır. Vedalaşma sözü yazıya çevrilir ama cevabı için yapay zekâ ayrıca düşünmez. Uygulamadan çıkınca mikrofon kapanır.
  - **Ses:** sağ üstteki menüde **Ses** düğmesi iPhone'daki Türkçe sesler arasında geçer ve örnek okur. Daha doğal bir ses için iPhone'da **Ayarlar > Erişilebilirlik > Seslendirilen İçerik > Sesler > Türkçe**'den "Gelişmiş" bir ses indir; Jarvis onu kendiliğinden seçer. Seslendirme telefonda yapılır, internet ve kota harcamaz.
  - **Daha iyi anlama:** `GEMINI_API_KEY` ekliyse panelde bitmiş kaydı Google Gemini yazıya çevirir; günlük hak dolarsa Gemini'nin canlı modeli, hata olursa Whisper devreye girer ve yazdırmada kayıt iki kez dinlenip düzeltilir (sözcükler değiştiyse panel ilk duyduğunu da gösterir). Ses Jarvis'te yazıya çevrilirken (Whisper) ders kodların (EE452 gibi) ve Jarvis'in sözcükleri (Aklımda, Canvas, fitness, yemekhane) modele ipucu olarak verilir; sessiz kısımlar atılır, modelin sessizlikte uydurduğu "Altyazı M.K." gibi kalıplar yok sayılır. Telegram'daki sesli mesajlar için de aynısı geçerli.
  - **Yalnız Jarvis bildirimleri** için paneli iPhone’da Safari’den Ana Ekran’a ekle. Uygulamayı oradan açıp sağ üstteki zilin altında **Bildirim testi** düğmesine bas, izin ver ve deneme mesajının bu cihazda göründüğünü kontrol et. Masaüstünde de her tarayıcı için ayrı ayrı aç. Test yalnızca o tarayıcıya gider. Süresi dolmuş kayıt bir kez yenilenir. Bir bildirime dokununca ilgili bölüm açılır: not bildirimi Notlar'ı, ödev Ödevler'i, mail Mail'i, hatırlatma Hatırlatmalar'ı, menü Yemekhane'yi; diğerleri bildirim merkezini. Bildirim merkezindeki bu bildirimlerin altında da aynı yere götüren bir tuş ("Notlar'a git" gibi) vardır. Kayıtlı telefon yoksa zilin köşesinde turuncu bir ünlem yanar ve Jarvis 12:00'de, haftada bir kez, Telegram'dan nasıl düzeltileceğini yazar. `/durum` da telefonun kayıtlı olup olmadığını gösterir. Tarayıcı kayıt sırasında AbortError verirse Jarvis bir kez yeniden dener (Brave'de bu hata çoğunlukla brave://settings/privacy sayfasındaki “Push mesajlaşma için Google hizmetlerini kullan” kapalı olduğu içindir; açıp Brave'i yeniden başlat). Test “gönderildi” deyip hiçbir şey görünmüyorsa Windows'ta Ayarlar › Sistem › Bildirimler kapalıdır ya da Rahatsız Etme açıktır: tarayıcı bunu göremez. Kayıt hâlâ başarısızsa açık ve bağlı sekmeye canlı bağlantı üzerinden bildirim gelir. Sekme kapanırsa veya askıya alınırsa bu yol çalışmaz. Başarılı bir Web Push testi canlı yedeği kapatır. “Yerel test” mesajı yalnızca tarayıcıdaki gösterimi sınar. Uzaktan bildirim kurulamadıysa zil menüsündeki açıklamaya bak. Telefon kayıtlı değilse ya da bildirim servisi gönderimi geri çevirirse aynı bildirim Telegram’dan gelir (telefon şimdilik yalnız iPhone olarak tanınır). Uygulama kayıtlı olduğu hâlde bildirim görünmüyorsa iPhone’da Ayarlar › Bildirimler › Jarvis’e bak: bunu Jarvis göremez, o yüzden Telegram’a da geçmez.
  - **Bildirim merkezi** son 60 otomatik mesajı tutar. Yeni mesajda zil üzerinde nokta belirir. Panelin ortak sohbeti silindiğinde bu liste de silinir. Sabah ve akşam özetleri, Canvas notları ve materyal bağlantıları, okul maili, menü, hatırlatmalar, kestirmeler ve diğer otomatik uyarılar buraya gelir. GitHub ajanları için `CLOUDFLARE_API_TOKEN` gerekir. Ajan kuyrukları 24 saat saklanır ve iki dakikada bir kontrol edilir. Aynı turda üçten fazla telefon bildirimi varsa sonuncusu kalanları özetler. Sessiz uyarılar yalnız panelde görünür. Bildirimler telefona uygulamadan ulaşmıyorsa Telegram’dan gelir.
  - **Zil sesi:** Jarvis kendiliğinden bir şey yazınca (mail, Canvas, hatırlatma, bulunan tarih, deprem, kargo) Konuşma'ya Jarvis'in satırı olarak düşer ve açık panel kısa bir zil çalar; panel arka plandaysa sekmenin başlığında kaç tane geldiği yazar ("(2) Jarvis"), panele dönünce silinir. Senin bir cihazdan sorduğun sorunun cevabı çalmaz. Menüdeki **Zil sesi** ile kapatılır. Tarayıcı sesi ancak sayfaya bir kez tıkladıktan sonra çalar; bilgisayarda Windows bildirimi de açıksa iki ses duyabilirsin, istemediğini kapat.
- Sayfa 3 dakikada bir kendini yeniler. Canvas ödevleri 10 dakikada bir okunur.
- Jarvis'in yeni sürümü kurulunca açık kalmış sayfa bunu fark eder ve kendini yeniden yükler; ana ekrandaki uygulamayı kapatıp açman gerekmez.
- **Kapatmak:** Panel bir süre gerekmezse `worker/wrangler.toml`'a `PANEL = "kapali"` satırını ekleyip PR ile `main`'e al. Kapalıyken `/panel` adresi yalnızca "şimdilik kapalı" notunu gösterir, veri okunmaz, uygulamaya bildirim gitmez, bildirimler Telegram'dan gelir; `/panel` ve `/bul` komutları da kapalı olduğunu söyler. "Hey Siri, Jarvis" ve bilgisayardaki Jarvis programı (`/pc`) etkilenmez. Satırı silince giriş ve bildirim ayarları olduğu gibi geri gelir.
- **Güvenlik:** Bağlantının sonundaki gizli anahtar olmadan sayfa boş gelir ve veri okunamaz. Anahtar adresin `#` kısmında durduğu için sunucu kayıtlarına düşmez. Bağlantıyı ya da kodu yanlışlıkla paylaştıysan `/panel yenile` yaz; bağlantı ve kod değişir, eski bağlantı, eski kod ve cihazlardaki girişler çalışmaz olur, eski cihazlara bildirim gitmez. Kendi cihazlarında yeni kodu bir kez girersin. Panelden bilgisayar kapatılamaz, yalnızca kilitlenir ya da uyutulur.

## Deprem, kargo, telefonumu bul, nöbetçi eczane

- **Deprem uyarısı:** Jarvis AFAD'ın son depremler listesine 2 dakikada bir bakar (AFAD'a ulaşamazsa EMSC, o da olmazsa USGS). Kayseri'ye 150 km içinde 3.5 ve üstü, Türkiye ve çevresinin her yerinde 4.5 ve üstü depremleri Telegram'a ve telefondaki uygulamaya yazar. Dünyanın herhangi bir yerindeki 6.5 ve üstü depremleri de bildirir (USGS'ye 10 dakikada bir bakar; ayda ortalama 7 deprem). Gece 00:00-07:00 arası 4.0 altını bildirmez; 400 km'den uzaktaki 5.0 altı depremler ve dünyadaki depremler gece sessiz gelir, uyandırmaz. `/deprem` son depremleri gösterir; `/deprem ekle İzmir` bir şehri de takip eder (en fazla 5), `/deprem sil İzmir` çıkarır, `/deprem esik 4` yakındaki depremler için eşiği değiştirir, `/deprem kapat` / `/deprem ac`. Kurulum gerekmez.
- **Kargo takibi:** `/kargo 123456789012 kulaklık` kargoyu kaydeder (sondaki ad isteğe bağlı) ve takip sayfasının bağlantısını verir. Firmayı da yazabilirsin: `/kargo aras 123456789012`. Yurtiçi, Aras ve PTT'de firmanın kendi sayfası açılır, diğerlerinde firmayı kendisi bulan 17TRACK sayfası. Jarvis her sabah 10:00'da bekleyen kargoları bağlantılarıyla hatırlatır. `/kargo` hepsini gösterir; gelince `/kargo geldi 1` yaz. Kayıtlar 30 gün sonra kendiliğinden düşer.
  - **İsteğe bağlı otomatik takip:** 17TRACK API anahtarın olursa (`TRACK17_KEY` secret'ı) Jarvis durumu yarım saatte bir kendisi okur. Kargo yola çıkınca, dağıtıma çıkınca ve teslim edilince haber verir.
- **Nöbetçi eczane:** `/eczane` (ya da "açık eczane var mı?") Kayseri merkezde (Melikgazi, Kocasinan, Talas) o gece nöbetçi olan eczaneleri adres, telefon ve harita bağlantısıyla verir. `/eczane talas` tek ilçeyi, `/eczane hepsi` bütün ilçeleri gösterir. Liste haber sitelerinin herkese açık nöbetçi eczane sayfalarından okunur (Posta, olmazsa Sabah, Habertürk, Gazete Vatan). Sabah 09:00'a kadar dün akşam başlayan nöbet listesi gösterilir. Bulunan liste o geceye ait değilse uyarı yazılır. Gitmeden önce aramak iyi olur. Kurulum gerekmez.
- **Durak kartı** için panelde “Otobüs arıyorum” de veya “Durak ara AGÜ” yaz. Telegram aynı karta bağlantı verir. Kayıtlı duraklardan birini seçebilir, ad veya numara arayabilir, **Yakınımdakiler** ile konumuna yakın bilinen durakları görebilirsin. Konum yalnız düğmeye bastığında istenir ve saklanmaz. Durağı seçince Kayseri Ulaşım’ın bildirdiği yaklaşan araçlar, kalan dakikalar ve tahmini varış saatleri görünür. **Yenile** ile tekrar sorgula. Veriler 30 saniye önbellekte tutulur. Hatta dokunarak veya hat numarası girerek bugünkü hat ucu kalkış tarifesini açabilirsin.
- **Otobüs (Kayseri):** `/otobus 7548` bir durağa yaklaşan otobüsleri ve kaç dakikada geleceklerini gösterir (durak numarası tabelada ve kayseriulasim.com'da yazar). `/otobus ekle 7548 okul` durağı adıyla kaydeder, sonra `/otobus okul` ya da "okul durağına otobüs ne zaman gelir?" yeter. Numarayı cümle içinde de söyleyebilirsin: "9. durak otobüslerini söyle", "9. duraktayım", "9 nolu durağa ne geliyor?", "durak 7548" o numaralı durağa bakar; yapay zekâ cümleyi yanlış anlasa da Jarvis numarayı yakalar. **Belli bir hat:** `/otobus 1 250` (ya da `/otobus okul 250`) o duraktan yalnız 250'yi gösterir: kaç dakikada ve saat kaçta geleceğini ("13 dk (13:25), 23 dk (13:35)"), altında da 250'nin bugün **o durağa** geleceği saatleri (sıradaki üçü ve bütün gün). Site durağa geliş saati vermez, yalnız hattın iki ucundan kalkışları verir; Jarvis kalkış saatine yol süresini ekler. Yol süresi Kayseri Ulaşım'ın kendi canlı tahmininden (uygulamadaki "X dk") ölçülür: 250 o an durağa yaklaşıyorsa hangi kalkışın otobüsü olduğu bulunup süre ölçülür ve o durak-hat için saklanır (`otobus:gecis`), sonraki sorular onu kullanır. Durak henüz ölçülmemişse Jarvis 250'nin güzergâhından beş durağa daha bakar: yoldaki 250 önündeki her durakta görünür, o duraklar ölçülüp saklanır ve senin durağının süresi hattın bu ölçümlerinden mesafeye göre hesaplanır (11 Aralık akşamı 10 hatta denendi: otobüs durağı geçmişken ortalama 0,7 dk, en kötü 3,6 dk sapma). Hattın hiç ölçümü yoksa sabit hızla (18 km/sa) tahmin edilir. Cevabın altında sürenin ölçüm mü, hesap mı, tahmin mi olduğu yazar. Durak hattın güzergâhında yoksa bunu söyler ve uçlardaki kalkışları gösterir. Hat o an yaklaşmıyorsa bunu söyler, yaklaşan diğer hatları da gösterir. **Tarife:** `/otobus saat 250` hattın bugünkü kalkış saatlerini (hafta içi, cumartesi ya da pazar) ve sıradaki kalkışı gösterir. Tarife sitenin "Hareket Saatleri" tablosundan gelir, 12 saat saklanır; hattın iki ucundan kalkış saatleridir (durağa geliş saati için durağı da söyle), resmî tatiller hafta içi sayılır. Cümleyle de olur: "1. duraktan en yakın 250 ne zaman geçiyor?", "250'nin geçtiği saatler neler?". `/otobus ara erkilet` durak arar. **Konumuna göre:** Telegram'da 📎 → Konum → Mevcut konumumu gönder, ya da paneldeki **Otobüs** düğmesi (sohbetin üstünde): en yakın durağa gelen otobüsler gelir. Konum saklanmaz. En yakın iki durak aynı anda sorulur; Kayseri Ulaşım'ın sitesi cevap vermezse (zaman zaman kapanıyor) her durak için ayrı ayrı değil, tek cümleyle söyler. Durakların yeri hat hat öğrenilir: bir durağı numarasıyla sorunca oraya uğrayan hatların bütün durakları hemen öğrenilir. Ayrıca Jarvis 10 dakikada bir birkaç istekle şehrin hatlarını ve duraklarını arka planda tarar; hepsini tanıyınca durur, hatları iki haftada bir yeniler. En yakın bildiği durak 200 m'den uzaksa bunu söyler; o zaman tabeladaki numarayı bir kez sor. Veri Kayseri Ulaşım'ın sitesinin kullandığı adreslerden gelir; resmi bir API değildir, site değişirse `worker/src/bus.js` güncellenmeli. Kurulum gerekmez.
- **Tramvay (Kayseri):** `/tramvay ildem` o durağa tramvayların kaç dakikada geleceğini gösterir (`~` işaretliler canlı değil, tarifeye göre). `/tramvay duraklar` bütün durakları listeler. Telegram'da konum gönderince yakında bir tramvay durağı varsa o da gösterilir; daha yakınsa önce o. Panelde **Otobüs** yalnız otobüsleri, **Tramvay** yalnız tramvayı gösterir (yakında tramvay durağı yoksa en yakınının ne kadar uzakta olduğunu söyler). Tramvay durakları T1, T2, T3 hatlarının haritasından alınır (6 istek), iki haftada bir yenilenir (`worker/src/tram.js`). Varış süreleri sitenin tramvay sayfasının kullandığı adresten gelir.
- **Çıkış uyarısı:** `/cikis` sıradaki ders ya da fitness randevuna otobüsle yetişmek için ne zaman çıkman gerektiğini canlı gelişlere bakarak söyler ("08:47'de çık, 12 numaraya 08:52'de bin"). Bir kez ayarlanır: `/cikis durak` (numara ya da `/otobus ekle` ile kaydettiğin ad), `/cikis hat`, `/cikis yurume`, `/cikis yol`, isteğe bağlı `/cikis pay` (derse kaç dakika önce varmak istediğin, varsayılan 5). Bu bilgiler yalnız Jarvis'in kendi deposunda (KV) durur, repoya yazılmaz. Vakti gelince Jarvis çıkışa 10 dakika kala bir kez kendisi haber verir. Bugün dersten ya da fitness'tan yeni çıktıysan (son 3 saat) ya da iPhone'un "okula vardım" tetikleyicisi çalıştıysa zaten kampüstesin diye uyarmaz; "eve vardım" tetikleyicisinden sonra yine uyarır. `/cikis kapat` otomatik uyarıyı kapatır, `/cikis ayar` kayıtlı değerleri gösterir. "Ne zaman çıkmalıyım?", "evden kaçta çıkayım?" diye sormak da (yazarak ya da sesle) aynı cevabı verir. Yapay zekâ kotası harcamaz.
- **Telefonumu bul:** `/bul` (ya da "telefonumu bulamıyorum") yazınca iPhone'daki Jarvis uygulamasına 3 dakika boyunca 20 saniyede bir bildirim gider. Bulunca bildirime dokun, durur (`/bul dur` da olur). Bilgisayardan da çalışır: Telegram Desktop'tan yaz ya da paneli bilgisayarda açıp sağ üstteki menüden **Telefonumu bul**'a bas. Uygulamada bildirimlerin açık olması gerekir. Telefon sessizdeyse yalnızca titrer; sessizdeyken de ses çıkarması için [iCloud Bul](https://www.icloud.com/find) sayfasındaki "Ses Çal" kullanılmalı.

## Hava ve iPhone tetikleyicileri

- **Hava:** `/hava` (ya da "hava nasıl?") Kayseri'nin şu anki hava durumunu ve günün kalanını gösterir; `/hava yarın`, `/hava cuma` 7 gün ileriye kadar. Tahmin [Open-Meteo](https://open-meteo.com)'dan gelir (ücretsiz, anahtar gerekmez, yapay zekâ kotası harcamaz). Jarvis önemli bir durum olunca kendiliğinden de yazar: sabah 07:00'de bugün, akşam 21:00'de yarın için. Önemli sayılanlar: 0,5 cm'den çok kar, dondurucu yağmur, buzlanma (0°C ve altı, önceki 12 saatte yağış olmuşsa), günde 10 mm'den ya da saatte 4 mm'den çok yağmur, gök gürültülü fırtına, 60 km/sa üstü rüzgâr hamlesi ve -10°C altı. Eşikler `worker/src/hava.js` içinde.
- **Nemlendirici:** Jarvis her gün 09:00'da ve 23:00'te nemlendiriciyi hatırlatır. Salı ve cuma akşamı mesaja "1", çarşamba akşamı "2" eklenir. Komutu yok; saatler `worker/src/nemlendirici.js` içinde.
- **iPhone tetikleyicileri:** iPhone'daki **Kestirmeler** uygulaması bir şey olunca Jarvis'e haber verir, Jarvis de o ana uygun kısa bir mesaj yazar:
  - **Alarmı kapatınca:** günaydın, hava (önemli bir durum varsa uyarısıyla), bugünkü dersler ve derslikleri, fitness, bugün teslim edilecekler, geciken ödev sayısı, bugünkü hatırlatmalar, Aklımda.
  - **Okula varınca:** şu anki ya da sıradaki ders, dersliği ve kaç dakika sonra başladığı, öğle menüsü (14:00'ten önce), günün kalanındaki hava uyarıları.
  - **Eve varınca:** 2 gün içinde teslim edilecekler, akşamın hatırlatmaları, sıradaki ders, (15:00'ten sonra) yarının havası, Aklımda.

  Kurulum: `/kestirme` yaz; adımları ve sana özel üç bağlantıyı verir. Her tetikleyici için Kestirmeler > Otomasyon > **+** > **Alarm** (durdurulduğunda) ya da **Varış** (okul, ev) > **Hemen Çalıştır** > **URL'nin İçeriğini Al** eylemine bağlantıyı yapıştır. Altına **Metni Seslendir** eklersen iPhone, Jarvis'in yazdığını sesli de okur. Aynı tetikleyici 2 saatte bir kez yazar (birkaç alarmı art arda kapatınca tek mesaj gelir). Alarm 07:00'den önce kapanırsa sabahki ayrı hava uyarısı gelmez, günaydın mesajında zaten vardır. Yapay zekâ kullanmaz. Bağlantıyı paylaştıysan `/kestirme yenile`: eski bağlantılar çalışmaz olur, kestirmelere yenilerini yapıştır.
- **Hey Siri, Jarvis:** telefona dokunmadan sor. "Hey Siri, Jarvis" dersin, Siri "Efendim?" diye sorar, sen konuşursun, Jarvis'in cevabını Siri sesli okur; AirPods'la ya da arabada da çalışır. Konuşman iPhone'da yazıya çevrilir, soru Telegram'a yazmışsın gibi cevaplanır (yazarak sormakla aynı kotayı harcar; konuşma panelin ortak sohbetinde 🗣 ile görünür). Uzun cevapların başını okur, tamamı Jarvis sohbetinde kalır. Silme gibi işlerde yine onay ister: yeniden "Hey Siri, Jarvis" deyip "evet" demen yeter.

  Kurulum: `/siri` yaz; adımları ve sana özel bağlantıyı verir. Kestirmeler'de **Jarvis** adlı yeni bir kestirme: **Girdi İste** ("Efendim?") > **URL'nin İçeriğini Al** (bağlantı, Yöntem POST, İstek Gövdesi JSON, `metin` alanına **Sağlanan Girdi**) > **Metni Seslendir**. **Sürekli konuşma** için bu üç adımı **Yinele** (20 kez) içine al ve altına **Eğer** ekle: Sağlanan Girdi "teşekkür" içeriyorsa **Bu Kestirmeyi Durdur**. Siri her cevaptan sonra yeniden "Efendim?" der; ekran kilitliyken ve kulaklıkla da sürer (panel uygulaması bunu yapamaz: iPhone arka plandaki web uygulamasının mikrofonunu kapatır). İstersen **Eylem Düğmesi**'ne ya da **Arkaya Dokun**'a da ata. Bağlantı `/kestirme` bağlantılarıyla aynı anahtarı kullanır; `/kestirme yenile` hepsini değiştirir.

## İnisiyatif ve takip

“Bugün önerme” veya `/inisiyatif bugün önerme` yazdığında Türkiye saatiyle gece yarısına kadar otomatik önerilere ara verilir. Akşam takip soruları bir sonraki uygun akşama kalır. Bilgisayarı açtığında karşılama kartı çıkmaz. Sabah ve akşam özetlerinde ders ve teslim bilgileri kalır, çalışma önerisi ve değerlendirme sorusu atlanır. Özetlerin bu ayarı okuyabilmesi için GitHub iş akışlarında `CLOUDFLARE_API_TOKEN` gerekir.

Hatırlatmalar, işlem sonuçları ve doğrudan sorduğun soruların yanıtları devam eder. `/inisiyatif` ile durumu görebilirsin. Gece yarısında daha önce kapattığın özellikler kendiliğinden açılmaz.

- **İnisiyatif:** Jarvis günde 4 kez (10:30, 14:00, 18:00, 22:00) kimse sormadan durumu gözden geçirir: bugünkü ve yarınki dersler, 7 gün içindeki teslimler, geciken ödevler, 48 saatlik hatırlatmalar, mail ve duyurulardan bulunan tarihler, fitness, Aklımda, takipteki planlar, hava ve son konuşma. Söylemeye değer bir bağlantı görürse 💭 ile başlayan kısa bir mesaj yazar (ör. "Lab 3 bu gece bitiyor ve 15:00-16:45 dersin var; 17:00'ye çalışma hatırlatması kurayım mı?"), görmezse susar; çoğu tur sessiz geçer. Sabah özetinin, akşam önizlemesinin ve hava uyarısının zaten söylediklerini tekrar etmez, son 24 saatte iletilen önerileri metin ve konu anahtarıyla karşılaştırır. Model aynı öneriye farklı bir konu anahtarı verirse tekrar gözden kaçabilir.
  - **Sınırları:** Kararı yapay zekâ verir ama Jarvis kendiliğinden hiçbir iş yapmaz; bir şey önerirse sorar, "evet" dersen iş normal yoldan (silme ve iptalde yine onayla) yapılır. Mail içerikleri ona verilmez (dışarıdan gelen bir yazı Jarvis'in kendiliğinden mesajına karışmasın) ve mesajına bağlantı koymaz. Gece 00:00-07:00 arası düşünmez.
  - **Kota:** Her düşünme yaklaşık 50–80 neuron harcar, günde kotanın %2–3'ü. Bugünkü kotanın %70'i harcandıysa düşünmez, kalanı senin mesajlarına bırakır.
  - `/inisiyatif` son düşüncelerini ve sustuysa nedenini gösterir. Jarvis kaydı doğrulanmazsa bunu da görürsün. Aynı turda tekrar denemez, sonraki turda öneriyi yeniden değerlendirebilir. `/inisiyatif simdi` (ya da "bugün dikkat etmem gereken bir şey var mı?") hemen bakar. `/inisiyatif kapat` / `/inisiyatif ac`.
- **Takip:** "Yarın hocaya mail atacağım", "hafta sonu projeye başlayacağım" gibi bir plandan söz edersen Jarvis cevabın altına "👁 Takipteyim: yarın akşam soracağım" yazar ve o gün akşam 19:00'da sorar: "Hocaya mail atabildin mi?". Söyledikten en az 4 saat sonra sorar ("bu akşam yaparım" dersen ertesi akşam). Aynı mesajda 3 günden uzun süredir Aklımda'da bekleyen işleri de hatırlatır (aynı işi haftada birden sık sormaz). Cevabını normal yazman yeter ("attım", "kitabı iade ettim"). Hatırlatma ya da Aklımda'ya eklemesini istediğin işler ayrıca takip edilmez. Planı yakalamak ek kota harcamaz: mesajını anlayan aynı yapay zekâ çağrısında olur. `/takip` listeyi gösterir; `/takip sil 1`, `/takip kapat` / `/takip ac`.
- **Çevrem:** "Ahmet'e cuma kitabı götüreceğim dedim", "Ayşe'yle dün tatil planını konuştuk" ya da "Ahmet'in doğum günü 3 Mart" dersen Jarvis kişiyi, günü ve metni gösterip "kaydedeyim mi?" diye sorar; **evet** demeden yazmaz (sonuna **kaydet** eklersen doğum gününü sormadan yazar). Yeni bir kişinin adını kesme işaretiyle ("Ahmet'e"), unvanla ("Elif ablaya") ya da "anneme" gibi yaz; "ahmete" yalnız kayıtlı kişide tanınır, "kahveye gideceğim dedim" ise kişi sayılmaz. Başka bir soru cevap bekliyorsa ona dokunmaz, kaydetme komutunu gösterir. Sözleri günü gelince 09:00'dan sonra, hâlâ açıksa 18:00'den sonra bir kez daha; doğum günlerini bir gün önce ve o gün hatırlatır. "Ahmet'le en son ne konuştuk?", "kime ne söz verdim?", "Ahmet'in doğum günü ne zaman?", "Ahmet'e verdiğim sözü tuttum" da olur. Bu kayıtlar yapay zekâya gönderilmez ve loglanmaz; WhatsApp gibi uygulamalar okunmaz, yalnız senin yazdıkların tutulur.

## Komutlar

Telegram'da Jarvis botuna yazılır:

| Komut | Ne yapar |
| --- | --- |
| `/mailler` | Okul mailine gelen son mailler; `/mailler 1` en son maili tam metniyle, `/mailler burs` içinde "burs" geçenleri gösterir; `/mailler oku 3` listedeki 3. mailin tamamını okur, uzunsa sayfa sayfa (`/mailler oku 3 2` ikinci sayfa; "son mailin tamamını oku" da olur). Liste 10 dakikada bir güncellenir |
| `/odevler` | Bekleyen ve geciken ödevler (Canvas'tan o an okunur). Son 14 günün gecikenlerini listeler; daha eski teslim edilmemiş ödevlerin yalnız sayısını söyler ve Canvas'a yönlendirir |
| `/notlar` | Son girilen notlar ve derslerdeki güncel durum |
| `/final EE101` | Hedef ortalama (50-90 ya da `/final EE101 hedef 70`) için finalden kaç alman gerektiği. Canvas ağırlıkları yoksa hesap uydurmaz; `/final EE101 agirlik vize 30 odev 20 final 50` ile elle girilir, `agirlik sil` ile silinir. Final notu girilmişse dönem ortalamasını gösterir. Bütünleme hesaba katılmaz. "EE101 finalinden kaç almalıyım?", "70 ortalama için EE101 finalinde kaç almam lazım?" diye de sorulur, kota harcamaz |
| `/devamsizlik` | Her derste kullanılan ve kalan devamsızlık hakkı (saat). `/devamsizlik XX101` bugünkü dersi devamsızlık sayar, süre ders programından gelir; `/devamsizlik XX101 1` yalnız 1 saatini, `dun` ya da `2027-01-05` başka günü kaydeder; `sil` geri alır. Hak = haftalık ders saati × dönem haftası × sınır; varsayılan 14 hafta ve %30, `/devamsizlik donem 14` ve `/devamsizlik XX101 sinir 20` ile değişir. Sınıra bir haftalık ders kalınca hem kayıtta hem Günüm'de uyarır. Kayıt yalnız Jarvis'in deposunda (KV) durur, yapay zekâ kotası harcamaz. Cümleyle de olur: "devamsızlığım ne durumda?" listeyi gösterir, "dün XX101'e 2 saat girmedim" kaydeder (ders kodu şart; "XX101 devamsızlığım ne durumda?" kayıt açmaz). **Ders sonu yoklaması** (varsayılan kapalı): `/devamsizlik yoklama ac` ile açılınca bir dersin o günkü son saati bittikten 15–45 dakika sonra bir kez "derse girdin mi?" diye sorar; **hayır** o günü devamsızlık yazar (cevap gece yarısından sonra gelse de sorunun gününe), **evet** yazmaz, **sorma** yoklamayı kapatır (`/devamsizlik yoklama kapat` da). O gün dersten önce "okula vardım" kestirmesi tetiklendiyse, o gün için kayıt zaten varsa ya da başka bir onay bekliyorsa sormaz. Yapay zekâ kapalıyken de çalışır |
| `/harcama 85 yemek` | Harcama kaydeder; tutar başta ya da sonda olabilir (`/harcama yemek 85`), ilk kelime kategori, kalanı not. Tutar `85`, `85,50`, `1.250`, `₺85`, `85tl` biçiminde; başka gün için `dun`, `pazartesi`, `2027-01-05` eklenir. `/harcama` bu ayın toplamı ve kategori kırılımı, `/harcama ay gecen` önceki ay, `/harcama sil` son kaydı siler. **Bütçe:** `/harcama butce 3000` aylık, `/harcama butce yemek 1200` kategori bütçesi (en fazla 20), `/harcama butce` durum, `/harcama butce sil` / `/harcama butce yemek sil` kaldırır. Aylık toplam ya da kategori %80'i ve %100'ü ilk kez geçince kaydın cevabında (panelde formun altında) bir kez uyarır; silmeyle altına inilirse yeniden uyarabilir. `/harcama`, `/hafta` ve paneldeki Harcama bölümü kalan tutarı ve ayın kalan günlerine bölünmüş günlük harcanabilir tutarı gösterir. Bütçe ayrı bir anahtarda (`butce`) durur ve yedeğe girer. `/hafta` bu haftanın toplamını ve en çok harcanan kategoriyi gösterir; hafta iki aya yayılıyorsa toplamın yanında iki ayı da yazar ("Kasım ve Aralık"), bütçe satırı ise yalnız bu ayın bütçesidir ve ayın adıyla başlar ("Aralık bütçesi …"). Kayıtlar yalnız Jarvis'in deposunda (KV, ayda bir anahtar) durur; yapay zekâ kotası harcamaz. Cümleyle de olur: "yemeğe 150 lira harcadım", "dün markete 320,50 TL ödedim", "kahve için 45 TL harcadım" kaydeder (tutar rakamla ve TL/lira ile), "bu ay ne kadar harcadım?" özeti gösterir; "harcamadım" ya da soru cümlesi kayıt açmaz |
| `/odeme ekle kira 5000 1` | Düzenli ödeme (kira, fatura, abonelik): ad, tutar, ayın günü; isteğe bağlı kategori (`/odeme ekle netflix 230 15 eglence`, verilmezse ad). Ay o günü içermiyorsa ayın son günü sayılır (31 → Şubat'ta 28/29, Nisan'da 30). Bir gün önce 10:00'dan sonra hatırlatır (ayın 1'indeki ödemeyi önceki ayın son günü, yeni ayın ödemesi olarak); ödeme bu aya düşüyorsa ve bu ayın aylık ya da o kategorideki bütçesinin %90'ı harcandıysa hatırlatmaya bir bütçe satırı eklenir (yeni ayın ödemesi biten ayın bütçesiyle karşılaştırılmaz); o gün 19:00'dan sonra hâlâ ödenmediyse "ödedin mi?" diye sorar: **ödedim** o ayı ödendi sayar ve tutarı bugüne harcama olarak yazar (bütçe uyarısıyla), **hayır** yazmaz; cevap gece yarısından sonra gelse de sorunun ayı sayılır, yapay zekâ kapalıyken de çalışır. Başka bir onay bekliyorsa soru beklemez, sonraki turda gelir. `/odeme` liste (geciken satır vadesini, ödenmiş satır ödenmemiş ilk sonraki ayın vadesini yazar; vade başka yıldaysa yılıyla), `/odeme odedim 1` elle işaretler (ay verilmezse bu ay; bu ayın günü ödeme eklenmeden önceyse gelecek ay; gelecek ayınki erken de işaretlenebilir: `/odeme odedim 1 2027-04` ya da Yaklaşanlar'daki **Ödedim**. Aynı ay ikinci kez yazmaz; "5000 TL kira ödedim" ya da `/harcama` ile aynı tutar ve kategori/ad o ay zaten yazıldıysa ödendi sayılır, hatırlatılmaz ve sorulmaz), `/odeme sil 1` kaldırır (geçmiş harcamalar kalır). Ödemenin yazdığı harcama `/harcama sil` ya da panelden silinirse o ay yeniden ödenmemiş sayılır. En fazla 20 ödeme; kayıt yedeğe girer. Ödenmemiş ödemeler `/gunum`'de (bugün, yarın, bu ay gecikenler; en fazla 3 satır) ve panelin **Yaklaşanlar** bölümünde (7 gün, gecikenler bugünün satırında) görünür; oradaki iki dokunuşlu **Ödedim** düğmesi `/odeme odedim` ile aynı işi yapar. Eklendiği günden önceki ödeme günü gecikmiş sayılmaz |
| `/gorev ekle EE452 projesi \| cuma` | Son tarihli, adım adım işler. `/hedef`'ten ayrıdır: hedef haftada tek bir kişisel proje ya da alışkanlıktır, görevler aynı anda en fazla 5 tane olur ve her birinin son günü vardır. Adımları elle eklersin: `/gorev adim 1 Literatür tara \| 60 \| çarşamba` (süre dakika ve gün isteğe bağlı; gün son günü geçemez; görev başına en fazla 12 adım). `/gorev planla 1` son güne kadarki (en fazla 14 gün) boş vaktine göre en fazla 6 adım önerir: dersler, fitness randevuları ve haftalık fitness istekleri, saatli hatırlatmalar, sınavlar ve teslimler 15 dakika arayla dolu sayılır; adım günü bugünden son güne kadar olabilir. Öneri **evet** ya da `/gorev planla 1 onayla` ile kaydedilir (10 dakika geçerli; görev arada değiştiyse kaydedilmez), **hayır** siler. Plan için yapay zekâ gerekir; günde en fazla 3 plan istenir ve kota %70'i geçtiyse istenmez. Modele görev, adımlar, o derse ait ödevler ve boş saatler gider; mail ve not içeriği gitmez. `/gorev` açık görevleri son güne göre ve sıradaki adımıyla listeler, `/gorev 1` ayrıntıyı gösterir, `/gorev tamam 1 2` 1. görevin 2. adımını bitirir, `/gorev bitti 1` görevi kapatır (son 10 biten görev saklanır), `/gorev sil 1` onay ister (`/gorev sil 1 onayla`). `/gorev hatirlat 1 2 16:00` (ya da `yarın 16:00`) adım için hatırlatma kurar; aynısı varsa ikinci kez kurmaz. Adım bitince, görev kapanınca, silinince ya da kayınca zamanı gelmemiş hatırlatması da silinir. `/gorev kaydir 1 2` adımı yarından (günü ilerideyse o günden sonra) son güne kadar süresinin sığdığı ilk boş güne taşır; yer yoksa günü değiştirmez. Akşam 19:15'ten sonra bugüne düşen bitmemiş adımları, sonra günü geçip cevapsız kalanları (görevin son günü geçmediyse) bir kez sorar (en fazla 3): **evet** hepsini bitti işaretler, **hayır** kaydırır (yapay zekâ olmadan da); başka bir onay bekliyorsa yalnız komut örnekleriyle sorar; “2 bitti” ya da “sadece 1'i kaydır” yalnız o adımlara dokunur. `/gorev kaydir 1 2 perşembe` adımı o güne alır. Düz cümleler de çalışır (yapay zekâ gerekmez): “görevlerim ne durumda?”, “EE452 projesinde ne kaldı?”, “yeni görev: Staj defteri, son gün 05.01”, “EE452 projesine adım ekle: raporu yaz, 60 dakika, çarşamba”, “EE452 projesinde raporu bitirdim”, “sunumu erteliyorum”, “sunumu perşembeye al”, “EE452 projesini planla”. “EE452 projesi bitti” görevi kapatmadan önce sorar. İçinde “görev” ya da “adım” geçmeyen cümle yalnız tek bir açık adımla eşleşirse işlenir; yoksa normal sohbet gibi cevaplanır. Plan dışında yapay zekâ gerekmez |
| `/yedek` | Kişisel kayıtların yedeğini Telegram'a tek bir JSON dosyası olarak gönderir: hafıza notları, Aklımda, devamsızlık, harcama (son 13 ay), final ağırlıkları, bekleyen hatırlatmalar, fitness istekleri, çıkış ayarı, kayıtlı duraklar, kargolar, takipler, tanıma notu (konuşma günlüğü olmadan), harcama bütçesi, düzenli ödemeler, görevler, susturulan mailler ve anı defterinin yazıları. Erişim anahtarları, sohbet geçmişi ve konuşma günlüğü, önbellekler ve anı fotoğrafları girmez. Her pazar 21:30'dan sonra kendiliğinden gelir; dosyanın açıklamasında yalnız hangi kayıtların girdiği yazar. **Geri yükleme:** dosyayı Telegram'da Jarvis'e belge olarak gönder. Jarvis dosyayı doğrular (izin listesinde olmayan tek bir kayıt ya da bozuk biçim bütün dosyayı reddeder), neyin ekleneceğini ve neyin üzerine yazılacağını içerik göstermeden özetler, **evet** yazınca yazar (**hayır** vazgeçer, onay 10 dakika geçerli). Yedekte olmayan kayıtlara dokunmaz; fitness'ta yalnız kalıcı istekler değişir; tanımanın mevcut konuşma günlüğü kalır; harcama ayları yine 13 ayda kendiliğinden silinir; `jarvis-yedek-… (1).json` gibi tarayıcının yeniden adlandırdığı dosya da olur; hatırlatmalardan geçmiştekiler ve zaten olanlar atlanır, 100 sınırı aşılmaz |
| `/odak 50 EE452` | Süreli çalışma (odak) oturumu başlatır: süre 5–180 dakika (varsayılan 50), konu isteğe bağlı. `/odak` durumu gösterir, `/odak bitir` erken bitirir, `/odak iptal` kayda geçirmeden kapatır, `/odak 45 gorev 2 1` oturumu görev adımına bağlar. "50 dakika EE452 çalışıyorum", "odak modunu aç", "odağı bitir" de olur. |
| `/varlik` | Jarvis'in şu an ne yaptığını nasıl gördüğü: masada, derste, yolda, dışarıda, evde ya da uyuyor, ve neye dayandığı. "neredeyim" de olur. |
| `/teslim` | Telefon bildirimlerinin ayarı ve son 7 günde türlere göre ne olduğu (hemen, bekletildi, özete girdi, uygulamaya ulaşmayıp Telegram'dan gitti, panel açıktı, tekrar, bütçe doldu, süresi geçti). `/teslim derste kapat` derste bekletmeyi kapatır, `/teslim sinir 10` günlük sınırı değiştirir (0: sınırsız, en çok 50), `/teslim bugun` bugün yalnız önemli bildirimleri telefona gönderir ("bugün önerme" ile aynı), `/teslim kapat` her bildirimi eskisi gibi hemen gönderir. Ayar bütün otomatik bildirimlere uygulanır, uygulamadan da gelse Telegram'dan da |
| `/dersler` | Bugünün dersleri; bitiş saati geçmiş dersin yanında "bitti" yazar. `/dersler yarın`, `/dersler salı`, `/dersler 2027-01-05` de olur |
| `/fitness salı 13:00-14:30` | Her salı o saate fitness randevusu alır. Ayrıntı aşağıda |
| `/yemek` | Bugünün menüsü. `/yemek yarın`, `/yemek cuma`, `/yemek 17.11`, `/yemek 2027-01-05` de olur. Menü o güne kadar henüz yüklenmediyse hangi tarihe kadar yüklü olduğunu söyler |
| `/hatirlat 15:00 kütüphane` | Bugün 15:00'te hatırlatır (saat geçtiyse yarın). Hatırlatma metninin ilk 500 Unicode kod noktası saklanır. Aynı saate aynı metinle (büyük/küçük harf ve boşluk farkı sayılmaz) bekleyen bir hatırlatma varsa ikincisi kurulmaz, zaten kurulu olduğu söylenir. Hatırlatma 10 dakikadan fazla geç giderse (ör. Telegram hatası) mesaj kurulduğu saati, gün değiştiyse tarihi de söyler: "(14:00 içindi, gecikti)". |
| `/hatirlat yarın 09:30 hocaya mail` | Gün adıyla: `yarın`, `cuma`, `20.11`, `2027-01-05` |
| `/hatirlat 30 dk çay` | Şu andan itibaren: `dk`, `saat`, `gün` |
| `/hatirlatmalar` | Bekleyen hatırlatmalar (liste sırası kaydedilemezse numarasız gösterir; numarayla silmek için listeyi yeniden aç) |
| “1 ve 3 numaralı hatırlatmaları sil” | Seçilenleri yeniden numaralandırarak onaya sunar. “Evet” gösterilenleri siler. “Sadece ikincisini” yazarsan önizlemedeki ikinci kayıt için yeniden onay ister. |
| `/sil 2` | Son gördüğün `/hatirlatmalar` listesindeki 2 numaralı hatırlatmayı tarihi ve metniyle gösterip sorar; **evet** yalnız o kaydı siler (arada gönderildiyse ya da değiştiyse silmez), **hayır** vazgeçer; başka bir soru yanıt bekliyorsa önce onu yanıtlamanı ister. Yapay zekâ kapalıyken de çalışır (liste 24 saat hatırlanır). O kayıt arada gönderildiyse ya da silindiyse, ya da görülen liste bilinmiyorsa (süresi doldu, okunamadı) hiçbir şeyi silmez, güncel listeye bakmanı ister; sonradan araya giren kayıt numaraları kaydırmaz |
| `/not metin` | Metni hafızaya kaydeder |
| `/hafiza` | Hafızaya son kaydedilenler; `/hafiza staj` içinde "staj" geçenleri (en uygun 10; fazlası varsa toplamı ve gösterilmeyen sayısı), `/hafiza 12` 12 numaralı notu (fotoğrafsa fotoğrafıyla) gösterir (başka yılda kaydedilmiş notun tarihi yılıyla), `/hafiza sil 12` siler |
| `/tarihler` | Mail ve Canvas duyurularından bulunan yaklaşan tarihler (en fazla 20, fazlası varsa kaç tane kaldığı ve ilkinin günü; aynı gün saat sırasıyla, saatsizler sonda), sınavlarda kaç gün kaldığıyla; `/tarihler hatirlat 12` o tarih için hatırlatma kurar |
| `/firsatlar` | Sana uygun bulduğum son yarışma ve programlar; `/firsatlar tara` şimdi bakar |
| `/ara yarın Kayseri Ankara otobüs` | İnternette arar, kaynaklı kısa cevap yazar (`TAVILY_API_KEY` gerekir) |
| `/ozetle https://...` | Bağlantıdaki sayfayı okuyup özetler; arkasına soru da yazılabilir |
| `/panel` | Jarvis panelinin özel bağlantısı ve sabit giriş kodu (telefon ve bilgisayar için aynı); `/panel yenile` ikisini de değiştirir |
| `/islemler` | İşlem geçmişi. `/islemler bugün`, `/islemler son` ve `/islemler hata` filtreleri de var. `/sil` sorusu «Onay istendi» olarak görünür (sorun sayılmaz); silme «Tamamlandı», yapılmayan silme «Uygulanmadı» olur. |
| `/calisma 1 3` | Akşam listesinden tamamladığın çalışmaların numaralarını gece yarısına kadar yaz. Gece yarısından sonra yazarsan yanıt kaydedilmez ve süresinin dolduğu söylenir. `/calisma hepsi` ve `/calisma hiçbiri` de geçerli. Son yanıtın esas alınır. Ertesi sabah önce o günün teslimlerine, sonra kalan çalışmalara öncelik verilir. Tamamlanan çalışma ertesi sabah tekrar önerilmez. Canvas teslimleri değişmez. Yanıt vermezsen olağan teslim sırası korunur. Takip için mevcut `CLOUDFLARE_API_TOKEN` kullanılır. Takip kayıtları 48 saatte silinir. |
| `/durum` | Jarvis'in durumu: Canvas/mail kontrolü, sabah özeti ve akşam önizlemesi en son ne zaman çalıştı ve sonucu, yapay zekâ çalışıyor mu, bugünkü kotadan ne kadar harcandı ve kaç mesaj kaldı, bilgisayar bağlı mı, hangi isteğe bağlı anahtarlar girilmemiş. Bir şey ters gidince ilk bakılacak yer. İşleri görmek için `DISPATCH_TOKEN` gerekir |
| `/durum dunya` | Hata ayıklama: Jarvis'in kaynaklarını birleştiren dünya modelinin özeti (yalnız sayılar, eksik kaynaklar, Günüm'ün Dikkat kurallarının bulduğu risk sayıları ve okuma maliyeti). Model `/gunum`, `/simdi`, inisiyatifi, panelin günlük verisini, çıkış uyarısını ve ders sonu yoklamasını besler; dış ağa çıkmaz, Günüm ve inisiyatif dışında Canvas'a gitmez |
| `/kota` | Bugünkü yapay zekâ kotası: ne kadarı harcandı, kaç mesaj kaldı, ne zaman yenilenir. Kendisi kota harcamaz |
| `/hava` | Kayseri'de hava: şu an ve günün kalanı, önemli bir durum varsa uyarısı; `/hava yarın`, `/hava cuma` |
| `/inisiyatif` | Jarvis'in kendiliğinden yazması: durum ve son düşünceleri; `/inisiyatif simdi` hemen bakar, `/inisiyatif kapat` / `ac` |
| `/takip` | Takip ettiği planlar; `/takip sil 1`, `/takip kapat` / `ac` |
| `/cevre` | Kişiler; `/cevre Ahmet` bir kişi, `/cevre sozler` açık sözler, `/cevre dogumlar`, `/cevre son Ahmet`. Elle: `/cevre soz Ahmet \| kitabı götüreceğim \| cuma`, `/cevre dogum Ahmet \| 3 Mart`, `/cevre konusma Ahmet \| staj \| dün`, `/cevre tamam 3`, `/cevre sil 3`, `/cevre sil Ahmet` (onay ister) |
| `/kestirme` | iPhone tetikleyicilerinin kurulumu ve sana özel bağlantılar (alarm, okul, ev); `/kestirme yenile` bağlantıları değiştirir |
| `/siri` | "Hey Siri, Jarvis" kurulumu: Siri'ye konuşarak sor, cevabı sesli dinle |
| `/deprem` | Son depremler ve uyarı ayarları; `/deprem ekle İzmir`, `/deprem esik 4`, `/deprem kapat` |
| `/kargo 123456789012 kulaklık` | Kargoyu kaydeder, takip bağlantısını verir, her sabah hatırlatır; `/kargo` hepsi, `/kargo geldi 1` |
| `/eczane` | Kayseri'de bu gece nöbetçi eczaneler; `/eczane talas`, `/eczane hepsi` |
| Fotoğraf + altına `anı ...` | Fotoğraf hafızaya değil anı defterine gider (o günün sayfası; aynı gün yeniden gönderirsen değişir). `anı dün ...` dünün sayfası olur. `/ani` son sayfalar ve seri; `/ani son`, `/ani dün` ya da `/ani 2026-11-22` o günün fotoğrafını notuyla gönderir, altındaki komutlarla önceki ve sonraki sayfaya geçilir ("dünkü anıyı göster" de olur). `/ani sil bugün` siler. Noktasız "ani" (ani yağmur) sayılmaz |
| `/aklimda süt al` | Saati olmayan yapılacaklar listesi; `/aklimda` liste, `/aklimda bitti 1` ya da `/aklimda bitti süt`. "Aklımda kalsın, kitabı iade edeceğim" gibi cümleler de olur; saat söylemeden "hatırlat" dersen de buraya eklenir |
| `/tramvay ildem` | Tramvay kaç dakikada gelir; `/tramvay duraklar` |
| `/otobus 7548` | Durağa yaklaşan otobüsler ve kaç dakika (her hattın ilk tahmini saatiyle: `5 dk (14:03), 17 dk`); `/otobus 1 250` yalnız 250 hattı ve o durağa bugünkü geliş saatleri; `/otobus saat 250` tarifesi; `/otobus ekle 7548 okul`, `/otobus okul`, `/otobus ara erkilet`; `/otobus` kayıtlı ilk 3 durağı sorar, fazlası varsa kaç tane kaldığını yazar; `/otobus liste` kayıtlı durakların hepsi numaralarıyla (siteye sormadan; "liste" adlı bir durak kayıtlıysa da liste açılır, o durak numarasıyla sorulur); konum gönderince en yakın durak |
| `/cikis` | Sıradaki ders ya da fitness için evden ne zaman çıkmalısın (canlı otobüs gelişleri). Yolda yağış bekleniyorsa (sabahki hava tahmininden ya da günaydın kestirmesinden saklanan özet) yağmurda 10, kar ya da buzlanmada 15 dakika erken çıkmayı hesaba katar ve bunu söyler; otomatik uyarı da aynı hesabı kullanır. Tahmin yoksa hesap değişmez; ayar: `/cikis durak`, `/cikis hat`, `/cikis yurume`, `/cikis yol`, `/cikis pay`, `/cikis ayar`, `/cikis kapat` / `/cikis ac` |
| `/bul` | Telefonumu bul: iPhone'daki Jarvis uygulaması 3 dakika bildirimle çalar; `/bul dur` |
| `/kisilik` | Jarvis'in Iron Man'deki gibi kuru esprili ama kendi fikirleri olan karakteri (varsayılan açık): sorunca taraf tutar, katılmadığında söyler, ertelemeyi hafifçe iğneler, uykuna ve sağlığına dikkat eder; "Başka bir arzunuz var mı?" gibi hizmet kalıpları kurmaz. `/kisilik kapat` ile düz cevaplar |
| `/yeni` | Yeni sohbet: Jarvis önceki konuşmayı unutur. Hafıza notları, hatırlatmalar, listeler ve tanıma notu durur |
| `/tanima` | “Beni nasıl tanıyorsun?” da olur. Kendi eklediklerini ve Jarvis’in konuşmalardan çıkardıklarını ayrı listeler. |
| `/tanima tercih Kahve = sade` | “Kahve tercihimi sade olarak kaydet” de olur. “Kahve tercihimi sütlü olarak güncelle” aynı kaydı değiştirir. |
| `/tanima alışkanlık Okuma = günde 50 sayfa` | Aynı tür ve başlıkla yeniden yazınca eski değer değişir. Başlıkta büyük/küçük harf ve Türkçe karakter farkı gözetilmez. |
| `/tanima proje Jarvis = test aşamasında` | Proje durumunu kaydeder. `/tanima proje` tüm projeleri, `/tanima proje Jarvis` tek projeyi gösterir. Tercih ve alışkanlık için de aynı biçim geçerlidir. |
| `/tanima ekle Kısa yanıtları seviyorum.` | Sohbette kullanılmak üzere sabit bir bilgi ekler. En fazla 8 bilgi, her biri en fazla 140 karakter. |
| `/tanima düzelt 2 Kahveyi sade içiyorum.` | Listedeki ikinci maddeyi değiştirir. Düzeltilen çıkarım sabit bilgiler arasına taşınır. Başlıklı kayıtlarda yalnızca değeri yazman yeterli. |
| `/tanima sil 2` | Güncel listedeki ikinci maddeyi siler. Sıralama değişebileceği için önce `/tanima` ile numaraya bak. Tek madde silmek konuşma günlüğünü silmez. Gece özetinde aynı satırın geri gelmesi engellenir. Farklı ifadelerle yazılan benzer bilgiler tekrar çıkabilir. |
| `/tanima sil` | Bütün sabit bilgileri, tanıma notunu ve tanıma günlüğünü siler. Son 24 düzeltme ve silme için saklanan eski satırların özet değerleri de temizlenir. Otomatik öğrenme sonraki konuşmalarda devam eder. |
| `/hatalar` | “Yanlış anladın” dediğinde önceki soru ve yanıt kaydedilir. En yeni kayıt 1 numaradır. |
| `/hatalar öğret 1 /dersler yarın` | Aynı soruyu tekrar sorduğunda yarının derslerini doğrudan getirir. |
| `/hatalar unut 1` | Eşleşmeyi kaldırır. `/hatalar sil` tüm hata kayıtlarını ve eşleşmeleri siler. |
| `/dosya laplace nerede geçiyor` | Gönderdiğin ders dosyalarında arar, sayfa numarasıyla cevaplar; `/dosya` liste, `/dosya canvas EE201` Canvas dosyaları, `/dosya al 1 3`, `/dosya sil 3` |
| `/arastir konu` | Derin araştırma: birkaç arama, kaynak numaralı rapor |
| `/izle konu` | Konuya her gün bakar, yeni gelişme olunca yazar; `/izle`, `/izle sil 1` |
| `/sesli` | Sesli mesaja sesli cevap; `/sesli ozet`, `/sesli sabah ac` |
| `/izin` | Sormadan yapılan küçük işler; `/izin kaldir tarih` |
| `/kamera elimdeki ne` | Bilgisayarın kamerasına bakıp cevaplar |
| `/ekran bu hata ne diyor` | Ekran görüntüsü alır ve ne olduğunu anlatır ("ekranımda ne var?" de olur) |
| `/rutin film zamanı = /pc aç netflix ; /pc ses 40` | Rutin kaydeder; sonra yalnız "film zamanı" yaz. `/rutin` listeler, `/rutin sil film zamanı` siler |
| `/pilot hesap makinesi: 12 ile 7'yi çarp` | Açık bir uygulamayı adım adım kullanır. `/pilot onay KOD`, `/pilot dur` |
| `/kumanda` | Öndeki pencereyi sözle kullanma örnekleri: "kaydete tıkla", "aşağı kaydır", "videoyu 1.5 hıza al" |
| `/gmail` | Gmail: `/gmail oku 2`, `/gmail taslak 2 katılamayacağımı söyle` (taslak kaydeder, göndermez) |
| `/takvim` | Google Takvim: bugün, `/takvim yarın`, `/takvim hafta` |
| `/el takip https://… 1500` | Jarvis'in eli: fiyat hedefin altına inince ekran görüntüsüyle haber verir. `/el ara kablosuz kulaklık` ve `/el bilet kayseri istanbul cuma otobüs` (ya da uçak) birkaç kaynaktan üç seçenek ve bağlantı getirir; İstanbul otobüslerinde iki yakaya da bakar. `/el form …` bir formu doldurur ve son düğmede onayını bekler (`/el onay 123456`, `/el vazgec`). `/el liste`, `/el kontrol 2`, `/el devam 2`, `/el sil 2` |
| `/pc kilitle` | Bilgisayarı yönetir: `/pc`, `/pc ekran`, `/pc kamera`, `/pc konum`, `/pc getir devre raporu`, `/pc ses 30`, `/pc aç spotify`, `/pc dosyalar`; çalınırsa `/pc kayıp`, bulununca `/pc bulundu`; ilk kez `/pc bağla` |
| `/yardim` | Komut listesi |

“Yarın raporu hatırlat” dediğinde Jarvis saat sorarsa 10 dakika içinde `18:30` ya da `saat 18.30 olsun` yazabilirsin. Tarih ilk mesajdan alınır. “Vazgeçtim” veya `/yeni` bekleyen soruyu kapatır.

Hatırlatmalar 2 dakikada bir kontrol edilir, yani en fazla 2 dakika gecikebilir. Bot sadece kendi sohbetine cevap verir.

### Tanıma notu nasıl güncellenir?

Jarvis gece 04.00’ten sonra son konuşmalardan bir özet çıkarır. Sabitlediğin bilgiler ayrı tutulur ve bu özetle değişmez. Sohbet modeli çelişki olduğunda senin kaydına öncelik verir. Parola ve kart bilgisi gibi gizli bilgileri profiline ekleme.

Tek madde silmek kaynak konuşmaları silmez. Günlükte veya yeni konuşmalarda geçen bilgiler sonraki özette tekrar görünebilir. Profil temizliği sohbet geçmişinden, panel kayıtlarından ve `/hafiza` notlarından bağımsızdır. Yeni bir sohbet başlatmak için `/yeni` kullanabilirsin.

## Fitness randevusu

Bot, okulun rezervasyon sitesinden (LibreBooking) senin hesabınla fitness randevusu alır. Sitenin programlar için açtığı resmi kapıyı (API) kullanır; giriş ekranındaki güvenlik kodunu aşmaya çalışmaz. Kişi sayısını elle yaptığın gibi 1 olarak bildirir.

| Komut | Ne yapar |
| --- | --- |
| `/fitness salı 13:00-14:30` | Her salı için ister. Açık olan haftaları hemen alır, sonrakileri açıldıkça alır |
| `/fitness 27.11 13:00-14:30` | Sadece o gün için ister. `yarın`, `bu cuma` da olur |
| `/fitness` | İsteklerin ve önümüzdeki 2 haftanın randevuları; siteden kendin aldıkların da "(siteden aldın)" diye görünür |
| `/fitness sil 1` | Listedeki 1 numaralı isteği kaldırır (alınmış randevular durur) |
| `/fitness iptal pazartesi salı` | İki günün tüm fitness randevularını ve bekleyen isteklerini ek onay almadan iptal eder. Tarih de yazabilirsin. |
| `/fitness iptal 17.11` | O günün randevusunu sitede iptal eder ve o günü atlar. Siteden kendin aldığın randevuyu da iptal eder |
| `/fitness dene` | Alınamayan randevuları beklemeden yeniden dener |

**Konuşarak iki gün için randevu alma**

- “Pazartesi ve salı 13:00-14:30 fitness randevusu al” dersen Jarvis iki günü tek seferlik işler. Haftalık tekrar için cümleye “her” ile başla. Komutlardaki `/fitness salı 13:00` haftalık davranışı değişmez.
- “Salı ve pazartesi günü bir ile iki buçuk arasına fitness randevusu al” gibi günlük dildeki saatlerde önce tarih ve saatleri kontrol et. Onay için “evet”, vazgeçmek için “hayır” yaz. Onay gelmeden randevu alınmaz.
- Sonuç her gün için ayrı gösterilir. “Alındı” yanıtı için sitenin bir rezervasyon numarası döndürmesi gerekir. Onay bekleyenler ayrıca belirtilir. `/fitness` yazarak sitedeki güncel randevularını kontrol edebilirsin.

Bitiş saati yazılmazsa 1,5 saat sayılır. Site en fazla 2 hafta sonrasına randevu verdiği için her randevu, tarihinden 2 hafta önce aynı saatte açılır; bot en geç 2 dakika içinde alır ve haber verir. Alamazsa bir kez haber verir, önce yarım saat sonra 6 saat arayla yeniden dener.

**Çakışan seanslar** Aynı gün ve başlangıç saati tek başına yeterli değildir. Bitiş de aynıysa mevcut randevu gösterilir. Süreler kısmen çakışıyorsa mevcut randevu korunur ve yeni istek otomatik denenmez. Çakışmayı giderdikten sonra `/fitness dene` ile bekleyen istekleri yeniden kontrol edebilirsin. Bitişik seanslar çakışmış sayılmaz. Site kendi kurallarına göre isteği yine reddedebilir.

**Dersle çakışan fitness randevuları** için Jarvis saatlik site kontrolünde önümüzdeki 48 saate bakar. İlk çakışmayı bildirir, sonraki kontrolde daha önce bildirilmemiş bir çakışma varsa onu gösterir. Saat 00.00–07.00 arasında veya `/inisiyatif kapat` seçiliyken otomatik öneri göndermez. Aynı seans için başarıyla gönderilen uyarıyı tekrarlamaz.

`/fitness öneri` veya “Fitness randevum dersimle çakışıyor mu?” ile önümüzdeki yedi günün ilk çakışmasını kendin de kontrol edebilirsin. Bu sorgu, otomatik öneriler kapalıyken de çalışır.

- Jarvis seans süresini korur. Aynı gün 08.00–22.00 arasında, en az 30 dakika sonra başlayan, derslerle arasında 15 dakika olan ve mevcut seansla örtüşmeyen saatleri arar. Bekleyen hatırlatmaların zamanlarını da mümkünse dışarıda bırakır.
- Eski seansın öncesi ve sonrasındaki en yakın birer aralığı salon takviminde kontrol eder. Dolu görüneni önermez. Salon bilgisi alınamazsa belirtir. Salonun açık görünmesi kişi kontenjanını garanti etmez.
- Öneri randevunu değiştirmez. Mesajdaki tarihli `/fitness taşı` komutunu gönderirsen Jarvis değişikliği önce onayına sunar.

**Saat değişikliği** için “Salı günkü randevumu 11.30’a çek” veya `/fitness taşı salı 11:30` yaz. Bitişi belirtmezsen seansın süresi korunur. Başlangıç ve bitişi birlikte vermek için `/fitness taşı 15.12 11:30-13:00` kullan. Randevu o gün tek ve henüz başlamamış olmalı.

Jarvis iki saati karşılaştırır ve salon takviminden uygunluğu sorgular. Takvim tek başına kişi kontenjanını garanti etmez. On dakika içinde “evet” yazarsan kayıt yeniden kontrol edilir. Sadece o seansın saatleri mevcut kayıt üzerinden güncellenir. Haftalık programın sonraki tarihleri korunur. Site işlemi reddederse Jarvis eski randevuyu silmez veya yeni bir tane oluşturmaz. Sonuç belirsizse tekrar denemeden önce `/fitness` ile listeye bak.

Site tek kaydı güncellemeyi desteklemiyorsa, kayıt ayrıntıları doğrulanamıyorsa veya kayıt sitede bir grubun ya da tekrarlayan serinin parçasıysa değişikliği siteden yap. İşlem sonucu `/islemler` içinde gösterilir.

**Birden fazla günün iptali** için “Pazartesi ve salı günkü fitness randevularımı iptal et” yaz. Jarvis iki tarihi birlikte gösterir. Tarihler doğruysa “evet” yaz. Her günü ayrı kontrol eder ve sadece silme başarılı olup randevu güncel listeden kalktığında “iptal edildi” der. Bir gün başarısız olursa diğer günün sonucunu da gösterir. Seçilen günlerdeki bekleyen yeniden denemeler durur. Haftalık programın diğer tarihleri değişmez. İptal doğrulanamazsa `/fitness` ile güncel listeyi kontrol et.

**Siteden kendin aldıkların:** Jarvis sitedeki randevularını saatte bir (ve `/fitness` yazınca hemen) okur. Siteden elle aldığın randevular da listede, sabah ve okul kestirmelerinde, inisiyatifte ve paneldeki yaklaşanlarda görünür; haber mesajı gelmez. Jarvis'in aldığı bir randevuyu siteden iptal edersen bunu fark eder, o günü yeniden almaz (listede 🚫 "sitede iptal edilmiş" yazar). Siteye girilemezse yarım saat sonra, şifre yanlışsa 6 saat sonra yeniden dener.

Giriş için rezervasyon sitesindeki kullanıcı adın ve şifren `BOOKED_USERNAME` ve `BOOKED_PASSWORD` secret'larına girilir, ardından **Botu kur** iş akışı bir kez çalıştırılır. Bu ikisi girilmeden `/fitness` çalışmaz. Şifreyi değiştirirsen secret'ı güncelleyip **Botu kur**'u yeniden çalıştır.

## Kaldığım yer

Telefon ve bilgisayar panelinde **Aklımda → Kaldığım yer** bölümünden bir sonraki adımını ekle, düzenle veya **Tamamlandı** ile kaldır. Aynı satır Telegram ve sesli sohbetten de kullanılabilir. Bilgisayarın açık olması gerekmez.

- “Burada bırakıyorum, yarın devam ederiz” dediğinde Jarvis sonraki adımı sorar. “Sonraki adımım raporun sonuç bölümünü yazmak” diyebilir veya `/devam kaydet Raporun sonuç bölümünü yaz` kullanabilirsin.
- “Nerede kalmıştım?” ya da `/devam` kaydı gösterir. Aynı anda tek adım tutulur. Üzerine yazmak için `/devam güncelle Grafikleri kontrol et` yaz.
- “Kaldığım iş tamamlandı” ya da `/devam bitti` açık adımı siler. Sadece “tamamlandı” demek hangi işin bittiğini belirtmediği için bu kaydı kapatmaz.

Adım, sen değiştirene veya bitirene kadar Jarvis’in ortak deposunda kalır. Önceki sohbet mesajları ayrıca korunur. Dosyalar, açık pencereler ve ekran görüntüleri taranmaz. Bu işlem alarm veya takvim kaydı oluşturmaz.

## Günlük plan

### Günüm, takvim ve bildirimler

- **Günüm** dersleri, fitness randevularını, kişisel planları, bekleyen hatırlatmaları, önemli tarihleri ve Canvas teslimlerini sırayla gösterir. Saati geçen bir kayıt kendiliğinden tamamlanmış sayılmaz. Dışarıdan gelen kayıtlardaki **Bitti işaretle** yalnız Jarvis'teki takip durumunu değiştirir. Fitness randevusu için **Randevular** düğmesiyle site işlemi ayrıca onaylanır.
- **Takvim** bugünden itibaren yedi günü gösterir. 08.00–22.00 arasında görünen boşluklardan birini veya **Plan ekle** düğmesini seç. Başlık ve saatleri düzenleyebilir, erteleyebilir, tamamlayabilir ya da silebilirsin. Çakışma varsa kaydetmeden önce görünür. Planlar panelde cihazlar arasında eşitlenir. Hatırlatma veya alarm kurmaz. Son yedi günden kalan açık planları **Günüm** üzerinden bugüne taşıyabilirsin.
- Üstteki **zil** geciken ve 24 saat içinde teslim edilecek ödevleri, devam eden ve bir saat içinde başlayacak işleri, Jarvis’in önerisini ve son 24 saatten en fazla 25 işlem sonucunu gösterir. Rozet öncelikli teslim ve etkinlik sayısını belirtir. Mevcut telefon bildirimi ayarı menüdedir.
- **Akıllı teslim:** Jarvis'in kendiliğinden yazdıkları (hatırlatma, Canvas, mail, ödeme, hava…) panel sohbetine her zaman hemen düşer; telefona bildirim olarak ne zaman gideceğine Jarvis karar verir. Hatırlatma, çıkış uyarısı, deprem, risk uyarısı ve sağlık kontrolü hiç beklemez. Diğerleri derste ders bitene (art arda dersler tek ders sayılır; ders sırasında eve vardıysan beklemez, okula ya da eve varınca bekleyenler bırakılır), gece 07:00'ye kadar bekler. Fırsat, menü, nemlendirici ve anı defteri gibi önemsizler en çok bir saat bekleyip tek bir özet bildirimde gelir. Süresi geçen bildirim (ör. 20 dakika önceki çıkış uyarısı) hiç gönderilmez, aynı metin aynı gün ikinci kez gelmez, telefona günde en fazla 15 bildirim gelir (önemliler sayılmaz) ve bir turda en fazla 3 bildirim gider, fazlası özetlenir. "Ödedin mi?" ya da "derse girdin mi?" gibi cevap bekleyen bir soru, cevap süresi dolmadan telefona ulaşamayacaksa beklemeden gelir. Panel telefonda ekrandayken (önemliler dışında) bildirim gelmez, bekleyenler de silinir; bilgisayarda açık duran panel telefonu susturmaz. Telefon arka plana atılıp panel 75 saniye sessiz kalırsa artık ekranda sayılmaz. Menüdeki **Derste bildirim bekletme** ve **Günlük bildirim sınırı** düğmeleri `/teslim` ile aynı ayarı değiştirir.
- **Çalışma modu (odak):** `/odak 50 EE452` ya da "50 dakika EE452 çalışıyorum" dediğinde süreli bir oturum başlar. Oturum boyunca kritik olmayan bildirimler (kargo, mail, Canvas, fırsat…) telefona gitmez, bitişe kadar bekler; hatırlatma, çıkış uyarısı, deprem gibi önemliler yine gelir. Süre dolunca Jarvis haber verir, oturum `/hafta`'daki "Odak oturumları" bölümüne geçer. Konu açık bir görev adımına uyuyorsa (ya da `/odak 45 gorev 2 1` ile) oturum o adıma bağlanır ve bitince "adım bitti mi?" diye sorulur; **evet** adımı işaretler. Bilgisayar bağlıysa program, oturum boyunca odak listesindeki bir uygulamaya (Discord, Steam, oyun başlatıcıları…; `config.json`'daki `"odak_uygulamalar"` listesiyle değiştirilebilir) geçtiğinde yalnız o bilgisayarda bir uyarı gösterir; uygulama adı ya da pencere başlığı Jarvis'e hiç gitmez, sonunda yalnız kaç kez geçtiğin söylenir. Program hiçbir şeyi engellemez, kapatmaz ya da sistem ayarı değiştirmez (yönetici izni gerekmez). Bilgisayar bağlı değilse ya da program eskiyse oturum aynen çalışır; uyarı için programın 7. sürümü gerekir (`/pc bağla`).
- **Varlık algısı:** bilgisayar bağlıysa ve son 5 dakikada klavye ya da fare kullanıldıysa masa başında sayılırsın; bildirim o zaman telefonla birlikte bilgisayara da Windows bildirimi olarak gelir. Bilgisayar programı yalnız boşta geçen süreyi söyler; pencere başlığı ya da uygulama adı hiç okunmaz. Program eskiyse, Windows bildirimleri kapalıysa ya da bildirim gösterilemezse yalnız telefona gider. Bunun için bilgisayar programının 6. sürümü gerekir: Telegram'da `/pc bağla` yazıp gelen dosyayı yeniden aç. `/varlik` şu anki tahmini (masada, derste, yolda, dışarıda, evde, uyuyor) ve dayanağını gösterir.
- Saatin altındaki **özet** Türkiye saatine göre 05.00–12.00 arasında sabah, 12.00–18.00 arasında gün içi, diğer saatlerde akşam görünümünü açar. Özet içinde iki görünüm arasında geçiş yapabilirsin. Akşam açık planları yarına taşımak için yeni saati onayla.
- Küre beklerken yavaşça genişleyip daralır, dinlerken sese tepki verir ve düşünürken merkeze toplanır. Sesli yanıtta tarayıcı destekliyorsa MP3 ses düzeyini veya sözcük geçişlerini izler. Konuşan ses (senin mikrofonun ya da Jarvis'in Google sesi) pes, orta ve tiz diye üç banda ayrılır: pes küreyi ve halkaları büyütür, orta halkalarda dönen bir dalga yapar, tiz parçacıkları titretip parlatır; hece vurgusunda ortadan dalga çıkar. Plan kaydından sonra ekranı kapatınca ışık halkası, öncelikli teslimlerde kırmızı dalga görünür.

Saatin altındaki **Fitness** düğmesi randevu kartını, **Ulaşım** düğmesi ise kayıtlı durakları ve otobüs aramasını açar. Kartları açmak mesaj taslağını değiştirmez. Konum yalnızca **Yakınımdakiler** seçildiğinde istenir.

Panelde saatin altındaki **Şimdi ne yapayım?** düğmesine dokun, `/simdi` yaz veya “30 dakikam var, ne önerirsin?” diye sor. `/simdi 30` da aynı işi yapar. 1–180 dakika belirtebilirsin. Jarvis bir seferde en fazla 45 dakika önerir. Ders ve fitness öncesinde 10 dakika, hatırlatma ve teslim öncesinde 5 dakika pay bırakır. Uygun süre 10 dakikanın altındaysa yeni iş önermez.

Önce devam eden ders ve randevulara, sonra yedi gün içindeki en yakın teslime (bugünün `/gorev` adımı, görevin son günü bu teslimden önceyse teslimden önce gelir; süre adımın süresini geçmez; 3 gün içindeki sınav yine en önde), ardından Kaldığım yer kaydına ve son olarak Aklımda listesinin ilk maddesine bakar. Ders programı, Canvas, hatırlatmalar ya da güncel fitness listesi eksikse boş zaman varsaymaz. Hafıza (sınavlar), devamsızlık ya da ödeme kaydı okunamazsa bunu "Eksik kaynaklar" satırında söyler ama öneriyi yine verir, çünkü bu kayıtlar boş zamanı değiştirmez. Öneri kayıtlı programa dayanır. İş, yol ve diğer kişisel planların kayıtlı değilse onları hesaba katamaz. Takvimi değiştirmez ve otomatik bildirim başlatmaz.

`/gunum` veya “Bugün beni ne bekliyor?” kalan dersleri, fitness randevularını, Canvas teslimlerini ve hatırlatmaları Türkiye saatine göre sıralar. `/gunum yarın` ertesi günü gösterir. Ders ve fitness saatleri çakışırsa uyarı verir. 7 gün içindeki sınavları (mail ve duyurulardan bulunan, başlığında sınav, vize, final, quiz, midterm ya da bütünleme geçen tarihler) "🎓 XX101 vizesi · 2 gün sonra" diye en üstte gösterir. 3 gün içinde sınav varsa ve ondan önce teslim edilecek bir ödev yoksa çalışma önerisini o sınava ayırır; blok sınav saatini geçmez, saati geçen sınav listeden düşer. `/simdi` de aynı kuralla önerir. Bugünün Günüm'ü en üstte en fazla üç satırlık bir **⚠️ Dikkat** bloğu gösterebilir (yapay zekâ kullanmayan kurallar, yeni okuma ya da bildirim yok): bugün girmezsen devamsızlık sınırı aşılacak ders (o ders aşağıdaki devamsızlık satırında ikinci kez çıkmaz, öteki derslerin uyarısı kalır); yarın sınav varken bu akşam 18–22 arasında 45 dakikalık boş vakit yoksa; son günü 3 gün içindeki bir görevin kalan adımları (süresiz adım 45 dakika), son günü daha erken ya da aynı olan görevlerin işiyle birlikte, son güne kadarki boş vakte sığmıyorsa ya da bir adım iki ya da daha çok kez kaydıysa; yarın vadesi gelen ödeme varken bu ayın aylık ya da o kategorideki bütçesinin %90'ı harcanmışsa (yarın yeni ayın 1'iyse biten ayın bütçesine bakılmaz). Kaynağı okunamayan kural susar. Üçü ayrıca kendiliğinden bildirilir (günde bir kez, sessiz saatlerde değil): devamsızlık son hakkı sabah 07:00'den sonraki ilk turda (dersi henüz başlamamışsa), sınav hazırlığı ve görev gecikmesi 16:30–18:00 arasında; aynı turdaki riskler tek mesajda gelir. Ödeme ve bütçe uyarısı ayrı bildirim olmaz, bir gün önceki ödeme hatırlatmasına satır olarak eklenir.

Jarvis 08.00–22.00 arasında görünen etkinliklere göre 45 dakikalık bir çalışma aralığı arar. Altında **Görev adımları** bloğu (en fazla 3 satır) `/gorev` adımlarını gösterir: o güne düşenler, bugünse günü geçmiş olanlar (ertelendi) ve son günü o gün ya da ertesi gün olan görevin günsüz sıradaki adımı. Adımlar boş bloklara çalışma aralığıyla çakışmadan yerleşir (süresiz adım 45 dakika); boş vakit bilinmiyorsa ya da sığmazsa saatsiz yazılır. Bugünün Günüm'ünde ilk yerleşen adıma 10 dakikadan fazla varsa, o adıma hatırlatma kurulmadıysa ve başka bir onay beklemiyorsa "hatırlatayım mı?" diye sorar; **evet** hatırlatmayı kurar (yapay zekâ olmadan da). En yakın teslimi dikkate alır. Kaynak eksikse veya bağlı fitness hesabının son güncellemesi iki saati geçtiyse eksikliği gösterir ve öneriyi atlar. Yol süresini ve dış takvimleri hesaba katmaz. Planı görüntülemek yeni bir hatırlatma veya randevu oluşturmaz.

## Ders programı

Ders programı kişisel bilgi olduğu ve repo herkese açık olduğu için dosyada değil, `DERS_PROGRAMI` adlı secret'ta durur. Her satırda bir ders yazılır; sıra gün, saat aralığı, ders, derslik ve isteğe bağlı bir nottur:

```
Pazartesi 10:00-11:45 EE452 F0C04
Salı 11:00-12:45 EE4005 EECAPSLAB uygulama
```

Dersin adını yazmana gerek yok: Jarvis kodu Canvas'taki derslerinle eşleştirir ve adın ilk kelimesini kodun önüne yazar (ör. `Digital EE452`). Canvas'ta bulamazsa sadece kodu gösterir.

Programı değiştirdikten sonra botun yeni programı görmesi için **Actions** > **Botu kur** > **Run workflow** ile botu bir kez yeniden kur.

## Yemek menüsü

Menü `data/menu.json` dosyasında durur. Her ay yemek listesi maille resim olarak geldiğinde mail ajanı resmi kendisi okur (OCR), dosyayı günceller ve Telegram'a haber verir. Okuma neredeyse hatasızdır ama resimdeki "+" işaretini ya da tek bir harfi yanlış okuyabilir; yanlış bir satır görürsen `data/menu.json` içinde elle düzeltebilirsin.

Liste geldiği anda bir sebeple işlenmezse yeni ay yine kaçmaz: menüde bugün ve sonrası kalmadığında (ayın ilk günü, ya da ayın son hafta sonu) mail ajanı saatte bir gelen kutusundaki son yemek listesini kendisi bulup okur. Aynı maili bir kez okur; yeni ayın listesi henüz gelmediyse geldiği ilk saatte alır.

Son gelen listeyi elle yeniden okutmak için: **Actions** > **Canvas bildirimleri** > **Run workflow** > "Gelen kutusundaki son yemek listesini yeniden oku" kutusunu işaretle.

## Kurulum (yaklaşık 15 dakika)

Hiçbir anahtarı koda, sohbete ya da herkesin görebileceği bir yere yazma. Üçü de sadece GitHub Secrets'a girilecek.

### 1. Telegram botu

1. Telegram'da **@BotFather**'a yaz, `/newbot` gönder, bota bir isim ver.
2. BotFather'ın verdiği anahtarı kopyala (`123456:ABC...` biçiminde). Bu `TELEGRAM_BOT_TOKEN`.
3. Yeni botunun sohbetini aç ve ona herhangi bir mesaj yaz (ör. "merhaba"). Bunu yapmazsan bot sana yazamaz.
4. Tarayıcıda şu adresi aç (`<ANAHTAR>` yerine bot anahtarını koy):
   `https://api.telegram.org/bot<ANAHTAR>/getUpdates`
5. Çıkan yazıda `"chat":{"id":123456789` kısmındaki sayı senin `TELEGRAM_CHAT_ID` değerin.

### 2. Canvas erişim anahtarı

1. Canvas > Hesap > Ayarlar > **Yeni Erişim Anahtarı**.
2. Amaç: `Jarvis`. Son kullanma tarihini boş bırakabilir ya da dönem sonunu seçebilirsin.
3. Oluşan anahtarı hemen kopyala, bir daha gösterilmez. Bu `CANVAS_TOKEN`.

### 3. GitHub Secrets

Repoda **Settings > Secrets and variables > Actions > New repository secret** ile üç secret ekle:

| İsim | Değer |
| --- | --- |
| `CANVAS_TOKEN` | Canvas erişim anahtarı |
| `TELEGRAM_BOT_TOKEN` | BotFather'ın verdiği anahtar |
| `TELEGRAM_CHAT_ID` | getUpdates'te gördüğün sayı |
| `ZIMBRA_EMAIL` | Okul mail adresi (isteğe bağlı, mail ajanı için) |
| `ZIMBRA_PASSWORD` | Okul maili şifresi (isteğe bağlı, mail ajanı için) |
| `CLOUDFLARE_API_TOKEN` | Cloudflare'de "Edit Cloudflare Workers" şablonuyla üretilen anahtar (isteğe bağlı, bot için) |
| `BOOKED_USERNAME`, `BOOKED_PASSWORD` | Rezervasyon sitesindeki kullanıcı adın ve şifren (isteğe bağlı, `/fitness` için) |
| `DERS_PROGRAMI` | Ders programın, yukarıdaki biçimde (isteğe bağlı: `/dersler`, sabah özeti ve akşam önizlemesi için) |
| `TAVILY_API_KEY` | tavily.com'un verdiği anahtar (isteğe bağlı: internette arama ve sayfa özeti için) |
| `TRACK17_KEY` | 17track.net API'nin verdiği anahtar (isteğe bağlı: kargo takibi için) |
| `PROFIL` | Fırsatların sana uygunluğu için kısa profilin (isteğe bağlı; bölüm, sınıf, beceriler, projeler, ne aradığın; telefon ve e-posta koyma) |
| `GOOGLE_TTS_KEY` | Google Cloud'un Text-to-Speech anahtarı (isteğe bağlı: panelde cevapları Google'ın Türkçe sesi okusun diye; kurulumu aşağıda) |
| `GMAIL_ADRES`, `GMAIL_UYGULAMA_SIFRESI` | Gmail adresin ve uygulama şifresi (isteğe bağlı: `/gmail`; yukarıda "Gmail ve Google Takvim") |
| `GOOGLE_TAKVIM_ICS` | Takviminin gizli iCal adresi (isteğe bağlı: `/takvim` ve Günüm) |
| `ANTHROPIC_API_KEY` | Claude API anahtarı (isteğe bağlı, ücretli: sohbet ve ders dosyası cevapları için; kurulumu aşağıda) |
| `GROQ_API_KEY` | Groq'un verdiği anahtar (isteğe bağlı: Cloudflare kotası dolunca yedek model için; kurulumu aşağıda) |
| `GEMINI_API_KEY` | Google AI Studio'nun verdiği anahtar (isteğe bağlı: paneldeki sesi Gemini yazıya çevirsin diye; kurulumu aşağıda) |
| `DISPATCH_TOKEN` | GitHub'da üretilen, yalnızca bu repoda "Actions: Read and write" izni olan anahtar (isteğe bağlı ama önerilir: kontrollerin zamanında çalışması için) |

Canvas adresi `https://canvas.agu.edu.tr` olarak ayarlı. Değiştirmek istersen aynı sayfada **Variables** sekmesine `CANVAS_BASE_URL` ekle.

#### Google sesi (isteğe bağlı)

Workers AI'da Türkçe konuşan bir ses modeli yok; paneldeki doğal Türkçe ses Google'ın Chirp 3 HD seslerinden gelir. Ayda 1 milyon harf ücretsizdir (günde 30 sesli cevap ayda 300 bin harf kadar tutar), Google faturalandırmanın açık olmasını ister.

1. [console.cloud.google.com](https://console.cloud.google.com)'da bir proje aç ve **Faturalandırma**'yı bağla (kart ister). Güvenlik için **Faturalandırma > Bütçeler ve uyarılar**'dan 1 dolarlık bir bütçe uyarısı kur.
2. **API'ler ve Hizmetler > Kitaplık**'ta **Cloud Text-to-Speech API**'yi etkinleştir.
3. **API'ler ve Hizmetler > Kimlik bilgileri > Kimlik bilgisi oluştur > API anahtarı**. Anahtarı düzenle ve **API kısıtlamaları**'nda yalnızca **Cloud Text-to-Speech API**'yi seç.
4. Anahtarı GitHub'da `GOOGLE_TTS_KEY` secret'ı olarak ekle ve **Botu kur**'u çalıştır. Panel açılınca menüdeki ses **Algieba (Google)** olur.

#### Claude sohbet modeli (isteğe bağlı, ücretli)

Sohbet ve ders dosyası (`/dosya`) cevaplarını Anthropic'in Claude Sonnet 5.6 modeli yazar. Ne istediğini anlamak, okunan bilgileri anlatmak ve fotoğraf okumak ücretsiz modelde kalır.

1. Önce Gemma ile karşılaştır: `worker/eval/README.md` "Sohbet karşılaştırması". Fark sana küçük gelirse ekleme.
2. [platform.claude.com](https://platform.claude.com)'da hesap aç, kredi yükle (otomatik yüklemeyi kapalı tut) ve bir anahtar oluştur. claude.ai Pro üyeliği bu krediyi içermez.
3. Anahtarı GitHub'a `ANTHROPIC_API_KEY` secret'ı olarak ekle, **Botu kur**'u çalıştır. `/durum` "Claude (bu ay): … Çalışıyor." demeli.

Harcama Jarvis'te ay ay sayılır (`/kota`, `/durum`) ve ayda yaklaşık 3 dolarda durur (`AYLIK_USD`, `worker/src/claude.js`). Sınır ya da kredi bitince, Claude cevap vermeyince ya da sayaç okunamayınca cevabı ücretsiz model yazar. Sayı token fiyatından hesaplanan bir tahmindir; kesin tutar Anthropic'in panelindedir.

Anthropic'e gidenler: mesajın, son konuşmanız, derslerin, bekleyen ödevlerin, görevlerin, Aklımda listen, ilgili hafıza notların ve anı açıklamaların, Jarvis'in seni tanıma notu; `/dosya` sorusunda dosyanın ilgili parçaları. Mailler, harcamalar, Canvas puanların ve öteki okunan sonuçlar, fotoğraf içeriği, kişiler (`/cevre`) gitmez; ama bunları sohbette kendin yazarsan yazdığın gider. Kapatmak için Cloudflare'de `jarvis` botunun ayarlarından `ANTHROPIC_API_KEY`'i ve GitHub'daki secret'ı sil.

#### Gemini ile ses tanıma (isteğe bağlı)

1. [aistudio.google.com/apikey](https://aistudio.google.com/apikey)'de yeni bir proje için anahtar oluştur. Faturalandırma bağlama: ücretsiz katman günde 300 kayıt çevirir (hak kışın 11.00'de, yazın 10.00'da yenilenir). Hak bitince Jarvis, Google'ın günlük sınır belirtmediği canlı modeline geçer; o da cevap vermezse Whisper devam eder.
2. Anahtarı GitHub'da `GEMINI_API_KEY` secret'ı olarak ekle ve **Botu kur**'u çalıştır.

Google'a yalnızca paneldeki bitmiş ses kaydı ve bir kelime listesi gider: `worker/src/sozluk.js`'deki yaklaşık 100 sözcük, ders kodların ve derslerinin adı. Gemini bir sözcüğü sürekli yanlış yazıyorsa onu `sozluk.js`'e ekle, ama listeyi uzatma (uzun liste öbür cümleleri bozuyor) ve kişisel bilgi yazma. **Ücretsiz katmanda Google bunları ürünlerini geliştirmek için [kullanabilir](https://ai.google.dev/gemini-api/terms).** Konuşurken görünen önizleme ve Telegram'daki sesli mesajlar Google'a gitmez. Vazgeçersen secret'ı GitHub'dan sil; Cloudflare'deki kopyayı da silmek gerekir (**Workers > jarvis > Settings > Variables and Secrets**).

#### Groq yedeği (isteğe bağlı)

1. [console.groq.com/keys](https://console.groq.com/keys)'te hesap açıp bir anahtar oluştur ve GitHub'a `GROQ_API_KEY` secret'ı olarak ekle. Ücretsiz planda kal: ücretli plana geçmediğin sürece fatura çıkmaz, sınır dolunca istek reddedilir.
2. **Botu kur**'u çalıştır. `/durum` "Yedek (Groq): çalışıyor" demeli.

Groq [sözleşmesine göre](https://console.groq.com/docs/legal/services-agreement) gönderilenlerle model eğitemez ve [varsayılan olarak saklamaz](https://console.groq.com/docs/your-data) (kötüye kullanım incelemesi için en fazla 30 gün; hesabın **Data Controls** sayfasından kapatılabilir). 18 yaş sınırı var ve sözleşme hizmetin tüketici kullanımı için olmadığını yazar. Hesabının gerçek sınırları [Limits](https://console.groq.com/settings/limits) sayfasındadır. Mesajı `openai/gpt-oss-120b` anlar, sohbeti `qwen/qwen3.8-27b` yazar (`worker/src/groq.js`).

### 4. İlk çalıştırma

1. Repoda **Actions** sekmesi > **Canvas bildirimleri** > **Run workflow**.
2. İlk başarılı kontrolden sonra Jarvis’e "Jarvis Canvas ajanı çalışıyor" mesajı gelmeli.
3. Bundan sonra kendiliğinden 10 dakikada bir çalışır. İlk çalışmada eski olaylar bildirilmez, sadece kaydedilir.

### Bildirim geçmişi ve kurtarma

Canvas ve okul maili ajanları hangi olayları bildirdiklerini GitHub Actions önbelleğinde tutar. `main` dalında `CLOUDFLARE_API_TOKEN` tanımlıysa aynı geçmişin son kopyası Jarvis KV deposunda da tutulur. Yeni bir anahtar oluşturman gerekmez. İlk başarılı kontrolde mevcut önbellek yedeklenir. Sonraki kontrollerde her çalışan ajan kendi yedeğini okur ve yalnızca farklıysa yazar.

- KV kayıtları `notify:v1:<repo numarası>:canvas` ve `notify:v1:<repo numarası>:mail` adlarını taşır ve otomatik silinmez. Canvas kaydında olay kimlikleri, teslim tarihleri ve bazı not değerleri bulunabilir. Mail kaydında mesaj numaraları ve kimlik özetleri bulunur. Mail metinleri ve ekleri bu yedeğe girmez.
- Önbellek boş, bozuk veya eskiyse geçerli yedek geri yüklenir. KV erişimi kesilirse geçerli yerel kayıtla devam edilir. Yerel kayıt da yoksa ilgili ajan hata verir ve sonraki kontrolde yeniden dener.
- İki kayıt da yoksa ajan ilk kurulum gibi davranır ve eski olayları sessizce kaydeder. Bu yüzden ilk yedek oluşmadan önce önbelleği silme. KV yazma hataları Actions kaydında uyarı olarak görünür.
- Birleştirmeden sonra ilk gündüz kontrolünde **Actions → Canvas bildirimleri** kaydına bak. KV'de iki ajan da çalıştıysa her iki anahtarın oluştuğunu doğrula. İçeriklerini paylaşma.

### Geçici okuma hataları

Canvas ve yemek menüsünde bağlantı koptuğunda veya sunucu 502, 503 ya da 504 döndürdüğünde Jarvis bir kez daha okumayı dener. Bir Worker isteğindeki tüm dersler ve menü toplam bir ek denemeyi paylaşır. Erişim reddi, istek sınırı veya `Retry-After` yanıtında tekrar yapılmaz. Bu mekanizma kayıt, silme, rezervasyon ve mesaj gönderme işlemlerini tekrarlamaz.

Bazı derslerin ödevlerine ulaşılamazsa erişilen kayıtlar görünür kalır. `/odevler` ve `/notlar` eksik ders sayısını bildirir. Panel bu sonucu tam bir liste olarak saklamaz. `/gunum` eksik Canvas verisiyle çalışma saati önermez.

### İşlem geçmişi

Telegram veya panel sohbetinde “Bugün benim için neler yaptın?”, “Hangi işlemler başarısız oldu?” ve “Son yaptığın işlemi göster” soruları kayıtları doğrudan okur. Yapay zekâ çağrılmaz ve işlemler tekrarlanmaz.

- `/islemler` en yeni 20 sonucu gösterir. `/islemler bugün` Türkiye saatini kullanır. `/islemler son` son kaydı gösterir.
- `/islemler hata` başarısız, uygulanmamış, çakışan veya doğrulanamayan işlemleri listeler. Sonradan başarıya ulaşan bir denemenin önceki hatası da geçmişte kalır.
- Kapsam sohbetten yapılan hatırlatma kurma ve silme, not ekleme ve silme, Aklımda listesi değişiklikleri, fitness rezervasyonları, iptaller ve zamanlanmış fitness denemeleridir. Fitness için her seans ayrı görünür. Geçmiş güncel randevu listesi yerine geçmez. Güncel durum için `/fitness` yaz.
- İşlem türü, sonuç, işlem zamanı ve varsa fitness seans zamanı 7 gün saklanır. Bu kayıtlara mesaj, not, e-posta metni veya rezervasyon numarası eklenmez. Sohbet geçmişi ayrı tutulur. `/yeni` işlem geçmişini silmez.
- Her sorguda son 100 kayıt grubu taranır. Değişiklik öncesi işlemler geriye dönük eklenmez. Kayıt yazılamazsa işlem tekrarlanmaz ve geçmişte eksik satır olabilir.

### Hızlı durum

`/durum hızlı` fitness listesinin son okunma zamanını, Canvas ve mail uyarısını ve kayıtlı site kontrollerini gösterir. Model çağırmaz, GitHub sorgusu yapmaz ve fitness sitesine giriş yapmaz. İki saatten eski bir fitness kaydı için uyarır. Güncel listeyi okumak için `/fitness`, kapsamlı kontrol için `/durum` kullan.

### Otomatik sağlık kontrolü

`DISPATCH_TOKEN` tanımlıysa Jarvis, Türkiye saatiyle 07.28–23.58 arasında on dakikada bir GitHub'da tamamlanan son **Canvas bildirimleri** çalışmasını kontrol eder. Bu iş akışı okul mailini de kapsar. Çalışma hata verdiyse veya başlangıcından beri 25 dakikadan fazla geçtiyse bir kez uyarır. Güncel ve başarılı bir sonuç gördüğünde düzelmeyi bildirir. GitHub'a ulaşılamazsa önceki durum korunur.

Bu kontrol tek tek mesajların teslimini doğrulamaz. Worker durursa otomatik uyarı da çalışmaz. Ayrıntı için Telegram'dan `/durum` yazabilir veya GitHub Actions kaydını açabilirsin.

Otobüs, tramvay ve eczane sitelerinin günlük kontrolü 11.02'de başlar. İlk tur kaçarsa veya Telegram uyarıyı reddederse aynı saat içinde on dakika arayla yeniden denenir. Tramvay duraklarını yenileme kontrolü her saatin 06, 16, 26, 36, 46 ve 56. dakikalarında yapılır.

## Bilmen gerekenler

- **Sessiz saatler:** 00:00 ile 07:00 arasında Canvas ve mail kontrolü yapılmaz, yani bildirim gelmez. Gece biriken her şey 07:00'deki ilk kontrolde gönderilir. Teslim hatırlatması geceye denk gelen ödevin hatırlatması öne çekilir ve 23:30'da gelir. Kendi kurduğun `/hatirlat` hatırlatmaları ve komut cevapları gece de çalışır. Saatleri değiştirmek için `jarvis/agents/canvas_notifier.py` ve `worker/src/logic.js` içindeki `QUIET_FROM` ve `QUIET_UNTIL` değerlerini değiştir.
- GitHub'ın kendi zamanlayıcısı güvenilir değil: 10 dakikalık bir işi saatlerce geciktirebiliyor. Bu yüzden `DISPATCH_TOKEN` girildiğinde Canvas/mail kontrolünü (10 dakikada bir), sabah özetini (08:00) ve akşam önizlemesini (21:00) bot başlatır. GitHub'ın zamanlayıcısı yedek olarak durur; sabah özeti ve akşam önizlemesi ikisi birden çalışsa da günde bir kez gider. Yedek geç kalırsa (ör. gece 02:00'de çalışırsa) göndermez, işi bota bırakır: sabah özeti yalnızca 08:00–12:00, akşam önizlemesi 21:00–24:00 arasında gider.
- `DISPATCH_TOKEN` şuradan üretilir: GitHub > Settings > Developer settings > Fine-grained tokens. Yalnızca bu repo seçilir, izin olarak yalnızca **Actions: Read and write** verilir. Süresi dolarsa bot Telegram'dan haber verir.
- Repoda 60 gün hiç değişiklik olmazsa GitHub zamanlanmış görevi durdurur ve sana e-posta atar; Actions sekmesinden tek tıkla yeniden açılır.
- Bot Cloudflare Workers'ta (ücretsiz plan) çalışır. `worker/` klasörü değişince **Botu kur** iş akışı onu kendiliğinden yeniden kurar ve Telegram'a bağlar.
- Repo herkese açık olduğu için iş akışı kayıtlarını herkes görebilir. Kod bu yüzden kayıtlara mail konusu, adres ya da hesap bilgisi yazmaz.
- Botun hata kayıtları Cloudflare panelinde durur: **Workers & Pages > jarvis > Logs**. Kayıtlar 3 gün saklanır ve yalnızca sen görürsün. Adresin `?` kısmı kayda yazılmaz. Bot ya da panel garip davranırsa ilk bakılacak yer burası.
- Bir çalışma hata verirse (ör. Canvas anahtarının süresi dolarsa) GitHub sana e-posta gönderir.
- Canvas anahtarı senin hesabınla her şeyi yapabilir. Sızdığından şüphelenirsen Canvas > Ayarlar'dan sil ve yenisini oluştur.

### Yanlış anlaşılan bir soruyu düzeltme

“Yarın okul kaçta başlıyor?” sorusunu yanlış anladıysa “Yanlış anladın” yaz. `/hatalar` ile numarayı kontrol et. Soru ilk sıradaysa `/hatalar öğret 1 /dersler yarın` yaz. Aynı soruyu yeniden sorduğunda Jarvis model çağırmadan yarının programını okur. Büyük harf, Türkçe harfler, boşluklar ve sondaki soru işareti eşleşmeyi değiştirmez.

**Sorun kaydı:** Jarvis kendi fark ettiği hataları da kaydeder: yapay zekâ cevap vermediğinde ya da kota dolduğunda, cevabına iç işlem adı sızdığında, planlayıcı işlem seçmeyip mesajdaki kelimeden iş yapıldığında, yeniden sorulduğu halde iş yapmadığında ve “yanlış anladın” dediğinde. Kayıtta mesajın, Jarvis'in cevabı ve saat durur. En fazla 100 kayıt, 30 gün tutulur ve bilgisayar bağlantısının durduğu yerde (PcHub) saklanır. Liste yalnızca `SORUN_KEY` secret'ı ile `/sorunlar` adresinden okunur; panel anahtarı burada geçmez. `SORUN_KEY` yoksa adres kapalıdır. Günlük bir Claude görevi listeyi okur, her sorunu (mesaj değiştirilerek) teste çevirir, düzeltir ve PR açar. PR'ı sen birleştirirsin.

Desteklenen sorgular `/fitness`, `/odevler`, `/notlar`, `/hatirlatmalar`, `/kota`, `/aklimda`, `/mailler`, `/yemek`, `/dersler` ve `/hava`. Son üçüne bugün, yarın veya bir gün adı ekleyebilirsin. Rezervasyon oluşturma, silme ve iptal işlemleri öğretilemez. Eşleşmeler ilgili hata kaydıyla birlikte tutulur. En eski kayıtlar 50 kayıt aşılınca düşer. Liste 60 gün güncellenmezse silinir.

## Kendi bilgisayarında denemek

```bash
export CANVAS_BASE_URL=https://canvas.agu.edu.tr
export CANVAS_TOKEN=...
export TELEGRAM_BOT_TOKEN=...
export TELEGRAM_CHAT_ID=...
python -m jarvis.agents.canvas_notifier
```

Testler: `python -m unittest discover tests` ve `cd worker && node --test`. Her PR'da GitHub da ikisini çalıştırır (`tests.yml`); kırmızıysa birleştirme.

Botu (Worker) bilgisayarında çalıştırmak için:

```bash
cd worker
npx wrangler@4 login                  # bir kez; yapay zekâ Cloudflare'de çalıştığı için gerekir
npx wrangler@4 dev --test-scheduled   # http://127.0.0.1:8787/panel
```

KV ve Durable Object yerelde, boş başlar; gerçek verine dokunmaz. Zamanlanmış işleri belirli bir saatte denemek için
(ör. 11:02'deki kendini deneme), saati milisaniye olarak ver:

```bash
curl -X POST "http://127.0.0.1:8787/cdn-cgi/local/explorer/api/local/scheduled?worker=jarvis" \
  -H 'Content-Type: application/json' -d '{"cron":"*/2 * * * *","scheduled_time":1797062520000}'
```

Windows'ta yerel çalışma zamanı Kayseri Ulaşım'a TLS hatasıyla bağlanamayabilir; Cloudflare'de bu sorun yok.

## Yapı

```
jarvis/
  agents/canvas_notifier.py   Canvas'ı okur, yeni olayları bulur, teslimleri hatırlatır
  agents/mail_notifier.py     Okul mailine bakar, yeni mailleri ve yemek listesini bulur
  agents/morning_summary.py   Sabah özetini hazırlar
  agents/evening_preview.py   Akşam önizlemesini hazırlar
  schedule.py                 Ders programını okur (DERS_PROGRAMI secret'ından)
  channels/telegram.py        Kanal: mesaj ve dosya gönderir (bütün ajanlar ortak kullanır)
  richtext.py                 Canvas'taki biçimli metni Telegram'ın anladığı biçime çevirir
  state.py                    Hafıza: görülen olayları tutar
  menu.py, menu_ocr.py        Yemek menüsünü okur; listeyi resimden çıkarır
  menu_import.py              Mailden gelen listeyi menü dosyasına işler
worker/                       Bot: komutlara anında cevap veren Cloudflare Worker
worker/src/fitness.js         Fitness randevuları (rezervasyon sitesinin API'si)
jarvis/recent_mail.py         Son mailleri botun deposuna (Cloudflare KV) aktarır
jarvis/panel_inbox.py         Canvas bildirimlerini botun deposuna kuyruk olarak yazar; bot panele bildirim olarak geçirir
worker/src/brain.js           Yapay zekâ: normal cümleleri ve sesli mesajları komutlara çevirir; parçaları beyin_*.js
worker/src/beyin_dongu.js     Ajan döngüsü: okumaya bağlı isteklerde okunanı görüp kalan işi seçme (en fazla 3 tur, yazmalar onayla)
worker/src/sohbet.js          Sohbet: iş istemeyen mesajlara sohbet modeliyle uzun cevap (geçmiş, kısa kişisel bağlam); işlerin sonucunu konuşma diliyle anlatma
worker/src/kota.js            Yapay zekâ kotası: her çağrının neuron tahmini, günlük sayaç, %80 uyarısı, /kota
worker/src/web.js             İnternette arama ve sayfa özeti (Tavily)
worker/src/pc.js              Bilgisayar bağlantısı (Durable Object, WebSocket); iç işleri pc_is_*.js
worker/src/el.js              Jarvis'in eli: /el satırını bilgisayardaki jarvis-el'e iletir, açık cümleleri tanır
worker/src/odak.js            Çalışma modu: süreli odak oturumu, teslimde bekletme, bitiş haberi, /hafta ve görev adımı bağı
worker/src/anlam.js           Anlamsal bellek: Workers AI gömmeleri PcHub'da (Vectorize yok), kelime tutmayınca anlamca arama
worker/src/pc_is_anlam.js     PcHub'daki gömme deposu: eşitleme, temizlik ve benzerlik
worker/src/varlik.js          Varlık algısı: masada, derste, yolda, dışarıda, evde, uyuyor (saf) ve /varlik
worker/src/teslim.js          Akıllı teslim: bildirimin telefona şimdi mi, sonra mı, özetle mi gideceği (saf); kuyruk pc_is_teslim.js, komut teslim_komut.js
worker/src/quake.js           Deprem uyarısı (AFAD, yedekte EMSC ve USGS)
worker/src/pharmacy.js        Nöbetçi eczaneler (haber sitelerinin listeleri)
worker/src/aklimda.js         Aklımda: saati olmayan yapılacaklar listesi
worker/src/gorev.js           Görevler: son tarihli işler ve elle eklenen adımlar (/gorev), tek KV anahtarı
worker/src/odeme.js           Düzenli ödemeler: kısa ay kuralı, bir gün önce hatırlatma, 19:00 "ödedin mi?", ödedim → harcama
worker/src/firsat.js          Fırsatlar: sabah aramaları ve son maillerden yarışma/programlar, profile göre puan, /firsatlar
worker/src/ani.js             Anı defteri: günde bir fotoğraf (KV), seri, /ani (Telegram'da sayfa sayfa)
worker/src/bus.js             Otobüs geliş süreleri, en yakın durak, hattın durağa geliş saatleri (kayseriulasim.com)
worker/src/cargo.js           Kargo takibi (bağlantı + hatırlatma; anahtar varsa 17TRACK)
worker/src/durum.js           /durum: işlerin son çalışması (GitHub API), yapay zekâ, bilgisayar, eksik kurulumlar
worker/src/dunya.js           dünya modeli: konum, sıradaki 48 saat, boş bloklar, sinyaller; /durum dunya, Günüm, inisiyatif ve panel okur
worker/src/kurallar.js        dünya modelinden çakışma ve risk kuralları (devamsızlık son hakkı, sınav hazırlığı, görev gecikmesi, ödeme ve bütçe); Günüm'ün Dikkat bloğu
worker/src/hava.js            Hava durumu (Open-Meteo): /hava, önemli durumlarda sabah ve akşam uyarısı
worker/src/nemlendirici.js    Nemlendirici hatırlatması: her gün 09:00 ve 23:00 (salı/cuma +1, çarşamba +2)
worker/src/kestirme.js        iPhone tetikleyicileri (Kestirmeler): alarm, okula varış, eve varış; "Hey Siri, Jarvis"
worker/src/ekran.js           /ekran ve /kamera: ekran görüntüsünü ya da kamera fotoğrafını görüntü modeline okutur
worker/src/arastir.js         /arastir: birkaç aramayla kaynaklı rapor
worker/src/izle.js            /izle: konu izleme, günlük tarama
worker/src/sesli.js           /sesli: Telegram'da sesli cevap ve sabah özeti
worker/src/izin.js            /izin: "hep izin ver" denebilen iki hatırlatma işi
worker/src/dosya.js           /dosya: ders PDF'leri ve slaytlarında kaynaklı soru-cevap, Canvas'tan alma
worker/src/pc_is_dosya.js     ders dosyalarının metni, gömmeleri ve araması (PcHub)
worker/src/pilot.js           /pilot: isteği bilgisayara iletir, sıradaki adımı yapay zekâya seçtirir (kurallar jarvis-el'de)
worker/src/kumanda.js         /kumanda: "kaydete tıkla" gibi cümleleri adımlara çevirir, bilgisayara iletir (kurallar jarvis-el'de)
worker/src/rutin.js           /rutin: tek sözle birkaç güvenli komut
worker/src/gmail.js           /gmail: IMAP ile okuma ve taslak (göndermez)
worker/src/takvim.js          /takvim: Google Takvim'in gizli iCal adresini okur, tekrarları hesaplar
worker/src/claude.js          Güçlü sohbet modeli: Claude Sonnet, aylık harcama sınırı
worker/src/groq.js            Yedek yapay zekâ: Workers AI cevap veremezse Groq (yalnız kullanıcının yazdıkları gider)
worker/src/sozluk.js          Gemini'ye verilen kelime listesi
worker/src/ses.js             Ses: Gemini ile yazıya çevirme, Whisper ipuçları ve süzgeci, vedalaşma sözleri, cevabın sesli okunacak hâli, Google'ın Türkçe sesi
worker/src/inisiyatif.js      İnisiyatif: günde 4 kez durumu gözden geçirir, gerekirse kendiliğinden yazar
worker/src/takip.js           Takip: söylenen planları ve bekleyen Aklımda işlerini akşam sorar
worker/src/cevre.js           Çevrem: kişiler, tarihli sözler, doğum günleri, son konuşmalar (/cevre), cümle tanıma ve hatırlatma; tek KV anahtarı
worker/src/hatalar.js         Yanlış anlama listesi: "yanlış anladın" denince önceki turu kaydeder (/hatalar)
worker/src/sorunlar.js        Sorun kaydı: Jarvis'in fark ettiği hatalar; günlük Claude görevi /sorunlar ile okur
worker/src/saglik.js          Kendini deneme: otobüs, tramvay, eczane sitelerini günde bir dener, bozulunca haber verir
worker/src/tanima.js          Tanıma: konuşmalardan her gece "seni nasıl tanıyorum" notu yazar, sohbete bağlam olarak verir
worker/src/panel.js           Jarvis paneli ve iPhone uygulaması: veriler, giriş, sohbet; sayfası panel_page.js (parçaları panel_stil.js, panel_govde.js, panel_kod_*.js)
worker/src/webpush.js         Uygulama bildirimleri (Web Push, VAPID)
pc/jarvis_pc.py               Windows'ta çalışan Jarvis programı (kurulum + komutlar)
data/menu.json                Yemek menüsü
.github/workflows/canvas.yml  10 dakikalık zamanlayıcı (Canvas + mail)
.github/workflows/morning.yml 08:00 zamanlayıcısı
.github/workflows/evening.yml 21:00 zamanlayıcısı
.github/workflows/deploy-worker.yml  Botu Cloudflare'e kurar
```

Yeni bir ajan eklemek için `agents/` altına bir dosya, `.github/workflows/` altına bir zamanlayıcı eklemek yeterli. Başka bir kanal (ör. WhatsApp) eklemek için `channels/` altına `send(text)` fonksiyonu olan bir dosya yazılır.
