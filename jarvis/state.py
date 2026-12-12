"""Ajanların bildirim geçmişi. Yerel JSON'a ek olarak main'de KV yedeği tutulabilir."""
import json
import os
from pathlib import Path

STATE_DIR = os.environ.get("JARVIS_STATE_DIR", "state")
MAX_KEYS = 2000


def _decode(raw, name):
    data = json.loads(raw)
    if not isinstance(data, dict) or type(data.get("_revision", 0)) is not int or data.get("_revision", 0) < 0:
        raise ValueError
    if not isinstance(data.get("seen"), list) or not all(isinstance(k, str) for k in data["seen"]):
        raise ValueError
    if not isinstance(data.get("assignments"), dict) or not isinstance(data.get("materials", {}), dict):
        raise ValueError
    if not all(isinstance(items, list) for items in data.get("materials", {}).values()):
        raise ValueError
    if name == "mail":
        if any(type(data.get(k)) is not int for k in ("mail_last_uid", "mail_uidvalidity")):
            raise ValueError
        seen = data.get("mail_seen", [])
        if not isinstance(seen, list) or not all(isinstance(k, str) for k in seen):
            raise ValueError
    return data


def _encode(data):
    return json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


class State:
    @classmethod
    def for_agent(cls, name, store):
        """Deneme dalları ve yerel çalıştırmalar üretim yedeğine dokunmaz."""
        repo = os.environ.get("GITHUB_REPOSITORY_ID")
        if store is None or not repo or os.environ.get("GITHUB_REF") != "refs/heads/main":
            return cls(name)
        return cls(name, store, f"notify:v1:{repo}:{name}")

    def __init__(self, name, store=None, key=None):
        self.path = os.path.join(STATE_DIR, f"{name}.json")
        self._store, self._key = store, key
        local = remote = None
        damaged = False
        try:
            local = _decode(Path(self.path).read_text(encoding="utf-8"), name)
        except FileNotFoundError:
            pass
        except ValueError:
            damaged = True

        if store is not None:
            remote = self._read_backup(name, local)
        if damaged and remote is None:
            raise RuntimeError("Yerel bildirim hafızası bozuk ve geçerli yedek bulunamadı.")

        self._backup = _encode(remote) if remote is not None else None
        # canvas.yml aynı anda tek çalışma yürütür. Eski bir Actions cache'i geri gelebilir.
        if remote is not None and (local is None or remote.get("_revision", 0) > local.get("_revision", 0)):
            self._write(self._backup)
            local = remote
            print("Bildirim hafızası KV yedeğinden geri yüklendi.")
        self.is_new = local is None
        self.data = {"seen": [], "assignments": {}, "materials": {}}
        self.data.update(local or {})
        self._saved = _encode(self.data) if local is not None else None
        self._seen = set(self.data["seen"])

    def _read_backup(self, name, local):
        try:
            raw = self._store.get(self._key)
        except Exception:
            # Bilinmeyen, belki daha yeni bir kopyayı ezme. Hata metni özel veri içerebilir.
            if local is None:
                raise RuntimeError("Bildirim hafızası okunamadı. Sonraki kontrolde yeniden denenecek.") from None
            print("::warning::Bildirim yedeği okunamadı. Yerel kayıt kullanılacak.")
            self._store = None
            return None
        if raw is None:
            return None
        try:
            return _decode(raw, name)
        except ValueError:
            if local is None:
                raise RuntimeError("Bildirim hafızası bozuk. Yedek korunuyor.") from None
            print("::warning::Bozuk yedek yerel kayıttan yenilenecek.")
            return None

    def seen(self, key):
        return key in self._seen

    def mark(self, key):
        if key not in self._seen:
            self._seen.add(key)
            self.data["seen"].append(key)

    def _write(self, text):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + ".tmp"
        Path(tmp).write_text(text, encoding="utf-8")
        os.replace(tmp, self.path)

    def save(self):
        self.data["seen"] = self.data["seen"][-MAX_KEYS:]
        if _encode(self.data) != self._saved:
            self.data["_revision"] = self.data.get("_revision", 0) + 1
            text = _encode(self.data)
            self._write(text)
            self._saved = text
        if self._store is not None and self._backup != self._saved:
            try:
                self._store.put(self._key, self._saved)
                self._backup = self._saved
            except Exception:
                print("::warning::Bildirim yedeği yazılamadı. Yerel kayıt korundu.")
