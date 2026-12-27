// Where is what: positions of planets, moons, stations and asteroid bases (Star Citizen Wiki, from the game files), and which are
// near you. Used only for the position the game copies with /showlocation. Downloaded once, and again with "Update data".
// GPL-3.0-or-later, see LICENSE.
'use strict';
const fs = require('fs'), path = require('path');
const FILE = path.join(__dirname, 'cache', 'places.json'), URL_ = 'https://api.star-citizen.wiki/api/locations/positions?filter%5Bsystem%5D=';
const SYSTEMS = ['stanton', 'pyro', 'nyx'];
// engine markers and spots without a name of their own
const JUNK = /UNINITIALIZED|PLACEHOLDER|jumppoint|Mission Location|Clinic$|^Contested Zone$|^Hangar \d|^Comm Array/i, VAGUE = /^(Asteroid Cluster|Asteroid Mining Base|Keeger Belt Cluster|Moraine Base)$/i;
const LEAST = { stanton: 300, pyro: 100, nyx: 100 };   // fewer than this = a broken answer: keep what we have
let data = null, busy = null, failedAt = 0;

function build(lists) {
  const out = [], all = lists.flat(), by = new Map(all.map(p => [p.uuid, p]));
  for (const p of all) {
    if (!p || ![p.x, p.y, p.z].every(Number.isFinite) || !p.name || JUNK.test(p.name) || p.type === 'Star') continue;
    const up = by.get(p.parent_uuid);
    // on the ground of a planet or moon: it turns, so the listed position is only right once a day. The planet itself is enough
    if (up && /^(Planet|Moon)$/.test(up.type) && /^(Outpost|LandingZone|PointOfInterest)/.test(p.type)) continue;
    out.push([String(p.name).slice(0, 60), p.system, /^(Planet|Moon)$/.test(p.type) ? 'body' : 'spot', Math.round(p.x), Math.round(p.y), Math.round(p.z)]);
  }
  return out;
}
// every place you can leave things, per system: { nyx: { main: [stations, cities], ground: { Hurston: [outposts] } } }  (STASH)
function stops(lists) {
  const out = Object.create(null), all = lists.flat().filter(Boolean), by = new Map(all.map(p => [p.uuid, p])), add = (l, n) => { if (!l.includes(n)) l.push(n); };
  for (const p of all) {
    const n = String(p.name || '').slice(0, 60), up = by.get(p.parent_uuid), t = String(p.type); if (!SYSTEMS.includes(p.system) || !n || JUNK.test(n)) continue;
    const s = out[p.system] = out[p.system] || { main: [], ground: Object.create(null) }, ground = up && /^(Planet|Moon)$/.test(up.type);
    if (/^Manmade/.test(t) || (t === 'LandingZone' && !p.hidden)) add(s.main, n);
    else if (/^Outpost/.test(t) && ground && !p.hidden) add(s.ground[up.name] = s.ground[up.name] || [], n);
    else if (/^Outpost/.test(t) && !ground && (!p.hidden || up && up.type === 'Star')) add(s.main, n);
  }
  for (const s of Object.values(out)) { s.main.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); for (const l of Object.values(s.ground)) l.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); }
  // the same name in two systems (Stanton Gateway in Pyro and in Nyx): say which
  const seen = Object.create(null); for (const [k, s] of Object.entries(out)) for (const n of s.main) (seen[n] = seen[n] || []).push(k);
  for (const [k, s] of Object.entries(out)) s.main = s.main.map(n => seen[n].length > 1 ? n + ' (' + k[0].toUpperCase() + k.slice(1) + ')' : n);
  return out;
}
// for PINS and the hauling order: { nyx: { bodies: [[name, x, y, z]], jumps: [[name, planet or '', x, y, z]], more: [...] } }
// jumps = places the star map finds and you can jump to; more = the rest that has a name. On a planet the numbers are the planet's own:
// they turn with it. microTech's list is half a turn off (checked against VerseTime's measured places; every other planet matches)
const HALF = new Set(['microTech']);
function map(lists) {
  const out = Object.create(null), all = lists.flat().filter(Boolean), by = new Map(all.map(p => [p.uuid, p]));
  for (const p of all) {
    if (!SYSTEMS.includes(p.system) || ![p.x, p.y, p.z].every(Number.isFinite)) continue; const n = String(p.name || '').slice(0, 60); if (!n || JUNK.test(n) || p.type === 'Star') continue;
    const s = out[p.system] = out[p.system] || { bodies: [], jumps: [], more: [] }, up = by.get(p.parent_uuid), r = Math.round;
    if (/^(Planet|Moon)$/.test(p.type)) { s.bodies.push([n, r(p.x), r(p.y), r(p.z)]); continue; }
    const ground = up && /^(Planet|Moon)$/.test(up.type) && /^(Outpost|LandingZone|PointOfInterest)/.test(p.type), k = ground && HALF.has(up.name) ? -1 : 1;
    (p.qt_valid && !p.hidden ? s.jumps : s.more).push(ground ? [n, up.name, r((p.x - up.x) * k), r((p.y - up.y) * k), r(p.z - up.z)] : [n, '', r(p.x), r(p.y), r(p.z)]);
  }
  return out;
}
async function list() { const d = load(); if (d && d.stops && d.map) return d.stops; if (Date.now() - failedAt < 10 * 60e3) return d && d.stops || null; try { await update(); } catch (e) { if (d && d.stops) return d.stops; throw e; } return data.stops; }   // an older download has no list yet
function load() { if (!data) try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { } return data; }
async function update() {
  if (busy) return busy;
  busy = (async () => {
    const lists = await Promise.all(SYSTEMS.map(async s => { const l = (await require('./net').getJson(URL_ + s, { max: 20e6 })).data; if (!Array.isArray(l) || l.length < LEAST[s] || l.length > 20000) throw new Error('the list for ' + s + ' looks incomplete'); return l; }));
    const places = build(lists); if (places.length < 300) throw new Error('places look incomplete (' + places.length + ')');
    fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify({ places, stops: stops(lists), map: map(lists) })); fs.renameSync(FILE + '.tmp', FILE);
    data = { places, stops: stops(lists), map: map(lists) }; return places.length;
  })();
  try { const n = await busy; failedAt = 0; return n; } catch (e) { failedAt = Date.now(); throw e; } finally { busy = null; }   // offline: not again for 10 minutes, unless you press Update data
}
// { here: { name, km } the nearest named place, near: names close enough to share its rocks }. system: 'stanton' | 'pyro' | 'nyx'
function nearest(pos, system) {
  const d = load(); if (!d || !system) return null;
  const l = d.places.filter(p => p[1] === system).map(p => ({ name: p[0], body: p[2] === 'body', m: Math.hypot(p[3] - pos.x, p[4] - pos.y, p[5] - pos.z) })).sort((a, b) => a.m - b.m);
  const named = l.find(p => !VAGUE.test(p.name));
  return { here: named ? { name: named.name, km: Math.round(named.m / 1000) } : null, near: [...new Set(l.filter(p => p.m < (p.body ? 1.2e7 : 4e7)).slice(0, 40).map(p => p.name))] };   // 12,000 km; 40,000 for the rest: Pyro stations lie up to 37,000 km from their Lagrange point
}
// what lies around a place you jumped to: Checkmate -> PYR2 L4
function around(name, system) { const d = load(), p = d && d.places.find(x => x[1] === system && x[0].toLowerCase() === String(name || '').toLowerCase()); return p ? nearest({ x: p[3], y: p[4], z: p[5] }, system).near : []; }
module.exports = { build, stops, map, list, load, update, nearest, around, set: d => { data = d; } };
