// Screenshot a page at Edge size in a separate headless Chrome (works with pages that keep a live connection open).
//   node tests/shot.js <url> <out.png> [width] [height] [waitMs] ['js to run before the shot']
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const [url, out, w = 2560, h = 720, wait = 6000, js] = process.argv.slice(2);
const chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find(p => fs.existsSync(p));
const port = 29457, prof = path.join(__dirname, '..', 'cache', 'chrome-shot');
const p = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=' + port, '--user-data-dir=' + prof,
  '--window-size=' + w + ',' + h, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let pg = null;
  for (let i = 0; i < 40 && !pg; i++) { await sleep(250); try { pg = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find(t => t.type === 'page'); } catch { } }
  const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const wait4 = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && wait4[d.id]) wait4[d.id](d); if (d.method === 'Runtime.exceptionThrown') console.log('PAGE ERROR', d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  const cmd = (method, params = {}) => new Promise(r => { const i = ++id; wait4[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  await cmd('Runtime.enable');
  await cmd('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
  await cmd('Page.navigate', { url }); await sleep(+wait);
  if (js) { const r = await cmd('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); console.log('js ->', JSON.stringify(r.result?.result?.value)); await sleep(1500); }
  const s = await cmd('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(s.result.data, 'base64')); console.log('saved', out);
  ws.close(); p.kill(); process.exit(0);
})().catch(e => { console.log('shot failed', e.message); p.kill(); process.exit(1); });
