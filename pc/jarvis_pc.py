# Jarvis bilgisayar programı (Windows).
#
# Kurulum: Telegram'da Jarvis'e "/pc bağla" yaz, gelen dosyayı bilgisayarına indir ve çift tıkla.
# Program kendini %LOCALAPPDATA%\Jarvis klasörüne kopyalar, bilgisayar her açıldığında arka planda çalışır
# ve Jarvis'e bağlanıp komut bekler. Bağlantıyı program kendisi açar; modemde ayar gerekmez.
#
# Güvenlik: yalnızca aşağıdaki işleri yapar (kilitle, uyku, kapat, ekran görüntüsü, kamera fotoğrafı, konum, ses, müzik,
# uygulama/site açma, İndirilenler ve Masaüstündeki dosyaları gönderme). Kamera ve konum, bilgisayar kaybolur ya da
# çalınırsa sahibine (Telegram'daki "/pc kayıp") bilgisayarın yerini bulmak içindir. Rastgele komut çalıştırmaz. Bağlantı anahtarı yalnızca bu
# bilgisayarda (config.json) ve Jarvis'te (özeti) durur. Kaldırmak için bu dosyayı yeniden açıp "kaldir" yaz.

import base64
import json
import os
import queue
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

# Telegram'dan gelen dosyada Jarvis bir sonraki satırı doldurur (tek kullanımlık eşleştirme kodu).
PAIRING = ""
VERSION = 12
# Cloudflare, Python'un varsayılan tanıtımıyla ("Python-urllib") gelen istekleri engelliyor (HTTP 403, hata 1010).
USER_AGENT = f"JarvisPC/{VERSION} (Windows)"

HOME = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "Jarvis"
CONFIG = HOME / "config.json"
SCRIPT = HOME / "jarvis_pc.pyw"
LOG = HOME / "jarvis.log"
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
RUN_NAME = "Jarvis"
MAX_FILE = 45 * 1024 * 1024
CREATE_NO_WINDOW = 0x08000000
DETACHED_PROCESS = 0x00000008

# Adıyla açılabilen uygulamalar ve siteler. config.json'daki "uygulamalar" bölümüne kendi eklediklerin de olur:
# "uygulamalar": {"oyun": "C:\\Games\\oyun.exe"}
APPS = {
    "spotify": "spotify:", "discord": "discord:", "steam": "steam://open/main", "whatsapp": "whatsapp:",
    "teams": "msteams:", "zoom": "zoommtg:", "vs code": "vscode:", "vscode": "vscode:",
    "chrome": "chrome", "edge": "msedge", "firefox": "firefox",
    "word": "winword", "excel": "excel", "powerpoint": "powerpnt", "outlook": "outlook",
    "not defteri": "notepad", "notepad": "notepad", "hesap makinesi": "calc", "dosya gezgini": "explorer",
    "dosyalar": "explorer", "ayarlar": "ms-settings:", "gorev yoneticisi": "taskmgr",
}
SITES = {
    "canvas": "https://canvas.agu.edu.tr", "okul maili": "https://posta.agu.edu.tr", "youtube": "https://www.youtube.com",
    "gmail": "https://mail.google.com", "github": "https://github.com", "instagram": "https://www.instagram.com",
    "netflix": "https://www.netflix.com", "google": "https://www.google.com", "chatgpt": "https://chatgpt.com",
}

VK = {"ses_ac": 0xAF, "ses_kis": 0xAE, "oynat": 0xB3, "sonraki": 0xB0, "onceki": 0xB1}

# Odak oturumunda dikkat dağıtan sayılan uygulamalar (exe adı). config.json'daki "odak_uygulamalar" listesi bunun yerine geçer.
# Kontrol yalnız bu bilgisayarda yapılır: uygulama adı ya da pencere başlığı Jarvis'e hiç gönderilmez, yalnız geçiş sayısı gider.
DISTRACT_APPS = {"discord.exe", "steam.exe", "steamwebhelper.exe", "epicgameslauncher.exe", "riotclientservices.exe",
                 "leagueclient.exe", "battle.net.exe", "whatsapp.exe", "instagram.exe", "tiktok.exe"}
FOCUS_TICK = 10       # saniyede bir ön plandaki uygulamaya bakılır
FOCUS_WARN_GAP = 120  # aynı oturumda iki uyarı arası en az bu kadar saniye

last_files = []   # "dosyalar" listesi: "dosya 3" bu listeden seçer
last_found = []   # "getir" araması: "getir 2" bu listeden seçer
SEARCH_SKIP = {"node_modules", "__pycache__", "appdata", "$recycle.bin", "venv", ".venv", "site-packages", "windows",
               "program files", "program files (x86)"}


# ---------- yardımcılar (her sistemde çalışır, test edilir) ----------

def plain(text):
    s = str(text or "").replace("İ", "i").replace("I", "i").lower()
    for a, b in (("ı", "i"), ("ş", "s"), ("ğ", "g"), ("ü", "u"), ("ö", "o"), ("ç", "c")):
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s).strip()


def split_pairing(text):
    """ "https://x.workers.dev#ABCD-EFGH" -> ("https://x.workers.dev", "ABCD-EFGH"); bozuksa (None, None)"""
    m = re.match(r"^\s*(https://[A-Za-z0-9.-]+)/?(?:pc)?#([A-Za-z0-9-]{6,12})\s*$", str(text or ""))
    return (m.group(1), m.group(2)) if m else (None, None)


def strip_pairing(source):
    """Kurulumda kopyalanan programdan tek kullanımlık kodu siler."""
    return re.sub(r'^PAIRING = "[^"\n]*"$', 'PAIRING = ""', source, count=1, flags=re.M)


def volume_presses(arg):
    """Ses isteğini tuş basışlarına çevirir. Her tuş sesi %2 değiştirir. Dönen: [(tuş, kaç kez), ...]"""
    a = plain(arg)
    if a in ("ac", "+"):
        return [("ses_ac", 5)]
    if a in ("kis", "-"):
        return [("ses_kis", 5)]
    m = re.fullmatch(r"([+-]?)(\d{1,3})", a)
    if not m:
        return None
    n = min(int(m.group(2)), 100)
    if m.group(1) == "+":
        return [("ses_ac", max(1, round(n / 2)))]
    if m.group(1) == "-":
        return [("ses_kis", max(1, round(n / 2)))]
    return [("ses_kis", 50), ("ses_ac", round(n / 2))]   # önce sıfıra, sonra istenen seviyeye


def resolve_target(what, custom=None):
    """Açılacak şeyi bulur. Dönen: ("url", adres) | ("app", hedef) | (None, None)"""
    raw = str(what or "").strip()
    if re.match(r"^https?://\S+$", raw, re.I):
        return "url", raw
    key = re.sub(r"['’`]\w*$", "", plain(raw)).strip()   # "spotify'ı" -> "spotify"
    for table, kind in ((custom or {}, None), (APPS, "app"), (SITES, "url")):
        lowered = {plain(k): v for k, v in table.items()}
        if key in lowered:
            value = lowered[key]
            return (kind or ("url" if re.match(r"^https?://", value) else "app")), value
    if re.fullmatch(r"[a-z0-9-]+(\.[a-z0-9-]+)+(/\S*)?", key):   # "youtube.com"
        return "url", "https://" + key
    return None, None


def human_size(n):
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.0f} {unit}" if unit == "B" else f"{n:.1f} {unit}"
        n /= 1024
    return f"{n} B"


def recent_files(folders, limit=10):
    files = []
    for folder in folders:
        try:
            for entry in os.scandir(folder):
                if entry.is_file() and not entry.name.startswith(("~$", ".")) and not entry.name.lower().endswith((".lnk", ".ini", ".tmp", ".crdownload", ".part")):
                    st = entry.stat()
                    files.append((st.st_mtime, entry.path, st.st_size))
        except OSError:
            continue
    files.sort(reverse=True)
    return [(path, size) for _, path, size in files[:limit]]


