// The cockpit-style MFD (ship-mfd.html): pages, live values, presses, holds, scrolling.  node tests/ship-mfd-test.js [picture prefix]
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), P = 29484, CDP = 29485, out = process.argv[2], wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].flatMap(d => [d + '\\Google\\Chrome\\Application\\chrome.exe', d + '\\Microsoft\\Edge\\Application\\msedge.exe']).find(f => fs.existsSync(f));
(async () => {
  const prof = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'smfd-'));
  const br = spawn(process.execPath, [path.join(ROOT, 'bridge.js'), '--mock', '--mock-ship=CRUS_Star_Runner', '--port', P, '--cdp-port', CDP + 5], { stdio: 'ignore' });
  const cr = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + CDP, '--user-data-dir=' + prof, 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 60 && !t; i++) { await wait(400); try { await fetch('http://127.0.0.1:' + P + '/api/state'); t = (await (await fetch('http://127.0.0.1:' + CDP + '/json')).json()).find(x => x.type === 'page'); } catch { } }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
    let n = 0; const pend = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend[m.id](m); delete pend[m.id]; } else if (m.method === 'Runtime.exceptionThrown') ok(false, 'page error: ' + m.params.exceptionDetails.exception?.description); };
    const cdp = (method, params = {}) => new Promise(r => { pend[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
    const ev = async x => { const r = await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) console.log('  eval error', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result.result?.value; };
    const at = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const mouse = (type, x, y, b = 1) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: b, clickCount: 1 });
    const tap = async (sel, ms = 50) => { const p = await at(sel); if (!p) return ok(false, 'nothing to tap: ' + sel); await mouse('mousePressed', ...p); await wait(ms); await mouse('mouseReleased', ...p, 0); await wait(250); };
    const sent = async () => { const s = await ev("(() => { const s = SENT.join(); SENT = []; return s; })()"); return s; };
    await cdp('Runtime.enable'); await cdp('Page.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 851, height: 642, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.navigate', { url: 'http://127.0.0.1:' + P + '/ship-mfd.html' });
    const seated = async () => { for (let i = 0; i < 80 && !await ev("!!(S.vehicle && S.vehicle.state && INFO.names)"); i++) await wait(300); };
    await wait(1500); await seated(); await wait(800);
    // presses are recorded, not sent; every button counts as having a key
    await ev("var SENT = []; send = async (a, p, ms) => { SENT.push(a + ':' + p + (ms ? ':' + ms : '')); return { ok: true }; }; const realInfo = info; info = async () => { await realInfo(); INFO.routes = new Proxy({}, { get: () => 'key' }); }; infoKey = ''; 1"); await wait(600);
    const ids = await ev('VIEWS.map(v => v[0])');
    for (const size of [[851, 642], [717, 642]]) {
      await cdp('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
      for (const id of ids) {
        await seated(); await ev(`show('${id}')`); await wait(400);
        const cut = await ev("[...document.querySelectorAll('.b,.row .n,#title,.corner,#subs div')].filter(e => e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 3).map(e => e.textContent.slice(0, 30))");
        const outside = await ev("(() => { const v = document.getElementById('view').getBoundingClientRect(); return [...document.querySelectorAll('#view .b,#view .corner,#view .p')].filter(e => { const r = e.getBoundingClientRect(); return !e.closest('.list') && (r.bottom > v.bottom + 1 || r.right > v.right + 1 || r.left < v.left - 1 || r.top < v.top - 1); }).map(e => e.textContent.slice(0, 30)); })()");
        ok(!cut.length && !outside.length, size[0] + ' ' + id + ' fits' + (cut.length || outside.length ? ': cut ' + cut.join(' | ') + ' outside ' + outside.join(' | ') : ''));
        if (out && size[0] === 851) { const c = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out + '-' + id + '.png', Buffer.from(c.result.data, 'base64')); }
      }
    }
    await cdp('Emulation.setDeviceMetricsOverride', { width: 851, height: 642, deviceScaleFactor: 1, mobile: false }); await seated(); await sent();
    await ev("show('self')"); await tap('[data-go="1"]'); ok(await ev('view') === 'target', 'the arrow goes to the next page'); await tap('[data-go="-1"]'); await tap('[data-go="-1"]'); ok(await ev('view') === 'weapons', 'and round to the last one');
    await sent(); await ev("show('config')"); await tap('[data-tab="GUNNERY"]'); await seated(); await tap('.row[data-a="v_weapon_gimbals_state_toggle"]'); ok(await sent() === 'v_weapon_gimbals_state_toggle:tap', 'a switch presses its action once');
    await tap('[data-tab="FLIGHT"]'); await seated(); const p = await at('.row[data-a]'); await mouse('mousePressed', ...p); for (let i = 1; i < 9; i++) await mouse('mouseMoved', p[0], p[1] - i * 15); await mouse('mouseReleased', p[0], p[1] - 120, 0); await wait(200);
    ok(await ev("document.getElementById('list').scrollTop") > 60 && await sent() === '', 'sliding scrolls the list and presses nothing');
    await wait(1200); ok(await ev("document.getElementById('list').scrollTop") > 60, 'live updates keep the list where it is');
    await ev("show('diag')"); await seated(); await tap('[data-a="v_mfd_quick_action_repair_all"]'); ok(await sent() === '', 'a quick tap on Repair all does nothing'); await tap('[data-a="v_mfd_quick_action_repair_all"]', 800); ok(await sent() === 'v_mfd_quick_action_repair_all:tap', 'holding it does');
    await ev("show('power')"); await seated(); await tap('[data-a="v_engineering_assignment_weapons_max"]'); ok(await sent() === 'v_engineering_assignment_weapons_max:tap:450', 'Max is a long press'); await tap('[data-a="v_engineering_assignment_shields_increase"]'); ok(await sent() === 'v_engineering_assignment_shields_increase:tap', 'a pip up'); await ev("inCockpit = ''"); await tap('.pad [data-a="v_mfd_movement_right_short"]'); ok(await sent() === 'v_mfd_select_view_resource_network_short:tap', 'the pad first opens the power page in the cockpit'); await ev("inCockpit = 'resource_network'"); await tap('.pad [data-a="v_mfd_movement_up_short"]'); ok(await sent() === 'v_mfd_movement_up_short:tap', 'then its arrows change pips'); await tap('[data-a="v_power_throttle_up"]'); await tap('[data-a="v_power_toggle_shields"]'); ok(await sent() === 'v_power_throttle_up:tap,v_power_toggle_shields:tap', 'throttle, and a system off');
    await ev("show('diag')"); await seated(); ok(await ev("document.querySelectorAll('.row.sub').length") >= 5, 'diagnostics lists hull, shields and every gun'); await tap('.row[data-a="v_power_toggle"]'); ok(await sent() === '', 'the power plant needs a hold');
    await ev("show('scan')"); await seated(); await tap('[data-a="v_scanning_trigger_scan"]', 500); ok(await sent() === 'v_scanning_trigger_scan:down,v_scanning_trigger_scan:up', 'Scan is held while your finger is down');
    await ev("show('shields')"); await seated(); await tap('[data-a="v_shield_raise_level_left"]'); ok(await sent() === 'v_shield_raise_level_left:tap', 'shields: raise left');
    await ev("show('self')"); await sent(); await ev("show('ifcs')"); ok(await sent() === '', 'Follow off: the cockpit is left alone'); await tap('[data-sync]'); await ev("show('diag')"); ok(await sent() === 'v_mfd_select_view_diagnostics_short:tap', 'Follow on: the cockpit goes along'); await tap('[data-sync]');
    await tap('[data-ann="shld"]'); ok(await ev('view') === 'shields', 'SHLD at the top opens Shields');
    await ev("info = realInfo; infoKey = ''; 1"); await wait(700); ok(await ev("Object.keys(INFO.routes).length") > 60, 'the service says which buttons have a key');
    ws.close();
  } catch (e) { ok(false, 'test crashed: ' + e.stack); }
  br.kill(); cr.kill(); await wait(1200); try { fs.rmSync(prof, { recursive: true, force: true }); } catch { }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
