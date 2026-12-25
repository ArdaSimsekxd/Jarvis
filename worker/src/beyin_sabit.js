// Beynin modelleri, anahtarları ve sınırları; bütün beyin_*.js dosyaları buradan alır.
// brain.js'ten taşındı; brain.js dışa aktarımlarını aynen sürdürür. Bu dosya brain.js'i içe almaz.

export const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";   // AI_MODEL yoksa ya da hata verirse kullanılan yedek
export const SPEECH_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const VISION_MODEL = "@cf/google/gemma-4-26b-a4b-it";
export const VISION_FALLBACK = "@cf/meta/llama-4-scout-17b-16e-instruct";
export const HISTORY_KEY = "ai:history";   // son mesajlar: "onu 4'e al" gibi devam cümleleri ve sohbetin akışı için
export const PENDING_TTL = 10 * 60;
export const HISTORY_TTL = 24 * 60 * 60;   // bir gün yazılmazsa konuşma kendiliğinden sıfırlanır (/yeni ile hemen)
export const PLAN_TURNS = 4;              // planlayıcı yalnızca son 4 mesajı kısaltılmış görür; sohbet modeli daha fazlasını (CHAT_TURNS)
export const PLAN_TURN_CHARS = 300;
export const MAX_INPUT = 1000;
export const MAX_CONTEXT = 2500;      // fotoğraftan okunan yazının plana giden kısmı
export const MAX_PHOTOS = 3;          // hafızadan bir cevapla en fazla bu kadar fotoğraf gönderilir
export const MAX_ACTIONS = 6;
export const MAX_DAYS = 7;
export const CALENDAR_DAYS = 15;
export const DAY = 24 * 60 * 60 * 1000;

export const AI_DOWN = "Şu an düşünemiyorum: yapay zekâ cevap vermedi (günlük ücretsiz kota dolmuş olabilir, gece 03:00'te yenilenir). Komutlar çalışmaya devam ediyor: /yardim";
export const NOT_UNDERSTOOD = "Bunu tam anlayamadım. Biraz daha açık anlatır mısın?";
