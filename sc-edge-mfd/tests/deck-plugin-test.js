// Tests the Stream Deck plugin without Stream Deck: a stand-in Stream Deck (tiny WebSocket server) starts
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
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await wait(50); } return null; };
const get = (p, hdr = { 'x-mfd': '1' }) => new Promise((res, rej) => http.get(PANEL + p, { headers: hdr }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => res(r.statusCode === 200 ? s : 'HTTP ' + r.statusCode)); }).on('error', rej));
const setDeck = on => new Promise((res, rej) => { const q = http.request(PANEL + '/api/custom', { method: 'POST', headers: { 'x-mfd': '1', 'content-type': 'application/json' } }, r => { r.resume(); r.on('end', res); }); q.on('error', rej); q.end(JSON.stringify({ display: { where: 'monitor', start: 'shortcut', streamDeck: on } })); });

srv.listen(0, '127.0.0.1', async () => {
  const port = srv.address().port;
  const kid = spawn(process.execPath, [PLUGIN, '-port', String(port), '-pluginUUID', 'TESTUUID', '-registerEvent', 'registerPlugin', '-info', '{}'],
    { env: { ...process.env, SC_PANEL_URL: PANEL }, stdio: 'inherit' });
  try {
    const reg = await until(() => got.find(m => m.event === 'registerPlugin'));
    ok('plugin registers with Stream Deck', reg && reg.uuid === 'TESTUUID');
    ok('deck feed refuses callers without the panel header', (await get('/api/deck', {})) === 'HTTP 403' && (await get('/api/screens', {})) === 'HTTP 403');
    await setDeck(true);
    const buttons = JSON.parse(await get('/api/deck/buttons'));
    ok('folder buttons are listed too (All Emotes ...)', buttons.some(b => /\./.test(b.id)), buttons.filter(b => /\./.test(b.id)).length + ' folder buttons');
    const gear = buttons.find(b => b.lit === 'gear'), mobi = buttons.find(b => b.a === 'mobiglas'), power = buttons.find(b => b.lit === 'pwr' && b.confirm);
    ok('button list has gear / mobiGlas / power', gear && mobi && power);
    const set = b => ({ id: b.id, page: b.page, label: b.label, a: b.a, a2: b.a2, lit: b.lit, on: b.on, off: b.off, icon: b.icon, hold: b.hold, ms: b.ms, confirm: b.confirm });
    sendSD({ event: 'willAppear', action: 'com.redbat10.scpanel.button', context: 'K1', payload: { settings: set(gear) } });
    sendSD({ event: 'willAppear', action: 'com.redbat10.scpanel.button', context: 'K2', payload: { settings: set(mobi) } });
    sendSD({ event: 'willAppear', action: 'com.redbat10.scpanel.button', context: 'K3', payload: { settings: {} } });
    const img = await until(() => [...got].reverse().find(m => m.event === 'setImage' && m.context === 'K1' && /Gear (Down|Up)/.test(decodeURIComponent(m.payload.image))));
    if (!img) for (const m of got.filter(m => m.event === 'setImage' && m.context === 'K1')) console.log('   K1 image:', (decodeURIComponent(m.payload.image).match(/<text[^>]*>([^<]*)</g) || []).join(' '));
    ok('gear key gets a picture with its live label', !!img, img ? (decodeURIComponent(img.payload.image).match(/Gear (Down|Up)/) || [''])[0] : '');
    const deck = JSON.parse(await get('/api/deck'));
    ok('gear picture matches the live flag', img && decodeURIComponent(img.payload.image).includes(deck.flags.gear ? 'Gear Down' : 'Gear Up'));
    // press mobiGlas (a plain tap)
    const before = Date.now();
    sendSD({ event: 'keyDown', action: 'com.redbat10.scpanel.button', context: 'K2', payload: {} });
    sendSD({ event: 'keyUp', action: 'com.redbat10.scpanel.button', context: 'K2', payload: {} });
    await wait(800);
    const blog = require('fs').readFileSync(path.join(__dirname, '..', 'bridge.log'), 'utf8').split('\n').filter(l => l && Date.parse(l.slice(0, 24)) >= before - 1000);
    ok('mobiGlas key pressed through the panel', blog.some(l => /press mobiglas tap/.test(l)), blog.filter(l => /press/.test(l)).join(' | ').slice(0, 160));
    ok('no alert on a good press', !got.some(m => m.event === 'showAlert' && m.context === 'K2'));
    // an empty key alerts
    sendSD({ event: 'keyDown', action: 'com.redbat10.scpanel.button', context: 'K3', payload: {} });
    ok('a key with no button set shows an alert', !!await until(() => got.find(m => m.event === 'showAlert' && m.context === 'K3')));
    // power needs a hold: a quick tap does nothing (alert), a 0.7 s hold fires
    sendSD({ event: 'willAppear', action: 'com.redbat10.scpanel.button', context: 'K4', payload: { settings: set(power) } });
    await wait(300); const t2 = Date.now();
    sendSD({ event: 'keyDown', context: 'K4', payload: {} }); await wait(100); sendSD({ event: 'keyUp', context: 'K4', payload: {} });
    ok('quick tap on Power is refused', !!await until(() => got.find(m => m.event === 'showAlert' && m.context === 'K4')));
    await wait(400);
    let bl = require('fs').readFileSync(path.join(__dirname, '..', 'bridge.log'), 'utf8').split('\n').filter(l => l && Date.parse(l.slice(0, 24)) >= t2 - 200);
    ok('...and sent nothing', !bl.some(l => new RegExp('press ' + power.a + ' ').test(l)));
    const t3 = Date.now();
    sendSD({ event: 'keyDown', context: 'K4', payload: {} }); await wait(750); sendSD({ event: 'keyUp', context: 'K4', payload: {} }); await wait(600);
    bl = require('fs').readFileSync(path.join(__dirname, '..', 'bridge.log'), 'utf8').split('\n').filter(l => l && Date.parse(l.slice(0, 24)) >= t3 - 200);
    ok('a 0.7 s hold on Power fires it', bl.some(l => new RegExp('press ' + power.a + ' tap').test(l)));
    // Stream Deck keys switched off in the customizer: keys say so and refuse to press (fail closed)
    got.length = 0; await setDeck(false); await wait(1200); const t4 = Date.now();
    sendSD({ event: 'keyDown', context: 'K2', payload: {} }); sendSD({ event: 'keyUp', context: 'K2', payload: {} });
    ok('keys off: press refused with an alert', !!await until(() => got.find(m => m.event === 'showAlert' && m.context === 'K2')));
    await wait(500); bl = require('fs').readFileSync(path.join(__dirname, '..', 'bridge.log'), 'utf8').split('\n').filter(l => l && Date.parse(l.slice(0, 24)) >= t4 - 100);
    ok('keys off: nothing sent', !bl.some(l => /press mobiglas/.test(l)));
    ok('keys off: key shows KEYS OFF', !!await until(() => got.find(m => m.event === 'setImage' && m.context === 'K2' && decodeURIComponent(m.payload.image).includes('KEYS OFF'))));
    await setDeck(true);
    // the key-settings page gets the button list
    sendSD({ event: 'propertyInspectorDidAppear', action: 'com.redbat10.scpanel.button', context: 'K1', payload: {} });
    const pi = await until(() => got.find(m => m.event === 'sendToPropertyInspector'));
    ok('key settings page gets the button list', pi && pi.payload.buttons && pi.payload.buttons.length === buttons.length, pi ? pi.payload.buttons.length + ' buttons' : '');
  } catch (e) { ok('no crash', false, e.stack); }
  kid.kill(); srv.close();
  console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
});
