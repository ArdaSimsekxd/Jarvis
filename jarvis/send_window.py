"""Sabah özeti ve akşam önizlemesinin gönderilebileceği saat aralıkları (Türkiye saati).

Bu işleri bot tam saatinde başlatır. GitHub'ın kendi zamanlayıcısı ise yedektir ve saatlerce gecikebiliyor:
gece 02:00'de ya da öğlen gelen yedek çalışma, günün tek gönderim hakkını yanlış saatte harcıyordu
(21:00'deki asıl gönderim "bugün gönderildi" diye atlanıyordu). İş akışı bu yüzden yedek çalışmada önce buraya sorar.
Aynı saatler botta da var: worker/src/logic.js (MORNING_HOUR, MORNING_UNTIL, EVENING_HOUR).

Kullanım (iş akışında): python -m jarvis.send_window morning >> "$GITHUB_OUTPUT"   →   on_time=true | on_time=false
"""
import sys
from datetime import datetime, timezone

from jarvis.agents.canvas_notifier import LOCAL_TZ

# iş adı -> [başlangıç saati, bitiş saati)
WINDOWS = {"morning": (8, 12), "evening": (21, 24)}


def on_time(job, now=None):
    start, end = WINDOWS[job]
    hour = (now or datetime.now(timezone.utc)).astimezone(LOCAL_TZ).hour
    return start <= hour < end


def main(argv=None):
    job = (sys.argv[1:] if argv is None else argv)[0]
    ok = on_time(job)
    if not ok:
        start, end = WINDOWS[job]
        # stderr: GITHUB_OUTPUT'a karışmaz, günlükte görünür
        print(f"Yedek zamanlayıcı saat aralığı ({start:02d}:00–{end:02d}:00) dışında çalıştı; bugünkü gönderim bota bırakıldı.",
              file=sys.stderr)
    print(f"on_time={'true' if ok else 'false'}")


if __name__ == "__main__":
    main()
