"""Game panel packs for the Linux Edge Board: load, check, install, remove, share, and press a pack's keys.

Same pack format as the Windows Edge Board (see GAME-PANELS.md), so one panel works on both systems:

    { "format": 1, "id": "my-game", "name": "My Game", "process": "MyGame.exe",
      "panel": { "type": "buttons", "columns": 6, "buttons": [ { "label": "Map", "keys": "KeyM" } ] } }

  panel types:  "buttons"  a grid of buttons (made with the board's panel maker, no code)
                "page"     the pack's own index.html, using panel-kit.js (EdgePanel.press / EdgePanel.state)
                "url"      a page from a program the pack starts itself: NOT supported on Linux (refused on install)

Linux specifics
  * "Game is running": `process` is matched against /proc/*/comm AND every command-line argument's file name, so a
    Windows pack's "Game.exe" is found when the game runs under Steam Proton / Wine.
  * Keys are sent through XTest as physical key codes (like scan codes on Windows: the same key whatever your keyboard
    layout), and ONLY while that game's window is the active window. Otherwise: "game not in front".
  * Windows/Super keys are never sent; panels can't start programs.

Plain Python 3 (standard library only). Public domain (Unlicense).
"""
from __future__ import annotations

import io
import json
import os
import re
import shutil
import stat
import subprocess
import threading
import time
import zipfile
import zlib
from pathlib import Path

ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
# files a pack may contain (anything else is refused, so a pack can't smuggle in programs)
PAGE_EXT = {".html", ".htm", ".js", ".mjs", ".css", ".json", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico",
            ".woff", ".woff2", ".ttf", ".txt", ".md", ".mp3", ".ogg", ".wav"}
MAX_FILES, MAX_BYTES = 3000, 300 * 2 ** 20
RESERVED_IDS = {"board", "games", "frame", "wait", "settings", "api", "w", "icon", "_"}
# programs that are not games: a panel may only press keys into a game
NOT_A_GAME = {
    # Windows (packs made on Windows)
    "explorer.exe", "cmd.exe", "powershell.exe", "pwsh.exe", "windowsterminal.exe", "conhost.exe", "openconsole.exe", "wt.exe",
    "chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe", "discord.exe", "notepad.exe",
    "regedit.exe", "mmc.exe", "taskmgr.exe", "rundll32.exe", "mshta.exe", "wscript.exe", "cscript.exe", "node.exe",
    "python.exe", "code.exe", "steam.exe", "epicgameslauncher.exe", "icue.exe",
    # Linux
    "bash", "sh", "dash", "zsh", "fish", "sudo", "pkexec", "su", "python", "python3", "node", "perl", "ruby",
    "gnome-terminal", "gnome-terminal-server", "xterm", "konsole", "xfce4-terminal", "tilix", "kitty", "alacritty",
    "firefox", "firefox-bin", "chrome", "chromium", "chromium-browser", "google-chrome", "brave", "opera", "vivaldi",
    "discord", "code", "codium", "nemo", "nautilus", "dolphin", "thunar", "xed", "gedit", "kate", "mousepad", "vim",
    "nvim", "nano", "emacs", "cinnamon", "muffin", "xorg", "x", "steam", "steamwebhelper", "wine", "wine64",
    "terminator", "wezterm", "wezterm-gui", "foot", "footclient", "urxvt", "rxvt", "st", "lxterminal", "mate-terminal", "qterminal",
    "deepin-terminal", "ptyxis", "kgx", "gnome-console", "ghostty", "tilda", "guake", "yakuake", "terminology", "cool-retro-term", "hyper",
    "tabby", "contour", "rio", "tmux", "screen", "pwsh", "ksh", "tcsh", "csh", "busybox", "navigator", "librewolf", "thunderbird",
    "microsoft-edge", "msedge", "zen", "zen-bin", "slack", "telegram-desktop", "signal-desktop",
    "wineserver", "explorer", "systemd", "dbus-daemon", "edge-board", "edge_board.py",
}

