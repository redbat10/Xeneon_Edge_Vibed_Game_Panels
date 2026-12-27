// What the bridge keeps and drops from the game's frames, which page your seat opens, and new default buttons.  node tests/telemetry-test.js
const fs = require('fs'), path = require('path'), ROOT = path.join(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
// applyFrame itself, lifted out of bridge.js, with a clock we control
const src = fs.readFileSync(path.join(ROOT, 'bridge.js'), 'utf8'), code = src.slice(src.indexOf('const seenAt = {}'), src.indexOf('// ---------- gRPC over'));
const clock = { now: () => clock.t, t: 1e6 }, state = { events: [], vehicle: null, weapons: null, actor: null, turret: null, game: null, life: null };
const apply = new Function('state', 'SECTIONS', 'Date', 'let dirty, glStarted = false; const log = () => { }, around = () => [], guide = { forget() { } };\n' + code + '\nreturn applyFrame;')(state, ['vehicle', 'weapons', 'actor', 'turret', 'game'], clock);
const actor = tc => ({ state: { tracked_contract: tc } }), title = () => (state.actor.state.tracked_contract.details || {}).title;
apply({ actor: actor({ revision: 3, details: { title: 'Haul' } }), vehicle: { state: { name: 'MOLE' } } });
clock.t += 50; apply({ actor: actor({ revision: 3 }) }); ok(title() === 'Haul', 'contract details are kept while the revision stays the same');
ok(state.vehicle, 'one frame without the ship does not blink it away');
clock.t += 1500; apply({ actor: actor({ revision: 4 }) }); ok(title() === undefined, 'another revision never shows the old contract');
ok(state.vehicle === null, 'the ship is dropped after you stand up');
const ev = t => apply({ events: { events: [{ type: 'GAME_EVENT_TYPE_ACTOR_' + t }] } });
ev('DOWNED'); ok(state.life && state.life.is === 'DOWNED', 'downed is shown'); ev('DEAD'); ok(state.life.is === 'DEAD', 'dead is shown'); ev('RESPAWN'); ok(state.life === null, 'respawn clears it');

// where a quantum jump ended, and the ores that belong there
const { scMinePlace, scPlaceKey } = require('../flags'), jump = (s, name, left) => { clock.t += 50; apply({ vehicle: { state: { quantum_travel: { state: 'QUANTUM_TRAVEL_STATE_' + s, destination: name && { id: name, display_name: name }, remaining_distance_m: left } } } }); };
jump('ALIGNING', 'Levski'); ok(!state.arrived, 'lining up is not arriving'); jump('TRAVELING', 'Levski', 9e10); jump('TRAVELING', 'Levski', 1e6); jump('IDLE'); ok(state.arrived && state.arrived.name === 'Levski', 'a jump that ends is an arrival');
const L = (id, system, type, names) => ({ id, system, type, label: names[0], names }), PL = [L('glac', 'Nyx', 'belt', ['Glaciem Ring']), L('keeg', 'Nyx', 'belt', ['Keeger Belt']), L('p1', 'Pyro', 'planet', ['Pyro I']), L('p4', 'Pyro', 'planet', ['Pyro IV']),
  L('halo', 'Stanton', 'lagrange', ['Mining Base #365-YNZ', 'Stanton']), L('lagB', 'Stanton', 'lagrange', ['CRU L4', 'ARC L5']), L('yela', 'Stanton', 'moon', ['Yela'])];
const is = (hier, arrived, pick) => { const r = scMinePlace({ actor: { state: { location: { hierarchy: hier.map(n => ({ id: n, display_name: n })) } } }, arrived: arrived && { name: arrived, t: 5 } }, PL, pick); return r ? r.p.id + (r.auto ? '' : '*') : '-'; };
ok(is(['Nyx System'], 'Levski') === 'glac', 'Levski: Glaciem Ring'); ok(is(['Nyx System'], "People's Service Station Delta") === 'keeg', "People's Service Station: Keeger Belt"); ok(is(['Nyx System']) === '-', 'only the system known: no guess');
ok(is(['Stanton']) === '-', 'open space in Stanton is not a mining base'); ok(is(['Stanton', 'Crusader', 'Yela'], 'Levski') === 'yela', 'the game naming the place wins'); ok(is(['Stanton'], 'CRU-L4 Shallow Fields Station') === 'lagB', 'a Lagrange station'); ok(is(['Pyro System'], 'Pyro IV') === 'p4', 'Pyro IV is not Pyro I');
ok(is(['Stanton'], null, { id: 'glac' }) === '-', 'a pick from another system is not used'); ok(is(['Nyx System'], 'Levski', { id: 'keeg', at: 'Nyx System|5' }) === 'keeg*', 'your own pick wins here'); ok(is(['Nyx System'], 'Levski', { id: 'keeg', at: 'Nyx System|4' }) === 'glac', 'until you jump again');
const far = (hier, r, arrived) => { const x = scMinePlace({ actor: { state: { location: { hierarchy: [{ id: hier, display_name: hier }] } } }, pos: { r, t: 9 }, arrived: arrived && { name: arrived, t: 5 } }, [...PL, L('HPP_AaronHalo', 'Stanton', 'lagrange', ['Mining bases (50)'])]); return x ? x.p.id : '-'; };
ok(far('Nyx System', Math.hypot(-9641618500.000000, -11490709200.000000, -94462.58791)) === 'glac', '/showlocation at Levski (a real one): Glaciem Ring'); ok(far('Nyx System', 48e9) === 'keeg', '48 million km: Keeger Belt'); ok(far('Stanton', 20.3e9) === 'HPP_AaronHalo', 'Aaron Halo');
ok(far('Nyx System', 30e9, 'Levski') === '-', 'flown out of the belt: no ores'); ok(far('Nyx System', 48e9, 'Levski') === 'keeg', 'your position beats the last jump'); ok(far('Stanton', 12e9, 'CRU-L4 Shallow Fields Station') === 'lagB', 'not in a belt: the jump still counts');
{ const x = scMinePlace({ actor: { state: { location: { hierarchy: [{ id: 's', display_name: 'Stanton System' }] } } }, pos: { r: 19.1e9, t: 9, near: ['Yela', 'Crusader'] } }, PL); ok(x && x.p.id === 'yela', 'next to Yela: its rocks, not the Halo'); }
state.pos = { r: 1, t: 1 }; jump('TRAVELING', 'Orison', 9e10); ok(!state.pos, 'jumping away forgets the position'); ok(!state.arrived, 'leaving clears it'); jump('TRAVELING', 'Orison', 6e10); jump('IDLE'); ok(!state.arrived && state.dropped, 'pulled out half way is not an arrival, and it says so');
{ const pl = require('../places'), P0 = (name, type, x, y, up) => ({ uuid: name, name, type, system: 'nyx', parent_uuid: up, x, y, z: 0 });
  pl.set({ places: pl.build([[P0('Levski', 'Manmade', -9641578e3, -11490664e3), P0('Asteroid Cluster', 'Asteroid', -9641600e3, -11490700e3), P0('Moon X', 'Moon', 1e9, 0), P0('Hut', 'Outpost', 1e9, 3e5, 'Moon X'), P0('jumppointturrets', 'unknown', 0, 1)]]) });
  ok(pl.load().places.length === 3, 'map: no ground outposts, no engine markers'); const n = pl.nearest({ x: -9641618500.5, y: -11490709200.3, z: -94462.6 }, 'nyx'); ok(n.here.name === 'Levski' && n.here.km > 50 && n.here.km < 120 && n.near.includes('Levski'), 'nearest place: ' + n.here.name + ', ' + n.here.km + ' km'); }

const { scWantedPage } = require('../flags'), custom = require('../custom'), { PAGES } = require('../layout'), d = custom.sanitize({}, PAGES);
const at = (loco, role, op) => scWantedPage({ actor: { state: { locomotion: 'ACTOR_LOCOMOTION_STATE_' + loco, crew_role: role && 'ACTOR_CREW_ROLE_' + role, operator_mode: op && 'ACTOR_OPERATOR_MODE_' + op } } }, d.pages, d.auto);
for (const [a, want] of [[['SEATED', 'PILOT'], 'flight'], [['SEATED', 'PILOT', 'FLIGHT'], 'flight'], [['SEATED', 'PILOT', 'COMBAT'], 'combat'], [['SEATED', 'GUNNER'], 'gunner'], [['SEATED', 'GUNNER', 'COMBAT'], 'gunner'], [['SEATED', 'CREW', 'TURRET'], 'gunner'],
  [['SEATED', 'GUNNER', 'MINING'], 'mining'], [['SEATED', 'GUNNER', 'SALVAGE'], 'salvage'], [['SEATED', 'CREW'], 'flight'], [['ON_FOOT', 'PILOT'], 'foot'], [['SEATED'], 'flight']]) ok(at(...a) === want, a.join(' ') + ' opens ' + want);

// tabs: GUNNER takes the place of FLIGHT + COMBAT, never on top of them
const { scTabs } = require('../flags'), tabs = (loco, role, op, sort = true, pages = d.pages) => scTabs({ actor: { state: { locomotion: loco && 'ACTOR_LOCOMOTION_STATE_' + loco, crew_role: role && 'ACTOR_CREW_ROLE_' + role, operator_mode: op && 'ACTOR_OPERATOR_MODE_' + op } } }, pages, sort).map(p => p.id).join();
ok(tabs('ON_FOOT') === 'foot,flight,combat,mining,salvage,pins,haul,stash,ship', 'on foot: ON FOOT first, no GUNNER');
ok(tabs('SEATED', 'PILOT') === 'flight,combat,foot,mining,salvage,pins,haul,stash,ship', 'pilot: FLIGHT and COMBAT first, no GUNNER');
ok(tabs('SEATED', 'GUNNER') === 'gunner,foot,mining,salvage,pins,haul,stash,ship', 'gunner: GUNNER instead of FLIGHT and COMBAT');
ok(tabs('SEATED', 'GUNNER', '', false) === 'foot,gunner,mining,salvage,pins,haul,stash,ship', 'order switched off: same swap, usual order');
ok(tabs('SEATED', 'GUNNER', '', true, d.pages.map(p => p.id === 'gunner' ? { ...p, hidden: true } : p)).startsWith('flight,combat'), 'GUNNER hidden: FLIGHT and COMBAT stay');
{ const o = JSON.parse(JSON.stringify(d)); delete o.version; o.pages = o.pages.filter(p => p.id !== 'gunner'); o.auto.GUNNER = o.auto.TURRET = 'combat';
  const n = custom.sanitize(o, PAGES); ok(n.pages.map(p => p.id).join().includes('combat,gunner,mining') && n.auto.GUNNER === 'gunner' && n.version === 2, 'an older saved layout gets GUNNER');
  n.pages = n.pages.filter(p => p.id !== 'gunner'); const m = custom.sanitize(n, PAGES); ok(!m.pages.some(p => p.id === 'gunner') && m.auto.GUNNER === 'combat', 'deleting GUNNER is remembered, gunner seats open COMBAT again'); }

// landing gear, VTOL, transform: every value has "DEPLOYMENT" in its name, so only the end counts
{ const { scFlags } = require('../flags'), g = x => scFlags({ vehicle: { state: { flight: { state: { gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_' + x, vtol: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_' + x, transformation: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_' + x } } } } });
  ok(['DEPLOYED', 'DEPLOYING'].every(x => g(x).gear && g(x).vtol && g(x).transform) && ['RETRACTED', 'RETRACTING', 'UNSPECIFIED'].every(x => !g(x).gear && !g(x).vtol && !g(x).transform), 'gear, VTOL and transform follow up and down');
  const b = require('../parts').build({ ports: [{ equipped_item: { type: 'UtilityTurret', name: 'Manned Turret' }, ports: [{ equipped_item: { type: 'WeaponMining', name: 'Arbor MH2 Mining Laser' } }] }, { equipped_item: { type: 'Cooler', name: 'CoolCore' } }, { equipped_item: { type: 'Cooler', name: 'CoolCore' } }] });
  ok(b.mining[0].name === 'Arbor MH2 Mining Laser' && b.cooler[0].n === 2, 'ship parts: a laser inside a turret, two coolers'); }

{ const L = [{ uuid: 'n', name: 'Nyx', type: 'Star', system: 'nyx' }, { uuid: 'd', name: "People's Service Station Delta", type: 'Manmade', system: 'nyx', parent_uuid: 'n' }, { uuid: 'g', name: 'Stanton Gateway', type: 'Manmade', system: 'nyx' }, { uuid: 'c', name: 'PSS Delta Clinic', type: 'Outpost', system: 'nyx', parent_uuid: 'd', hidden: true },
    { uuid: 'g2', name: 'Stanton Gateway', type: 'Manmade', system: 'pyro' }, { uuid: 'm', name: 'Daymar', type: 'Moon', system: 'stanton' }, { uuid: 'o', name: 'Kudre Ore', type: 'Outpost', system: 'stanton', parent_uuid: 'm' }], s = require('../places').stops([L]);
  ok(s.nyx.main.join() === "People's Service Station Delta,Stanton Gateway (Nyx)" && s.pyro.main[0] === 'Stanton Gateway (Pyro)' && s.stanton.ground.Daymar[0] === 'Kudre Ore', 'stash places: per system, clinics out, same name told apart'); }

// names from the game or a download can't break the lists
{ const pl = require('../places'), L = [{ uuid: 'x', name: '__proto__', type: 'Planet', system: 'nyx' }, { uuid: 'y', name: 'Hut', type: 'Outpost', system: 'nyx', parent_uuid: 'x' }]; let r; try { r = pl.stops([L]); } catch { } ok(r && r.nyx && ({}).Hut === undefined, 'a place called __proto__ is just a name');
  ok(require('../parts').clean('My Cool Ship') === '' && !/parts'\)\.get\([^)]*v\.name/.test(fs.readFileSync(path.join(__dirname, '..', 'bridge.js'), 'utf8')), 'the name you gave your ship is never looked up online'); }

// a saved page: untouched old defaults get the new buttons, an edited one is left alone
const has = (c, id, a) => c.pages.find(p => p.id === id).tiles.some(t => t.a === a), T = 'v_enter_remote_turret_1';
const old = JSON.parse(JSON.stringify(d)), fl = old.pages.find(p => p.id === 'flight');
ok(has(d, 'flight', T) && has(d, 'mining', 'v_jettison_volatile_cargo'), 'the new buttons are on the default pages');
ok(d.pages.find(p => p.id === 'mining').tiles.find(t => t.a === 'v_jettison_volatile_cargo').confirm === true, 'jettison needs hold-to-confirm');
fl.tiles = fl.tiles.slice(0, 5); ok(!has(custom.sanitize(old, PAGES), 'flight', T), 'an edited page is not changed');
const offered = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'mock-actions.json'))).map(a => a.action_name));
const missing = ['flight', 'mining'].flatMap(id => d.pages.find(p => p.id === id).tiles).filter(t => t.a && /turret_|jettison|scan|transform|loading_area|limiter_|_mode$/.test(t.a) && !offered.has(t.a)).map(t => t.a);
ok(!missing.length, 'the game offers every new button' + (missing.length ? ': not ' + missing : ''));
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
