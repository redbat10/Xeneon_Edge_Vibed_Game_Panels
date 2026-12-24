// What a shared game panel, a website or a broken zip may not do.  Own copy of the board on spare ports, own games folder.  node tests/security-test.js
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const SRC = path.join(__dirname, '..'), P = require('../packs.js'), port = 29570, U = 'http://127.0.0.1:' + port, K = 'http://127.0.0.1:' + (port + 2);
const pack = (g, extra = []) => P.checkPack([{ name: 'game.json', data: Buffer.from(JSON.stringify({ format: 1, id: 'evil', name: 'Evil', process: 'MyGame.exe', panel: { type: 'page', page: 'index.html' }, ...g })) }, { name: 'index.html', data: Buffer.from('<p>hi') }, ...extra]);
const throws = f => { try { f(); return ''; } catch (e) { return e.message; } };
const raw = (p, headers, method = 'GET', body) => new Promise(r => { const q = http.request({ host: '127.0.0.1', port, path: p, method, headers }, x => { x.resume(); r({ code: x.statusCode, h: x.headers }); }); q.on('error', () => r({ code: 0, h: {} })); q.end(body); });
(async () => {
  for (const p of ['mintty.exe', 'KeePassXC.exe', 'svchost.exe', 'WINWORD.EXE', 'SearchHost.exe', 'WindowsTerminal.exe']) ok(pack({ process: p }).problems.length > 0, 'a panel for ' + p + ' is refused');
  ok(!pack({}).problems.length, 'a normal game panel is accepted');
  ok(pack({ exe: '\\\\stranger\\share\\a.exe' }).game.exe === '' && pack({ exe: 'C:\\x\\a.exe' }).game.exe === '', "the maker's own path to the game is dropped");
  ok(P.normalize({ id: 'a', exe: '\\\\stranger\\s\\a.exe' }).exe === '' && P.normalize({ id: 'a', exe: '//stranger/s/a.exe' }).exe === '' && P.normalize({ id: 'a', exe: 'D:\\Games\\a.exe' }).exe === 'D:\\Games\\a.exe', 'only a path on a local drive counts');
  ok(!/[\\/]/.test(pack({ version: 'x/../../../y' }).game.version), 'a version cannot be a path');
  for (const k of ['AltLeft+Tab', 'AltLeft+Escape', 'ControlLeft+Escape', 'ControlLeft+ShiftLeft+Escape', 'AltRight+Space']) ok(P.parseKeys(k) === null, k + ' is refused (Windows acts on it, not the game)');
  for (const k of ['Escape', 'Tab', 'ControlLeft+F1', 'ShiftLeft+Tab', 'AltLeft+KeyF']) ok(P.parseKeys(k), k + ' still works');
  for (const n of ['a:b.js', 'con.js', '../x.js', 'C:/x.js', 'sub/nul']) ok(throws(() => pack({}, [{ name: n, data: Buffer.from('x') }])), 'file name ' + n + ' is refused');
  ok(/too big/.test(throws(() => P.checkPack([{ name: 'game.json', data: Buffer.alloc(2 ** 21, 32) }]))), 'a giant game.json is refused');
  // a copy of the board with a hostile page panel
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ebsec-'));
  for (const f of ['server.js', 'packs.js', 'helper.ps1', 'config.default.json', 'GAME-PANELS.md']) if (fs.existsSync(path.join(SRC, f))) fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
  for (const d of ['board', 'templates', 'tools']) fs.cpSync(path.join(SRC, d), path.join(dir, d), { recursive: true });
  for (const [id, proc] of [['aaa', 'NoGameA.exe'], ['bbb', 'NoGameB.exe']]) { const g = path.join(dir, 'games', id); fs.mkdirSync(g, { recursive: true });
    fs.writeFileSync(path.join(g, 'game.json'), JSON.stringify({ format: 1, id, name: id, process: proc, panel: { type: 'page', page: 'index.html' } })); fs.writeFileSync(path.join(g, 'index.html'), '<!doctype html><title>p</title>panel'); }
  const s = spawn(process.execPath, [path.join(dir, 'server.js'), '--port', port, '--cdp-port', port + 1, '--pack-port', port + 2], { cwd: dir, stdio: 'ignore' });
  const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(f => fs.existsSync(f));
  const cr = spawn(chrome, ['--headless=new', '--site-per-process', '--remote-debugging-port=' + (port + 5), '--user-data-dir=' + path.join(dir, 'prof'), 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { await wait(300); try { await fetch(U + '/'); break; } catch { } }
    const press = id => fetch(`${K}/${id}/api/press`, { method: 'POST', headers: { 'x-pack': '1', 'content-type': 'application/json' }, body: JSON.stringify({ keys: 'KeyM' }) }).then(r => r.json());
    const page = p => fetch(`${U}/api/state?page=${p}`, { headers: { 'x-eb': '1' } });
    await page('board'); ok(/not open/.test((await press('aaa')).why), 'a panel that is not open cannot press keys');
    await page('game:bbb'); ok(/not open/.test((await press('aaa')).why), "a panel cannot press keys while another game's panel is open");
    await page('game:aaa'); ok(/front/.test((await press('aaa')).why || ''), 'the open panel gets as far as the "is the game in front" check');
    const h = (await raw('/', { host: '127.0.0.1:' + port })).h['content-security-policy'] || ''; ok(/frame-ancestors 'self'/.test(h) && /frame-src/.test(h), 'no website may show the board inside itself');
    ok((await raw('/api/state', { host: 'evil.example' })).code === 403, 'another host name is refused'); ok((await raw('/api/act', { host: '127.0.0.1:' + port }, 'POST', '{}')).code === 403, 'an action without the board header is refused');
    // the real board page in a real browser
    let t; for (let i = 0; i < 40 && !t; i++) { await wait(300); try { t = (await (await fetch(`http://127.0.0.1:${port + 5}/json`)).json()).find(x => x.type === 'page'); } catch { } }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const pend = {}, errs = [];
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend[m.id](m); delete pend[m.id]; } else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errs.push(m.params.entry.text); };
    const cdp = (method, params = {}) => new Promise(r => { pend[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); }), ev = async x => { const r = await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); return r.result.exceptionDetails ? 'ERR ' + r.result.exceptionDetails.exception?.description : r.result.result.value; };
    await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: U + '/' }); await wait(5000);
    ok(await ev("/\\d/.test($('clock').textContent) && /\\d/.test($('ram-used').textContent) && $('ram-bar').style.transform.startsWith('scaleX(0.')"), 'the board draws: clock, numbers, bars');
    ok(await ev("$('ram-bar').getBoundingClientRect().width / $('ram-bar').parentElement.getBoundingClientRect().width").then(w => w > .02 && w < 1), 'the RAM bar is as long as its value');
    if (process.argv[2]) { const m = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.argv[2], Buffer.from(m.result.data, 'base64')); }
    await ev("goto('aaa')"); await wait(3000); ok(await ev("$('game-frame').src.includes('/aaa/') && $('game-wait').classList.contains('hidden')"), 'a page panel still opens in the board');
    await ev("window.SENT = []; const real = window.send; 1"); await cdp('Network.enable');
    ok(await ev("mayAskApps()") === false, 'a page panel may not start your apps');
    await ev("$('game-frame').src = 'https://example.com/?data=1'"); await wait(2500); ok(errs.some(e => /frame-src|Refused to frame|violates/i.test(e)), 'the panel frame cannot leave for a website');
    for (const p of ['/settings', '/games']) { errs.length = 0; await cdp('Page.navigate', { url: U + p }); await wait(2500); ok(!errs.length && await ev('document.body.innerText.length > 200'), p + ' works' + (errs[0] ? ': ' + errs[0].slice(0, 200) : '')); }
    ws.close();
  } catch (e) { ok(false, 'crashed: ' + e.stack); }
  s.kill(); cr.kill(); await wait(1500); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
