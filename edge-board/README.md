# Edge Board

A board for a small touchscreen next to your monitor: clock, weather, PC stats, sound and media buttons, a Discord dock,
and a **Games menu** with a touch panel for each game. Made for the **Corsair XENEON EDGE** (2560×720), works on
**any size** of mini touchscreen. Replaces iCUE's Edge widgets; iCUE isn't needed.

Free and public domain (Unlicense: do whatever you want with it), no accounts, no ads. Prefer iCUE? Use our tiles and buttons **inside** iCUE instead (see
**Using it with iCUE**). Nothing leaves your PC except your town's coordinates, sent to open-meteo.com
for the weather. Unofficial fan project, not affiliated with Corsair, Elgato, Discord or any game maker.

## What you get

- **Top row:** CPU (temperature, load, CCD1/CCD2) · Clock (time, date, weather now + 3 days) · GPU (temperature, load,
  VRAM, power/fan) · System (RAM used, RAM and SSD temperature). Small screens show fewer tiles.
- **Button row:** volume − / mute / + · mic mute · media previous / play-pause / next · **Dock** (Discord) · **Games** ·
  your app buttons (Discord, Files, Terminal, Steam to start with).
- **Games menu:** a card per game. Its panel opens by itself when the game starts and goes away when it closes.
  **+ Install games** adds panels other people made, or makes your own in a few minutes (no code needed).
  Star Citizen is built in (it uses the separate *SC Edge MFD* package).
- **Settings** for everything, including which screen, brightness and contrast.

## Needs

- Windows 10 or 11.
- A touchscreen (any size). A plain extra monitor works too, with mouse clicks.
- Google Chrome or Microsoft Edge (Edge comes with Windows). It only draws the board.
- Node.js is included (`runtime\node.exe`). Nothing else to download.
- Optional, for CPU/RAM/SSD temperatures: LibreHardwareMonitor (see **Temperatures**).

## Install (5 minutes)

1. Unzip `Edge-Board.zip` anywhere (Downloads is fine).
2. Double-click **INSTALL.cmd**. It asks two questions first, shows exactly what it will do, and only then does it:

   **A. How do you want to use the Edge?**

   | Choice | You get | Installs |
   |---|---|---|
   | 1. Edge Board | Our board is the screen. It shrinks to make room when Discord docks. | the Edge Board (your user profile, no admin) |
   | 2. iCUE + our tiles | iCUE keeps the screen with our board's look as iCUE widgets; our board only pops up for the Games menu and game panels | the Edge Board (for buttons + game panels) |
   | 3. iCUE + our buttons | Your own iCUE layout plus our Discord + Games buttons | the Edge Board (for the buttons) |
   | 4. Just our tiles in iCUE | Clock/weather, CPU, GPU, System tiles inside iCUE | **nothing**: it only opens the widget files |

   **B. Temperatures and FPS** (choice 1 only; in iCUE, iCUE shows them itself): none / use what's already on the PC /
   LibreHardwareMonitor / LibreHardwareMonitor + PresentMon / HWiNFO. See **Temperatures and FPS**. Nothing is
   downloaded or installed unless you pick it, and all admin steps happen in one admin prompt.

3. Choice 1: the board appears on your touchscreen. Open **Start Menu › Edge Board › Edge Board settings** and set your
   town for the weather. Choices 2-4: import the widgets in iCUE (see **Using it with iCUE**).
4. Wrong screen? Settings › **Touchscreen**: pick it. Touch lands on the wrong screen? That's a Windows setting:
   Control Panel › **Tablet PC Settings** › **Setup** and touch the screen it asks for.

Updating: run the new INSTALL.cmd. Your settings and game panels stay. To try without changing anything:
`install.ps1 -DryRun`.

## Using it with iCUE

Our widgets are in **Start Menu › Edge Board › iCUE widgets** (or the `icue-widgets\dist` folder in the zip). In iCUE:
your XENEON EDGE › widgets › **+** › **Import**, pick the file, then place it.

| Widget | What it is | Needs |
|---|---|---|
| Clock and Weather | Our clock, date and 3-day weather (set your town in its settings) | nothing |
| CPU / GPU / System | Our PC tiles. Pick the readings in each widget's settings (iCUE's own sensors; GPU shows iCUE's FPS while you play) | nothing |
| Discord + Games | The two buttons: Discord onto a third of the Edge (pick which in its settings), Games menu | the Edge Board running |
| Clock + Discord + Games | A clock with those buttons beside it | the Edge Board running |
| Button row | Volume, mic mute, media keys, Discord dock, Games | the Edge Board running |

