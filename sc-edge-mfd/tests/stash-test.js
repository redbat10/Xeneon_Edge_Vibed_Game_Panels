// Checks for stash.js. node tests/stash-test.js
const fs = require('fs'), path = require('path'), os = require('os');
const st = require('../stash');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const tmp = path.join(process.env.TMPDIR || os.tmpdir(), 'stash-unit.json'); try { fs.unlinkSync(tmp); } catch { }
st.load(tmp);
ok(!st.act('addOrder', { station: 'Levski', ores: [], mins: 60 }).ok, 'order without ores refused');
ok(!st.act('addOrder', { station: '', ores: [{ name: 'Gold', scu: 5 }], mins: 60 }).ok, 'order without station refused');
ok(st.act('addOrder', { station: 'Levski', method: 'Dinyx Solventation', ores: [{ name: 'Gold', scu: 12.5, q: 560 }, { name: 'Quantainium', scu: 3, q: 900 }], mins: 90, cost: 4200 }).ok, 'order saved');
ok(st.act('addOrder', { station: 'MIC-L1', ores: [{ name: '<b>x</b>', scu: 1 }], mins: 1, method: 'evil' }).ok, 'odd input cleaned');
let s = st.summary({ refinery: [], trades: [] });
const lev = s.orders.find(o => o.station === 'Levski');
ok(lev && !lev.ready && lev.left >= 89, 'order running with time left');
ok(s.orders.find(o => o.station === 'MIC-L1').ores[0].name === 'bx/b' && !/[<>]/.test(s.orders.find(o => o.station === 'MIC-L1').ores[0].name) && s.orders.find(o => o.station === 'MIC-L1').method === '', 'markup stripped, unknown method dropped');
s = st.summary({ refinery: [{ k: 'refinery', x: 'Levski', t: new Date(Date.now() + 1000).toISOString() }], trades: [] });
ok(s.orders.find(o => o.station === 'Levski').ready && s.orders.find(o => o.station === 'Levski').byGame, 'game notice marks it ready');
s = st.summary({ refinery: [{ k: 'refinery', x: 'Levski', t: '2020-01-01T00:00:00.000Z' }], trades: [] });
ok(!s.orders.find(o => o.station === 'Levski').ready, 'an older notice does not');
ok(st.act('collect', { id: lev.id }).ok && !st.act('collect', { id: lev.id }).ok, 'collect once');
s = st.summary({});
ok(s.totals.find(t => t.name === 'Gold').scu === 12.5 && s.stock.find(p => p.station === 'Levski').items.length === 2, 'collected ores in stock at Levski');
ok(st.act('addStock', { station: 'Orison', name: 'Gold', scu: 10, q: 400 }).ok, 'typed stock');
const sale = { k: 'sell', t: new Date(Date.now() + 5000).toISOString(), guid: 'g', what: 'Gold', scu: 15, auec: 99000, shop: 'S' };
s = st.summary({ trades: [sale, { ...sale, what: 'Scrap', t: sale.t.replace(/.$/, 'Z') }] });
ok(s.pending.length === 1 && s.pending[0].what === 'Gold', 'sale of an ore you hold waits for yes/no (others ignored)');
ok(st.act('sale', { key: s.pending[0].key, take: true, here: 'Levski' }).ok, 'take off stock');
s = st.summary({ trades: [sale] });
const g = s.totals.find(t => t.name === 'Gold');
ok(g.scu === 7.5 && !s.stock.find(p => p.station === 'Levski').items.some(i => i.name === 'Gold') && s.pending.length === 0, 'Levski gold used first, rest from Orison; not asked again');
const orisonGold = s.stock.find(p => p.station === 'Orison').items[0];
ok(st.act('setStock', { id: orisonGold.id, scu: 0 }).ok && !st.summary({}).totals.find(t => t.name === 'Gold'), 'SCU 0 removes it');
ok(st.act('wanted', { name: 'Taranite', on: true }).ok && st.summary({}).wanted[0] === 'Taranite', 'wanted mineral');
ok(!st.act('nope', {}).ok && !st.act('setStock', { id: '__proto__', scu: 1 }).ok && ({}).scu === undefined, 'bad actions refused');
ok(JSON.parse(fs.readFileSync(tmp, 'utf8')).orders.length === 2, 'saved to disk');
console.log(fails ? fails + ' FAILED' : 'all passed'); if (fails) process.exitCode = 1;

