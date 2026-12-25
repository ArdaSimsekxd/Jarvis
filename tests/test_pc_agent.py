import subprocess
import base64
import importlib.util
import json
import os
import tempfile
import time
import unittest
from unittest import mock
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("jarvis_pc", Path(__file__).resolve().parent.parent / "pc" / "jarvis_pc.py")
pc = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(pc)


class PairingTest(unittest.TestCase):
    def test_split_pairing(self):
        self.assertEqual(pc.split_pairing("https://jarvis.abc.workers.dev#K7P2-9QXA"), ("https://jarvis.abc.workers.dev", "K7P2-9QXA"))
        self.assertEqual(pc.split_pairing("  https://jarvis.abc.workers.dev/#K7P29QXA \n"), ("https://jarvis.abc.workers.dev", "K7P29QXA"))
        self.assertEqual(pc.split_pairing("http://jarvis.abc.workers.dev#K7P2-9QXA"), (None, None), "yalnızca https")
        self.assertEqual(pc.split_pairing("rastgele yazı"), (None, None))

    def test_bot_fills_and_setup_strips_the_code(self):
        source = Path(pc.__file__).read_text(encoding="utf-8")
        self.assertRegex(source, r'(?m)^PAIRING = ""$', "bot bu satırı doldurur (worker/src/pc.js injectPairing)")
        filled = source.replace('PAIRING = ""', 'PAIRING = "https://x.workers.dev#ABCD-EFGH"', 1)
        self.assertEqual(pc.strip_pairing(filled), source)



class InstallTest(unittest.TestCase):
    def _installed(self, func, module):
        real_import = __import__

        def fake_import(name, *args, **kwargs):
            if name == module:
                raise ImportError(name)
            return real_import(name, *args, **kwargs)

        with mock.patch("builtins.__import__", fake_import), \
                mock.patch.object(pc.subprocess, "run", return_value=mock.Mock(returncode=1)) as run, \
                mock.patch("builtins.print"):
            func()
        return run.call_args.args[0][-1]

    def test_pip_kurulumlari_ana_surumle_sinirli(self):
        self.assertEqual(self._installed(pc.ensure_websockets, "websockets"), "websockets>=12,<16")
        self.assertEqual(self._installed(pc.ensure_camera, "cv2"), "opencv-python-headless>=4.8,<5")


