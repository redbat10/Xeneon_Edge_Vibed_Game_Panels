#!/usr/bin/python3
"""Pack format checks (no screen needed):  python3 -m unittest discover -s tests -v   (run from the project folder)

Covers: ids, reserved ids, non-game programs, key names (Super keys refused), panel types, zip path tricks, links,
duplicate names, files that aren't allowed, size mismatch, install/replace/remove/share, the example pack."""
import io
import json
import os
import stat
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
import packs  # noqa: E402


def game(**kw):
    g = {"format": 1, "id": "test-game", "name": "Test Game", "process": "TestGame.exe",
         "panel": {"type": "buttons", "columns": 4, "buttons": [{"label": "Map", "keys": "KeyM"}]}}
    g.update(kw)
    return g


def zip_of(entries, links=()):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, data in entries:
            z.writestr(name, data)
        for name in links:
            zi = zipfile.ZipInfo(name)
            zi.external_attr = (stat.S_IFLNK | 0o777) << 16
            z.writestr(zi, "/etc/passwd")
    return buf.getvalue()


class Validation(unittest.TestCase):
    def probs(self, g):
        p = []
        packs.normalize(g, p)
        return p

    def test_good_pack(self):
        self.assertEqual(self.probs(game()), [])

    def test_bad_ids(self):
        for bad in ("Bad_Id", "-start", "", "../x", "has space", "ümlaut"):
            self.assertTrue(self.probs(game(id=bad)), bad)
        self.assertEqual(packs.normalize(game(id="a" * 41), [])["id"], "a" * 40)   # cut to 40, like the Windows board

    def test_reserved_ids(self):
        for r in ("board", "games", "api", "_"):
            self.assertTrue(any("board uses itself" in x for x in self.probs(game(id=r))), r)

    def test_not_a_game(self):
        for proc in ("firefox", "bash", "discord", "Discord.exe", "gnome-terminal", "python3", "steam"):
            self.assertTrue(any("not a game" in x for x in self.probs(game(process=proc))), proc)

    def test_process_names(self):
        self.assertEqual(self.probs(game(process="MyGame.exe")), [])     # Windows / Proton
        self.assertEqual(self.probs(game(process="mygame.x86_64")), [])  # native Linux
        for bad in ("", "a/b.exe", "C:\\Games\\x.exe", "x y z", "-rf"):
            self.assertTrue(self.probs(game(process=bad)), bad)

    def test_keys(self):
        self.assertEqual(packs.parse_keys("ControlRight+F7")["text"], "ControlRight+F7")
        self.assertEqual(packs.parse_keys("KeyL+ShiftLeft+ControlLeft")["text"], "ControlLeft+ShiftLeft+KeyL")
        self.assertEqual(packs.parse_keys("ShiftLeft")["text"], "ShiftLeft")
        for bad in ("MetaLeft", "MetaRight", "OSLeft", "ControlLeft+MetaLeft", "KeyA+KeyB", "ctrl+s", "Super_L",
                    "", "A+B+C+D+E", "F13"):
            self.assertIsNone(packs.parse_keys(bad), bad)
        p = self.probs(game(panel={"type": "buttons", "buttons": [{"label": "x", "keys": "MetaLeft+KeyD"}]}))
        self.assertTrue(any("unknown key" in x for x in p))

    def test_hold_and_colour_clamped(self):
        g = packs.normalize(game(panel={"type": "buttons", "buttons": [{"label": "h", "keys": "KeyR", "ms": 99999, "color": "red"}]}), [])
        b = g["panel"]["buttons"][0]
        self.assertEqual((b["ms"], b["color"]), (1500, ""))

    def test_panel_types(self):
        self.assertEqual(self.probs(game(panel={"type": "page", "page": "index.html"})), [])
        self.assertTrue(any("Windows-only" in x for x in self.probs(game(panel={"type": "url", "url": "http://127.0.0.1:1/"}))))
        self.assertTrue(self.probs(game(panel={"type": "exe"})))
        self.assertTrue(self.probs(game(panel={"type": "page", "page": "../../etc/passwd"})))


