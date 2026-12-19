// Changes the "How you use the panel" settings (customizer > Display) from setup or a script, keeping everything else.
//   node tools/set-display.js where=monitor start=withGame streamDeck=true windowButtons=true
//   node tools/set-display.js --show        (prints the current values)
// A running panel service keeps its own copy: restart it (or save once in the customizer) to pick the change up.
'use strict';
const path = require('path');
const DIR = path.join(__dirname, '..');
const custom = require(path.join(DIR, 'custom.js')), { PAGES } = require(path.join(DIR, 'layout.js'));
const KEYS = ['where', 'monitor', 'onTop', 'start', 'streamDeck', 'windowButtons'];
const c = custom.load(DIR, PAGES);
const args = process.argv.slice(2);
if (!args.length || args.includes('--show')) { console.log(JSON.stringify(Object.fromEntries(KEYS.map(k => [k, c.display[k]])))); process.exit(0); }
for (const a of args) {
  const m = /^(\w+)=(.*)$/.exec(a);
  if (!m || !KEYS.includes(m[1])) { console.error('unknown setting: ' + a + ' (allowed: ' + KEYS.join(', ') + ')'); process.exit(1); }
  c.display[m[1]] = m[2] === 'true' ? true : m[2] === 'false' ? false : m[2];
}
const out = custom.save(DIR, c, PAGES);   // sanitize() drops anything that isn't a valid choice
console.log('saved: ' + JSON.stringify(Object.fromEntries(KEYS.map(k => [k, out.display[k]]))));
