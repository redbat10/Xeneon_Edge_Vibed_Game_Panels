#!/usr/bin/python3
"""A stand-in "game" window for the key tests: an empty window that writes every key it receives to a log file.
Never test key sending against real programs or editors. Usage: standin_window.py <log file> <window title>"""
import sys
import time

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gdk, Gtk  # noqa: E402

log = open(sys.argv[1], "a", buffering=1)
w = Gtk.Window(title=sys.argv[2])
w.set_default_size(420, 160)
w.add(Gtk.Label(label=sys.argv[2] + "\n(key test stand-in: closes by itself)"))


def key(_w, ev, kind):
    log.write(f"{time.monotonic():.3f} {kind} {ev.hardware_keycode} {Gdk.keyval_name(ev.keyval)}\n")
    return True


w.connect("key-press-event", key, "down")
w.connect("key-release-event", key, "up")
w.connect("destroy", Gtk.main_quit)
w.show_all()
Gtk.main()
