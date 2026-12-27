# Third-party material

**This is an unofficial Star Citizen fan project, not affiliated with the Cloud Imperium group of companies.**
All content not authored by this project's contributors is the property of its respective owners.
Star Citizen®, Squadron 42®, Roberts Space Industries® and Cloud Imperium® are registered trademarks
of Cloud Imperium Rights LLC. Free to use and share; not for sale.

| Material | Source | Terms |
|---|---|---|
| Star Citizen HUD / UI icons (`icons/raw-game`, names starting `g-`) | Copied by `setup` from your own game install (`Data.p4k`) | © Cloud Imperium Games; personal, non-commercial fan use |
| Component icons and maker badges (`sc-*`, `brand-*`) | Star Citizen Wikis `star-citizen-assets` repository (downloaded by setup) | © Cloud Imperium Games; fan use |
| Ship top/side pictures (`icons/ships`, 251 ships) | FleetYards.net API (included; setup can fetch newer ships) | Renders © Cloud Imperium Games; FleetYards fan-content rules. Data from FleetYards.net. |

| Commodity names for the HAULING logbook | Same Star Citizen Wiki data (`resources/commodities.json`), fetched by the same Update button | Game data © Cloud Imperium Games |
| Mining data (rock signatures, ores per place), commodity names, blueprint recipes, item stats (ship-items / fps-items) | Star Citizen Wiki, github.com/StarCitizenWiki/scunpacked-data (NOT included; downloaded on your PC when you press Update) | Game data © Cloud Imperium Games, extracted and published by the Star Citizen Wiki for fan use |
| Vitals / misc icons (`gi-*`) | game-icons.net (downloaded by setup) | CC BY 3.0, artists listed in `icons/CREDITS.txt` |
| `runtime/node.exe` | Node.js, nodejs.org | MIT and bundled licences: `runtime/LICENSE` |
| `vendor/icuewidget-cli` | Corsair iCUE Widget CLI (npm `icuewidget-cli`) | Apache-2.0: `vendor/icuewidget-cli/LICENSE` |
| `vendor/tesseract` (text reader for the SCAN buttons) | tesseract.js 7.0.0 and tesseract.js-core 7.0.0 (github.com/naptha), English model from github.com/tesseract-ocr/tessdata_fast | Apache-2.0: licence files in `vendor/tesseract` |
| Refinery screen text parsing in `ocr-parse.js` (marked block) | Moody's SC Companion, github.com/moodytechndev/sc-companion-releases (`refinery-ocr.js`) | MIT, © 2026 Moody Technical Development Solutions; full notice at the top of `ocr-parse.js` |

Ship pictures are included for free, non-commercial sharing only. The game's HUD icons are not shipped; setup copies them from each player's own install.

## Ideas and research credited (no code copied)

The HAULING page's game-log reader (`gamelog.js`) is this project's own code. Which `Game.log` lines are useful, and how to
follow contracts across sessions (the game re-announces running contracts after you log in), were learned by reading these
open-source Star Citizen tools. Thank you:

- **VerseKit** by Xharig, github.com/Xharig/VerseKit (GPL-3.0)
- **Edge Cockpit** by pcanilho, github.com/pcanilho/edge-cockpit (GPL-3.0)

Every line format was then checked against real 4.10 game logs before it was used.

## VerseTime (planet sizes and day lengths)
The radius and length of day of each planet and moon in `geo.js` come from VerseTime (https://github.com/dydrmr/VerseTime, GPL-3.0), measured by the Murphy Exploration Group. Nyx I was measured by us.
