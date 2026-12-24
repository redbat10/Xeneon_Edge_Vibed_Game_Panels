// The tabs follow your seat on the real page: on foot -> gunner seat -> on foot, with a mock gunner.  node tests/gunner-tabs-test.js [picture prefix]
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), P = 29480, CDP = 29481, out = process.argv[2], wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(f => fs.existsSync(f));
(async () => {
  const prof = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'gun-'));
  const br = spawn(process.execPath, [path.join(ROOT, 'bridge.js'), '--mock', '--mock-role=gunner', '--port', P, '--cdp-port', CDP + 5], { stdio: 'ignore' });
  const cr = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 60 && !t; i++) { await wait(300); try { await fetch('http://127.0.0.1:' + P + '/api/state'); t = (await (await fetch('http://127.0.0.1:' + CDP + '/json')).json()).find(x => x.type === 'page'); } catch { } }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let n = 0; const pend = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend[m.id](m); delete pend[m.id]; } else if (m.method === 'Runtime.exceptionThrown') ok(false, 'page error: ' + m.params.exceptionDetails.exception?.description); };
    const cdp = (method, params = {}) => new Promise(r => { pend[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
    const ev = async x => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result.result?.value;
    await cdp('Runtime.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: 'http://127.0.0.1:' + P + '/' });
    const see = async () => JSON.parse(await ev("JSON.stringify({ loco: ((S.actor || {}).state || {}).locomotion || '', op: ((S.actor || {}).state || {}).operator_mode || '', tabs: [...document.querySelectorAll('#tabs .tab')].map(e => e.dataset.p).join(), page })") || '{}');
    const until = async (f, ms = 80000) => { const end = Date.now() + ms; let s; while (Date.now() < end) { s = await see(); if (f(s)) { await wait(1500); return see(); } await wait(250); } return s; };
    let s = await until(s => /ON_FOOT/.test(s.loco)); ok(s.tabs.startsWith('foot,flight,combat') && !s.tabs.includes('gunner') && s.page === 'foot', 'on foot: ' + s.tabs + ' | page ' + s.page);
    s = await until(s => /SEATED/.test(s.loco) && /FLIGHT/.test(s.op)); ok(s.tabs.startsWith('gunner,') && !/flight|combat/.test(s.tabs) && s.page === 'gunner', 'gunner seat: ' + s.tabs + ' | page ' + s.page);
    if (out) { const c = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out + '-gunner.png', Buffer.from(c.result.data, 'base64')); }
    s = await until(s => /COMBAT/.test(s.op)); ok(s.page === 'gunner', 'gunner in combat mode: page ' + s.page);
    s = await until(s => /MINING/.test(s.op)); ok(s.page === 'mining', 'mining turret: page ' + s.page);
    await ev("OPT.autoPages = false; page = 'gunner'; renderRail(); renderPage(); 1");
    s = await until(s => /ON_FOOT/.test(s.loco)); ok(!s.tabs.includes('gunner') && s.page !== 'gunner', 'auto pages off, stood up: GUNNER goes away, page ' + s.page);
    ws.close();
  } catch (e) { ok(false, 'test crashed: ' + e.stack); }
  br.kill(); cr.kill(); await wait(1200); try { fs.rmSync(prof, { recursive: true, force: true }); } catch { }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
