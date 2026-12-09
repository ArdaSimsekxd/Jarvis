"""Telegram'a giden Canvas ve mail bildirimlerini panele de taşır.

Canvas ve mail ajanı mesajlarını doğrudan Telegram'a gönderir; panel (telefondaki Jarvis uygulaması) bunları göremez.
Gönderilen mesajlar botun deposuna (Cloudflare KV) kısa bir kuyruk olarak yazılır. Bot 2 dakikada bir okur ve
yenilerini panele bildirim ve sohbet satırı olarak geçirir (worker/src/index.js relayInbox). Burada bir şey
bozulursa Telegram bildirimleri etkilenmez.

Repo herkese açık olduğu için kayıtlara mesajların kendisi yazılmaz.
"""
import json
import time

KEY = "panel:inbox"   # worker/src/logic.js içindeki INBOX_KEY ile aynı
LIMIT = 20            # kuyrukta tutulan en fazla mesaj
TTL = 3600            # kuyruk son yazmadan 1 saat sonra kendiliğinden silinir; bot onu o arada çoktan okumuş olur
TEXT_CHARS = 3000


def add(store, texts, now_ms):
    """Mesajları kuyruğun sonuna ekler. Her mesaj öncekilerden büyük bir zaman damgası alır: bot hangisini
    geçirdiğini bu damgayla bilir, aynı mesaj panele iki kez düşmez."""
    try:
        items = json.loads(store.get(KEY) or "[]")
    except ValueError:
        items = []
    items = [i for i in items if isinstance(i, dict) and isinstance(i.get("at"), int)] if isinstance(items, list) else []
    start = max([now_ms] + [i["at"] + 1 for i in items])
    items += [{"at": start + n, "t": text[:TEXT_CHARS]} for n, text in enumerate(texts)]
    store.put(KEY, json.dumps(items[-LIMIT:], ensure_ascii=False), ttl=TTL)


def relay(store, texts):
    """Gönderilen mesajları panele aktarır; hata olursa yalnızca kayda bir satır yazar."""
    texts = [t for t in texts if t]
    if not store or not texts:
        return
    try:
        add(store, texts, int(time.time() * 1000))
        print(f"{len(texts)} bildirim panele de aktarıldı")
    except Exception as e:  # mesajlar herkese açık kayda yazılmaz
        print(f"Bildirimler panele aktarılamadı ({type(e).__name__})")
