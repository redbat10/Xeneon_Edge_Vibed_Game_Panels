// Shows the deck + window working together: presses SC Deck keys slowly so you can watch (tools/deck-view.js must run).
'use strict';
const http = require('http'), DECK = 'http://127.0.0.1:' + (process.argv[2] || 29446);
const wait = ms => new Promise(r => setTimeout(r, ms));
const req = (m, p, b) => new Promise(ok => { const r = http.request(DECK + p, { method: m }, res => { let s = ''; res.on('data', d => s += d); res.on('end', () => ok(s)); }); r.end(b ? JSON.stringify(b) : undefined); });
const keys = async () => JSON.parse(await req('GET', '/keys'));
async function press(re, ms = 120) {
  for (let t = 0; t < 30; t++) { const k = await keys(); const hit = Object.entries(k).filter(([, v]) => re.test(v)).sort((a, b) => +a[0].slice(1) - +b[0].slice(1))[0];
    if (hit) { console.log('press', hit[0], '"' + hit[1] + '"'); await req('POST', '/press', { k: hit[0], p: 'down' }); await wait(ms); await req('POST', '/press', { k: hit[0], p: 'up' }); await wait(1800); return true; }
    await wait(300); }
  console.log('not found', re); return false;
}
(async () => {
  const last = 'K' + (Object.keys(await keys()).length - 1);
  for (let i = 0; i < 8; i++) { if (/STASH/.test((await keys())[last])) break; await press(/^(ON FOOT|FLIGHT|COMBAT|MINING|SALVAGE|HAULING|SHIP)\b/); }
  await press(/^ORES$/); await press(/^REFINERY$/);
  await press(/NEW REFINERY/);
  await press(/^Add ore/); await press(/^Agricium$/);
  await press(/^SCU$/); await press(/^4$/); await press(/^2$/);
  if (await press(/^◀ Back/)) { }
  await press(/^QUALITY$/); await press(/^5$/); await press(/^2$/); await press(/^3$/);
  await press(/^◀ Back/);
  await press(/^HOURS$/); await press(/^2$/); await press(/^◀ Back/);
  await press(/^Place/); await press(/ARC-L1/);
  console.log('done: the form is filled in; SAVE / CANCEL are on the deck');
})();
