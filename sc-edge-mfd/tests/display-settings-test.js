// Checks the 'how the panel is used' settings: defaults keep the Edge setup, bad values fall back.
'use strict';
const c = require('../custom.js'), L = require('../layout.js'), P = L.PAGES || L;
const s = x => c.sanitize({ display: x }, P).display;
let fail = 0; const ok = (name, v) => { console.log((v ? 'ok   ' : 'FAIL ') + name); if (!v) fail++; };
const d = s({});
ok('default where=edge', d.where === 'edge'); ok('default onTop', d.onTop === true); ok('default start withGame', d.start === 'withGame');
ok('default streamDeck off', d.streamDeck === false); ok('default monitor auto', d.monitor === '');
const m = s({ where: 'monitor', monitor: '\\\\.\\DISPLAY2', onTop: false, start: 'shortcut', streamDeck: true });
ok('monitor kept', m.where === 'monitor' && m.monitor === '\\\\.\\DISPLAY2' && m.onTop === false && m.start === 'shortcut' && m.streamDeck === true);
ok('none kept', s({ where: 'none' }).where === 'none');
const b = s({ where: 'evil', monitor: 'C:\\x', start: 'x', streamDeck: 'yes' });
ok('bad values fall back', b.where === 'edge' && b.monitor === '' && b.start === 'withGame' && b.streamDeck === false);
ok('old display fields untouched', d.width === 1600 && d.mode === 'window' && d.alwaysShow === false);
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
