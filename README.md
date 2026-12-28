# Xeneon Edge Vibed Game Panels

Touch-screen game panels, PC stats and a Discord dock for the **Corsair XENEON EDGE** (2560 × 720 touchscreen),
and any other small touchscreen. Use it **instead of iCUE**, or **inside iCUE** as widgets.
**Windows** and **[Linux](#linux)** (the Linux board has its own section below).

![The Edge Board on a XENEON EDGE](docs/images/board.png)

> [!IMPORTANT]
> **This project is "vibe coded".** Every line was written by an AI (**Claude**, by Anthropic). **redbat10** directed
> and tested it on his own PC, and Claude also made and pushed the commits here. Nobody has reviewed the code
> line by line. That's why everything is plain, readable source with no compiled or hidden parts, so you (or an AI
> you trust) can check it yourself. See [Read the code yourself](#read-the-code-yourself).

Free and open source, no accounts, no ads, no telemetry. The Edge Board, Discord Dock and Linux board are public domain (Unlicense); the SC Edge MFD is GPL-3.0 (see [Credits and licences](#credits-and-licences)). Unofficial: not made by or affiliated with Corsair or
Cloud Imperium Games.

---

## Contents

- [What's in here](#whats-in-here)
- [Pick how you want to use it](#pick-how-you-want-to-use-it)
- [Screenshots](#screenshots)
- [Download and install](#download-and-install)
- [Game panels: make your own (or have an AI do it)](#game-panels-make-your-own-or-have-an-ai-do-it)
- [Privacy and support](#privacy-and-support)
- [Linux](#linux)
- [Things you might worry about](#things-you-might-worry-about)
- [Help wanted: what's left to do](#help-wanted-whats-left-to-do)
- [Read the code yourself](#read-the-code-yourself)
- [Uninstall](#uninstall)
- [Credits and licences](#credits-and-licences)

## What's in here

**Windows:**

| Folder | What it is | Read me |
|---|---|---|
| [`edge-board/`](edge-board) | **Edge Board**: replaces iCUE's Edge screen. Clock, weather, CPU/GPU/RAM/SSD stats, FPS, volume/mic/media buttons, app buttons, a Discord dock that makes room, screen brightness, and a **Games menu** with installable game panels. Also works inside iCUE as widgets. | [edge-board/README.md](edge-board/README.md) |
| [`sc-edge-mfd/`](sc-edge-mfd) | **SC Edge MFD**: a Star Citizen touch "MFD". Pages for on foot, flight, combat, mining, salvage and your ship, buttons that light up with the game's real state, and a customizer. Shows up as the Star Citizen panel in the Edge Board's Games menu, or runs on its own. | [sc-edge-mfd/README.md](sc-edge-mfd/README.md) |
| [`edge-discord-dock/`](edge-discord-dock) | **Edge Discord Dock**: just the Discord button, for people who keep iCUE and want nothing else. iCUE widgets plus a small helper that moves Discord onto the Edge and back. | [edge-discord-dock/README.md](edge-discord-dock/README.md) |

**Linux:** [`edge-board-linux/`](edge-board-linux), see [Linux](#linux) below.

## Pick how you want to use it

| You want | Use | Installs on your PC | Admin rights |
|---|---|---|---|
| Our board as the whole screen, no iCUE | Edge Board, choice **1** in the installer | the Edge Board (in your user folder) | no |
| iCUE, with our board's look as widgets plus the Games menu and game panels | Edge Board, choice **2** | the Edge Board (for buttons and game panels) | no |
| Your own iCUE layout plus our **Discord** and **Games** buttons | Edge Board, choice **3** | the Edge Board | no |
| Just our clock/weather, CPU, GPU and System tiles in iCUE | Edge Board, choice **4**, or import the `.icuewidget` files | **nothing** | no |
| Only a Discord button in iCUE | Edge Discord Dock | a small helper (in your user folder) | no |
| A Star Citizen panel | SC Edge MFD (works with or without the Edge Board) | the panel (wherever you unzip it) | no |
| CPU/RAM/SSD temperatures and FPS on the board | optional step in the Edge Board installer | LibreHardwareMonitor (+ PresentMon) **or** HWiNFO, only if you say yes | yes, once |

Your own board vs. iCUE, in short:
- **Our board** makes room: Discord docks into a third of the Edge and the tiles shrink to fit the rest.
- **iCUE** can't rearrange its widgets, so docked Discord sits **on top** of a third of iCUE's screen.
- iCUE widgets can't press keys, move windows or change the volume (Corsair doesn't allow it). Our buttons in
  iCUE ask the Edge Board to do those things, so they need it running. Our **tiles** don't.

## Screenshots

**Edge Board** (2560 × 720). Every tile and button can be switched off.
![Edge Board](docs/images/board.png)

**Discord docked**: tap **Dock** and your real Discord moves onto a third of the Edge (read and type, voice
controls), and the board makes room. Tap again and it goes back where it was. Works next to game panels too.
![Edge Board with Discord docked](docs/images/board-discord.png)
![Star Citizen panel with Discord docked](docs/images/sc-discord.png)
<sub>The Discord part of these two pictures is a mock-up with made-up names (we don't publish anyone's real Discord). On your PC it's your own Discord window.</sub>

**It fits any screen size**, here 1280 × 400:
![Edge Board at 1280 x 400](docs/images/board-1280x400.png)

**Games menu**: one card per game. A game's panel opens by itself when the game starts.
![Games menu](docs/images/games-menu.png)

**Star Citizen panel** (SC Edge MFD, shown with test data):
![SC Edge MFD](docs/images/sc/sc-ship-status.png)
**New: a cockpit-style MFD that slides over any page**, a GUNNER page for turrets, and an RS table for miners:
![Slide-over MFD](docs/images/sc/sc-mfd-self.png)
![RS table](docs/images/sc/sc-rs-table.png)
**New: PINS with live directions back to your ship, and HAULING in the best order** (fewest system jumps, then least time in quantum):
![Directions to a pin](docs/images/sc/sc-guide.png)
![Pins next to your buttons, on the MFD](docs/images/sc/sc-mfd-guide.png)
![Pins](docs/images/sc/sc-pins.png)
![Cargo plan](docs/images/sc/sc-haul-plan.png)
**HAULING and STASH** (contracts from the game log, refinery orders, ores with quality, blueprints and crafting, screen scans):
![Hauling route](docs/images/sc/sc-haul-route.png)
![Craft screen](docs/images/sc/sc-craft.png)
More pages (flight, mining, combat, salvage, on foot, hauling, stash, scans, customizer): [sc-edge-mfd/README.md › Screenshots](sc-edge-mfd/README.md#screenshots)

**Our widgets inside iCUE**: clock and weather, CPU, GPU, System, Clock + Discord + Games, Discord + Games, and the button row.
![iCUE widgets](docs/images/icue-widgets.png)

| Settings: everything is a switch | Game panels: install, make, share, export to iCUE |
|---|---|
| ![Settings](docs/images/settings.png) | ![Game panels page](docs/images/game-panels-page.png) |

## Download and install

**Easy way:** from [**Releases**](../../releases), download the zip you want, unzip it anywhere, and double-click
`INSTALL.cmd` (Edge Board, Discord Dock) or `SETUP.cmd` (SC Edge MFD). The zips include a copy of Node.js
(`runtime\node.exe`, from nodejs.org), so there's nothing else to install.

**From this source:** the code here is the same, minus the bundled Node.js and the Star Citizen art (setup
downloads the art; see below). Install [Node.js](https://nodejs.org) LTS, then run the same `INSTALL.cmd` / `SETUP.cmd`
from the project's folder.

Needs Windows 10 or 11 and Google Chrome or Microsoft Edge (the browser draws the board). Discord features need the
Discord desktop app.

The Edge Board installer asks two questions, **shows exactly what it's going to do**, and only then does it:

1. **How do you want to use the Edge?** (the four choices above)
2. **Temperatures and FPS** (board only): none / use what's already on your PC / LibreHardwareMonitor /
   LibreHardwareMonitor + PresentMon / HWiNFO. Nothing is downloaded or installed unless you pick it. Every
   admin step goes through **one** Windows admin prompt, done by a readable script
   ([`edge-board/tools/sensors-setup.ps1`](edge-board/tools/sensors-setup.ps1)).

Want to see what it would do without changing anything? Run `powershell -ExecutionPolicy Bypass -File install.ps1 -DryRun`.

## Game panels: make your own (or have an AI do it)

A **game panel** is what the Edge shows while you play: buttons that press the game's keys, and live info if you
want. Each game is a **pack**, a folder with a `game.json`, shared as a `.zip`.

- **No code:** Games › **+ Install games** › **+ Make a new panel**. Name it, pick the game's `.exe`, add buttons
  and the key each one presses (or **Record** it), then save.
- **Your own design:** copy `edge-board/templates/example-pack` and edit its web page.
- **Ask an AI:** give it [`edge-board/GAME-PANELS.md`](edge-board/GAME-PANELS.md) and the ready-made prompt at the
  bottom of that file. It's written so an AI can build a working panel from it.
- **Share:** the **Share…** button makes a zip. Friends install it with **Install a game panel (.zip)…**, which shows
  what's inside first.
- **iCUE:** **Export as iCUE widget** turns a button panel into an `.icuewidget` file. Or tick
  **Use an iCUE profile for this game instead**, and the page shows you how to link an iCUE profile to the game.

**Safety rules for panels (enforced by the board, not just recommended):**
- A panel can only press keys **into its own game**, and **only while that game is the window in front**, so a
  tap can never type into Discord, a browser or a chat window.
- Panels can't press the Windows key and can't launch programs.
- Panels run on their own local port (29452), separate from the board's controls, and can't change settings.

## Privacy and support

**We never collect anything about you.** No accounts, no tracking, no statistics, nothing sent to us or anyone else. What
the panels read stays on your PC.

**Support:** this is a free hobby project. [Open an issue](../../issues) and we'll get to it when we get around to it.

## Linux

**Edge Board for Linux** ([`edge-board-linux/`](edge-board-linux)) is a separate board for Linux, without iCUE:
clock, weather, PC stats, volume/mic/media and app buttons, a Discord dock that makes room, Ctrl+Alt+E to switch the
mouse to the Edge, and a **Games menu**. It comes with **no games**: you add your own game panels, and they use the
**same pack format as the Windows Edge Board**, so one panel works on both systems (Steam Proton games included).

![Edge Board for Linux](edge-board-linux/docs/board.png)

| Games menu | A button game panel |
|---|---|
| ![Linux Games menu](edge-board-linux/docs/games-menu.png) | ![Linux button panel](edge-board-linux/docs/buttons-panel.png) |

![Linux board with Discord docked](edge-board-linux/docs/board-discord.png)
<sub>The Discord part is a mock-up with made-up names. On your PC it's your own Discord window.</sub>

- **Needs:** an **X11** session (Wayland is not supported), Python 3 with GTK 3 and WebKit2GTK 4.1, and a few
  standard X tools. All come with Linux Mint 22; on other distributions the installer tells you what's missing and
  never installs anything itself.
- **Install:** from [**Releases**](../../releases) download `Edge-Board-Linux.zip`, unzip it, open a terminal in the
  folder and run `bash install.sh`. Everything goes in your home folder: no `sudo`, nothing system-wide.
- **Game panels:** same rules as on Windows. Keys go only to that game, only while its window is in front; panels
  can't reach the board's controls, can't start programs and can't use the internet. Make one with the built-in
  maker, or give an AI [`edge-board-linux/GAME-PANELS.md`](edge-board-linux/GAME-PANELS.md).
- **Uninstall:** `bash uninstall.sh` (keeps your game panels; `--purge` removes everything).

Full details: [edge-board-linux/README.md](edge-board-linux/README.md).

## Optional: Elguapoes Warchest on the Edge

Windows only. The Edge Board can show **Elguapoes Warchest** (a separate Star Citizen mining tool) on the Edge next to the Star Citizen
panel. It's off by default; see the Edge Board README's "Companion apps" section to switch it on.

> **Not affiliated.** This project is **not affiliated with, endorsed by or connected to Elguapoes Warchest or its author in any way whatsoever.**
> It does **not modify or change Warchest** (no patches, no edits to its files, nothing injected). It only starts the copy of Warchest
> **you installed yourself** and moves its window onto the Edge, as an easy viewing option. Warchest is **not included** here:
> download it yourself from its own page: https://github.com/Elguapoe/ElguapoesWarchest-Releases

## Things you might worry about

<details>
<summary><b>"Vibe coded"? Is it safe?</b></summary>

An AI wrote it, a human directed and tested it, and no professional has audited it. What we did to make it safe
to try:
- **Readable source, nothing compiled or minified.** The `.ps1`, `.js` and `.html` files you download are the
  files that run. Two small Windows helpers are written in C# **inside** `host.ps1` / `helper.ps1` (and `dock.ps1`,
  `mfd-host.ps1`) and built on your PC by PowerShell when it starts. You can read them there.
- **Everything listens on 127.0.0.1 only** (your own PC), and pages from websites are refused.
- **No admin rights** for the board, the dock or the Star Citizen panel. Only the optional temperature/FPS step
  asks, once, and it says what for.
- **Tests** for the risky parts are in each project's `tests/` folder (pack install checks, key-press rules,
  installer flow).

If that's not enough for you, use the **tiles-only** choice (nothing installed, iCUE runs them), or read the code
first. See below.
</details>

<details>
<summary><b>My antivirus flagged it</b></summary>

Possible, and here's why. The helpers that move windows and press keys are small C# programs that PowerShell builds
**on your PC when they start** (`Add-Type`). Freshly built, unsigned programs that call Windows' window and keyboard
functions sometimes trip antivirus "machine learning" guesses. During development, Windows Defender once flagged
one of our **test** scripts' temporary build as `Trojan:Win32/Wacatac.B!ml`. The `!ml` means a machine-learning
guess, not a known virus; the same script ran clean the next time.

What you can do: read the C# inside the `.ps1` file that was flagged (it's right there in plain text), scan the
folder with your antivirus, or upload the file to [VirusTotal](https://www.virustotal.com). If a release file
gets flagged, please open an issue with the detection name.
</details>

<details>
<summary><b>What runs in the background?</b></summary>

- **Edge Board (when it's on):** `node.exe` (the board's service on 127.0.0.1, ports 29450-29452), one PowerShell
  helper (sound, media keys, brightness, game keys), one PowerShell window host, and Chrome or Edge drawing the board.
  PresentMon only runs while a game from the Games menu runs, and only if you chose it. **Stop Edge Board** in the Start
  Menu stops all of it, and the Settings master switch turns it off.
- **Edge Discord Dock:** one small helper that idles until you tap the Discord button.
- **SC Edge MFD:** runs only while you play, if you start the game with its shortcut.
- **Start with Windows** is a question in the installer, and the uninstaller removes it.
</details>

<details>
<summary><b>Does it touch the internet?</b></summary>

- **Weather:** your town's coordinates go to [open-meteo.com](https://open-meteo.com) (free, no account). Turn the
  weather tile off and nothing is sent.
- **Optional downloads, only when you say yes:** PresentMon (Intel's GitHub, checked against Intel's checksum and
  signature), LibreHardwareMonitor / HWiNFO (through `winget`, Windows' own package manager), Star Citizen icons and
  ship pictures (Star Citizen Wikis' GitHub, game-icons.net, FleetYards.net).
- **Star Citizen panel:** game data from the Star Citizen Wiki (mining data when you press Update, the list of places and the
  parts of a ship model the first time you use those pages; each can be switched off). Nothing about you is in the request.
- Nothing else: no telemetry, no update checks, no accounts.
</details>

<details>
<summary><b>Does it touch my game files or keybinds?</b></summary>

- **Edge Board game panels:** no. They press keys the same way your keyboard does.
- **SC Edge MFD:** its setup asks first, step by step. It can copy the game's HUD icons out of `Data.p4k` (read-only),
  turn on the game's live-data feed in `user.cfg`, and give panel buttons spare keyboard keys in your keybinds.
  **It backs up your binds first, never touches joystick binds, and never writes keybinds while Star Citizen is
  running.**
</details>

<details>
<summary><b>What about temperatures and admin rights?</b></summary>

Windows only lets programs read CPU, RAM and SSD temperatures with admin rights and a driver, so the board reads
them from a hardware monitor you choose:
- **LibreHardwareMonitor** (open source, uses the signed PawnIO driver). It shares its readings on a small local web
  page. It's told to use 127.0.0.1, but it actually listens on your whole network, so the installer adds a firewall
  rule that blocks that page from other devices.
- **HWiNFO** (free for personal use). The free version stops sharing readings after 12 hours, so an optional task
  restarts it every 11 hours.
- **PresentMon** (Intel, open source) for FPS. It reads Windows' own frame timing, with no overlay and nothing injected
  into games.

CPU-Z, HWMonitor and the Steam / NVIDIA / Xbox overlays don't share their readings with other programs, so they
can't be used. GPU temperature (NVIDIA) and CPU load work without any of these.
</details>

<details>
<summary><b>Will it mess with iCUE?</b></summary>

No. Nothing here changes iCUE's files or settings. In iCUE modes the board only shows up for the Games menu and
game panels. Our widgets are normal iCUE widgets that you import yourself and can delete any time. Settings ›
**Turn the Edge Board off and keep iCUE** gives iCUE the screen back.
</details>

<details>
<summary><b>Can I change it?</b></summary>

Yes. The Edge Board, Discord Dock and Linux board are public domain (Unlicense): copy it, change it, sell it, no credit needed. The SC Edge MFD is GPL-3.0: change and share it freely, but keep shared versions open and keep the credits. Each project's README has a "change it yourself" section, and the
code is commented in plain language so an AI can work on it too.
</details>

## Help wanted: what's left to do

Pull requests are welcome. The open list for the Star Citizen panel is in
**[sc-edge-mfd/TODO.md](sc-edge-mfd/TODO.md)**:
- in-game tests (the snapshot box over the game, other screen resolutions, refinery digits we haven't seen yet);
- unbuilt features (hauling load-order planner, a windowed version for any monitor, Stream Deck export, naming
  storage boxes, sell prices);
- smaller rough edges.

It also lists the house rules: screen reading only pre-fills, nothing reads game servers, and everything stays local.
Open an issue first if you want to claim something.

## Read the code yourself

Everything that runs is in this repo. Where to look first:

| If you want to check... | Look at |
|---|---|
| What the installer does | [`edge-board/install.ps1`](edge-board/install.ps1) (every step is printed as it happens), [`uninstall.ps1`](edge-board/uninstall.ps1) |
| The one admin step | [`edge-board/tools/sensors-setup.ps1`](edge-board/tools/sensors-setup.ps1) |
| What the board's service allows (every request it accepts) | [`edge-board/server.js`](edge-board/server.js) |
| Key presses, sound, brightness (the Windows helper) | [`edge-board/helper.ps1`](edge-board/helper.ps1) (C# inside) |
| The window that doesn't steal focus or the mouse | [`edge-board/host.ps1`](edge-board/host.ps1) |
| Game pack install checks | [`edge-board/packs.js`](edge-board/packs.js) |
| iCUE widgets | `edge-board/icue-widgets/src/*/index.html` (readable) → `dist/*.icuewidget` (packed by Corsair's tool) |
| Discord moving | [`edge-discord-dock/dock.ps1`](edge-discord-dock/dock.ps1) |
| Star Citizen keybind changes | [`sc-edge-mfd/keys.js`](sc-edge-mfd/keys.js), [`sc-edge-mfd/setup.ps1`](sc-edge-mfd/setup.ps1) |

Quick checks anyone can do:
- Search the code for `http://` and `https://`. The only outside addresses are the ones listed under
  *Does it touch the internet?*.
- Search for `Add-Type` to find all the C# that gets built on your PC.
- Or hand the folder to an AI and ask: *"Review this for anything malicious, any network access other than
  open-meteo.com, and anything that runs as admin."*

## Uninstall

- **Edge Board:** Windows Settings › Apps › **Edge Board** › Uninstall (or `UNINSTALL.cmd`). It removes the files,
  shortcuts and start-up entry, and offers to remove the log-in tasks. It keeps any game panels you made, in
  `Documents\Edge Board game panels`. Programs you chose for temperatures stay until you remove them in Apps.
- **Edge Discord Dock:** `UNINSTALL.cmd`.
- **SC Edge MFD:** delete its folder. If you let it add keybinds, your original `actionmaps.xml` is saved next to it as
  `actionmaps.before-edge-mfd-<date>.xml` (in the game's `user\client\0\Profiles\default` folder). Copy it back to undo.
- **iCUE widgets:** delete them in iCUE.

## Credits and licences

- Made by **redbat10** with **Claude** (Anthropic's AI). Code written and committed by Claude.
- Our code: the Edge Board, Discord Dock and Linux board are public domain, [Unlicense](LICENSE) (no conditions). The **SC Edge MFD is
  GPL-3.0** ([`sc-edge-mfd/LICENSE`](sc-edge-mfd/LICENSE), [plain-words note](sc-edge-mfd/COPYING-NOTICE.md)); its versions before
  2026-12-09 were public domain. Each project has its own `LICENSE`, and third-party notices are in
  [`edge-board/CREDITS.txt`](edge-board/CREDITS.txt) and [`sc-edge-mfd/NOTICE.md`](sc-edge-mfd/NOTICE.md).
- `vendor/icuewidget-cli`: Corsair's iCUE widget packer, Apache-2.0.
- Star Citizen®, Roberts Space Industries® and Cloud Imperium® are trademarks of Cloud Imperium Rights LLC. Game art
  isn't stored in this repo: setup copies or downloads it on your own PC, under CIG's fan-content rules.
- XENEON EDGE and iCUE are Corsair's. This project isn't affiliated with Corsair.
