// Copy the game's own status/HUD icons (SVG) out of Data.p4k into icons/raw-game (read-only on the game files).
// Usage: node tools/get-game-icons.js [LIVE|PTU]
'use strict';
const fs = require('fs'), path = require('path');
const { extractMatching } = require('../p4k');
const ch = process.argv[2] || 'LIVE';
const OUT = path.join(__dirname, '..', 'icons', 'raw-game');
fs.mkdirSync(OUT, { recursive: true });
const re = /\\(Visor\\Status|MobiGlas\\PersonalStatus)\\[^\\]+\.svg$|\\H_HUDScreens\\icon_common_status_widget_[^\\]+\.svg$|\\General\\CommonIcons\\[^\\]+\.svg$/i;
const SC = require('../scdir').find();
const files = extractMatching(path.join(SC, ch, 'Data.p4k'), re, 800);
let n = 0;
for (const [name, buf] of Object.entries(files)) {
  if (!buf || buf.length > 300000) continue;
  const parts = name.split('\\'), base = parts.pop().replace(/[^A-Za-z0-9_.-]/g, '_');
  const prefix = /Visor\\Status/i.test(name) ? 'visor-' : /PersonalStatus/i.test(name) ? 'mobi-' : /CommonIcons/i.test(name) ? 'common-' : 'hud-';
  fs.writeFileSync(path.join(OUT, prefix + base), buf); n++;
}
console.log('copied', n, 'icons to icons/raw-game');
