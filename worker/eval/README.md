# Planlayıcı değerlendirmesi

Jarvis'in Türkçe mesajları doğru işleme çevirip çevirmediğini gerçek modelle ölçer. Her vaka gerçek `converse()` kodundan geçer, ama hiçbir komut gerçekten çalışmaz: yalnızca "hangi komut çalışacaktı" kaydedilir. Canvas'a, Telegram'a, KV'ye ya da bilgisayara istek gitmez.

## Kurulum (bir kez)

1. Cloudflare panelinde sağ üstten **My Profile > API Tokens > Create Token**'a gir. **Workers AI** şablonunu seç, hesap olarak Jarvis'in hesabını işaretle, anahtarı oluştur.
2. Hesap kimliğini **Workers & Pages** genel bakış sayfasının sağındaki **Account ID** alanından kopyala.
3. PowerShell'de (anahtarı sohbete ya da bir dosyaya yazma):

```powershell
$env:CLOUDFLARE_ACCOUNT_ID="..."; $env:CLOUDFLARE_API_TOKEN="..."
cd worker; node eval/run.js
```

## Kota

Değerlendirme, Jarvis'le aynı günlük Workers AI hakkını kullanır. Ücretsiz planda fatura çıkmaz: hak bitince istekler reddedilir, kota her gün 03:00'te yenilenir. Bu yüzden bir çalıştırma en fazla 30 yeni model çağrısı yapar (yaklaşık 4.500 neuron, günlük hakkın yarısından az). Daha önce sorulmuş vakalar `eval/.cache/` önbelleğinden gelir ve kota harcamaz. Sınırı `--max-calls` ile değiştirebilirsin, ama yükseltirsen Jarvis o gün daha erken "düşünemiyorum" der.

## Vakalar

- `eval/cases.example.jsonl`: repoda duran uydurma örnekler. Repo herkese açık, gerçek mesaj yazma.
- `eval/cases.local.jsonl`: senin gerçek mesajların. Git'e girmez. Telegram'da `/hatalar` Jarvis'in yanlış anladığı mesajları listeler, iyi bir başlangıçtır.

Her satır bir vaka:

```json
{"id":"yemek-01","cat":"yemek","msg":"yarın yemekte ne var","expect":{"run":[{"command":"yemek","args":"/^15\\.11\\.2026$/"}]}}
```

- `run`: çalışması gereken komutlar. `[]`: hiçbir komut çalışmamalı. `args` `/.../` biçimindeyse düzenli ifadedir.
- `confirm: true`: Jarvis "evet" onayı beklemeli.
- `say`: Jarvis yalnızca yazıyla cevap vermeli. `"/saat/"` gibi verilirse cevabın da buna uyması gerekir.
- `now` (isteğe bağlı, `"2026-11-14 11:10"` biçiminde) ve `history` (önceki konuşma, `[{"u":"...","a":"..."}]`).

## Çalışma düzeni

1. `node eval/run.js` ile ölç. Sonuç `eval/results/` klasörüne yazılır.
2. `src/beyin_istem.js`'teki talimatı (`plannerPrompt`) değiştir.
3. Tekrar çalıştır, sonra iki sonucu karşılaştır: `node eval/compare.js eval/results/eski.json eval/results/yeni.json`

Başka bir modeli denemek için: `node eval/run.js --model @cf/google/gemma-4-26b-a4b-it`

## Sohbet karşılaştırması (Gemma ve Claude)

Sohbet ve ders dosyası cevaplarında 14 uydurma soruyu iki modele de sorar. Cevaplar A/B diye karışık yazılır, hangisinin kim olduğunu görmezsin. Claude tarafı gerçek para harcar: çalıştırma başına kabaca 0,1-0,2 dolar, 0,5 doları geçerse durur. Gemma tarafı günlük kotadan yaklaşık 500 neuron yer.

Yukarıdaki iki Cloudflare değişkenine ek olarak:

```powershell
$env:ANTHROPIC_API_KEY="..."
cd worker; node eval/sohbet.js
```

Yazdığı `eval/results/sohbet-….md` dosyasını aç, her sorunun altına tercihini (A, B ya da =) yaz, kaydet. Sonra ekranda verdiği `node eval/sohbet.js puan …` komutu tercihlerini, kolay denetlenen gerçekleri (ör. doğru sayı, doğru kaynak) ve süreleri özetler. `.md.json` dosyasını önceden açma: modellerin adı orada.

## Modelleri karşılaştırma

Aynı vakaları birkaç modelde çalıştır, sonra hepsini tek tabloda gör:

```powershell
foreach ($m in "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/google/gemma-4-26b-a4b-it", "@cf/openai/gpt-oss-20b", "@cf/zai-org/glm-4.7-flash") { node eval/run.js --model $m --max-calls 40 }
node eval/table.js (Get-ChildItem eval/results/*.json).FullName
```

Tablo her modelin en yeni çalıştırmasını alır. Sütunlar: geçen vaka oranı, yanlış komut, eksik komut, istenmeyen fazladan komut (uydurma aksiyon), yanlış onay, hata, ortanca gecikme ve vaka başına tahmini neuron. Önbellekten gelen cevaplar ilk çağrının gecikmesini ve maliyetini taşır, kotadan yemez.

Ücretsiz kota günde 10.000 neuron ve Jarvis de aynı kotayı kullanır. 70B gibi pahalı modelleri ayrı günlere böl. Hata sütunu doluysa model JSON şemasını desteklemiyor olabilir. Yeni bir modeli denerken fiyatını `src/kota.js` içindeki `PRICES`'a ekle.
