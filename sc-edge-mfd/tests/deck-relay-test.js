// Tests the deck <-> panel relay (STASH tabs, forms, keypad) with a fake Stream Deck. NEEDS the panel page open
// (http://127.0.0.1:29440/ in a browser) on the mock bridge: a stand-in Stream Deck (tiny WebSocket server) starts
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
  const info = JSON.stringify({ devices: [{ id: 'DEV3', size: { columns: 5, rows: 3 }, type: 0 }] });
  await setDeck(true);
  const kid = spawn(process.execPath, [PLUGIN, '-port', String(port), '-pluginUUID', 'TESTUUID', '-registerEvent', 'registerPlugin', '-info', info],
    { env: { ...process.env, SC_PANEL_URL: PANEL }, stdio: 'inherit' });
  const texts = ctx => { const m = [...got].reverse().find(m => m.event === 'setImage' && m.context === ctx); return m ? (decodeURIComponent(m.payload.image).match(/<text[^>]*>([^<]*)</g) || []).map(s => s.replace(/<[^>]*>/g, '').replace(/</g, '')).join(' ') : null; };
  const row = () => Array.from({ length: 15 }, (_, i) => texts('C' + i) || '');
  const find = re => row().findIndex(s => re.test(s));
  const tapKey = async i => { sendSD({ event: 'keyDown', context: 'C' + i, device: 'DEV3', payload: {} }); await wait(80); sendSD({ event: 'keyUp', context: 'C' + i, device: 'DEV3', payload: {} }); await wait(1200); };
  const post = (p, b) => new Promise(ok => { const r = http.request(PANEL + p, { method: 'POST', headers: { 'x-mfd': '1' } }, res => { res.resume(); res.on('end', ok); }); r.end(JSON.stringify(b)); });
  try {
    await until(() => got.find(m => m.event === 'registerPlugin'));
    const deck = JSON.parse(await get('/api/deck'));
    ok('the panel page is open (surface)', !!deck.surface, 'open http://127.0.0.1:29440/ in a browser first');
    if (!deck.surface) throw new Error('no panel');
    await post('/api/deck/tap', { page: 'stash' }); await wait(800);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) sendSD({ event: 'willAppear', action: 'com.redbat10.scpanel.auto', context: 'C' + (r * 5 + c), device: 'DEV3', payload: { coordinates: { column: c, row: r }, settings: {} } });
    ok('deck follows the panel to STASH and shows its tabs', !!await until(() => /STASH/.test(texts('C14') || '') && find(/^REFINERY$/) >= 0 ? 1 : null), row().join(' | '));
    await tapKey(find(/ORES/)); 
    ok('a tab key switches the panel tab', !!await until(async () => { const s = JSON.parse(await get('/api/deck')).surface; return s.keys.find(k => k.label === 'ORES' && k.on) ? 1 : null; }), row().join(' | '));
    await tapKey(find(/^REFINERY$/)); await wait(500);
    await tapKey(find(/NEW REFINERY/));
    ok('opening a form: the deck shows the form', !!await until(() => find(/^CANCEL$/) >= 0 ? 1 : null), row().join(' | '));
    ok('form: just its keys: CANCEL / DRAW BOX / CAPTURE / SAVE / Next box / Keypad', /^CANCEL \| DRAW BOX \| CAPTURE \| SAVE \| Next box ▸ \| Keypad ▸/.test(row().join(' | ')), row().join(' | '));
    // pick an ore on the panel (the mouse): its SCU box is picked, and the deck brings up the keypad by itself
    let s = JSON.parse(await get('/api/deck')).surface;
    const ore = s.keys.find(k => k.g === 'Add ore'); await post('/api/deck/tap', { i: ore.i, label: ore.label }); await wait(800);
    s = JSON.parse(await get('/api/deck')).surface;
    ok('picking an ore on the panel selects its SCU box', s.keys.some(k => k.g === 'Boxes' && /SCU/.test(k.label) && k.on), JSON.stringify(s.keys.filter(k => k.g === 'Boxes')));
    ok('the keypad comes up by itself (5 x 3: Next box, SAVE, Back on the right)', !!await until(() => /^7 \| 8 \| 9 \| ⌫ \| Next box ▸ \| 4 \| 5 \| 6 \| \. \| SAVE \| 1 \| 2 \| 3 \| 0 \| ◀ Back$/.test(row().join(' | ')) ? 1 : null), row().join(' | '));
    await tapKey(find(/^4$/)); await tapKey(find(/^2$/));
    s = JSON.parse(await get('/api/deck')).surface;
    ok('typing on the deck keypad fills the box', s.keys.some(k => k.g === 'Boxes' && /SCU 42/.test(k.label)), JSON.stringify(s.keys.filter(k => k.g === 'Boxes').map(k => k.label)));
    await tapKey(find(/Next box/));
    s = JSON.parse(await get('/api/deck')).surface;
    ok('Next box moves to QUALITY', s.keys.some(k => k.g === 'Boxes' && /QUALITY/.test(k.label) && k.on), JSON.stringify(s.keys.filter(k => k.g === 'Boxes').map(k => k.label + (k.on ? '*' : ''))));
    await tapKey(find(/^5$/));
    s = JSON.parse(await get('/api/deck')).surface;
    ok('...and the keypad types there', s.keys.some(k => k.g === 'Boxes' && /QUALITY 5/.test(k.label)), JSON.stringify(s.keys.filter(k => k.g === 'Boxes').map(k => k.label)));
    await tapKey(find(/Back/));
    ok('Back: the form keys again', !!await until(() => find(/^CANCEL$/) >= 0 ? 1 : null), row().join(' | '));
    await tapKey(find(/CANCEL/));
    ok('CANCEL closes the form, deck back on STASH', !!await until(() => /STASH/.test(texts('C14') || '') ? 1 : null), row().join(' | '));
    await post('/api/deck/tap', { auto: 1 });
  } catch (e) { ok('no crash', false, e.stack); }
  kid.kill(); srv.close();
  console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
});
