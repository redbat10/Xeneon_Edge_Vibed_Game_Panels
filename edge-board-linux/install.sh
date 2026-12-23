#!/usr/bin/env bash
# Edge Board installer (user-level: no sudo, nothing outside your home folder). Public domain (Unlicense).
#
#   bash install.sh                 install + start at login
#   bash install.sh --no-autostart  install only; start it yourself with: edge-board
#
# Puts:  ~/.local/share/edge-board/       the app
#        ~/.local/bin/edge-board, edge-touch, edge-discord-dock, edge-board-switch, edge-pointer-home, edge-pointer-switch
#        Cinnamon shortcut Ctrl+Alt+E -> edge-pointer-switch (mouse to the Edge and back)
#        ~/.config/autostart/edge-board*.desktop   (unless --no-autostart)
#        ~/.local/share/applications/edge-board-settings.desktop  (menu entry "Edge Board settings")
#        ~/.local/share/applications/edge-board-games.desktop     (menu entry "Edge Board game panels")
#        ~/.local/share/edge-board/games/   your game panels (kept when you reinstall)
#        ~/.config/edge-board/config.json  (your settings; created empty, never overwritten)
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
APP="$HOME/.local/share/edge-board"
BIN="$HOME/.local/bin"
AUTO="$HOME/.config/autostart"
MENU="$HOME/.local/share/applications"
CONF="$HOME/.config/edge-board"
AUTOSTART=1
[ "${1:-}" = "--no-autostart" ] && AUTOSTART=0

echo "== Checking what Edge Board needs (nothing is installed by this script)"
missing=()
/usr/bin/python3 -c 'import gi; gi.require_version("Gtk","3.0"); gi.require_version("WebKit2","4.1"); from gi.repository import Gtk, WebKit2' 2>/dev/null \
  || missing+=(python3-gi gir1.2-webkit2-4.1)
for c in xinput xrandr wmctrl xwininfo xprop pactl gdbus; do
  command -v "$c" >/dev/null || case $c in
    xinput) missing+=(xinput) ;; xrandr|xwininfo|xprop) missing+=(x11-xserver-utils x11-utils) ;;
    wmctrl) missing+=(wmctrl) ;; pactl) missing+=(pulseaudio-utils) ;; gdbus) missing+=(libglib2.0-bin) ;; esac
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "Missing: ${missing[*]}"
  echo "Install them yourself (preview first):  apt-get -s install ${missing[*]}   then   sudo apt install ${missing[*]}"
  exit 1
fi
[ "${XDG_SESSION_TYPE:-x11}" = "x11" ] || echo "Note: you're on ${XDG_SESSION_TYPE}. Touch mapping and docking need an X11 session."
echo "OK"

