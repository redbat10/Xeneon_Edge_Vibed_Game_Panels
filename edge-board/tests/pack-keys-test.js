// End-to-end game key test with the stand-in game (cache\test\EBKeyTarget.exe from tests\keytarget.ps1).
// Makes a "keytest" button panel through the board's API, checks the safety rules, then presses keys into the stand-in.
//   node tests\pack-keys-test.js [--keep]     (--keep leaves the keytest panel installed for a tap test on the Edge)
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), LOG = path.join(ROOT, 'cache', 'test', 'keys.log');
const req = (port, method, p, body, headers = {}) => new Promise(res => {
  const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: Object.assign({ 'Content-Type': 'application/json' }, headers) }, rs => {
    let b = ''; rs.on('data', d => b += d); rs.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { } res({ code: rs.statusCode, json: j, text: b, headers: rs.headers }); });
  }); r.on('error', e => res({ code: 0, text: e.message })); if (body) r.write(JSON.stringify(body)); r.end();
});
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
(async () => {
  const game = { id: 'keytest', name: 'Key Test', process: 'EBKeyTarget.exe', author: 'test', panel: { type: 'buttons', columns: 4, buttons: [
    { label: 'Combo', keys: 'F7+ShiftRight+ControlRight', icon: 'power' }, { label: 'Map', keys: 'KeyM', icon: 'map', group: 'Menus' },
    { label: 'Hold reload', keys: 'ShiftLeft+KeyR', ms: 600, icon: 'reload', group: 'Menus' }, { label: 'Up', keys: 'ArrowUp', icon: 'jump' }] } };
  const s = await req(29450, 'POST', '/api/packs/save', { game, isNew: false }, { 'x-eb': '1' });
  ok('panel maker saves a button panel', s.json && s.json.ok, JSON.stringify(s.json && (s.json.problems || s.json.game.panel.buttons[0])));
  const st = await req(29450, 'GET', '/api/state');
  ok('board lists it in the Games menu', st.json.games.keytest && st.json.games.keytest.panel_url === 'http://127.0.0.1:29452/keytest/', st.json.games.keytest && st.json.games.keytest.panel_url);
  const page = await req(29452, 'GET', '/keytest/');
  ok('panel page served on the pack port', page.code === 200 && page.text.includes('panel-kit.js'));
  ok('pack page has the lock-down policy (no internet, board only)', /connect-src 'self'/.test(page.headers['content-security-policy'] || ''));
  // safety rules
  ok('press refused without the pack header (other websites)', (await req(29452, 'POST', '/keytest/api/press', { keys: 'KeyM' })).code === 403);
  ok('press refused for a foreign Host name (DNS rebinding)', (await req(29452, 'POST', '/keytest/api/press', { keys: 'KeyM' }, { 'x-pack': '1', Host: 'evil.example:29452' })).code === 403);
  ok('pack port cannot use board actions', (await req(29452, 'POST', '/api/act', { act: 'launch', arg: 'Files' }, { 'x-pack': '1' })).code === 404);
  ok('pack page cannot read files outside its folder', (await req(29452, 'GET', '/keytest/..%2f..%2fconfig.json')).code === 404);
  ok('Windows key refused', (await req(29452, 'POST', '/keytest/api/press', { keys: 'MetaLeft+KeyD' }, { 'x-pack': '1' })).code === 400);
  await req(29450, 'GET', '/api/state?page=game:keytest', null, { 'x-eb': '1' });   // keys only while the panel is the open page
  let r = await req(29452, 'POST', '/keytest/api/press', { keys: 'KeyM' }, { 'x-pack': '1' });
  ok('no key sent while the game is not in front', r.json && !r.json.ok && r.json.why === 'game not in front', 'front was ' + (r.json && r.json.front));
  // the stand-in game comes to the front
  try { fs.unlinkSync(LOG); } catch { }
  const t = spawn(path.join(ROOT, 'cache', 'test', 'EBKeyTarget.exe'), [LOG], { detached: false, stdio: 'ignore' });
  await wait(2500);
  const sent = [];
  for (const k of ['F7+ShiftRight+ControlRight', 'KeyM']) { r = await req(29452, 'POST', '/keytest/api/press', { keys: k }, { 'x-pack': '1' }); sent.push(k + ':' + (r.json && (r.json.ok ? 'sent' : r.json.why + ' front=' + r.json.front))); }
  const t0 = Date.now(); r = await req(29452, 'POST', '/keytest/api/press', { keys: 'ShiftLeft+KeyR', ms: 600 }, { 'x-pack': '1' }); const held = Date.now() - t0;
  sent.push('hold:' + (r.json && r.json.ok ? 'sent' : r.json && r.json.why));
  await wait(500); t.kill();
  ok('presses accepted while the game is in front', sent.every(x => x.endsWith('sent')), sent.join(', '));
  const log = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split(/\r?\n/).map(l => l.slice(0, 10)) : [];
  const want = ['down 0x11D', 'down 0x036', 'down 0x041', 'up   0x041', 'up   0x036', 'up   0x11D', 'down 0x032', 'up   0x032', 'down 0x02A', 'down 0x013', 'up   0x013', 'up   0x02A'];
  const got = log.filter((l, i) => !(l.startsWith('down') && log[i - 1] === l));   // ignore key auto-repeat while held
  ok('the game got exactly these keys, modifiers first', JSON.stringify(got) === JSON.stringify(want), '\n      got  ' + got.join(' | ') + '\n      want ' + want.join(' | '));
  ok('hold lasted about 600 ms', held >= 600 && held < 1500, held + ' ms');
  if (!process.argv.includes('--keep')) { const d = await req(29450, 'POST', '/api/packs/remove', { id: 'keytest' }, { 'x-eb': '1' }); ok('test panel removed', d.json && d.json.ok); }
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})();
