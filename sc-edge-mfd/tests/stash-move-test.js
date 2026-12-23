// STASH > ORES > MOVE: whole lines, part of a line, several lines, refusals.  node tests/stash-move-test.js
const fs = require('fs'), path = require('path'), os = require('os'), dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'move-'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const st = require('../stash'), f = path.join(dir, 'stash.json');
st.load(f);
st.act('addStock', { station: 'Levski', name: 'Gold', scu: 5, q: 500 });
st.act('addStock', { station: 'Levski', name: 'Tin', scu: 2, q: 300 });
const all = () => st.summary({ refinery: [], trades: [] }).stock.flatMap(p => p.items.map(i => ({ ...i, at: p.station })));
const find = (n, at) => all().filter(i => i.name === n && i.at === at), sum = n => all().filter(i => i.name === n).reduce((a, i) => a + i.scu, 0);
let gold = find('Gold', 'Levski')[0], tin = find('Tin', 'Levski')[0];
ok(gold && tin, 'two lines at Levski');
let r = st.act('moveItems', { to: 'Orison', items: [{ id: gold.id, scu: 2 }] });
ok(r.ok && find('Gold', 'Levski')[0].scu === 3 && find('Gold', 'Orison')[0].scu === 2 && find('Gold', 'Orison')[0].q === 500, 'part of a line moves, the rest stays, quality kept');
ok(sum('Gold') === 5, 'nothing lost or made up');
r = st.act('moveItems', { to: 'Area18', items: [{ id: gold.id, scu: 3 }, { id: tin.id, scu: 2 }] });
ok(r.ok && !find('Gold', 'Levski').length && !find('Tin', 'Levski').length && sum('Gold') === 5 && sum('Tin') === 2, 'two whole lines move together');
const before = JSON.stringify(all());
for (const [b, m] of [[{ to: '', items: [{ id: tin.id, scu: 1 }] }, 'no place'], [{ to: 'X', items: [] }, 'nothing ticked'], [{ to: 'X', items: [{ id: tin.id, scu: 99 }] }, 'more than you have'],
  [{ to: 'X', items: [{ id: 'nope', scu: 1 }] }, 'unknown line'], [{ to: 'X', items: [{ id: tin.id, scu: 1 }, { id: tin.id, scu: 1 }] }, 'same line twice'], [{ to: 'Area18', items: [{ id: tin.id, scu: 1 }] }, 'already there']])
  { const q = st.act('moveItems', b); ok(!q.ok && q.message && JSON.stringify(all()) === before, 'refused, nothing changed: ' + m); }
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
