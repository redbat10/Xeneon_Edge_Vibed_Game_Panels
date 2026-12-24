// Every text the game sends (ship, places, contract, player, shard, guns) turned into page code: none of it may run or become an
// element, on the panel and on the slide-over MFD. Also: what a website may not ask the service.  node tests/hostile-name-test.js
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const ROOT = path.join(__dirname, '..'), P = 29494, CDP = 29495, wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(f => fs.existsSync(f));
const ask = (p, headers = {}, method = 'GET') => new Promise(r => { const q = http.request({ host: '127.0.0.1', port: P, path: p, method, headers }, x => { x.resume(); r(x.statusCode); }); q.on('error', () => r(0)); q.end(); });
(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-'));
  const br = spawn(process.execPath, [path.join(ROOT, 'bridge.js'), '--mock', '--port', P, '--cdp-port', CDP + 5], { stdio: 'ignore' });
  const cr = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 60 && !t; i++) { await wait(400); try { await fetch(`http://127.0.0.1:${P}/api/state`); t = (await (await fetch('http://127.0.0.1:' + CDP + '/json')).json()).find(x => x.type === 'page'); } catch { } }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let n = 0; const pend = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend[m.id](m); delete pend[m.id]; } };
    const cdp = (method, params = {}) => new Promise(r => { pend[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
    const ev = async x => { const r = await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) console.log('     eval error', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result.result.value; };
    await cdp('Page.enable');
    // runs before the page's own code: live updates arrive with hostile names (raw, before the page's own cleaning)
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const real = JSON.parse, X = '"\\'><img src=x data-evil=1 onerror="window.EVIL=1">';
      const bad = (o, k) => { if (Array.isArray(o)) o.forEach(v => bad(v)); else if (o && typeof o === 'object') for (const q of Object.keys(o)) { if (typeof o[q] === 'string') { if (/^(name|display_name|title|giver_name|text|player_name|shard_name|preset_name|manufacturer)$/.test(q)) o[q] = 'EVILNAME' + X; } else bad(o[q]); } };
      JSON.parse = (...a) => { const o = real(...a); if (o && typeof o === 'object' && o.actor && 'connected' in o) { bad(o.actor); bad(o.vehicle); bad(o.weapons); bad(o.game); window.FED = (window.FED || 0) + 1; } return o; }; })();` });
    await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 720, deviceScaleFactor: 1, mobile: false });
    const clean = async what => { const r = await ev(`JSON.stringify({ evil: !!window.EVIL, made: document.querySelectorAll('[data-evil]').length, fed: window.FED || 0, shown: document.body.innerText.toUpperCase().includes('EVILNAME') })`), o = JSON.parse(r || '{}'); ok(o.fed > 3 && !o.evil && o.made === 0, what + ': nothing ran, nothing was built' + (o.shown ? ' (the name is shown as plain text)' : '') + (o.fed > 3 ? '' : ' NOT FED')); return o.shown; };
    await cdp('Page.navigate', { url: `http://127.0.0.1:${P}/` }); await wait(4500); let shown = await clean('panel');
    for (const id of JSON.parse(await ev('JSON.stringify(LAYOUT.map(p => p.id))'))) { await ev(`(() => { page = ${JSON.stringify(id)}; manualUntil = Date.now() + 6e5; openFolder = null; renderPage(); renderSide(); })()`); await wait(700); shown = await clean('panel page ' + id) || shown; }
    ok(shown, 'the hostile names really reached the screen as text');
    await cdp('Page.navigate', { url: `http://127.0.0.1:${P}/ship-mfd.html` }); await wait(3000); shown = false;
    for (const id of JSON.parse(await ev('JSON.stringify(VIEWS.map(v => v[0]))'))) { await ev(`show(${JSON.stringify(id)})`); await wait(400); shown = await clean('MFD page ' + id) || shown; }
    ws.close();
    // what a website could try
    const H = { host: '127.0.0.1:' + P };
    ok(await ask('/api/press', { ...H, 'content-type': 'text/plain' }, 'POST') === 403, 'a button press without the panel header is refused');
    for (const p of ['/api/places', '/api/ship-parts', '/api/tap']) ok(await ask(p, H) === 403, p + ' without the panel header is refused');
    ok(await ask('/api/state', { host: 'evil.example:' + P }) === 403, 'another host name (DNS rebinding) is refused');
    ok(await ask('/..%2f..%2fcustom.json', H) !== 200 && await ask('/ships/..%2f..%2fcustom.json', H) !== 200, 'files outside the panel are refused');
    ok(await ask('//', H) !== 0 && await ask('/api/state', H) === 200, 'an odd address does not stop the service');
  } catch (e) { ok(false, 'crashed: ' + e.stack); }
  br.kill(); cr.kill(); await wait(1200); try { fs.rmSync(prof, { recursive: true, force: true }); } catch { }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
