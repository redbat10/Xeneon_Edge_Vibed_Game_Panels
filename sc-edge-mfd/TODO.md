# SC Edge MFD: what's left to do (help welcome)

Pull requests are welcome for anything here. Open an issue first if you want to claim something or talk it through.

**House rules any change must keep:**
- **Screen reading only pre-fills.** Nothing is saved until the user checks it and taps SAVE / ADD ALL, and a scan only
  starts from a user tap. The one exception is PINS' READ POSITION: off by default, only the top right corner, only while a
  pin is followed or dropped with the game in front, never saved or sent. Nothing else watches the screen.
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
- [ ] **READ POSITION at other resolutions, HDR and UI settings.** Only tried on 5120 × 1440. (`eye.js`, `eye.ps1`)
- [ ] **Two open contracts with exactly the same title** and no objectives in the log: which is which is a guess until one of
  them ends. (`tracked` in `gamelog.js`)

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
- [ ] **Telemetry passphrase entry (5.0+):** since 5.0, the game makes its own telemetry passphrase (Options › Game
  Telemetry Passphrase, with a Regenerate button). The panel needs it to connect.
  - Checked on 5.0 LIVE (2026-12-19): the game saves it in the profile as
    `<Attr name="GameTelemetryPassphrase" value="...">` in `user/client/0/Profiles/default/attributes.xml`, and the
    bridge already reads it from there automatically. So for most people **nothing needs typing**.
  - Order today: `cache/passphrase.txt`, then `user.cfg`, then the profile.
  - Still wanted, as a fallback: a passphrase box in SETUP and in the customizer.
  - Plus a **SCAN** button that reads it from the Options screen with the snapshot box. Pre-fill only: the user checks it
    and taps SAVE.
  - Show a clear "wrong or missing passphrase" message on the panel when the game refuses the connection (gRPC status 16),
    pointing to that box. After Regenerate the old one stops working.
  - Never print or publish the passphrase.
- [ ] **Patch day for STASH:** when a new game version shows up in `Game.log` (FileVersion / Build), ask what happened to
  the inventory:
  - **WIPED:** clear the stock (orders and blueprints kept or cleared, as the user picks);
  - **MOVED TO NEW HOME:** move every station's stock to one place the user picks, the same as MOVE ALL, but for all
    stations;
  - **NOTHING CHANGED:** keep everything.

  Keep a backup of `cache/stash.json` from before the choice, with an UNDO. Never change anything without the user's
  answer.
- [x] **Windowed version for any monitor** (built 2026-12-13, `panel-window.ps1`): a normal window you can move and
  resize on any monitor, remembers its spot, never takes the keyboard from the game. Customizer › Display ›
  *How you use the panel*: where it shows (Edge / window on a monitor / no window), how it starts (with the game /
  own shortcut with tray icon / by hand), keep on top. **Still wanted:** testers with other monitor layouts and
  Windows display scaling (125 %, 150 %), and touch on a non-Edge touchscreen.
- [x] **Stream Deck keys** (built 2026-12-13, `streamdeck/com.redbat10.scpanel.sdPlugin`, `deck.js`): a Stream Deck
  plugin; each key = one panel button, presses through the bridge's `/api/press` and lights up like the panel button
  (`/api/deck`, shared `flags.js`). Works with no panel window (choose *No window*). **Still wanted:** testers with a
  real Stream Deck / Stream Deck +, and a one-click "export the whole page as a Stream Deck profile" on top of the
  per-key picker (Elgato's `.streamDeckProfile` format).
- [ ] **The panel window as an Edge Board companion app** (optional, off by default), like the Warchest window.
- [ ] **Prices / best place to sell** for ores in stock. Check the data source's terms first (UEX or similar).
- [ ] **Ship-mining ore bags:** nothing about them shows up in the logs we've seen. If you find a log line or telemetry
  field for them, open an issue.

## Waiting on Star Citizen (CIG)
- [ ] **Use the 5.0 telemetry location** for the MINING card's and RS table's "where you are". 5.0 LIVE sends it, so
  this one is ready to build.
  - The data is `actor.state.location.hierarchy`, e.g. Nyx System › Nyx › People's Service Station Delta, plus
    `jurisdiction`.
  - While seated in a ship, the game only sends the system. Keep the last detailed place until the system changes, and
    show it as "last at …".
  - The names need matching to the mining data's place names.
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

## Stream Deck = the Edge's buttons, window = information (2026-12-13)
- [x] Auto keys follow the panel page; groups as folders (All Emotes), More key, page key (tap = next tab, hold = Auto)
- [x] Spare keys = info only (Breathable / Not breathable, Oxygen, Health, Outside temp)
- [x] Ready-made profiles in the plugin: Virtual, 15, 32, Mini, Neo, Plus (tools/make-deck-profiles.js)
- [x] Deck relay (deck-relay.js): STASH / HAULING tabs, + NEW ORDER, forms (boxes, keypad, CAPTURE, DRAW BOX, SAVE, CANCEL) on the deck
- [x] Monitor window shows everything like the Edge (user's choice); "information only" is an opt-out tick box (windowButtons:false)
- [x] Deck in a form: only CANCEL / DRAW BOX / CAPTURE / SAVE / Next box / Keypad; places, methods and ores stay in the window
- [x] Window takes the keyboard when a form box is picked or when you click it; gives it back on SAVE / CANCEL / Esc
- [x] Stack size only when adding ores from your inventory (not in refinery forms)
- [x] In-game: deck colours change per ship (Mustang = CNOU), DRAW BOX works
- [ ] In-game: Breathable flips; number pad typing in the window; refinery capture of a completed order (read 1 of 3 live, 3 of 3 on the Dec 10 picture: check what was grabbed)
- [ ] Only one panel at a time: when the monitor window starts, close the Edge Board's SC page (both got every deck tap)
- [ ] Edge host: number keys into forms like the window
- [ ] Testers wanted: real 15-key / XL / Mini / Neo / Plus (do the bundled profiles import?)
