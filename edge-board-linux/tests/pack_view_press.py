#!/usr/bin/python3
"""Helper for test_keys_x11.py: opens the board (--window, temporary settings) with a stand-in pack and presses a key
from the pack page through EdgePanel.press, first with the board window in front, then with the stand-in game in
front. Prints RESULT {...}. Argument: the stand-in game's window id."""
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

game_wid = sys.argv[1] if len(sys.argv) > 1 else ""
T = tempfile.mkdtemp(prefix="edgeview-", dir=os.environ.get("EDGE_TEST_TMP"))
os.environ.update(XDG_CONFIG_HOME=T + "/cfg", XDG_CACHE_HOME=T + "/cache", XDG_DATA_HOME=T + "/data",
                  EDGE_BOARD_GAMES=T + "/games")
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.argv = [str(ROOT / "edge_board.py"), "--window"]
import edge_board as eb  # noqa: E402
from gi.repository import GLib  # noqa: E402

src = Path(T) / "standin-pack"
src.mkdir()
(src / "game.json").write_text(json.dumps({"format": 1, "id": "standin", "name": "Stand-in", "process": "StandInGame.exe",
                                           "panel": {"type": "page", "page": "index.html"}}))
(src / "index.html").write_text("""<!doctype html><script src="/_/panel-kit.js"></script><script>
window.R = { handler: !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.edge) };
document.addEventListener('securitypolicyviolation', e => { R.csp = e.violatedDirective; });
fetch('http://127.0.0.1:9/').catch(() => {});
fetch('/other-pack/api/state').then(r => { R.other = r.status; });
window.go = async (k) => { R[k] = await EdgePanel.press('KeyM', 60); document.title = k + ' done'; };
</script>""")
packs = eb.packs.Packs(eb.GAMES_DIR)
packs.install(packs.read(src))
b = eb.Board("window", [])
out = {}


def js(code):
    b.pack_view.evaluate_javascript(code, -1, None, None, None, None)


def step1():
    b.open_pack("standin")
    return False


def step2():                                   # the board window itself is in front: not the game
    subprocess.run(["wmctrl", "-i", "-a", hex(b.win.get_window().get_xid())])
    GLib.timeout_add(700, lambda: (js("go('away')"), False)[1])
    return False


def step3():                                   # the stand-in game in front
    subprocess.run(["wmctrl", "-i", "-a", game_wid])
    GLib.timeout_add(700, lambda: (js("go('front')"), False)[1])
    return False


def finish():
    def done(v, r):
        try:
            out.update(json.loads(v.evaluate_javascript_finish(r).to_string()))
        except Exception as e:  # noqa: BLE001
            out["error"] = str(e)
        print("RESULT " + json.dumps(out), flush=True)
        eb.Gtk.main_quit()
    b.pack_view.evaluate_javascript("JSON.stringify(R)", -1, None, None, None, done)
    return False


GLib.timeout_add(1500, step1)
GLib.timeout_add(3500, step2)
GLib.timeout_add(6500, step3)
GLib.timeout_add(9500, finish)
GLib.timeout_add(30000, lambda: (print("RESULT {}"), eb.Gtk.main_quit()))
eb.Gtk.main()
subprocess.run(["rm", "-rf", T])
