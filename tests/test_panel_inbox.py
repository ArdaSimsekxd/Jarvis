"""Canvas bildirimlerinin panele kuyruğu. Çalıştırma: python -m unittest discover tests"""
import io
import json
import os
import unittest
from contextlib import redirect_stdout
from unittest import mock

from jarvis import panel_inbox, recent_mail
from jarvis.agents import canvas_notifier, mail_notifier


class FakeStore:
    def __init__(self, value=None, fail=False):
        self.value, self.fail, self.ttl = value, fail, None

    def get(self, key):
        if self.fail:
            raise OSError("ağ yok")
        return self.value if key == panel_inbox.KEY else None

    def put(self, key, text, ttl=None):
        assert key == panel_inbox.KEY
        self.value, self.ttl = text, ttl


class PanelInboxTest(unittest.TestCase):
    def test_key_matches_worker(self):
        path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "worker", "src", "logic.js")
        with open(path, encoding="utf-8") as f:
            self.assertIn(f'export const INBOX_KEY = "{panel_inbox.KEY}";', f.read())

    def test_messages_queue_with_growing_stamps_and_expire(self):
        store = FakeStore()
        panel_inbox.add(store, ["📝 Yeni ödev", "📊 Not girildi"], 1000)
        self.assertEqual(json.loads(store.value), [{"at": 1000, "t": "📝 Yeni ödev"}, {"at": 1001, "t": "📊 Not girildi"}])
        self.assertEqual(store.ttl, panel_inbox.TTL)
        # Saat geri gitse de yeni mesajın damgası öncekilerden büyük olur (bot onu yeni sayar)
        panel_inbox.add(store, ["📢 Duyuru"], 500)
        self.assertEqual(json.loads(store.value)[-1], {"at": 1002, "t": "📢 Duyuru"})
        panel_inbox.add(store, [f"m{i}" for i in range(30)], 5000)
        items = json.loads(store.value)
        self.assertEqual(len(items), panel_inbox.LIMIT)
        self.assertEqual(items[-1], {"at": 5029, "t": "m29"})

    def test_broken_queue_starts_over(self):
        for broken in ["{bozuk", '{"a": 1}', '[1, {"t": "x"}]']:
            store = FakeStore(broken)
            panel_inbox.add(store, ["yeni"], 7)
            self.assertEqual(json.loads(store.value), [{"at": 7, "t": "yeni"}], broken)

    def test_relay_never_breaks_notifications(self):
        out = io.StringIO()
        with redirect_stdout(out):
            panel_inbox.relay(FakeStore(fail=True), ["📊 Not girildi: Midterm"])
            panel_inbox.relay(None, ["x"])
            panel_inbox.relay(FakeStore(), [])
        self.assertIn("aktarılamadı (OSError)", out.getvalue())
        self.assertNotIn("Midterm", out.getvalue(), "mesaj herkese açık kayda yazılmaz")

    def test_bot_store_sets_expiry(self):
        calls = []

        def urlopen(req, timeout=None):
            calls.append(req.full_url)
            url = req.full_url
            body = (b'{"result":[{"id":"ACC"}]}' if url.endswith("/accounts")
                    else b'{"result":[{"id":"N1","title":"jarvis"}]}' if "namespaces?" in url else b"")
            return mock.MagicMock(__enter__=lambda s: s, __exit__=lambda *a: False, read=lambda: body)

        with mock.patch("urllib.request.urlopen", urlopen):
            recent_mail.BotStore("tok").put("panel:inbox", "[]", ttl=3600)
        self.assertTrue(calls[-1].endswith("/values/panel%3Ainbox?expiration_ttl=3600"))

    def test_canvas_messages_reach_panel_even_if_run_fails(self):
        store = FakeStore()
        sent = []

        def run(canvas, send, state, send_file=None):
            send("📊 Not girildi")
            send_file("odev.pdf", b"x", "📎 Yeni dosya: odev.pdf")
            raise RuntimeError("Canvas düştü")

        env = {"CANVAS_BASE_URL": "https://c", "CANVAS_TOKEN": "t", "CLOUDFLARE_API_TOKEN": "cf"}
        with mock.patch.dict(os.environ, env), \
                mock.patch.object(canvas_notifier, "skip_for_quiet_hours", return_value=False), \
                mock.patch.object(canvas_notifier, "run", run), \
                mock.patch.object(canvas_notifier, "State"), \
                mock.patch.object(canvas_notifier, "BotStore", return_value=store), \
                mock.patch.object(canvas_notifier.telegram, "send", sent.append), \
                mock.patch.object(canvas_notifier.telegram, "send_document", lambda n, d, c="": sent.append(c)), \
                redirect_stdout(io.StringIO()):
            with self.assertRaises(RuntimeError):
                canvas_notifier.main()
        self.assertEqual(sent, ["📊 Not girildi", "📎 Yeni dosya: odev.pdf"])
        self.assertEqual([i["t"] for i in json.loads(store.value)], sent)

    def test_mail_messages_reach_panel_too(self):
        store, sent = FakeStore(), []

        def run(mailbox, send, state, **kw):
            send("📧 <b>Yeni mail</b>")
            return 1

        env = {"ZIMBRA_EMAIL": "a@b", "ZIMBRA_PASSWORD": "p", "CLOUDFLARE_API_TOKEN": "cf"}
        with mock.patch.dict(os.environ, env), \
                mock.patch.object(mail_notifier, "skip_for_quiet_hours", return_value=False), \
                mock.patch.object(mail_notifier, "Mailbox"), \
                mock.patch.object(mail_notifier, "run", run), \
                mock.patch.object(mail_notifier, "State"), \
                mock.patch.object(mail_notifier.recent_mail, "BotStore", return_value=store), \
                mock.patch.object(mail_notifier.telegram, "send", sent.append), \
                redirect_stdout(io.StringIO()):
            mail_notifier.main()
        self.assertEqual(sent, ["📧 <b>Yeni mail</b>"])
        self.assertEqual([i["t"] for i in json.loads(store.value)], sent)

    def test_without_cloudflare_token_only_telegram(self):
        env = {k: v for k, v in os.environ.items() if k != "CLOUDFLARE_API_TOKEN"}
        with mock.patch.dict(os.environ, {**env, "CANVAS_BASE_URL": "https://c", "CANVAS_TOKEN": "t"}, clear=True), \
                mock.patch.object(canvas_notifier, "skip_for_quiet_hours", return_value=False), \
                mock.patch.object(canvas_notifier, "run", lambda c, send, s, send_file=None: send("x") or 1), \
                mock.patch.object(canvas_notifier, "State"), \
                mock.patch.object(canvas_notifier, "BotStore") as store, \
                mock.patch.object(canvas_notifier.telegram, "send", lambda t: None), \
                redirect_stdout(io.StringIO()):
            canvas_notifier.main()
        store.assert_not_called()


if __name__ == "__main__":
    unittest.main()