# the kernel cuts program names to 15 characters, so "gnome-terminal-" is the terminal too: compare them cut as well
_NOT_A_GAME_CUT = {n[:15] for n in NOT_A_GAME}


def not_a_game(name: str) -> bool:
    n = str(name).strip().lower()
    return n in NOT_A_GAME or n[:15] in _NOT_A_GAME_CUT


# ---------- keys: KeyboardEvent.code names -> Linux key codes (evdev). X key code = evdev code + 8.
# These are physical keys, like scan codes on Windows: KeyQ is the key where Q is on a US keyboard, whatever your layout.
EVDEV = {
    "Escape": 1, "Digit1": 2, "Digit2": 3, "Digit3": 4, "Digit4": 5, "Digit5": 6, "Digit6": 7, "Digit7": 8, "Digit8": 9,
    "Digit9": 10, "Digit0": 11, "Minus": 12, "Equal": 13, "Backspace": 14, "Tab": 15, "KeyQ": 16, "KeyW": 17, "KeyE": 18,
    "KeyR": 19, "KeyT": 20, "KeyY": 21, "KeyU": 22, "KeyI": 23, "KeyO": 24, "KeyP": 25, "BracketLeft": 26,
    "BracketRight": 27, "Enter": 28, "ControlLeft": 29, "KeyA": 30, "KeyS": 31, "KeyD": 32, "KeyF": 33, "KeyG": 34,
    "KeyH": 35, "KeyJ": 36, "KeyK": 37, "KeyL": 38, "Semicolon": 39, "Quote": 40, "Backquote": 41, "ShiftLeft": 42,
    "Backslash": 43, "KeyZ": 44, "KeyX": 45, "KeyC": 46, "KeyV": 47, "KeyB": 48, "KeyN": 49, "KeyM": 50, "Comma": 51,
    "Period": 52, "Slash": 53, "ShiftRight": 54, "NumpadMultiply": 55, "AltLeft": 56, "Space": 57, "CapsLock": 58,
    "F1": 59, "F2": 60, "F3": 61, "F4": 62, "F5": 63, "F6": 64, "F7": 65, "F8": 66, "F9": 67, "F10": 68,
    "ScrollLock": 70, "Numpad7": 71, "Numpad8": 72, "Numpad9": 73, "NumpadSubtract": 74, "Numpad4": 75, "Numpad5": 76,
    "Numpad6": 77, "NumpadAdd": 78, "Numpad1": 79, "Numpad2": 80, "Numpad3": 81, "Numpad0": 82, "NumpadDecimal": 83,
    "IntlBackslash": 86, "F11": 87, "F12": 88, "NumpadEnter": 96, "ControlRight": 97, "NumpadDivide": 98,
    "AltRight": 100, "Home": 102, "ArrowUp": 103, "PageUp": 104, "ArrowLeft": 105, "ArrowRight": 106, "End": 107,
    "ArrowDown": 108, "PageDown": 109, "Insert": 110, "Delete": 111,
}
MODS = ["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight"]   # always pressed first


def parse_keys(s):
    """"ControlLeft+ShiftLeft+F7" -> {"mods": [...], "key": "F7", "text": "..."} or None. Super/Windows keys aren't in
    the list, so they are always refused (they would throw you out of the game)."""
    parts = [p.strip() for p in str(s or "").split("+") if p.strip()]
    if not parts or len(parts) > 4:
        return None
    mods, keys = [], []
    for p in parts:
        if p not in EVDEV:
            return None
        (mods if p in MODS else keys).append(p)
    if len(keys) > 1:
        return None
    key = keys[0] if keys else (mods.pop() if mods else None)      # a lone modifier is allowed (e.g. hold Shift)
    if not key:
        return None
    mods.sort(key=MODS.index)
    return {"mods": mods, "key": key, "text": "+".join(mods + [key])}