- iCUE widgets can't move windows, press keys or change the volume (iCUE doesn't allow it), so buttons ask the Edge Board.
  Without it they show "Edge Board not running".
- In iCUE, Discord always sits **on top** of a third of the screen (iCUE doesn't rearrange its widgets). Keep that third
  for something you don't need while chatting. Our own board (choice 1) makes room instead.
- **Games** opens our Games menu over iCUE; **Leave** (or Games again) hides it and iCUE is back. A game's panel still pops
  up by itself when the game starts, unless you tick **Use an iCUE profile for this game instead** (Game panels page).
- Rather keep iCUE only? Settings › **Turn the Edge Board off and keep iCUE**, or uninstall it. iCUE is never changed.

## Using it

| Tap | Does |
|---|---|
| Volume − / + | Windows volume down/up; the middle one mutes |
| Mic | mutes your default microphone |
| ⏮ ⏯ ⏭ | media keys (Spotify, YouTube, ...), sent to whatever plays, never into your game |
| **Dock** | puts the real Discord window on a third of the touchscreen (the board shrinks); tap again to send it back |
| **Games** | the Games menu; tap a card to open its panel. **Leave** goes back to the board |
| **+ Install games** | opens the Game panels page on your main screen (install, make, share, remove) |
| App buttons | start the app (change them in settings) |

It **never takes focus**: tapping the board mid-game doesn't alt-tab you out or move your mouse. If you click the board
with the mouse, the pointer jumps back to your main screen.

## Game panels

Each game panel is a **pack** (a folder with a `game.json`, shared as a `.zip`). Three kinds:

- **Button panel:** made on the Game panels page. Name it, pick the game's `.exe`, add buttons and record the keys
  for each one. No code.
- **Web page panel:** your own page with any look and live info. See **GAME-PANELS.md**. It's written so you can hand
  it to an AI and ask for a panel.
- **Panel with its own program:** e.g. Star Citizen's, which reads live ship data.

Installing one shows you, before anything is copied: the game it watches, how big it is, and **whether it runs a
program**. Button and web page panels never do, and are locked down: they can only show themselves and press keys in
their own game. **Share…** on a panel saves `<Name>.edgepanel.zip` in Downloads to send to friends.

**Keys only go to the game.** A panel's buttons press keys only while that game's own window is in front. If you're in
Discord or a browser, nothing is sent and the button flashes red. Windows keys are never sent.

## Settings

`http://127.0.0.1:29450/settings` (Start Menu › Edge Board settings, or Games › Edge Board › Customize).
Changes show when you press **Save** (brightness and contrast change right away).

| Setting | Default |
|---|---|
| Edge Board on (master switch) | on |
| Each tile: CPU, Clock, Date, Weather, GPU, RAM & SSD, Button row | on |
| Each button group: Volume, Mic, Media, Discord dock, Games, App buttons | on |
| Put the mouse back after a mouse click on the board | on |
| 24-hour clock | off |
| Hide Discord's member list while docked | on |
| Discord dock side | right third |
| Accent colour | orange `#ff8a1f` |
| Volume step | 5 % |
| Who owns the screen | Edge Board (or iCUE: the board only shows for the Games menu / game panels) |
| Touchscreen (which screen) | Automatic: the screen Windows maps your touchscreen to |
| Temperatures from / FPS from | Automatic (LibreHardwareMonitor, else HWiNFO / PresentMon, else HWiNFO) |
| Brightness / contrast | the screen's own (DDC/CI; most screens support it) |
| Weather town, °F / °C | none / °F |
| App buttons (name, icon, command) | Discord, Files, Terminal, Steam |
| Per game (Game panels page): show on the board, open by itself when the game starts, use an iCUE profile instead | on, on, off |

## Other screen sizes

The board is drawn for a screen 720 pixels tall and scales to yours. Wide bars (1920×480, 1280×400) keep the full
layout. Smaller or squarer screens (1024×600, 800×480) show the clock and CPU and let the buttons wrap onto two rows.
Windows display scaling (125 %, 150 %) is handled. **Automatic** screen choice uses the screen Windows has your
touchscreen mapped to, and never your main screen unless it's the only one and shaped like a bar. Without a touchscreen
it looks for a 2560×720 screen, then any other bar-shaped screen. Or pick one in settings.

## Temperatures and FPS

Windows only lets programs read CPU, RAM and SSD temperatures with admin rights and a driver, so the board reads them from
a hardware monitor if one is running. Without one the CPU tile shows the load as the big number and the others say *n/a*.
GPU temperature works without one on NVIDIA cards (`nvidia-smi`). FPS shows on the GPU tile while a game from the
Games menu runs.

| Setup-wizard choice | Temps | FPS | Installs (only if you pick it) |
|---|---|---|---|
| None | GPU only | no | nothing |
| LibreHardwareMonitor | yes | no | LibreHardwareMonitor + its PawnIO sensor driver (free, open source, `winget install LibreHardwareMonitor.LibreHardwareMonitor`) |
| LibreHardwareMonitor + PresentMon | yes | yes | the above + PresentMon 2.6.1 (Intel, free, open source), checked against Intel's checksum and signature |
| HWiNFO | yes | yes (its built-in PresentMon) | HWiNFO (free for personal use, not open source, `winget install REALiX.HWiNFO`) |

What the wizard sets up, and why:
- **LibreHardwareMonitor**: turns on its local web page (127.0.0.1:8085) and adds a Windows Firewall rule
  *Block LHM web page from network*, because LibreHardwareMonitor shares that page with your whole home network even
  when told to use 127.0.0.1. Optional: a scheduled task *Edge Board - LibreHardwareMonitor* starts it at log-in
  (it needs admin every start, so a normal Startup shortcut would ask every time).
- **PresentMon**: saved in the Edge Board's `tools` folder. It counts frames from Windows' own records (no overlay,
  nothing injected into games) and runs **only while a game from the Games menu is running**. Windows lets it read
  those records with admin, or as a member of the group *Performance Log Users*. The wizard offers to add you
  (sign out and in once afterwards).
- **HWiNFO**: set to sensors-only with *Shared Memory Support* on. **The free version switches that sharing off after
  12 hours**; an optional scheduled task *Edge Board - HWiNFO* starts it at log-in and restarts it every 11 hours
  (readings blink for a few seconds). HWiNFO Pro has no limit.
- Already have one? The wizard finds LibreHardwareMonitor or HWiNFO and uses it. In settings you can pick the source
  for temperatures and FPS, and they say why nothing shows if something is missing.
- CPU-Z, HWMonitor and the Steam / NVIDIA / Xbox overlays don't share their numbers with other programs, so they can't
  be used.

## Star Citizen

The Star Citizen card shows the separate **SC Edge MFD** package (ship data, keybind buttons, automatic pages). Install
that package too, then on the Game panels page point the Star Citizen card at its folder if it isn't found by itself.
Without it the card says so and the rest of the board works as normal.

## Companion apps (optional): Elguapoes Warchest

The board can put a separate program's window on the Edge next to a game panel and take it away again. The one it knows
about is **Elguapoes Warchest**, a Star Citizen mining tool by another author. It's **off** until you switch it on.

> **Not affiliated.** This project is **not affiliated with, endorsed by or connected to Elguapoes Warchest or its author in any way whatsoever.**
> It does **not modify or change Warchest** (no patches, no edits to its files, nothing injected). It only starts the copy of Warchest
> **you installed yourself** and moves its window onto the Edge, as an easy viewing option. Warchest is **not included** here:
> download it yourself from its own page: https://github.com/Elguapoe/ElguapoesWarchest-Releases

To use it:
1. Download and run Warchest yourself (link above).
2. Board settings › **Companion apps** › tick **Elguapoes Warchest**. It finds the program by itself; if not, **Pick its .exe…**.
3. Choose the **Size** (most of the Edge, two thirds or a third) and what **Back** does: tuck it behind the board (it stays on the
   Edge, ready for next time) or send it back to its spot on your main screen.
4. In the Star Citizen panel's **MINING** page, the Weapons button becomes a **Warchest** button (Weapons is still on COMBAT and
   SHIP › POWER). Tap it to bring Warchest onto the Edge; **◀ Back** on the strip puts it away.

