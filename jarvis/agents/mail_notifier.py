"""Okul maili ajanı.

Zimbra gelen kutusuna IMAP ile bakar, yeni mailleri Jarvis'e bildirir.
Mailler okunmuş olarak işaretlenmez. Çalıştırma: python -m jarvis.agents.mail_notifier

Repo herkese açık olduğu için kayıtlara gönderen, konu ya da adres yazılmaz; sadece sayılar yazılır.
"""
import email
import email.policy
import hashlib
import html
import imaplib
import os
import re
from datetime import datetime, timedelta
from email.header import decode_header, make_header
from email.utils import parseaddr
from urllib.parse import urlparse

from jarvis import menu as menu_mod
from jarvis import panel_inbox, recent_mail
from jarvis.agents.canvas_notifier import LOCAL_TZ, esc, skip_for_quiet_hours, strip_html
from jarvis.state import State

DEFAULT_HOST = "posta.agu.edu.tr"
MAX_PER_RUN = 15                 # bir turda en fazla bu kadar mail tek tek bildirilir
MAX_FETCH_BYTES = 15 * 1024 * 1024
PREVIEW_CHARS = 200
MENU_IMAGE_MIN_BYTES = 50 * 1024   # yemek listesi büyük bir tablo resmi; imza logoları bundan küçük
SEEN_MAX = 300                   # bildirilen maillerin kimlikleri (aynı mail iki kez gitmesin), en yeni bu kadarı
RECOVER_DAYS = 1                 # numaralar geriye giderse dün ve bugün gelen mailler yeniden gözden geçirilir
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]   # IMAP tarihi (dil ayarından bağımsız)


def decode(value):
    try:
        return str(make_header(decode_header(value or ""))).strip()
    except Exception:
        return (value or "").strip()


# Cevaplarda eski yazışmanın başladığı yer. HTML'de alıntı bölümü, düz yazıda alıntı başlığı satırı.
HTML_QUOTE = re.compile(
    r'(?is)<hr[^>]*id="?zwchr|data-marker="__(?:DIVIDER|HEADERS|QUOTED_TEXT)__"|<blockquote'
    r'|class="[^"]*gmail_quote|id="?(?:divRplyFwdMsg|appendonsend)')
TEXT_QUOTE = re.compile(
    r"(?im)^[ \t]*(?:"
    r"-{2,}[ \t]*(?:orijinal mesaj|original message|özgün ileti|iletilen mesaj|forwarded message).*"
    r"|_{10,}[ \t]*"
    r"|>.*"
    r"|on .{1,200} wrote:[ \t]*"
    r"|.{1,200} tarihinde .{1,200} yazdı:[ \t]*"
    r"|(?:kimden|gönderen|from)[ \t]*:.*(?:\r?\n.*){0,3}?\r?\n[ \t]*(?:kime|alıcı|to|gönderilenler|gönderildi|tarih|sent|date)[ \t]*:.*"
    r")$")
# Okulun her maile kendiliğinden eklediği yasal uyarı ("Bu e-posta mesajı kişiye özel olup ...").
DISCLAIMER = re.compile(r"(?is)bu\s+e-?posta\s+mesaj[ıi]\s+ki[sş]iye\s+[oö]zel.*")


def own_text(text, is_html=False, keep_quote=False):
    """Mailden sadece yeni yazılan kısmı bırakır: alıntılanan eski yazışmayı ve yasal uyarıyı atar."""
    if is_html:
        text = re.sub(r"(?is)<(style|script|head).*?</\1>", " ", text)
    m = None if keep_quote else (HTML_QUOTE if is_html else TEXT_QUOTE).search(text)
    if m:
        # HTML'de eşleşme bir etiketin içinde olabilir; o etiketin başından kes.
        text = text[:text.rfind("<", 0, m.start() + 1) if is_html else m.start()]
    return DISCLAIMER.sub("", text)


def _body(msg):
    """Mailin yazı kısmı: (yazı, HTML mi). Yazı yoksa None."""
    part = msg.get_body(preferencelist=("plain", "html")) if hasattr(msg, "get_body") else None
    if part is None:
        return None
    try:
        return part.get_content(), part.get_content_type() == "text/html"
    except Exception:
        return None


