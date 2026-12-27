// Builds the shareable folder (and zip) for friends: code, docs, bundled Node and Corsair's packer, the keyboard profile.
// Never copies personal files: custom.json, settings.json, logs, cache, keybind backups, tests, downloaded game art.
// Usage: node tools/make-share.js [outDir]
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const SRC = path.join(__dirname, '..');
const OUT_ROOT = process.argv[2] || path.join(SRC, '..', 'SC-Edge-MFD-Share');
const OUT = path.join(OUT_ROOT, 'SC-Edge-MFD');
const FILES = ['bridge.js', 'layout.js', 'custom.js', 'scdir.js', 'keys.js', 'pb.js', 'p4k.js', 'cryxml.js', 'icue-export.js', 'shared.js', 'mining.js', 'places.js', 'parts.js', 'geo.js', 'pins.js', 'pins-ui.js', 'guide.js', 'route.js', 'eye.js', 'eye.ps1', 'eye-font.json', 'net.js', 'gamelog.js', 'stash.js', 'ocr-parse.js', 'ocr-digits-seed.json', 'snip.ps1', 'TODO.md',
  'mfd.html', 'ship-mfd.html', 'editor.html', 'mock-actions.json', 'mfd-host.ps1', 'cursor-swap.ps1', 'cursor-swap.vbs', 'open-customizer.ps1', 'open-customizer.vbs',
  'launch-rsi-with-mfd.vbs', 'start-panel.vbs', 'start-panel.cmd', 'customizer.cmd', 'SETUP.cmd', 'setup.ps1',
  'README.md', 'HOW-IT-WORKS.md', 'LICENSE', 'COPYING-NOTICE.md', 'NOTICE.md',
  'tools/setup-keys.js', 'tools/export-sc-keys.js', 'tools/get-icons.js', 'tools/get-game-icons.js', 'tools/get-ships.js', 'tools/clean-icons.js',
  'tools/copy-binds-live-to-ptu.js', 'tools/make-share.js', 'share-keys/layout_SC_Edge_MFD_exported.xml',
  'panel-window.ps1', 'flags.js', 'deck-relay.js', 'deck.js', 'streamdeck/com.redbat10.scpanel.sdPlugin/manifest.json', 'streamdeck/com.redbat10.scpanel.sdPlugin/plugin.js',
  'streamdeck/com.redbat10.scpanel.sdPlugin/pi.html', 'streamdeck/com.redbat10.scpanel.sdPlugin/imgs/plugin.svg', 'streamdeck/com.redbat10.scpanel.sdPlugin/imgs/category.svg',
  'streamdeck/com.redbat10.scpanel.sdPlugin/imgs/action.svg', 'streamdeck/com.redbat10.scpanel.sdPlugin/imgs/key.svg',
  'streamdeck/com.redbat10.scpanel.sdPlugin/imgs/auto.svg', 'tools/make-deck-profiles.js', 'tools/deck-view.js', 'tools/set-display.js',
  ...['Virtual', '15 keys', '32 keys', 'Mini', 'Neo', 'Plus'].map(n => 'streamdeck/com.redbat10.scpanel.sdPlugin/profiles/SC Panel (' + n + ').streamDeckProfile')];
const cp = (a, b) => { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); };
fs.rmSync(OUT, { recursive: true, force: true });
for (const f of FILES) cp(path.join(SRC, f), path.join(OUT, f));
fs.cpSync(path.join(SRC, 'vendor', 'icuewidget-cli'), path.join(OUT, 'vendor', 'icuewidget-cli'), { recursive: true });
fs.cpSync(path.join(SRC, 'vendor', 'tesseract'), path.join(OUT, 'vendor', 'tesseract'), { recursive: true });   // screen reading, all local
// Node runtime: this exact node.exe and its licence
const nodeDir = path.dirname(process.execPath);
cp(process.execPath, path.join(OUT, 'runtime', 'node.exe'));
for (const l of ['LICENSE', 'LICENSE.txt']) if (fs.existsSync(path.join(nodeDir, l))) { cp(path.join(nodeDir, l), path.join(OUT, 'runtime', 'LICENSE')); break; }
fs.writeFileSync(path.join(OUT, 'runtime', 'README.txt'), `Node.js ${process.version} (nodejs.org), included so nothing needs installing. Licence: LICENSE in this folder.\n`);
fs.mkdirSync(path.join(OUT, 'icons'), { recursive: true });
// ship pictures are shipped (free fan sharing); setup only downloads ships added since
fs.cpSync(path.join(SRC, 'icons', 'ships'), path.join(OUT, 'icons', 'ships'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'icons', 'README.txt'), 'ships/: top/side ship pictures (FleetYards.net, renders (c) CIG), included. The game\'s HUD icons are copied here from your own install by SETUP.cmd.\n');
// safety: no personal data may be in the copy
// personal markers: user name, this PC's work folders, and the real telemetry passphrase value (read, never printed)
// plus any words listed in the environment variable EB_PRIVATE_WORDS (comma separated): kept out of this file so it can be shared
const marks = [process.env.USERNAME, 'AI-Work', 'discord.env', ...String(process.env.EB_PRIVATE_WORDS || '').split(',').map(x => x.trim())].filter(Boolean);
try { const sc = require('../scdir').find(); for (const ch of ['LIVE', 'PTU', 'EPTU']) { try { const v = (fs.readFileSync(path.join(sc, ch, 'user.cfg'), 'utf8').match(/passphrase\s*=\s*(\S+)/) || [])[1]; if (v && v.length > 5) marks.push(v); } catch { }
  try { const v = (fs.readFileSync(path.join(sc, ch, 'user', 'client', '0', 'Profiles', 'default', 'attributes.xml'), 'utf8').match(/passphrase"\s+value="([^"]+)"/i) || [])[1]; if (v && v.length > 5) marks.push(v); } catch { } } } catch { }
try { const v = fs.readFileSync(path.join(__dirname, '..', 'cache', 'passphrase.txt'), 'utf8').trim(); if (v.length > 5) marks.push(v); } catch { }   // the one the game made up, or you typed in
const bad = []; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p);
  else if (!/\.(png|webp|jpg|gif|ico|wasm|gz|traineddata)$/i.test(e.name) && !/^runtime([\\/]|$)/.test(path.relative(OUT, p)) && !/make-share\.js$/.test(p)) { const t = fs.readFileSync(p, 'utf8');
    if (marks.some(k => t.toLowerCase().includes(k.toLowerCase()))) bad.push(path.relative(OUT, p)); } } };
walk(OUT);
if (bad.length) { fs.rmSync(path.join(OUT_ROOT, 'SC-Edge-MFD.zip'), { force: true }); fs.rmSync(OUT, { recursive: true, force: true }); console.error('PERSONAL DATA FOUND, not zipping:', bad.join(', ')); process.exit(1); }
const zip = path.join(OUT_ROOT, 'SC-Edge-MFD.zip');
fs.rmSync(zip, { force: true });
execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Compress-Archive -LiteralPath $env:EB_OUT -DestinationPath $env:EB_ZIP -CompressionLevel Optimal'], { stdio: 'inherit', env: { ...process.env, EB_OUT: OUT, EB_ZIP: zip } });   // paths as data, never as part of the command
const size = d => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
console.log(`folder: ${OUT} (${(size(OUT) / 1e6).toFixed(1)} MB)\nzip:    ${zip} (${(fs.statSync(zip).size / 1e6).toFixed(1)} MB)`);
