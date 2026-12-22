"""Sabah özetindeki öneriler için botun kayıtlarını salt okunur kullanır."""
import json
from datetime import datetime, time, timedelta

from jarvis.agents.canvas_notifier import esc

MINUTE = timedelta(minutes=1)
BLOCK = 45 * MINUTE


def _busy(now, schedule, store):
    def clock(value):
        return datetime.combine(now.date(), time.fromisoformat(value), now.tzinfo)

    def stamp(ms):
        return datetime.fromtimestamp(ms / 1000, now.tzinfo)

    def interval(start, end):
        if end <= start:
            raise ValueError("Geçersiz zaman aralığı")
        return start, end

    for lesson in schedule.get(now.weekday(), []):
        yield interval(clock(lesson["start"]), clock(lesson["end"]))

    site = json.loads(store.get("fit:state"))["site"]
    if not timedelta(0) <= now - stamp(site["at"]) <= timedelta(hours=2):
        raise ValueError("Fitness listesi güncel değil")
    if not isinstance(site["list"], list):
        raise ValueError("Fitness listesi eksik")
    for entry in site["list"]:
        yield interval(stamp(entry["startMs"]), stamp(entry["endMs"]))

    # Worker anahtarları rem:<milisaniye>:<id> biçiminde ve zaman sıralı.
    for key in store.keys("rem:"):
        at = stamp(int(key.split(":")[1]))
        if at >= clock("22:00"):
            break
        yield at, at + MINUTE


def _round_up(at):
    base = at.replace(minute=at.minute // 5 * 5, second=0, microsecond=0)
    return base if base == at else base + 5 * MINUTE


def daily_plan(now, tasks, schedule, store, planned=None, left=()):
    """Yerel saatle, teslim sırasına göre her ödeve en fazla bir oturum ayır."""
    # Önce bugünkü teslimler, ardından dünden kalanlar, sonra diğer yaklaşanlar.
    def priority(task):
        due, _, _, key = task
        return (0 if due.date() == now.date() else 1 if key in left else 2, due)

    tasks = sorted(tasks, key=priority)

    def label(task):
        _, course, name, key = task
        return ("Dünden · " if key in left else "") + esc(" ".join(f"{course or ''} {name or ''}".split())[:72])

    from jarvis.agents.morning_summary import DAYS  # morning_summary bu modülü yüklüyor; döngü olmasın diye burada

    def due(at):
        return f"bugün {at:%H:%M}" if at.date() == now.date() else f"{DAYS[at.weekday()]} {at:%d.%m %H:%M}"

    header = "💡 <b>Bugünün çalışma önerisi</b>"
    try:
        if not schedule or store is None:
            raise ValueError("Eksik kaynak")
        busy = list(_busy(now, schedule, store))
    except Exception:
        # KV hatası özeti engellemesin. Özel kayıtları ve hatayı günlüğe yazma.
        if len(tasks) == 1:
            return f"{header}\nÖnce {label(tasks[0])} üzerinde çalış. Programın tamamını doğrulayamadığım için saat önermedim."
        # Saatsiz öncelik sırası: bugünkü teslim ilk ödevin gölgesinde kaybolmasın
        return "\n".join([header, "Programın tamamını doğrulayamadığım için saat önermedim. Öncelik sırası:",
                          *(f"• {label(t)} · {due(t[0])}" for t in tasks[:3])])

    busy.extend((due, due + MINUTE) for due, _, _, _ in tasks)
    busy.sort()
    start = _round_up(max(now + 5 * MINUTE, now.replace(hour=8, minute=0, second=0, microsecond=0)))
    limit = now.replace(hour=22, minute=0, second=0, microsecond=0)
    lines = [header]
    for task in tasks[:3]:
        for begin, end in busy:
            if begin >= start + BLOCK:
                break
            if end > start:
                start = _round_up(end)
        finish = start + BLOCK
        if finish > min(task[0], limit):
            # Sınır teslimse teslim kaçıyor; değilse yalnız bugünkü plan (22:00) doldu, teslim sonra
            lines.append(f"• {label(task)} için bugün teslimden önce 45 dakika bulamadım." if task[0] <= limit else
                         f"• {label(task)} için bugün {limit:%H:%M}'ye kadar 45 dakikalık boş yer bulamadım (teslim {due(task[0])}).")
            continue
        lines.append(f"• <b>{start:%H:%M}–{finish:%H:%M}</b> · {label(task)}")
        if planned is not None and task[3]:
            planned.append(task[3])
        start = finish + 10 * MINUTE
    return "\n".join(lines)
