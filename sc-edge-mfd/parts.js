// What a ship is built from (Star Citizen Wiki, from the game files): the parts it is SOLD with, by name. The game doesn't tell apps
// which parts you fitted. Asked for once per ship, when the MFD's Power or Diagnostics page is open.  GPL-3.0-or-later, see LICENSE.
'use strict';
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, 'cache', 'parts'), URL_ = 'https://api.star-citizen.wiki/api/vehicles/', DAY = 864e5;
const TYPES = { PowerPlant: 'power', Cooler: 'cooler', Shield: 'shield', QuantumDrive: 'quantum', JumpDrive: 'jump', Radar: 'radar', LifeSupportGenerator: 'life', WeaponGun: 'gun', WeaponMining: 'mining', SalvageHead: 'salvage',
  TractorBeam: 'tractor', MissileLauncher: 'missile', EMP: 'emp', QuantumInterdictionGenerator: 'snare', GravityGenerator: 'gravity' };
const holds = new Map(), mem = new Map(), failed = new Map(), going = new Map();

// game model name without the number of this one ship: ARGO_MOLE_967307580957 -> ARGO_MOLE
const clean = s => { const n = String(s || '').replace(/_\d{5,}$/, ''); return /^[A-Za-z0-9]+_[A-Za-z0-9_]{1,60}$/.test(n) ? n : ''; };
function build(d) {
  const out = {}, walk = l => { for (const x of Array.isArray(l) ? l : []) {
    const it = x && x.equipped_item || {}, k = TYPES[it.type], n = String(it.name || '');
    if (k && n && !/PLACEHOLDER|UNINITIALIZED/i.test(n)) { const g = out[k] = out[k] || [], o = g.find(y => y.name === n); o ? o.n++ : g.push({ name: n.slice(0, 60), n: 1 }); }
    walk(x && (x.ports || x.children) || it.ports); } };
  walk(d && d.ports); return out;
}
function get(name) {
  const c = clean(name); if (!c) return Promise.resolve(null);
  if (mem.has(c)) return Promise.resolve(mem.get(c));
  if (!going.has(c)) going.set(c, fetchParts(c).finally(() => going.delete(c)));   // two pages asking at once share one download
  return going.get(c);
}
async function fetchParts(c) {
  const f = path.join(DIR, c.toLowerCase() + '.json'); let old = null;
  try { old = JSON.parse(fs.readFileSync(f, 'utf8')); if (Date.now() - old.at < 30 * DAY && old.cargo !== undefined) { holds.set(c, old.cargo); mem.set(c, old.parts); return old.parts; } } catch { }
  if (Date.now() - (failed.get(c) || 0) < 10 * 60e3) return old && old.parts;   // not known, or offline: not again for 10 minutes
  try {
    const d = (await require('./net').getJson(URL_ + encodeURIComponent(c), { max: 10e6, ms: 15000 })).data, parts = build(d); if (String(d.class_name).toLowerCase() !== c.toLowerCase() || !Object.keys(parts).length) throw new Error('another ship');
    const cargo = Number(d.cargo_capacity) >= 0 ? Math.round(Number(d.cargo_capacity)) : null; holds.set(c, cargo);
    fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ at: Date.now(), parts, cargo })); mem.set(c, parts); return parts;
  } catch { failed.set(c, Date.now()); return old && old.parts; }
}
// how much cargo a ship holds as sold, in SCU; null = not known
async function cargo(name) { const c = clean(name); if (!c) return null; await get(name); const n = holds.get(c); return n === undefined ? null : n; }
module.exports = { build, get, clean, cargo };
