// GUIDE: the way back to a pin. Names one place to jump to (search it in the star map), then bearing and distance from where you come out.
// Where you are: the game's own corner text (eye.js, only when you switched that on) or /showlocation (the UPDATE button).
// In a pilot seat near a planet it works like a car's GPS: between two readings the position is worked out from speed, heading and climb rate,
// and every reading corrects it. In space and on foot there is nothing to work it out from, so it reads about once a second.
// GPL-3.0-or-later, see LICENSE.
'use strict';
const G = require('./geo'), E = (s, p) => String(s || '').replace(p, '');
const EST = 300;   // seconds: this long a position may be worked out without a new reading
const FAR = 100e3;   // more than this to go: look for a jump that saves flying

// the places file -> bodies and jump targets of one system
const maps = new WeakMap(), NONE = { bodies: [], jumps: [] };   // made once per places file: this is asked several times a tick
function mapOf(places, sys) {
  const m = places && places.map && places.map[sys]; if (!m) return NONE; if (maps.has(m)) return maps.get(m);
  const out = { bodies: m.bodies.filter(b => G.BODIES[b[0]]).map(b => ({ name: b[0], c: [b[1], b[2], b[3]], r: G.BODIES[b[0]][0] * 1000, h: G.BODIES[b[0]][1] })), jumps: m.jumps.map(j => ({ name: j[0], body: j[1], p: [j[2], j[3], j[4]] })) }; maps.set(m, out); return out;
}
// a reading of the corner -> { sys, root, body, loc, cam }. The planet line is the one that lies as far from the planet's middle, at the same height, as you do
function place(r, places, sys) {
  let by = '';
  for (const s of sys ? [sys] : Object.keys(places && places.map || {})) for (const b of mapOf(places, s).bodies) {
    const d = G.sub(r.root, b.c), flat = Math.hypot(d[0], d[1]); if (G.len(d) > b.r * 20) continue;
    if (G.len(d) < b.r + 100e3) by = b.name;
    const loc = r.rows.find(p => Math.abs(p[2] - d[2]) < 5 && Math.abs(Math.hypot(p[0], p[1]) - flat) < 100 && G.len(p) > b.r * .9); if (loc) return { sys: s, root: r.root, body: b.name, loc, cam: r.cam };
  }
  return { sys: sys || '', root: r.root, body: '', loc: null, cam: r.cam, rough: !!by || !((places || {}).map || {})[sys], by };   // rough: near a planet that turns, and its own numbers weren't readable
}

class Guide {
  // now(): ms · state(): the panel's live state · places(): the places file · system(): the star system · eye(): a corner reading or null · why(): why not · reading(): switched on?
  constructor(o) { Object.assign(this, { log: () => { }, changed: () => { }, ...o }); this.pin = null; this.me = null; this.turns = new Map(); this.out = null; this.busy = false; this.gen = 0; this.reset(); }
  reset() { this.nextLook = 0; this.every = 5000; this.failSince = 0; this.odd = null; this.lastTick = 0; this.done = false; this.trail = []; this.key = ''; this.jump = null; this.jumpKey = ''; }
  start(pin) { if (!this.pin && this.me && this.now() - this.me.t > 10000) this.me = null;   // nobody watched where you went since
    this.pin = pin; this.reset(); this.tick(); }
  stop() { this.gen++; this.pin = null; this.out = null; this.reset(); this.changed(); }

  forget() { this.gen++; this.me = null; this.odd = null; this.trail = []; this.done = false; }   // you woke up somewhere else

  // ---- how far a planet has turned
  learn(me) { const b = me.body && mapOf(this.places(), me.sys).bodies.find(x => x.name === me.body); if (!b || !me.loc) return; const d = G.sub(me.root, b.c); this.turns.set(me.body, { a: (Math.atan2(d[1], d[0]) - Math.atan2(me.loc[1], me.loc[0])) * 180 / Math.PI, t: me.t }); }
  turn(b) { const x = this.turns.get(b.name); if (!x) return null; const dt = this.now() - x.t; return !b.h || dt < 2 * 3600e3 ? x.a + (b.h ? dt / (b.h * 3600e3) * 360 : 0) : null; }   // worked out for two hours at most: a small error in the day's length adds up
  // system numbers only (/showlocation): near a planet they mean little unless we know how far it has turned
  fromChat(root, sys) {
    const b = mapOf(this.places(), sys).bodies.find(x => G.dist(root, x.c) < x.r + 100e3), a = b && this.turn(b);
    return { sys, root, body: b && a !== null ? b.name : '', loc: b && a !== null ? G.spin(G.sub(root, b.c), -a) : null, cam: null, rough: !!b && a === null || !((this.places() || {}).map || {})[sys], by: b ? b.name : '' };
  }
  // where a pin is now, in system numbers
  rootOf(p) { if (!p.loc) return p.root; const b = mapOf(this.places(), p.sys).bodies.find(x => x.name === p.body), a = b && this.turn(b); return b && a !== null ? G.add(b.c, G.spin(p.loc, a)) : null; }

