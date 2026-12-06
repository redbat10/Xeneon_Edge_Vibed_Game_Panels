// Install / share / remove flow of game panel packs, on a throw-away COPY of the board (ports 29460-29462),
// so your real board and its games\ folder are never touched. The Open dialog is replaced by EB_TEST_PICK.
//   node tests\install-flow-test.js
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), COPY = path.join(ROOT, '..', '_edge-board-test-copy');
const P = require('../packs');
let fails = 0; const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const req = (port, p, body) => new Promise(res => { const r = http.request({ host: '127.0.0.1', port, method: body ? 'POST' : 'GET', path: p, headers: { 'x-eb': '1', 'Content-Type': 'application/json' } },
  rs => { let b = ''; rs.on('data', d => b += d); rs.on('end', () => { try { res(JSON.parse(b)); } catch { res({ raw: b, code: rs.statusCode }); } }); }); r.on('error', e => res({ err: e.message })); if (body) r.write(JSON.stringify(body)); r.end(); });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function withServer(pick, fn) {
  const s = spawn(process.execPath, [path.join(COPY, 'server.js'), '--port', '29460', '--cdp-port', '29461', '--pack-port', '29462'], { cwd: COPY, env: Object.assign({}, process.env, { EB_TEST_PICK: pick }), stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { await wait(250); const r = await req(29460, '/api/host'); if (!r.err) break; }
  try { await fn(); } finally { s.kill(); await wait(500); }
}
(async () => {
  fs.rmSync(COPY, { recursive: true, force: true });
  fs.cpSync(ROOT, COPY, { recursive: true, filter: src => !src.startsWith(path.join(ROOT, 'cache')) && !src.endsWith('config.json') });
  const ex = path.join(ROOT, 'templates', 'example-pack');
  const zip = path.join(ROOT, 'cache', 'test', 'Example Panel.zip');
  P.writeZip(zip, fs.readdirSync(ex).map(n => ({ name: 'Example Panel/' + n, data: fs.readFileSync(path.join(ex, n)) })));
  await withServer(zip, async () => {
    let r = await req(29460, '/api/packs/pick', { kind: 'zip' });
    ok('pick shows what the pack is before installing', r.ok && r.pack.name === 'Example Panel' && r.pack.type === 'page' && r.pack.process === 'MyGame.exe' && !r.pack.runs && !r.pack.problems.length,
      r.ok ? JSON.stringify({ name: r.pack.name, type: r.pack.type, files: r.pack.files, runs: r.pack.runs }) : r.why);
    ok('nothing installed yet', !(await req(29460, '/api/packs/list', {})).games['example-panel']);
    const inst = await req(29460, '/api/packs/install', { token: r.token });
    ok('install', inst.ok && inst.id === 'example-panel', JSON.stringify(inst));
    ok('token cannot be reused', !(await req(29460, '/api/packs/install', { token: r.token })).ok);
    const st = await req(29460, '/api/state');
    ok('it is in the Games menu', st.games['example-panel'] && st.games['example-panel'].panel_url === 'http://127.0.0.1:29462/example-panel/');
    const page = await new Promise(res => http.get('http://127.0.0.1:29462/example-panel/', rs => { let b = ''; rs.on('data', d => b += d); rs.on('end', () => res(b)); }));
    ok('its page is served', page.includes('EXAMPLE PANEL'));
    const ex2 = await req(29460, '/api/packs/export', { id: 'example-panel' });
    ok('share makes a .edgepanel.zip in Downloads', ex2.ok && fs.existsSync(ex2.file), ex2.file);
    if (ex2.ok) { const back = P.create(path.join(COPY, 'x-' + Date.now())).read(ex2.file); ok('shared zip installs again', back.game.id === 'example-panel' && !back.problems.length); fs.unlinkSync(ex2.file); }
    ok('per-game switch saves', (await req(29460, '/api/packs/game', { id: 'example-panel', enabled: false, auto_open: false })).ok && (await req(29460, '/api/state')).games['example-panel'].enabled === false);
    ok('built-in Star Citizen cannot be removed', !(await req(29460, '/api/packs/remove', { id: 'starcitizen' })).ok);
    ok('remove', (await req(29460, '/api/packs/remove', { id: 'example-panel' })).ok && !(await req(29460, '/api/state')).games['example-panel']);
  });
  // a pack that runs a program must say so loudly; a broken one must not install
  const svc = path.join(ROOT, 'cache', 'test', 'svc.zip');
  P.writeZip(svc, [{ name: 'game.json', data: Buffer.from(JSON.stringify({ id: 'svc-test', name: 'Svc Test', process: 'Svc.exe', panel: { type: 'url', url: 'http://127.0.0.1:29470/', service: { node: 'server.js' } } })) },
    { name: 'server.js', data: Buffer.from('// test') }]);
  await withServer(svc, async () => {
    const r = await req(29460, '/api/packs/pick', { kind: 'zip' });
    ok('a pack that runs a program is flagged', r.ok && r.pack.runs === 'node server.js', r.ok ? 'runs: ' + r.pack.runs : r.why);
  });
  const badz = path.join(ROOT, 'cache', 'test', 'bad.zip');
  P.writeZip(badz, [{ name: 'game.json', data: Buffer.from(JSON.stringify({ id: 'bad', name: 'Bad', process: 'Bad.exe', panel: { type: 'buttons', buttons: [] } })) }, { name: 'evil.exe', data: Buffer.from('MZ') }]);
  await withServer(badz, async () => {
    const r = await req(29460, '/api/packs/pick', { kind: 'zip' });
    ok('a pack with a hidden program is shown with its problem', r.ok && r.pack.problems.length > 0, r.ok && r.pack.problems.join('; '));
    ok('and cannot be installed', !(await req(29460, '/api/packs/install', { token: r.token })).ok);
  });
  fs.rmSync(COPY, { recursive: true, force: true });
  for (const f of [zip, svc, badz]) fs.rmSync(f, { force: true });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
})();
