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
                              (at(21, 10), "21:15–22:00"), (at(21, 11), "22:00'ye kadar 45 dakikalık boş yer bulamadım (teslim bugün 23:00).")]:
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

    def test_unverified_schedule_lists_up_to_three_by_priority(self):
        # Pazartesi 14.12: dünden kalan, iki bugünkü teslim, Cuma ve bir fazlası
        tasks = [(at(17, 30), "EE201", "Ön rapor", "1:2"), (datetime(2026, 12, 18, 23, 59, tzinfo=LOCAL_TZ), "EE201", "Lab <3>", "1:9"),
                 (at(8, 40), "MATH101", "Quiz 4", "1:1"), (datetime(2026, 12, 16, 12, 0, tzinfo=LOCAL_TZ), "FIZ", "Ödev", "3:1"),
                 (datetime(2026, 12, 20, 9, 0, tzinfo=LOCAL_TZ), "KIM", "Rapor", "4:1")]
        expected = "\n".join(["💡 <b>Bugünün çalışma önerisi</b>",
                              "Programın tamamını doğrulayamadığım için saat önermedim. Öncelik sırası:",
                              "• MATH101 Quiz 4 · bugün 08:40",
                              "• EE201 Ön rapor · bugün 17:30",
                              "• Dünden · KIM Rapor · Pazar 20.12 09:00"])
        broken = store()
        broken.get.side_effect = OSError("private")
        for kv in [store(updated=at(5)), broken]:   # 3 saat eski fitness kaydı, KV okuma hatası
            planned = []
            text = daily_plan(at(8), tasks, {0: []}, kv, planned, left={"4:1"})
            self.assertEqual(text, expected)
            self.assertNotIn("private", text)
            self.assertEqual(planned, [], "saatli blok yok, akşam listesine aday da yok")
        # Dünden kalan yokken: üçüncü sıra en yakın teslim, HTML kaçışlı
        self.assertTrue(daily_plan(at(8), tasks, {0: []}, broken).endswith("• FIZ Ödev · Çarşamba 16.12 12:00"))
        self.assertIn("Lab &lt;3&gt; · Cuma 18.12 23:59", daily_plan(at(8), tasks[:2], {0: []}, broken))
        # Tek ödevde eski satır, doğrulanmış programda saatli plan aynen
        self.assertEqual(daily_plan(at(8), tasks[:1], {0: []}, broken),
                         "💡 <b>Bugünün çalışma önerisi</b>\nÖnce EE201 Ön rapor üzerinde çalış. Programın tamamını doğrulayamadığım için saat önermedim.")
        self.assertEqual(daily_plan(at(8), tasks[2:4], {0: []}, store()),
                         "💡 <b>Bugünün çalışma önerisi</b>\n• MATH101 Quiz 4 için bugün teslimden önce 45 dakika bulamadım.\n"
                         "• <b>08:45–09:30</b> · FIZ Ödev")

    def test_no_slot_names_the_real_limit(self):
        # Gün 08:30–21:30 dersle dolu: bugünkü teslim kaçıyor, Cuma'daki yalnız bugüne sığmıyor
        full = {0: [dict(start="08:30", end="21:30", code="X", room="", note="")]}
        friday = datetime(2026, 12, 18, 23, 59, tzinfo=LOCAL_TZ)
        tasks = [(at(18), "MATH101", "Quiz 4", "1:1"), (friday, "EE201", "Lab <3>", "1:9")]
        planned = []
        self.assertEqual(daily_plan(at(8), tasks, full, store(), planned), "\n".join([
            "💡 <b>Bugünün çalışma önerisi</b>",
            "• MATH101 Quiz 4 için bugün teslimden önce 45 dakika bulamadım.",
            "• EE201 Lab &lt;3&gt; için bugün 22:00'ye kadar 45 dakikalık boş yer bulamadım (teslim Cuma 18.12 23:59).",
        ]))
        self.assertEqual(planned, [])
        # Teslim tam 22:00'de: sınır teslimin kendisi, eski mesaj
        self.assertIn("• A Quiz için bugün teslimden önce 45 dakika bulamadım.",
                      daily_plan(at(21, 30), [(at(22), "A", "Quiz", "1:1")], {0: []}, store(updated=at(21, 30))))
        # Yer varsa ileriki teslim de eskisi gibi bloklanır
        planned = []
        self.assertEqual(daily_plan(at(8), tasks[1:], {0: []}, store(), planned),
                         "💡 <b>Bugünün çalışma önerisi</b>\n• <b>08:05–08:50</b> · EE201 Lab &lt;3&gt;")
        self.assertEqual(planned, ["1:9"])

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