def body_preview(msg, limit=PREVIEW_CHARS):
    """Mailin yazı kısmından tek satırlık kısa bir önizleme çıkarır (bildirim için)."""
    body = _body(msg)
    if body is None:
        return ""
    text, is_html = body
    # Yeni yazılan kısım boşsa (ör. sadece iletilen bir mail) alıntıyı da göster.
    return (strip_html(own_text(text, is_html), limit)
            or strip_html(own_text(text, is_html, keep_quote=True), limit))


LINE_BREAKS = re.compile(r"(?i)<br\s*/?>|</(?:p|div|li|tr|h[1-6]|table|blockquote)\s*>")


def readable(text, is_html, limit):
    """Okumak için yazı: satır ve paragraf aralarını korur, fazla boşlukları atar."""
    if is_html:
        text = html.unescape(re.sub(r"<[^>]+>", " ", LINE_BREAKS.sub("\n", text)))
    lines = [re.sub(r"[ \t\r\f\v ]+", " ", line).strip() for line in text.split("\n")]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    return text if len(text) <= limit else text[:limit].rstrip() + "…"


def body_text(msg, limit):
    """Mailin okunacak tam yazısı (bot ve panel için), paragraflarıyla."""
    body = _body(msg)
    if body is None:
        return ""
    text, is_html = body
    return (readable(own_text(text, is_html), is_html, limit)
            or readable(own_text(text, is_html, keep_quote=True), is_html, limit))


# Canvas her duyuru, ödev ve tartışma için bir de mail atar; bunları Canvas ajanı zaten bildiriyor.
CANVAS_ORIGIN = re.compile(r"https?://[^/\s\"'<>]+/profile/communication", re.I)   # her Canvas mailinin altındaki ayar bağlantısı
CANVAS_LINK = re.compile(r"https?://([^/\s\"'<>]+)/courses/\d+/(announcements|discussion_topics|assignments)/\d+([^\s\"'<>]*)", re.I)


def text_parts(msg):
    """Mailin yazı bölümlerini (düz ve HTML) birleştirir."""
    out = []
    for part in msg.walk():
        if part.get_content_maintype() != "text" or part.get_filename():
            continue
        try:
            out.append(part.get_content())
        except Exception:
            pass
    return "\n".join(out)


def canvas_duplicate(msg, canvas_host=""):
    """Bu mail, Canvas ajanının zaten bildirdiği bir şeyin (duyuru, tartışma, ödev) Canvas'tan gelen kopyası mı?

    İki koşul birden aranır: mail Canvas'tan gelmiş olmalı ve bir duyuru/tartışma/ödev sayfasına bağlantı vermeli.
    Mesajlar ve teslim yorumları gibi diğer Canvas mailleri bildirilmeye devam eder, çünkü içerikleri başka yerden gelmiyor.
    """
    text = text_parts(msg)
    _, addr = parseaddr(decode(msg.get("From")))
    domain = addr.rsplit("@", 1)[-1].lower() if "@" in addr else ""
    # Canvas, bildirim maillerini "Auto-Submitted: auto-generated" başlığıyla gönderir.
    automatic = str(msg.get("Auto-Submitted") or "").lower().startswith("auto-generated")
    from_canvas = (bool(CANVAS_ORIGIN.search(text)) or domain.endswith("instructure.com")
                   or bool(canvas_host) and (domain == canvas_host.lower() or automatic))
    if not from_canvas:
        return False
    for m in CANVAS_LINK.finditer(text):
        host, kind, rest = m.group(1).lower(), m.group(2).lower(), m.group(3).lower()
        if canvas_host and host != canvas_host.lower():
            continue
        if kind == "assignments" and "submissions" in rest:
            continue   # not ya da teslim yorumu: yorumu yalnızca mail taşıyor
        return True
    return False


def attachment_names(msg):
    return [decode(p.get_filename()) for p in msg.iter_attachments() if p.get_filename()]


def guarded(read, fallback):
    try:
        return read()
    except Exception as e:
        print(f"Bir mail okunamadı ({type(e).__name__})")
        return fallback


UNREADABLE = "📧 Başlığı bozuk olduğu için okuyamadığım bir mail geldi. Okul mail kutundan bakabilirsin."


