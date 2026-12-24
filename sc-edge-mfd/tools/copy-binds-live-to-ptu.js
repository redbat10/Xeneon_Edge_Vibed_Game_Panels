// Copy Star Citizen keybinds LIVE -> PTU, swapping joystick 1/2 so each stick keeps its binds.
// LIVE: js1 = left stick, js2 = right stick.  PTU: js1 = right, js2 = left (read from the files, not assumed).
// Usage: node copy-binds-live-to-ptu.js [--apply]   (without --apply it only reports what it would do)
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const SC = require('../scdir').find();   // found automatically
const rel = 'user\\client\\0\\Profiles\\default\\actionmaps.xml';
const liveF = path.join(SC, 'LIVE', rel), ptuF = path.join(SC, 'PTU', rel);
const apply = process.argv.includes('--apply');

const running = execFileSync(require('path').join(process.env.SystemRoot || 'C:\Windows', 'System32', 'tasklist.exe'), ['/FI', 'IMAGENAME eq StarCitizen.exe', '/NH'], { encoding: 'utf8' });
if (/StarCitizen\.exe/i.test(running)) { console.error('Star Citizen is running. Close it first (it rewrites keybinds on exit).'); process.exit(1); }

const live = fs.readFileSync(liveF, 'utf8'), ptu = fs.readFileSync(ptuF, 'utf8');
const sticks = xml => {
  const m = {}; const re = /<options type="joystick" instance="(\d+)" Product="([^"]*)"/g; let x;
  while ((x = re.exec(xml))) m[x[1]] = x[2].trim();
  return m;
};
const ls = sticks(live), ps = sticks(ptu);
console.log('LIVE sticks:', ls); console.log('PTU sticks: ', ps);
// map LIVE instance -> PTU instance by matching product names
const map = {};
for (const [li, prod] of Object.entries(ls)) { const pi = Object.entries(ps).find(([, p]) => p === prod); if (pi) map[li] = pi[0]; }
console.log('instance map LIVE->PTU:', map);
if (!Object.keys(map).length) { console.error('No matching sticks found, stopping.'); process.exit(1); }

// 1) rebind inputs: jsN_ -> jsMap(N)_ (single pass with placeholders so 1<->2 swaps don't collide)
let out = live.replace(/input="js(\d+)_/g, (all, n) => `input="js@@${map[n] || n}_`).replace(/js@@/g, 'js');
// 2) the <options type="joystick" instance="N" Product="..."> blocks: renumber so each product keeps its own settings
out = out.replace(/<options type="joystick" instance="(\d+)"( Product="[^"]*")/g, (all, n, prod) => `<options type="joystick" instance="@@${map[n] || n}"${prod}`).replace(/instance="@@/g, 'instance="');

// checks
const count = (xml, re) => (xml.match(re) || []).length;
const before = { rebinds: count(live, /<rebind /g), js1: count(live, /input="js1_/g), js2: count(live, /input="js2_/g), kb: count(live, /input="kb\d_/g) };
const after = { rebinds: count(out, /<rebind /g), js1: count(out, /input="js1_/g), js2: count(out, /input="js2_/g), kb: count(out, /input="kb\d_/g) };
console.log('LIVE file :', before); console.log('new PTU   :', after);
const ok = before.rebinds === after.rebinds && before.kb === after.kb &&
  before.js1 === after[`js${map['1']}`] && before.js2 === after[`js${map['2']}`];
// every LIVE action/bind pair should exist in the output with the stick swapped
const pairs = xml => { const s = new Set(); const re = /<action name="([^"]+)">\s*((?:<rebind [^>]*\/>\s*)+)<\/action>/g; let x; while ((x = re.exec(xml))) for (const r of x[2].match(/input="[^"]*"/g)) s.add(x[1] + '|' + r); return s; };
const lp = pairs(live), op = pairs(out); let miss = 0;
for (const k of lp) { const [a, inp] = k.split('|'); const exp = a + '|' + inp.replace(/js(\d+)_/, (m, n) => 'js' + (map[n] || n) + '_'); if (!op.has(exp)) miss++; }
console.log('action/bind pairs:', lp.size, 'missing after swap:', miss);
console.log('PTU sticks after write:', sticks(out));
if (!ok || miss) { console.error('CHECK FAILED, nothing written.'); process.exit(1); }
if (!apply) { console.log('Dry run OK. Re-run with --apply to write.'); process.exit(0); }
const backup = ptuF.replace(/\.xml$/, '.before-live-copy-' + new Date().toISOString().replace(/[:.]/g, '-') + '.xml');
fs.copyFileSync(ptuF, backup);
fs.writeFileSync(ptuF, out);
console.log('Written:', ptuF); console.log('Backup :', backup);
