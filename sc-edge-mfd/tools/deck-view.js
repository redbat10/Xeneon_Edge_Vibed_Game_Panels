// SC Deck: the Stream Deck keys in a plain window, without Elgato's Stream Deck app. It plays the part of the Stream Deck
// app for the SC Panel plugin (same plugin.js, same Auto keys), and shows the keys as a grid you click or touch.
//   node tools/deck-view.js [--cols 5] [--rows 3] [--panel http://127.0.0.1:29430] [--port 29446] [--open]
// then open http://127.0.0.1:29446/ (--open opens it as its own window in Chrome or Edge).
'use strict';
const http = require('http'), crypto = require('crypto'), path = require('path'), { spawn } = require('child_process');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const num = (v, d) => Number.isFinite(+v) && +v >= 1 ? Math.floor(+v) : d;   // '--cols abc' falls back instead of a broken grid
const COLS = Math.min(8, num(arg('cols'), 5)), ROWS = Math.min(8, num(arg('rows'), 3));
const PANEL = arg('panel', 'http://127.0.0.1:29430'), PORT = Math.min(65535, num(arg('port'), 29446));
const PLUGIN = path.join(__dirname, '..', 'streamdeck', 'com.redbat10.scpanel.sdPlugin', 'plugin.js');

// --- minimal WebSocket server for the plugin (text frames only) ---
function frame(str) { const p = Buffer.from(str); const h = p.length < 126 ? Buffer.from([0x81, p.length]) : p.length < 65536 ? Buffer.from([0x81, 126, p.length >> 8, p.length & 255]) : null;
  if (!h) { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 127; b.writeBigUInt64BE(BigInt(p.length), 2); return Buffer.concat([b, p]); } return Buffer.concat([h, p]); }
function parser(onMsg) { let buf = Buffer.alloc(0); return d => { buf = Buffer.concat([buf, d]);
  while (buf.length >= 2) { let len = buf[1] & 127; const off = len === 126 ? 4 : len === 127 ? 10 : 2;
    if (buf.length < off) return;   // the header itself came split over two chunks: wait for the rest
    if (len === 126) len = buf.readUInt16BE(2); else if (len === 127) len = Number(buf.readBigUInt64BE(2));
    const masked = buf[1] & 128, need = off + (masked ? 4 : 0) + len; if (buf.length < need) return;
    let p = buf.slice(off + (masked ? 4 : 0), need); if (masked) { const m = buf.slice(off, off + 4); p = Buffer.from(p); for (let i = 0; i < p.length; i++) p[i] ^= m[i & 3]; }
    const op = buf[0] & 15; buf = buf.slice(need); if (op === 1) onMsg(p.toString()); } }; }