echo "== Copying the app to $APP"
mkdir -p "$APP" "$BIN" "$CONF"
rm -rf "$APP/board" "$APP/bin" "$APP/templates" "$APP/__pycache__"
cp -r "$SRC/board" "$SRC/bin" "$SRC/templates" "$APP/"
cp "$SRC/edge_board.py" "$SRC/packs.py" "$SRC/config.default.json" "$SRC/README.md" "$SRC/GAME-PANELS.md" "$SRC/LICENSE" "$SRC/uninstall.sh" "$APP/"
chmod +x "$APP/edge_board.py" "$APP/bin/"* "$APP/uninstall.sh"
for t in edge-touch edge-discord-dock edge-board-switch edge-pointer-home edge-pointer-switch edge-discord-members; do ln -sf "$APP/bin/$t" "$BIN/$t"; done
mkdir -p "$APP/games"
# Optional private add-ons (your own code, never shared): <source>/addons.local/<name>/ is copied as-is when present.
if [ -d "$SRC/addons.local" ]; then
  rm -rf "$APP/addons.local"
  cp -r "$SRC/addons.local" "$APP/"
  find "$APP/addons.local" \( -name '__pycache__' -o -name '*.exe' \) -prune -exec rm -rf {} + 2>/dev/null || true
  for f in "$APP"/addons.local/*/bin/*; do [ -f "$f" ] && chmod +x "$f" && ln -sf "$f" "$BIN/$(basename "$f")"; done
  echo "   add-ons: $(ls "$APP/addons.local" | tr '\n' ' ')"
fi
cat > "$BIN/edge-board" <<EOF
#!/usr/bin/env bash
exec /usr/bin/python3 "$APP/edge_board.py" "\$@"
EOF
chmod +x "$BIN/edge-board"
[ -f "$CONF/config.json" ] || echo '{}' > "$CONF/config.json"

echo "== Menu entry"
mkdir -p "$MENU"
cat > "$MENU/edge-board-settings.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Edge Board settings
Comment=Switch XENEON EDGE widgets and buttons on or off
Exec=$BIN/edge-board --settings
Icon=preferences-desktop-display
Categories=Settings;
EOF
cat > "$MENU/edge-board-games.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Edge Board game panels
Comment=Install, make, remove and share game panels for the Edge Board
Exec=$BIN/edge-board --games
Icon=input-gaming
Categories=Game;Settings;
EOF
for f in "$APP"/addons.local/*/menu/*.desktop; do [ -f "$f" ] && sed "s|@BIN@|$BIN|g" "$f" > "$MENU/$(basename "$f")"; done

echo "== Shortcut Ctrl+Alt+E = jump the mouse between the main screen and the Edge (Cinnamon)"
KB=/org/cinnamon/desktop/keybindings/custom-keybindings/custom-edge-board/
if gsettings list-schemas | grep -x org.cinnamon.desktop.keybindings >/dev/null; then
  # Fill in the shortcut FIRST: Cinnamon reads keys + command only when custom-list changes.
  gsettings set org.cinnamon.desktop.keybindings.custom-keybinding:$KB name "Edge Board: mouse between main screen and Edge"
  gsettings set org.cinnamon.desktop.keybindings.custom-keybinding:$KB command "$BIN/edge-pointer-switch"
  gsettings set org.cinnamon.desktop.keybindings.custom-keybinding:$KB binding "['<Primary><Alt>e']"
  list=$(gsettings get org.cinnamon.desktop.keybindings custom-list)
  # Rewrite the list (without, then with our entry) so Cinnamon reloads it even on a reinstall.
  without=$(/usr/bin/python3 -c "import ast,sys; l=ast.literal_eval(sys.argv[1].replace('@as ','')); print([x for x in l if x!='custom-edge-board'])" "$list")
  with=$(/usr/bin/python3 -c "import ast,sys; l=ast.literal_eval(sys.argv[1]); l.append('custom-edge-board'); print(l)" "$without")
  gsettings set org.cinnamon.desktop.keybindings custom-list "$without"
  sleep 0.5
  gsettings set org.cinnamon.desktop.keybindings custom-list "$with"
  echo "OK (change it in System Settings > Keyboard > Shortcuts > Custom)"
else
  echo "Not Cinnamon: bind '$BIN/edge-pointer-switch' to a key in your desktop's keyboard settings yourself."
fi

if [ $AUTOSTART = 1 ]; then
  echo "== Start at login"
  mkdir -p "$AUTO"
  cat > "$AUTO/edge-board-touch.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Edge Board touch fix
Comment=Keep XENEON EDGE touches on the Edge
Exec=$BIN/edge-touch on
X-GNOME-Autostart-enabled=true
X-GNOME-Autostart-Delay=3
EOF
  cat > "$AUTO/edge-board.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Edge Board
Comment=Widget board on the XENEON EDGE
Exec=$BIN/edge-board
X-GNOME-Autostart-enabled=true
X-GNOME-Autostart-Delay=6
EOF
else
  rm -f "$AUTO/edge-board-touch.desktop" "$AUTO/edge-board.desktop"   # from an earlier install
  echo "== Not starting at login"
fi

echo
echo "Installed. Commands:"
echo "  edge-board                 show the board on the Edge"
echo "  edge-board --settings      settings (or the menu entry 'Edge Board settings')"
echo "  edge-board --games         game panels: install, make, remove, share"
echo "  edge-board-switch off|on   one switch for everything"
echo "  edge-touch on|off|mpx-on|mpx-off|status"
echo "  edge-discord-dock toggle"
echo "  Ctrl+Alt+E                 mouse to the Edge and back (edge-pointer-switch)"
echo "Uninstall: bash $APP/uninstall.sh"