def format_files(files):
    if not files:
        return "📂 İndirilenler ve Masaüstünde dosya bulamadım."
    lines = ["📂 Son dosyalar:"]
    for i, (path, size) in enumerate(files, 1):
        lines.append(f"{i}. {Path(path).name} ({human_size(size)})")
    lines.append("Göndermem için: /pc dosya 1")
    return "\n".join(lines)


def name_words(name):
    """'Devre_Raporu-v2.PDF' -> ['devre', 'raporu', 'v2'] (uzantı atılır)"""
    stem = re.sub(r"\.[A-Za-z0-9]{1,5}$", "", str(name or ""))
    stem = re.sub(r"([a-zçğıöşü])([A-ZÇĞİÖŞÜ])", r"\1 \2", stem)   # DevreRaporu -> Devre Raporu
    return [w for w in re.split(r"[^a-z0-9]+", plain(stem)) if w]


def name_score(query, name):
    """Söylenen ad ile dosya adının benzerliği (0-1). Yazım hatası ve eksik ek tolere edilir."""
    from difflib import SequenceMatcher
    q = [w for w in name_words(query) if w not in ("dosya", "dosyasi", "dosyasini", "pdf", "belge", "belgesi")] or name_words(query)
    words = name_words(name)
    if not q or not words:
        return 0.0
    def word_score(a):
        best = 0.0
        for b in words:
            if a == b:
                return 1.0
            if len(a) >= 3 and (b.startswith(a) or a.startswith(b) and len(b) >= 3):
                best = max(best, 0.9)
            best = max(best, SequenceMatcher(None, a, b).ratio())
        return best
    avg = sum(word_score(a) for a in q) / len(q)
    whole = SequenceMatcher(None, " ".join(q), " ".join(words)).ratio()
    extra = max(0, len(words) - len(q)) * 0.02   # fazladan kelimeler biraz düşürür
    return round(max(avg, whole) - min(extra, 0.1), 3)


def walk_files(roots, max_files=40000, max_seconds=8):
    """Klasörlerdeki dosyalar (gizli ve sistem klasörleri atlanır): (yol, boyut, değişme zamanı)"""
    start, seen, out = time.time(), set(), []
    stack = [(Path(r), 0) for r in roots]
    while stack and len(out) < max_files and time.time() - start < max_seconds:
        folder, depth = stack.pop()
        try:
            key = os.path.realpath(folder).lower()
            if key in seen:
                continue
            seen.add(key)
            entries = list(os.scandir(folder))
        except OSError:
            continue
        for e in entries:
            if e.name.startswith((".", "~$", "$")):
                continue
            try:
                if e.is_dir(follow_symlinks=False):
                    if depth < 8 and e.name.lower() not in SEARCH_SKIP:
                        stack.append((Path(e.path), depth + 1))
                elif e.is_file() and not e.name.lower().endswith((".lnk", ".ini", ".tmp", ".crdownload", ".part")):
                    st = e.stat()
                    out.append((e.path, st.st_size, st.st_mtime))
            except OSError:
                continue
    return out


def find_files(query, files, limit=5):
    """En benzer dosyalar, en iyisi önce. Benzerlik eşitse yeni olan önce."""
    scored = [(name_score(query, Path(path).name), mtime, path, size) for path, size, mtime in files]
    scored = [x for x in scored if x[0] >= 0.55]
    scored.sort(key=lambda x: (-x[0], -x[1]))
    return [(path, size, score) for score, _, path, size in scored[:limit]]


def clear_winner(found):
    """Tek bir dosya açıkça öne çıkıyor mu?"""
    if not found or found[0][2] < 0.8:
        return False
    return len(found) == 1 or found[1][2] <= found[0][2] - 0.08


def search_roots():
    home = Path.home()
    roots = [home / "Desktop", home / "Documents", home / "Downloads", home / "OneDrive", home / "Pictures"]
    return [r for r in roots if r.exists()]


