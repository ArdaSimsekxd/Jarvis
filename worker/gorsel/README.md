# Panelin görsel kontrolü

Testler sayfanın kodunu sınar ama nasıl göründüğünü göremez. Bu düzenek paneli sahte veriyle yerelde açar ve başsız Chrome'la ekran görüntüsü alır; gerçek Canvas, KV ya da Telegram'a dokunmaz. Chrome sahte bir mikrofonla (bip sesi) açılır; mikrofona basan bir adım çekirdeğin sese tepkisini de gösterir.

```bash
cd worker
node gorsel/sunucu.mjs &                          # http://localhost:8799/panel#k
node gorsel/cek.mjs gorsel/ana.json               # bilgisayar boyu (1920×1080)
W=390 H=844 node gorsel/cek.mjs gorsel/ana.json   # telefon boyu
FAKE_DEVICES=0 node gorsel/sunucu.mjs             # hiçbir cihaz bildirim almıyorken
BOZUK=odeme,mem:notes node gorsel/sunucu.mjs      # bu KV anahtarları okunamıyorken (gorsel/yaklasan-eksik.json)
node gorsel/cek.mjs gorsel/teslim.json            # menüdeki telefon bildirimi ayarı (ayar sunucu açık kaldıkça kalır)
node gorsel/cek.mjs gorsel/gorevler.json          # Görevler: dolu, hatırlat, plan, hata, boş (siler: her boy için sunucuyu yeniden başlat)
```

Görüntüler geçici klasöre (`jarvis-gorsel`) ya da ikinci argümandaki klasöre yazılır. Adım dosyası: `{"wait":ms}`, `{"js":"..."}`, `{"click":[x,y]}`, `{"move":[x,y]}`, `{"shot":"ad"}`. Chrome başka yerdeyse `CHROME` ile yolunu ver. Panel arayüzünü değiştiren her PR'dan önce bilgisayar ve telefon boyunda bakılır.