def notification(msg):
    name, addr = parseaddr(decode(msg.get("From")))
    sender = name or addr or "(bilinmeyen gönderen)"
    subject = decode(msg.get("Subject")) or "(konusuz)"
    lines = [f"📧 <b>{esc(sender)}</b>", esc(subject)]
    preview = body_preview(msg)
    if preview:
        lines.append(f"<i>{esc(preview)}</i>")
    files = attachment_names(msg)
    if files:
        lines.append("📎 " + esc(", ".join(files[:5])) + (f" (+{len(files) - 5})" if len(files) > 5 else ""))
    return "\n".join(lines)


def menu_image(msg):
    """Mail yemek listesi olabilir mi? Öyleyse en büyük resmini (bayt, uzantı) döndürür, değilse None.

    Ölçüt bilerek gevşek: konuda "yemek" geçsin ve mailde büyük bir resim olsun.
    Resmin gerçekten liste olup olmadığına OCR adımı karar verir.
    """
    if "yemek" not in decode(msg.get("Subject")).replace("İ", "i").lower():
        return None
    best = None
    for part in msg.walk():
        if part.get_content_maintype() != "image":
            continue
        data = part.get_payload(decode=True) or b""
        if len(data) >= MENU_IMAGE_MIN_BYTES and (best is None or len(data) > len(best[0])):
            best = (data, part.get_content_subtype().replace("jpeg", "jpg"))
    return best


def save_menu_image(msg, out_dir):
    """Mail yemek listesi adayıysa resmini out_dir içine kaydeder ve yolunu döndürür."""
    found = menu_image(msg)
    if not found or not out_dir:
        return None
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, f"menu.{found[1]}")
    with open(path, "wb") as f:
        f.write(found[0])
    print("Yemek listesi adayı bir resim kaydedildi.")
    return path


MENU_MAIL_KEY = "menu_mail"   # yedek aramada en son okunmaya gönderilen yemek listesi mailinin kimliği


def menu_ran_out(menu, today):
    """Menüde bugün ve sonrası kalmadı mı? (yeni ay geldi ama listesi işlenmedi)"""
    return not any(day >= today.isoformat() for day in (menu.get("days") or {}))


def fetch_latest_menu(mailbox, state, out_dir, force=False):
    """Gelen kutusundaki son yemek listesi mailinin resmini out_dir'e kaydeder ve yolunu döndürür.

    force olmadan aynı mail ikinci kez okunmaz: yeni ayın listesi henüz gelmediyse her tur eski listeyi okumasın.
    """
    msg = mailbox.latest_with("yemek", lambda m: menu_image(m) is not None)
    if msg is None:
        print("Gelen kutusunda resimli bir yemek listesi maili bulunamadı.")
        return None
    key = mail_key(msg)
    if not force and state.data.get(MENU_MAIL_KEY) == key:
        return None
    state.data[MENU_MAIL_KEY] = key
    return save_menu_image(msg, out_dir)