  // ---- where you are
  seat() {
    const s = this.state(), a = s.actor && s.actor.state || {}, v = s.vehicle && s.vehicle.state, i = v && v.flight && v.flight.instruments || null, seated = E(a.locomotion, 'ACTOR_LOCOMOTION_STATE_') === 'SEATED';
    const q = v && v.quantum_travel || {}; return { seated, i: seated && i && Number.isFinite(i.speed) && Number.isFinite(i.heading) ? i : null, jumping: /_TRAVELING$/.test(q.state || ''), left: q.remaining_distance_m, fast: seated ? Math.max(1500, (i && i.speed || 0) * 2) : 60 };
  }
  fresh() { const l = this.state().lastFrameAt; return !l || this.now() - l < 5000; }   // speed and heading are only worth something while they keep coming
  // a new position. One that is impossibly far from the last has to come twice: it may be a misread digit
  fix(me, src) {
    const t = this.now(), old = this.me, s = this.seat(); me.t = t; me.src = src;
    if (src === 'screen' && old && old.sys === me.sys && !s.jumping) {
      const same = old.body && old.body === me.body && old.loc && me.loc, off = same ? G.dist(old.loc, me.loc) : G.dist(old.root, me.root), most = 3000 + s.fast * (t - old.t) / 1000 + (same || !old.body && !me.body ? 0 : 5e6);
      if (off > most && !(this.odd && t - this.odd.t < 6000 && G.dist(this.odd.root, me.root) < 3000 + 1.5 * s.fast * (t - this.odd.t) / 1000 + 5000)) { this.odd = me; this.nextLook = t + 400; return false; }
      if (same && s.i && old.src !== 'chat') {   // how good was the working out? Look less often while it is, more often when it isn't
        const went = Math.max(200, s.i.speed * (t - (this.fixAt || t)) / 1000); this.every = off < went * .03 || off < 60 ? Math.min(20000, this.every * 1.5) : Math.max(2000, this.every / 2); this.off = off;
      }
    }
    this.odd = null; this.me = me; this.fixAt = t; this.learn(me); this.trail.push({ t, root: me.root, loc: me.loc, body: me.body }); if (this.trail.length > 12) this.trail.shift(); return true;
  }
  async look() {
    if (this.busy) return; this.busy = true;
    try {
      const pin = this.pin, gen = this.gen, r = await this.look_(); if (pin !== this.pin || gen !== this.gen) return;   // you woke up elsewhere meanwhile
      const t = this.now(); if (r) { this.failSince = 0; if (this.fix(r, 'screen')) this.nextLook = t + (this.done ? 10000 : this.pace()); } else { if (!this.failSince) this.failSince = t; this.nextLook = t + (this.why() === 'front' ? 1500 : 1000); }
    } finally { this.busy = false; }
  }
  async look_() { const r = await this.eye(); return r && place(r, this.places(), this.system()); }
  pace() { const m = this.me, s = this.seat(); if (m && m.loc && s.i) { const d = this.out && this.out.dist; return d < 1500 ? Math.min(3000, this.every) : this.every; } return 1000; }

  tick() {
    const p = this.pin; if (!p) return; const t = this.now(), s = this.seat(), m = this.me, dt = this.lastTick ? Math.min(2, (t - this.lastTick) / 1000) : 0; this.lastTick = t;
    if (m && m.est && t - m.t > 5000) m.stale = true;   // speed and heading were gone for a while: only a new reading counts
    if (s.jumping) { this.wasJump = t; if (m) { m.stale = true; } }   // on the way: old numbers mean nothing
    else if (m && m.loc && s.i && !m.stale && this.fresh() && t - this.fixAt < EST * 1000) {   // dead reckoning
      const vs = Number.isFinite(s.i.vertical_speed_indicator) ? s.i.vertical_speed_indicator : 0, flat = Math.sqrt(Math.max(0, s.i.speed ** 2 - vs ** 2)); if (flat < 5e4 && dt) { m.loc = G.walk(m.loc, s.i.heading, flat * dt, vs * dt); m.t = t; m.est = true; const b = mapOf(this.places(), m.sys).bodies.find(x => x.name === m.body), a = b && this.turn(b); if (b && a !== null) m.root = G.add(b.c, G.spin(m.loc, a)); }
    }
    if (this.reading() && !s.jumping && t >= this.nextLook && !this.busy) this.look();
    this.show(s);
  }