// review fixes
const st2 = require('../stash'); let f2 = 0; const ok2 = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) f2++; };
const t2 = tmp + '2'; try { fs.unlinkSync(t2); } catch { } st2.load(t2);
st2.act('addStock', { station: 'Levski', name: 'Gold', scu: 10, q: 50 });
const sl = { k: 'sell', t: new Date(Date.now() + 9000).toISOString(), guid: 'g2', what: 'Gold', scu: 3, auec: 1, shop: 'S' };
const pk = st2.summary({ trades: [sl] }).pending[0].key;
ok2(st2.act('sale', { key: pk, take: true }).ok && !st2.act('sale', { key: pk, take: true }).ok && st2.summary({}).totals[0].scu === 7, 'a double tap takes a sale once');
ok2(!st2.act('addStock', { station: '__proto__', name: 'Gold', scu: 1 }).ok && !st2.act('addStock', { station: 'X', name: '__proto__', scu: 1 }).ok, '__proto__ names refused');
const gid = st2.summary({}).stock[0].items[0].id;
ok2(!st2.act('setStock', { id: gid, scu: 5, q: 'bad' }).ok && st2.summary({}).stock[0].items[0].q === 50, 'bad quality refused, old kept');
st2.act('addOrder', { station: 'Levski', ores: [{ name: 'Tin', scu: 1 }], mins: 600 }); st2.act('addOrder', { station: 'Levski', ores: [{ name: 'Tin', scu: 2 }], mins: 900 });
const os2 = st2.summary({ refinery: [{ k: 'refinery', x: 'Levski', t: new Date(Date.now() + 1000).toISOString() }] }).orders.filter(o => o.state === 'running');
ok2(os2.filter(o => o.ready).length === 1 && os2.find(o => o.ready).mins === 600, 'one notice readies one order (the one due first)');
fs.writeFileSync(t2, '{broken'); st2.load(t2, () => { });
ok2(!fs.existsSync(t2) && fs.readdirSync(path.dirname(t2)).some(n => n.startsWith(path.basename(t2) + '.damaged-')), 'damaged file kept aside, not overwritten');
console.log(f2 ? f2 + ' FAILED (review fixes)' : 'review fixes passed'); if (f2) process.exitCode = 1;

