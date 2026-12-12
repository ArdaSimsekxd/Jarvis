"""Günlük çalışma takibi. KV'de ödev metni yerine Canvas kimlikleri tutulur."""
import json
from datetime import timedelta

from jarvis.agents.canvas_notifier import LOCAL_TZ, esc, is_submitted, parse_time


def muted(store, day):
    """Worker'daki günlük rehber tercihi. Okuma hatasında yalnız isteğe bağlı kısmı atla."""
    if not store:
        return False
    try:
        return store.get("guide:muted") == day.isoformat()
    except Exception:
        return True


def task_id(cid, assignment):
    return f"{cid}:{assignment['id']}" if assignment.get("id") is not None else None


def save(store, kind, day, ids):
    if not store or not ids:
        return
    try:
        store.put(f"study:{kind}:{day}", json.dumps(ids), ttl=8 * 24 * 3600)
    except Exception:
        print("Çalışma takibi kaydedilemedi.")


def feedback(store, day):
    try:
        data = json.loads(store.get(f"study:answer:{day - timedelta(days=1)}"))
        done, left = set(data["done"]), set(data["left"])
        if all(isinstance(x, str) for x in done | left) and len(done | left) <= 3 and not done & left:
            return done, left
    except Exception:
        pass
    return set(), set()


def question(store, now, courses, assignments):
    today = now.astimezone(LOCAL_TZ).date()
    if muted(store, today):
        return "", []
    try:
        plan = json.loads(store.get(f"study:plan:{today}"))
        if not isinstance(plan, list) or not 1 <= len(plan) <= 3:
            return "", []
        active = {}
        for cid, items in assignments.items():
            for a in items:
                key = task_id(cid, a)
                if key not in plan or is_submitted(a) or a.get("published") is False:
                    continue
                if a.get("due_at") and parse_time(a["due_at"]) > now:
                    active[key] = esc(f"{courses.get(cid) or ''} {a.get('name') or ''}"[:72])
        ids = [key for key in plan if key in active]
        if not ids:
            return "", []
        rows = ["📝 <b>Sabahki çalışmalardan hangilerini tamamladın?</b>"]
        rows.extend(f"{i}. {active[key]}" for i, key in enumerate(ids, 1))
        example = "/calisma 1 3" if len(ids) == 3 else "/calisma 1"
        rows.append(f"Gece yarısından önce bitirdiklerinin numarasını yaz (örn. {example}), "
                    "ya da /calisma hepsi veya /calisma hiçbiri yaz. Kalanları yarın değerlendireceğim.")
        return "\n".join(rows), ids
    except Exception:
        return "", []
