"""Otomatik bildirimlerin tek hedefi Jarvis. Her üretici kendi kuyruğuna yazar."""
import json
import time

KEY = "panel:inbox"
LIMIT = 60
TTL = 24 * 3600
TEXT_CHARS = 4000


def _read(store, key):
    try:
        items = json.loads(store.get(key) or "[]")
    except ValueError:
        return []
    return [i for i in items if isinstance(i, dict) and isinstance(i.get("at"), int)
            and isinstance(i.get("t"), str)] if isinstance(items, list) else []


def _write(store, key, items, texts, now_ms):
    start = max(now_ms, max((i["at"] + 1 for i in items), default=0))
    fresh = [{"at": start + n, "t": text[:TEXT_CHARS]} for n, text in enumerate(texts)]
    updated = (items + fresh)[-LIMIT:]
    store.put(key, json.dumps(updated, ensure_ascii=False), ttl=TTL)
    return updated


def sender(store, source):
    """Kuyruğa yazılmadan bir olayı gönderilmiş sayma. Aynı çalışmada KV'nin eski kopyasını tekrar okuma."""
    if not store:
        raise RuntimeError("Jarvis bildirimleri için CLOUDFLARE_API_TOKEN gerekli.")
    key = KEY + ":" + source
    items = None
    last_write = None

    def send(text):
        nonlocal items, last_write
        if not text:
            return
        if items is None:
            items = _read(store, key)
        if last_write is not None:
            # Aynı KV anahtarına saniyede en fazla bir yazma.
            time.sleep(max(0, 1.05 - (time.monotonic() - last_write)))
        items = _write(store, key, items, [text], int(time.time() * 1000))
        last_write = time.monotonic()

    return send
