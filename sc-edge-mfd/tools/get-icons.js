// Download the chosen icons into icons/raw (untrusted), nothing else. Usage: node tools/get-icons.js
'use strict';
const fs = require('fs'), path = require('path');
const RAW = path.join(__dirname, '..', 'icons', 'raw');
const SC = 'https://raw.githubusercontent.com/The-Star-Citizen-Wikis/star-citizen-assets/main/icons/';
const GI = 'https://raw.githubusercontent.com/game-icons/icons/master/';
const sc = ['battery', 'cooler', 'crosssection', 'door', 'electromagnetic', 'fueltank', 'gravitygenerator', 'infrared', 'jumpdrive', 'lifesupport',
  'mainthruster', 'maneuveringthruster', 'mininglaser', 'missile', 'missilerack', 'powerplant', 'quantumdrive', 'quantumfueltank', 'radar', 'scanner',
  'shieldgenerator', 'tractorbeam', 'turret', 'uec', 'utility', 'weapon', 'emp', 'computer', 'cargogrid', 'fuelintake'].map(n => ['sc-' + n, SC + 'sc-icon-' + n + '.svg']);
const brands = ['acdo', 'acom', 'aegs', 'anvl', 'arcc', 'argo', 'asas', 'banu', 'cnou', 'crlf', 'crus', 'drak', 'espr', 'gama', 'glsn', 'grin', 'hrst', 'krig',
  'misc', 'mite', 'mrai', 'nvy', 'orig', 'rsi', 'shin', 'tmbl', 'uee', 'vncl', 'xnaa'].map(n => ['brand-' + n, SC + 'sc-icon-brand-' + n + '.svg']);
const gi = ['delapouite/lungs', 'lorc/gas-mask', 'zeromancer/heart-plus', 'sbed/health-normal', 'delapouite/heart-beats', 'delapouite/meal', 'sbed/water-drop',
  'delapouite/water-bottle', 'lorc/thermometer-scale', 'delapouite/thermometer-hot', 'delapouite/thermometer-cold', 'lorc/radioactive', 'lorc/beer-stein',
  'lorc/visored-helm', 'lorc/air-zigzag', 'delapouite/weight-lifting-up'].map(p => ['gi-' + p.split('/')[1], GI + p + '.svg', p.split('/')[0]]);
(async () => {
  fs.mkdirSync(RAW, { recursive: true });
  const credits = [];
  let ok = 0, bad = [];
  for (const [name, url, artist] of [...sc, ...brands, ...gi]) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('HTTP ' + r.status); if (Number(r.headers.get('content-length')) > 1e6) throw new Error('too big');
      const t = await r.text();
      if (t.length > 200000 || !/<svg[\s>]/i.test(t)) throw new Error('not a small svg');
      fs.writeFileSync(path.join(RAW, name + '.svg'), t); ok++;
      if (artist) credits.push(`${name}: "${url.split('/').pop().replace('.svg', '')}" by ${artist}, game-icons.net, CC BY 3.0 (${url})`);
    } catch (e) { bad.push(name + ' (' + e.message + ')'); }
  }
  fs.writeFileSync(path.join(__dirname, '..', 'icons', 'CREDITS.txt'),
    'Star Citizen icons and manufacturer badges: Cloud Imperium Games, via The Star Citizen Wikis star-citizen-assets repository.\n' +
    'Used privately and non-commercially under the RSI fan policy.\n\n' + credits.join('\n') + '\n');
  console.log('downloaded', ok, 'failed', bad.length, bad.join(', '));
})();
