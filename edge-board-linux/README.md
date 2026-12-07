# Edge Board for Linux

A touch widget board for the **Corsair XENEON EDGE** (14.5" 2560 × 720 touchscreen) on Linux, without iCUE:
clock, weather, PC stats, volume/mic/media buttons, app buttons, a Discord dock that makes room, and a **Games menu**
where you add your own game panels. Works with any small touchscreen.

![Edge Board on a XENEON EDGE](docs/board.png)

> [!IMPORTANT]
> **This project is "vibe coded".** Every line was written by an AI (**Claude**, by Anthropic). **redbat10** directed
> and tested it on his own PC. Nobody has reviewed the code line by line. That's why it is plain, readable source
> (Python, HTML, JavaScript, shell) with nothing compiled or hidden, so you, or an AI you trust, can check it yourself.

Free and public domain ([Unlicense](LICENSE): do whatever you want with it). No accounts, no ads, no telemetry.
Unofficial: not made by or affiliated with Corsair. Game panels use the **same pack format as the Windows Edge Board**,
so one panel works on both systems.

## Contents

- [What you get](#what-you-get)
- [Needs](#needs)
- [Install](#install)
- [Using it](#using-it)
- [Adding games](#adding-games)
- [Settings](#settings)
- [What runs (no surprises)](#what-runs-no-surprises)
- [Privacy](#privacy)
- [Safety](#safety)
- [Uninstall](#uninstall)
- [Troubleshooting](#troubleshooting)
- [Change it yourself](#change-it-yourself)

## What you get

| Feature | What it does | Switch |
|---|---|---|
| **Widgets** | Big clock with seconds, date, weather + 3-day forecast, CPU temp/load, GPU temp/load/VRAM/power, RAM use, RAM and SSD temperature | Settings › Widgets (each one) |
| **Buttons** | Volume − / mute / +, mic mute, media previous / play-pause / next (anything that supports media keys), your own app buttons | Settings › Buttons (each group) |
| **Discord dock** | One tap moves your real Discord window onto a third of the Edge (left, middle or right) and back. The board shrinks to make room. Discord's member list is hidden while docked and shown again after | Settings › Buttons and Behaviour, or `edge-discord-dock toggle` |
| **Games menu** | One card per installed game panel (green while that game runs). A panel opens by itself when its game starts and has **Leave** (and **Dock**) buttons in the corner | Settings › Buttons › Games |
| **Touch fix** | Touching the Edge registers on the Edge, not stretched across all your screens (the Linux default) | `edge-touch on` / `off` |
| **Doesn't steal focus** | The board never takes keyboard focus, so tapping it while gaming doesn't take you out of the game | always on |
| **Pointer return** | After you tap the board, the mouse jumps back to where it was (and the cursor is un-hidden, Cinnamon hides it after touch) | Settings › Behaviour |
| **Mouse wall** | Your mouse can't slide onto the Edge (an invisible one-way wall on the border). Touch still works | Settings › Behaviour |
| **Ctrl+Alt+E** | Jumps the mouse to the Edge; press again to jump back. Each screen remembers where the mouse was | System Settings › Keyboard › Shortcuts › Custom |
| **Separate touch pointer** (experimental) | Touch gets its own cursor, so tapping never moves your mouse | `edge-touch mpx-on` / `mpx-off` |
| **One master switch** | Everything off (and back on) in one go, including start at login | `edge-board-switch off` / `on` |

**The Games menu** with one example panel installed, and a game panel open (the board adds **Dock** and **Leave**
in the top-right corner on the Edge):

![Games menu](docs/games-menu.png)
![A game panel](docs/game-panel.png)

**Discord docked** on the right third (the Discord side here is a mock-up with made-up names; your real Discord appears there):

![Board with Discord docked (mock-up)](docs/board-discord.png)

## Needs

- **Linux with an X11 session** (Linux Mint Cinnamon's default). **Wayland is not supported**: it doesn't let a
  program map touch, place windows or press keys the way this needs.
- Python 3 with GTK 3 and WebKit2GTK 4.1, plus `xinput`, `xrandr`, `wmctrl`, `xwininfo`, `xprop`, `pactl`, `gdbus`.
  All of these come with **Linux Mint 22**. On other distributions the installer tells you the exact package names and
  command; it never installs anything itself.
- Optional: an NVIDIA card for the GPU tile (`nvidia-smi`). AMD and Intel CPUs both work.

## Install

Download the folder (or the zip from Releases and unzip it), open a terminal in it and run:

```bash
bash install.sh                 # install, and start at login
bash install.sh --no-autostart  # install only (start it yourself with: edge-board)
```

Everything goes in your home folder; no `sudo`, nothing system-wide:

| Where | What |
|---|---|
| `~/.local/share/edge-board/` | the program; your game panels in `games/` |
| `~/.local/bin/` | the commands (`edge-board`, `edge-touch`, `edge-discord-dock`, `edge-board-switch`, …) |
| `~/.config/edge-board/config.json` | your settings (created empty, never overwritten) |
| `~/.config/autostart/edge-board*.desktop` | start at login (skipped with `--no-autostart`) |
| `~/.local/share/applications/edge-board-*.desktop` | menu entries *Edge Board settings* and *Edge Board game panels* |
| Cinnamon custom shortcut | Ctrl+Alt+E for the mouse switch |

Then run `edge-board` (or log out and in). Open **Edge Board settings** from the menu to set your town for the weather.

Tip: in System Settings › Display, place the Edge so only its **corner** touches your main screen. The mouse then can't
wander onto it by accident, Ctrl+Alt+E still gets you there, and you don't need the mouse wall.

## Using it

| Command | What it does |
|---|---|
| `edge-board` | Show the board on the Edge |
| `edge-board --settings` | Settings window on your main screen (menu: *Edge Board settings*) |
| `edge-board --games` | Game panels window: install, make, remove, share (menu: *Edge Board game panels*) |
| `edge-board --window` | The board as a normal window (for trying it on any screen) |
| `edge-board-switch off` / `on` / `status` | Master switch for everything |
| `edge-touch on` / `off` / `mpx-on` / `mpx-off` / `status` | Touch handling |
| `edge-discord-dock toggle` / `on` / `off` / `status` | Dock Discord (also works from a keyboard shortcut) |
| `edge-pointer-switch` (Ctrl+Alt+E) | Mouse to the Edge and back |
| `edge-pointer-home` | Mouse to the middle of your main screen |

On the Edge: **Games** on the button row opens the Games menu. Tap a card to open that panel; **Leave** goes back to
the board. **Customize** on the *Edge Board* card opens the settings; on a button panel's card it opens the panel maker.

Discord: hide its member list once with the "people" icon at the top of a channel if you like; the dock also hides it
for you while docked (Settings › Behaviour).

## Adding games

A **game panel** is what the Edge shows while you play: buttons that press the game's keys. Each game is a **pack**:
a folder with a `game.json` in it, shared as a `.zip`. **Full guide, the format, and a prompt to have an AI make one:
[GAME-PANELS.md](GAME-PANELS.md).**

| You want | Do this |
|---|---|
| A friend's panel (.zip) | Games › **+ Install games** › **Install a game panel (.zip)…**, read what it does, **Install** |
| Buttons for a game, no code | Games › + Install games › **+ Make a new panel** |
| Your own design | Copy `templates/example-pack`, edit `index.html`, then **Install from a folder…** |
| An AI to build it | Give it [GAME-PANELS.md](GAME-PANELS.md) and the prompt at the bottom |
| Share yours | Game panels window › **Share…** (saves a zip in Downloads) |
| Remove one | Game panels window › **Remove** |

Panels made for the **Windows** Edge Board work here too (button and web page panels). For a Steam game that runs
through **Proton**, the Windows `.exe` name in the pack is found on Linux as well. Panels that start their own program
(`"type": "url"`) are Windows-only and are refused here.

## Settings

`edge-board --settings` (menu *Edge Board settings*), saved to `~/.config/edge-board/config.json`. Every widget and
button group has its own switch. Also: accent colour, 12/24-hour clock, which third Discord docks on, volume step,
weather town and °F/°C, your app buttons (name, icon, command), mouse wall, pointer return, cursor un-hide, the
experimental touch pointer, whether game panels may press keys at all, and "wake the game" (helps Proton games accept
keys after a touch). Settings you don't see in the window (`output`, `touch_name`) are in `config.default.json`.

## What runs (no surprises)

- **One program** (`edge_board.py`) runs while the board is shown. It reads sensor files, asks `nvidia-smi` for GPU
  numbers every 2 seconds, checks the process list every 2 seconds for the games your panels watch, and fetches the
  weather every 15 minutes. Nothing else runs in the background.
- **No network server, no open ports.** The board page talks to the program through WebKit's built-in message channel.
  Game panel pages are served from inside the program too (a private `edgepack://` address, not a network port).
- `edge-touch`, `edge-discord-dock`, `edge-pointer-switch` and friends are small scripts that run once when used and exit.
- At login (if you chose autostart): `edge-touch on`, then `edge-board`. Turn that off with `edge-board-switch off`.
- Started with `edge-board-switch on`, the board runs in its own systemd user scope, so restarting whatever started it
  doesn't take the board down.

## Privacy

- The only thing sent over the internet is your town's latitude/longitude to **open-meteo.com** (free, no account),
  and the town name when you search for it in settings. Turn the weather widget off and nothing is sent at all.
- No telemetry, no logs of what you do. A tap log exists only if you create `~/.cache/edge-board/DEBUG` yourself.
- **Share…** leaves your PC's own paths out of the shared zip.

## Safety

- **Keys only go to the panel's own game, only while that game is the active window.** Otherwise the panel shows
  "game not in front" and nothing is pressed. The board checks the active window's program (and its command line,
  for Proton games) right before every press.
- **Windows/Super keys are never sent**, and only normal game keys are allowed (letters, numbers, F1-F12, numpad,
  arrows, Ctrl/Shift/Alt …).
- **Panels can't start programs or change the board.** A panel runs in its own separate web view with no access to the
  board's controls; it can only load its own files and ask for "press these keys in my game" or "is my game
  running". Internet access from a panel is blocked.
- **Installing shows you what's inside first** (game, number of files, size, problems). Packs with programs, scripts,
  links, odd file names or paths that try to leave the pack folder are refused.
- Panels that start their own program (Windows `"type": "url"`) are refused on Linux.
- Not allowed as a panel's game: shells, terminals, browsers, Discord, editors, file managers, Steam itself.
- Online games: use keys the game lets you bind, one action per tap. Panels don't automate anything; check your game's
  rules if you're unsure.

## Uninstall

```bash
bash ~/.local/share/edge-board/uninstall.sh           # keeps your settings and game panels
bash ~/.local/share/edge-board/uninstall.sh --purge   # removes them too
```

It stops the board, puts touch and Discord back to normal, removes the Ctrl+Alt+E shortcut, the menu entries, the
autostart entries, the commands and the program.

## Troubleshooting

| Problem | Fix |
|---|---|
| Board doesn't appear | Run `edge-board` in a terminal to see the error; `edge-board-switch status` (is the switch OFF?) |
| Touch lands on the wrong screen | `edge-touch status` should show the Edge's output. With another resolution or two 2560 × 720 screens, set `"output": "<name from xrandr>"` in `~/.config/edge-board/config.json` |
| "no touch device named …" | Your touch controller has another name: `xinput list`, then set `"touch_name"` in the config |
| Mouse cursor vanishes after touching the Edge | Cinnamon hides it after touch; the board nudges the mouse 1 px after each tap (Settings › Behaviour). Moving the mouse also brings it back |
| A tap counts twice | Handled: Linux sends a touch and an emulated click for each tap; the board ignores the echo. Tap log: `touch ~/.cache/edge-board/DEBUG`, read `~/.cache/edge-board/taps.log` |
| Panel says "game not in front" | Click into the game once (it must be the active window). Check the pack's `process` name is right: `ps -eo comm,args \| grep -i <game>` while it runs |
| Game panel card never turns green | Same: the `process` name doesn't match. For Proton games use the Windows `.exe` name |
| Keys reach the game but it ignores them | Some Proton/Wine games stop reading keys after a touch on another screen; keep **Wake the game** on (Settings). Make sure the key is bound in the game |
| Install says "file type not allowed" | The pack contains programs or scripts. Only html/js/css/json/images/fonts/sounds/txt/md are allowed |
| Weather says "Set your town" | Settings › Weather › type your town › Find › pick it › Save |
| Media buttons do nothing | Only players with media-key support (MPRIS) respond: Spotify, browsers, VLC, most music apps |
| Separate touch pointer acts oddly | `edge-touch mpx-off` (experimental; plain `edge-touch on` always works) |
| Something else is wrong | `edge-board-switch off` puts everything back to normal |

Tests (for people changing the code): `python3 -m unittest discover -s tests -v` checks the pack rules (no screen
needed); `python3 tests/test_keys_x11.py` checks key sending with two stand-in windows on an X11 desktop (it moves
focus between them for ~25 s, so don't type meanwhile).

## Change it yourself

Give an AI helper this README and the file you want changed. Good requests: "add a tile for X to `board/index.html`
and fill it from `edge_board.py`", "add a button that runs `<command>`" (or just use Settings › App buttons). Keep the
rules: no network server, nothing running in the background, every new feature gets a switch in `config.default.json`
and `settings.html`.

| File | Job |
|---|---|
| `edge_board.py` | GTK window with a WebKit view, as a "dock" window without input focus on the 2560 × 720 monitor. Sensors (`/sys/class/hwmon`, `/proc`, `nvidia-smi`), volume (`pactl`), media (MPRIS over `gdbus`), weather (open-meteo), mouse wall (XFixes), pointer return, the game panel view and its `edgepack://` pages |
| `packs.py` | Game panel packs: checking, installing, removing, sharing; key names → key codes; "is the game running / in front"; pressing keys (XTest) |
| `board/index.html`, `board.css`, `board.js`, `icons.js` | The board page: tiles, buttons, Games menu |
| `board/settings.html` | Settings window |
| `board/games.html` | Game panels window (install, panel maker, remove, share) |
| `board/buttons-panel.html`, `board/panel-kit.js` | The page for button panels, and the helper every panel page uses (same API as Windows) |
| `bin/edge-touch` | `xinput map-to-output` for the touchscreen; MPX for the separate pointer |
| `bin/edge-discord-dock`, `bin/edge-discord-members` | Move Discord onto the Edge and back (`wmctrl`, `xwininfo`); hide/show its member list |
| `bin/edge-board-switch` | Master on/off: board, touch, Discord, autostart |
| `bin/edge-pointer-switch`, `bin/edge-pointer-home` | Mouse to the Edge and back / to the main screen |
| `templates/example-pack/` | A web page panel to copy |
| `tests/` | Pack rule tests and the X11 key test with stand-in windows |
| `config.default.json` | Default settings; your changes go to `~/.config/edge-board/config.json` |

Your own private extras: the board also loads optional add-ons from `~/.local/share/edge-board/addons.local/<name>/addon.py`
if that folder exists (copied there by `install.sh` from an `addons.local/` folder next to it). They're for code you
don't want to share; the board runs the same without them.

## Credits and licence

Public domain under the [Unlicense](LICENSE). Uses only what Linux already provides: GTK 3 and WebKit2GTK (LGPL),
X11 / XTest / XFixes, `wmctrl`, `xinput`. Weather data by [Open-Meteo](https://open-meteo.com) (CC BY 4.0).
XENEON and iCUE are trademarks of Corsair; this project is not affiliated with Corsair.
