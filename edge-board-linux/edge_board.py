#!/usr/bin/python3
"""Edge Board: a touch widget board for the Corsair XENEON EDGE on Linux (X11). Public domain (Unlicense).

What runs: this ONE process, only while the board is open. It also holds the optional "mouse wall"
(an X11 pointer barrier that stops the mouse sliding onto the Edge; touch still works). No network server, no open ports:
the page talks to Python through WebKit's built-in message channel. The only network access is the
weather lookup (open-meteo.com, free, no account) every 15 minutes when the weather widget is on.

  edge-board              show the board on the Edge (doesn't take keyboard focus from games)
  edge-board --settings   open the settings page as a normal window on your main screen
  edge-board --games      the Game panels window: install, make, remove and share game panels
  edge-board --window     show the board as a normal window (testing on any screen)

Game panels are packs in ~/.local/share/edge-board/games/ (same format as the Windows Edge Board, see GAME-PANELS.md).
Private add-ons (your own code that shouldn't be shared) can live in <app>/addons.local/<name>/addon.py: they load
only if present, and the board runs the same without them.

Needs: python3-gi with GTK 3 + WebKit2GTK 4.1 (preinstalled on Linux Mint 22), xinput/xrandr/wmctrl/xprop/pactl.
"""
from __future__ import annotations

import importlib.util
import json
import os
import shlex
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.request
from pathlib import Path

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("WebKit2", "4.1")
gi.require_version("Soup", "3.0")
from gi.repository import Gdk, Gio, GLib, Gtk, Soup, WebKit2  # noqa: E402

APP_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(APP_DIR))
import packs  # noqa: E402  (game panel packs: same format as the Windows Edge Board)

CONF_DIR = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "edge-board"
CONF = CONF_DIR / "config.json"
CACHE = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache")) / "edge-board"
DATA = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "edge-board"
GAMES_DIR = Path(os.environ.get("EDGE_BOARD_GAMES") or (DATA / "games"))
ADDONS_DIR = APP_DIR / "addons.local"
DEFAULTS = json.loads((APP_DIR / "config.default.json").read_text())
BIN = APP_DIR / "bin"


def load_conf() -> dict:
    c = json.loads(json.dumps(DEFAULTS))
    try:
        user = json.loads(CONF.read_text())
        if not isinstance(user, dict):
            raise ValueError("config.json is not a settings object")
        for k, v in user.items():
            if isinstance(v, dict) and isinstance(c.get(k), dict):
                c[k].update(v)
            else:
                c[k] = v
    except (OSError, ValueError):
        pass
    return c


def save_conf(c: dict) -> None:
    CONF_DIR.mkdir(parents=True, exist_ok=True)
    tmp = CONF.with_suffix(".tmp")
    tmp.write_text(json.dumps(c, indent=2))
    tmp.replace(CONF)


def run(args: list[str], timeout: float = 3) -> str:
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=timeout).stdout.strip()
    except Exception:  # noqa: BLE001
        return ""


# ---------------------------------------------------------------- private add-ons (optional)
def load_addons() -> list:
    """Modules from <app>/addons.local/<name>/addon.py, in name order. A broken add-on is skipped (logged to
    ~/.cache/edge-board/addons.log); the board itself never depends on one."""
    mods = []
    if not ADDONS_DIR.is_dir():
        return mods
    for d in sorted(ADDONS_DIR.iterdir()):
        f = d / "addon.py"
        if not f.is_file():
            continue
        try:
            spec = importlib.util.spec_from_file_location(f"edge_addon_{d.name.replace('-', '_')}", f)
            m = importlib.util.module_from_spec(spec)
            sys.path.insert(0, str(d))
            spec.loader.exec_module(m)
            m.ADDON_DIR = d
            for k, v in getattr(m, "DEFAULTS", {}).items():      # add-on settings defaults
                DEFAULTS.setdefault(k, v)
            mods.append(m)
        except Exception:  # noqa: BLE001
            CACHE.mkdir(parents=True, exist_ok=True)
            with open(CACHE / "addons.log", "a") as fh:
                fh.write(f"{time.strftime('%F %T')} {d.name}: not loaded\n{traceback.format_exc()}\n")
    return mods


# ---------------------------------------------------------------- sensors
class Sensors:
    def __init__(self):
        self._prev = None
        self.hw = {}
        for d in Path("/sys/class/hwmon").glob("hwmon*"):
            try:
                self.hw.setdefault((d / "name").read_text().strip(), d)
            except OSError:
                pass

    def _temp(self, chip: str, idx: int = 1):
        d = self.hw.get(chip)
        try:
            return round(int((d / f"temp{idx}_input").read_text()) / 1000, 1) if d else None
        except OSError:
            return None

    def cpu_load(self):
        f = [int(x) for x in Path("/proc/stat").read_text().split("\n", 1)[0].split()[1:]]
        idle, total = f[3] + f[4], sum(f)
        load = None
        if self._prev:
            dt, di = total - self._prev[1], idle - self._prev[0]
            load = round(100 * (1 - di / dt)) if dt else 0
        self._prev = (idle, total)
        return load

    def mem(self):
        m = {}
        for line in Path("/proc/meminfo").read_text().splitlines():
            k, v = line.split(":", 1)
            m[k] = int(v.split()[0])
        used = m["MemTotal"] - m["MemAvailable"]
        return round(used / 1048576, 1), round(m["MemTotal"] / 1048576, 1)

    def gpu(self):
        out = run(["nvidia-smi", "--query-gpu=temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw,fan.speed",
                   "--format=csv,noheader,nounits"])
        try:
            t, u, mu, mt, p, f = [x.strip() for x in out.splitlines()[0].split(",")]
            num = lambda s: None if s in ("", "[N/A]", "N/A") else float(s)  # noqa: E731
            return {"temp": num(t), "load": num(u), "vram_used": num(mu), "vram_total": num(mt),
                    "power": num(p), "fan": num(f)}
        except Exception:  # noqa: BLE001
            return None

    def read(self) -> dict:
        used, total = self.mem()
        return {
            "cpu": {"temp": self._temp("k10temp", 1) or self._temp("coretemp", 1), "load": self.cpu_load(),
                    "ccd1": self._temp("k10temp", 3), "ccd2": self._temp("k10temp", 4)},
            "gpu": self.gpu(),
            "ram": {"used": used, "total": total, "temp": self._temp("spd5118", 1)},
            "nvme": self._temp("nvme", 1),
        }