  // ---- the answer
  // the best place to jump to for a pin: the shortest REAL way from it, around planets; and the next best
  best(p, places) {
    const M = mapOf(places, p.sys), b = M.bodies.find(x => x.name === p.body), list = [], seen = new Set();
    const put = (name, w, brg) => { if (Number.isFinite(w.m)) list.push({ name, m: w.m, clear: w.clear, brg }); };
    if (p.loc && b) {
      const a = this.turn(b);
      for (const j of M.jumps) if (j.body === b.name) { const ang = G.angle(j.p, p.loc); put(j.name, { m: ang * b.r, clear: ang < Math.PI / 4 }, G.bearing(j.p, p.loc)); }
      if (a !== null) for (const j of M.jumps) if (!j.body && G.dist(j.p, b.c) < b.r * 6) put(j.name, G.around(G.spin(G.sub(j.p, b.c), -a), p.loc, b.r));
      if (!list.length) list.push({ name: b.name, m: null, clear: null });   // nothing on this planet can be jumped to: the planet itself, and on from there
    } else {
      const near = M.bodies.filter(x => G.dist(x.c, p.root) < x.r * 30);
      for (const j of M.jumps) { if (j.body) continue; let w = { m: G.dist(j.p, p.root), clear: true }; for (const x of near) { const y = G.around(G.sub(j.p, x.c), G.sub(p.root, x.c), x.r); if (y.m > w.m) w = y; } put(j.name, w); }
      for (const x of M.bodies) put(x.name, { m: Math.max(0, G.dist(x.c, p.root) - x.r), clear: true });
    }
    return list.sort((x, y) => x.m - y.m).filter(x => !seen.has(x.name) && seen.add(x.name)).slice(0, 2);
  }
  // a pin far from everything (a rock in a belt): the jump whose line passes closest to it, and how much of the jump is left at that point
  passing(p, from, places) {
    const M = mapOf(places, p.sys), to = M.jumps.filter(j => !j.body).concat(M.bodies.map(b => ({ name: b.name, p: b.c }))); let best = null;
    for (const a of from) for (const j of to) {
      const d = G.sub(j.p, a.p), l = G.len(d); if (l < 1e6) continue; const k = G.dot(G.sub(p.root, a.p), d) / (l * l); if (k <= .02 || k >= .98) continue;
      const miss = G.dist(G.add(a.p, G.mul(d, k)), p.root); if (best && miss >= best.miss) continue;
      if (M.bodies.some(b => { const q = Math.max(0, Math.min(1, G.dot(G.sub(b.c, a.p), d) / (l * l))); return j.name !== b.name && G.dist(G.add(a.p, G.mul(d, q)), b.c) < b.r * 1.05 && G.dist(a.p, b.c) > b.r * 1.2; })) continue;   // the game goes around that planet: another line
      best = { from: a.name, to: j.name, miss, left: l * (1 - k) };
    }
    return best;
  }
  show(s) {
    const p = this.pin, m = this.me, t = this.now(), o = { id: p.id, name: p.name, type: p.type, reading: this.reading(), map: null }, age = m ? (t - (this.fixAt || 0)) / 1000 : null, places = this.places();
    const sys = this.system(), known = m && !m.stale && age < (m.est ? EST : 600) && !(m.est && !this.fresh() && t - m.t > 5000), here = known && (!p.sys || m.sys === p.sys); o.age = known ? Math.round(age) : null; o.src = known ? m.src : ''; o.est = !!(known && m.est);
    if (!p.loc) { const x = G.starMap(p.root); o.map = [x.v, x.h, x.r].map(v => Math.round(v * 100) / 100); }
    if (sys && p.sys && sys !== p.sys) { o.mode = 'system'; o.to = p.sys; }
    else {
      const ground = !!p.loc, same = here && ground && m.body === p.body && m.loc;
      const tgt = this.rootOf(p), b = ground && mapOf(places, p.sys).bodies.find(x => x.name === p.body);
      if (same) {
        o.mode = 'ground'; o.dist = G.along(m.loc, p.loc, b ? b.r : 0); o.high = Math.round(G.len(p.loc) - G.len(m.loc)); o.brg = o.dist > 3 ? G.bearing(m.loc, p.loc) : null;
        const h = s.i ? s.i.heading : m.cam && b ? G.compass(G.sub(m.root, b.c), G.view(m.cam).fwd) : null; if (h !== null && o.brg !== null) { o.head = Math.round(h); o.side = Math.round(G.wrap(o.brg - h)); } o.speed = s.i ? s.i.speed : 0;
      } else if (here && tgt) {
        o.mode = 'space'; const d = G.sub(tgt, m.root), near = mapOf(places, p.sys).bodies.find(x => G.dist(x.c, m.root) < x.r * 20), w = near ? G.around(G.sub(m.root, near.c), G.sub(tgt, near.c), near.r) : { m: G.len(d), clear: true };
        o.dist = w.m; o.blocked = !w.clear ? near.name : ''; if (m.cam && !s.jumping) { const x = G.seen(m.cam, d); o.side = Math.round(x.side); o.up = Math.round(x.up); } o.speed = s.i ? s.i.speed : 0;
        const a = this.trail[this.trail.length - 1], z = this.trail.length > 1 && this.trail.slice(0, -1).reverse().find(q => a.t - q.t > 1500 && a.t - q.t < 60000); if (z && !ground) { const was = G.dist(z.root, tgt), is = G.dist(a.root, tgt); if (Math.abs(was - is) > 50) o.closing = Math.round((was - is) / ((a.t - z.t) / 1000)); }
      } else o.mode = 'where';
      if (o.dist !== undefined && !p.rough && age < 60 && o.dist < (s.seated ? 150 : 25) + (o.mode === 'space' ? 150 : 0) && Math.abs(o.high || 0) < 500) { o.arrived = true; if (!this.done) { this.done = true; this.log('guide: arrived'); } } else if (this.done && (o.dist > 500 || o.dist === undefined)) { this.done = false; this.nextLook = 0; }
      // a jump, when it saves flying. Worked out again only when something changed: it looks at hundreds of places
      if (!(o.dist < FAR) && places) {
        const k = [p.id, here ? Math.round(o.dist / 50e3) : 'x', here && m.body, this.turns.has(p.body), Math.floor(t / 60000)].join(); if (k !== this.jumpKey) { this.jumpKey = k; const l = this.best(p, places); this.jump = { l, pass: null };
          if (!ground && l[0] && l[0].m > 5e6) this.jump.pass = this.passing(p, here && !m.body ? [{ name: '', p: m.root }] : mapOf(places, p.sys).jumps.filter(j => !j.body && !/^Cluster|Asteroid|\d{3}$/i.test(j.name)).slice(0, 60), places); }
        const l = this.jump.l, first = l[0]; if (first && !(first.m !== null && first.m > (o.dist === undefined ? Infinity : o.dist * .6))) { o.jump = l.map(x => ({ name: x.name, dist: x.m, clear: x.clear, brg: x.brg === undefined ? null : Math.round(x.brg) })); }
        const w = this.jump.pass; if (w && w.miss < Math.min(first.m, o.dist === undefined ? Infinity : o.dist) * .5) o.pass = w;
      }
    }
    if (s.jumping) { o.jumping = true; if (this.jump && this.jump.pass && s.left > 0) o.toGo = s.left - this.jump.pass.left; }
    o.eta = o.dist > 0 && o.speed > 5 && Math.abs(o.side || 0) < 60 ? Math.round(o.dist / o.speed) : null;
    if (o.reading && this.failSince && t - this.failSince > 8000 && !s.jumping) o.trouble = this.why();
    if (p.rough) o.rough = true;
    for (const k of ['dist', 'brg']) if (o[k] !== undefined && o[k] !== null) o[k] = Math.round(o[k]); if (o.jump) for (const x of o.jump) if (x.dist !== null) x.dist = Math.round(x.dist); if (o.pass) o.pass = { ...o.pass, miss: Math.round(o.pass.miss), left: Math.round(o.pass.left) }; if (o.toGo !== undefined) o.toGo = Math.round(o.toGo); delete o.speed;
    const k = JSON.stringify({ ...o, age: o.age === null ? null : Math.floor(o.age / 5) }); this.out = o; if (k !== this.key) { this.key = k; this.changed(); }
  }
}
module.exports = { Guide, place, mapOf };
