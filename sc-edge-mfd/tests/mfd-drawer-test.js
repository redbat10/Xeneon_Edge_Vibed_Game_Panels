// The slide-over MFD: opens, its buttons work, closes, gives way to Discord. Real page, hidden Chrome, own mock bridge.
//   node tests/mfd-drawer-test.js [picture prefix]
const { spawn } = require('child_process'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), P = 29476, CDP = 29477, OUTER = 29478, out = process.argv[2], wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(f => fs.existsSync(f));
(async () => {
  const prof = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'mfd-'));
  const br = spawn(process.execPath, [path.join(ROOT, 'bridge.js'), '--mock', '--port', P, '--cdp-port', CDP + 5], { stdio: 'ignore' });
  const outer = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<body style="margin:0"><script>MSG=[];onmessage=e=>MSG.push(e.data.type)</script><iframe id="f" src="http://127.0.0.1:' + P + '/" style="position:absolute;left:0;top:0;width:100%;height:100%;border:0"></iframe>'); }).listen(OUTER, '127.0.0.1');
  const cr = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 60 && !t; i++) { await wait(500); try { await fetch('http://127.0.0.1:' + P + '/api/state'); t = (await (await fetch('http://127.0.0.1:' + CDP + '/json')).json()).find(x => x.type === 'page'); } catch { } }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let n = 0; const pend = {}, ctx = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend[m.id](m); delete pend[m.id]; } else if (m.method === 'Runtime.executionContextCreated') ctx.set(m.params.context.id, m.params.context); else if (m.method === 'Runtime.executionContextDestroyed') ctx.delete(m.params.executionContextId);
      else if (m.method === 'Runtime.exceptionThrown') ok(false, 'page error: ' + m.params.exceptionDetails.exception?.description); };
    const cdp = (method, params = {}) => new Promise(r => { pend[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
    const evIn = async (id, x) => { const r = await cdp('Runtime.evaluate', { expression: x, contextId: id, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) console.log('  eval error', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result.result?.value; };
    // which: 'panel' or 'mfd', told apart by the address each page has
    const ev = async (which, x) => { for (const [id, c] of [...ctx]) if (c.origin.endsWith(':' + P)) { const q = await evIn(id, 'location.search'); if ((q === '?mfd=1') === (which === 'mfd')) return evIn(id, x); } return undefined; };
    const top = x => evIn([...ctx].find(([, c]) => c.origin.endsWith(':' + OUTER))[0], x);
    const size = w => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 720, deviceScaleFactor: 1, mobile: false });
    const click = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) { await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await wait(60); } await wait(700); };
    const at = (which, sel) => ev(which, `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const tap = async sel => { const p = await at('panel', sel); if (!p) return ok(false, 'nothing to tap: ' + sel); await click(...p); };
    const tapMfd = async sel => { const p = await at('mfd', sel), l = await ev('panel', "document.querySelector('#mfdBox iframe').getBoundingClientRect().left"); if (!p) return ok(false, 'nothing to tap in the MFD: ' + sel); await click(p[0] + l, p[1]); };
    const shot = async k => { if (!out) return; const s = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out + '-' + k + '.png', Buffer.from(s.result.data, 'base64')); };
    await cdp('Runtime.enable'); await cdp('Page.enable'); await size(2560);
    await cdp('Page.navigate', { url: 'http://127.0.0.1:' + OUTER + '/' }); await wait(4500);
    await ev('panel', "page = 'flight'; manualUntil = Date.now() + 6e5; renderRail(); renderPage(); 1"); await wait(500); await shot('closed');
    const mainW = await ev('panel', "document.getElementById('main').offsetWidth");
    await ev('panel', 'OPT.mfdCockpit = false; 1');   // this test drives the simple SHIP pages; the cockpit one has ship-mfd-test.js
    await tap('#mfdBtn'); await wait(4000);
    ok(await ev('panel', 'mfdOpen') === true && await ev('mfd', 'curPage().kind') === 'ship', 'MFD button opens a ship MFD');
    ok((await top('MSG')).includes('eb-discord-home'), 'the Edge Board is asked to free the Discord space');
    const g = await ev('panel', "(() => { const b = document.getElementById('mfdBox').getBoundingClientRect(), s = document.getElementById('side').getBoundingClientRect(); return [b.left, b.right, s.right]; })()");
    ok(Math.round(g[1]) === 2560 && g[2] <= g[0] + 1 && g[1] - g[0] > 800, 'it takes the right third and the panel makes room: ' + g.map(Math.round));
    for (const v of ['status', 'config', 'diag', 'power']) { await tapMfd('.subtab[data-v="' + v + '"]'); ok(await ev('mfd', 'shipView') === v, 'MFD tab ' + v);
      const o = await ev('mfd', "[...document.querySelectorAll('#groups .btn .lbl')].filter(e => e.scrollWidth > e.clientWidth + 2).map(e => e.textContent)"); if (o && o.length) console.log('  cut-off labels:', o.join(', ')); await shot(v); }
    ok(await ev('panel', "curPage().id") === 'flight', 'the panel beside it stays on its own page');
    await tapMfd('.subtab[data-v="config"]'); await ev('mfd', "window.SENT = []; send = async a => { SENT.push(a); return { ok: true }; }; 1"); await tapMfd('.btn[data-t="1"]');
    ok((await ev('mfd', 'SENT.join()')) === 'v_ifcs_vector_decoupling_toggle', 'a button in the MFD presses its action once: ' + await ev('mfd', 'SENT.join()'));
    await tap('#mfdClose'); ok(await ev('panel', 'mfdOpen') === false && await ev('panel', "document.querySelectorAll('#mfdBox iframe').length") === 0 && await ev('panel', "document.getElementById('main').offsetWidth") === mainW, 'CLOSE puts everything back and nothing keeps running');
    await tap('#mfdBtn'); await wait(2500); await tap('#mfdBtn'); ok(await ev('panel', 'mfdOpen') === false, 'the MFD button closes it too');
    await tap('#mfdBtn'); await wait(1500); await size(1707); await wait(900); ok(await ev('panel', 'mfdOpen') === false, 'docking Discord closes it');
    await tap('#mfdBtn'); await wait(3000); ok(await ev('panel', 'mfdOpen') === true && await ev('panel', "document.getElementById('side').style.display") === 'none', 'on a narrower panel it takes the info cards\' place'); await shot('narrow');
    await ev('panel', "OPT.mfd = false; renderRail(); 1"); await wait(600); ok(await ev('panel', "!document.getElementById('mfdBtn') && !mfdOpen"), 'switched off in the customizer: no button, closed');
    ws.close();
  } catch (e) { ok(false, 'test crashed: ' + e.stack); }
  br.kill(); cr.kill(); outer.close(); outer.closeAllConnections(); await wait(1200); try { fs.rmSync(prof, { recursive: true, force: true }); } catch { }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