def audio_state() -> dict:
    en = ["env", "LC_ALL=C", "pactl"]             # English answers whatever the system language ("Mute: yes")
    vol = run(en + ["get-sink-volume", "@DEFAULT_SINK@"])
    pct = None
    for tok in vol.split():
        if tok.endswith("%"):
            pct = int(tok[:-1])
            break
    return {"volume": pct, "muted": "yes" in run(en + ["get-sink-mute", "@DEFAULT_SINK@"]),
            "mic_muted": "yes" in run(en + ["get-source-mute", "@DEFAULT_SOURCE@"])}


def mpris_players() -> list[str]:
    out = run(["gdbus", "call", "--session", "--dest", "org.freedesktop.DBus", "--object-path", "/org/freedesktop/DBus",
               "--method", "org.freedesktop.DBus.ListNames"])
    return [n.strip(" '") for n in out.strip("()[], \n").split(",") if "org.mpris.MediaPlayer2." in n]


def media(cmd: str) -> None:
    players = mpris_players()
    if not players:
        return
    target = players[0]
    for p in players:  # prefer the one that's playing
        st = run(["gdbus", "call", "--session", "--dest", p, "--object-path", "/org/mpris/MediaPlayer2", "--method",
                  "org.freedesktop.DBus.Properties.Get", "org.mpris.MediaPlayer2.Player", "PlaybackStatus"])
        if "Playing" in st:
            target = p
            break
    run(["gdbus", "call", "--session", "--dest", target, "--object-path", "/org/mpris/MediaPlayer2", "--method",
         f"org.mpris.MediaPlayer2.Player.{cmd}"])


def weather(conf: dict):
    loc = conf.get("weather", {})
    if not (loc.get("lat") and loc.get("lon")):
        return None
    unit = "fahrenheit" if loc.get("units", "F") == "F" else "celsius"
    q = urllib.parse.urlencode({"latitude": loc["lat"], "longitude": loc["lon"], "timezone": "auto",
                                "current": "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day",
                                "daily": "temperature_2m_max,temperature_2m_min,weather_code",
                                "forecast_days": 3, "temperature_unit": unit,
                                "wind_speed_unit": "mph" if unit == "fahrenheit" else "kmh"})
    try:
        with urllib.request.urlopen(f"https://api.open-meteo.com/v1/forecast?{q}", timeout=10) as r:
            d = json.load(r)
        d["place"] = loc.get("name", "")
        d["fetched"] = time.time()
        return d
    except Exception:  # noqa: BLE001
        return None


def geocode(name: str):
    q = urllib.parse.urlencode({"name": name, "count": 5, "language": "en", "format": "json"})
    try:
        with urllib.request.urlopen(f"https://geocoding-api.open-meteo.com/v1/search?{q}", timeout=10) as r:
            return json.load(r).get("results", [])
    except Exception:  # noqa: BLE001
        return []



# ---------------------------------------------------------------- cursor un-hide
_xt = None


def nudge_mouse() -> None:
    """Move the pointer 1 px and back through XTest (counts as a mouse, not touch)."""
    global _xt
    try:
        import ctypes
        if _xt is None:
            X = ctypes.CDLL("libX11.so.6")
            XT = ctypes.CDLL("libXtst.so.6")
            X.XOpenDisplay.restype = ctypes.c_void_p
            X.XOpenDisplay.argtypes = [ctypes.c_char_p]
            X.XFlush.argtypes = [ctypes.c_void_p]
            XT.XTestFakeRelativeMotionEvent.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]
            _xt = (X, XT, X.XOpenDisplay(None))
        X, XT, d = _xt
        if d:
            XT.XTestFakeRelativeMotionEvent(d, 1, 0, 0)
            XT.XTestFakeRelativeMotionEvent(d, -1, 0, 0)
            X.XFlush(d)
    except OSError:
        pass



# ---------------------------------------------------------------- game keys
_xk = None


def send_keys(seq: list[str], gap: float = 0.06, hold: float = 0.06) -> bool:
    """Press keys one after another (e.g. ["1", "F1", "F3"]) through XTest. The board never takes focus,
    so the keys go to whatever window has focus (the game). Each item may be a combo like "ctrl+s"."""
    global _xk
    import ctypes
    try:
        if _xk is None:
            X = ctypes.CDLL("libX11.so.6")
            XT = ctypes.CDLL("libXtst.so.6")
            X.XOpenDisplay.restype = ctypes.c_void_p
            X.XOpenDisplay.argtypes = [ctypes.c_char_p]
            X.XStringToKeysym.restype = ctypes.c_ulong
            X.XStringToKeysym.argtypes = [ctypes.c_char_p]
            X.XKeysymToKeycode.restype = ctypes.c_ubyte
            X.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
            X.XFlush.argtypes = [ctypes.c_void_p]
            XT.XTestFakeKeyEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
            _xk = (X, XT, X.XOpenDisplay(None))
        X, XT, d = _xk
        if not d:
            return False
        names = {"ctrl": "Control_L", "alt": "Alt_L", "shift": "Shift_L", "space": "space", "esc": "Escape",
                 "enter": "Return", "tab": "Tab", "backspace": "BackSpace"}
        for item in seq:
            codes = []
            for part in item.split("+"):
                ks = X.XStringToKeysym(names.get(part.lower(), part).encode())
                kc = X.XKeysymToKeycode(d, ks) if ks else 0
                if not kc:
                    return False
                codes.append(kc)
            for kc in codes:
                XT.XTestFakeKeyEvent(d, kc, 1, 0)
                X.XFlush(d)
                time.sleep(0.02)
            time.sleep(hold)          # games read the keyboard once per frame: a too-short press is never seen
            for kc in reversed(codes):
                XT.XTestFakeKeyEvent(d, kc, 0, 0)
                X.XFlush(d)
            time.sleep(gap)
        return True
    except OSError:
        return False


# ---------------------------------------------------------------- keyboard focus (low level)
_xf = None


def _xfocus_lib():
    global _xf
    import ctypes
    if _xf is None:
        X = ctypes.CDLL("libX11.so.6")
        X.XOpenDisplay.restype = ctypes.c_void_p
        X.XOpenDisplay.argtypes = [ctypes.c_char_p]
        X.XGetInputFocus.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_int)]
        X.XSetInputFocus.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
        X.XQueryTree.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_ulong),
                                 ctypes.POINTER(ctypes.POINTER(ctypes.c_ulong)), ctypes.POINTER(ctypes.c_uint)]
        X.XFree.argtypes = [ctypes.c_void_p]
        X.XFlush.argtypes = [ctypes.c_void_p]
        X.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
        _xf = (X, X.XOpenDisplay(None))
    return _xf


def keyboard_window() -> int:
    """The window that really gets key presses right now (X input focus), 0/1 = none/pointer-root."""
    import ctypes
    X, d = _xfocus_lib()
    w, r = ctypes.c_ulong(), ctypes.c_int()
    X.XGetInputFocus(d, ctypes.byref(w), ctypes.byref(r))
    return w.value


