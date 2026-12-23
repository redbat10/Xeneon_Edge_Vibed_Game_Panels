// How panel buttons react to a finger: tap, rolled off a little, slid away, cut off by Windows, held. Runs the real page in a
// hidden Chrome against its own mock bridge, alone and inside a frame from another port (as in the Edge Board). No game keys.
//   node tests/press-test.js
const { spawn } = require('child_process'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), P = 29470, CDP = 29471, OUTER = 29472, wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(f => fs.existsSync(f));
(async () => {
  const prof = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'press-'));
  const br = spawn(process.execPath, [path.join(ROOT, 'bridge.js'), '--mock', '--port', P, '--cdp-port', CDP + 5], { stdio: 'ignore' });
  const outer = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<body style="margin:0"><iframe src="http://127.0.0.1:' + P + '/" style="position:absolute;left:0;top:0;width:2560px;height:720px;border:0"></iframe>'); }).listen(OUTER, '127.0.0.1');
  const cr = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + prof, '--window-size=2560,720', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 60 && !t; i++) { await wait(500); try { t = (await (await fetch('http://127.0.0.1:' + CDP + '/json')).json()).find(x => x.type === 'page'); await fetch('http://127.0.0.1:' + P + '/api/state'); } catch { t = null; } }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let n = 0; const pend = {}, ctx = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend[m.id](m); delete pend[m.id]; } else if (m.method === 'Runtime.executionContextCreated') ctx.set(m.params.context.id, m.params.context.origin); else if (m.method === 'Runtime.executionContextsCleared') ctx.clear(); };
    const cdp = (method, params = {}) => new Promise(r => { pend[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
    const ev = async x => { const c = [...ctx].filter(([, o]) => o.endsWith(':' + P)).pop(); const r = await cdp('Runtime.evaluate', { expression: x, contextId: c && c[0], returnByValue: true, awaitPromise: true }); if (r.error || r.result.exceptionDetails) throw new Error(JSON.stringify(r).slice(0, 400)); return r.result.result.value; };
    // the same events bridge.js and the Edge Board's server.js send: a move while pressed still says "left"
    const mouse = (type, x, y) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 720, deviceScaleFactor: 1, mobile: false });
    for (const [name, url] of [['alone', 'http://127.0.0.1:' + P + '/'], ['in a frame', 'http://127.0.0.1:' + OUTER + '/']]) {
      await cdp('Page.navigate', { url }); await wait(4000);
      const box = await ev(`(() => { window.LOGGED = []; setGroups = () => { };   /* a redraw in the middle of a press drops it on purpose: keep the mock from doing that here */ send = async (a, k) => { LOGGED.push(a + ':' + k); return { ok: true }; };
        const mk = (i, o) => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;z-index:99999;left:' + (300 + i * 400) + 'px;top:300px;width:200px;height:100px;background:#333'; document.body.appendChild(d); wire(d, o); };
        mk(0, { a: 'T_tap', label: 'T' }); mk(1, { a: 'T_hold', label: 'H', hold: true }); mk(2, { a: 'T_conf', label: 'C', confirm: true }); return true; })()`);
      const go = async (steps, w = 0) => { await ev('LOGGED.length = 0'); for (const [t2, x, y, ms] of steps) { await mouse(t2, x, y); await wait(ms || 40); } await wait(150 + w); return (await ev('LOGGED.join(" ")')); };
      const D = 'mousePressed', U = 'mouseReleased', M = 'mouseMoved';
      ok(box && await go([[D, 400, 350], [U, 400, 350]]) === 'T_tap:tap', name + ': tap presses once');
      ok(await go([[D, 495, 350], [M, 512, 350], [U, 512, 350]]) === 'T_tap:tap', name + ': finger rolled a little off still presses');
      ok(await go([[D, 400, 350], [M, 400, 600], [U, 400, 600]]) === '', name + ': slid away = no press');
      ok(await go([[D, 400, 350], [U, -9999, -9999]]) === '', name + ': cut off by Windows = no press');
      ok(await go([[D, 800, 350], [M, 800, 600, 200], [U, 800, 600]]) === 'T_hold:down T_hold:up', name + ': hold is kept while the finger moves, let go on lift');
      ok(await go([[D, 800, 350, 200], [U, -9999, -9999]]) === 'T_hold:down T_hold:up', name + ': cut off while holding lets go');
      ok(await go([[D, 1200, 350, 200], [U, -9999, -9999]], 700) === '', name + ': cut off during hold-to-confirm = nothing');
      ok(await go([[D, 1200, 350, 100], [M, 1200, 600, 800], [U, 1200, 600]]) === '', name + ': slid away during hold-to-confirm = nothing, even while still touching');
      ok(await go([[D, 1200, 350, 800], [U, 1200, 350]]) === 'T_conf:tap', name + ': hold-to-confirm still works');
      ok(await go([[D, 400, 350], [U, 400, 350]]) === 'T_tap:tap', name + ': next tap after all that works');
    }
    ws.close();
  } catch (e) { ok(false, 'test crashed: ' + e.message); }
  br.kill(); cr.kill(); outer.close(); outer.closeAllConnections(); await wait(1200); try { fs.rmSync(prof, { recursive: true, force: true }); } catch { }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
