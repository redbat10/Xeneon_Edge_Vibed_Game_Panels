// flags.js must give exactly what the panel's own flags() gave before it moved out of mfd.html.
// Compares against the old function (from a backup copy of mfd.html) on live states from a mock bridge.
//   node tests/flags-test.js <old mfd.html> [bridge url]
'use strict';
const fs = require('fs'), http = require('http');
const { scFlags } = require('../flags');
const old = fs.readFileSync(process.argv[2], 'utf8');
const body = old.slice(old.indexOf('function flags() {'), old.indexOf('function updateLit()'));
const oldFlags = new Function('S', "const E = (s, pre) => (s || '').replace(pre, '');\n" + body + '\nreturn flags();');
const url = (process.argv[3] || 'http://127.0.0.1:29440') + '/api/state';
const get = () => new Promise((res, rej) => http.get(url, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => res(JSON.parse(s))); }).on('error', rej));
(async () => {
  let fail = 0, n = 0;
  const samples = [{}, { vehicle: { state: { flight: { settings: { ifcs_coupled: { active: false } } } } } }];
  for (let i = 0; i < 8; i++) { samples.push(await get()); await new Promise(r => setTimeout(r, 1500)); }
  for (const S of samples) { n++; const a = JSON.stringify(oldFlags(S)), now = scFlags(S); delete now.transform;   /* new since the move */ const b = JSON.stringify(now); if (a !== b) { fail++; console.log('DIFF', a, '\n    ', b); } }
  console.log(fail ? fail + ' of ' + n + ' FAILED' : 'flags identical on ' + n + ' states'); process.exit(fail ? 1 : 0);
})();
