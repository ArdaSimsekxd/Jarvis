"""Bildirim geçmişini gerçek hesaplara bağlanmadan geri yükleme denemeleri."""
import io
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import Mock, patch

from jarvis import state
from tests.test_canvas_notifier import FakeCanvas, NOW, cn
from tests.test_mail_notifier import FakeMailbox, make, mn


class BackupTest(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(state, "STATE_DIR", directory))
        self.enterContext(patch.dict(os.environ, GITHUB_REF="refs/heads/main", GITHUB_REPOSITORY_ID="123"))
        self.values = {}
        self.store = Mock()
        self.store.get.side_effect = self.values.get
        self.store.put.side_effect = self.values.__setitem__

    def load(self, name="canvas"):
        return state.State.for_agent(name, self.store)

    def test_canvas_cache_loss_only_notifies_new_events(self):
        canvas, sent = FakeCanvas(), []
        first = self.load()
        cn.run(canvas, sent.append, first, NOW)
        Path(first.path).unlink()
        canvas.stream.append(dict(canvas.stream[0], id=999, title="Yeni duyuru"))
        sent.clear()
        cn.run(canvas, sent.append, self.load(), NOW)
        self.assertEqual(len(sent), 1)
        self.assertIn("Yeni duyuru", sent[0])

    def test_mail_cache_loss_preserves_cursor_and_deduplication(self):
        old = make("a@example.org", "Eski")
        box = FakeMailbox({1: old})
        first = self.load("mail")
        mn.run(box, lambda _: None, first)
        Path(first.path).unlink()
        box.mails.update({2: old, 3: make("a@example.org", "Yeni")})
        sent = []
        mn.run(box, sent.append, self.load("mail"))
        self.assertEqual(len(sent), 1)
        self.assertIn("Yeni", sent[0])
        self.assertTrue(self.load().is_new)

    def test_legacy_cache_seeds_once_and_newer_backup_wins(self):
        old = Path(state.STATE_DIR, "canvas.json")
        old.write_text('{"seen":["old"], "assignments":{}}')
        self.load().save()
        self.load().save()
        self.store.put.assert_called_once()
        stale = old.read_bytes()
        s = self.load()
        s.mark("new")
        s.save()
        old.write_bytes(stale)
        self.assertTrue(self.load().seen("new"))
        self.assertTrue(state.State("canvas").seen("new"))

    def test_failed_write_retried_without_rolling_back(self):
        s = self.load()
        s.save()
        self.store.put.side_effect = OSError("özel içerik")
        s.mark("new")
        with redirect_stdout(io.StringIO()) as log:
            s.save()
        self.assertNotIn("özel içerik", log.getvalue())
        self.store.put.side_effect = self.values.__setitem__
        self.load().save()
        Path(s.path).unlink()
        self.assertTrue(self.load().seen("new"))

    def test_read_outage_needs_valid_local_copy(self):
        self.store.get.side_effect = OSError("özel içerik")
        with self.assertRaisesRegex(RuntimeError, "hafıza"):
            self.load()
        state.State("canvas").save()
        s = self.load()
        s.mark("local")
        s.save()
        self.store.put.assert_not_called()
        self.assertTrue(state.State("canvas").seen("local"))

    def test_corrupt_cache_restored_but_no_silent_reset_if_both_bad(self):
        s = self.load()
        s.mark("a")
        s.save()
        path = Path(s.path)
        path.write_text("{")
        self.assertTrue(self.load().seen("a"))
        path.write_text("{")
        self.store.get.side_effect = lambda _: "{}"
        with self.assertRaises(RuntimeError):
            self.load()

    def test_no_remote_access_from_other_branches_or_without_token(self):
        with patch.dict(os.environ, GITHUB_REF="refs/heads/test"):
            self.load().save()
        state.State.for_agent("canvas", None).save()
        self.store.get.assert_not_called()
        self.store.put.assert_not_called()

    def test_absent_namespace_is_not_a_first_run(self):
        from urllib.error import HTTPError
        from jarvis.recent_mail import BotStore
        store = BotStore("test")
        with patch.object(store, "_locate", side_effect=HTTPError("", 404, "missing", {}, None)):
            with self.assertRaises(RuntimeError):
                state.State.for_agent("canvas", store)

    def test_bad_remote_repaired_and_no_mail_content_in_snapshot(self):
        box = FakeMailbox({1: make("test@example.org", "Özel konu", "Özel gövde")})
        first = self.load("mail")
        mn.run(box, lambda _: None, first)
        key, raw = next(iter(self.values.items()))
        for private in ("test@example.org", "Özel konu", "Özel gövde"):
            self.assertNotIn(private, raw)
        self.values[key] = "{"
        self.load("mail").save()
        self.assertEqual(self.values[key], raw)

    def test_missing_cache_and_backup_is_a_real_first_run(self):
        s = self.load()
        self.assertTrue(s.is_new)
        self.assertFalse(self.values)
        s.save()
        self.assertFalse(self.load().is_new)
