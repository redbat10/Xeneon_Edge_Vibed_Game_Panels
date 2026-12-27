// HAULING > best order: which stop first, so everything fits in your ship. Fewest system-to-system jumps, then least time in quantum.
// Only total SCU is counted, not box sizes.
// GPL-3.0-or-later, see LICENSE.
'use strict';
const G = require('./geo');
const words = s => String(s || '').toLowerCase().replace(/[‘’`]/g, "'").replace(/\((stanton|pyro|nyx)\)$/, '$1').replace(/[^a-z0-9]+/g, ' ').trim();
// a stop's name in the log -> where it is: { sys, body, p } or null when unknown
function finder(places) {
  const all = []; for (const [sys, m] of Object.entries(places && places.map || {})) { const c = Object.fromEntries(m.bodies.map(b => [b[0], [b[1], b[2], b[3]]]));
    for (const l of [m.jumps, m.more || []]) for (const j of l) all.push({ n: words(j[0]), sys, body: j[1], p: [j[2], j[3], j[4]], mid: j[1] ? c[j[1]] : [j[2], j[3], j[4]] });
    for (const b of m.bodies) all.push({ n: words(b[0]), sys, body: b[0], p: null, mid: c[b[0]] }); }
  return (name, near) => {
    let q = words(name); if (!q) return null; let want = '';
    const jp = /^(stanton|pyro|nyx) (\w+) jump point$/.exec(q); if (jp) { want = jp[1]; q = jp[2] + ' gateway'; }   // "Nyx - Pyro Jump Point" = Pyro Gateway in Nyx
    const sx = / (stanton|pyro|nyx)$/.exec(q); if (sx && !jp && !all.some(x => x.n === q)) { want = sx[1]; q = q.slice(0, sx.index); }
    const l = all.filter(x => !want || x.sys === want); let hit = l.filter(x => x.n === q);
    if (!hit.length) hit = l.filter(x => x.n.length > 3 && (` ${q} `.includes(` ${x.n} `) || q.length > 3 && ` ${x.n} `.includes(` ${q} `))).sort((a, b) => b.n.length - a.n.length).slice(0, 1);
    return hit.find(x => x.sys === near) || hit[0] || null;
  };
}
// a position from the game log -> the place: { name, sys, body, p, mid } or null. On a planet the numbers are the planet's own
const TIDY = n => !/^[a-z0-9_]+$/.test(n) || !n.includes('_'), D3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
let memo = new Map(), memoOf = null;   // the same few positions are asked again and again
function near(m, places) {
  if (memoOf !== places || memo.size > 2000) { memo = new Map(); memoOf = places; } const k = m.p.join(); if (!memo.has(k)) memo.set(k, near1(m, places)); return memo.get(k);
}
function near1(m, places) {
  const n = Math.hypot(...m.p), out = []; if (n < 1e5) return out;   // inside a station or a ship: no telling where
  for (const [sys, k] of Object.entries(places && places.map || {})) {
    const mid = Object.fromEntries(k.bodies.map(b => [b[0], [b[1], b[2], b[3]]]));
    for (const [l, main] of [[k.jumps, 1], [k.more || [], 0]]) for (const j of l) {
      if (!TIDY(j[0])) continue; const p = [j[2], j[3], j[4]], lim = main ? 25e3 : 2e3;
      if (n > 1e9) { const d = D3(p, m.p); if (!j[1] && d < (main ? 200e3 : 20e3)) out.push({ d, name: j[0], sys, body: '', p, mid: p }); }
      else if (j[1]) { const d = D3(p, m.p); if (d < lim) out.push({ d, name: j[0], sys, body: j[1], on: j[1], p, mid: mid[j[1]] }); }
      else if (main) for (const b in mid) { const r = [p[0] - mid[b][0], p[1] - mid[b][1], p[2] - mid[b][2]], R = Math.hypot(...r); if (R < 5e7) { const d = Math.hypot(R - n, r[2] - m.p[2]); if (d < 1500) out.push({ d, name: j[0], sys, body: '', on: b, p, mid: p }); } }   // a station: it goes round, its distance and height don't change
    }
  }
  return out.sort((a, b) => a.d - b.d);
}
// spots inside a station: the log gives them in the station's own numbers, which are the same every time but don't say which station.
// These are known from a contract's text; the panel adds the ones you tap in yourself (spots)
const INSIDE = [{ p: [351, -155.5, -433.75], name: 'Levski' }], inside = (p, spots) => Math.hypot(...p) > 20 && [...INSIDE, ...(spots || [])].find(s => D3(s.p, p) < 3);
function locate(m, places, hint = '', marks = {}, spots = []) {
  const named = new Set((String(hint).replace(/_/g, ' ').match(/(?<![a-z])(stanton|pyro|nyx)(?![a-z])/gi) || []).map(x => x.toLowerCase())), sys = named.size === 1 && !/interstellar/i.test(hint) ? [...named][0] : '', n = Math.hypot(...m.p), give = x => ({ name: x.name, sys: x.sys, body: x.body, p: x.p, mid: x.mid });
  const hosts = new Map(); for (const c of Object.values(marks)) for (const o of Object.values(c.o)) { const x = near(o, places)[0]; if (x && x.on && x.d < 1000) hosts.set(o.h, x.on); }   // which planet a log number means, learned from exact hits
  if (n > 1e9) { const x = near(m, places)[0]; return x ? give(x) : null; }
  if (n < 1e5) { const k = inside(m.p, spots), x = k && finder(places)(k.name, sys); return x ? { name: k.name, sys: x.sys, body: x.body, p: x.p, mid: x.mid } : null; }
  let on = []; for (const [y, k] of Object.entries(places && places.map || {})) for (const b of k.bodies) { const R = G.BODIES[b[0]]; if (R && Math.abs(R[0] * 1000 - n) < 30e3 && (!sys || y === sys)) on.push({ name: b[0], sys: y, body: b[0], p: m.p, mid: [b[1], b[2], b[3]] }); }
  const taken = new Set([...hosts].filter(([h]) => h !== m.h).map(([, b]) => b)); on = hosts.has(m.h) ? on.filter(b => b.name === hosts.get(m.h)) : on.filter(b => !taken.has(b.name));
  const x = near(m, places).find(y => y.d < 1000 || on.length === 1 && y.on === on[0].name); return x ? give(x) : on.length === 1 ? on[0] : null;
}
// the gates between the systems: { nyx: { stanton: [x, y, z] } } = where in Nyx you leave for Stanton
function gatesOf(places) {
  const out = {}, m = places && places.map || {}; for (const s in m) for (const j of [...m[s].jumps, ...(m[s].more || [])]) { const g = /^(\w+) gateway$/i.exec(j[0]), to = g && g[1].toLowerCase(); if (to && m[to] && to !== s && !j[1]) (out[s] = out[s] || {})[to] = out[s][to] || [j[2], j[3], j[4]]; }
  return out;
}
// one quantum jump: speeding up and slowing down, then cruising. The real speed depends on your drive; for the ORDER only the proportion counts
const hop = d => d > 100e3 ? { q: 20 + d / 2e8, m: d, n: 1 } : { q: 0, m: d, n: 0 };
// from one place to another: { x: system changes, q: seconds in quantum, m: metres, n: quantum jumps, via: ['stanton', ...] systems entered }
function leg(a, b, gates = {}) {
  if (!a || !b || a === b) return { x: 0, q: 0, m: 0, n: 0, via: [] };
  if (a.sys === b.sys) return { x: 0, via: [], ...hop(a.body && a.body === b.body ? (a.p && b.p ? G.along(a.p, b.p) : 0) : G.dist(a.mid, b.mid)) };
  let best = null; const G1 = (s, t) => (gates[s] || {})[t];
  for (const path of [[a.sys, b.sys], ...Object.keys(gates).filter(s => s !== a.sys && s !== b.sys).map(s => [a.sys, s, b.sys])]) {
    let at = a.mid, r = { x: 0, q: 0, m: 0, n: 0, via: [] }, ok = true;
    for (let i = 1; i < path.length; i++) { const out = G1(path[i - 1], path[i]), into = G1(path[i], path[i - 1]); if (!out || !into) { ok = false; break; } const h = hop(G.dist(at, out)); r.x++; r.q += h.q; r.m += h.m; r.n += h.n; r.via.push(path[i]); at = into; }
    if (!ok) continue; const h = hop(G.dist(at, b.mid)); r.q += h.q; r.m += h.m; r.n += h.n; if (!best || r.x < best.x || r.x === best.x && r.q < best.q) best = r;
  }
  return best || { x: 1, q: 300, m: 5e10, n: 2, via: [b.sys] };   // a gate that isn't in the list
}
// loads: [{ c, o, what, scu, from: name or '', to: name }], cap: free SCU in the hold when empty of these loads (null = not known: then space isn't looked at), here: name or ''
function plan({ loads, cap, here, near, places }) {   // near = the system you are in
  const gates = gatesOf(places), find = finder(places), at = new Map(), spot = (n, pl) => { const k = words(n); if (!at.has(k)) at.set(k, { name: n, pos: pl || find(n, near) }); return at.get(k); };
  let jobs = [], unknownScu = false, parts = 0; const C = cap === null || cap === undefined ? Infinity : Math.max(0, Number(cap) || 0), full = [];
  for (const l of loads) { const scu = Number(l.scu) || 0; if (!scu && !l.visit) unknownScu = true; const j = { ...l, scu, to: spot(l.to, l.toPlace), from: l.from ? spot(l.from, l.fromPlace) : null }; if (j.from === j.to) j.from = null;
    if (j.from && scu > C && (C < 1 || scu / C > 20 || parts + scu / C > 60)) full.push(j);   // no room at all, or more trips than make sense: said, not planned
    else if (j.from && scu > C) for (let n = (parts += Math.ceil(scu / C), scu); n > 0; n -= C) jobs.push({ ...j, scu: Math.min(C, n), part: true }); else jobs.push(j); }   // more than fits at once: several trips
  const lost = [...at.values()].filter(x => !x.pos).map(x => x.name), later = jobs.filter(j => !j.to.pos || j.from && !j.from.pos); jobs = jobs.filter(j => !later.includes(j));
  const start = here ? find(here, near) : null, N = jobs.length, aboard0 = jobs.reduce((s, j) => s + (j.from ? 0 : j.scu), 0) + later.reduce((s, j) => s + (j.from ? 0 : j.scu), 0);
  const legs = new Map(), legOf = (a, b) => { let m = legs.get(a); if (!m) legs.set(a, m = new Map()); let l = m.get(b); if (!l) m.set(b, l = leg(a, b, gates)); return l; };
  // a visit: first everything out that belongs here, then in what fits. When not all fits it matters which goes first: big, small, or what stays in this system
  const big = jobs.map((_, i) => i).sort((a, b) => jobs[b].scu - jobs[a].scu), small = big.slice().reverse(), stay = Object.create(null), stayIn = y => stay[y] = stay[y] || [...big.filter(i => jobs[i].to.pos.sys === y), ...big.filter(i => jobs[i].to.pos.sys !== y)];
  const fills = new Map(), fill = (free, c) => {   // the loads that together fill the hold best
    const k = free + '|' + c.join(); let r = fills.get(k); if (r) return r; let best = 0, most = -1;
    for (let m = 1; m < 1 << c.length; m++) { let t = 0; for (let i = 0; i < c.length; i++) if (m >> i & 1) t += jobs[c[i]].scu; if (t <= free && t > most) { most = t; best = m; } }
    r = c.filter((_, i) => best >> i & 1); if (fills.size > 5000) fills.clear(); fills.set(k, r); return r;
  };
  const tight = aboard0 + jobs.reduce((s, j) => s + (j.from ? j.scu : 0), 0) > C;   // everything fits at once: then it never matters
  const visit = (st, p, first) => {
    const s = { ...st, on: st.on.slice(), jumps: st.jumps, m: st.m, steps: st.steps }, out = [], inn = [];
    for (let i = 0; i < N; i++) if (s.on[i] === 1 && jobs[i].to === p) { s.on[i] = 2; s.load -= jobs[i].scu; out.push(i); }
    s.skip = false; for (const i of first) if (s.on[i] === 0 && jobs[i].from === p) { if (s.load + jobs[i].scu <= C) { s.on[i] = 1; s.load += jobs[i].scu; inn.push(i); } else s.skip = true; }
    if (!out.length && !inn.length) return null; const g = legOf(st.pos, p.pos); s.x += g.x; s.q += g.q; s.jumps += g.n; s.m += g.m; s.pos = p.pos; s.left = st.left - out.length * 2 - inn.length; s.steps = { prev: st.steps, p, out, inn, load: s.load, m: st.pos ? g.m : null, jump: g.n, via: g.via }; return s;
  };
  let beam = [{ on: jobs.map(j => j.from ? 0 : 1), load: aboard0, pos: start, x: 0, q: 0, jumps: 0, m: 0, steps: null, left: jobs.reduce((s, j) => s + (j.from ? 3 : 2), 0) }], best = null, stuck = false;
  const better = (a, b) => a.x - b.x || a.q - b.q || a.m - b.m;   // fewest changes of system, then least time in quantum
  for (let n = 0; n < 4 * N + 4 && beam.length; n++) {
    const next = new Map();
    for (const s of beam) {
      if (!s.left) { if (!best || better(s, best) < 0) best = s; continue; } if (best && better(s, best) >= 0) continue;
      const go = new Set(); for (let i = 0; i < N; i++) if (s.on[i] === 1) go.add(jobs[i].to); else if (s.on[i] === 0) go.add(jobs[i].from);
      const put = x => { if (!x) return; const k = x.on.join('') + '|' + x.steps.p.name, o = next.get(k); if (!o || better(x, o) < 0) next.set(k, x); };
      for (const p of go) { const x = visit(s, p, big); put(x); if (!x || !tight) continue; if (x.skip) { put(visit(s, p, small)); put(visit(s, p, stayIn(p.pos.sys))); const c = big.filter(i => s.on[i] === 0 && jobs[i].from === p); if (c.length <= 10) put(visit(s, p, fill(C - x.load + x.steps.inn.reduce((n, i) => n + jobs[i].scu, 0), c))); } if (x.steps.out.length && x.steps.inn.length) put(visit(s, p, [])); }   // or only drop off here, and come back for the rest
    }
    // keep the most promising: what it has cost so far, plus the least the rest can cost
    const rest = s => { const z = new Set(); for (let i = 0; i < N; i++) { if (s.on[i] < 2) z.add(jobs[i].to); if (s.on[i] === 0) z.add(jobs[i].from); } const sy = new Set([...z].map(p => p.pos.sys)); if (s.pos) sy.delete(s.pos.sys); return [s.x + sy.size, s.q + 20 * z.size]; };
    beam = [...next.values()].map(s => [rest(s), s]).sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1]).slice(0, N > 40 ? 150 : 600).map(x => x[1]);
  }
  if (!best && N) stuck = true;
  const steps = []; for (let s = best && best.steps; s; s = s.prev) steps.unshift(s);
  const item = i => ({ c: jobs[i].c, o: jobs[i].o, what: jobs[i].what, scu: jobs[i].scu, part: !!jobs[i].part }), been = new Set();
  return { ok: !stuck, steps: steps.map(s => { const again = been.has(s.p.name) && s.inn.length > 0; been.add(s.p.name); return { at: s.p.name, sys: s.p.pos.sys, body: s.p.pos.body, drop: s.out.map(item), load: s.inn.map(item), aboard: s.load, m: s.m === null ? null : Math.round(s.m), jump: s.jump > 0, via: s.via || [], again }; }),
    full: full.map(j => ({ c: j.c, o: j.o, what: j.what, scu: j.scu, to: j.to.name, from: j.from.name })), lost, later: later.map(j => ({ c: j.c, o: j.o, what: j.what, scu: j.scu, to: j.to.name, from: j.from ? j.from.name : '' })), jumps: best ? best.jumps : 0, systems: best ? best.x : 0, quantum: best ? Math.round(best.q) : 0, m: best ? Math.round(best.m) : 0, over: aboard0 > C ? aboard0 - C : 0, unknownScu, aboard0 };
}
// the same, without holding up the panel: many loads take a while (20: 0.3 s), so those are worked out in a second thread.
// The last answer is kept: the pages ask more often than anything changes
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads'); let lastKey = '', lastPlaces = null, lastAnswer = null, running = null;
function planSoon(o) {
  const key = JSON.stringify([o.loads, o.cap, o.here, o.near]); if (key === lastKey && lastPlaces === o.places) return lastAnswer;
  lastKey = key; lastPlaces = o.places; const forget = () => { if (lastKey === key) lastKey = ''; }, trips = o.loads.reduce((n, l) => n + (o.cap > 0 ? Math.max(1, Math.ceil((Number(l.scu) || 0) / o.cap)) : 1), 0);
  if (running) { running.terminate(); running = null; }   // that question is out of date
  const mine = lastAnswer = trips <= 8 ? Promise.resolve().then(() => plan(o)).catch(e => { forget(); throw e; }) : new Promise((done, fail) => {
    const w = running = new Worker(__filename, { workerData: { plan: o } }), t = setTimeout(() => { fail(new Error('the order took too long')); w.terminate(); setTimeout(forget, 60000).unref(); }, 15000);   // not again for a minute
    w.once('message', r => { done(r); w.terminate(); }); w.once('error', e => { forget(); fail(e); });
    w.once('exit', () => { clearTimeout(t); if (running === w) running = null; if (lastAnswer !== mine) done(null); else { forget(); fail(new Error('stopped')); } });   // null = replaced by a newer question. After an answer this does nothing
  });
  return mine;
}
if (!isMainThread && workerData && workerData.plan) parentPort.postMessage(plan(workerData.plan));
module.exports = { plan, planSoon, finder, leg, locate, gatesOf };