# ---------- checking a pack
def safe_rel(name: str):
    """A file path inside a pack: no absolute paths, no drive letters, no "..", no empty parts."""
    n = str(name).replace("\\", "/")
    if n.startswith("./"):
        n = n[2:]
    if not n or n.startswith("/") or re.match(r"^[a-zA-Z]:", n) or any(s in ("..", "", ".") for s in n.split("/")):
        return None
    return n


def _s(v, n):
    return str("" if v is None else v)[:n]


def normalize(g: dict, problems: list) -> dict:
    """Checked copy of a game.json (same rules as the Windows board, plus Linux process names)."""
    if not isinstance(g, dict):
        problems.append("game.json must be an object")
        g = {}
    o = {"format": 1, "id": _s(g.get("id"), 40).lower(), "name": _s(g.get("name"), 40), "version": _s(g.get("version") or "1.0", 20),
         "author": _s(g.get("author"), 60), "description": _s(g.get("description"), 300), "process": _s(g.get("process"), 80),
         "auto_open": g.get("auto_open") is not False}
    if not ID_RE.match(o["id"]):
        problems.append(f'id must be lowercase letters, numbers and dashes: "{o["id"]}"')
    if o["id"] in RESERVED_IDS:
        problems.append(f'"{o["id"]}" is a name the board uses itself: pick another id')
    if not_a_game(o["process"]):
        problems.append(f'"{o["process"]}" is a system, browser, chat or editor program, not a game: a panel may only press keys into a game')
    if not o["name"]:
        problems.append("name is missing")
    # Windows .exe names (also how Proton/Wine games appear on Linux) or a Linux program name
    if not (re.match(r'^[^\\/:*?"<>|]+\.exe$', o["process"], re.I) or re.match(r"^[A-Za-z0-9][A-Za-z0-9._+-]{0,79}$", o["process"])):
        problems.append(f'process must be the game\'s program name (like MyGame.exe), got "{o["process"]}"')
    p = g.get("panel") if isinstance(g.get("panel"), dict) else {}
    t = p.get("type")
    if t == "buttons":
        buttons = []
        for b in (p.get("buttons") if isinstance(p.get("buttons"), list) else [])[:96]:
            b = b if isinstance(b, dict) else {}
            k = parse_keys(b.get("keys")) if b.get("keys") else None
            if b.get("keys") and not k:
                problems.append(f'button "{_s(b.get("label"), 30)}": unknown key "{_s(b.get("keys"), 60)}"')
            try:
                ms = max(30, min(1500, int(float(b.get("ms") or 100))))
            except (TypeError, ValueError, OverflowError):
                ms = 100
            color = b.get("color") if isinstance(b.get("color"), str) and re.match(r"^#[0-9a-fA-F]{6}$", b.get("color")) else ""
            buttons.append({"label": _s(b.get("label"), 30), "keys": k["text"] if k else "",
                            "icon": re.sub(r"[^a-z0-9]", "", _s(b.get("icon"), 20)), "ms": ms, "color": color,
                            "group": _s(b.get("group"), 30)})
        try:
            cols = max(2, min(12, int(p.get("columns") or 6)))
        except (TypeError, ValueError, OverflowError):
            cols = 6
        o["panel"] = {"type": "buttons", "columns": cols, "buttons": buttons}
    elif t == "page":
        page = safe_rel(_s(p.get("page") or "index.html", 200))
        if not page:
            problems.append("panel page path is not allowed")
        o["panel"] = {"type": "page", "page": page or "index.html"}
    elif t == "url":
        problems.append('panel type "url" (a pack that starts its own program) is Windows-only: the Linux board never runs programs from a pack')
        o["panel"] = {"type": "url"}
    else:
        problems.append('panel.type must be "buttons" or "page"')
        o["panel"] = {"type": str(t)[:20]}
    return o


