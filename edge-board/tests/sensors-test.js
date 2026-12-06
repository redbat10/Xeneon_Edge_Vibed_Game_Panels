// HWiNFO source end-to-end on a throw-away service (ports 29460-29462) with tests\hwinfo-fake.ps1. Your board isn't touched.
//   node tests\sensors-test.js
const { spawn } = require('child_process'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const get = p => new Promise(r => http.get('http://127.0.0.1:29460' + p, rs => { let b = ''; rs.on('data', d => b += d); rs.on('end', () => { try { r(JSON.parse(b)); } catch { r(null); } }); }).on('error', () => r(null)));
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const fake = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'hwinfo-fake.ps1'), '-Seconds', '40'], { stdio: 'ignore' });
  await wait(4000);
  const srv = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--port', '29460', '--cdp-port', '29461', '--pack-port', '29462'],
    { cwd: ROOT, env: Object.assign({}, process.env, { EB_TEST_HWINFO: 'Local\\EBTest_HWiNFO', EB_TEST_LHM_URL: 'http://127.0.0.1:9/data.json' }), stdio: 'ignore' });
  let st = null; for (let i = 0; i < 30; i++) { await wait(1000); st = await get('/api/state'); if (st && st.sensors.source.temps !== 'none') break; }
  const s = st && st.sensors;
  ok('auto picks HWiNFO when LibreHardwareMonitor is not running', s && s.source.temps === 'HWiNFO', s && JSON.stringify(s.source));
  ok('CPU / CCD1 / CCD2 temps', s && s.cpu.temp === 61.5 && s.cpu.ccd1 === 55.25 && s.cpu.ccd2 === 42, s && JSON.stringify(s.cpu));
  ok('hottest RAM stick', s && s.ram.temp === 40, s && String(s.ram.temp));
  ok('SSD temp', s && s.nvme === 44, s && String(s.nvme));
  await wait(1500); st = await get('/api/state');
  ok('FPS from HWiNFO\'s PresentMon reading', st && st.fps.value === 144 && st.fps.source === 'HWiNFO', st && JSON.stringify(st.fps));
  const all = await get('/api/sensors');
  ok('sensor list for sensor tiles', all && all.readings.length === 9 && all.readings.some(r => r.l === 'Drive Temperature'), all && all.readings.length + ' readings');
  fake.kill(); await wait(4500); st = await get('/api/state');
  ok('says why when HWiNFO goes away', st && st.sensors.source.temps === 'none' && /LibreHardwareMonitor|HWiNFO/.test(st.sensors.source.why), st && st.sensors.source.why);
  srv.kill(); console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})();
