// Uses the MOVE form like a finger would, on a throwaway mock bridge, and saves pictures.  node tests/move-form-shot.js <outPrefix>
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), P = 29474, CDP = 29475, out = process.argv[2], wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(f => fs.existsSync(f));
const FILE = path.join(ROOT, 'cache', 'stash-mock.json'), keep = fs.existsSync(FILE) ? fs.readFileSync(FILE) : null;
(async () => {
  const prof = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'mv-')); try { fs.unlinkSync(FILE); } catch { }
  const br = spawn(process.execPath, [path.join(ROOT, 'bridge.js'), '--mock', '--port', P, '--cdp-port', CDP + 5], { stdio: 'ignore' });
  const cr = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  try {
    const U = 'http://127.0.0.1:' + P, post = b => fetch(U + '/api/stash', { method: 'POST', headers: { 'x-mfd': '1' }, body: JSON.stringify(b) }).then(r => r.json());
    let t; for (let i = 0; i < 60 && !t; i++) { await wait(500); try { await fetch(U + '/api/state'); t = (await (await fetch('http://127.0.0.1:' + CDP + '/json')).json()).find(x => x.type === 'page'); } catch { } }
    for (const [station, name, scu, q] of [['Levski', 'Gold', 12, 640], ['Levski', 'Taranite', 5.5, 710], ['Levski', 'Hadanite', 40, 800], ['CRU-L1', 'Laranite', 8, 520]]) await post({ op: 'addStock', station, name, scu, q, unit: name === 'Hadanite' ? 'pcs' : 'SCU' });
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let n = 0; const pend = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend[m.id](m); delete pend[m.id]; } else if (m.method === 'Runtime.exceptionThrown') ok(false, 'page error ' + m.params.exceptionDetails.exception?.description); };
    const cdp = (method, params = {}) => new Promise(r => { pend[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
    const ev = async x => { const r = await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) console.log('eval error', r.result.exceptionDetails.exception?.description); return r.result.result.value; };
    const tap = async sel => { const b = await ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.offsetParent); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      if (!b) return ok(false, 'nothing to tap: ' + sel); for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: b[0], y: b[1], button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await wait(350); };
    const shot = async k => { const s = await cdp('Page.captureScreenshot', { format: 'png' }); if (out) fs.writeFileSync(out + '-' + k + '.png', Buffer.from(s.result.data, 'base64')); };
    await cdp('Runtime.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 720, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: U + '/' }); await wait(4000);
    await ev(`(() => { page = LAYOUT.find(p => p.kind === 'stash').id; manualUntil = Date.now() + 6e5; stashView = 'ores'; renderPage(); })()`); await wait(1500); await shot('ores');
    const at = async () => (await (await fetch(U + '/api/stash')).json()).stock.flatMap(p => p.items.map(i => p.station + ':' + i.name + ':' + i.scu)).sort().join(' ');
    await tap('.srow [data-sf="moveOne"]'); ok(await ev('SF && SF.kind') === 'move', 'MOVE on a line opens the form'); await shot('form');
    const nm = await ev('SF.ores[0].name'), max = await ev('SF.ores[0].max'), from = await ev('SF.from');
    await tap('[data-fk="2"]'); ok(await ev('SF.ores[0].scu') === '2', 'typing changes the amount');
    for (let i = 0; i < 40 && !await ev('!!STOPS'); i++) await wait(250);
    ok(await ev('!!STOPS'), 'the list of places is there'); await tap('[data-fsys="nyx"]'); ok(await ev(`!!document.querySelector('[data-fs="People\\'s Service Station Delta"]')`) && !await ev(`!!document.querySelector('[data-fs="Orison"]')`), 'Nyx: its stations, none of another system'); await shot('nyx');
    await tap(`[data-fs="People's Service Station Delta"]`); ok(await ev('SF.station') === "People's Service Station Delta", 'Delta picked');
    await tap('[data-fsys="stanton"]'); await tap('[data-fbody="Daymar"]');  await shot('stanton'); ok(await ev(`document.querySelectorAll('[data-fs]').length`) >= 29 && await ev(`(() => { const e = [...document.querySelectorAll('[data-fs]')].at(-1).getBoundingClientRect(); return e.top < innerHeight; })()`), 'Stanton: the outposts on Daymar, on screen'); await tap('.chips [data-fbody="Daymar"]'); ok(await ev(`!!document.querySelector('[data-fs="Orison"]')`), 'and back to the stations');
    await tap('[data-fs="Orison"]'); await tap('[data-fb="save"]'); await wait(500); let a = await at();
    ok(a.includes('Orison:' + nm + ':2') && a.includes(from + ':' + nm + ':' + (max - 2)), 'part of a line moved: ' + a);
    await tap(`h5 [data-sf="move"], h5[data-sf="move"] .mvb`); await tap('[data-ft]'); for (const c of 'NYX') await tap(`[data-fl="${c}"]`); await shot('typing');
    const f2 = await ev('SF.from'); await tap('[data-fb="save"]'); await wait(500); a = await at(); ok(!a.includes(f2 + ':') && a.includes('Nyx:'), 'a whole station moved to a typed name: ' + a); await shot('after');
    ws.close();
  } catch (e) { ok(false, 'crashed: ' + e.stack); }
  br.kill(); cr.kill(); await wait(1200); try { fs.rmSync(prof, { recursive: true, force: true }); } catch { }
  if (keep) fs.writeFileSync(FILE, keep); else try { fs.unlinkSync(FILE); } catch { }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