def check_pack(files: list) -> dict:
    """files: [(name, bytes)] relative to the pack root (game.json at the top, or inside one top folder).
    Returns {"game", "files", "problems", "bytes"}; raises ValueError for a pack that can't even be read."""
    names = [n for n, _ in files]
    root = ""
    if "game.json" not in names:
        tops = {n.split("/")[0] for n in names}
        gj = [n for n in names if re.match(r"^[^/]+/game\.json$", n)]
        if len(tops) == 1 and gj:
            root = gj[0].split("/")[0] + "/"
        else:
            raise ValueError("no game.json found (it must be at the top of the pack)")
    out, seen = [], set()
    for name, data in files:
        if not name.startswith(root):
            continue
        rel = safe_rel(name[len(root):])
        if not rel:
            raise ValueError(f"unsafe file path in the pack: {name}")
        if any(re.search(r"[. ]$", part) for part in rel.split("/")):
            raise ValueError(f"file name ends in a dot or space: {name}")
        key = rel.lower()       # Windows treats Game.json and game.json as one file: refuse both on every system
        if key in seen:
            raise ValueError(f"the pack has the same file twice: {name}")
        seen.add(key)
        out.append((rel, data))
    try:
        raw = dict(out)["game.json"].decode("utf-8-sig")
        g = json.loads(raw)
    except (KeyError, UnicodeDecodeError, ValueError) as e:
        raise ValueError(f"game.json is not valid JSON: {e}") from None
    problems: list = []
    game = normalize(g, problems)
    for rel, _ in out:
        if os.path.splitext(rel)[1].lower() not in PAGE_EXT:
            problems.append(f"file type not allowed in a pack: {rel}")
    if game["panel"].get("type") == "page" and game["panel"]["page"] not in dict(out):
        problems.append(f'panel page missing: {game["panel"]["page"]}')
    return {"game": game, "files": out, "problems": problems, "bytes": sum(len(d) for _, d in out)}


def read_zip(path) -> list:
    """[(name, bytes)] from a .zip, with the size checked while unpacking (not trusting the zip's own numbers)."""
    try:
        z = zipfile.ZipFile(path)
    except (zipfile.BadZipFile, OSError) as e:
        raise ValueError(f"not a zip file: {e}") from None
    with z:
        infos = [i for i in z.infolist() if not i.is_dir()]
        if len(infos) > MAX_FILES:
            raise ValueError("too many files in the zip")
        out, total = [], 0
        for i in infos:
            if stat.S_ISLNK(i.external_attr >> 16):
                raise ValueError(f"the zip contains a link (not allowed): {i.filename}")
            name = i.filename.replace("\\", "/")
            try:
                with z.open(i) as f:
                    data = f.read(MAX_BYTES - total + 1)
            except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, RuntimeError) as e:
                raise ValueError(f"broken or unsupported file in the zip: {name} ({e})") from None
            total += len(data)
            if total > MAX_BYTES:
                raise ValueError("zip is too big (over 300 MB)")
            if len(data) != i.file_size:
                raise ValueError(f"file size in the zip does not match: {name}")
            out.append((name, data))
        return out


def read_folder(path) -> list:
    out, total = [], 0
    base = Path(path)
    for p in sorted(base.rglob("*")):
        if p.is_symlink():
            raise ValueError(f"the folder contains a link (not allowed): {p.relative_to(base)}")
        if p.is_file():
            total += p.stat().st_size
            if len(out) >= MAX_FILES or total > MAX_BYTES:
                raise ValueError("folder is too big for a pack")
            out.append((p.relative_to(base).as_posix(), p.read_bytes()))
    return out


