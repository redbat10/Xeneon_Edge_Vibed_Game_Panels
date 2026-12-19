// Tests the Stream Deck plugin's AUTO keys without Stream Deck: a stand-in Stream Deck (tiny WebSocket server) starts
// plugin.js the way Stream Deck does, shows it keys, presses them, and checks the pictures and the presses.
// Needs a mock panel:  node bridge.js --mock --port 29440 --cdp-port 29441
//   node tests/deck-plugin-test.js
'use strict';
const http = require('http'), crypto = require('crypto'), path = require('path'), { spawn } = require('child_process');
const PLUGIN = path.join(__dirname, '..', 'streamdeck', 'com.redbat10.scpanel.sdPlugin', 'plugin.js');
const PANEL = 'http://127.0.0.1:29440';
let fail = 0; const ok = (n, v, extra = '') => { console.log((v ? 'ok   ' : 'FAIL ') + n + (extra ? '  ' + extra : '')); if (!v) fail++; };

// --- minimal WebSocket server (text frames only) ---
function frame(str) { const p = Buffer.from(str); const h = p.length < 126 ? Buffer.from([0x81, p.length]) : p.length < 65536 ? Buffer.from([0x81, 126, p.length >> 8, p.length & 255]) : null;
  if (!h) { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 127; b.writeBigUInt64BE(BigInt(p.length), 2); return Buffer.concat([b, p]); } return Buffer.concat([h, p]); }
function parser(onMsg) { let buf = Buffer.alloc(0); return d => { buf = Buffer.concat([buf, d]);
  while (buf.length >= 2) { let len = buf[1] & 127, off = 2; if (len === 126) { len = buf.readUInt16BE(2); off = 4; } else if (len === 127) { len = Number(buf.readBigUInt64BE(2)); off = 10; }
    const masked = buf[1] & 128, need = off + (masked ? 4 : 0) + len; if (buf.length < need) return;
    let p = buf.slice(off + (masked ? 4 : 0), need); if (masked) { const m = buf.slice(off, off + 4); p = Buffer.from(p.map((b, i) => b ^ m[i % 4])); }
    const op = buf[0] & 15; buf = buf.slice(need); if (op === 1) onMsg(p.toString()); } }; }

const got = []; let sock = null;
const srv = http.createServer().on('upgrade', (req, s) => {
  const acc = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  sock = s; s.on('data', parser(m => got.push(JSON.parse(m))));
});
const sendSD = o => sock.write(frame(JSON.stringify(o)));
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await wait(50); } return null; };
const get = (p, hdr = { 'x-mfd': '1' }) => new Promise((res, rej) => http.get(PANEL + p, { headers: hdr }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => res(r.statusCode === 200 ? s : 'HTTP ' + r.statusCode)); }).on('error', rej));
const setDeck = on => new Promise((res, rej) => { const q = http.request(PANEL + '/api/custom', { method: 'POST', headers: { 'x-mfd': '1', 'content-type': 'application/json' } }, r => { r.resume(); r.on('end', res); }); q.on('error', rej); q.end(JSON.stringify({ display: { where: 'monitor', start: 'shortcut', streamDeck: on } })); });

