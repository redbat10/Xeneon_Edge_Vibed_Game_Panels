// The mining card and RS table on the real page pick the place by themselves.  node tests/rs-place-test.js [picture prefix]
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), P = 29488, CDP = 29489, out = process.argv[2], wait = ms => new Promise(r => setTimeout(r, ms));
if (!fs.existsSync(path.join(ROOT, 'cache', 'mining-data.json'))) { console.log('all passed (skipped: no mining data on this PC)'); process.exit(0); }
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(f => fs.existsSync(f));
(async () => {
  const prof = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'rs-'));
  const br = spawn(process.execPath, [path.join(ROOT, 'bridge.js'), '--mock', '--port', P, '--cdp-port', CDP + 5], { stdio: 'ignore' });
  const cr = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 60 && !t; i++) { await wait(400); try { await fetch('http://127.0.0.1:' + P + '/api/state'); t = (await (await fetch('http://127.0.0.1:' + CDP + '/json')).json()).find(x => x.type === 'page'); } catch { } }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let n = 0; const pend = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend[m.id](m); delete pend[m.id]; } else if (m.method === 'Runtime.exceptionThrown') ok(false, 'page error: ' + m.params.exceptionDetails.exception?.description); };
    const cdp = (method, params = {}) => new Promise(r => { pend[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
    const ev = async x => { const r = await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) console.log('  eval error', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result.result?.value; };
    await cdp('Runtime.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: 'http://127.0.0.1:' + P + '/' }); await wait(4500);
    // the live updates, with another location put in
    await ev("var HIER = ['Nyx System'], ARR = null; const realParse = JSON.parse; JSON.parse = (...x) => { const o = realParse(...x); if (!o || !o.actor) return o; if (o.actor.state) o.actor.state.location = { hierarchy: HIER.map(x => ({ id: x, display_name: x })) }; o.arrived = ARR; return o; }; page = 'mining'; manualUntil = Date.now() + 6e5; renderRail(); renderPage(); 1"); await wait(700);
    const place = () => ev("(document.querySelector('.mine .pl') || {}).textContent"), here = () => ev("[...document.querySelectorAll('.rstab tr.here td:first-child')].map(e => e.textContent).join()");
    ok(/PICK PLACE/.test(await place()), 'only the system known: asks');
    await ev("ARR = { name: 'Levski', t: 1 }; 1"); await wait(600); ok(/Glaciem Ring/.test(await place()), 'jumped to Levski: ' + await place());
    await ev("mineGo('rs')"); await wait(500); const g = await here(); ok(/Iron/.test(g) && !/Aluminum/.test(g), 'RS table marks its ores: ' + g);
    ok(await ev(`(() => { const c = n => { const r = [...document.querySelectorAll('.rstab tr')].find(r => r.cells[0].textContent.startsWith(n)); return [...r.cells].slice(1).filter(x => x.textContent).length; }; return [c('Quantainium'), c('Lindinium'), c('Gold'), c('Torite'), c('Iron')].join(); })()`) === '2,3,4,5,6', 'RS table: each ore up to its biggest cluster');
    for (const w of [2560, 1690, 1280]) { await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 720, deviceScaleFactor: 1, mobile: false }); await wait(500); ok(await ev(`(() => { const g = document.querySelector('.mview'), l = [...g.querySelectorAll('.gn, .small')].at(-1).getBoundingClientRect(), t = [...document.querySelectorAll('.rstab')].every(x => x.scrollWidth <= x.parentElement.clientWidth + 1); return l.bottom <= innerHeight && t; })()`), 'RS table fits at ' + w); if (out) fs.writeFileSync(out + '-rs' + w + '.png', Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); }
    await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 720, deviceScaleFactor: 1, mobile: false }); await wait(400);
    if (out) { const c = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out + '-rs.png', Buffer.from(c.result.data, 'base64')); }
    await ev("ARR = { name: \"People's Service Station Delta\", t: 2 }; 1"); await wait(700); const k = await here(); ok(/Aluminum/.test(k) && !/Iron/.test(k), 'the open RS table follows you to Keeger Belt: ' + k);
    await ev("mineGo('loc')"); await wait(400); ok(await ev("document.querySelector('.locgrid h5').textContent") === 'NYX', "the place list starts with the system you're in");
    await ev("(() => { const e = [...document.querySelectorAll('[data-mine=place]')].find(x => /Glaciem/.test(x.textContent)); mineTap({ target: e, preventDefault() { } }); })()"); await wait(500); ok(/Glaciem/.test(await place()), 'your own pick counts');
    await ev("HIER = ['Stanton', 'Crusader', 'Yela']; ARR = null; 1"); await wait(600); ok(/Yela/.test(await place()), 'until you go somewhere else: ' + await place());
    await ev("HIER = ['Nyx System']; 1"); ok(await ev("!!document.querySelector('[data-mine=here]')"), 'MY POSITION button is there');
    const j = await (await fetch('http://127.0.0.1:' + P + '/api/press', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mfd': '1' }, body: JSON.stringify({ a: 'panel_showlocation' }) })).json(); await wait(600);
    ok(j.ok && /Glaciem/.test(await place()), 'it picks the belt from the position: ' + await place());
    ws.close();
  } catch (e) { ok(false, 'test crashed: ' + e.stack); }
  br.kill(); cr.kill(); await wait(1200); try { fs.rmSync(prof, { recursive: true, force: true }); } catch { }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
