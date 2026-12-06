// Find the Star Citizen install folder (the one holding LIVE / PTU) on any PC.
// Order: --sc-dir argument, settings.json "scDir", the RSI Launcher's own log, common install paths on every drive.
'use strict';
const fs = require('fs'), path = require('path');
const HERE = __dirname;
const ok = d => { try { return fs.readdirSync(d).some(ch => fs.existsSync(path.join(d, ch, 'Bin64', 'StarCitizen.exe'))); } catch { return false; } };
function fromSettings() { try { return JSON.parse(fs.readFileSync(path.join(HERE, 'settings.json'), 'utf8')).scDir; } catch { return null; } }
function fromLauncherLog() {
  const f = path.join(process.env.APPDATA || '', 'rsilauncher', 'logs', 'log.log');
  let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch { return null; }
  const found = [...t.matchAll(/([A-Za-z]:(?:\\\\|\\)[^"'\r\n]*?StarCitizen)(?:\\\\|\\)(?:LIVE|PTU|EPTU|TECH-PREVIEW)/g)].map(m => m[1].replace(/\\\\/g, '\\'));
  for (const d of found.reverse()) if (ok(d)) return d;
  return null;
}
function fromCommonPaths() {
  const subs = ['Program Files\\Roberts Space Industries\\StarCitizen', 'Roberts Space Industries\\StarCitizen', 'RSI\\StarCitizen', 'StarCitizen',
    'Games\\Roberts Space Industries\\StarCitizen', 'Games\\StarCitizen', 'Games\\RSI\\StarCitizen'];
  for (const drive of 'CDEFGHIJKLMNOPQRSTUVWXYZ') for (const s of subs) { const d = drive + ':\\' + s; if (ok(d)) return d; }
  return null;
}
function find(argDir) {
  for (const d of [argDir, fromSettings(), fromLauncherLog(), fromCommonPaths()]) if (d && ok(d)) return d;
  return argDir || fromSettings() || 'C:\\Program Files\\Roberts Space Industries\\StarCitizen';
}
function saveSetting(key, value) {
  const f = path.join(HERE, 'settings.json'); let s = {};
  try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { }
  s[key] = value; fs.writeFileSync(f, JSON.stringify(s, null, 1));
}
module.exports = { find, ok, saveSetting };
if (require.main === module) console.log(find(process.argv[2]));
