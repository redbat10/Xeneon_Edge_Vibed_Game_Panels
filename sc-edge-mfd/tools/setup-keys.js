// Give every unbound panel button a spare keyboard combo in a channel's actionmaps.xml (game must be closed).
// Usage: node tools/setup-keys.js LIVE [PTU ...] [--apply]
'use strict';
const path = require('path');
const { execFileSync } = require('child_process');
const keys = require('../keys');
const { PAGES } = require('../layout');
const SC = require('../scdir').find();   // found automatically
const BLOCKED = new Set(['v_self_destruct', 'v_eject', 'v_emergency_exit']);
const apply = process.argv.includes('--apply');
const chans = process.argv.slice(2).filter(a => !a.startsWith('--'));
if (/StarCitizen\.exe/i.test(execFileSync(require('path').join(process.env.SystemRoot || 'C:\Windows', 'System32', 'tasklist.exe'), ['/FI', 'IMAGENAME eq StarCitizen.exe', '/NH'], { encoding: 'utf8' }))) {
  console.error('Star Citizen is running: close it first.'); process.exit(1);
}
// every action on the panel as customised (custom.json), or the default layout
const names = require('../custom').actionsUsed(require('../custom').load(path.join(__dirname, '..'), PAGES)).filter(n => !BLOCKED.has(n));
for (const ch of chans) {
  const b = keys.loadBindings(SC, ch, path.join(__dirname, '..', 'cache'));
  const missing = names.filter(n => !b.actions[n]);
  const plan = keys.planBindings(b, names);
  console.log(`== ${ch}: ${plan.length} buttons need a key` + (missing.length ? ` (not in this game version: ${missing.join(', ')})` : ''));
  for (const p of plan) console.log('   ' + p.action.padEnd(44) + p.kb.toUpperCase());
  if (apply && plan.length) {
    const r = keys.applyBindings(SC, ch, plan);
    const after = keys.loadBindings(SC, ch, path.join(__dirname, '..', 'cache'));
    const ok = plan.filter(p => (after.actions[p.action] || {}).kb === p.kb).length;
    console.log(`   written ${r.count}, verified ${ok}/${plan.length}; backup ${r.backup}`);
  }
}
