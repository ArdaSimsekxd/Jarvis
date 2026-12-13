import json
import unittest
from datetime import datetime, timedelta
from unittest.mock import Mock

from jarvis.agents.canvas_notifier import LOCAL_TZ
from jarvis.agents.morning_summary import build
from jarvis.recent_mail import BotStore
from jarvis.study_plan import daily_plan


def at(hour, minute=0):
    return datetime(2026, 12, 14, hour, minute, tzinfo=LOCAL_TZ)


def ms(dt):
    return int(dt.timestamp() * 1000)


def store(bookings=(), reminders=(), updated=at(8)):
    site = {"at": ms(updated), "list": [{"startMs": ms(a), "endMs": ms(b)} for a, b in bookings]}
    return Mock(get=Mock(return_value=json.dumps({"site": site})),
                keys=Mock(return_value=[f"rem:{ms(t):015d}:id" for t in reminders]))


class StudyPlanTest(unittest.TestCase):
    def test_summary_orders_and_merges_busy_intervals(self):
        schedule = {0: [dict(start="08:00", end="09:30", code="ABC", room="", note="")]}
        kv = store([(at(9), at(10))], [at(10, 20)])
        tasks = [{"name": "Sonraki", "due_at": "2026-12-14T21:15:00Z"},
                 {"name": "A < B", "due_at": "2026-12-14T09:00:00Z"}]
        text = build({1: "MAT"}, {1: tasks}, [], at(8), schedule=schedule, store=kv)
        self.assertIn("10:25–11:10</b> · MAT A &lt; B", text)
        self.assertIn("12:05–12:50</b> · MAT Sonraki", text)
        kv.keys.assert_called_once_with("rem:")
        kv.get.assert_any_call("fit:state")
        kv.get.assert_any_call("study:answer:2026-12-13")

    def test_urgent_deadline_does_not_hide_next_task(self):
        tasks = [(at(8, 25), "A", "Quiz", "1:1"), (at(10), "B", "Lab", "2:1")]
        text = daily_plan(at(8), tasks, {1: []}, store())
        self.assertIn("Quiz için", text)
        self.assertIn("08:30–09:15</b> · B Lab", text)

    def test_exact_fit_and_cap(self):
        tasks = [(at(8, 50), "A", "Quiz", "1:1")] + [(at(17), "B", str(i), f"2:{i}") for i in range(4)]
        text = daily_plan(at(8), tasks, {1: []}, store())
        self.assertIn("08:05–08:50", text)
        self.assertEqual(text.count("–"), 3)

    def test_late_run_and_evening_cutoff(self):
        tasks = [(at(23), "A", "Quiz", "1:1")]
        for now, expected in [(at(11, 2).replace(second=1), "11:10–11:55"),
                              (at(21, 10), "21:15–22:00"), (at(21, 11), "45 dakika bulamadım")]:
            self.assertIn(expected, daily_plan(now, tasks, {1: []}, store(updated=now)))

    def test_incomplete_sources_only_show_priority(self):
        broken = store()
        broken.keys.side_effect = OSError("private")
        for kv, schedule in [(None, {1: []}), (store(), {}), (broken, {1: []}),
                             (store(updated=at(8) - timedelta(minutes=121)), {1: []}),
                             (store([(at(10), at(9))]), {1: []})]:
            text = daily_plan(at(8), [(at(12), "A", "Quiz", "1:1")], schedule, kv)
            self.assertIn("Önce A Quiz", text)
            self.assertNotIn("private", text)
            self.assertNotIn("–", text)

    def test_no_tasks_skips_kv(self):
        kv = store()
        self.assertNotIn("çalışma önerisi", build({}, {}, [], at(8), schedule={1: []}, store=kv))
        kv.get.assert_not_called()

    def test_reminder_pages(self):
        kv = BotStore("test")
        kv.base = "https://example.org/values/"
        kv._call = Mock(side_effect=[json.dumps({"success": True, "result": [{"name": name}],
                                                "result_info": {"cursor": cursor}})
                                    for name, cursor in [("rem:1:a", "+/"), ("rem:2:b", "")]])
        self.assertEqual(list(kv.keys("rem:")), ["rem:1:a", "rem:2:b"])
        kv._call.assert_called_with("GET", "https://example.org/keys?prefix=rem%3A&cursor=%2B%2F")