class Mailbox:
    """Gelen kutusuna salt okunur IMAP erişimi."""

    def __init__(self, host, user, password):
        self.conn = imaplib.IMAP4_SSL(host, 993, timeout=30)
        # Zimbra kurulumuna göre kullanıcı adı tam adres ya da @ öncesi olabilir.
        candidates = [user] + ([user.split("@")[0]] if "@" in user else [])
        last_error = None
        for candidate in candidates:
            try:
                self.conn.login(candidate, password)
                break
            except imaplib.IMAP4.error as e:
                last_error = e
        else:
            raise SystemExit(f"Mail girişi başarısız (IMAP açık mı, şifre doğru mu?): {last_error}")
        typ, _ = self.conn.select("INBOX", readonly=True)
        if typ != "OK":
            raise SystemExit("Gelen kutusu açılamadı.")
        typ, data = self.conn.response("UIDVALIDITY")
        self.uidvalidity = int(data[0]) if data and data[0] else 0

    def uids_after(self, last_uid):
        typ, data = self.conn.uid("SEARCH", None, f"UID {last_uid + 1}:*")
        uids = [int(u) for u in (data[0] or b"").split()] if typ == "OK" else []
        return sorted(u for u in uids if u > last_uid)  # "n:*" en az bir sonuç döndürür, süz

    def all_uids(self):
        typ, data = self.conn.uid("SEARCH", None, "ALL")
        if typ != "OK":   # boş liste sanılırsa numaraların geriye gittiği düşünülür
            raise RuntimeError("gelen kutusu listelenemedi")
        return sorted(int(u) for u in (data[0] or b"").split())

    def uids_since(self, days):
        """Son days gün içinde (bugün dahil) gelen maillerin numaraları."""
        day = (datetime.now(LOCAL_TZ) - timedelta(days=days)).date()
        typ, data = self.conn.uid("SEARCH", None, "SINCE", f"{day.day}-{MONTHS[day.month - 1]}-{day.year}")
        if typ != "OK":
            raise RuntimeError("gelen kutusunda arama yapılamadı")
        return sorted(int(u) for u in (data[0] or b"").split())

    def keys(self, uids):
        """Maillerin kimlikleri (mail_key), yalnızca başlıkları okunarak: numara -> kimlik."""
        if not uids:
            return {}
        typ, data = self.conn.uid("FETCH", ",".join(map(str, uids)), "(BODY.PEEK[HEADER.FIELDS (MESSAGE-ID DATE FROM SUBJECT)])")
        if typ != "OK":
            raise RuntimeError("mail başlıkları okunamadı")
        out = {}
        items = list(data or [])
        for i, part in enumerate(items):
            if isinstance(part, tuple):
                # Sunucuya göre "UID n" başlıklardan önce ya da sonra (bir sonraki parçada) gelir
                after = items[i + 1] if i + 1 < len(items) and isinstance(items[i + 1], bytes) else b""
                m = re.search(rb"UID (\d+)", part[0]) or re.search(rb"UID (\d+)", after)
                if m:
                    out[int(m.group(1))] = mail_key(email.message_from_bytes(part[1], policy=email.policy.default))
        return out

    def max_uid(self):
        return max(self.all_uids(), default=0)

    def fetch(self, uid):
        """Maili okunmuş işaretlemeden getirir. Çok büyükse sadece başlıkları alır."""
        typ, data = self.conn.uid("FETCH", str(uid), "(RFC822.SIZE)")
        m = re.search(rb"RFC822\.SIZE (\d+)", data[0] if isinstance(data[0], bytes) else b"") if typ == "OK" and data else None
        what = "(BODY.PEEK[])" if m and int(m.group(1)) <= MAX_FETCH_BYTES else "(BODY.PEEK[HEADER])"
        typ, data = self.conn.uid("FETCH", str(uid), what)
        raw = next((part[1] for part in data or [] if isinstance(part, tuple)), None)
        return email.message_from_bytes(raw, policy=email.policy.default) if raw else None

    def latest_with(self, keyword, predicate, limit=10):
        """Konusunda keyword geçen son maillerden predicate'i sağlayan en yenisini döndürür."""
        typ, data = self.conn.uid("SEARCH", None, "SUBJECT", f'"{keyword}"')
        uids = [int(u) for u in (data[0] or b"").split()] if typ == "OK" else []
        for uid in sorted(uids, reverse=True)[:limit]:
            msg = self.fetch(uid)
            if msg is not None and predicate(msg):
                return msg
        return None

    def close(self):
        try:
            self.conn.logout()
        except Exception:
            pass


def mail_record(uid, msg):
    return recent_mail.record(uid, msg, decode, body_text, attachment_names)


def mail_key(msg):
    """Mailin numaradan bağımsız kimliği (Message-ID'nin kısa özeti). Mail kutusu taşınıp numaralar değişse de aynı kalır."""
    try:
        ident = str(msg.get("Message-ID") or "").strip()
        if not ident:
            ident = "|".join(str(msg.get(h) or "") for h in ("Date", "From", "Subject"))
    except Exception:   # Python'un ayrıştıramadığı başlık: ham hâli kullanılır
        ident = "|".join(f"{k}:{v}" for k, v in msg.raw_items() if k.lower() in ("message-id", "date", "from", "subject"))
    return hashlib.sha256(ident.encode("utf-8", "replace")).hexdigest()[:16]


def remember(data, key):
    seen = [k for k in data.get("mail_seen", []) if k != key]
    data["mail_seen"] = (seen + [key])[-SEEN_MAX:]


