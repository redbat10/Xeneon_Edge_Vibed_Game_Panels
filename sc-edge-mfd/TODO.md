# SC Edge MFD: what's left to do (help welcome)

Pull requests are welcome for anything here. Open an issue first if you want to claim something or talk it through.

**House rules any change must keep:**
- **Screen reading only pre-fills.** Nothing is saved until the user checks it and taps SAVE / ADD ALL, and a scan only
  starts from a user tap. Nothing watches the screen.
- **No game-server reading, no game memory reading,** and no changes to game files while Star Citizen is running.
  Local `Game.log` reading and the official telemetry are fine.
- **Everything stays local.** No uploads, and no new online service without asking.
- **Everything new is a toggle or a hideable page,** so people who don't want it lose nothing.
- **Licence:** the SC panel is GPL-3.0 (see `LICENSE`, `COPYING-NOTICE.md`), and contributions come in under it. Credit
  borrowed code in `NOTICE.md`.
- **Run the checks before sending:**
  `node tests/gamelog-test.js`, `node tests/stash-test.js`, `node tests/ocr-parse-test.js`, `node tests/haul-custom-test.js`

## Needs someone in the game (testers)
- [ ] **Snapshot box over the game:** with Star Citizen in borderless windowed mode, check that the box shows on top,
  that Esc cancels it, and that focus returns to the game afterwards. It works on the desktop, but nobody has checked it
  over the game yet. (`snip.ps1`)
- [ ] **Refinery scans at other resolutions and UI scales.** Each row and digit is found from positions; only 2560-wide
  screenshots have been tried. (`readRefineryRows` in `mfd.html`)
- [ ] **Digit shapes for 2, 6, 7 and 9.** `ocr-digits-seed.json` only has 0, 1, 3, 4, 5 and 8, taken from one completed
  work order. A cropped screenshot of a refinery screen showing the others (quality/yield columns) would let them be added.
  Until then those digits fall back to the general reader and show orange.
- [ ] **One normal hauling contract:** check whether pick-up objectives and SCU per stop show up in `Game.log` the way
  the HAULING ROUTE view expects. (`gamelog.js`)

## Features not built yet
- [ ] **Load order / placement planner (hauling):**
  - from the HAULING route stops, show what to load first: the last stop's cargo deepest, the first stop's cargo near
    the door;
  - list the boxes and SCU per stop;
  - ideally fit the boxes to the ship's cargo grid (grid sizes from the game data);
  - start with a plain list, then maybe a grid drawing.
- [ ] **Name a box:**
  - the game log gives each container a number when you move an item into it inside the inventory screen;
  - let the user pick "this is my 1/8 SCU gem box at Levski" from a drop-down, then move one item in, and the panel links
    the name to the container number;
  - see `Add Inventory Management Move` lines in `gamelog.js`.
- [ ] **Windowed version for any monitor:** a normal window you can move and resize on a second monitor (or a tablet
  browser on the same PC), for people without a XENEON EDGE.
  - Today the "window" display mode (`display.mode` in `custom.js`, placed by `mfd-host.ps1`) is a frameless window
    pinned to the Edge.
  - Wanted: a choice of monitor, any size, a remembered position, and still never stealing focus from the game.
  - **The user decides how to use it.** Every piece is its own setting, offered as a choice in setup and changeable
    later in the customizer, with no fixed bundle:
    - **Where it shows:** on the Edge, in a window on any monitor (pick which), inside the Edge Board, or nowhere (Stream
      Deck only).
    - **How it starts:** by itself with the game (and closes with it), from its own shortcut / tray icon / Start menu
      entry, or only when started by hand.
    - **Companion app:** run on its own without the Edge Board, or as one of the Edge Board's companion apps (the way
      the optional Warchest window works). Either is fine.
    - **Stream Deck:** on or off, usable with or without the window.
  - Any mix should work, e.g. a window on a second monitor plus Stream Deck keys, Stream Deck only, or the Edge only.
  - The page itself already scales to any size (it's plain HTML from `bridge.js` on `127.0.0.1:29430`), so this is mostly
    host-window work plus a setting in the customizer.
- [ ] **Stream Deck export:** the customizer already exports the buttons as an iCUE widget (`icue-export.js`). Add an
  export that makes a Stream Deck profile (or a small Stream Deck plugin), so each Stream Deck key presses the same
  action through the bridge.
  - The keys can fire through the bridge's tap API, so key bindings stay in one place.
  - The keys can light up with the game's state, as the panel buttons do.
  - Bridge POSTs need the `x-mfd: 1` header. Keep it local-only.
  - It must work with no panel window open at all (Stream Deck only) as well as next to the window or the Edge.
  - Prior art: SC Telemetry for Stream Deck (MIT) is worth a look; credit it in `NOTICE.md` if code is reused.
- [ ] **Prices / best place to sell** for ores in stock. Check the data source's terms first (UEX or similar).
- [ ] **Ship-mining ore bags:** nothing about them shows up in the logs we've seen. If you find a log line or telemetry
  field for them, open an issue.

## Waiting on Star Citizen (CIG)
- [ ] **Current location from telemetry,** for the RS table's "where you are", once 5.0 telemetry is switched back on.
  The 4.x live telemetry has no location.
- [ ] **Inventory amounts and quality in the log.** Today the log has item moves but no amounts or quality, and drops
  outside the inventory screen have no target, which is why the scans exist.

## Known rough edges (good first pull requests)
- [ ] **17 of 1,620 blueprints have no stats.** Their item isn't in `ship-items.json` / `fps-items.json` under the same
  class name. (`addStats` in `mining.js`)
- [ ] **The "YOURS" stats on the craft screen are approximate.** They use base stat × each material's quality modifier,
  with a straight line between the game data's Q-min and Q-max points. It needs comparing against real crafted items.
  (`modAt` / `drawCraft` in `mfd.html`)
- [ ] **Failed-sale matching** pairs a failed sale with the newest sale within 15 s; a cleaner signal would be better.
  (`gamelog.js`)
- [ ] **Game data typos:** a few quality modifiers say ×9 where ×0.9 is meant. The panel flags them as "game data looks
  wrong" instead of guessing; a table of known fixes would be nicer. (`modLine` in `mfd.html`)
