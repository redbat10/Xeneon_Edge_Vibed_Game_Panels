// Directions between places in Star Citizen: around planets instead of through them. Metres and degrees.
// Two ways to say where something is: system numbers (sun in the middle, what /showlocation gives) and a planet's own numbers, which turn
// with it: a cave keeps its own numbers for ever, its system numbers change by the second.
// Radius and length of day: measured by players (Murphy Exploration Group), collected in VerseTime (github.com/dydrmr/VerseTime, GPL-3.0).
// Nyx I: measured here (Dec 2026).   GPL-3.0-or-later, see LICENSE.
'use strict';
const BODIES = {   // name: [radius km, hours for one turn]
  __proto__: null, ArcCorp: [800, 3.11], Crusader: [7450.01, 5.1], Hurston: [1000, 2.48], microTech: [1000, 4.12], Aberdeen: [274, 2.6], Arial: [344.5, 5.51], Calliope: [240, 4.59], Cellin: [260, 4.45], Clio: [337.17, 3.25],
  Daymar: [295, 2.48], Euterpe: [213, 4.28], Ita: [325, 4.85], Lyria: [223, 6.43], Magda: [340.83, 1.94], Wala: [283, 6.32], Yela: [313, 1.82],
  'Pyro I': [411.7, 2.42], Monox: [529.5, 3.11], Bloom: [413.9, 5.03], 'Pyro IV': [321.4, 4.09], 'Pyro V': [7812.3, 5.1], Terminus: [285, 2.87], Ignis: [393.17, 3.44], Vatra: [365.81, 3.42], Adir: [431, 2.37], Fairo: [392.24, 5.08],
  Fuego: [465.67, 0], Vuur: [452.83, 5.16], 'Nyx I': [1000, 2.48] };
const D = 180 / Math.PI, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return mul(a, 1 / l); }, dist = (a, b) => len(sub(a, b)), clamp1 = v => Math.max(-1, Math.min(1, v)), angle = (a, b) => Math.acos(clamp1(dot(a, b) / ((len(a) * len(b)) || 1))), wrap = d => ((d % 360) + 540) % 360 - 180, turn360 = d => ((d % 360) + 360) % 360;
const spin = (p, deg) => { const c = Math.cos(deg / D), s = Math.sin(deg / D); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; };
// north and east where you stand (north = the planet's own axis; checked against the game's compass)
function ground(p) { const u = unit(p), e = unit([-u[1], u[0], 0]); return { up: u, east: e, north: [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]] }; }
const compass = (p, dir) => { const g = ground(p); return turn360(Math.atan2(dot(dir, g.east), dot(dir, g.north)) * D); };
const bearing = (a, b) => compass(a, sub(b, a));   // the way to set off, along the shortest way round
const along = (a, b, r) => angle(a, b) * (r || (len(a) + len(b)) / 2);   // distance over the ground
// a point `m` metres further on, going `deg` by compass, and `up` metres higher
function walk(p, deg, m, up) { const g = ground(p), r = len(p), a = m / r, d = add(mul(g.north, Math.cos(deg / D)), mul(g.east, Math.sin(deg / D))); return mul(unit(add(mul(g.up, Math.cos(a)), mul(d, Math.sin(a)))), r + (up || 0)); }
// how far you fly from a to b around a ball of radius r in the middle: { m, clear } clear = nothing in the way
function around(a, b, r) {
  const ra = len(a), rb = len(b), R = Math.min(r, ra, rb), d = sub(b, a), l = len(d), t = l ? Math.max(0, Math.min(1, -dot(a, d) / (l * l))) : 0;
  if (len(add(a, mul(d, t))) >= R * .9999) return { m: l, clear: true };
  const over = Math.max(0, angle(a, b) - Math.acos(clamp1(R / ra)) - Math.acos(clamp1(R / rb)));
  return { m: Math.sqrt(Math.max(0, ra * ra - R * R)) + Math.sqrt(Math.max(0, rb * rb - R * R)) + R * over, clear: false };
}
// what the star map shows for a point: up/down angle, left/right angle, distance from the sun
const starMap = p => { const r = len(p); return { v: Math.asin(clamp1(p[2] / (r || 1))) * D, h: Math.atan2(p[1], p[0]) * D, r }; };
// the game's CamDir (three angles) -> where you look, what is right of you, what is above you, in system directions
function view(cam) {
  const [x, y, z] = cam.map(v => v / D), cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  return { right: [cz * cy, sz * cy, -sy], fwd: [cz * sy * sx - sz * cx, sz * sy * sx + cz * cx, cy * sx], up: [cz * sy * cx + sz * sx, sz * sy * cx - cz * sx, cy * cx] };
}
// d (a direction) as you see it: how far to turn right (+) or left (-), and up (+) or down (-)
function seen(cam, d) { const v = view(cam), u = unit(d); return { side: Math.atan2(dot(u, v.right), dot(u, v.fwd)) * D, up: Math.asin(clamp1(dot(u, v.up))) * D }; }
module.exports = { BODIES, dot, sub, add, mul, len, unit, dist, angle, wrap, turn360, spin, compass, bearing, along, walk, around, starMap, view, seen };
