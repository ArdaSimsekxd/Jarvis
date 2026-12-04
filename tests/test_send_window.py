"""Sabah/akşam gönderim aralığı testi. Çalıştırma: python -m unittest discover tests"""
import io
import os
import re
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timezone

from jarvis import send_window as sw


def utc(*args):
    return datetime(*args, tzinfo=timezone.utc)


class SendWindowTest(unittest.TestCase):
    def test_late_fallbacks_seen_in_actions_are_refused(self):
        # GitHub'ın yedek zamanlayıcısının Kasım-Aralık 2026'da gerçekten çalıştığı saatler (UTC)
        for when in [utc(2026, 11, 29, 23, 44), utc(2026, 11, 28, 1, 11), utc(2026, 12, 1, 8, 22),
                     utc(2026, 12, 2, 14, 55), utc(2026, 11, 24, 3, 52)]:
            self.assertFalse(sw.on_time("evening", when), when)
        self.assertFalse(sw.on_time("morning", utc(2026, 12, 1, 23, 18)))   # 02:18
        self.assertFalse(sw.on_time("morning", utc(2026, 12, 3, 4, 27)))    # 07:27, yarım saat erken

    def test_on_time_fallbacks_still_send(self):
        self.assertTrue(sw.on_time("evening", utc(2026, 12, 3, 19, 21)))    # 22:21
        self.assertTrue(sw.on_time("evening", utc(2026, 12, 4, 18, 0)))     # 21:00
        self.assertTrue(sw.on_time("evening", utc(2026, 12, 4, 20, 59)))    # 23:59
        self.assertTrue(sw.on_time("morning", utc(2026, 12, 4, 5, 38)))     # 08:38
        self.assertFalse(sw.on_time("morning", utc(2026, 12, 4, 9, 0)))     # 12:00: o günün özeti artık gitmez

    def test_output_for_github(self):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            sw.main(["evening"])
        self.assertRegex(out.getvalue(), r"^on_time=(true|false)\n$")   # GITHUB_OUTPUT'a yalnızca bu satır gider

    def test_same_hours_as_bot(self):
        # Bot da aynı aralıkta başlatır: worker/src/logic.js
        path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "worker", "src", "logic.js")
        with open(path, encoding="utf-8") as f:
            js = f.read()
        num = lambda name: int(re.search(rf"export const {name} = (\d+);", js).group(1))
        self.assertEqual(sw.WINDOWS["morning"], (num("MORNING_HOUR"), num("MORNING_UNTIL")))
        self.assertEqual(sw.WINDOWS["evening"], (num("EVENING_HOUR"), 24))


if __name__ == "__main__":
    unittest.main()