class Packs:
    """The packs folder (~/.local/share/edge-board/games/<id>/)."""

    def __init__(self, folder):
        self.dir = Path(folder)

    def list(self) -> dict:
        out = {}
        if not self.dir.is_dir():
            return out
        for d in sorted(self.dir.iterdir()):
            f = d / "game.json"
            if not ID_RE.match(d.name) or not f.is_file():
                continue
            try:
                probs: list = []
                g = normalize(json.loads(f.read_text(encoding="utf-8-sig")), probs)
                if g["id"] == d.name:
                    g["problems"] = probs
                    g["has_icon"] = (d / "icon.png").is_file()
                    out[d.name] = g
            except (OSError, ValueError, TypeError, OverflowError, AttributeError):   # one broken pack never hides the others
                pass
        return out

    def get(self, pid):
        return self.list().get(pid) if ID_RE.match(str(pid)) else None

    def read(self, source) -> dict:
        """A .zip file or a folder -> checked pack (not installed yet)."""
        src = Path(source)
        files = read_folder(src) if src.is_dir() else read_zip(src)
        return check_pack(files)

    def install(self, pack: dict) -> str:
        if pack["problems"]:
            raise ValueError("the pack has problems: " + "; ".join(pack["problems"]))
        gid = pack["game"]["id"]
        self.dir.mkdir(parents=True, exist_ok=True)
        target = self.dir / gid
        tmp = self.dir / f".{gid}.new-{time.time_ns()}"
        for rel, data in pack["files"]:
            p = tmp.joinpath(*rel.split("/"))
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(json.dumps(pack["game"], indent=2).encode() if rel == "game.json" else data)
        old = self.dir / f".{gid}.old-{time.time_ns()}"
        if target.exists():
            target.rename(old)
        try:
            tmp.rename(target)
        except OSError:
            if old.exists():
                old.rename(target)
            raise
        shutil.rmtree(old, ignore_errors=True)
        return gid

    def save(self, g: dict) -> dict:
        """A "buttons" pack from the panel maker."""
        probs: list = []
        game = normalize(g, probs)
        if game["panel"].get("type") != "buttons":
            probs.append("only button panels can be saved here")
        if probs:
            return {"ok": False, "problems": probs}
        d = self.dir / game["id"]
        d.mkdir(parents=True, exist_ok=True)
        tmp = d / "game.json.tmp"                    # swapped in whole: never half a panel
        tmp.write_text(json.dumps(game, indent=2))
        tmp.replace(d / "game.json")
        return {"ok": True, "id": game["id"], "game": game}

    def remove(self, pid) -> bool:
        if not ID_RE.match(str(pid)):
            return False
        d = self.dir / pid
        if not (d / "game.json").is_file():
            return False
        shutil.rmtree(d)
        return True

    def export_zip(self, pid, out_file) -> str:
        """Share a pack as a zip. A path to the game on YOUR PC ("exe") is left out of the shared copy."""
        d = self.dir / pid
        if not ID_RE.match(str(pid)) or not (d / "game.json").is_file():
            raise ValueError("no such pack")
        with zipfile.ZipFile(out_file, "w", zipfile.ZIP_DEFLATED) as z:
            for p in sorted(d.rglob("*")):
                if p.is_file() and not p.is_symlink():
                    rel = p.relative_to(d).as_posix()
                    data = p.read_bytes()
                    if rel == "game.json":
                        g = json.loads(data.decode("utf-8-sig"))
                        g.pop("exe", None)
                        data = json.dumps(g, indent=2).encode()
                    z.writestr(rel, data)
        return str(out_file)


# ---------- is the game running / in front
def _names_of(pid: str) -> set:
    """comm and the file names of every command-line argument of a process (Proton: Z:\\...\\Game.exe -> game.exe)."""
    names = set()
    try:
        names.add(Path(f"/proc/{pid}/comm").read_text().strip().lower())
        for a in Path(f"/proc/{pid}/cmdline").read_bytes().split(b"\0")[:8]:
            if a:
                names.add(a.decode("utf-8", "replace").replace("\\", "/").rsplit("/", 1)[-1].lower())
    except OSError:
        pass
    return names


