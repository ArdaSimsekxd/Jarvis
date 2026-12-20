"""Son mailleri botun okuyabileceği yere (Cloudflare KV) aktarır.

Bot (worker) mail kutusuna bağlanamaz; "en son ne mail geldi?" sorusuna cevap verebilmesi için
mail ajanı gördüğü son mailleri kısa hâlleriyle botun deposuna yazar. Bildirim akışından bağımsızdır:
burada bir şey bozulursa bildirimler etkilenmez.

Repo herkese açık olduğu için kayıtlara hesap kimliği, gönderen ya da konu yazılmaz.
"""
import json
import re
import urllib.error
import urllib.request
from email.utils import parseaddr, parsedate_to_datetime
from urllib.parse import quote

CF = "https://api.cloudflare.com/client/v4"
NAMESPACE = "jarvis"          # botun deposunun adı (scripts/deploy_worker.sh ile aynı)
KEY = "mail:recent"           # worker/src/logic.js içindeki MAIL_KEY ile aynı
LIMIT = 15                    # saklanan mail sayısı
TEXT_CHARS = 6000             # her mailden saklanan yazı uzunluğu (panelde "Devamını göster" ile tamamı okunur)
READY_FLAG = "mail_recent_ready"
MUTE_KEY = "mail:mute"        # worker/src/panel.js içindeki MUTE_KEY ile aynı: panelde "ilgilenmiyorum" denen gönderen ve konular


class BotStore:
    """Botun deposuna Cloudflare API'siyle erişim."""

    def __init__(self, token, timeout=30):
        self.timeout = timeout
        self.token = token
        self.base = None

    def _call(self, method, url, data=None):
        req = urllib.request.Request(url, data=data, method=method, headers={
            "Authorization": f"Bearer {self.token}", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            return resp.read()

    def _locate(self):
        if self.base is None:
            account = json.loads(self._call("GET", f"{CF}/accounts"))["result"][0]["id"]
            spaces = json.loads(self._call("GET", f"{CF}/accounts/{account}/storage/kv/namespaces?per_page=100"))["result"]
            space = next(s["id"] for s in spaces if s["title"] == NAMESPACE)
            self.base = f"{CF}/accounts/{account}/storage/kv/namespaces/{space}/values/"
        return self.base

    def get(self, key):
        url = self._locate() + quote(key, safe="")  # Depo arama hatası, eksik anahtar sayılmaz.
        try:
            return self._call("GET", url).decode()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            raise

    def keys(self, prefix):
        """Yalnızca anahtar adlarını ver. Eksik listeyi tam sayma."""
        url = self._locate().removesuffix("values/") + "keys?prefix=" + quote(prefix, safe="")
        cursor = ""
        for _ in range(5):
            page = json.loads(self._call("GET", url + cursor))
            if page.get("success") is not True or not isinstance(page["result"], list):
                raise ValueError("KV listesi okunamadı")
            for item in page["result"]:
                yield item["name"]
            token = page["result_info"].get("cursor")
            if not token:
                return
            cursor = "&cursor=" + quote(token, safe="")
        raise ValueError("KV listesi tamamlanamadı")

    def put(self, key, text, ttl=None):
        """ttl: saniye; verilirse anahtar o süre sonra kendiliğinden silinir (en az 60)."""
        query = f"?expiration_ttl={int(ttl)}" if ttl else ""
        self._call("PUT", self._locate() + quote(key, safe="") + query, text.encode())


def record(uid, msg, decode, body_text, attachment_names):
    """Bir mailin botta saklanacak kısa hâli."""
    name, addr = parseaddr(decode(msg.get("From")))
    try:
        at = int(parsedate_to_datetime(str(msg.get("Date"))).timestamp() * 1000)
    except Exception:
        at = None
    return {
        "uid": uid,
        "from": name or addr or "(bilinmeyen gönderen)",
        "addr": addr.strip().lower(),   # panelde "bu gönderenden gelmesin" için
        "subject": decode(msg.get("Subject")) or "(konusuz)",
        "at": at,
        "text": body_text(msg, TEXT_CHARS),
        "files": attachment_names(msg)[:5],
    }


# Gönderen ve konu karşılaştırması. worker/src/panel.js'teki foldText/subjectKey/senderKey/isMuted ile aynı olmalı
# (iki taraftaki testler aynı örnekleri dener): Türkçe harfler sadeleşir, harf ve rakam dışı her şey tek boşluk olur,
# konunun başındaki Re:/Fwd:/YNT:/İLT: önekleri atılır.
_FOLD = str.maketrans("çğıöşüÇĞİÖŞÜâîû", "cgiosuCGIOSUaiu")


def fold_text(text):
    return re.sub(r"[^a-z0-9]+", " ", str(text or "").translate(_FOLD).lower()).strip()


def subject_key(subject):
    return re.sub(r"^((re|fw|fwd|ynt|ilt) )+", "", fold_text(subject))[:200]


def sender_key(rec):
    addr = str(rec.get("addr") or "").strip().lower()
    return addr if "@" in addr else fold_text(rec.get("from"))[:100]


def load_mute(store):
    """Susturulan gönderen ve konu anahtarları: ({gönderen adresi ya da adı}, {konu}). Okunamazsa boş: o tur mail
    engellenmez. Gönderende "n" adın sadeleşmiş hali (adresi bilinmeyen kayıtlar adıyla eşleşir)."""
    try:
        data = json.loads(store.get(MUTE_KEY) or "null") or {}
        entries = {f: [e for e in data.get(f, []) if isinstance(e, dict) and e.get("k")] for f in ("from", "subject")}
        return ({v for e in entries["from"] for v in (e["k"], e.get("n")) if v}, {e["k"] for e in entries["subject"]})
    except Exception:   # depo kapalı ya da kayıt bozuk; hata türü run() içinde zaten görünür
        return set(), set()


def is_muted(rec, mute):
    froms, subjects = mute
    name = fold_text(rec.get("from"))[:100]
    return sender_key(rec) in froms or (name and name in froms) or subject_key(rec.get("subject")) in subjects


def merge(stored, new):
    """Saklanan listeye yeni mailleri ekler; aynı mail iki kez girmez, en yeni LIMIT tanesi kalır (eskiden yeniye)."""
    by_uid = {m["uid"]: m for m in stored if isinstance(m, dict) and "uid" in m}
    by_uid.update({m["uid"]: m for m in new})
    return [by_uid[uid] for uid in sorted(by_uid)][-LIMIT:]


def sync(store, state, new_records, load_latest, mute=(set(), set())):
    """Yeni mailleri bota aktarır. Depo boşsa ya da önceki aktarım yarım kaldıysa load_latest(LIMIT) ile
    son mailler baştan yüklenir. Susturulan (mute) mailler listeye girmez. Dönen değer: aktarım yapıldıysa True.
    """
    ready = state.data.get(READY_FLAG)
    if ready and not new_records:
        return False
    try:
        stored = json.loads(store.get(KEY) or "null")["mails"]   # depoya ulaşılamıyorsa burada durur, mail kutusu yorulmaz
    except (TypeError, KeyError, ValueError):
        stored = None
    if not ready or stored is None:
        stored = load_latest(LIMIT)
    mails = [m for m in merge(stored, new_records) if not is_muted(m, mute)]
    store.put(KEY, json.dumps({"mails": mails}, ensure_ascii=False))
    state.data[READY_FLAG] = True
    return True