def keyboard_in(win: int) -> bool:
    """True if X input focus is on `win` or one of its child windows."""
    import ctypes
    X, d = _xfocus_lib()
    cur = keyboard_window()
    for _ in range(12):
        if cur == win:
            return True
        if cur in (0, 1):
            return False
        root, par, ch, n = ctypes.c_ulong(), ctypes.c_ulong(), ctypes.POINTER(ctypes.c_ulong)(), ctypes.c_uint()
        if not X.XQueryTree(d, cur, ctypes.byref(root), ctypes.byref(par), ctypes.byref(ch), ctypes.byref(n)):
            return False
        if ch:
            X.XFree(ch)
        if par.value in (0, root.value):
            return cur == win
        cur = par.value
    return False


def wake_window(win: int) -> None:
    """Send the window the "you are in front now" message (WM_TAKE_FOCUS) that the desktop sends on a click.
    Games running through Wine/Proton stop reading the keyboard after a touch on another screen, even though
    they still have it; this wakes them up without clicking anything in the game."""
    import ctypes

    class XClientMessageEvent(ctypes.Structure):
        _fields_ = [("type", ctypes.c_int), ("serial", ctypes.c_ulong), ("send_event", ctypes.c_int),
                    ("display", ctypes.c_void_p), ("window", ctypes.c_ulong), ("message_type", ctypes.c_ulong),
                    ("format", ctypes.c_int), ("data", ctypes.c_long * 5)]

    class XEvent(ctypes.Union):
        _fields_ = [("xclient", XClientMessageEvent), ("pad", ctypes.c_long * 24)]

    X, d = _xfocus_lib()
    X.XInternAtom.restype = ctypes.c_ulong
    X.XInternAtom.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int]
    X.XSendEvent.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_long, ctypes.POINTER(XEvent)]
    ev = XEvent()
    c = ev.xclient
    c.type, c.display, c.window, c.format = 33, d, win, 32          # ClientMessage
    c.message_type = X.XInternAtom(d, b"WM_PROTOCOLS", 0)
    c.data[0] = X.XInternAtom(d, b"WM_TAKE_FOCUS", 0)
    c.data[1] = 0                                                     # CurrentTime
    X.XSendEvent(d, win, 0, 0, ctypes.byref(ev))
    X.XSync(d, 0)


def give_keyboard_to(win_hex: str) -> bool:
    """Make `win` the active window AND give it the keyboard (a touch can leave the keyboard elsewhere even when
    the desktop still shows the game as active)."""
    win = int(win_hex, 16)
    if keyboard_in(win):
        wake_window(win)
        time.sleep(0.12)
        return True
    run(["wmctrl", "-i", "-a", win_hex])
    for _ in range(6):
        time.sleep(0.05)
        if keyboard_in(win):
            return True
    X, d = _xfocus_lib()
    X.XSetInputFocus(d, win, 2, 0)          # RevertToParent, CurrentTime
    X.XSync(d, 0)
    wake_window(win)
    time.sleep(0.12)
    return keyboard_in(win)


def dbg(text: str) -> None:
    if os.environ.get("EDGE_BOARD_DEBUG") or (CACHE / "DEBUG").exists():
        with open(CACHE / "taps.log", "a") as f:
            f.write(f"{time.strftime('%H:%M:%S')}   {text}\n")



# ---------------------------------------------------------------- mouse wall
class MouseWall:
    """Invisible one-way wall (X11 XFixes pointer barrier) along the Edge's border with the other screens.
    The mouse can't move onto the Edge; it can still leave it. Touch (an absolute device) isn't blocked.
    The wall exists only while this program runs (X removes it when the connection closes)."""

    NEG_X, NEG_Y, POS_X, POS_Y = 1 << 2, 1 << 3, 1 << 0, 1 << 1  # directions the pointer may still cross

    def __init__(self):
        import ctypes
        self.c = ctypes
        self.X = ctypes.CDLL("libX11.so.6")
        self.XF = ctypes.CDLL("libXfixes.so.3")
        self.X.XOpenDisplay.restype = ctypes.c_void_p
        self.X.XOpenDisplay.argtypes = [ctypes.c_char_p]
        self.X.XDefaultRootWindow.restype = ctypes.c_ulong
        self.X.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
        self.X.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
        self.XF.XFixesCreatePointerBarrier.restype = ctypes.c_ulong
        self.XF.XFixesCreatePointerBarrier.argtypes = [ctypes.c_void_p, ctypes.c_ulong] + [ctypes.c_int] * 6 + [ctypes.c_void_p]
        self.XF.XFixesDestroyPointerBarrier.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        self.d = self.X.XOpenDisplay(None)
        self.root = self.X.XDefaultRootWindow(self.d) if self.d else 0
        self.ids = []

    def set(self, edge, others) -> int:
        """edge = (x, y, w, h); others = the other monitors. Puts a wall on every shared border."""
        self.clear()
        if not self.d:
            return 0
        ex, ey, ew, eh = edge
        for (ox, oy, ow, oh) in others:
            lo, hi = max(ex, ox), min(ex + ew, ox + ow)  # horizontal overlap
            if hi > lo and oy + oh == ey:      # other screen above the Edge: block moving down
                self._add(lo, ey, hi, ey, self.NEG_Y)
            if hi > lo and ey + eh == oy:      # other screen below: block moving up
                self._add(lo, oy, hi, oy, self.POS_Y)
            lo, hi = max(ey, oy), min(ey + eh, oy + oh)  # vertical overlap
            if hi > lo and ox + ow == ex:      # screen to the left: block moving right
                self._add(ex, lo, ex, hi, self.NEG_X)
            if hi > lo and ex + ew == ox:      # screen to the right: block moving left
                self._add(ox, lo, ox, hi, self.POS_X)
        self.X.XSync(self.d, 0)
        return len(self.ids)

    def _add(self, x1, y1, x2, y2, allow):
        self.ids.append(self.XF.XFixesCreatePointerBarrier(self.d, self.root, x1, y1, x2, y2, allow, 0, None))

    def clear(self):
        if self.d:
            for b in self.ids:
                self.XF.XFixesDestroyPointerBarrier(self.d, b)
            self.X.XSync(self.d, 0)
        self.ids = []




# ---------------------------------------------------------------- game panel pages (edgepack://pack/<id>/...)
PACK_CSP = ("default-src 'self' 'unsafe-inline' data: blob:; script-src 'self' 'unsafe-inline'; connect-src 'self'; "
            "frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'")
