// Recipes with quotes in their name, and gems (pieces) surviving craft + undo.  node tests/stash-recipe-test.js
const fs = require('fs'), path = require('path'), os = require('os'), st = require('../stash');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const f = path.join(process.env.TMPDIR || os.tmpdir(), 'stash-recipe.json'); try { fs.unlinkSync(f); } catch { }
st.load(f);
st.setRecipes(() => ({ 'arclight "stormfall" pistol': { parts: [{ name: 'Frame', choose: 2, options: [{ name: 'Gold', amt: 0.5, minQ: 0, unit: 'SCU' }, { name: 'Hadanite', amt: 3, minQ: 0, unit: 'pcs' }] }] } }));
ok(st.act('addStockList', { station: 'Levski', items: [] }).ok === false, 'empty list refused');
const D = st._data();
D.stock.push({ id: 'a', station: 'Levski', name: 'Gold', scu: 0.5, q: 500, unit: 'SCU', t: '2026-01-01T00:00:00Z', from: 'typed' }, { id: 'b', station: 'Levski', name: 'Hadanite', scu: 3, q: 500, unit: 'pcs', t: '2026-01-01T00:00:00Z', from: 'typed' });
for (const n of ['Arclight "Stormfall" Pistol', 'Arclight Stormfall Pistol', 'Arclight \u201cStormfall\u201d Pistol']) ok(!/^No recipe/.test(st.craftPlan(n, 1, null, '', null).message || ''), 'recipe found as ' + n);
ok(/^No recipe/.test(st.craftPlan('constructor', 1, null, '', null).message), 'built-in object names are not recipes');
ok(st.act('craft', { bp: 'Arclight Stormfall Pistol', count: 1 }).ok && st._data().stock.length === 0, 'crafted, both materials used up');
ok(st.act('undoCraft', {}).ok && st._data().stock.find(s => s.name === 'Hadanite').unit === 'pcs' && st._data().stock.find(s => s.name === 'Gold').scu === 0.5, 'undo: gems come back as pieces');
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
