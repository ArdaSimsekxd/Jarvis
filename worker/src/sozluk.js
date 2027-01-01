// Gemini'nin ses tanımasına verilen kelime listesi (ses.js speechTerms). Hangi sözcük eklenir: yanlış duyulan, ayırt edici
// olan (ad, marka, terim, Jarvis'in kendi sözleri). Sıradan sözcük eklenmez ve liste ~100'de tutulur: 466 sözcükle denendiğinde
// listede olmayan cümleler bozuldu, sessizlikte bile sözcük uyduruldu. Kişisel bilgi yazılmaz: liste her kayıtla Google'a gider.
export const VOCABULARY = [
  "Jarvis, Aklımda, inisiyatif, kestirme, Siri, hatırlat, hatırlatma, unutturma, özetle, araştır, ertele, durdur, takvim, bildirim",
  "Canvas, vize, final, bütünleme, quiz, lab, laboratuvar, ödev, ödevlerim, sınav, slayt, derslik, staj, devamsızlık, devamsızlığım, TEKNOFEST, Erasmus",
  "diferansiyel, termodinamik, kalkülüs, lineer cebir, mukavemet, akışkanlar, MATLAB, Python",
  "yemekhane, yemekhanede, fitness, fitness randevusu, randevu, antrenman, protein, kalori, ilaç, reçete, nöbetçi eczane",
  "tramvay, otobüs, durak, Kayseri, Talas, Melikgazi, Kocasinan, Erciyes, Cumhuriyet Meydanı, İldem, Organize Sanayi, deprem, şemsiye",
  "harcama, harcadım, lira, fatura, kira, aidat, bütçe, abonelik, doğalgaz, kargo, kargom, çamaşır, deterjan",
  "ekran görüntüsü, bilgisayarı kilitle, uyku modu, sekme, klasör, müziği durdur, sesi kıs, mail, postaları, taslak",
  "Spotify, YouTube, Netflix, Chrome, Brave, Discord, Steam, WhatsApp, Instagram, Telegram, ChatGPT, Gmail",
].join(", ").split(", ");