def load_config():
    try:
        return json.loads(CONFIG.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def log(message):
    try:
        HOME.mkdir(parents=True, exist_ok=True)
        if LOG.exists() and LOG.stat().st_size > 200_000:
            LOG.replace(LOG.with_suffix(".old.log"))
        with LOG.open("a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + str(message) + "\n")
    except OSError:
        pass


# ---------- Windows işleri ----------

def _user32():
    import ctypes
    return ctypes.windll.user32


def press(key, times=1):
    user32 = _user32()
    for _ in range(times):
        user32.keybd_event(VK[key], 0, 0, 0)
        user32.keybd_event(VK[key], 0, 2, 0)   # 2 = tuşu bırak
        time.sleep(0.01)


def powershell(script, timeout=30, **env):
    """env: betiğin $env: ile okuyacağı değerler; kullanıcı yazısı betiğin içine hiç konmaz."""
    return subprocess.run(
        ["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
        capture_output=True, text=True, timeout=timeout, creationflags=CREATE_NO_WINDOW, env={**os.environ, **env})


BRIGHT_PS = r"""
$ErrorActionPreference = 'Stop'
$now = (Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness
$n = switch ($env:JARVIS_DEGER) { 'ac' { $now + 20 } 'kis' { $now - 20 } default { [int]$env:JARVIS_DEGER } }
$n = [Math]::Max(0, [Math]::Min(100, $n))
$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1
Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = [byte]$n } | Out-Null
"ok $n"
"""


def brightness(arg):
    if arg not in ("ac", "kis") and not (re.fullmatch(r"[0-9]{1,3}", arg) and int(arg) <= 100):
        return "Parlaklığı nasıl ayarlayacağımı anlamadım. Örnek: /pc parlaklık 40"
    m = re.search(r"ok (\d+)", powershell(BRIGHT_PS, timeout=8, JARVIS_DEGER=arg).stdout or "")
    return f"🔆 Parlaklık %{m.group(1)}." if m else "Parlaklığı değiştiremedim. Harici ekranlar buna izin vermez, yalnız dizüstünün kendi ekranı olur."


MAX_CLIP = 2000
CLIP_SET_PS = "$ErrorActionPreference = 'Stop'; Set-Clipboard -Value $env:JARVIS_METIN; 'ok'"
# base64: Türkçe harfler PowerShell'in çıktı kodlamasında bozulmasın
CLIP_GET_PS = "$t = [string](Get-Clipboard -Raw); [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t))"


def clipboard(text):
    """Yazı verilirse panoya koyar, verilmezse panodaki yazıyı döndürür. İçerik loglanmaz."""
    if text:
        r = powershell(CLIP_SET_PS, timeout=8, JARVIS_METIN=text[:MAX_CLIP])
        return "📋 Panoya koydum." if (r.stdout or "").strip() == "ok" else "Panoya yazamadım."
    try:
        found = base64.b64decode((powershell(CLIP_GET_PS, timeout=8).stdout or "").strip()).decode("utf-8")
    except ValueError:
        return "Panoyu okuyamadım."
    if not found.strip():
        return "Panoda yazı yok."
    return "📋 Panoda:\n" + found[:MAX_CLIP] + ("\n… (devamı var)" if len(found) > MAX_CLIP else "")


TEMP_DAYS = 7
CLEAN_SECONDS = 10   # cevap 15 saniyede beklenir


def old_temp_files(root, now, until):
    """root altında TEMP_DAYS günden eski dosyalar: ([(yol, boyut)], bitti mi). Kısayol ve bağlantı klasörlerine girilmez."""
    found, stack = [], [str(root)]
    while stack:
        if time.monotonic() > until:
            return found, False
        try:
            entries = list(os.scandir(stack.pop(0)))   # önce sığ klasörler: süre dolarsa büyük bir ağaçta takılmasın
        except OSError:
            continue
        for e in entries:
            try:
                st = e.stat(follow_symlinks=False)
                if e.is_symlink() or getattr(st, "st_file_attributes", 0) & 0x400:   # bağlantı noktası: dışarıyı gösterebilir
                    continue
                if e.is_dir(follow_symlinks=False):
                    stack.append(e.path)
                elif max(st.st_mtime, st.st_ctime) < now - TEMP_DAYS * 86400:
                    found.append((e.path, st.st_size))
            except OSError:
                continue
    return found, True


def clean_temp(confirmed):
    """Kullanıcının geçici klasöründeki eski dosyalar: onaysız yalnız sayar. Açık (kilitli) dosyalar atlanır."""
    base = os.environ.get("LOCALAPPDATA")
    root = Path(base) / "Temp" if base else None
    if not root or not root.is_dir():
        return "Geçici dosya klasörünü bulamadım."
    until = time.monotonic() + CLEAN_SECONDS
    files, done = old_temp_files(root, time.time(), until - 3)
    if not files:
        return f"🧹 {TEMP_DAYS} günden eski geçici dosya yok."
    if not confirmed:
        more = "" if done else "En az "
        return (f"🧹 {more}{len(files)} eski geçici dosya var ({human_size(sum(n for _, n in files))}, {TEMP_DAYS} günden eski). "
                "Silinen dosya geri gelmez. Silmek için: /pc temizle onayla")
    count = size = 0
    for path, n in files:
        if time.monotonic() > until:
            done = False
            break
        try:
            os.unlink(path)
            count, size = count + 1, size + n
        except OSError:
            continue
    return f"🧹 {count} eski geçici dosyayı sildim ({human_size(size)})." + ("" if done else " Kalanı için komutu yeniden yaz.")


def battery():
    import ctypes

    class Status(ctypes.Structure):
        _fields_ = [("ac", ctypes.c_byte), ("flag", ctypes.c_byte), ("percent", ctypes.c_byte), ("saver", ctypes.c_byte),
                    ("life", ctypes.c_ulong), ("full", ctypes.c_ulong)]

    s = Status()
    if not ctypes.windll.kernel32.GetSystemPowerStatus(ctypes.byref(s)):
        return ""
    if s.flag & 128 or s.percent < 0 or s.percent > 100:
        return "Pil yok (prize bağlı)."
    return f"Pil: %{s.percent}{', şarj oluyor' if s.ac == 1 else ''}."


def idle_seconds():
    """Son klavye/fare kullanımından bu yana geçen saniye. Yalnız süre: pencere ya da uygulama adı okunmaz."""
    import ctypes

    class LastInput(ctypes.Structure):
        _fields_ = [("size", ctypes.c_uint), ("time", ctypes.c_uint)]

    info = LastInput(ctypes.sizeof(LastInput), 0)
    if not ctypes.windll.user32.GetLastInputInfo(ctypes.byref(info)):
        return None
    ticks = ctypes.windll.kernel32.GetTickCount() & 0xFFFFFFFF
    return ((ticks - info.time) & 0xFFFFFFFF) // 1000


def toast_parts(arg):
    """Bildirimin başlığı ve gövdesi (Jarvis'ten gelen JSON); bozuksa None."""
    try:
        data = json.loads(arg)
    except ValueError:
        return None
    if not isinstance(data, dict):
        return None
    clean = lambda v, n: " ".join(str(v or "").split())[:n]   # noqa: E731
    title, body = clean(data.get("title"), 80) or "Jarvis", clean(data.get("body"), 300)
    return (title, body) if body else None


# Metin betiğe yazılmaz, ortam değişkeniyle gelir (komut enjeksiyonu olmasın). Windows bildirimleri bu uygulama ya da
# kullanıcı için kapalıysa "kapali" yazıp hata koduyla çıkar: Jarvis bildirimi telefona gönderir.
TOAST_PS = r"""
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
$notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app)
if ($notifier.Setting -ne 'Enabled') { 'kapali'; exit 3 }
$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$t = $xml.GetElementsByTagName('text')
$null = $t.Item(0).AppendChild($xml.CreateTextNode($env:JARVIS_TITLE))
$null = $t.Item(1).AppendChild($xml.CreateTextNode($env:JARVIS_BODY))
$notifier.Show([Windows.UI.Notifications.ToastNotification]::new($xml))
'ok'
"""


def distract_set(cfg):
    custom = cfg.get("odak_uygulamalar")
    if isinstance(custom, list) and all(isinstance(x, str) for x in custom):
        return {x.strip().lower() for x in custom if x.strip()}
    return set(DISTRACT_APPS)


class FocusWatch:
    """Odak oturumunun sayacı (saf: testte saat ve uygulama adı dışarıdan verilir). Adlar saklanmaz, yalnız sayılır."""

    def __init__(self, until, apps):
        self.until, self.apps = until, apps
        self.count, self.inside, self.warned = 0, False, None

    def tick(self, exe, now):
        """Ön plandaki uygulamanın exe adı (bilinmiyorsa None). Uyarı gösterilecekse kalan dakikayı döndürür."""
        bad = bool(exe) and exe.lower() in self.apps
        entered = bad and not self.inside
        self.inside = bad
        if not entered:
            return None
        self.count += 1
        if self.warned is not None and now - self.warned < FOCUS_WARN_GAP:
            return None
        self.warned = now
        return max(1, int((self.until - now) // 60) + 1)


focus = None              # açık odak oturumu (FocusWatch)
focus_lock = threading.Lock()


def foreground_exe():
    """Ön plandaki pencerenin exe adı; yalnız bu bilgisayarda kullanılır, kaydedilmez ve gönderilmez."""
    import ctypes
    from ctypes import wintypes
    user32, kernel32 = ctypes.windll.user32, ctypes.windll.kernel32
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return None
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    handle = kernel32.OpenProcess(0x1000, False, pid.value)   # PROCESS_QUERY_LIMITED_INFORMATION: yönetici izni gerekmez
    if not handle:
        return None
    try:
        buf = ctypes.create_unicode_buffer(520)
        size = wintypes.DWORD(len(buf))
        if not kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
            return None
        return Path(buf.value).name
    finally:
        kernel32.CloseHandle(handle)


def watch_focus(watch):
    while True:
        time.sleep(FOCUS_TICK)
        with focus_lock:
            if focus is not watch:
                return
        now = time.time()
        if now >= watch.until:
            return
        try:
            mins = watch.tick(foreground_exe(), now)
        except Exception:   # noqa: BLE001
            continue
        if mins:
            try:
                toast("🎯 Odaktasın", f"{mins} dakika kaldı. Bu uygulama odak listende; çalışmana dönmek ister misin?")
            except Exception:   # noqa: BLE001
                pass


def start_focus(arg, cfg):
    global focus
    try:
        dk = int(json.loads(arg).get("dk"))
    except (ValueError, TypeError, AttributeError):
        return "gecersiz"
    if not 5 <= dk <= 180:
        return "gecersiz"
    watch = FocusWatch(time.time() + dk * 60, distract_set(cfg))
    with focus_lock:
        focus = watch
    threading.Thread(target=watch_focus, args=(watch,), daemon=True).start()
    return "ok"


def stop_focus():
    global focus
    with focus_lock:
        watch, focus = focus, None
    return str(watch.count) if watch else ""


def toast(title, body):
    env = {**os.environ, "JARVIS_TITLE": title, "JARVIS_BODY": body}
    r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", TOAST_PS],
                       capture_output=True, text=True, timeout=10, creationflags=CREATE_NO_WINDOW, env=env)
    return r.returncode == 0 and r.stdout.strip().endswith("ok")


def uptime_text():
    import ctypes
    ctypes.windll.kernel32.GetTickCount64.restype = ctypes.c_ulonglong
    minutes = ctypes.windll.kernel32.GetTickCount64() // 60000
    if minutes < 60:
        return f"{minutes} dakikadır açık"
    hours = minutes // 60
    return f"{hours} saattir açık" if hours < 48 else f"{hours // 24} gündür açık"


SCREENSHOT_PS = r"""
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -Name D -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[W.D]::SetProcessDPIAware() | Out-Null
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
$bmp.Save('__PATH__', [System.Drawing.Imaging.ImageFormat]::Jpeg)
$g.Dispose(); $bmp.Dispose()
"""


def upload(cfg, path, kind, caption=""):
    data = Path(path).read_bytes()
    req = urllib.request.Request(cfg["server"] + "/pc/upload", data=data, method="POST", headers={
        "Authorization": "Bearer " + cfg["token"],
        "User-Agent": USER_AGENT,
        "Content-Type": "application/octet-stream",
        "X-Tur": kind,
        "X-Ad": urllib.parse.quote(Path(path).name),
        "X-Not": urllib.parse.quote(caption),
    })
    with urllib.request.urlopen(req, timeout=180) as res:
        return res.status == 200


def screenshot(cfg):
    path = Path(tempfile.gettempdir()) / f"jarvis_ekran_{int(time.time())}.jpg"
    try:
        r = powershell(SCREENSHOT_PS.replace("__PATH__", str(path).replace("'", "''")))
        if not path.exists():
            log(f"ekran görüntüsü alınamadı: {r.stderr[-300:]}")
            return "Ekran görüntüsü alamadım. Bilgisayar kilitliyse ekran görüntüsü alınamaz."
        upload(cfg, path, "foto", "🖥 Ekran görüntüsü " + time.strftime("%H:%M"))
        return ""
    finally:
        try:
            path.unlink()
        except OSError:
            pass


def webcam(cfg, caption):
    """Kameradan tek bir fotoğraf çeker ve Telegram'a gönderir (OpenCV gerekir; kurulum dosyası kurar)."""
    try:
        import cv2
    except ImportError:
        return ("Kamera için gereken parça (opencv) bu bilgisayarda kurulu değil. Telegram'da /pc bağla yazıp "
                "gelen dosyayı yeniden açarsan kurulur.")
    cam = cv2.VideoCapture(0, cv2.CAP_DSHOW)
    try:
        if not cam.isOpened():
            return "Kameraya ulaşamadım (kapalı ya da başka bir uygulama kullanıyor olabilir)."
        frame = None
        for _ in range(15):   # ilk kareler karanlık gelir: ışık ayarı otursun
            ok, img = cam.read()
            if ok:
                frame = img
            time.sleep(0.1)
    finally:
        cam.release()
    if frame is None:
        return "Kameradan görüntü alamadım."
    path = Path(tempfile.gettempdir()) / f"jarvis_kamera_{int(time.time())}.jpg"
    try:
        cv2.imwrite(str(path), frame)
        upload(cfg, path, "foto", caption)
        return ""
    finally:
        try:
            path.unlink()
        except OSError:
            pass


LOCATION_PS = r"""
Add-Type -AssemblyName System.Device
$w = New-Object System.Device.Location.GeoCoordinateWatcher('High')
$w.Start()
$t = 0
while (($w.Status -ne 'Ready') -and ($w.Permission -ne 'Denied') -and ($t -lt 120)) { Start-Sleep -Milliseconds 100; $t++ }
$c = $w.Position.Location
if ($w.Permission -eq 'Denied') { 'izin-yok' }
elseif ($c.IsUnknown) { 'yok' }
else { $i = [Globalization.CultureInfo]::InvariantCulture; '{0};{1};{2}' -f $c.Latitude.ToString($i), $c.Longitude.ToString($i), [math]::Round($c.HorizontalAccuracy) }
$w.Stop()
"""


def parse_location(text):
    """'38.72;35.48;40' -> (38.72, 35.48, 40); diğer her şey None."""
    m = re.match(r"^\s*(-?\d+(?:\.\d+)?);(-?\d+(?:\.\d+)?);(\d+(?:\.\d+)?)\s*$", text or "")
    if not m:
        return None
    lat, lon, acc = float(m.group(1)), float(m.group(2)), float(m.group(3))
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    return lat, lon, int(acc)


def parse_ssid(netsh_output):
    """'netsh wlan show interfaces' çıktısından bağlı Wi-Fi ağının adı (BSSID satırı değil)."""
    for line in (netsh_output or "").splitlines():
        m = re.match(r"^\s*SSID\s*:\s*(.+?)\s*$", line)
        if m:
            return m.group(1)
    return None


def location_text():
    lines = []
    try:
        loc = parse_location(powershell(LOCATION_PS, timeout=25).stdout.strip())
    except (subprocess.SubprocessError, OSError):
        loc = None
    if loc:
        lat, lon, acc = loc
        lines.append(f"📍 Konum (Windows): https://maps.google.com/?q={lat:.5f},{lon:.5f} (yaklaşık ±{acc} m)")
    else:
        lines.append("📍 Windows konumu alınamadı (Ayarlar > Gizlilik > Konum kapalı olabilir).")
    try:
        out = subprocess.run(["netsh", "wlan", "show", "interfaces"], capture_output=True, text=True, timeout=10,
                             creationflags=CREATE_NO_WINDOW, errors="replace").stdout
        ssid = parse_ssid(out)
    except (subprocess.SubprocessError, OSError):
        ssid = None
    lines.append(f"📶 Wi-Fi: {ssid}" if ssid else "📶 Wi-Fi'ye bağlı değil (kablo ya da telefon interneti olabilir).")
    return "\n".join(lines)


def start_menu_shortcut(name):
    """Başlat menüsündeki kısayollarda adı geçen uygulamayı bulur (yalnızca kurulu uygulamalar)."""
    want = plain(name)
    if len(want) < 3:
        return None
    roots = [Path(os.environ.get("APPDATA", "")) / r"Microsoft\Windows\Start Menu\Programs",
             Path(os.environ.get("PROGRAMDATA", r"C:\ProgramData")) / r"Microsoft\Windows\Start Menu\Programs"]
    hits = []
    for root in roots:
        if root.is_dir():
            for lnk in root.rglob("*.lnk"):
                stem = plain(lnk.stem)
                if want in stem and "uninstall" not in stem and "kaldir" not in stem:
                    hits.append((len(stem), str(lnk)))
    return min(hits)[1] if hits else None


def open_thing(what, cfg):
    kind, target = resolve_target(what, cfg.get("uygulamalar"))
    if kind is None:
        target = start_menu_shortcut(what)
        kind = "app" if target else None
    if kind is None:
        return f"\"{what}\" diye bir uygulama ya da site bulamadım. Tanıdıklarım için: /pc uygulamalar"
    if kind == "url":
        webbrowser.open(target)
        return f"🌐 Açtım: {target}"
    try:
        os.startfile(target)
    except OSError:
        return f"\"{what}\" açılamadı; bilgisayarda kurulu olmayabilir."
    return f"🚀 Açıyorum: {what}"


def send_fetched(cfg, path):
    try:
        upload(cfg, path, "getir", Path(path).name)
    except Exception as err:   # noqa: BLE001 - kullanıcıya kısa haber yeter
        log(f"dosya Telegram'a gönderilemedi: {err}")


def fetch_file(cfg, arg):
    """'getir devre raporu' adına en yakın dosyayı Telegram'a gönderir; 'getir 2' son aramadan seçer."""
    global last_found
    arg = arg.strip()
    if arg.isdigit():
        n = int(arg)
        if not 1 <= n <= len(last_found):
            return "O numarada dosya yok. Önce adını söyle: /pc getir devre raporu"
        path, size, _ = last_found[n - 1]
    else:
        if len(plain(arg)) < 2:
            return "Hangi dosyayı getireyim? Örnek: /pc getir devre raporu"
        found = find_files(arg, walk_files(search_roots()))
        last_found = found
        if not found:
            return f"\"{arg}\" adına benzeyen bir dosya bulamadım (Masaüstü, Belgeler, İndirilenler, OneDrive ve Resimler'e baktım)."
        if not clear_winner(found):
            lines = ["Birkaç dosya buldum, hangisi?"]
            for i, (p, size, _) in enumerate(found, 1):
                lines.append(f"{i}. {Path(p).name} ({human_size(size)}) · {Path(p).parent.name}")
            lines.append("Seçmek için: /pc getir 1")
            return "\n".join(lines)
        path, size, _ = found[0]
    if size > MAX_FILE:
        return f"{Path(path).name} çok büyük ({human_size(size)}); en fazla 45 MB gönderebilirim."
    threading.Thread(target=send_fetched, args=(cfg, path), daemon=True).start()
    return f"📄 {Path(path).name} ({human_size(size)}) buldum, Telegram'a gönderiyorum."


def send_file(cfg, path, size):
    try:
        upload(cfg, path, "dosya", "📎 " + Path(path).name)
    except Exception as err:   # noqa: BLE001 - kullanıcıya kısa haber yeter
        log(f"dosya gönderilemedi: {err}")


# ---------- Jarvis'in eli (jarvis-el) ----------
# Ayrı proje; yeri sabittir, dışarıdan gelen işte yol ya da program adı olmaz. Satır tek bir argüman olarak verilir.
EL_DIR = Path.home() / "jarvis-el"
EL_EVERY = 600        # zamanı gelen takip var mı diye bakma aralığı (saniye)
EL_TIMEOUT = 300
el_busy = threading.Lock()   # aynı anda tek tarayıcı


def run_el(*args):
    r = subprocess.run([str(EL_DIR / ".venv" / "Scripts" / "python.exe"), "-m", "el", *args], cwd=EL_DIR, capture_output=True,
                       timeout=EL_TIMEOUT, creationflags=CREATE_NO_WINDOW, stdin=subprocess.DEVNULL)
    if r.returncode:
        raise RuntimeError(f"jarvis-el {r.returncode}")
    return json.loads(r.stdout.decode("utf-8") or "null")


def send_news(cfg, text):
    """Metni Telegram'a ve panele yollar; teslim edilmediyse hata fırlatır."""
    req = urllib.request.Request(cfg["server"] + "/pc/haber", data=json.dumps({"metin": text}).encode(), method="POST", headers={
        "Authorization": "Bearer " + cfg["token"], "User-Agent": USER_AGENT, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60):
        pass


def send_shot(cfg, path, caption):
    try:
        upload(cfg, path, "foto", caption)
    except Exception as err:   # noqa: BLE001 - metin gitti, fotoğraf olmasa da olur
        log(f"el görüntüsü gönderilemedi: {type(err).__name__}")


def el_command(cfg, line):
    """Arka planda çalışır; kilidi başlatan almıştır."""
    try:
        r = run_el("uzak", line)
        send_news(cfg, r["metin"])
        for photo in r["fotolar"]:
            send_shot(cfg, photo["yol"], photo["not"])
    except Exception as err:   # noqa: BLE001
        log(f"el işi yapılamadı: {type(err).__name__}")
        try:
            send_news(cfg, "🦾 Bu işi tamamlayamadım. Biraz sonra yeniden dener misin?")
        except Exception:   # noqa: BLE001
            pass
    finally:
        el_busy.release()


# Form: jarvis-el doldurulmuş sayfayı açık tutar ve tek satır cevap bekler (6 haneli kod, "vazgec" ya da boş). Kodu o denetler.
FORM_PREPARE = 120    # sayfayı açıp doldurma süresi (saniye)
FORM_WAIT = 600       # onay bekleme süresi
form_busy = threading.Lock()      # aynı anda tek form
form_waiting = threading.Event()  # onay sorusu soruldu, cevap bekleniyor
form_answer = queue.Queue(1)


def send_form_shots(cfg, photos):
    """Görüntüde kişisel bilgi olabilir: gönderilince diskten silinir. Gidemezse hata fırlatır."""
    for photo in photos:
        try:
            upload(cfg, photo["yol"], "foto", photo["not"])
        finally:
            Path(photo["yol"]).unlink(missing_ok=True)


def el_form(cfg, line):
    """Arka planda çalışır; kilidi başlatan almıştır. Onay sorusu eksiksiz ulaşmadan kod beklenmez."""
    proc, code = None, ""
    try:
        # Kişisel bilgi komut satırına değil stdin'e yazılır (komut satırını öteki programlar görebilir).
        proc = subprocess.Popen([str(EL_DIR / ".venv" / "Scripts" / "python.exe"), "-m", "el", "form-uzak"], cwd=EL_DIR, stdin=subprocess.PIPE,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=CREATE_NO_WINDOW)
        alarm = threading.Timer(FORM_PREPARE, proc.kill)
        alarm.start()
        try:
            proc.stdin.write((line + "\n").encode())
            proc.stdin.flush()
            r = json.loads(proc.stdout.readline())
        finally:
            alarm.cancel()
        if r.get("bekliyor"):
            while not form_answer.empty():
                form_answer.get_nowait()
            send_form_shots(cfg, r["fotolar"])
            form_waiting.set()
            try:
                send_news(cfg, r["metin"])
                code = form_answer.get(timeout=FORM_WAIT)
            except queue.Empty:
                pass
            finally:
                form_waiting.clear()
            out, _ = proc.communicate((code + "\n").encode(), timeout=90)
            r = json.loads(out)
        send_news(cfg, r["metin"])
        send_form_shots(cfg, r["fotolar"])
    except Exception as err:   # noqa: BLE001
        log(f"form işi yapılamadı: {type(err).__name__}")
        try:
            send_news(cfg, "🦾 Onayını ilettim ama sonucu göremedim. Form gönderilmiş olabilir: yeniden denemeden önce siteden kontrol et." if code.isdigit()
                      else "🦾 Formu hazırlayamadım, hiçbir şey göndermedim.")
        except Exception:   # noqa: BLE001
            pass
    finally:
        if proc and proc.poll() is None:
            proc.kill()
        form_busy.release()


def answer_form(word, rest):
    if not form_waiting.is_set():
        return "🦾 Onay bekleyen form yok."
    code = re.sub(r"\s", "", rest)
    if word == "onay" and not re.fullmatch(r"[0-9]{6}", code):
        return "🦾 6 haneli kodu da yaz: /el onay 123456"
    try:
        form_answer.put_nowait(code if word == "onay" else "vazgec")
    except queue.Full:
        return "🦾 Cevabını zaten aldım, sonucu yazacağım."
    return "🦾 Kodu ilettim, sonucu yazacağım." if word == "onay" else "🦾 Tamam, formu kapatıyorum."


def start_el(cfg, line):
    if not (EL_DIR / ".venv" / "Scripts" / "python.exe").exists():
        return "🦾 jarvis-el bu bilgisayarda kurulu değil. Kurulum: github.com/ArdaSimsekxd/jarvis-el"
    word, _, rest = line.strip().partition(" ")
    word = word.lower().replace("ç", "c")
    if word in ("onay", "vazgec"):
        return answer_form(word, rest)
    if word == "form":
        if not form_busy.acquire(blocking=False):
            return "🦾 Zaten açık bir form var. Önce onu onayla ya da /el vazgec yaz."
        threading.Thread(target=el_form, args=(cfg, " ".join(rest.split())), daemon=True).start()
        return "🦾 Formu dolduruyorum. Son düğmede durup sana soracağım."
    if not el_busy.acquire(blocking=False):
        return "🦾 Elim şu an başka bir işte. Bir iki dakika sonra yeniden yazar mısın?"
    threading.Thread(target=el_command, args=(cfg, line), daemon=True).start()
    return "🦾 Bakıyorum, sonucu buraya yazacağım."


# Pilot: açık bir uygulamada adım adım iş. Kurallar ve onay kodu jarvis-el'de (el/pilot.py); burası yalnız taşır: ekran öğeleri
# karar için Jarvis'e gider, onay sorusu Telegram'a. Öğe adları, yazılar ve cevaplar loglanmaz.
PILOT_ALIVE = 900     # en uzun iş (onay beklemeleri dahil, saniye)
PILOT_WAIT = 300      # onay bekleme süresi
pilot_busy = threading.Lock()
pilot_waiting = threading.Event()
pilot_stop = threading.Event()
pilot_answer = queue.Queue(1)
pilot_proc = None


def ask_pilot(cfg, body):
    req = urllib.request.Request(cfg["server"] + "/pc/pilot", data=json.dumps(body).encode(), method="POST", headers={
        "Authorization": "Bearer " + cfg["token"], "User-Agent": USER_AGENT, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            return json.loads(r.read(20000))
    except (OSError, ValueError):
        return {"hata": "Jarvis'e ulaşamadım."}


def pilot_reply(cfg, message):
    """Pilot'un sorusuna cevap. Onay sorusu Telegram'a ulaşmadıysa kod hiç beklenmez."""
    if message["tur"] == "sor":
        return ask_pilot(cfg, message["govde"])
    while not pilot_answer.empty():
        pilot_answer.get_nowait()
    pilot_waiting.set()
    try:
        send_news(cfg, message["metin"])
        return {"cevap": pilot_answer.get(timeout=PILOT_WAIT)}
    except queue.Empty:
        return {"cevap": ""}
    finally:
        pilot_waiting.clear()


def el_pilot(cfg, line):
    """Arka planda çalışır; kilidi başlatan almıştır."""
    global pilot_proc
    text = ""
    alarm = None
    try:
        pilot_proc = subprocess.Popen([str(EL_DIR / ".venv" / "Scripts" / "python.exe"), "-m", "el", "pilot-uzak"], cwd=EL_DIR, stdin=subprocess.PIPE,
                                      stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=CREATE_NO_WINDOW)
        alarm = threading.Timer(PILOT_ALIVE, pilot_proc.kill)
        alarm.start()
        if pilot_stop.is_set():
            pilot_proc.kill()
        pilot_proc.stdin.write((line + "\n").encode())
        pilot_proc.stdin.flush()
        for raw in pilot_proc.stdout:
            message = json.loads(raw)
            if message["tur"] == "son":
                text = message["metin"]
                break
            pilot_proc.stdin.write((json.dumps(pilot_reply(cfg, message)) + "\n").encode())
            pilot_proc.stdin.flush()
    except Exception as err:   # noqa: BLE001
        log(f"pilot işi yapılamadı: {type(err).__name__}")
    finally:
        if alarm:
            alarm.cancel()
        if pilot_proc and pilot_proc.poll() is None:
            pilot_proc.kill()
        pilot_proc = None
        stopped = pilot_stop.is_set()
        pilot_busy.release()
    try:
        send_news(cfg, text or ("🕹 Durdurdum." if stopped else "🕹 Pilot yarıda kaldı. Ekranın son hâlini kontrol et."))
    except Exception as err:   # noqa: BLE001
        log(f"pilot sonucu gönderilemedi: {type(err).__name__}")


def start_pilot(cfg, line):
    line = " ".join(line.split())
    if line == "dur":
        if not pilot_busy.locked():
            return "🕹 Çalışan bir Pilot işi yok."
        pilot_stop.set()
        proc = pilot_proc
        if proc:
            proc.kill()
        if pilot_waiting.is_set():
            try:
                pilot_answer.put_nowait("")
            except queue.Full:
                pass
        return "🕹 Durduruyorum."
    if line.startswith("onay"):
        code = re.sub(r"\s", "", line[4:])
        if not pilot_waiting.is_set():
            return "🕹 Onay bekleyen bir adım yok."
        if not re.fullmatch(r"[0-9]{6}", code):
            return "🕹 6 haneli kodu da yaz: /pilot onay 123456"
        try:
            pilot_answer.put_nowait(code)
        except queue.Full:
            return "🕹 Cevabını zaten aldım."
        return "🕹 Kodu ilettim."
    if not (EL_DIR / "el" / "pilot.py").exists() or not (EL_DIR / ".venv" / "Scripts" / "python.exe").exists():
        return "🕹 Pilot bu bilgisayarda kurulu değil: jarvis-el klasörünü güncelle (git pull, sonra pip install -r requirements.txt)."
    if not pilot_busy.acquire(blocking=False):
        return "🕹 Pilot zaten çalışıyor. Durdurmak için: /pilot dur"
    pilot_stop.clear()
    threading.Thread(target=el_pilot, args=(cfg, line), daemon=True).start()
    return "🕹 Başlıyorum. Fareye ve klavyeye dokunma; dokunursan dururum. Durdurmak için: /pilot dur"


# Kumanda: öndeki pencereyi söylenen sözle kullanma. Tıklama, yazma ve kurallar jarvis-el'de (el/kumanda.py); süreç açık kalır ki
# ekrandaki numaralar ve onay bekleyen adım bir sonraki sözde dursun. Adımlar ve ekrandaki yazılar loglanmaz.
HAND_WAIT = 12
HAND_LOCAL = ("ac", "ses", "medya")   # programın zaten bildiği işler
hand_lock = threading.Lock()
hand_proc = None


def ask_hand(message):
    """jarvis-el'e bir satır, bir cevap. Cevap gelmezse süreç kapatılır; yarım kalan iş sonra kendiliğinden sürmez."""
    global hand_proc
    if hand_proc is None or hand_proc.poll() is not None:
        hand_proc = subprocess.Popen([str(EL_DIR / ".venv" / "Scripts" / "python.exe"), "-m", "el", "kumanda-uzak"], cwd=EL_DIR, stdin=subprocess.PIPE,
                                     stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=CREATE_NO_WINDOW)
    proc = hand_proc
    alarm = threading.Timer(HAND_WAIT, proc.kill)
    alarm.start()
    try:
        proc.stdin.write((json.dumps(message) + "\n").encode())
        proc.stdin.flush()
        out = json.loads(proc.stdout.readline())
        return {"metin": str(out["metin"]), **({"kod": str(out["kod"])} if out.get("kod") else {})}
    finally:
        alarm.cancel()


def hand_job(arg, cfg):
    """{"adimlar": [...]} ya da {"onayla": kod} -> {"metin", "kod"?} (JSON yazı)"""
    def answer(text, **more):
        return json.dumps({"metin": text, **more}, ensure_ascii=False)
    try:
        message = json.loads(arg)
        steps = message.get("adimlar", [])
        if not all(isinstance(s, list) and s and all(isinstance(x, str) for x in s) for s in steps):
            raise ValueError
    except (ValueError, AttributeError, TypeError):
        return answer("Bu isteği anlayamadım.")
    groups = [] if steps else [message]
    for step in steps:
        if step[0] in HAND_LOCAL:
            groups.append(step)
        elif groups and isinstance(groups[-1], dict):
            groups[-1]["adimlar"].append(step)
        else:
            groups.append({"adimlar": [step]})
    if any(isinstance(g, dict) for g in groups) and not ((EL_DIR / "el" / "kumanda.py").exists() and (EL_DIR / ".venv" / "Scripts" / "python.exe").exists()):
        return answer("Sesli kumanda bu bilgisayarda kurulu değil: jarvis-el klasörünü güncelle (git pull).")
    if not hand_lock.acquire(timeout=5):
        return answer("Önceki komut hâlâ sürüyor.")
    done = []
    try:
        for n, group in enumerate(groups):
            if isinstance(group, list):
                done.append(do_job({"is": group[0], "arg": group[1] if len(group) > 1 else ""}, cfg))
                if group[0] == "ac" and n + 1 < len(groups):
                    time.sleep(3)   # pencere öne gelsin
                continue
            out = ask_hand(group)
            done.append(out["metin"])
            if out.get("kod"):
                if n + 1 < len(groups):
                    done.append("Sonraki adımları onaydan sonra yeniden söyle.")
                return answer(" ".join(done), kod=out["kod"])
        return answer(" ".join(done))
    except Exception as err:   # noqa: BLE001
        log(f"kumanda işi yapılamadı: {type(err).__name__}")
        return answer(" ".join([*done, "Bunu yapamadım."]))
    finally:
        hand_lock.release()


def el_tick(cfg):
    """Zamanı gelen fiyatlara bakar. Haber ancak Jarvis aldıktan sonra teslim edilmiş sayılır."""
    if not (EL_DIR / "data" / "el.db").exists() or not el_busy.acquire(blocking=False):
        return
    try:
        for news in run_el("tik"):
            send_news(cfg, news["metin"])
            run_el("teslim", str(news["id"]))
            if news["foto"]:
                send_shot(cfg, news["foto"], "📸 Sayfanın o anki görüntüsü")
    finally:
        el_busy.release()


def el_watch():
    while True:
        time.sleep(EL_EVERY)
        try:
            cfg = load_config()
            if cfg:
                el_tick(cfg)
        except Exception as err:   # noqa: BLE001 - sonraki turda yeniden denenir
            log(f"fiyat takibi yapılamadı: {type(err).__name__}")


def do_job(job, cfg):
    """Tek bir işi yapar, Telegram'a yazılacak cevabı döndürür ("" = cevap ayrıca gitti)."""
    global last_files
    what, arg = job.get("is", ""), str(job.get("arg", ""))
    if what == "bosta":   # varlık algısı: yalnız saniye
        idle = idle_seconds()
        return "" if idle is None else str(idle)
    if what == "bildir":   # masa başındayken Jarvis bildirimi; "ok" değilse Jarvis telefona gönderir
        parts = toast_parts(arg)
        return "ok" if parts and toast(*parts) else "gosterilemedi"
    if what == "odak":        # odak oturumu: yerel dikkat uyarısı; sistem ayarı, hosts ya da kayıt defteri değişmez
        return start_focus(arg, cfg)
    if what == "odak_bitir":  # yalnız geçiş sayısı döner
        return stop_focus()
    if what == "el":
        return start_el(cfg, arg)
    if what == "kumanda":
        return hand_job(arg, cfg)
    if what == "pilot":
        return start_pilot(cfg, arg)
    if what == "durum":
        return f"🖥 Bilgisayar açık ({uptime_text()}). {battery()}".strip()
    if what == "kilitle":
        _user32().LockWorkStation()
        return "🔒 Bilgisayarı kilitledim."
    if what == "uyku":
        threading.Timer(3, lambda: powershell("Add-Type -AssemblyName System.Windows.Forms; "
                                              "[System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)")).start()
        return "😴 Bilgisayarı uyku moduna alıyorum. Uyanınca yeniden bağlanırım."
    if what in ("kapat", "yeniden"):
        flag = "/s" if what == "kapat" else "/r"
        r = subprocess.run(["shutdown", flag, "/t", "60", "/c", "Jarvis bilgisayari 1 dakika icinde kapatacak."],
                           capture_output=True, creationflags=CREATE_NO_WINDOW)
        if r.returncode not in (0, 1190):   # 1190: zaten bekleyen bir kapatma var
            return "Kapatma komutu çalışmadı."
        verb = "kapanacak" if what == "kapat" else "yeniden başlayacak"
        return f"⏻ Bilgisayar 1 dakika içinde {verb}. Vazgeçersen: /pc iptal"
    if what == "iptal":
        r = subprocess.run(["shutdown", "/a"], capture_output=True, creationflags=CREATE_NO_WINDOW)
        return "✋ Kapatmayı iptal ettim." if r.returncode == 0 else "Bekleyen bir kapatma yoktu."
    if what == "ekran":
        return screenshot(cfg)
    if what == "kamera":
        return webcam(cfg, arg or ("📷 Kamera " + time.strftime("%H:%M")))
    if what == "konum":
        return location_text()
    if what == "ses":
        presses = volume_presses(arg)
        if not presses:
            return "Sesi nasıl ayarlayacağımı anlamadım. Örnek: /pc ses 40"
        for key, times in presses:
            press(key, times)
        return "🔇 Sesi kapattım." if plain(arg) == "0" else f"🔊 Ses ayarlandı{' (%' + arg + ')' if arg.isdigit() else ''}."
    if what == "parlaklik":
        return brightness(arg)
    if what == "pano":
        return clipboard(arg)
    if what == "temizle":
        return clean_temp(arg == "onayla")
    if what == "medya":
        press({"sonraki": "sonraki", "onceki": "onceki"}.get(arg, "oynat"))
        return {"sonraki": "⏭ Sonraki parça.", "onceki": "⏮ Önceki parça."}.get(arg, "⏯ Oynat/durdur tuşuna bastım.")
    if what == "ac":
        return open_thing(arg, cfg)
    if what == "uygulamalar":
        custom = sorted((cfg.get("uygulamalar") or {}).keys())
        return ("Açabildiklerim: " + ", ".join(sorted(APPS) + sorted(SITES) + custom)
                + ". Başlat menüsündeki diğer uygulamaları da adıyla açabilirim; bağlantı da olur.")
    if what == "dosyalar":
        home = Path.home()
        last_files = recent_files([home / "Downloads", home / "Desktop", home / "OneDrive" / "Desktop"])
        return format_files(last_files)
    if what == "getir":
        return fetch_file(cfg, arg)
    if what == "dosya":
        n = int(arg) if arg.isdigit() else 0
        if not last_files:
            home = Path.home()
            last_files = recent_files([home / "Downloads", home / "Desktop", home / "OneDrive" / "Desktop"])
        if not 1 <= n <= len(last_files):
            return "O numarada dosya yok. Liste için: /pc dosyalar"
        path, size = last_files[n - 1]
        if size > MAX_FILE:
            return f"{Path(path).name} çok büyük ({human_size(size)}); en fazla 45 MB gönderebilirim."
        threading.Thread(target=send_file, args=(cfg, path, size), daemon=True).start()
        return f"📎 Gönderiyorum: {Path(path).name} ({human_size(size)})"
    return "Bu işi bilmiyorum. Programın yeni sürümü gerekebilir: Telegram'da /pc bağla yazıp gelen dosyayı yeniden aç."


# ---------- Jarvis'e bağlantı ----------

def run_agent():
    import ctypes
    mutex = ctypes.windll.kernel32.CreateMutexW(None, False, "Local\\JarvisPC")   # aynı anda tek kopya
    if ctypes.windll.kernel32.GetLastError() == 183:
        return
    _ = mutex
    try:
        from websockets.sync.client import connect
    except ImportError:
        log("websockets eksik: kurulum dosyasını yeniden çalıştır")
        return

    threading.Thread(target=el_watch, daemon=True).start()
    # Aynı ajan ağ kesintisinden sonra bağlanırsa yeni bir Windows açılışı sayma.
    connected_token = None
    backoff = 5
    while True:
        cfg = load_config()
        if not cfg:
            log("ayar dosyası yok, program duruyor")
            return
        url = cfg["server"].replace("https://", "wss://", 1) + "/pc/connect"
        try:
            headers = {"Authorization": "Bearer " + cfg["token"],
                       "X-Jarvis-Start": "0" if connected_token == cfg["token"] else "1"}
            with connect(url, additional_headers=headers, user_agent_header=USER_AGENT,
                         open_timeout=20, close_timeout=5, ping_interval=None, max_size=2 ** 20) as ws:
                connected_token = cfg["token"]
                log("Jarvis'e bağlandı")
                backoff = 5
                lock = threading.Lock()
                stop = threading.Event()

                def reply(data):
                    with lock:
                        ws.send(json.dumps(data, ensure_ascii=False))

                def pinger():
                    while not stop.wait(30):
                        try:
                            with lock:
                                ws.send("ping")
                        except Exception:   # noqa: BLE001
                            return

                def handle(job):
                    try:
                        text = do_job(job, cfg)
                    except Exception as err:   # noqa: BLE001
                        log(f"iş yapılamadı ({job.get('is')}): {err}")
                        text = "Bu işi yaparken bir hata oldu."
                    try:
                        reply({"id": job.get("id"), "metin": text or ""})
                    except Exception:   # noqa: BLE001
                        pass

                threading.Thread(target=pinger, daemon=True).start()
                try:
                    while True:
                        message = ws.recv(timeout=90)   # 30 sn'de bir pong gelir; gelmezse bağlantı kopmuştur
                        if message == "pong":
                            continue
                        try:
                            job = json.loads(message)
                        except ValueError:
                            continue
                        threading.Thread(target=handle, args=(job,), daemon=True).start()
                finally:
                    stop.set()
        except Exception as err:   # noqa: BLE001
            status = getattr(getattr(err, "response", None), "status_code", None)
            closed = getattr(getattr(err, "rcvd", None), "code", None)
            log(f"bağlantı koptu: {type(err).__name__} {status or closed or ''}")
            if status in (401, 403) or closed == 4001:
                # Anahtar değişti ya da bağlantı kaldırıldı: ayar dosyası yenilenmişse hemen, yoksa 1 dakika sonra dene.
                fresh = load_config()
                if fresh and fresh.get("token") != cfg.get("token"):
                    continue
                time.sleep(60)
                continue
        time.sleep(backoff)
        backoff = min(backoff * 2, 60)


# ---------- kurulum ----------

def post_json(url, body):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return json.loads(res.read().decode())
    except urllib.error.HTTPError as err:
        body = err.read().decode(errors="replace")
        try:
            return json.loads(body)
        except ValueError:
            detail = re.sub(r"<[^>]+>|\s+", " ", body).strip()[:80]
            return {"error": f"Jarvis cevap vermedi (HTTP {err.code}{': ' + detail if detail else ''})."}


def pythonw():
    candidate = Path(sys.executable).with_name("pythonw.exe")
    return str(candidate if candidate.exists() else sys.executable)


def set_autostart(enabled):
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
        if enabled:
            winreg.SetValueEx(key, RUN_NAME, 0, winreg.REG_SZ, f'"{pythonw()}" "{SCRIPT}" --calis')
        else:
            try:
                winreg.DeleteValue(key, RUN_NAME)
            except FileNotFoundError:
                pass


def uninstall():
    set_autostart(False)
    try:
        CONFIG.unlink()
    except OSError:
        pass
    print("Jarvis bu bilgisayardan kaldırıldı. Arka planda çalışan kopya en geç bir dakika içinde kapanır.")
    print("Telegram'da /pc ayır yazarak Jarvis tarafındaki bağlantıyı da kaldırabilirsin.")


def ensure_websockets():
    try:
        import websockets  # noqa: F401
        return True
    except ImportError:
        pass
    print("Gerekli bir parça kuruluyor (websockets), bir dakika sürebilir...")
    r = subprocess.run([sys.executable, "-m", "pip", "install", "--user", "--quiet", "websockets>=12,<16"])
    if r.returncode != 0:
        print("Kurulamadı. İnternet bağlantını kontrol edip dosyayı yeniden aç.")
        return False
    import importlib
    import site
    importlib.invalidate_caches()
    user_site = site.getusersitepackages()
    if user_site not in sys.path:
        sys.path.append(user_site)
    return True


def ensure_camera():
    """Kamera için OpenCV (isteğe bağlı): kurulamazsa Jarvis yine çalışır, yalnızca kamera fotoğrafı olmaz."""
    try:
        import cv2  # noqa: F401
        return
    except ImportError:
        pass
    print("Kamera için bir parça kuruluyor (opencv, ~40 MB), biraz sürebilir...")
    r = subprocess.run([sys.executable, "-m", "pip", "install", "--user", "--quiet", "opencv-python-headless>=4.8,<5"])
    if r.returncode != 0:
        print("Kamera parçası kurulamadı; Jarvis yine çalışır, yalnızca kamera fotoğrafı çekemez.")


def setup():
    print("=== Jarvis bilgisayar kurulumu ===\n")
    if os.name != "nt":
        print("Bu program yalnızca Windows'ta çalışır.")
        return
    pairing = PAIRING
    if not pairing:
        if CONFIG.exists():
            print("Jarvis bu bilgisayarda zaten kurulu.")
        answer = input("Telegram'da /pc bağla yazınca gelen eşleştirme metnini yapıştır\n"
                       "(Jarvis'i bu bilgisayardan kaldırmak için: kaldir): ").strip()
        if plain(answer) == "kaldir":
            uninstall()
            return
        pairing = answer
    server, code = split_pairing(pairing)
    if not server:
        print("Eşleştirme metni anlaşılamadı. Telegram'da /pc bağla yazıp gelen yeni dosyayı aç.")
        return
    if not ensure_websockets():
        return
    ensure_camera()

    print("Jarvis'e bağlanılıyor...")
    result = post_json(server + "/pc/pair", {"code": code})
    token = result.get("token")
    if not token:
        print(result.get("error") or "Eşleştirme olmadı.")
        return

    HOME.mkdir(parents=True, exist_ok=True)
    old = load_config() or {}
    CONFIG.write_text(json.dumps({"server": server, "token": token, "uygulamalar": old.get("uygulamalar", {})},
                                 ensure_ascii=False, indent=2), encoding="utf-8")
    SCRIPT.write_text(strip_pairing(Path(__file__).read_text(encoding="utf-8")), encoding="utf-8")
    set_autostart(True)
    subprocess.Popen([pythonw(), str(SCRIPT), "--calis"], creationflags=DETACHED_PROCESS | CREATE_NO_WINDOW, close_fds=True)
    print("\n✓ Kuruldu! Jarvis artık bu bilgisayarda arka planda çalışıyor ve her açılışta kendiliğinden başlar.")
    print("Telegram'da deneyebilirsin: /pc ya da \"bilgisayarı kilitle\".")
    print(f"Ayarlar ve kayıt: {HOME}")


def main():
    if "--calis" in sys.argv:
        run_agent()
        return
    try:
        if "--kaldir" in sys.argv:
            uninstall()
        else:
            setup()
    except Exception as err:   # noqa: BLE001 - pencere kapanmadan önce hatayı göster
        print(f"\nBir hata oldu: {err}")
    input("\nKapatmak için Enter'a bas.")


if __name__ == "__main__":
    main()