// crafting
{
const st3 = require('../stash'); let f3 = 0; const ok3 = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) f3++; };
const t3 = tmp + '3'; try { fs.unlinkSync(t3); } catch { } st3.load(t3);
const mining = require('../mining');
let recs; try { recs = mining.recipes(require('../cache/bp-check.json')); } catch { recs = null; }
if (!recs) console.log('skip crafting checks (cache/bp-check.json missing)');
else {
  st3.setRecipes(() => recs);
  // Antium Arms: Tungsten 0.06, Aslarite 0.02, Stileron 0.06 (SCU)
  st3.act('addStock', { station: 'Levski', name: 'Tungsten', scu: 0.1, q: 300 });
  st3.act('addStock', { station: 'Orison', name: 'Tungsten', scu: 0.1, q: 900 });
  st3.act('addStock', { station: 'Levski', name: 'Aslarite', scu: 0.05, q: 500 });
  const gl = { bpList: [{ n: 'Antium Arms', t: '2026-12-01T00:00:00.000Z' }, { n: 'Aztalan Legs', t: '2026-12-01T00:00:00.000Z' }, { n: 'R97 Shotgun Magazine', t: '2026-12-01T00:00:00.000Z' }] };
  let s = st3.summary(gl);
  ok3(s.bps.find(b => b.n === 'Antium Arms').can === 0 && !s.bps.find(b => b.n === 'R97 Shotgun Magazine').recipe, 'missing Stileron: cannot craft; unknown blueprint has no recipe');
  const r = st3.act('craft', { bp: 'Antium Arms', count: 1 });
  ok3(!r.ok && /Stileron needs 0.06/.test(r.message) && st3.summary(gl).totals.find(t => t.name === 'Tungsten').scu === 0.2, 'short: refused, says what is missing, nothing taken');
  st3.act('addStock', { station: 'Levski', name: 'Stileron', scu: 0.2, q: 100 });
  ok3(st3.summary(gl).bps.find(b => b.n === 'Antium Arms').can === 2, 'can craft 2 (Aslarite 0.05 / 0.02)');
  ok3(st3.act('craft', { bp: 'Antium Arms', count: 2 }).ok, 'craft 2');
  s = st3.summary(gl); const T = n => (s.totals.find(t => t.name === n) || { scu: 0 }).scu;
  ok3(T('Tungsten') === 0.08 && T('Aslarite') === 0.01 && T('Stileron') === 0.08, 'materials taken off (0.12 Tungsten, 0.04 Aslarite, 0.12 Stileron)');
  ok3(!s.stock.find(p => p.station === 'Orison') && s.stock.find(p => p.station === 'Levski').items.find(i => i.name === 'Tungsten').scu === 0.08, 'best quality used first (Orison Q900 used up, Levski Q300 partly)');
  ok3(st3.act('undoCraft', {}).ok && st3.summary(gl).totals.find(t => t.name === 'Tungsten').scu === 0.2, 'undo puts it all back');
  ok3(!st3.act('craft', { bp: 'Antium Arms', count: 99 }).ok && !st3.act('craft', { bp: 'Nope', count: 1 }).ok, 'bad count / unknown blueprint refused');
  // Aztalan Legs: pick 2 of Taranite 0.03 / Aslarite 0.02 / Lindinium 0.03
  st3.act('addStock', { station: 'Levski', name: 'Lindinium', scu: 0.03, q: 10 });
  const az = st3.summary(gl).bps.find(b => b.n === 'Aztalan Legs');
  ok3(az.parts[0].choose === 2 && az.parts[0].options.filter(o => o.picked).map(o => o.name).sort().join() === 'Aslarite,Lindinium' && az.can === 1, 'pick 2 of 3: defaults to what you have');
  ok3(!st3.act('craft', { bp: 'Aztalan Legs', count: 1, picks: { 0: [0, 1] } }).ok, 'picking Taranite you lack is refused');
  ok3(st3.act('craft', { bp: 'Aztalan Legs', count: 1, picks: { 0: [1, 2] } }).ok && !st3.summary(gl).totals.find(t => t.name === 'Lindinium'), 'craft with chosen picks');
  // gems in pieces: Omnisky III Cannon needs 7 Hadanite
  const om = recs['omnisky iii cannon']; const had = om.parts.flatMap(p => p.options).find(o => o.name === 'Hadanite');
  ok3(had && had.unit === 'pcs' && had.amt === 7, 'gems are counted in pieces (7 Hadanite)');
}
console.log(f3 ? f3 + ' FAILED (crafting)' : 'crafting passed'); if (f3) process.exitCode = 1;
}

