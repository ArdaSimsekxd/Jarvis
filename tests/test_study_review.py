import json
import unittest
from datetime import datetime, timedelta
from unittest.mock import Mock, patch

from jarvis.agents import morning_summary, evening_preview
from jarvis.agents.canvas_notifier import LOCAL_TZ

NOW = datetime(2026, 12, 31, 8, tzinfo=LOCAL_TZ)


def assignment(num, day):
    return {"id": num, "name": f"Lab <{num}>", "due_at": (NOW + timedelta(days=day, hours=10)).isoformat()}


class ReviewTest(unittest.TestCase):
    def setUp(self):
        self.items = [assignment(i, i) for i in range(1, 5)]
        self.canvas = Mock()
        self.canvas.get.side_effect = lambda path, params: (
            [{"id": 7, "course_code": "ABC"}] if path == "courses" else
            self.items if path.endswith("assignments") else [])
        self.data = {}
        self.store = Mock(get=Mock(side_effect=self.data.get))
        self.store.put.side_effect = lambda k, v, ttl: self.data.update({k: v})
        self.sent = []

    def morning(self, now):
        self.data["fit:state"] = json.dumps({"site": {"at": now.timestamp() * 1000, "list": []}})
        self.store.keys.return_value = []
        with patch("jarvis.schedule.load", return_value={0: []}):
            morning_summary.run(self.canvas, self.sent.append, now, self.store)

    def evening(self):
        evening_preview.run(self.canvas, self.sent.append, NOW + timedelta(hours=13), self.store)

    def test_pause_keeps_deadlines_and_skips_advice_until_midnight(self):
        self.data["guide:muted"] = "2026-12-31"
        self.morning(NOW)
        self.assertNotIn("study:plan:2026-12-31", self.data)
        self.assertIn("Lab &lt;1&gt;", self.sent[0])
        self.data["study:plan:2026-12-31"] = '["7:1"]'
        self.evening()
        self.assertIn("Yarın teslim", self.sent[-1])
        self.assertNotIn("/calisma", self.sent[-1])
        self.morning(NOW + timedelta(days=1))
        self.assertIn("study:plan:2027-01-01", self.data)

    def test_week_retention(self):
        self.morning(NOW)
        self.evening()
        self.assertEqual([call.kwargs["ttl"] for call in self.store.put.call_args_list], [8 * 86400] * 2)

    def test_evening_skips_submitted_and_unplanned(self):
        self.morning(NOW)
        self.assertEqual(json.loads(self.data["study:plan:2026-12-31"]), ["7:1", "7:2", "7:3"])
        self.items[0]["submission"] = {"workflow_state": "submitted"}
        self.evening()
        self.assertEqual(len(self.sent), 2)
        self.assertIn("1. ABC Lab &lt;2&gt;", self.sent[-1])
        self.assertEqual(json.loads(self.data["study:review:2026-12-31"]), ["7:2", "7:3"])

    def test_carry_respects_today_and_keeps_canvas_deadline(self):
        self.data["study:answer:2026-12-31"] = json.dumps({"done": ["7:2"], "left": ["7:3"]})
        self.items.append(assignment(5, 2))
        self.morning(NOW + timedelta(days=1))
        plan = json.loads(self.data["study:plan:2027-01-01"])
        self.assertEqual(plan, ["7:1", "7:3", "7:5"])
        self.assertIn("Dünden · ABC Lab &lt;3&gt;", self.sent[0])
        self.assertIn("Lab &lt;2&gt;", self.sent[0])

    def test_unavailable_store_keeps_original_summary(self):
        self.store.get.side_effect = OSError()
        self.evening()
        self.assertIn("Yarın teslim", self.sent[0])
        self.assertNotIn("/calisma", self.sent[0])

    def test_no_slot_no_followup(self):
        self.morning(NOW.replace(hour=22))
        self.evening()
        self.assertNotIn("study:plan:2026-12-31", self.data)
        self.assertNotIn("/calisma", self.sent[-1])