def latest_records(mailbox, count):
    """Gelen kutusundaki son mailleri botta saklanacak hâlleriyle döndürür."""
    out = []
    for uid in mailbox.all_uids()[-count:]:
        msg = mailbox.fetch(uid)
        if msg is not None:
            try:
                out.append(mail_record(uid, msg))
            except Exception as e:   # tek bozuk mail listeyi durdurmasın
                print(f"Bir mail okunamadı ({type(e).__name__})")
    return out


def run(mailbox, send, state, on_message=None, canvas_host="", store=None):
    """Yeni mailleri bildirir. on_message(msg): her yeni mail için ek iş (ör. yemek menüsü).

    Canvas ajanının zaten bildirdiği Canvas mailleri (duyuru, tartışma, ödev) atlanır.
    store verilirse görülen son mailler bota da aktarılır ("en son ne mail geldi?" sorusu için).
    Bildirilen maillerin kimlikleri (mail_key) saklanır: aynı mail iki kez gönderilmez.
    Panelde "ilgilenmiyorum" denen gönderen ya da konudaki mailler ne bildirilir ne bota aktarılır.
    """
    data = state.data
    mute = recent_mail.load_mute(store) if store is not None else (set(), set())
    first_run = "mail_last_uid" not in data or data.get("mail_uidvalidity") != mailbox.uidvalidity
    if first_run:
        # İlk bağlantıda eski mailleri bildirme, sadece nerede kaldığımızı kaydet.
        data[recent_mail.READY_FLAG] = False  # Önceki kutunun UID’leri yeni listeyle birleştirilemez.
        data["mail_uidvalidity"] = mailbox.uidvalidity
        data["mail_last_uid"] = mailbox.max_uid()
        data["mail_seen"] = list(mailbox.keys(mailbox.uids_since(RECOVER_DAYS)).values())[-SEEN_MAX:]
        send("📧 Okul mailin bağlandı. Bundan sonra gelen yeni mailleri buraya yazacağım.")
        share_with_bot(store, state, mailbox, [], mute)
        state.save()
        return 0

    top, last = mailbox.max_uid(), data["mail_last_uid"]
    print(f"Gelen kutusu: en büyük numara {top}, son bakılan {last}")   # yalnızca sayılar (repo herkese açık)
    recovering = last > top
    if "mail_seen" not in data and not recovering:
        # Kimlikler henüz tutulmuyordu: son günlerin bakılmış mailleri bildirilmiş sayılır (yeni gelenler değil)
        done = [u for u in mailbox.uids_since(RECOVER_DAYS) if u <= last]
        data["mail_seen"] = list(mailbox.keys(done).values())[-SEEN_MAX:]
    seen = set(data.get("mail_seen", []))

    if recovering:
        # Numaralar geriye gitti: mail kutusu taşınmış ya da yeniden kurulmuş, yeni mailler eski son numaradan küçük
        # numaralarla geliyor. Dün ve bugün gelenlerden bildirilmemiş olanlar gönderilir, sonra yeni numaralarla
        # devam edilir. Son bakılan numara ancak hepsi gittikten sonra değişir: yarıda kalırsa bir sonraki tur yeniden dener.
        recent = mailbox.uids_since(RECOVER_DAYS)
        keys = mailbox.keys(recent)
        uids = [u for u in recent if keys.get(u) not in seen]
        data[recent_mail.READY_FLAG] = False   # botun son mailler listesi yeni numaralarla baştan kurulsun
        print(f"Numaralar geriye gitti; son günlerden {len(uids)} bildirilmemiş mail var")
    else:
        uids = mailbox.uids_after(last)
    skipped = max(len(uids) - MAX_PER_RUN, 0)
    sent = duplicates = muted = 0
    records = []
    try:
        if recovering and uids:
            send(f"📧 Okul mail kutun taşınmış ya da yeniden düzenlenmiş görünüyor; dün ve bugün gelip sana ulaşmayan "
                 f"{len(uids)} mail var{f', en yeni {MAX_PER_RUN} tanesini' if skipped else ''} gönderiyorum.")
        elif skipped:
            send(f"📧 {len(uids)} yeni mail var; en yeni {MAX_PER_RUN} tanesini gösteriyorum.")
            data["mail_last_uid"] = uids[skipped - 1]
        for uid in uids[skipped:]:
            msg = mailbox.fetch(uid)
            if msg is None:
                # Son başarılı UID korunur. Sonraki SEARCH silinen maili zaten listelemez.
                raise RuntimeError("Mail okunamadı, sonraki kontrolde yeniden denenecek.")
            key = mail_key(msg)
            # Bozuk mail arkadakileri bekletmesin. Üçü ayrı: metni kurulamayan mailin susturması ve kopya ayrımı kaybolmaz.
            rec = guarded(lambda: mail_record(uid, msg), None)
            copy = guarded(lambda: canvas_duplicate(msg, canvas_host), False)
            silenced = rec is not None and recent_mail.is_muted(rec, mute)
            if rec is not None and not silenced:
                records.append(rec)   # Canvas kopyaları da bota aktarılır
            if key in seen:
                pass   # bu turda ya da daha önce bildirildi
            elif silenced:
                muted += 1   # panelde "ilgilenmiyorum" denmişti: bildirilmez, görüldü sayılır
                remember(data, key)
            elif copy:
                duplicates += 1
                remember(data, key)
            else:
                send(guarded(lambda: notification(msg), UNREADABLE))
                sent += 1
                remember(data, key)
                if on_message:
                    try:
                        on_message(msg)
                    except Exception as e:  # ek iş bozulsa da bildirimler sürsün
                        print(f"Ek işlem hatası: {type(e).__name__}")
            seen.add(key)
            if not recovering:
                data["mail_last_uid"] = uid
        if recovering:
            data["mail_last_uid"] = top
    finally:
        share_with_bot(store, state, mailbox, records, mute)
        state.save()
        if duplicates:
            print(f"{duplicates} Canvas maili atlandı (Canvas bildirimi olarak zaten gidiyor)")
        if muted:
            print(f"{muted} mail atlandı (panelde ilgilenmiyorum denmişti)")   # yalnızca sayı: gönderen ve konu kayda düşmez
    return sent