class HelpersTest(unittest.TestCase):
    def test_user_agent_is_not_pythons_default(self):
        # Cloudflare "Python-urllib" tanıtımıyla gelen istekleri 403 ile engelliyor
        self.assertTrue(pc.USER_AGENT.startswith("JarvisPC/"))
        source = Path(pc.__file__).read_text(encoding="utf-8")
        self.assertEqual(source.count("urllib.request.Request("), source.count('"User-Agent": USER_AGENT'))

    def test_only_first_successful_connection_marks_agent_start(self):
        flags = []
        socket = mock.MagicMock()
        socket.__enter__.return_value.recv.side_effect = OSError("offline")

        def connect(url, **opts):
            flags.append(opts["additional_headers"]["X-Jarvis-Start"])
            if len(flags) == 1:
                raise OSError("offline")
            return socket

        kernel = mock.Mock()
        kernel.GetLastError.return_value = 0
        modules = {"websockets.sync.client": mock.Mock(connect=connect)}
        with (mock.patch.dict("sys.modules", modules),
              mock.patch("ctypes.windll", mock.Mock(kernel32=kernel), create=True),
              mock.patch.object(pc, "load_config", side_effect=[
                  {"server": "https://test", "token": token} for token in ["a", "a", "a", "b"]] + [None]),
              mock.patch.object(pc.threading, "Thread"),
              mock.patch.object(pc.time, "sleep"),
              mock.patch.object(pc, "log")):
            pc.run_agent()
        self.assertEqual(flags, ["1", "1", "0", "1"])

    def test_volume(self):
        self.assertEqual(pc.volume_presses("40"), [("ses_kis", 50), ("ses_ac", 20)])
        self.assertEqual(pc.volume_presses("0"), [("ses_kis", 50), ("ses_ac", 0)])
        self.assertEqual(pc.volume_presses("ac"), [("ses_ac", 5)])
        self.assertEqual(pc.volume_presses("kıs"), [("ses_kis", 5)])
        self.assertEqual(pc.volume_presses("+10"), [("ses_ac", 5)])
        self.assertEqual(pc.volume_presses("250"), [("ses_kis", 50), ("ses_ac", 50)])
        self.assertIsNone(pc.volume_presses("biraz"))

    def test_resolve_target(self):
        self.assertEqual(pc.resolve_target("Spotify'ı"), ("app", "spotify:"))
        self.assertEqual(pc.resolve_target("hesap makinesi"), ("app", "calc"))
        self.assertEqual(pc.resolve_target("Canvas"), ("url", "https://canvas.agu.edu.tr"))
        self.assertEqual(pc.resolve_target("https://Example.com/A?b=1"), ("url", "https://Example.com/A?b=1"))
        self.assertEqual(pc.resolve_target("youtube.com/watch"), ("url", "https://youtube.com/watch"))
        self.assertEqual(pc.resolve_target("oyun", {"Oyun": "C:\\Games\\oyun.exe"}), ("app", "C:\\Games\\oyun.exe"))
        self.assertEqual(pc.resolve_target("bilinmeyen şey"), (None, None))
        self.assertEqual(pc.resolve_target("calc & del *"), (None, None), "tanınmayan hiçbir şey çalıştırılmaz")

    def test_recent_files_and_list(self):
        with tempfile.TemporaryDirectory() as d:
            for i, name in enumerate(["eski.pdf", "yeni.docx", "~$gecici.docx", "kisayol.lnk"]):
                p = Path(d) / name
                p.write_bytes(b"x" * (i + 1) * 1500)
                os.utime(p, (time.time() - 100 + i * 10,) * 2)
            files = pc.recent_files([Path(d), Path(d) / "yok"])
            self.assertEqual([Path(f).name for f, _ in files], ["yeni.docx", "eski.pdf"])
            text = pc.format_files(files)
            self.assertIn("1. yeni.docx (2.9 KB)", text)
            self.assertIn("/pc dosya 1", text)
        self.assertIn("bulamadım", pc.format_files([]))

    def test_location_and_wifi(self):
        self.assertEqual(pc.parse_location("38.72;35.48;40\r\n"), (38.72, 35.48, 40))
        self.assertEqual(pc.parse_location("-33.9;151.2;1200.6"), (-33.9, 151.2, 1200))
        self.assertIsNone(pc.parse_location("yok"))
        self.assertIsNone(pc.parse_location("izin-yok"))
        self.assertIsNone(pc.parse_location("95;35;10"))
        netsh = ("    Name                   : Wi-Fi\n    SSID                   : Ev Agi 5G\n"
                 "    BSSID                  : aa:bb:cc:dd:ee:ff\n")
        self.assertEqual(pc.parse_ssid(netsh), "Ev Agi 5G")
        self.assertIsNone(pc.parse_ssid("There is no wireless interface on the system."))

    def test_find_files_by_similar_name(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "Okul" / "Devre").mkdir(parents=True)
            (root / "node_modules").mkdir()
            (root / ".gizli").mkdir()
            for rel in ["Okul/Devre/Devre_Raporu_v2.pdf", "Okul/devre-lab-foyu.pdf", "Fizik Ödevi 3.docx",
                        "Okul/DigitalDesignHW4.pdf", "node_modules/devre raporu.pdf", ".gizli/devre raporu.pdf", "~$Devre Raporu.docx"]:
                (root / rel).write_bytes(b"x")
            files = pc.walk_files([root])
            names = sorted(Path(f[0]).name for f in files)
            self.assertNotIn("~$Devre Raporu.docx", names)
            self.assertEqual(len([n for n in names if n == "devre raporu.pdf"]), 0, "gizli ve sistem klasörleri atlanır")
            found = pc.find_files("devre raporunu", files)
            self.assertEqual(Path(found[0][0]).name, "Devre_Raporu_v2.pdf")
            self.assertTrue(pc.clear_winner(found))
            self.assertEqual(Path(pc.find_files("fizik odevi", files)[0][0]).name, "Fizik Ödevi 3.docx")
            self.assertEqual(Path(pc.find_files("digital design hw 4", files)[0][0]).name, "DigitalDesignHW4.pdf")
            self.assertEqual(pc.find_files("muhasebe tablosu", files), [])

    def test_unclear_match_asks_which_one(self):
        found = [("a/Devre_Raporu.pdf", 10, 0.98), ("b/Elektronik Devreler Raporu.pdf", 10, 0.93)]
        self.assertFalse(pc.clear_winner(found))
        self.assertFalse(pc.clear_winner([("x.pdf", 1, 0.7)]))
        self.assertGreater(pc.name_score("derve rapor", "Devre_Raporu_v2.pdf"), 0.8, "yazım hatası tolere edilir")

    def test_presence_jobs(self):
        with mock.patch.object(pc, "idle_seconds", return_value=42):
            self.assertEqual(pc.do_job({"is": "bosta"}, {}), "42")
        with mock.patch.object(pc, "idle_seconds", return_value=None):
            self.assertEqual(pc.do_job({"is": "bosta"}, {}), "")
        shown = []
        with mock.patch.object(pc, "toast", side_effect=lambda t, b: shown.append((t, b)) or True):
            self.assertEqual(pc.do_job({"is": "bildir", "arg": json.dumps({"title": "⏰ İlaç", "body": "Saat 14:00\n  ilaç"})}, {}), "ok")
            self.assertEqual(pc.do_job({"is": "bildir", "arg": "bozuk"}, {}), "gosterilemedi")
            self.assertEqual(pc.do_job({"is": "bildir", "arg": '{"title": "x"}'}, {}), "gosterilemedi")
        self.assertEqual(shown, [("⏰ İlaç", "Saat 14:00 ilaç")])
        with mock.patch.object(pc, "toast", return_value=False):
            self.assertEqual(pc.do_job({"is": "bildir", "arg": '{"body": "x"}'}, {}), "gosterilemedi")
        self.assertEqual(pc.toast_parts('{"body": "' + "a" * 500 + '"}'), ("Jarvis", "a" * 300))
        # Metin PowerShell betiğine gömülmez, ortam değişkeniyle gider
        self.assertIn("$env:JARVIS_BODY", pc.TOAST_PS)
        self.assertNotIn("{body}", pc.TOAST_PS)

    def test_focus_watch_counts_without_names(self):
        w = pc.FocusWatch(until=1000 + 50 * 60, apps={"discord.exe"})
        self.assertIsNone(w.tick("Code.exe", 1000))
        self.assertEqual(w.tick("Discord.exe", 1010), 50, "ilk geçişte uyarı, kalan dakika")
        self.assertIsNone(w.tick("Discord.exe", 1020), "aynı uygulamada durmak yeni geçiş sayılmaz")
        self.assertIsNone(w.tick(None, 1030))
        self.assertIsNone(w.tick("discord.exe", 1040), "iki dakika içinde ikinci uyarı yok")
        self.assertEqual(w.tick("code.exe", 1200), None)
        self.assertEqual(w.tick("discord.exe", 1300), 46)
        self.assertEqual(w.count, 3)
        self.assertEqual(set(vars(w)), {"until", "apps", "count", "inside", "warned"}, "geçilen uygulamanın adı saklanmaz")

    def test_focus_jobs(self):
        with mock.patch.object(pc.threading, "Thread"):
            self.assertEqual(pc.do_job({"is": "odak", "arg": json.dumps({"dk": 50})}, {}), "ok")
            self.assertEqual(pc.focus.apps, pc.DISTRACT_APPS)
            pc.focus.count = 2
            self.assertEqual(pc.do_job({"is": "odak_bitir"}, {}), "2")
            self.assertEqual(pc.do_job({"is": "odak_bitir"}, {}), "", "açık oturum yok")
            self.assertEqual(pc.do_job({"is": "odak", "arg": json.dumps({"dk": 999})}, {}), "gecersiz")
            self.assertEqual(pc.do_job({"is": "odak", "arg": "bozuk"}, {}), "gecersiz")
            self.assertEqual(pc.do_job({"is": "odak", "arg": json.dumps({"dk": 25})}, {"odak_uygulamalar": ["Oyun.exe"]}), "ok")
            self.assertEqual(pc.focus.apps, {"oyun.exe"})
            pc.stop_focus()
        source = Path(pc.__file__).read_text(encoding="utf-8")
        # Kalıcı ya da yönetici izni isteyen müdahale yok
        for bad in ("hosts", "winreg", "netsh", "taskkill", "runas", "urlopen", "log("):
            self.assertNotIn(bad, source.split("def distract_set")[1].split("def toast")[0])

    def test_unknown_job(self):
        self.assertIn("bilmiyorum", pc.do_job({"is": "format_c"}, {}))
        self.assertIn("O numarada dosya yok", pc.do_job({"is": "dosya", "arg": "99"}, {}) if os.name == "nt" else "O numarada dosya yok")


