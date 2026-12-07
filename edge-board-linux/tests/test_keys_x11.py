#!/usr/bin/python3
"""Key sending on a real X11 desktop, with two stand-in windows (never your real apps):
  * "game"  : runs as StandInGame.exe (like a Proton game shows up), the pack's process
  * "other" : any other window
Checks: the game is seen as running; keys are refused while "other" is in front; keys arrive in "game" when it is in
front (right key codes, modifiers first, hold time); Super keys are refused; and the same through a real pack page
(EdgePanel.press in the board's separate panel view).

    python3 tests/test_keys_x11.py        (needs an X11 session, xprop and wmctrl; takes ~25 s; moves focus around)
"""
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
import packs  # noqa: E402

results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail else ""))


def window_id(title, timeout=8):
    end = time.time() + timeout
    while time.time() < end:
        for line in subprocess.run(["wmctrl", "-l"], capture_output=True, text=True).stdout.splitlines():
            if line.split(None, 3)[-1] == title:
                return line.split()[0]
        time.sleep(0.2)
    return None


def activate(wid):
    subprocess.run(["wmctrl", "-i", "-a", wid])
    time.sleep(0.6)


def lines(f):
    return [ln.split() for ln in Path(f).read_text().splitlines()]


def main():
    tmp = Path(tempfile.mkdtemp(prefix="edgekeys-"))
    glog, olog = tmp / "game.log", tmp / "other.log"
    glog.touch(); olog.touch()
    tag = str(os.getpid())
    gtitle, otitle = f"StandIn Game {tag}", f"StandIn Other {tag}"
    game_p = subprocess.Popen(["bash", "-c", 'exec -a StandInGame.exe /usr/bin/python3 "$@"', "_",
                               str(HERE / "standin_window.py"), str(glog), gtitle])
    other_p = subprocess.Popen(["bash", "-c", 'exec -a other-standin /usr/bin/python3 "$@"', "_",
                                str(HERE / "standin_window.py"), str(olog), otitle])
    try:
        gw, ow = window_id(gtitle), window_id(otitle)
        check("stand-in windows opened", bool(gw and ow), f"game={gw} other={ow}")
        game = {"id": "standin", "name": "Stand-in", "process": "StandInGame.exe"}
        check("game detected as running (command line, like Proton)", packs.running("StandInGame.exe"))

        activate(ow)
        r = packs.press_for_game(game, "KeyM", 60)
        time.sleep(0.3)
        check("refused while another window is in front", r == {"ok": False, "why": "game not in front"}, json.dumps(r))
        check("other window got nothing", lines(olog) == [], str(lines(olog)))
        check("game window got nothing", lines(glog) == [], str(lines(glog)))

        activate(gw)
        r1 = packs.press_for_game(game, "KeyM", 60)
        r2 = packs.press_for_game(game, "ControlLeft+KeyL", 60)
        r3 = packs.press_for_game(game, "ShiftLeft+KeyR", 400)
        r4 = packs.press_for_game(game, "MetaLeft", 60)
        time.sleep(0.4)
        ev = lines(glog)
        check("sent while the game is in front", r1["ok"] and r2["ok"] and r3["ok"], json.dumps([r1, r2, r3]))
        check("Super key refused", r4 == {"ok": False, "why": "unknown key"}, json.dumps(r4))
        downs = [int(e[2]) for e in ev if e[1] == "down"]
        # X key codes = Linux key codes + 8: M=58, Ctrl_L=37, L=46, Shift_L=50, R=27
        check("right keys, modifiers first", downs == [58, 37, 46, 50, 27], str(downs))
        t = {(e[1], int(e[2])): float(e[0]) for e in ev}
        held = t.get(("up", 27), 0) - t.get(("down", 27), 0)
        check("hold time honoured (400 ms)", 0.35 <= held <= 0.7, f"{held:.3f} s")
        check("every key released", sorted(int(e[2]) for e in ev if e[1] == "up") == sorted(downs))

        # the same through a real pack page in the board's separate panel view
        n_before = len(lines(glog))
        out = subprocess.run(["/usr/bin/python3", str(HERE / "pack_view_press.py"), gw], capture_output=True, text=True,
                             timeout=60, env=dict(os.environ, EDGE_TEST_TMP=str(tmp)))
        res = [ln for ln in out.stdout.splitlines() if ln.startswith("RESULT ")]
        if os.environ.get("EDGE_TEST_VERBOSE"):
            print(out.stdout, out.stderr[-2000:])
        got = json.loads(res[-1][7:]) if res else {}
        new = [int(e[2]) for e in lines(glog)[n_before:] if e[1] == "down"]
        check("pack page: refused when the game isn't in front", got.get("away") == {"ok": False, "why": "game not in front"}, json.dumps(got.get("away")))
        check("pack page: EdgePanel.press reaches the game", got.get("front") == {"ok": True} and new == [58], f"{got.get('front')} keys={new}")
        check("pack page: no access to the board's controls", got.get("handler") is False)
        check("pack page: other packs' api refused", got.get("other") == 403, str(got.get("other")))
        check("pack page: internet blocked by the panel rules (CSP)", str(got.get("csp", "")).startswith("connect-src"), str(got.get("csp")))
    finally:
        for p in (game_p, other_p):
            p.terminate()
        time.sleep(0.3)
    print(f"\n{sum(results)}/{len(results)} passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