srv.listen(0, '127.0.0.1', async () => {
  const port = srv.address().port;
  const info = JSON.stringify({ devices: [{ id: 'DEV1', size: { columns: 3, rows: 2 }, type: 11 }] });
  await setDeck(true);
  const kid = spawn(process.execPath, [PLUGIN, '-port', String(port), '-pluginUUID', 'TESTUUID', '-registerEvent', 'registerPlugin', '-info', info],
    { env: { ...process.env, SC_PANEL_URL: PANEL }, stdio: 'inherit' });
  const texts = ctx => { const m = [...got].reverse().find(m => m.event === 'setImage' && m.context === ctx); return m ? (decodeURIComponent(m.payload.image).match(/<text[^>]*>([^<]*)</g) || []).map(s => s.replace(/<[^>]*>/g, '').replace(/</g, '')).join(' ') : null; };
  try {
    await until(() => got.find(m => m.event === 'registerPlugin'));
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++)
      sendSD({ event: 'willAppear', action: 'com.redbat10.scpanel.auto', context: 'A' + (r * 3 + c), device: 'DEV1', payload: { coordinates: { column: c, row: r }, settings: {} } });
    const pages = JSON.parse(await get('/api/deck/pages')).pages;
    ok('page list for the auto keys, with groups', pages.length >= 5 && pages.every(p => p.groups && p.groups.length), pages.map(p => p.id + ':' + p.groups.map(g => g.title + (g.folder ? '*' : '') + g.buttons.length).join(',')).join('  '));
    const deck = JSON.parse(await get('/api/deck'));
    const want = pages.find(p => p.id === deck.wanted) || pages[0];
    ok('page key shows the page that fits', !!await until(() => { const s = texts('A5'); return s && s.includes(want.label) ? s : null; }, 6000), 'wanted=' + deck.wanted + ' key: ' + texts('A5'));
    // a 6-key deck can't show a full page: the page's groups become folder keys (a group of 5+ can't open on 5 free keys)
    const g0 = want.groups[0].title.replace(/^All /i, '');
    const f0 = await until(() => { const s = texts('A0'); return s && s.toLowerCase().includes(g0.toLowerCase()) && s.includes('▸') ? s : null; }, 6000);
    ok('first key is the first group as a folder', !!f0, texts('A0') + ' (expected ' + g0 + ' ▸)');
    const folded = want.groups.find(g => g.folder);
    if (folded) ok('folded group (' + folded.title + ') is one folder key, not its first few buttons again', !want.groups.some(g => !g.folder && ('all ' + g.title).toLowerCase() === folded.title.toLowerCase()));
    // open the folder: Back first, then that group's buttons
    sendSD({ event: 'keyDown', context: 'A0', device: 'DEV1', payload: {} }); sendSD({ event: 'keyUp', context: 'A0', device: 'DEV1', payload: {} });
    ok('opening it shows ◀ Back first', !!await until(() => { const s = texts('A0'); return s && s.includes('Back') ? s : null; }), texts('A0'));
    const b0 = want.groups[0].buttons[0];
    ok('...then the group\'s buttons', !!await until(() => { const s = texts('A1'); return s && (s.includes(b0.label) || (b0.on && (s.includes(b0.on[0]) || s.includes(b0.off[0])))) ? s : null; }), texts('A1') + ' (expected ' + b0.label + ')');
    ok('page key names the group', (texts('A5') || '').toLowerCase().includes(g0.toLowerCase().slice(0, 5)), texts('A5'));
    // a folder with more buttons than keys gets a More key
    const bigG = want.groups[0];
    if (bigG.buttons.length + 1 > 5) {
      const more = await until(() => { for (let i = 0; i < 5; i++) { const s = texts('A' + i); if (s && s.includes('More')) return 'A' + i; } return null; });
      ok('folder too big for the deck shows a More key', !!more, Array.from({ length: 6 }, (_, i) => texts('A' + i)).join(' | '));
      if (more) { const before = texts('A1'); sendSD({ event: 'keyDown', context: more, device: 'DEV1', payload: {} }); sendSD({ event: 'keyUp', context: more, device: 'DEV1', payload: {} });
        ok('More shows the next keys', !!await until(() => texts('A1') !== before ? 1 : null), before + ' -> ' + texts('A1'));
        sendSD({ event: 'keyDown', context: more, device: 'DEV1', payload: {} }); sendSD({ event: 'keyUp', context: more, device: 'DEV1', payload: {} }); await wait(500); }
    }
    // press a button inside the folder: goes through the panel
    const t0 = Date.now();
    sendSD({ event: 'keyDown', context: 'A1', device: 'DEV1', payload: {} }); sendSD({ event: 'keyUp', context: 'A1', device: 'DEV1', payload: {} });
    await wait(1200);
    const bl = require('fs').readFileSync(path.join(__dirname, '..', 'bridge.log'), 'utf8').split('\n').filter(l => l && Date.parse(l.slice(0, 24)) >= t0 - 100);
    const pressed = bl.filter(l => / press /.test(l)), alerted = got.some(m => m.event === 'showAlert' && m.context === 'A1');
    ok('a key inside the folder presses its button (or asks for a hold)', pressed.length > 0 || alerted, (pressed.join(' | ') || 'alert'));
    // Back returns to the group keys
    sendSD({ event: 'keyDown', context: 'A0', device: 'DEV1', payload: {} }); sendSD({ event: 'keyUp', context: 'A0', device: 'DEV1', payload: {} });
    ok('◀ Back returns to the group folders', !!await until(() => { const s = texts('A0'); return s && s.includes('▸') ? s : null; }), texts('A0'));
    // tap the page key: next page (like clicking the panel's tabs), and it stays there
    sendSD({ event: 'keyDown', context: 'A5', device: 'DEV1', payload: {} }); await wait(100); sendSD({ event: 'keyUp', context: 'A5', device: 'DEV1', payload: {} });
    const i2 = pages.findIndex(p => p.id === want.id), nextLabel = pages[(i2 + 1) % pages.length].label;
    ok('tapping the page key goes to the next page', !!await until(() => { const s = texts('A5'); return s && s.includes(nextLabel) ? s : null; }), texts('A5'));
    await wait(1500);
    ok('...and stays there (manual hold)', (texts('A5') || '').includes(nextLabel));
    sendSD({ event: 'keyDown', context: 'A5', device: 'DEV1', payload: {} }); await wait(100); sendSD({ event: 'keyUp', context: 'A5', device: 'DEV1', payload: {} });
    const third = pages[(i2 + 2) % pages.length].label;
    ok('tap again: the page after that', !!await until(() => { const s = texts('A5'); return s && s.includes(third) ? s : null; }), texts('A5'));
    // hold the page key: back to Auto (the page that fits)
    sendSD({ event: 'keyDown', context: 'A5', device: 'DEV1', payload: {} }); await wait(800); sendSD({ event: 'keyUp', context: 'A5', device: 'DEV1', payload: {} });
    // (the mock game moves on over time, so ask again which page fits now)
    ok('holding the page key goes back to Auto', !!await until(async () => { const w = JSON.parse(await get('/api/deck')).wanted, p = pages.find(x => x.id === w); const s = texts('A5'); return p && s && s.includes(p.label) ? s : null; }), texts('A5'));
    // a big deck (4 x 8) shows the page flat, with the folded groups as folder keys
    sendSD({ event: 'deviceDidConnect', device: 'DEV2', deviceInfo: { size: { columns: 8, rows: 4 }, type: 2 } });
    for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) sendSD({ event: 'willAppear', action: 'com.redbat10.scpanel.auto', context: 'B' + (r * 8 + c), device: 'DEV2', payload: { coordinates: { column: c, row: r }, settings: {} } });
    const flatPage = pages.find(p => p.groups.filter(g => !g.folder).reduce((n, g) => n + g.buttons.length, 0) + p.groups.filter(g => g.folder).length <= 31);
    await wait(1500);
    const b31 = texts('B31') || '';
    ok('32-key deck: page key at the end', /\S/.test(b31), b31);
    const firstB = texts('B0') || '';
    ok('32-key deck: buttons laid out flat when they fit', !firstB.includes('▸') || !flatPage || !b31.includes(flatPage.label), firstB + ' | page ' + b31);
    // spare keys show information only (Breathable / Not breathable first)
    const info = JSON.parse(await get('/api/deck')).info || [];
    ok('info for spare keys', info.length && info[0].id === 'air', JSON.stringify(info.map(i => i.label)));
    // a 15-key deck: the first group opens, the others are folder keys
    sendSD({ event: 'deviceDidConnect', device: 'DEV3', deviceInfo: { size: { columns: 5, rows: 3 }, type: 0 } });
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) sendSD({ event: 'willAppear', action: 'com.redbat10.scpanel.auto', context: 'C' + (r * 5 + c), device: 'DEV3', payload: { coordinates: { column: c, row: r }, settings: {} } });
    await wait(1500);
    const row = Array.from({ length: 15 }, (_, i) => texts('C' + i) || '');
    const cur = pages.find(p => row[14].includes(p.label));
    const big = cur && cur.groups.filter(g => !g.folder).reduce((n, g) => n + g.buttons.length, 0) + cur.groups.filter(g => g.folder).length > 14;
    ok('15-key deck: spare keys show info (Breathable / Not breathable)', row.slice(0, 14).some(s => /breathable/i.test(s)), row.join(' | '));
    ok('15-key deck: when a page doesn\'t fit, the first group is open and the rest are folders', !big || (!row[0].includes('▸') && row.some(s => s.includes('▸'))), row.join(' | '));
  } catch (e) { ok('no crash', false, e.stack); }
  kid.kill(); srv.close();
  console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
});