class ScreenClipboardCleanTest(unittest.TestCase):
    """Parlaklık, pano ve geçici dosya temizliği (gerçek pano ve gerçek klasör kullanılmaz)."""

    def ps(self, out):
        self.calls = []

        def fake(script, timeout=30, **env):
            self.calls.append((script, env))
            return mock.Mock(stdout=out)
        return mock.patch.object(pc, "powershell", fake)

    def test_brightness(self):
        with self.ps("ok 40\n"):
            self.assertEqual(pc.do_job({"is": "parlaklik", "arg": "40"}, {}), "🔆 Parlaklık %40.")
            for bad in ("101", "40; calc", "", "²"):
                self.assertIn("anlamadım", pc.do_job({"is": "parlaklik", "arg": bad}, {}))
        self.assertEqual(self.calls, [(pc.BRIGHT_PS, {"JARVIS_DEGER": "40"})])
        with self.ps(""):
            self.assertIn("değiştiremedim", pc.brightness("ac"))

    def test_clipboard_text_never_enters_the_script(self):
        text = "'; Remove-Item C:\\ #\nçğş"
        with self.ps("ok\n"):
            self.assertIn("koydum", pc.do_job({"is": "pano", "arg": text}, {}))
        self.assertEqual(self.calls, [(pc.CLIP_SET_PS, {"JARVIS_METIN": text})])
        with self.ps(base64.b64encode("şifre değil".encode()).decode() + "\n"):
            self.assertEqual(pc.do_job({"is": "pano", "arg": ""}, {}), "📋 Panoda:\nşifre değil")
        with self.ps(""):
            self.assertIn("yazı yok", pc.clipboard(""))

    def test_clean_counts_first_and_keeps_new_files(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {"LOCALAPPDATA": d}):
            self.assertIn("bulamadım", pc.clean_temp(True))
            sub = Path(d) / "Temp" / "alt"
            sub.mkdir(parents=True)
            old = sub / "eski.tmp"
            old.write_text("12345")
            later = time.time() + (pc.TEMP_DAYS + 1) * 86400
            self.assertIn("eski geçici dosya yok", pc.clean_temp(True))
            self.assertTrue(old.exists(), "yeni dosya silinmez")
            with mock.patch.object(pc.time, "time", lambda: later):
                self.assertIn("1 eski geçici dosya var", pc.do_job({"is": "temizle", "arg": ""}, {}))
                self.assertTrue(old.exists(), "onaysız silinmez")
                self.assertIn("1 eski geçici dosyayı sildim", pc.do_job({"is": "temizle", "arg": "onayla"}, {}))
            self.assertFalse(old.exists())
            self.assertTrue(sub.exists())

    @unittest.skipUnless(os.name == "nt", "bağlantı klasörü Windows'a özgü")
    def test_clean_does_not_follow_junctions(self):
        with tempfile.TemporaryDirectory() as d:
            outside, root = Path(d) / "belgeler", Path(d) / "Temp"
            outside.mkdir()
            root.mkdir()
            (outside / "tez.docx").write_text("x")
            subprocess.run(["cmd", "/c", "mklink", "/J", str(root / "baglanti"), str(outside)], check=True, capture_output=True)
            files, done = pc.old_temp_files(root, time.time() + 30 * 86400, time.monotonic() + 5)
            os.rmdir(root / "baglanti")
        self.assertEqual((files, done), ([], True))


