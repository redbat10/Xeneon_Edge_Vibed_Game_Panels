#!/usr/bin/env bash
# Edge Board uninstaller. Puts touch and Discord back to normal and removes every file the installer made.
#   bash uninstall.sh           keep your settings (~/.config/edge-board) and game panels
#   bash uninstall.sh --purge   remove your settings and game panels too
set -uo pipefail
export DISPLAY="${DISPLAY:-:0}"
APP="$HOME/.local/share/edge-board"
BIN="$HOME/.local/bin"
CACHE="$HOME/.cache/edge-board"

echo "== Stopping Edge Board and restoring touch/Discord"
if [ -x "$APP/bin/edge-board-switch" ]; then
  "$APP/bin/edge-board-switch" off >/dev/null 2>&1
fi

for f in "$APP"/addons.local/*/uninstall.sh; do  # private add-ons undo their own changes first (if any are installed)
  [ -f "$f" ] && bash "$f"
done
for f in "$APP"/addons.local/*/menu/*.desktop; do [ -f "$f" ] && rm -f "$HOME/.local/share/applications/$(basename "$f")"; done

echo "== Removing files"
for l in "$BIN"/*; do  # every command that points into the app, add-ons' commands too
  [ -L "$l" ] || continue
  case "$(readlink "$l")" in "$APP"/*) rm -f "$l" ;; esac
done
rm -f "$BIN/edge-board" "$BIN/edge-touch" "$BIN/edge-discord-dock" "$BIN/edge-board-switch" "$BIN/edge-pointer-home" "$BIN/edge-pointer-switch" "$BIN/edge-discord-members"
if gsettings list-schemas 2>/dev/null | grep -x org.cinnamon.desktop.keybindings >/dev/null; then  # remove the Ctrl+Alt+E shortcut
  list=$(gsettings get org.cinnamon.desktop.keybindings custom-list)
  if echo "$list" | grep -q custom-edge-board; then
    new=$(/usr/bin/python3 -c "import ast,sys; l=ast.literal_eval(sys.argv[1].replace('@as ','')); print([x for x in l if x!='custom-edge-board'])" "$list")
    gsettings set org.cinnamon.desktop.keybindings custom-list "$new"
    gsettings reset-recursively org.cinnamon.desktop.keybindings.custom-keybinding:/org/cinnamon/desktop/keybindings/custom-keybindings/custom-edge-board/ 2>/dev/null
  fi
fi
rm -f "$HOME/.config/autostart/edge-board.desktop" "$HOME/.config/autostart/edge-board-touch.desktop"
rm -f "$HOME/.local/share/applications/edge-board-settings.desktop" "$HOME/.local/share/applications/edge-board-games.desktop"
rm -rf "$CACHE"
if [ "${1:-}" = "--purge" ]; then
  rm -rf "$APP" "$HOME/.config/edge-board"
  echo "Settings and game panels removed too."
else
  # keep your game panels (games/); remove everything else of the app
  find "$APP" -mindepth 1 -maxdepth 1 ! -name games -exec rm -rf {} + 2>/dev/null
  rmdir "$APP/games" "$APP" 2>/dev/null || true
  echo "Your settings (~/.config/edge-board) and game panels (~/.local/share/edge-board/games) are kept."
  echo "Run with --purge to remove them too."
fi
echo "Edge Board is uninstalled."