// picking a quality for a material
{
const st4 = require('../stash'); let f4 = 0; const ok4 = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) f4++; };
let recs; try { recs = require('../mining').recipes(require('../cache/bp-check.json')); } catch { recs = null; }
if (recs) {
  const t4 = tmp + '4'; try { fs.unlinkSync(t4); } catch { } st4.load(t4); st4.setRecipes(() => recs);
  st4.act('addStock', { station: 'Levski', name: 'Tungsten', scu: 0.1, q: 300 });
  st4.act('addStock', { station: 'Levski', name: 'Tungsten', scu: 0.05, q: 300 });
  st4.act('addStock', { station: 'Orison', name: 'Tungsten', scu: 0.04, q: 900 });
  st4.act('addStock', { station: 'Levski', name: 'Aslarite', scu: 0.1, q: 500 });
  st4.act('addStock', { station: 'Levski', name: 'Stileron', scu: 0.2, q: 100 });
  const gl = { bpList: [{ n: 'Antium Arms', t: '2026-12-01T00:00:00.000Z' }] };
  const tung = st4.summary(gl).bps[0].parts.flatMap(p => p.options).find(o => o.name === 'Tungsten');
  ok4(tung.lots.length === 2 && tung.lots[0].q === 900 && tung.lots[1].amt === 0.15, 'drop-down lists qualities best first, same quality+station added up');
  const r = st4.act('craft', { bp: 'Antium Arms', count: 1, lots: { tungsten: '900|Orison' } });
  ok4(!r.ok && /from Q900 at Orison, you have 0.04/.test(r.message), 'chosen batch too small: refused, says which');
  ok4(st4.act('craft', { bp: 'Antium Arms', count: 1, lots: { tungsten: '300|Levski' } }).ok, 'craft with the Q300 batch');
  const left = st4.summary(gl).stock.flatMap(p => p.items).filter(i => i.name === 'Tungsten');
  ok4(left.find(i => i.q === 900).scu === 0.04 && left.filter(i => i.q === 300).reduce((n, i) => n + i.scu, 0) === 0.09, 'only Q300 used, the Q900 left alone');
  ok4(st4.act('craft', { bp: 'Antium Arms', count: 1, lots: { tungsten: 5, x: '__proto__' } }).ok, 'junk choice ignored (best quality first)');
}
console.log(f4 ? f4 + ' FAILED (quality pick)' : 'quality pick passed'); if (f4) process.exitCode = 1;
}

