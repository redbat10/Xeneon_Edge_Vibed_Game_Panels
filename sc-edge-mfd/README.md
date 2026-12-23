# SC Edge MFD

A touch "MFD" for **Star Citizen** on the **Corsair XENEON EDGE** (2560 × 720 touchscreen).
Pages for On Foot, Flight, Combat, Mining, Salvage and a SHIP page that rebuilds the in-game
MFD screens (Config, Status with your ship's picture and shields, Diagnostics, Power).
It switches pages by itself from the game's live data, lights buttons with the real state
(gear down, lights on, power off…), colours itself to the ship maker, and can put Discord
next to it on the Edge while you play.

> **Unofficial fan project, not affiliated with Cloud Imperium Games.** Free, never for sale.
> Star Citizen®, Roberts Space Industries® and Cloud Imperium® are trademarks of Cloud Imperium
> Rights LLC. Game art (icons, ship pictures) belongs to CIG and is used under their fan rules.

## Screenshots

Shown with test data on the XENEON EDGE (2560 × 720). Colours follow the ship's maker (Drake amber here, cyan on foot).

**SHIP › Status**: your ship's picture with live shield faces, hull and fuel.
![SHIP status page](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-ship-status.png)

**FLIGHT**: buttons light up with the game's real state (gear, lights, power, ESP...).
![Flight page](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-flight.png)

**MINING**
![Mining page](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-mining.png)

**COMBAT**
![Combat page](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-combat.png)

**SALVAGE**
![Salvage page](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-salvage.png)

**ON FOOT**
![On foot page](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-foot.png)

**HAULING › ROUTE**: your open contracts as stops, read from the game log. Tick off drop-offs; the earnings strip adds up the session.
![Hauling route](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-haul-route.png)

**HAULING › LOGBOOK**: cargo sold and bought, with amounts.
![Hauling logbook](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-haul-log.png)

**STASH › REFINERY**: refinery orders with a countdown; READY when the game log says the order is done.
![Refinery orders](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-stash-refinery.png)

**STASH › ORES**: what you hold per station, with quality. MOVE ▸ changes where it is: one line, part of a line or a whole station.
![Ores per station](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-stash-ores.png)

**STASH › BLUEPRINTS**: your blueprints from the game logs, what each one is, and whether your stock can craft it.
![Blueprints](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-stash-blueprints.png)

**CRAFT**: pick a quality batch per material. Each material shows how its quality changes the item, and STATS shows the base stats against yours.
![Craft screen](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-craft.png)

**SCAN**: a COMPLETED refinery order read from a screenshot (yields in cSCU, checked against the total). The orange line is one the reader isn't sure of; nothing is saved until you tap ADD ALL.
![Scanned refinery order](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-scan-completed.png)

**SHIP › Config**: rebuilds the in-game MFD's config screen.
![SHIP config page](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-ship.png)

**Customizer**: drag buttons around, add your own, pick colours, export an iCUE widget.
![Customizer](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-customizer.png)

## Quick start

1. Unzip this folder anywhere (for example `D:\Games\SC-Edge-MFD`). Keep it there.
2. Double-click **SETUP.cmd**. It asks before each step:
   - finds your Star Citizen folder,
   - copies the game's own HUD icons from your install (ship pictures for 251 ships are already included),
   - turns on the game's live-data feed (`GRPC_CLIENT_SERVER_ENABLED`, optional),
   - gives panel buttons spare keyboard keys (backs up your binds, never touches joysticks),
   - makes shortcuts.
3. Start Star Citizen with the **SC Edge MFD + RSI Launcher** shortcut (or run `start-panel.cmd`,
   then start the game any way you like). The panel appears on the Edge when the game runs.
4. Make it yours: **Edge MFD Customizer** shortcut (or `customizer.cmd`).

Nothing else to install: Node.js is included in `runtime\`. Needs Windows 10/11 and Google Chrome
or Microsoft Edge (the browser draws the panel).

### Star Citizen 5.0: live data and the passphrase

Since 5.0 the game's live-data feed is locked with a **passphrase** that the game makes itself.

**You don't need to type it.** The game saves it in your profile (`user\client\0\Profiles\default\attributes.xml`), and
the panel reads it from there.
- **If the panel says it isn't connected:** open **Options** once in the game. The passphrase is under *Game Telemetry
  Passphrase*, and the game saves it when you leave the screen.
- **After Regenerate** the panel picks up the new passphrase by itself, within a few seconds.
- **If you need to set it by hand,** put it in `cache\passphrase.txt` in the panel folder.

**What 5.0 sends:**
- **Where you are:** system, then planet or station, while on foot. While seated in a ship the game only sends the
  system.
- **You:** health, oxygen, temperature, hunger and thirst.
- **Your aUEC balance.**
- **Game info:** FPS, ping and server FPS.
- **Ship:** shields, hull, fuel and weapons, the same as before.

**Buttons go straight to the game:** in 5.0 the game offers about 190 actions the panel can press directly, with no
keybind needed.
- 5.0 has a bug: after such an action, the **Windows mouse cursor shows over the game**.
- The panel works around it by tapping **Escape twice after an emote** and **F after any other action**, in a few
  milliseconds, and only while the game is the front window.
- To switch the workaround off: customizer › options › *After an action sent straight to the game…*
- To use your keybinds instead: switch off *Send actions straight to the game*.

## Use it your way (no XENEON EDGE needed)

SETUP.cmd asks how you want to use it, and you can change each part later in the customizer
(**Display › How you use the panel**). Any mix works, and the defaults keep the Edge setup exactly as it was.

| Choice | Options |
|---|---|
| Where it shows | on the XENEON EDGE · **a window on any monitor** (move and resize it like any window; it remembers the spot) · no window (Stream Deck keys only) |
| What the window shows | the full panel with all its buttons (default) · information only (use the Stream Deck for the buttons) |
| How it starts | with the game (the RSI Launcher shortcut; hides when the game closes) · from its own shortcut with a tray icon · only by hand (`start-panel.cmd`) |
| Stream Deck | keys on or off, with or without a window |

**The monitor window acts like a normal window.** Click it and it takes the keyboard (click back into the game to
return). While you fill in a STASH or refinery form, picking a box gives it the keyboard by itself, so you can type:

| Key | Does |
|---|---|
| 0-9 and the number pad, `.` | type into the picked box |
| Tab or Num + | next box |
| Backspace or Num - | delete a digit |
| Enter | SAVE |
| Esc | give the keyboard back to the game (the form stays open) |

SAVE or CANCEL gives the keyboard back to the game. The XENEON EDGE itself never takes the keyboard.

**Only one panel at a time talks to the Stream Deck.** If the Edge and the window are both open, the deck follows the
window when "Where it shows" is a monitor, else the Edge.

### Stream Deck keys

The deck sets itself up like the Edge panel: it shows the page that fits what you're doing (On Foot, Flight,
Combat, Mining, Salvage, Ship, plus STASH and HAULING with their tabs), every key lights up with the game's state
in the ship maker's colours, and it follows the panel when you change pages.

1. Install Elgato's free **Stream Deck** app (elgato.com, or `winget install --id Elgato.StreamDeck --exact`).
   A real Stream Deck, Stream Deck Mobile or the **Virtual Stream Deck** all work. The Virtual Stream Deck is unlocked by
   Elgato for owners of a Stream Deck, a XENEON EDGE or a few other Corsair devices (see Elgato's site).
2. Copy the folder `streamdeck\com.redbat10.scpanel.sdPlugin` into
   `%APPDATA%\Elgato\StreamDeck\Plugins\` and restart the Stream Deck app (SETUP.cmd offers to do this).
3. Customizer › Display: tick **Stream Deck keys**.
4. Pick the ready-made **SC Panel** profile for your deck (Virtual, 15 keys, 32 keys, Mini, Neo, Stream Deck +), or
   drag **SC Panel › Auto key** onto 3 or more keys (with 1 or 2 there is no room for the `More ▸` key). Change the profile any way you want: you can also put
   single **Panel button** keys anywhere.

How the keys work:

| Key | Does |
|---|---|
| Last Auto key (page key) | shows the page name. Tap = next page (like the panel's tabs). Hold = back to Auto (follow the game). Lit = Auto |
| `Personal ▸`, `All Emotes ▸` ... | a group that doesn't fit: tap to open it, `◀ Back` to return |
| `More ▸ 1/3` | the next keys when a folder has more than fit |
| Spare keys | information only: Breathable / Not breathable, Oxygen, Health, Outside temperature |
| In a STASH / refinery form | only CANCEL, DRAW BOX, CAPTURE, SAVE, Next box and a Keypad folder. The keypad opens by itself when a box is picked or after a scan. Places, methods and ores are picked on the panel |

Buttons that need a hold on the panel (Power, Flight Ready) need a 0.6 s hold on the key too.

**No Elgato app? SC Deck** shows the same keys in a window you click or touch: `node tools\deck-view.js --open`
(`--cols 5 --rows 3` sets the size; SETUP.cmd can make a desktop shortcut). Only a physical Stream Deck needs
Elgato's app.

The keys talk only to the panel service on your own PC (127.0.0.1). It has to be running: it starts with the panel,
or choose **No window (Stream Deck keys only)** to start just the service with the game. Keys show **PANEL OFF**
when it isn't running (STASH and HAULING keys need the panel itself open) and **KEYS OFF** when Stream Deck keys are switched off in the customizer.

**Testers wanted:** the ready-made profiles for real 15-key, XL (32), Mini, Neo and Stream Deck + hardware were made
without that hardware. If one doesn't import, please open an issue.

#### Screenshots

SC Deck with test data. Colours follow the ship's maker (Drake amber in the seat, cyan on foot).

**15 keys on FLIGHT**: ship buttons with their live look, folder keys, info keys and the page key (bottom right).
![15 keys on FLIGHT](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sd-flight.png)

**15 keys on STASH**: the panel's STASH tabs and + NEW REFINERY ORDER.
![15 keys on STASH](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sd-stash.png)

**In a refinery form**: only the form's action keys.
![In a refinery form](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sd-form.png)

**Keypad**: opens by itself when a box is picked.
![Keypad](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sd-keypad.png)

**6 keys**: groups become folder keys, the page key stays last.
![6 keys](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sd-6key.png)

**32 keys**: the whole Flight page flat on one screen.
![32 keys](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sd-32key.png)

**Monitor window**: the full panel as a window on another monitor (1600 × 760).
![Monitor window](https://raw.githubusercontent.com/redbat10/Xeneon_Edge_Vibed_Game_Panels/main/docs/images/sc/sc-window.png)

## Two ways to show it on the Edge

| | Window on the Edge | iCUE widget |
|---|---|---|
| Edge setting | XENEON EDGE used as a Windows display ("monitor mode") | Edge in iCUE widget mode |
| Size | any width, left or right side; Discord can fill the rest | any iCUE widget size, small up to the whole screen |
| How | default | Customizer › Display › iCUE widget, then **Export iCUE widget** and double-click the file |

Either way the panel service on your PC does the work, so start it (shortcut above) before playing.

## The customizer

Everything can be changed and switched off:

- **Pages**: add, copy, rename, reorder, hide; pick which page shows for each situation (on foot, flight, mining…).
- **Buttons**: drag anywhere, drag the corner to resize, any game action (searchable list of every action in
  your game version), label, icon (the game's own icons), hold-to-confirm, press length; folders for extras (emotes).
- **Display**: panel width (whole Edge, half, ⅓…), side, Discord on/off (and hiding Discord's member list while it's on the Edge), tab rail and info panel on/off and width.
- **Options**: auto page switching, ship colours, ship pictures, Ctrl+Alt+E mouse jump, key labels, clock screen.
- **Side panel**: each info card and top-bar item on/off.
- **Colours**: main and second colour for every ship maker.
- **Set up keys** (game closed), **Export keybinds** (a Star Citizen control profile), **Export iCUE widget**.

Your layout is saved in `custom.json` (backups in `cache\custom-backups`). Delete it to start over.

## Keybinds

The panel presses keyboard keys. **Set up keys** (setup step 6, or the customizer button) only *adds*
spare keys for actions that have none, after backing up `actionmaps.xml`. Joystick binds are never touched.

`share-keys\layout_SC_Edge_MFD_exported.xml` is a complete keyboard profile from the author's PC
(only the panel's spare keys on top of the game defaults). To use it copy it to
`StarCitizen\LIVE\user\client\0\Controls\Mappings` and pick **SC_Edge_MFD** under
Options › Keybindings › Control Profiles in game. **That replaces your keyboard binds**, so
"Set up keys" is the gentler choice if you have your own.

## Mining: ores where you are + RS table

On the MINING page (and whenever you're in mining or scan mode, on any page) the side panel shows a **MINING** card:
- the ores that spawn where you are, each with its rock signature (RS) and how likely it is there, coloured by rarity,
  plus the ROC (4000) and hand-mining (3000) finds;
- **RS TABLE**: every ore's signature for 1 to 6 rocks, so you can match the number on your scanner at a glance
  (ores found where you are are marked ●).

**Where you are:** tap the place name on the card and pick it. 5.0's telemetry now sends your location; making the card
follow it by itself is on the to-do list (`TODO.md`).

**The data** comes from the Star Citizen Wiki's game-data dump (github.com/StarCitizenWiki/scunpacked-data), which is
pulled from the game's own files every patch. It is Cloud Imperium's game data published by the Wiki, so it is **not
included** in this package: the first time, tap **GET MINING DATA** on the card, and after a game patch tap
**Update data** on the RS table page. It downloads two files (about 1.7 MB) from GitHub, only when you press the button,
and keeps a small processed copy in `cache\mining-data.json`. The page shows which game version the data is from.
Switch the card off in the customizer (side panel › Mining).

## HAULING page (from the game log)

Reads Star Citizen's own `Game.log` on your PC (nothing is sent anywhere, nothing in the game folder is changed):

- **ROUTE:** every drop-off of your open contracts, grouped by place ("Deliver 7 SCU of Aluminum to Levski"), the place you are
  at first, SCU still to go per stop. Lines tick off by themselves when the game marks them done. The game doesn't log part
  deliveries, so you can tap a line to tick it yourself (dashed box = ticked by you; tap again to undo).
- **CONTRACTS:** all open contracts and their objectives.
- **LOGBOOK:** cargo sold and bought (SCU, commodity, aUEC; failed sales crossed out), rewards, shop purchases, finished /
  failed contracts, blueprints, and **"refinery order ready at …"** notices. The top bar shows where you are and this
  session's money: sold, spent, rewards, total.

The first time, it reads your old logs (`logbackups`) once in the background; after that only what's new. Its memory is
`cache\gamelog.json`. Commodity names come with the mining data: press **Update data** on the MINING page once.
Switch it off, or skip the old logs, in the customizer's **Options** tab; hide the page on its **Page** tab.

## STASH page (refinery orders, ores, wanted minerals, blueprints)

Keeps what a mining logger would, on the Edge, with touch forms and a number pad:

- **REFINERY:** tap **+ NEW REFINERY ORDER** at the refinery terminal and type what its screen shows: refinery, method,
  each ore's SCU and quality, the time and the cost. A countdown runs; the order turns **READY** when the timer ends or when
  the game log says "Refinery Work Order completed at <that station>". **COLLECTED → INTO STOCK** moves the ores into your stock.
- **ORES:** what you hold, per station, with SCU and quality, and totals per mineral. Add what you already have with
  **+ ADD ORE**; tap a line to change it. When the game log shows you **sold** an ore you hold, the page asks
  **TAKE OFF STOCK** or **NOT FROM STOCK**: nothing changes until you choose.
- **WANTED:** tap the minerals you are after; each shows the places it is most common (from the mining data).
- **BLUEPRINTS:** every "Received Blueprint" from your game logs, newest first.

Its memory is `cache\stash.json`. Hide the page in the customizer's **Page** tab. Prices and "best place to sell" are not
included yet.

**CRAFT (BLUEPRINTS):** each blueprint shows what it needs against your ORES stock (recipes come with the mining data:
press Update data once). Tap one, pick how many and, for each material, which quality batch to use (or best quality
first), then CRAFT: the materials come off your stock. UNDO LAST puts the last craft back.

**SCAN (refinery terminal):** tap SCAN, then **DRAW BOX**: your **main monitor** freezes on a snapshot and you drag a box
around the order with the mouse (Esc = cancel). The panel tells the two refinery screens apart by the words at the top:
- a **new order** (setup screen) fills in a new order with its timer;
- a **COMPLETED** order (green bar) fills in its yields as ore stock. Yields are in **cSCU**: 413 → 4.13 SCU. The rows are
  checked against the YIELD total.

The refinery's numbers are tiny, so each digit is matched against digit shapes the panel knows (`ocr-digits-seed.json`).
When you correct a number and save, the panel remembers those shapes (`cache\ocr-digits.json`) and reads them better next
time.

**SCAN INVENTORY:**
- Pick **ORES / GEMS** or **OTHER ITEMS**. Each has its own saved box.
- Hover an item in the game so its tooltip shows, tap **DRAW BOX** once and box the tooltip's bottom bar
  (`Gold | 644 | 0.051 SCU`).
- After that, hover the next item and tap **CAPTURE**: no drawing.
- Each line gets a **STACK** box set to 1 and already selected: press the number of boxes on the keypad
  (3 boxes of 4 SCU = 12 SCU).

**How scans work:**
- **Nothing is saved until you check it and tap SAVE / ADD ALL.** Numbers it isn't sure of have an orange box.
- All reading happens on this PC (tesseract.js, `vendor\tesseract`); nothing goes online.
- The snapshot is deleted as soon as it has been read.
- The game must be in borderless windowed mode (the default).

**You moved ore to another place in the game:** tap **MOVE ▸** on STASH › ORES.
- On a line: that ore only. Change the amount to move just part of it.
- On a station: everything there, ticked; untick what stayed.
- Tap where it is now (stations, cities, My ship, My hangar), or **TYPE A NAME** for anywhere else, then SAVE.

This only changes your own list; it can't move anything in the game.

**Blueprint info:**
- Each blueprint says what it makes: Armor · Heavy · Arms, Ship weapon · Size 3 · Grade A · Military, and so on.
- The craft screen shows the item's base stats (damage reduction and temperatures, DPS and fire rate, shield HP, power,
  quantum speed…) and what they become with the quality of the batches you picked.
- Under each material it shows how its quality changes the item (quality 0 → 1000).
- The game data comes from the SC Wiki's scunpacked-data when you press Update data. That's about 60 MB once; only the
  numbers shown are kept.

Long lists and the scan forms scroll with a finger drag.

## Optional: Warchest button (MINING page)

If you use **Elguapoes Warchest** (a separate Star Citizen mining tool), the Edge Board can show its window on the Edge.
Switch it on in Edge Board settings › Companion apps; the MINING page's Weapons button then becomes a **Warchest** button
(Weapons stays on COMBAT and SHIP › POWER). Off by default: nothing changes on the panel until you switch it on.

> **Not affiliated.** This project is **not affiliated with, endorsed by or connected to Elguapoes Warchest or its author in any way whatsoever.**
> It does **not modify or change Warchest** (no patches, no edits to its files, nothing injected). It only starts the copy of Warchest
> **you installed yourself** and moves its window onto the Edge, as an easy viewing option. Warchest is **not included** here:
> download it yourself from its own page: https://github.com/Elguapoe/ElguapoesWarchest-Releases

## Safety

- Keys are only sent when Star Citizen is the window in front; Self-Destruct and Eject can't be pressed.
- The service only listens on your own PC (127.0.0.1) and refuses requests from websites.
- The panel window never takes focus from the game; touching it doesn't move your mouse.

## Changing the code

It's all plain, readable source (JavaScript, HTML, PowerShell); nothing is compiled or hidden.
Start with **HOW-IT-WORKS.md**. It is written so you, or an AI coding assistant, can find your way around.

## Help wanted

What's left to do, and the rules a change must keep, are in [TODO.md](TODO.md). Pull requests welcome.

## Licence

Code: **GPL-3.0** (see `LICENSE` and `COPYING-NOTICE.md`): use it, change it and share it freely; if you share a changed version, keep it open and keep the credits. (Versions before 2026-12-09 were public domain.) Third-party parts and game art: see `NOTICE.md`.