class HandTest(unittest.TestCase):
    """/el: ayrı jarvis-el projesine köprü (gerçek tarayıcı ve ağ yok)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        (root / ".venv" / "Scripts").mkdir(parents=True)
        (root / ".venv" / "Scripts" / "python.exe").touch()
        (root / "data").mkdir()
        (root / "data" / "el.db").touch()
        self.calls = []
        for name, value in {"EL_DIR": root, "log": lambda *_: None,
                            "send_news": lambda cfg, text: self.calls.append(("haber", text)),
                            "upload": lambda cfg, path, kind, caption="": self.calls.append(("foto", path, caption))}.items():
            p = mock.patch.object(pc, name, value)
            p.start()
            self.addCleanup(p.stop)

    def test_line_is_one_argument_of_a_fixed_program(self):
        done = mock.Mock(returncode=0, stdout='{"metin": "ş", "fotolar": []}'.encode())
        with mock.patch.object(pc.subprocess, "run", return_value=done) as run:
            self.assertEqual(pc.run_el("uzak", "ara x & calc.exe")["metin"], "ş")
        argv, kw = run.call_args[0][0], run.call_args[1]
        self.assertEqual(argv[1:], ["-m", "el", "uzak", "ara x & calc.exe"])
        self.assertTrue(argv[0].startswith(self.tmp.name))
        self.assertFalse(kw.get("shell"))

    def test_command_answers_now_and_sends_the_result_later(self):
        result = {"metin": "sonuç", "fotolar": [{"yol": "a.png", "not": "n"}]}
        with mock.patch.object(pc, "run_el", return_value=result), mock.patch.object(pc.threading, "Thread") as thread:
            self.assertIn("Bakıyorum", pc.do_job({"is": "el", "arg": "ara x"}, {}))
            self.assertIn("başka bir işte", pc.do_job({"is": "el", "arg": "ara y"}, {}), "aynı anda tek iş")
            thread.call_args[1]["target"](*thread.call_args[1]["args"])
        self.assertEqual(self.calls, [("haber", "sonuç"), ("foto", "a.png", "n")])
        self.assertFalse(pc.el_busy.locked())

    def test_failure_is_told_and_frees_the_hand(self):
        pc.el_busy.acquire()
        with mock.patch.object(pc, "run_el", side_effect=RuntimeError):
            pc.el_command({}, "ara x")
        self.assertIn("tamamlayamadım", self.calls[0][1])
        self.assertFalse(pc.el_busy.locked())

    def test_price_news_is_marked_delivered_only_after_jarvis_took_it(self):
        news = [{"id": 7, "metin": "🎯", "foto": "a.png"}]
        with mock.patch.object(pc, "run_el", side_effect=lambda *a: self.calls.append(a) or (news if a == ("tik",) else None)):
            pc.el_tick({})
            self.assertEqual(self.calls[:3], [("tik",), ("haber", "🎯"), ("teslim", "7")])
            self.calls.clear()
            with mock.patch.object(pc, "send_news", side_effect=OSError), self.assertRaises(OSError):
                pc.el_tick({})
        self.assertEqual(self.calls, [("tik",)])
        self.assertFalse(pc.el_busy.locked())

    def form(self, first, last=None, answer=None, **patches):
        """Sahte jarvis-el süreci: ilk satır ve cevaptan sonraki satır. answer: onay sorusu gelince yapılacak iş."""
        proc = mock.Mock()
        proc.stdout.readline.return_value = json.dumps(first).encode()
        proc.communicate.return_value = (json.dumps(last).encode(), None)
        proc.poll.return_value = 0

        def news(cfg, text):
            self.calls.append(("haber", text))
            if answer and pc.form_waiting.is_set():
                answer()
        pc.form_busy.acquire()
        with mock.patch.object(pc.subprocess, "Popen", return_value=proc) as popen, mock.patch.object(pc, "send_news", patches.get("news", news)), \
                mock.patch.object(pc, "upload", patches.get("upload", pc.upload)), mock.patch.object(pc, "FORM_WAIT", 0.05):
            pc.el_form({}, "https://a.example | Ad: Gizli | düğme: Al")
        self.assertFalse(pc.form_busy.locked())
        self.assertFalse(pc.form_waiting.is_set())
        self.assertNotIn("Gizli", str(popen.call_args), "kişisel bilgi komut satırında görünmez")
        self.assertIn("Gizli", proc.stdin.write.call_args[0][0].decode())
        return proc

    def test_form_asks_with_a_picture_and_passes_the_code_once(self):
        shot = Path(self.tmp.name) / "a.png"
        shot.touch()
        said = []

        def answer():
            for line in ["onay", "onay 12", "onay 123 456", "onay 999999"]:
                said.append(pc.do_job({"is": "el", "arg": line}, {}))
        proc = self.form({"metin": "soru", "fotolar": [{"yol": str(shot), "not": "n"}], "bekliyor": True}, {"metin": "bastım", "fotolar": []}, answer)
        self.assertEqual([c[0:2] for c in self.calls], [("foto", str(shot)), ("haber", "soru"), ("haber", "bastım")], "önce görüntü, sonra soru")
        self.assertEqual(proc.communicate.call_args[0][0], b"123456\n")
        self.assertIn("6 haneli", said[0])
        self.assertIn("6 haneli", said[1])
        self.assertIn("ilettim", said[2])
        self.assertIn("zaten aldım", said[3])
        self.assertFalse(shot.exists(), "kişisel bilgili görüntü diskte kalmaz")

    def test_form_without_an_answer_or_cancelled_gets_no_code(self):
        ask = {"metin": "soru", "fotolar": [], "bekliyor": True}
        self.assertEqual(self.form(ask, {"metin": "x", "fotolar": []}).communicate.call_args[0][0], b"\n")
        cancel = lambda: pc.do_job({"is": "el", "arg": "Vazgeç"}, {})   # noqa: E731
        self.assertEqual(self.form(ask, {"metin": "x", "fotolar": []}, cancel).communicate.call_args[0][0], b"vazgec\n")
        self.assertIn("bekleyen form yok", pc.do_job({"is": "el", "arg": "onay 123456"}, {}))

    def test_form_question_that_did_not_arrive_is_never_answered(self):
        ask = {"metin": "soru", "fotolar": [{"yol": str(Path(self.tmp.name) / "a.png"), "not": "n"}], "bekliyor": True}
        proc = self.form(ask, upload=mock.Mock(side_effect=OSError))
        proc.communicate.assert_not_called()
        self.assertIn("hiçbir şey göndermedim", self.calls[-1][1])
        proc = self.form({**ask, "fotolar": []}, news=mock.Mock(side_effect=OSError))
        proc.communicate.assert_not_called()

    def test_form_result_lost_after_the_code_is_told_as_unknown(self):
        proc_end = mock.patch.object(pc.json, "loads", side_effect=[{"metin": "soru", "fotolar": [], "bekliyor": True}, ValueError])
        with proc_end:
            self.form({}, {}, lambda: pc.answer_form("onay", "123456"))
        self.assertIn("gönderilmiş olabilir", self.calls[-1][1])

    def test_only_one_form_at_a_time_and_searches_still_work(self):
        with mock.patch.object(pc.threading, "Thread") as thread:
            self.assertIn("dolduruyorum", pc.do_job({"is": "el", "arg": "form https://a.example | Ad: x | düğme: Al"}, {}))
            self.assertEqual(thread.call_args[1]["args"][1], "https://a.example | Ad: x | düğme: Al")
            self.assertIn("Zaten açık", pc.do_job({"is": "el", "arg": "form https://b.example"}, {}))
            self.assertIn("Bakıyorum", pc.do_job({"is": "el", "arg": "ara x"}, {}))
        pc.form_busy.release()
        pc.el_busy.release()

    def test_not_installed(self):
        with mock.patch.object(pc, "EL_DIR", Path(self.tmp.name) / "yok"):
            self.assertIn("kurulu değil", pc.do_job({"is": "el", "arg": "liste"}, {}))
            pc.el_tick({})
        self.assertEqual(self.calls, [])


class KumandaTest(unittest.TestCase):
    """Ajan yalnız böler ve taşır; süreç sahte, gerçek pencereye dokunulmaz."""

    def go(self, message, answers=(), kurulu=True):
        asked, jobs = [], []
        left = list(answers)

        def job(j, cfg):
            jobs.append((j["is"], j["arg"]))
            return j["is"] + " oldu."
        with tempfile.TemporaryDirectory() as d, mock.patch.object(pc, "EL_DIR", Path(d)), mock.patch.object(pc, "do_job", job), mock.patch.object(pc.time, "sleep"), \
                mock.patch.object(pc, "ask_hand", lambda m: asked.append(m) or left.pop(0)):
            for f in (["el/kumanda.py", ".venv/Scripts/python.exe"] if kurulu else []):
                (Path(d) / f).parent.mkdir(parents=True, exist_ok=True)
                (Path(d) / f).touch()
            out = json.loads(pc.hand_job(message if isinstance(message, str) else json.dumps(message), {}))
        self.assertFalse(pc.hand_lock.locked())
        return out, asked, jobs

    def test_adimlar_sirayla_bolunur(self):
        out, asked, jobs = self.go({"adimlar": [["ac", "google"], ["yaz", "kedi", "arama"], ["tus", "enter"], ["ses", "0"]]}, [{"metin": "Yazdım."}])
        self.assertEqual(asked, [{"adimlar": [["yaz", "kedi", "arama"], ["tus", "enter"]]}])
        self.assertEqual(jobs, [("ac", "google"), ("ses", "0")])
        self.assertEqual(out, {"metin": "ac oldu. Yazdım. ses oldu."})

    def test_onay_isteyince_durur(self):
        out, asked, jobs = self.go({"adimlar": [["tikla", "Sil"], ["ses", "0"]]}, [{"metin": "Yapayım mı?", "kod": "123456"}])
        self.assertEqual((out["kod"], jobs), ("123456", []))
        self.assertEqual(self.go({"onayla": "123456"}, [{"metin": "Bastım."}])[1], [{"onayla": "123456"}])

    def test_bozuk_istek_ve_kurulu_degil(self):
        for bad in ("bozuk", "[]", {"adimlar": ["x"]}, {"adimlar": [[1]]}):
            self.assertEqual(self.go(bad)[1:], ([], []))
        self.assertIn("kurulu değil", self.go({"adimlar": [["numara"]]}, kurulu=False)[0]["metin"])
        self.assertEqual(self.go({"adimlar": [["ses", "0"]]}, kurulu=False)[2], [("ses", "0")])

    def test_surec_cevap_vermezse(self):
        import io
        proc = mock.Mock(stdin=io.BytesIO(), stdout=io.BytesIO(b""))
        proc.poll.return_value = None
        with mock.patch.object(pc, "hand_proc", proc):
            self.assertRaises(ValueError, pc.ask_hand, {"adimlar": [["numara"]]})


class PilotTest(unittest.TestCase):
    """Ajan yalnız taşır: karar Jarvis'ten, onay kullanıcıdan. Sahte süreç; gerçek pencere yok."""

    def go(self, messages, answers=(), news_error=None, stop=False):
        import io
        sent, news, asked = io.BytesIO(), [], []
        out = io.BytesIO(b"".join(json.dumps(m).encode() + b"\n" for m in messages))
        proc = mock.Mock(stdin=sent, stdout=out)
        proc.poll.return_value = 0

        def tell(cfg, text):
            news.append(text)
            if news_error and len(news) == 1:
                raise news_error
            for a in answers:
                pc.start_pilot({}, a)
        pc.pilot_busy.acquire()
        pc.pilot_stop.set() if stop else pc.pilot_stop.clear()
        with mock.patch.object(pc.subprocess, "Popen", return_value=proc) as popen, mock.patch.object(pc, "send_news", tell), mock.patch.object(pc, "log") as log, \
                mock.patch.object(pc, "ask_pilot", lambda cfg, body: asked.append(body) or {"eylem": "bitti"}):
            pc.el_pilot({}, "not: gizli iş")
        self.assertFalse(pc.pilot_busy.locked())
        self.assertNotIn("gizli", str(popen.call_args) + str(log.call_args_list))
        return [json.loads(x) if x[:1] == b"{" else x.decode() for x in sent.getvalue().splitlines()], news, asked

    def test_karar_ve_onay_tasinir(self):
        sent, news, asked = self.go([{"tur": "sor", "govde": {"hedef": "x"}}, {"tur": "onay", "metin": "✋ kod"}, {"tur": "son", "metin": "🕹 bitti"}], ["onay 12", "onay 123 456"])
        self.assertEqual(sent, ["not: gizli iş", {"eylem": "bitti"}, {"cevap": "123456"}])
        self.assertEqual((news, asked), (["✋ kod", "🕹 bitti"], [{"hedef": "x"}]))

    def test_soru_ulasmazsa_kod_beklenmez(self):
        sent, news, _ = self.go([{"tur": "onay", "metin": "✋ kod"}], news_error=OSError())
        self.assertEqual(sent, ["not: gizli iş"])
        self.assertIn("yarıda", news[-1])

    def test_dur_ve_bos_onay(self):
        self.assertIn("yok", pc.start_pilot({}, "dur"))
        self.assertIn("yok", pc.start_pilot({}, "onay 123456"))
        sent, news, _ = self.go([{"tur": "onay", "metin": "✋ kod"}], ["dur"])
        self.assertEqual(sent[-1], {"cevap": ""})
        self.assertIn("Durdurdum", news[-1])


if __name__ == "__main__":
    unittest.main()