// stage-2 review fixes (made-up recipes, no cache needed)
{
const st6 = require('../stash'); let f6 = 0; const ok6 = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) f6++; };
const t6 = tmp + '6'; try { fs.unlinkSync(t6); } catch { } st6.load(t6);
const wait = ms => { const e = Date.now() + ms; while (Date.now() < e) { } };
// one refinery notice readies one order, also after that order is collected
st6.act('addOrder', { station: 'Levski', ores: [{ name: 'Tin', scu: 1 }], mins: 120 }); st6.act('addOrder', { station: 'Levski', ores: [{ name: 'Tin', scu: 2 }], mins: 1200 });
wait(5); const note = [{ k: 'refinery', x: 'Levski', t: new Date().toISOString() }]; wait(5);
const a = st6.summary({ refinery: note }).orders.find(o => o.mins === 120);
ok6(a.ready && st6.act('collect', { id: a.id }).ok && !st6.summary({ refinery: note }).orders.find(o => o.mins === 1200).ready, 'collected order keeps its notice: the next order is not readied early');
// a material used by two parts is counted once
const recs = Object.create(null);
recs['two golds'] = { n: 'Two Golds', parts: [{ name: 'A', choose: 1, options: [{ name: 'Gold', amt: 5, unit: 'SCU', minQ: 0 }] }, { name: 'B', choose: 1, options: [{ name: 'Gold', amt: 5, unit: 'SCU', minQ: 500 }] }] };
recs['big choose'] = { n: 'Big Choose', parts: [{ name: 'A', choose: 5, options: [{ name: 'Tin', amt: 1, unit: 'SCU', minQ: 0 }, { name: 'Iron', amt: 1, unit: 'SCU', minQ: 0 }] }] };
recs['gem'] = { n: 'Gem', parts: [{ name: 'A', choose: 1, options: [{ name: 'Hadanite', amt: 1, unit: 'SCU', minQ: 0 }] }] };
st6.setRecipes(() => recs);
st6.act('addStock', { station: 'Levski', name: 'Gold', scu: 6, q: 600 });
const gl6 = { bpList: [{ n: 'Two Golds', t: 'x' }, { n: 'constructor', t: 'x' }, { n: 'Big Choose', t: 'x' }] };
let s6 = st6.summary(gl6);
ok6(s6.bps[0].can === 0 && !st6.act('craft', { bp: 'Two Golds', count: 1 }).ok && st6.summary({}).totals.find(t => t.name === 'Gold').scu === 6, '6 SCU cannot fill two 5 SCU parts: refused, nothing taken');
st6.act('addStock', { station: 'Levski', name: 'Gold', scu: 4, q: 100 });
ok6(st6.summary(gl6).bps[0].can === 1 && st6.act('craft', { bp: 'Two Golds', count: 1 }).ok && !st6.summary({}).totals.find(t => t.name === 'Gold'), 'with 4 more: crafted once, all 10 SCU used');
ok6(s6.bps[1].recipe === false && !st6.act('craft', { bp: 'constructor', count: 1 }).ok, "a blueprint called 'constructor' has no recipe");
st6.act('addStock', { station: 'Levski', name: 'Tin', scu: 1 }); st6.act('addStock', { station: 'Levski', name: 'Iron', scu: 1 });
ok6(st6.act('craft', { bp: 'Big Choose', count: 1 }).ok, 'choose larger than the options: uses all of them');
// pieces and SCU are not mixed
st6.act('addStock', { station: 'Levski', name: 'Hadanite', scu: 7, unit: 'pcs' });
ok6(!st6.act('craft', { bp: 'Gem', count: 1 }).ok, 'pieces do not pay for SCU in a recipe');
const sl6 = { k: 'sell', t: new Date(Date.now() + 9000).toISOString(), guid: 'h', what: 'Hadanite', scu: 3, auec: 1, shop: 'S' };
ok6(st6.summary({ trades: [sl6] }).pending.length === 0, 'an SCU sale is not offered against pieces');
st6.act('addStock', { station: 'Levski', name: 'Hadanite', scu: 5 });
const pk6 = st6.summary({ trades: [sl6] }).pending[0].key; st6.act('sale', { key: pk6, take: true });
const hd = st6.summary({}).stock.flatMap(p => p.items).filter(i => i.name === 'Hadanite');
ok6(hd.find(i => i.unit === 'pcs').scu === 7 && hd.find(i => i.unit === 'SCU').scu === 2, 'a sale only takes SCU lines');
ok6(/Refresh/.test(st6.act('sale', { key: 'gone|x|1', take: true }).message), 'a sale the bridge no longer knows asks for a refresh');
// newest places first
for (let i = 0; i < 18; i++) { st6.act('addStock', { station: 'P' + i, name: 'Tin', scu: 1 }); wait(2); }
const stn = st6.summary({}).stations;
ok6(stn[0] === 'P17' && stn.length === 16 && !stn.includes('P0'), 'place list: newest first');
// a damaged list in the file is kept aside
fs.writeFileSync(t6, JSON.stringify({ v: 1, orders: {}, stock: [] })); st6.load(t6, () => { });
ok6(!fs.existsSync(t6) && st6.summary({}).orders.length === 0, 'orders that are not a list: file kept aside, page starts empty');
console.log(f6 ? f6 + ' FAILED (stage-2 fixes)' : 'stage-2 fixes passed'); if (f6) process.exitCode = 1;
}

// approved inventory scan: all lines or none
{
const st5 = require('../stash'); let f5 = 0; const ok5 = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) f5++; };
const t5 = tmp + '5'; try { fs.unlinkSync(t5); } catch { } st5.load(t5);
ok5(!st5.act('addMany', { station: 'Levski', items: [{ name: 'Gold', scu: 1 }, { name: 'Tin', scu: '' }] }).ok && !st5.summary({}).totals.length, 'one bad line: nothing added');
ok5(!st5.act('addMany', { station: '', items: [{ name: 'Gold', scu: 1 }] }).ok, 'needs a place');
ok5(st5.act('addMany', { station: 'Levski', items: [{ name: 'Gold', scu: 1.25, q: 540 }, { name: 'Hadanite', scu: 7, q: 310, unit: 'pcs' }] }).ok, 'two lines added');
const it = st5.summary({}).stock[0].items;
ok5(it.length === 2 && it.find(i => i.name === 'Hadanite').unit === 'pcs' && it.find(i => i.name === 'Gold').from === 'scan', 'gem in pieces, marked as scanned');
console.log(f5 ? f5 + ' FAILED (scan add)' : 'scan add passed'); if (f5) process.exitCode = 1;
}
