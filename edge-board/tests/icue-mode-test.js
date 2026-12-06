// iCUE mode on the live board: board hides, a widget's Games tap shows the Games menu, Leave hides it, Dock works while hidden.
// Restores your settings at the end.   node tests\icue-mode-test.js [--dock]   (--dock also moves Discord down and back)
const http = require('http'), { execFileSync } = require('child_process'), path = require('path');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const call = (method, p, body, headers = {}) => new Promise(r => { const q = http.request({ host: '127.0.0.1', port: 29450, method, path: p, headers: Object.assign({ 'Content-Type': 'application/json' }, headers) },
  rs => { let b = ''; rs.on('data', d => b += d); rs.on('end', () => { try { r(JSON.parse(b)); } catch { r(b); } }); }); q.on('error', e => r({ err: e.message })); if (body) q.write(JSON.stringify(body)); q.end(); });
const wait = ms => new Promise(r => setTimeout(r, ms));
const ps = f => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, f)], { encoding: 'utf8' }).trim();
const visible = () => /True/.test(ps('hostvis.ps1'));
(async () => {
  const before = (await call('GET', '/api/state')).conf;
  const set = async c => call('POST', '/api/config', c, { 'x-eb': '1' });
  if ((await call('GET', '/w/status')).page !== 'board') { await call('POST', '/w/games', null, { Origin: 'null' }); await wait(2500); }   // start from the board
  await set(Object.assign({}, before, { mode: 'icue' })); await wait(2500);
  ok('iCUE mode: board hidden', !visible());
  let st = await call('POST', '/w/games', null, { Origin: 'null' }); await wait(3000);
  ok('widget Games tap shows the Games menu over iCUE', visible() && (await call('GET', '/w/status')).page === 'games', 'page ' + (await call('GET', '/w/status')).page);
  st = await call('POST', '/w/games', null, { Origin: 'null' }); await wait(3000);
  ok('second Games tap hides it again', !visible() && (await call('GET', '/w/status')).page === 'board');
  if (process.argv.includes('--dock')) {
    const home = ps('winrect.ps1');
    await call('POST', '/w/dock?slot=middle&members=1', null, { Origin: 'null' }); await wait(4000);
    const down = ps('winrect.ps1');
    ok('Dock from a widget while the board is hidden (middle third)', /-1707,1440|-1706,1440|-1714,1440/.test(down) || /,1440 to/.test(down), down);
    await call('POST', '/w/dock', null, { Origin: 'null' }); await wait(4000);
    ok('Undock puts Discord home', ps('winrect.ps1') === home, ps('winrect.ps1'));
  }
  ok('websites refused', (await call('POST', '/w/games', null, { Origin: 'https://evil.example' })).why === 'forbidden');
  await call('POST', '/api/config/reset', {}, { 'x-eb': '1' }); if (JSON.stringify(before) !== JSON.stringify((await call('GET', '/api/state')).conf)) await set(before); await wait(2500);
  ok('board mode: board visible again', visible());
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})();