class Zips(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.p = packs.Packs(self.dir / "games")

    def tearDown(self):
        self.tmp.cleanup()

    def read(self, data):
        f = self.dir / "in.zip"
        f.write_bytes(data)
        return self.p.read(f)

    def test_path_tricks_refused(self):
        gj = json.dumps(game())
        for evil in ("../evil.html", "/abs.html", "C:/x.html", "a/../../b.html", "a//b.html", "./../x.css"):
            with self.assertRaises(ValueError, msg=evil):
                self.read(zip_of([("game.json", gj), (evil, "x")]))

    def test_link_refused(self):
        with self.assertRaises(ValueError):
            self.read(zip_of([("game.json", json.dumps(game()))], links=["passwd.txt"]))

    def test_duplicate_and_dot_names_refused(self):
        with self.assertRaises(ValueError):
            self.read(zip_of([("game.json", json.dumps(game())), ("Index.html", "a"), ("index.html", "b")]))
        with self.assertRaises(ValueError):
            self.read(zip_of([("game.json", json.dumps(game())), ("x.html.", "a")]))

    def test_program_files_refused(self):
        pk = self.read(zip_of([("game.json", json.dumps(game())), ("run.sh", "#!/bin/sh"), ("tool.exe", "MZ")]))
        self.assertTrue(any("run.sh" in x for x in pk["problems"]))
        self.assertTrue(any("tool.exe" in x for x in pk["problems"]))
        with self.assertRaises(ValueError):
            self.p.install(pk)

    def test_not_a_zip_and_missing_game_json(self):
        with self.assertRaises(ValueError):
            self.read(b"this is not a zip")
        with self.assertRaises(ValueError):
            self.read(zip_of([("index.html", "x")]))

    def test_size_mismatch_refused(self):
        data = bytearray(zip_of([("game.json", json.dumps(game())), ("a.txt", "hello world")]))
        i = data.rfind(b"PK\x01\x02")                       # central directory entry of a.txt: change its declared size
        data[i + 24:i + 28] = (5).to_bytes(4, "little")
        with self.assertRaises(ValueError):
            self.read(bytes(data))

    def test_one_top_folder_ok(self):
        pk = self.read(zip_of([("My Pack/game.json", json.dumps(game(panel={"type": "page", "page": "index.html"}))),
                               ("My Pack/index.html", "<p>hi</p>")]))
        self.assertEqual(pk["problems"], [])
        self.assertEqual(sorted(n for n, _ in pk["files"]), ["game.json", "index.html"])

    def test_install_replace_remove_share(self):
        pk = self.read(zip_of([("game.json", json.dumps(game(exe="/somewhere/on/my/pc/Game.exe")))]))
        self.assertEqual(self.p.install(pk), "test-game")
        self.assertIn("test-game", self.p.list())
        pk2 = self.read(zip_of([("game.json", json.dumps(game(name="Test Game 2")))]))
        self.p.install(pk2)                                  # same id replaces the old copy
        self.assertEqual(self.p.list()["test-game"]["name"], "Test Game 2")
        self.assertEqual([d.name for d in (self.dir / "games").iterdir()], ["test-game"])   # no leftovers
        # sharing leaves a personal "exe" path out
        g = json.loads((self.dir / "games" / "test-game" / "game.json").read_text())
        g["exe"] = "/somewhere/on/my/pc/Game.exe"
        (self.dir / "games" / "test-game" / "game.json").write_text(json.dumps(g))
        out = self.p.export_zip("test-game", self.dir / "share.zip")
        with zipfile.ZipFile(out) as z:
            self.assertNotIn("exe", json.loads(z.read("game.json")))
        self.assertTrue(self.p.remove("test-game"))
        self.assertFalse(self.p.remove("test-game"))
        self.assertFalse(self.p.remove("../games"))

    def test_maker_save(self):
        self.assertTrue(self.p.save(game())["ok"])
        self.assertFalse(self.p.save(game(id="Bad Id"))["ok"])
        self.assertFalse(self.p.save(game(panel={"type": "page"}))["ok"])

    def test_example_pack(self):
        pk = self.p.read(HERE / "templates" / "example-pack")
        self.assertEqual(pk["problems"], [])
        self.assertEqual(pk["game"]["id"], "example-panel")


class NotAGame(unittest.TestCase):
    def test_terminals_cannot_be_named_as_a_game(self):
        for p in ("gnome-terminal-", "gnome-terminal-server", "Terminator", "wezterm-gui", "foot", "navigator", "bash"):
            probs = []
            packs.normalize({"id": "x-test", "name": "X", "process": p, "panel": {"type": "buttons"}}, probs)
            self.assertTrue(any("not a game" in s for s in probs), p)

    def test_games_still_allowed(self):
        for p in ("StarCitizen.exe", "factorio", "gnome-chess"):
            probs = []
            packs.normalize({"id": "x-test", "name": "X", "process": p, "panel": {"type": "buttons", "columns": float("inf")}}, probs)
            self.assertEqual(probs, [], p)


class Running(unittest.TestCase):
    def test_this_test_is_running(self):
        # python3 is running this test, so a pack watching "python3" would see it (comm match)
        self.assertTrue(packs.running("python3"))
        self.assertFalse(packs.running("NoSuchGame-12345.exe"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
