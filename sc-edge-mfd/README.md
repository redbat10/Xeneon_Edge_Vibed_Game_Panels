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

## Two ways to show it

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

**Where you are:** tap the place name on the card and pick it. When the game starts sending your location in its
telemetry (expected with 5.0), the card follows it by itself.

**The data** comes from the Star Citizen Wiki's game-data dump (github.com/StarCitizenWiki/scunpacked-data), which is
pulled from the game's own files every patch. It is Cloud Imperium's game data published by the Wiki, so it is **not
included** in this package: the first time, tap **GET MINING DATA** on the card, and after a game patch tap
**Update data** on the RS table page. It downloads two files (about 1.7 MB) from GitHub, only when you press the button,
and keeps a small processed copy in `cache\mining-data.json`. The page shows which game version the data is from.
Switch the card off in the customizer (side panel › Mining).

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

## Licence

Code: **GPL-3.0** (see `LICENSE` and `COPYING-NOTICE.md`): use it, change it and share it freely; if you share a changed version, keep it open and keep the credits. (Versions before 2026-12-09 were public domain.) Third-party parts and game art: see `NOTICE.md`.