When you touch Warchest on the Edge, the mouse goes back to your main screen when you lift your finger, so Warchest's own screen
capture (e.g. refinery work orders) lets you draw on your game screen. Switch it off again with the same tick box.

## Uninstall

Start Menu › Edge Board › **Uninstall Edge Board**, or Windows Settings › Apps › Edge Board. It puts Discord back,
stops the board, removes the Start Menu folder, the login shortcut and the Apps entry, offers to keep a copy of your
own game panels in Documents, then deletes the program folder (only if the installer made it). LibreHardwareMonitor,
if you installed it, stays: remove it in Settings › Apps.

## What runs on your PC (and what doesn't)

While the board is on: `node.exe` (the service, on 127.0.0.1 only: ports 29450 for the board and iCUE widgets, 29451 for
its window, 29452 for game panels), one `powershell.exe` helper (sound, media keys, screen brightness, game keys, game
icons, HWiNFO readings), one `powershell.exe` for the no-focus window, and Chrome/Edge drawing the board (its own profile
in `cache\`). PresentMon only while a game from the Games menu runs (if you chose it). Nothing runs when the board is stopped.

The board itself needs no admin rights and installs no services or drivers. Only the optional temperature/FPS choices
do admin things, each listed above, and the uninstaller offers to remove the log-in tasks again.

## Safety

- Only this PC can reach the board: it listens on 127.0.0.1, refuses requests for any other host name (stops websites
  and DNS tricks), and every action needs the board's own request header.
- Game panels run on their own port with a lock-down policy: no internet, no other local programs, no board settings
  or app launching. They can press keys only into a game you have a panel for, only while that game is in front, never Windows keys.
- Packs are checked before installing: no files outside their folder, only page/image/sound files unless the pack
  says it runs a program (and then you're warned).
- Game icons come from your own game install and stay in `cache\`.

## Troubleshooting

| Problem | Fix |
|---|---|
| Nothing on the touchscreen | Start Menu › Edge Board. Still nothing: Settings › Touchscreen, pick the screen. |
| Board on the wrong screen | Settings › Touchscreen. |
| Touch goes to the wrong screen | Control Panel › Tablet PC Settings › Setup (a Windows setting). |
| Temperatures say n/a | LibreHardwareMonitor isn't running or its web server is off (see Temperatures). |
| Weather says "Set your town" | Settings › Weather › Find your town › Save. |
| A game panel button flashes red | The game wasn't the window in front, so the key wasn't sent. Click into the game first. |
| A game's keys do nothing | Check the bind in the game's own settings; some games need a key held (set **Hold ms**). |
| Brightness slider says the screen didn't answer | Turn on DDC/CI in the screen's own menu. |
| Something else | `cache\server.log` in the install folder says what happened. |

## Change it yourself

Everything is plain readable code, nothing compiled: `server.js` (the service), `packs.js` (game panel packs),
`helper.ps1` (Windows sound, keys, screens), `host.ps1` (the no-focus window and Discord dock), `board\` (the pages).
Change what you like, or give the files to an AI and describe what you want.

| File | What it is |
|---|---|
| `INSTALL.cmd`, `install.ps1` | installer (per user) |
| `UNINSTALL.cmd`, `uninstall.ps1` | uninstaller |
| `start-board.vbs`, `stop-board.ps1` | start / stop |
| `server.js` | local service: sensors, weather, sound, settings, taps, game panels |
| `packs.js` | reads, checks, installs and shares game panel packs |
| `helper.ps1` | Windows sound, media keys, game keys, screen list, brightness, Open dialogs, icons |
| `host.ps1` | the no-focus window on the touchscreen; moves Discord for the dock |
| `board\` | `index.html` + `board.css` + `board.js` (the board), `settings.html`, `games.html` (Game panels page), `icons.js` |
| `templates\` | `buttons-panel.html` (draws button panels), `panel-kit.js` (helper for page panels), `example-pack\` |
| `icue-widgets\` | `dist\*.icuewidget` (import in iCUE) and `src\` (their readable source); rebuild with `node tools\build-icue-widgets.js` |
| `tools\` | `sensors-setup.ps1` (the installer's one admin step), `restart-hwinfo.ps1`, `icue-panel.js` (panel → iCUE widget), `build-icue-widgets.js` |
| `vendor\icuewidget-cli` | Corsair's iCUE widget packer (Apache-2.0), used to build widgets |
| `games\` | installed game panels (`starcitizen` is built in) |
| `GAME-PANELS.md` | how to make game panels |
| `config.default.json` | default settings; yours are saved in `config.json` |
| `runtime\` | Node.js (MIT) |
| `CREDITS.txt`, `LICENSE` | credits and the licence (Unlicense, public domain) |