const images = {}, views = new Set(), held = new Set(); let sock = null;
const toPlugin = o => { if (sock) sock.write(frame(JSON.stringify(o))); };
const toViews = o => { const s = 'data: ' + JSON.stringify(o) + '\n\n'; for (const r of views) r.write(s); };
function onPlugin(m) {
  if (m.event === 'registerPlugin') {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
      toPlugin({ event: 'willAppear', action: 'com.redbat10.scpanel.auto', context: 'K' + (r * COLS + c), device: 'SCDECK', payload: { coordinates: { column: c, row: r }, settings: {} } });
  } else if (m.event === 'setImage') { images[m.context] = m.payload.image; toViews({ k: m.context, img: m.payload.image }); }
  else if (m.event === 'showAlert') toViews({ k: m.context, alert: 1 });
}
const page = `<!doctype html><meta charset="utf-8"><title>SC Deck</title><style>
html,body{margin:0;height:100%;background:#000;overflow:hidden;user-select:none;touch-action:none}
#g{display:grid;grid-template-columns:repeat(${COLS},1fr);grid-template-rows:repeat(${ROWS},1fr);gap:1.2vmin;padding:1.2vmin;height:100%;box-sizing:border-box}
.k{background:#05090d center/contain no-repeat;border-radius:1.6vmin;cursor:pointer;transition:transform .06s}.k.down{transform:scale(.94)}.k.alert{box-shadow:0 0 0 3px #ff4d4d inset}
</style><div id="g">${Array.from({ length: COLS * ROWS }, (_, i) => `<div class="k" id="K${i}"></div>`).join('')}</div><script>
let q = Promise.resolve();   // one press at a time, in order: a quick tap's 'up' never overtakes its 'down'
const send = (k, p) => { q = q.then(() => fetch('/press', { method: 'POST', headers: { 'x-mfd': '1' }, body: JSON.stringify({ k, p }) })).catch(() => { }); };
for (const el of document.querySelectorAll('.k')) {
  el.onpointerdown = e => { el.setPointerCapture(e.pointerId); el.classList.add('down'); send(el.id, 'down'); };
  el.onpointerup = el.onpointercancel = () => { if (!el.classList.contains('down')) return; el.classList.remove('down'); send(el.id, 'up'); };
}
new EventSource('/events').onmessage = e => { const m = JSON.parse(e.data), el = document.getElementById(m.k); if (!el) return;
  if (m.img) el.style.backgroundImage = 'url("' + m.img.replace(/"/g, '%22') + '")';
  if (m.alert) { el.classList.add('alert'); setTimeout(() => el.classList.remove('alert'), 600); } };
</script>`;
const srv = http.createServer((req, res) => {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) { res.writeHead(403); return res.end(); }   // no other site via DNS tricks
  if (req.url === '/keys') {   // what each key says (for scripts and tests)
    const lab = img => (decodeURIComponent(String(img).split(',')[1] || '').match(/<text[^>]*>([^<]*)</g) || []).map(s => s.replace(/<[^>]*>/g, '').replace(/</g, '')).join(' ');
    res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(Object.fromEntries(Object.entries(images).map(([k, v]) => [k, lab(v)])))); }
  if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" }); return res.end(page); }
  if (req.url === '/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); views.add(res);
    for (const [k, img] of Object.entries(images)) res.write('data: ' + JSON.stringify({ k, img }) + '\n\n');
    req.on('close', () => { views.delete(res); if (!views.size) for (const k of held) { held.delete(k); toPlugin({ event: 'keyUp', action: 'com.redbat10.scpanel.auto', context: k, device: 'SCDECK', payload: {} }); } }); return; }   // window closed mid-press: let go
  if (req.url === '/press' && req.method === 'POST') { if (req.headers['x-mfd'] !== '1') { res.writeHead(403); return res.end(); }   // only our own page (another web page can't send this header)
    let b = ''; req.on('data', d => { b += d; if (b.length > 2000) req.destroy(); }); req.on('end', () => { try { const j = JSON.parse(b);
    if (!/^K\d{1,2}$/.test(j.k)) throw 0; if (j.p === 'down') held.add(j.k); else held.delete(j.k);
    toPlugin({ event: j.p === 'down' ? 'keyDown' : 'keyUp', action: 'com.redbat10.scpanel.auto', context: j.k, device: 'SCDECK', payload: {} }); } catch { } res.end('{}'); }); return; }
  res.writeHead(404); res.end();
}).on('upgrade', (req, s) => {
  if (req.headers.origin || sock || !/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) return s.destroy();   // only the plugin we started: browsers always send Origin
  const acc = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
  sock = s; s.on('data', parser(m => { try { onPlugin(JSON.parse(m)); } catch { } })); s.on('error', () => { });
});
srv.on('error', e => { console.log(e.code === 'EADDRINUSE' ? 'SC Deck is already running (port ' + PORT + ' is taken).' : 'SC Deck: ' + e.message); process.exit(1); });
srv.listen(PORT, '127.0.0.1', () => {
  const info = JSON.stringify({ devices: [{ id: 'SCDECK', size: { columns: COLS, rows: ROWS }, type: 11 }] });
  const kid = spawn(process.execPath, [PLUGIN, '-port', String(PORT), '-pluginUUID', 'SCDECK', '-registerEvent', 'registerPlugin', '-info', info],
    { env: { ...process.env, SC_PANEL_URL: PANEL }, stdio: 'ignore' });
  kid.on('exit', (code, sig) => { console.log('SC Deck: the plugin stopped (' + (sig || 'exit code ' + code) + '), closing. Its log: streamdeck\\com.redbat10.scpanel.sdPlugin\\plugin.log'); process.exit(0); });
  let w = null;
  process.on('exit', () => { try { kid.kill(); } catch { } try { if (w) w.kill(); } catch { } });   // the window goes too, or the next start hands off to it and stops
  console.log('SC Deck ' + COLS + 'x' + ROWS + ' on http://127.0.0.1:' + PORT + '/  (panel ' + PANEL + ')');
  if (process.argv.includes('--open')) {   // its own small window; closing the window stops SC Deck too
    const fs = require('fs'), E = process.env;
    const browser = [E.ProgramFiles + '\\Google\\Chrome\\Application\\chrome.exe', E['ProgramFiles(x86)'] + '\\Google\\Chrome\\Application\\chrome.exe', E.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
      E['ProgramFiles(x86)'] + '\\Microsoft\\Edge\\Application\\msedge.exe', E.ProgramFiles + '\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => { try { return fs.existsSync(f); } catch { return false; } });
    if (!browser) console.log('Chrome or Edge not found: open the address above yourself');
    else {
      w = spawn(browser, ['--app=http://127.0.0.1:' + PORT + '/', '--user-data-dir=' + path.join(__dirname, '..', 'cache', 'chrome-scdeck'), '--window-size=' + (COLS * 150) + ',' + (ROWS * 150 + 40), '--no-first-run', '--no-default-browser-check'], { stdio: 'ignore' });
      const started = Date.now();
      w.on('exit', () => { if (Date.now() - started > 5000) setTimeout(() => process.exit(0), 3000); });   // the deck window closed: stop the deck too (a quick exit = handed to an open browser, keep going)
    }
  }
});
