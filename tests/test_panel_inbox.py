"""Canvas bildirimlerinin panele kuyruğu. Çalıştırma: python -m unittest discover tests"""
import io
import json
import os
import unittest
from contextlib import redirect_stdout
from unittest import mock

from jarvis import panel_inbox, recent_mail
from jarvis.agents import canvas_notifier, mail_notifier, morning_summary, evening_preview


class FakeStore:
    def __init__(self, value=None, fail=False):
        self.value, self.fail, self.ttl = value, fail, None

    def get(self, key):
        if self.fail:
            raise OSError("ağ yok")
        return self.value if key.startswith(panel_inbox.KEY + ":") else None

    def put(self, key, text, ttl=None):
        self.key = key
        assert key.startswith(panel_inbox.KEY + ":")
        self.value, self.ttl = text, ttl


class PanelInboxTest(unittest.TestCase):
    def test_key_matches_worker(self):
        path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "worker", "src", "logic.js")
        with open(path, encoding="utf-8") as f:
            self.assertIn(f'export const INBOX_KEY = "{panel_inbox.KEY}";', f.read())

    def test_independent_queues_monotonic(self):
        store = FakeStore()
        send = panel_inbox.sender(store, "canvas")
        with mock.patch("time.time", side_effect=[1, 1, 0.5]), mock.patch("time.sleep"):
            for message in ["Ödev", "Not", "Duyuru"]:
                send(message)
        self.assertEqual(store.key, "panel:inbox:canvas")
        self.assertEqual(store.ttl, panel_inbox.TTL)
        self.assertEqual([m["at"] for m in json.loads(store.value)], [1000, 1001, 1002])

    def test_broken_queue_starts_over(self):
        for broken in ["{bozuk", '{"a": 1}', '[1, {"t": "x"}]']:
            store = FakeStore(broken)
            panel_inbox.sender(store, "mail")("yeni")
            self.assertEqual([x["t"] for x in json.loads(store.value)], ["yeni"])

    def test_delivery_error_is_not_success(self):
        with self.assertRaises(OSError):
            panel_inbox.sender(FakeStore(fail=True),"mail")("bildirim")
        with self.assertRaises(RuntimeError):
            panel_inbox.sender(None,"mail")

    def test_daily_agents_only_use_jarvis(self):
        for module, source in [(morning_summary, "morning"), (evening_preview, "evening")]:
            store = FakeStore()
            env = {"CANVAS_BASE_URL": "https://c", "CANVAS_TOKEN": "t", "CLOUDFLARE_API_TOKEN": "cf"}
            with mock.patch.dict(os.environ, env, clear=True), mock.patch.object(module,"BotStore",return_value=store), \
                    mock.patch.object(module,"run",lambda canvas,send,store: send("özet")), redirect_stdout(io.StringIO()):
                module.main()
            self.assertEqual(store.key, "panel:inbox:" + source)
            self.assertEqual(json.loads(store.value)[0]["t"], "özet")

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
            self.assertIsNone(send_file)
            send("📎 Canvas bağlantısı")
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
        self.assertEqual(sent, [])
        self.assertEqual([i["t"] for i in json.loads(store.value)], ["📊 Not girildi", "📎 Canvas bağlantısı"])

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
                mock.patch.object(canvas_notifier.telegram, "send", sent.append), \
                redirect_stdout(io.StringIO()):
            mail_notifier.main()
        self.assertEqual(sent, [])
        self.assertEqual([i["t"] for i in json.loads(store.value)], ["📧 <b>Yeni mail</b>"])

    def test_without_cloudflare_token_fails_closed(self):
        env = {k: v for k, v in os.environ.items() if k != "CLOUDFLARE_API_TOKEN"}
        with mock.patch.dict(os.environ, {**env, "CANVAS_BASE_URL": "https://c", "CANVAS_TOKEN": "t"}, clear=True), \
                mock.patch.object(canvas_notifier, "skip_for_quiet_hours", return_value=False), \
                mock.patch.object(canvas_notifier, "run", lambda c, send, s, send_file=None: send("x") or 1), \
                mock.patch.object(canvas_notifier, "State"), \
                mock.patch.object(canvas_notifier, "BotStore") as store, \
                mock.patch.object(canvas_notifier.telegram, "send", lambda t: None), \
                redirect_stdout(io.StringIO()):
            with self.assertRaises(KeyError):
                canvas_notifier.main()
        store.assert_not_called()


if __name__ == "__main__":
    unittest.main()
