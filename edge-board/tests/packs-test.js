// Offline tests for packs.js: keys, zip round trip, checks that must refuse bad packs. Uses a temp folder in cache\.
//   node tests\packs-test.js
const P = require('../packs'), fs = require('fs'), path = require('path');
let fails = 0; const ok = (name, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + name + (x ? '  ' + x : '')); };
const tmp = path.join(__dirname, '..', 'cache', 'packs-test'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });

const k = P.parseKeys('F7+ShiftRight+ControlRight');
ok('keys: mods first, scan codes', k && k.text === 'ControlRight+ShiftRight+F7' && k.mods[0] === 0x11D && k.key === 0x41, JSON.stringify(k));
ok('keys: Windows key refused', P.parseKeys('MetaLeft+KeyD') === null);
ok('keys: two main keys refused', P.parseKeys('KeyA+KeyB') === null);
ok('keys: lone modifier ok', P.parseKeys('ShiftLeft') && P.parseKeys('ShiftLeft').key === 0x2A);

const good = { format: 1, id: 'testgame', name: 'Test Game', process: 'TestGame.exe', panel: { type: 'buttons', buttons: [{ label: 'Map', keys: 'KeyM' }] } };
const z = path.join(tmp, 'good.zip');
P.writeZip(z, [{ name: 'Test Game/game.json', data: Buffer.from(JSON.stringify(good)) }, { name: 'Test Game/readme.txt', data: Buffer.from('hi'.repeat(5000)) }]);
const r = P.readZip(z); ok('zip round trip (top folder, deflate)', r.length === 2 && r[1].data.toString() === 'hi'.repeat(5000));
const packs = P.create(path.join(tmp, 'games'));
const pk = packs.read(z); ok('pack in a top folder is found', pk.game.id === 'testgame' && !pk.problems.length, pk.problems.join('; '));
packs.install(pk); ok('install + list', !!packs.list().testgame);
const ex = packs.exportZip('testgame', path.join(tmp, 'share.zip')); ok('export re-reads', packs.read(ex).game.name === 'Test Game');
ok('remove', packs.remove('testgame') && !packs.list().testgame);

const bad = (name, files, want) => { try { const p = packs.read((P.writeZip(path.join(tmp, name + '.zip'), files), path.join(tmp, name + '.zip'))); ok('refuses ' + name, p.problems.some(x => x.includes(want)), p.problems.join('; ')); }
  catch (e) { ok('refuses ' + name, e.message.includes(want), e.message); } };
bad('path-escape', [{ name: 'game.json', data: Buffer.from(JSON.stringify(good)) }, { name: '../evil.txt', data: Buffer.from('x') }], 'unsafe file path');
bad('exe-without-saying', [{ name: 'game.json', data: Buffer.from(JSON.stringify(good)) }, { name: 'tool.exe', data: Buffer.from('MZ') }], 'file type not allowed');
bad('remote-url', [{ name: 'game.json', data: Buffer.from(JSON.stringify(Object.assign({}, good, { panel: { type: 'url', url: 'http://evil.example/' } }))) }], 'must be on this PC');
bad('bad-key', [{ name: 'game.json', data: Buffer.from(JSON.stringify(Object.assign({}, good, { panel: { type: 'buttons', buttons: [{ label: 'x', keys: 'MetaLeft' }] } }))) }], 'unknown key');
bad('no-game-json', [{ name: 'index.html', data: Buffer.from('x') }], 'no game.json');
bad('bad-id', [{ name: 'game.json', data: Buffer.from(JSON.stringify(Object.assign({}, good, { id: '../x' }))) }], 'id must be');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? fails + ' FAILED' : 'ALL PASS');