def _matches(proc_name: str, names: set) -> bool:
    want = proc_name.lower()
    # comm is cut to 15 characters by the kernel
    return want in names or (len(want) > 15 and want[:15] in names)


def running(proc_name: str) -> bool:
    if not proc_name:
        return False
    for d in Path("/proc").iterdir():
        if d.name.isdigit() and _matches(proc_name, _names_of(d.name)):
            return True
    return False


def _run(args):
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=3).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def active_window():
    """(window id, pid, wm_class) of the active window, from the window manager."""
    out = _run(["xprop", "-root", "_NET_ACTIVE_WINDOW"]).split()
    wid = out[-1] if out else ""
    if not wid.startswith("0x") or int(wid, 16) == 0:
        return None, None, ""
    info = _run(["xprop", "-id", wid, "_NET_WM_PID", "WM_CLASS"])
    pid = None
    m = re.search(r"_NET_WM_PID\(CARDINAL\) = (\d+)", info)
    if m:
        pid = m.group(1)
    m = re.search(r"WM_CLASS\(STRING\) = (.*)", info)
    return wid, pid, (m.group(1).lower() if m else "")


def game_in_front(proc_name: str) -> bool:
    """True only if the active window belongs to the game named in the pack."""
    wid, pid, wm_class = active_window()
    if not wid or not_a_game(proc_name):
        return False
    if pid and _matches(proc_name, _names_of(pid)):
        return True
    # Wine/Proton name the window class after the .exe ("game.exe"). Only for .exe names: a Linux window class is not a program name
    return proc_name.lower().endswith(".exe") and f'"{proc_name.lower()}"' in wm_class


# ---------- pressing keys (XTest)
_x = None
# one press at a time, from "is the game in front" to the last key up: two quick taps must not mix their Ctrl/Shift
KEY_LOCK = threading.RLock()


def _xlib():
    global _x
    if _x is None:
        import ctypes
        X = ctypes.CDLL("libX11.so.6")
        XT = ctypes.CDLL("libXtst.so.6")
        X.XOpenDisplay.restype = ctypes.c_void_p
        X.XOpenDisplay.argtypes = [ctypes.c_char_p]
        X.XFlush.argtypes = [ctypes.c_void_p]
        XT.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
        _x = (X, XT, X.XOpenDisplay(None))
    return _x


def press(keys: str, ms: int = 100) -> bool:
    """Modifiers down, key down, hold `ms`, release in reverse order. Caller checks the game is in front first."""
    k = parse_keys(keys)
    if not k:
        return False
    X, XT, d = _xlib()
    if not d:
        return False
    codes = [EVDEV[m] + 8 for m in k["mods"]] + [EVDEV[k["key"]] + 8]
    hold = max(30, min(1500, int(ms or 100))) / 1000
    with KEY_LOCK:
        try:
            for c in codes:
                XT.XTestFakeKeyEvent(d, c, 1, 0)
                X.XFlush(d)
                time.sleep(0.02)
            time.sleep(hold)
        finally:                                     # whatever happens, no key stays down
            for c in reversed(codes):
                XT.XTestFakeKeyEvent(d, c, 0, 0)
                X.XFlush(d)
                time.sleep(0.01)
    return True


def press_for_game(game: dict, keys: str, ms: int = 100) -> dict:
    """The only way a pack presses keys: refused unless that pack's game is the active window."""
    if not parse_keys(keys):
        return {"ok": False, "why": "unknown key"}
    with KEY_LOCK:
        if not game_in_front(game.get("process", "")):
            return {"ok": False, "why": "game not in front"}
        ok = press(keys, ms)
    return {"ok": ok} if ok else {"ok": False, "why": "couldn't press the key"}


def zip_bytes_of_folder(folder) -> bytes:      # used by tests
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for p in sorted(Path(folder).rglob("*")):
            if p.is_file():
                z.write(p, p.relative_to(folder).as_posix())
    return buf.getvalue()
