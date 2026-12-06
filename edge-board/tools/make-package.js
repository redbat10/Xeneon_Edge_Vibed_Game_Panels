// Builds the friend package: <parent folder>\Edge-Board-Share\Edge-Board\ (plain folder) + Edge-Board.zip
//   node tools\make-package.js [outDir]
// Copies a fixed list of files (never config.json, cache\, logs or backups), adds Node.js as runtime\node.exe,
// blanks personal defaults (weather town), and refuses to finish if anything personal shows up in a text file.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..');
const P = require(path.join(ROOT, 'packs'));
const OUT = process.argv[2] || path.join(ROOT, '..', 'Edge-Board-Share');
const DIR = path.join(OUT, 'Edge-Board');
const FILES = ['server.js', 'packs.js', 'helper.ps1', 'host.ps1', 'start-board.vbs', 'stop-board.ps1', 'install.ps1', 'uninstall.ps1',
  'INSTALL.cmd', 'UNINSTALL.cmd', 'README.md', 'GAME-PANELS.md', 'LICENSE', 'CREDITS.txt', 'config.default.json', 'board', 'templates', 'games/starcitizen',
  'tools/icue-panel.js', 'tools/build-icue-widgets.js', 'tools/sensors-setup.ps1', 'tools/restart-hwinfo.ps1', 'vendor', 'icue-widgets'];
// fresh iCUE widgets first (icue-widgets\dist + readable sources)
require('child_process').execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-icue-widgets.js')], { stdio: 'inherit' });
const SKIP = /\.bak-|\.orig$|~$/;

fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
for (const f of FILES) if (!fs.existsSync(path.join(ROOT, f))) { console.log('missing: ' + f); process.exit(1); }
function copy(rel) {
  const s = path.join(ROOT, rel), d = path.join(DIR, rel);
  if (fs.statSync(s).isDirectory()) { for (const n of fs.readdirSync(s)) if (!SKIP.test(n)) copy(path.join(rel, n)); }
  else { fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(s, d); }
}
for (const f of FILES) copy(f);

// personal defaults out: weather town (friends pick theirs in settings)
const cfgPath = path.join(DIR, 'config.default.json'), cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
cfg.weather = Object.assign(cfg.weather, { name: '', lat: null, lon: null });
for (const g of Object.values(cfg.games || {})) { if ('panel_dir' in g) g.panel_dir = ''; if ('exe' in g) g.exe = ''; }
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

// Node.js runtime (the same one that runs this script) + its licence
fs.mkdirSync(path.join(DIR, 'runtime'), { recursive: true });
fs.copyFileSync(process.execPath, path.join(DIR, 'runtime', 'node.exe'));
const lic = path.join(path.dirname(process.execPath), 'LICENSE');
if (fs.existsSync(lic)) fs.copyFileSync(lic, path.join(DIR, 'runtime', 'LICENSE'));

// nothing personal may ship: user name, private folders, the weather town, home paths
const user = os.userInfo().username;
// words that must never end up in a shared package: your Windows name and home folder, plus any you list in the
// environment variable EB_PRIVATE_WORDS (comma separated, e.g. your town) - kept out of this file so it can be shared too
const BAD = [user, os.userInfo().username, os.homedir(), 'AI-Work', 'discord.env', 'user.cfg', 'apps.local', ...String(process.env.EB_PRIVATE_WORDS || '').split(',').map(x => x.trim())].filter(Boolean);
const found = [];
(function scan(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n);
  if (fs.statSync(p).isDirectory()) { scan(p); continue; }
  if (!/\.(js|json|ps1|vbs|cmd|md|txt|html|css)$/i.test(n)) continue;
  const t = fs.readFileSync(p, 'utf8'); for (const b of BAD) if (t.toLowerCase().includes(b.toLowerCase())) found.push(path.relative(DIR, p) + ': "' + b + '"'); } })(DIR);
if (found.length) { console.log('STOPPED: personal text found, fix these first:\n  ' + found.join('\n  ')); process.exit(1); }

// zip it (one top folder "Edge-Board")
const entries = [];
(function walk(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p);
  else entries.push({ name: 'Edge-Board/' + path.relative(DIR, p).split(path.sep).join('/'), data: fs.readFileSync(p) }); } })(DIR);
const zip = path.join(OUT, 'Edge-Board.zip'); P.writeZip(zip, entries);
console.log('package: ' + DIR + '\nzip:     ' + zip + ' (' + (fs.statSync(zip).size / 2 ** 20).toFixed(1) + ' MB, ' + entries.length + ' files)');
