// gamelog/stash odds and ends: damaged or unreadable files, station names with digits.  node tests/late-log-test.js
const fs = require('fs'), path = require('path'), os = require('os'), dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'late-'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const st = require('../stash'), gl = require('../gamelog');
const f = path.join(dir, 'stash.json');
const line = { id: 'a', name: 'Gold', scu: 5, q: 500 };   // no station, no time: hand-edited
fs.writeFileSync(f, JSON.stringify({ v: 1, orders: [], stock: [line, null], sales: {}, wanted: [], crafts: [], since: '2020-01-01T00:00:00Z' }));
st.load(f); let s = null; try { s = st.summary({ refinery: [], trades: [] }); } catch (e) { console.log(e.message); }
ok(s && s.stock.length === 1 && s.stock[0].station === 'Unknown', 'an incomplete stock line does not break the page');
st.act('addOrder', { station: 'CRU-L1', ores: [{ name: 'Gold', scu: 5 }], mins: 600 });
st.act('addOrder', { station: 'CRU-L5', ores: [{ name: 'Gold', scu: 5 }], mins: 600 });
const t = new Date(Date.now() + 1000).toISOString();
s = st.summary({ refinery: [{ k: 'refinery', x: 'CRU-L5 Beautiful Glen Station', t }], trades: [] });
ok(s.orders.find(o => o.station === 'CRU-L5').ready && !s.orders.find(o => o.station === 'CRU-L1').ready, 'a notice for CRU-L5 readies CRU-L5, not CRU-L1');
fs.rmSync(f); fs.mkdirSync(f);   // something is there but it cannot be read
st.load(f); const r = st.act('addStock', { station: 'Levski', name: 'Gold', scu: 1 });
ok(!r.ok && fs.statSync(f).isDirectory(), 'an unreadable stash file is never saved over: ' + r.message);
const g = path.join(dir, 'gamelog.json'); fs.writeFileSync(g, JSON.stringify({ v: 2, events: 'oops' }));
gl.start({ file: g, history: false, log: () => { } });
ok(Array.isArray(gl._state().events) && fs.existsSync(g + '.damaged'), 'a damaged log file is kept aside and the page starts fresh');
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
