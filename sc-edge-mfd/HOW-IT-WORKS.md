# How SC Edge MFD works (for changing the code)

Plain Node.js (no npm packages), one HTML page for the panel, one for the customizer, a few
PowerShell scripts with inline C#. Everything runs on 127.0.0.1.

```
Star Citizen ──gRPC :2942──► bridge.js ──HTTP :29430──► mfd.html (panel, in Chrome/Edge)
     ▲                         │   ▲                      editor.html (customizer)
     └──── SendInput keys ─────┘   └── taps ◄── mfd-host.ps1 (no-focus window on the Edge)
```

## Files

| File | What it does |
|---|---|
| `bridge.js` | The service. Reads the game's telemetry (gRPC, schema pulled from `StarCitizen.exe`), serves the pages, presses keys, saves settings. Run `node bridge.js --mock` for fake data. |
| `layout.js` | The **default** pages and buttons (a button = game action + label + icon + optional state light). |
| `custom.js` | The settings model: turns layout.js into grid tiles, validates and saves `custom.json`, lists of options/cards/states. |
| `mfd.html` | The panel page: grid of tiles, side info cards, ship STATUS holo, auto page switching, themes. |
| `editor.html` | The customizer page (drag/resize tiles, pickers, all settings). |
| `shared.js` | Icon drawing and maker colour themes, used by both pages. |
| `gamelog.js` | Follows `Game.log`: contracts, stops, pick-up positions, trades, logbook. |
| `route.js` | HAULING's best order: finds places by name or log position, plans the stops (in a worker thread when it is a lot). |
| `places.js`, `geo.js` | The places of each system (downloaded once), and the maths for turning planets, bearings and distances. |
| `pins.js`, `pins-ui.js` | PINS: the saved list with its 30 minute rule, and the page/MFD view of it. |
| `guide.js` | The way back to a pin: where you are, which jump is best, bearing and distance. |
| `eye.js`, `eye.ps1`, `eye-font.json` | READ POSITION: takes the top right corner of the game window and reads the `r_DisplayInfo` numbers. An unsure reading is refused. |
| `keys.js` | Keybinds: reads default binds from `Data.p4k` + your `actionmaps.xml`, picks spare keys, sends keys (SendInput via inline C#). |
| `pb.js` | Minimal protobuf reader/writer + schema extraction from the game exe. |
| `p4k.js`, `cryxml.js` | Read files out of `Data.p4k` (ZIP64 + zstd) and CryEngine binary XML. |
| `scdir.js` | Finds the Star Citizen folder (settings.json, RSI Launcher log, common paths). |
| `icue-export.js` | Builds the `.icuewidget` (a frame showing the panel) with Corsair's packer in `vendor/icuewidget-cli`. |
| `mfd-host.ps1` | Frameless always-on-top window on the Edge that never takes focus; Chrome draws inside it, taps are forwarded through Chrome DevTools. Moves Discord to the Edge while the game runs (if enabled) and presses Discord's own Hide/Show Member List button through Windows UI Automation (no mouse; skipped if Discord renames it). Reads size/side from `/api/display`. |
| `cursor-swap.ps1` | Ctrl+Alt+E mouse jump (obeys the "cursorSwap" option). |
| `setup.ps1` | First-run setup. |
| `tools/` | `setup-keys.js` (add spare keys), `export-sc-keys.js` (control profile), `get-icons.js` / `get-game-icons.js` / `get-ships.js` / `clean-icons.js` (icon + picture fetch and sanitising), `copy-binds-live-to-ptu.js`. |

## Data model (`custom.json`)

```js
{ pages: [ { id, label, icon, hidden, kind: 'grid', tiles: [...] },
           { id: 'ship', kind: 'ship', views: { config: {tiles}, diag: {tiles}, power: {tiles} } } ],
  auto:    { ON_FOOT: 'foot', FLIGHT: 'flight', MINING: 'mining', ... },   // '' = don't switch
  side:    { vitals: true, contract: true, ... },  header: { server: true, shard: true, ... },
  options: { autoPages, shipColors, shipPictures, cursorSwap, keyLabels, standbyClock },
  themes:  { ARGO: { acc: '#ff8a1f', acc2: '#ffd24a' }, ... },
  display: { mode: 'window'|'icue', width, side: 'left'|'right', discord, discordHideMembers, rail, railWidth, sidePanel, sideWidth, alwaysShow } }
```

A tile sits on a 24 × 16 grid: `{ t: 'btn'|'label'|'folder'|'widget', x, y, w, h, ... }`.
Button fields: `a` (game action name), `label`, `icon`, `style: 'row'`, `lit` (state flag that lights it,
see `flags()` in mfd.html), `on`/`off` (`[label, icon]` swapped with the state), `hold`, `confirm`, `ms`.
Folders have `items` (buttons). Widgets: `diaglive` (warnings + weapons), `note` (`text`).
Everything is re-validated in `custom.js` `sanitize()` on save and load.

## HTTP API (127.0.0.1:29430)

GET `/` panel · `/editor` customizer · `/api/layout` (pages + routes/keys) · `/api/state` · `/events` (SSE live state) ·
`/api/custom` · `/api/actions` (every game action with its in-game name and key) · `/api/display`.
POST (header `x-mfd: 1` required): `/api/press {a, phase: tap|down|up, ms}` · `/api/custom` · `/api/custom/reset` ·
`/api/setup-keys {apply}` · `/api/export-icue` · `/api/export-keys`.

## Adding things

- **A new state light**: add a flag in `flags()` (mfd.html) from the telemetry state (`S.vehicle`, `S.actor`, `S.weapons`),
  then set `lit: 'yourFlag'` on a button (customizer shows existing ones).
- **A new info card**: add it in `renderSide()` behind `on('key')` and list it in `SIDE_CARDS` (custom.js).
- **A new default button/page**: edit `layout.js` (users who never customised get it straight away).
- **Telemetry fields**: run the bridge and open `http://127.0.0.1:29430/api/state` to see what the game sends.

## Testing

`node bridge.js --mock --port 29440` runs a second copy with fake data cycling through states
(`--mock-ship=CRUS_Star_Runner`, `--mock-hull-cycle`), so you can work on the pages without the game.
After editing, `node --check bridge.js`; for the HTML pages, open them and check the browser console.

## Rules the code keeps

Keys only go to the game when it is the foreground window; held keys are always released; modifiers are pressed
before the main key at finger speed (the game reads input once per frame); keybind files are only written with
the game closed and always backed up first; the service never listens beyond 127.0.0.1.