MIME = {".html": "text/html", ".htm": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
        ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
        ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
        ".ttf": "font/ttf", ".txt": "text/plain", ".md": "text/plain", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav"}


# ---------------------------------------------------------------- window
class Board:
    def __init__(self, mode: str, addon_mods=(), addon_mode=None):
        self.mode = mode  # board | window | settings | games | an add-on's own mode
        self.conf = load_conf()
        self.sensors = Sensors()
        self.weather = None
        self.last_outside = None   # last pointer position outside the Edge (for pointer return)
        self.edge_rect = None
        self.shown = "board"                       # which page the board shows (the page tells us)
        self.board_off = 0                         # board's x offset inside the Edge (Discord docked on the left)
        self.packs = packs.Packs(GAMES_DIR)
        self.pack_open = None                      # the game panel pack on screen (dict) or None
        self.pack_auto = False                     # it opened by itself (closes by itself when the game stops)
        self.pack_state = {}                       # id -> running
        self.pending = None                        # a pack picked in the Game panels window, not installed yet
        self.addon_mods = list(addon_mods)
        self.addons = []
        for m in self.addon_mods:
            try:
                self.addons.append(m.create(self))
            except Exception:  # noqa: BLE001
                with open(CACHE / "addons.log", "a") as fh:
                    fh.write(f"{time.strftime('%F %T')} {m.__name__}: create failed\n{traceback.format_exc()}\n")

        ucm = WebKit2.UserContentManager()
        ucm.register_script_message_handler("edge")
        ucm.connect("script-message-received::edge", self.on_message)
        self.view = WebKit2.WebView.new_with_user_content_manager(ucm)
        s = self.view.get_settings()
        s.set_enable_developer_extras(False)
        s.set_allow_file_access_from_file_urls(True)
        self.view.set_background_color(Gdk.RGBA(0, 0, 0, 1))
        self.view.connect("context-menu", lambda *a: True)  # no right-click menu on the board

        titles = {"settings": "Edge Board settings", "games": "Edge Board: game panels"}
        pages = {"settings": APP_DIR / "board" / "settings.html", "games": APP_DIR / "board" / "games.html"}
        sizes = {"settings": (1280, 800), "games": (1400, 900)}
        if addon_mode:                              # e.g. an add-on's own customizer window
            titles[mode] = addon_mode.get("title", "Edge Board")
            pages[mode] = addon_mode["page"]
            sizes[mode] = tuple(addon_mode.get("size", (1280, 800)))
        self.win = Gtk.Window(title=titles.get(mode, "Edge Board"))
        self.win.connect("destroy", lambda *_a: (self.stop_addons(), Gtk.main_quit()))
        if mode in ("board", "window"):
            self.build_pack_view()
            ov = Gtk.Overlay()
            ov.add(self.view)
            ov.add_overlay(self.pack_view)
            ov.add_overlay(self.pack_bar)
            self.win.add(ov)
        else:
            self.win.add(self.view)
        self.view.load_uri(Path(pages.get(mode, APP_DIR / "board" / "index.html")).as_uri())

        if mode == "board":
            self.place_on_edge()
            Gdk.Display.get_default().connect("monitor-added", self.on_monitors_changed)
            Gdk.Display.get_default().connect("monitor-removed", self.on_monitors_changed)
            Gdk.Screen.get_default().connect("monitors-changed", self.on_monitors_changed)  # screens moved in Display settings
        else:
            self.win.set_default_size(*sizes.get(mode, (1280, 360)))
            if addon_mode and addon_mode.get("maximize"):
                self.win.maximize()
        self.win.show_all()
        if mode == "board" and self.edge_rect is None:   # no Edge yet: wait for it, never a strip across your main screen
            print("Edge screen not found: the board stays hidden until it is connected (other size? set \"output\" in the settings file)")
            self.win.hide()
        if mode in ("board", "window"):
            self.pack_view.hide()
            self.pack_bar.hide()
            GLib.timeout_add(2000, self.tick)
            GLib.timeout_add(2000, self.packs_tick)
            GLib.timeout_add(100, self.track_pointer)
            threading.Thread(target=self.weather_loop, daemon=True).start()
            for a in self.addons:
                if hasattr(a, "start"):
                    a.start()

    def stop_addons(self):
        for a in getattr(self, "addons", []):
            try:
                if hasattr(a, "stop"):
                    a.stop()
            except Exception:  # noqa: BLE001
                pass

    # -- game panel view: a SEPARATE web view with no message channel to the board. It can only load its own pack's
    #    files and call /<id>/api/press and /<id>/api/state (handled below), so a panel can't change settings or start apps.
    def build_pack_view(self):
        ctx = WebKit2.WebContext.get_default()
        if not getattr(Board, "_scheme", False):
            ctx.register_uri_scheme("edgepack", self.on_pack_request)
            Board._scheme = True
        ucm = WebKit2.UserContentManager()                       # no script message handlers at all
        self.pack_view = WebKit2.WebView.new_with_user_content_manager(ucm)
        s = self.pack_view.get_settings()
        s.set_enable_developer_extras(False)
        s.set_allow_file_access_from_file_urls(False)
        s.set_allow_universal_access_from_file_urls(False)
        s.set_javascript_can_open_windows_automatically(False)
        self.pack_view.set_background_color(Gdk.RGBA(0, 0, 0, 1))
        self.pack_view.connect("context-menu", lambda *a: True)
        self.pack_view.connect("decide-policy", self.on_pack_policy)
        self.pack_view.connect("touch-event", self.on_pack_touch)
        css = Gtk.CssProvider()
        css.load_from_data(b"""
            .edgebar button { background: #1a1a1a; color: #fff; border: 1px solid #333; border-radius: 12px;
                              font-weight: 700; font-size: 18px; min-width: 110px; min-height: 76px; box-shadow: none; }
            .edgebar button:active { background: #ff8a1f; color: #000; }""")
        Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        bar = Gtk.Box(spacing=10, halign=Gtk.Align.END, valign=Gtk.Align.START, margin_top=8, margin_end=10)
        bar.get_style_context().add_class("edgebar")
        self.pack_dock_btn = Gtk.Button(label="Dock")
        self.pack_dock_btn.connect("clicked", lambda *_a: self.bar_click("discord"))
        leave = Gtk.Button(label="Leave")
        leave.connect("clicked", lambda *_a: self.bar_click("leave"))
        bar.pack_start(self.pack_dock_btn, False, False, 0)
        bar.pack_start(leave, False, False, 0)
        bar.set_no_show_all(False)
        self.pack_bar = bar

    def bar_click(self, what):
        dev = Gtk.get_current_event_device()
        if dev is not None and dev.get_source() == Gdk.InputSource.TOUCHSCREEN and self.mode == "board":
            self.pointer_return()
        if what == "leave":
            self.close_pack("board")
        elif what == "discord":
            self.toggle_discord()

    def on_pack_touch(self, _w, ev):
        if ev.type == Gdk.EventType.TOUCH_END and self.mode == "board":
            self.pointer_return()
        return False

    def on_pack_policy(self, _v, decision, kind):
        if kind in (WebKit2.PolicyDecisionType.NAVIGATION_ACTION, WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION):
            uri = decision.get_navigation_action().get_request().get_uri()
            ok = self.pack_open and (uri.startswith(f"edgepack://pack/{self.pack_open['id']}/") or uri == "about:blank")
            if not ok or kind == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION:
                decision.ignore()
                return True
        return False

    def open_pack(self, pid: str, auto: bool = False):
        g = self.packs.get(pid)
        if not g or g.get("problems") or g["panel"].get("type") not in ("buttons", "page"):
            self.js("edgeToast", "This game panel can't be opened (check it in the Game panels window)")
            return
        self.pack_open, self.pack_auto = g, auto
        page = g["panel"].get("page") if g["panel"]["type"] == "page" else "index.html"
        self.pack_view.load_uri(f"edgepack://pack/{pid}/{page}")
        self.pack_view.show()
        self.pack_bar.show_all()
        self.shown = "pack:" + pid
        self.js("edgePackOpened", pid)

    def close_pack(self, to="board"):
        if not self.pack_open:
            return
        self.pack_open = None
        self.pack_view.hide()
        self.pack_bar.hide()
        self.pack_view.load_uri("about:blank")
        self.js("edgePackClosed", to)

    def on_pack_request(self, req):
        """Answers every edgepack:// request. Only the open panel's own files and its own api."""
        try:
            parts = urllib.parse.urlsplit(req.get_uri())
            path = urllib.parse.unquote(parts.path).lstrip("/")
            pid, _, rest = path.partition("/")
            if req.get_web_view() is not self.pack_view:
                return self._respond(req, 403, b"not allowed", "text/plain")
            if pid == "_":                                   # the board's helper files for panels
                f = {"panel-kit.js": "panel-kit.js", "icons.js": "icons.js"}.get(rest)
                if not f:
                    return self._respond(req, 404, b"not found", "text/plain")
                return self._respond(req, 200, (APP_DIR / "board" / f).read_bytes(), "text/javascript")
            g = self.pack_open
            if not g or pid != g["id"]:
                return self._respond(req, 403, b"not the open panel", "text/plain")
            if rest == "api/state":
                st = {"id": g["id"], "name": g["name"], "process": g["process"], "running": bool(self.pack_state.get(g["id"])), "fps": None}
                return self._respond(req, 200, json.dumps(st).encode(), "application/json")
            if rest == "api/keys":
                return self._respond(req, 200, json.dumps(sorted(packs.EVDEV)).encode(), "application/json")
            if rest == "api/press":
                q = dict(urllib.parse.parse_qsl(parts.query))
                if req.get_http_method() == "POST":
                    body = req.get_http_body()
                    if body is not None:
                        raw = body.read_bytes(65536, None).get_data() or b"{}"
                        try:
                            q.update(json.loads(raw.decode("utf-8", "replace")))
                        except ValueError:
                            pass
                keys, ms = str(q.get("keys", "")), q.get("ms", 100)

                def work(game=g):
                    try:
                        res = self.press_for_pack(game, keys, ms)
                    except Exception as e:  # noqa: BLE001  (e.g. libXtst missing: the panel must get an answer)
                        res = {"ok": False, "why": str(e)[:200]}
                    GLib.idle_add(lambda: (self._respond(req, 200, json.dumps(res).encode(), "application/json"), False)[1])
                threading.Thread(target=work, daemon=True).start()
                return None
            if rest == "game.json":
                game = {k: v for k, v in g.items() if k not in ("problems", "has_icon")}
                return self._respond(req, 200, json.dumps(game).encode(), "application/json")
            if g["panel"]["type"] == "buttons" and rest in ("", "index.html"):
                return self._respond(req, 200, (APP_DIR / "board" / "buttons-panel.html").read_bytes(), "text/html")
            rel = packs.safe_rel(rest or "index.html")
            base = (GAMES_DIR / g["id"]).resolve()
            f = (base / rel).resolve() if rel else None
            if not f or base not in f.parents or not f.is_file() or f.suffix.lower() not in packs.PAGE_EXT:
                return self._respond(req, 404, b"not found", "text/plain")
            return self._respond(req, 200, f.read_bytes(), MIME.get(f.suffix.lower(), "application/octet-stream"))
        except Exception as e:  # noqa: BLE001
            return self._respond(req, 500, str(e).encode(), "text/plain")

    @staticmethod
    def _respond(req, status, data: bytes, ctype: str):
        stream = Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(data))
        r = WebKit2.URISchemeResponse.new(stream, len(data))
        r.set_status(status, None)
        r.set_content_type(ctype)
        h = Soup.MessageHeaders.new(Soup.MessageHeadersType.RESPONSE)
        h.append("Content-Security-Policy", PACK_CSP)
        h.append("Cache-Control", "no-store")
        r.set_http_headers(h)
        req.finish_with_response(r)

    def press_for_pack(self, game: dict, keys: str, ms) -> dict:
        """Keys go ONLY to the pack's game, and only while it is the active window."""
        if not self.conf.get("game_keys", True):
            return {"ok": False, "why": "game keys are switched off in settings"}
        if not packs.parse_keys(keys):
            return {"ok": False, "why": "unknown key"}
        with packs.KEY_LOCK:                         # one press at a time, and the game is checked right before its own press
            return self._press_locked(game, keys, ms)

    def _press_locked(self, game: dict, keys: str, ms) -> dict:
        wid, _pid, _cls = packs.active_window()
        if not packs.game_in_front(game.get("process", "")):
            dbg(f"pack {game['id']}: {keys} refused (game not in front, active={wid})")
            return {"ok": False, "why": "game not in front"}
        if self.conf.get("wake_game", True) and wid:   # Wine/Proton games may ignore keys after a touch until woken
            try:
                wake_window(int(wid, 16))
                time.sleep(0.08)
            except Exception:  # noqa: BLE001
                pass
        try:
            ms = int(float(ms))
        except (TypeError, ValueError, OverflowError):
            ms = 100
        ok = packs.press(keys, ms)
        dbg(f"pack {game['id']}: {keys} ({ms} ms) sent={ok}")
        return {"ok": True} if ok else {"ok": False, "why": "couldn't press the key"}

    def once(self, name, work):
        """Run `work` in the background unless its last run is still going (a slow scan must not pile up or answer out of order)."""
        busy = self.__dict__.setdefault("_busy", set())
        if name in busy:
            return
        busy.add(name)

        def go():
            try:
                work()
            finally:
                busy.discard(name)
        threading.Thread(target=go, daemon=True).start()

    def packs_tick(self):
        self.once("packs", self._packs_bg)
        return True

    def _packs_bg(self):
        lst = self.packs.list()
        names = {}                                   # one /proc scan for all packs
        procs = [d.name for d in Path("/proc").iterdir() if d.name.isdigit()]
        allnames = set()
        for p in procs:
            allnames |= packs._names_of(p)
        state = {}
        for pid, g in lst.items():
            state[pid] = packs._matches(g["process"], allnames) if g["process"] else False
        names = [{"id": pid, "name": g["name"], "description": g["description"], "running": state[pid],
                  "type": g["panel"].get("type"), "ok": not g["problems"], "icon": self.pack_icon(pid) if g.get("has_icon") else None}
                 for pid, g in lst.items()]
        GLib.idle_add(self._packs_apply, lst, state, names)

    def _packs_apply(self, lst, state, names):
        prev, self.pack_state = self.pack_state, state
        auto_conf = self.conf.get("packs", {})
        for pid, run_now in state.items():
            was = prev.get(pid, False)
            auto = lst[pid].get("auto_open", True) and (auto_conf.get(pid) or {}).get("auto_open", True)
            if run_now and not was and auto and self.shown == "board" and self.conf.get("buttons", {}).get("games", True):
                self.open_pack(pid, auto=True)
        if self.pack_open and self.pack_auto and not state.get(self.pack_open["id"]):
            self.close_pack("board")                 # the game closed: back to the board
        key = json.dumps(names, sort_keys=True)
        if key != getattr(self, "_packs_sent", None):
            self._packs_sent = key
            self.js("edgePacks", names)
        return False

    def pack_icon(self, pid):
        import base64
        f = GAMES_DIR / pid / "icon.png"
        try:
            if f.stat().st_size < 2 * 2 ** 20:
                return "data:image/png;base64," + base64.b64encode(f.read_bytes()).decode()
        except OSError:
            pass
        return None

    # -- placement: frameless, no focus, on the Edge monitor
    def on_monitors_changed(self, *_a):
        # one screen change sends several signals: act once, when it has settled
        if getattr(self, "_mon_timer", None):
            GLib.source_remove(self._mon_timer)
        self._mon_timer = GLib.timeout_add(500, self._monitors_settled)

    def _monitors_settled(self):
        self._mon_timer = None
        g = self.find_edge_monitor()
        if not g:                                    # Edge off or unplugged: no stray strip, no invisible mouse wall
            self.edge_rect = None
            self.win.hide()
            self.apply_wall()
        else:
            self.win.show()
            self.edge_rect = (g.x, g.y, g.width, g.height)
            self.apply_width()
            self.apply_wall()
            # the touch mapping is tied to the screen's position, so redo it
            subprocess.Popen([str(BIN / "edge-touch"), "on"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return False

    def find_edge_monitor(self):
        disp = Gdk.Display.get_default()
        want = self.conf.get("output", "auto")
        mons = [disp.get_monitor(i) for i in range(disp.get_n_monitors())]
        for m in mons:
            if want not in ("auto", "", None) and m.get_model() == want:
                return m.get_geometry()
        for m in mons:
            g = m.get_geometry()
            if (g.width, g.height) == (2560, 720):
                return g
        return None

    def place_on_edge(self):
        g = self.find_edge_monitor()
        w = self.win
        w.set_decorated(False)
        w.set_type_hint(Gdk.WindowTypeHint.DOCK)
        w.set_accept_focus(False)      # tapping the board never steals focus from a game
        w.set_focus_on_map(False)
        w.set_skip_taskbar_hint(True)
        w.set_skip_pager_hint(True)
        w.stick()
        if g:
            self.edge_rect = (g.x, g.y, g.width, g.height)
            self.apply_width()
        else:
            w.set_default_size(2560, 720)
        self.wall = None
        self.apply_wall()

    def apply_wall(self):
        """Mouse wall on/off from the settings (key "mouse_wall")."""
        want = bool(self.conf.get("mouse_wall", True)) and self.edge_rect is not None and self.mode == "board"
        if not want:
            if getattr(self, "wall", None):
                self.wall.clear()
            return
        if self.wall is None:
            try:
                self.wall = MouseWall()
            except OSError:
                return
        disp = Gdk.Display.get_default()
        others = []
        for i in range(disp.get_n_monitors()):
            g = disp.get_monitor(i).get_geometry()
            r = (g.x, g.y, g.width, g.height)
            if r != self.edge_rect:
                others.append(r)
        self.wall.set(self.edge_rect, others)

    def apply_width(self):
        """Shrink the board when Discord is docked on part of the Edge."""
        if not self.edge_rect or self.mode != "board":
            return
        x, y, W, H = self.edge_rect
        docked = (CACHE / "discord-dock.state").exists()
        third = self.conf.get("discord_third", "right")
        w3 = W // 3
        if docked and third == "right":
            gx, gw = x, W - w3
        elif docked and third == "left":
            gx, gw = x + w3, W - w3
        elif docked:  # middle: keep the left third only
            gx, gw = x, w3
        else:
            gx, gw = x, W
        self.board_off = gx - x
        self.win.set_size_request(gw, H)
        self.win.resize(gw, H)
        self.win.move(gx, y)

    def edge_sizes(self) -> dict:
        """Board width with and without Discord docked (add-on customizers preview both)."""
        g = self.find_edge_monitor()
        W, H = (g.width, g.height) if g else (2560, 720)
        third = self.conf.get("discord_third", "right")
        return {"full": W, "docked": W // 3 if third == "middle" else W - W // 3, "height": H}

    # -- JS bridge
    def js(self, fn: str, data) -> None:
        script = f"window.{fn} && window.{fn}({json.dumps(data)});"
        if hasattr(self.view, "evaluate_javascript"):
            self.view.evaluate_javascript(script, -1, None, None, None, None, None)
        else:
            self.view.run_javascript(script, None, None, None)

    def push_all(self):
        docked = (CACHE / "discord-dock.state").exists()
        data = {"sensors": self.sensors.read(), "audio": audio_state(), "weather": self.weather,
                "conf": self.conf, "discord_docked": docked}
        self.js("edgeUpdate", data)
        self.pack_dock_label(docked)

    def pack_dock_label(self, docked):
        if hasattr(self, "pack_dock_btn"):
            self.pack_dock_btn.set_label("Undock" if docked else "Dock")
            self.pack_dock_btn.set_visible(self.conf.get("buttons", {}).get("discord_dock", True))

    def tick(self):
        self.once("tick", self._tick_bg)
        return True

    def _tick_bg(self):
        try:  # settings saved from the settings window -> pick them up
            mt = CONF.stat().st_mtime
        except OSError:
            mt = 0
        if mt != getattr(self, "_conf_mtime", None):
            first = not hasattr(self, "_conf_mtime")
            self._conf_mtime = mt
            if not first:
                self.conf = load_conf()
                GLib.idle_add(lambda: (self.apply_width(), self.apply_wall(), False)[2])
                if self.conf.get("widgets", {}).get("weather", True):
                    w = weather(self.conf)
                    if w:
                        self.weather = w
        state = CACHE / "discord-dock.state"
        docked = state.exists()
        if docked and self._dock_gone(state):         # Discord was closed (or you logged out) while docked: take the space back
            state.unlink(missing_ok=True)
            docked = False
        if docked != getattr(self, "_docked", None):  # docked/undocked from anywhere (button, shortcut, script)
            self._docked = docked
            GLib.idle_add(lambda: (self.apply_width(), self.pack_dock_label(docked), False)[2])
        data = {"sensors": self.sensors.read(), "audio": audio_state(), "weather": self.weather,
                "conf": self.conf, "discord_docked": docked}
        GLib.idle_add(lambda: (self.js("edgeUpdate", data), False)[1])

    @staticmethod
    def _dock_gone(state) -> bool:
        """The docked window no longer exists (a window hidden in the tray still does)."""
        try:
            wid = state.read_text().split()[0]
        except (OSError, IndexError):
            return True
        return "Width:" not in run(["xwininfo", "-id", wid]) and "Width:" in run(["xwininfo", "-root"])

    def weather_loop(self):
        while True:
            if self.conf.get("widgets", {}).get("weather", True):
                w = weather(self.conf)
                if w:
                    self.weather = w
            time.sleep(900)

    # -- pointer return: after a TOUCH on the board, put the mouse back where it was
    def track_pointer(self):
        if not self.edge_rect:
            return True
        seat = Gdk.Display.get_default().get_default_seat()
        _s, px, py = seat.get_pointer().get_position()
        x, y, w, h = self.edge_rect
        if not (x <= px < x + w and y <= py < y + h):
            self.last_outside = (px, py)
        return True

    def pointer_return(self):
        if self.conf.get("pointer_return", True) and self.last_outside:
            seat = Gdk.Display.get_default().get_default_seat()
            px, py = self.last_outside
            GLib.timeout_add(250, lambda: (seat.get_pointer().warp(Gdk.Screen.get_default(), px, py), False)[1])
        # Cinnamon (Muffin) hides the mouse cursor after any touch and sometimes doesn't show it again.
        # A 1-pixel fake MOUSE nudge (there and back) makes it visible again.
        if self.conf.get("cursor_unhide", True):
            GLib.timeout_add(400, lambda: (nudge_mouse(), False)[1])

    def toggle_discord(self):
        def go():
            run([str(BIN / "edge-discord-dock"), "toggle"], timeout=10)
            GLib.idle_add(lambda: (self.apply_width(), self.push_all(), False)[2])
        threading.Thread(target=go, daemon=True).start()

    def spawn(self, *args):
        subprocess.Popen([sys.executable, str(APP_DIR / "edge_board.py"), *args], start_new_session=True,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def addon_web(self, where: str) -> dict:
        out = {"css": [], "js": []}
        for m in self.addon_mods:
            w = (getattr(m, "WEB", {}) or {}).get(where) or {}
            for kind in ("css", "js"):
                out[kind] += [(m.ADDON_DIR / f).as_uri() for f in w.get(kind, [])]
        return out

    def on_message(self, _mgr, result):
        try:
            v = result.get_js_value() if hasattr(result, "get_js_value") else result
            msg = json.loads(v.to_json(0))
        except Exception:  # noqa: BLE001
            return
        a, arg = msg.get("action"), msg.get("arg")
        if os.environ.get("EDGE_BOARD_DEBUG") or (CACHE / "DEBUG").exists():  # tap log for troubleshooting
            with open(CACHE / "taps.log", "a") as f:
                f.write(f"{time.strftime('%H:%M:%S')} {a} {arg} touch={msg.get('touch')} type={msg.get('ptype')}\n")
        if msg.get("touch") and self.mode == "board":
            self.pointer_return()
        for ad in self.addons:                           # private add-ons get first look at their own messages
            try:
                if hasattr(ad, "on_message") and ad.on_message(a, arg, msg):
                    return
            except Exception:  # noqa: BLE001
                dbg(f"add-on error on {a}: {traceback.format_exc()}")
        if a == "hello":                                 # page asks which add-on files to load (none without add-ons)
            where = "settings" if self.mode == "settings" else "board"
            self.js("edgeAddons", self.addon_web(where))
        elif a == "ready":
            self.push_all()
            self._packs_sent = None
            for ad in self.addons:
                if hasattr(ad, "on_ready"):
                    ad.on_ready()
            if self.mode in ("board", "window"):
                self.packs_tick()
        elif a == "volume":
            if arg == "mute":
                run(["pactl", "set-sink-mute", "@DEFAULT_SINK@", "toggle"])
            else:
                step = int(self.conf.get("volume_step", 5))
                run(["pactl", "set-sink-volume", "@DEFAULT_SINK@", f"{'+' if arg == 'up' else '-'}{step}%"])
            self.js("edgeAudio", audio_state())
        elif a == "mic":
            run(["pactl", "set-source-mute", "@DEFAULT_SOURCE@", "toggle"])
            self.js("edgeAudio", audio_state())
        elif a == "media" and arg in ("PlayPause", "Next", "Previous"):
            threading.Thread(target=media, args=(arg,), daemon=True).start()
        elif a == "discord":
            self.toggle_discord()
        elif a == "page_shown" and isinstance(arg, str):
            self.shown = arg
            if not arg.startswith("pack") and self.pack_open:
                self.close_pack(arg)
        elif a == "games_info":                          # Games menu: each game's own icon (from add-ons)
            def gi_():
                info = {}
                for ad in self.addons:
                    if hasattr(ad, "games_info"):
                        try:
                            info.update(ad.games_info() or {})
                        except Exception:  # noqa: BLE001
                            pass
                GLib.idle_add(lambda: (self.js("edgeGamesInfo", info), False)[1])
            threading.Thread(target=gi_, daemon=True).start()
        elif a == "open_pack" and isinstance(arg, str):
            self.open_pack(arg)
        elif a == "games_manager":                       # "+ Install games" on the Edge: Game panels window on the main screen
            self.spawn("--games")
        elif a == "customize" and arg == "board":        # the normal board's card: open Edge Board settings
            self.spawn("--settings")
        elif a == "customize" and isinstance(arg, str) and arg.startswith("pack:"):
            self.spawn("--games", "--edit", arg[5:])
        elif a == "launch":
            for app in self.conf.get("launchers", []):
                if app.get("name") == arg and app.get("command"):
                    subprocess.Popen(shlex.split(app["command"]), start_new_session=True,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif a == "get_conf":
            self.js("edgeConf", {"conf": self.conf, "defaults": DEFAULTS})
        elif a == "save_conf" and isinstance(arg, dict):
            old_own = self.conf.get("touch_own_pointer", True)
            save_conf(arg)
            self.conf = load_conf()
            if self.conf.get("touch_own_pointer", True) != old_own:   # switch the touch pointer mode right away
                if not self.conf.get("touch_own_pointer", True):
                    run([str(BIN / "edge-touch"), "mpx-off"], timeout=10)
                run([str(BIN / "edge-touch"), "on"], timeout=10)
            self.js("edgeSaved", {"ok": True})
        elif a == "geocode" and isinstance(arg, str):
            threading.Thread(target=lambda: GLib.idle_add(
                lambda r=geocode(arg): (self.js("edgeGeocode", r), False)[1]), daemon=True).start()
        elif a == "reload_conf":
            self.conf = load_conf()
            self.apply_width()
            self.apply_wall()
            self.push_all()
        elif a and a.startswith("pack_") and self.mode == "games":
            self.games_window_action(a, arg)

    # -- the Game panels window (edge-board --games): install / make / remove / share
    def games_window_action(self, a, arg):
        P = self.packs
        if a == "pack_list":
            lst = P.list()
            for g in lst.values():
                g["icon"] = self.pack_icon(g["id"]) if g.get("has_icon") else None
            self.js("edgePackList", {"packs": list(lst.values()), "keys": sorted(packs.EVDEV, key=list(packs.EVDEV).index),
                                     "edit": getattr(self, "edit_id", None)})
            self.edit_id = None
        elif a == "pack_pick" and arg in ("zip", "folder"):
            self.pick_pack(arg)
        elif a == "pack_install":
            if not self.pending:
                return self.js("edgePackDone", {"ok": False, "why": "pick a pack first"})
            try:
                gid = P.install(self.pending)
                self.pending = None
                self.js("edgePackDone", {"ok": True, "id": gid, "what": "installed"})
            except (OSError, ValueError) as e:
                self.js("edgePackDone", {"ok": False, "why": str(e)})
        elif a == "pack_remove" and isinstance(arg, str):
            ok = P.remove(arg)
            self.js("edgePackDone", {"ok": ok, "id": arg, "what": "removed", "why": "" if ok else "not found"})
        elif a == "pack_share" and isinstance(arg, str):
            g = P.get(arg)
            if not g:
                return self.js("edgePackDone", {"ok": False, "why": "not found"})
            folder = Path(GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) or Path.home())
            safe = "".join(ch for ch in f"{g['name']} {g['version']}" if ch.isalnum() or ch in " .-_").strip() or g["id"]
            out = folder / f"{safe}.edgepanel.zip"
            try:
                P.export_zip(arg, out)
                shown = str(out).replace(str(Path.home()), "~", 1)
                self.js("edgePackDone", {"ok": True, "id": arg, "what": "shared", "file": shown})
            except (OSError, ValueError) as e:
                self.js("edgePackDone", {"ok": False, "why": str(e)})
        elif a == "pack_save" and isinstance(arg, dict):
            res = P.save(arg)
            res["what"] = "saved"
            self.js("edgePackDone", res)

    def pick_pack(self, kind):
        action = Gtk.FileChooserAction.SELECT_FOLDER if kind == "folder" else Gtk.FileChooserAction.OPEN
        dlg = Gtk.FileChooserDialog(title="Pick a game panel " + ("folder" if kind == "folder" else "(.zip)"),
                                    transient_for=self.win, action=action)
        dlg.add_buttons("Cancel", Gtk.ResponseType.CANCEL, "Open", Gtk.ResponseType.OK)
        if kind == "zip":
            f = Gtk.FileFilter()
            f.set_name("Game panel (.zip)")
            f.add_pattern("*.zip")
            dlg.add_filter(f)
        resp = dlg.run()
        path = dlg.get_filename()
        dlg.destroy()
        if resp != Gtk.ResponseType.OK or not path:
            return
        try:
            pack = self.packs.read(path)
        except (OSError, ValueError) as e:
            self.pending = None
            return self.js("edgePackPreview", {"ok": False, "why": str(e)})
        self.pending = pack
        exists = self.packs.get(pack["game"]["id"]) is not None
        self.js("edgePackPreview", {"ok": not pack["problems"], "game": pack["game"], "problems": pack["problems"],
                                    "files": [n for n, _ in pack["files"]][:200], "count": len(pack["files"]),
                                    "bytes": pack["bytes"], "replaces": exists})



def main():
    addon_mods = load_addons()
    addon_mode = None
    mode = ("settings" if "--settings" in sys.argv else "games" if "--games" in sys.argv
            else "window" if "--window" in sys.argv else "board")
    for m in addon_mods:                                   # an add-on's own windows (e.g. a customizer)
        for flag, spec in (getattr(m, "MODES", {}) or {}).items():
            if flag in sys.argv:
                mode, addon_mode = spec["mode"], dict(spec, page=m.ADDON_DIR / spec["page"])
    if mode == "board" and (CACHE / "OFF").exists():
        print("Edge Board is switched off (delete ~/.cache/edge-board/OFF or run: edge-board-switch on)")
        return
    CACHE.mkdir(parents=True, exist_ok=True)
    if mode == "board":  # single instance
        pidf = CACHE / "board.pid"
        try:
            old = int(pidf.read_text())
            cmd = Path(f"/proc/{old}/cmdline").read_bytes()
            if old != os.getpid() and b"edge_board" in cmd and b"--settings" not in cmd and b"--games" not in cmd:
                print("Edge Board is already running")
                return
        except (OSError, ValueError):
            pass
        pidf.write_text(str(os.getpid()))
    board = Board(mode, addon_mods, addon_mode)
    if mode == "games" and "--edit" in sys.argv:
        i = sys.argv.index("--edit")
        board.edit_id = sys.argv[i + 1] if i + 1 < len(sys.argv) else None
    import atexit
    import signal
    atexit.register(board.stop_addons)       # add-ons put anything they changed back (e.g. input devices)
    for sig in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
        signal.signal(sig, lambda *_a: (board.stop_addons(), Gtk.main_quit()))
    Gtk.main()
    packs.KEY_LOCK.acquire(timeout=3)       # a game key being held right now is let go first
    board.stop_addons()
    if mode == "board":
        (CACHE / "board.pid").unlink(missing_ok=True)


if __name__ == "__main__":
    sys.modules.setdefault("edge_board", sys.modules[__name__])   # add-ons: `import edge_board as core`
    main()