def share_with_bot(store, state, mailbox, records, mute=(set(), set())):
    """Son mailleri bota aktarır. Aktarım bozulsa da bildirimler etkilenmez; bir sonraki turda yeniden denenir."""
    if store is None:
        return
    try:
        if recent_mail.sync(store, state, records, lambda count: latest_records(mailbox, count), mute):
            print("Son mailler bota aktarıldı")
    except Exception as e:  # hesap kimliği ya da adres kayda düşmesin: yalnızca hatanın türü
        state.data[recent_mail.READY_FLAG] = False   # bu turun mailleri eksik kalmasın: sonraki turda liste baştan kurulur
        print(f"Son mailler bota aktarılamadı ({type(e).__name__}{' ' + str(e.code) if hasattr(e, 'code') else ''})")


def main():
    user, password = os.environ.get("ZIMBRA_EMAIL"), os.environ.get("ZIMBRA_PASSWORD")
    if not user or not password:
        print("ZIMBRA_EMAIL / ZIMBRA_PASSWORD girilmemiş, mail ajanı atlandı.")
        return
    if skip_for_quiet_hours():
        print("Sessiz saatler: mail kontrolü sabaha bırakıldı")
        return
    mailbox = Mailbox(os.environ.get("ZIMBRA_IMAP_HOST") or DEFAULT_HOST, user, password)
    menu_dir = os.environ.get("MENU_IMAGE_DIR")
    try:
        canvas_host = urlparse(os.environ.get("CANVAS_BASE_URL") or "").hostname or ""
        store = recent_mail.BotStore(os.environ["CLOUDFLARE_API_TOKEN"])
        state = State.for_agent("mail", store)
        sent = run(mailbox, panel_inbox.sender(store, "mail"), state,
                   on_message=lambda m: save_menu_image(m, menu_dir),
                   canvas_host=canvas_host, store=store)
        # Elle tetiklenince ya da menüde bugünden sonrası kalmadıysa (yeni ayın listesi maille gelip işlenmedi)
        # gelen kutusundaki son yemek listesi okunur. Kendiliğinden olan arama saatte bir yapılır.
        reimport = os.environ.get("MENU_REIMPORT") == "true"
        now = datetime.now(LOCAL_TZ)
        if menu_dir and (reimport or (now.minute < 10 and menu_ran_out(menu_mod.load(), now.date()))):
            fetch_latest_menu(mailbox, state, menu_dir, force=reimport)
            state.save()
    finally:
        mailbox.close()
    print(f"{sent} mail bildirildi")


if __name__ == "__main__":
    main()
