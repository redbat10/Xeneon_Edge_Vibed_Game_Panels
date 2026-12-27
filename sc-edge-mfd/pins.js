// PINS: places you want to find again (a ship you left, a rock you couldn't break, a cave). Kept in cache/pins.json on this PC only.
// A pin belongs to the game server (shard) you made it on: what you left there is only there. 30 minutes after you leave that server its
// pins are wiped, so a crash or a quick restart keeps them. A pin you mark KEEP is never wiped.   GPL-3.0-or-later, see LICENSE.
'use strict';
const fs = require('fs'), path = require('path');
const GRACE = 30 * 60e3, MAX = 200, TYPES = ['pin', 'ship', 'vehicle', 'rock', 'cave'];
let FILE = path.join(__dirname, 'cache', 'pins.json'), P = { v: 1, n: 0, pins: [], seen: Object.create(null) }, shard = '', savedAt = 0, gone = null, broken = false, blocked = false;   // blocked: the file is there but can't be read right now, so it isn't replaced either
const clean = (s, n) => String(s === undefined || s === null ? '' : s).replace(/[<>"'`&\u0000-\u001f]/g, '').trim().slice(0, n);
const vec = a => Array.isArray(a) && a.length === 3 && a.every(v => Number.isFinite(v) && Math.abs(v) < 1e13) ? a.map(v => Math.round(v * 100) / 100) : null;
function load(file) {
  if (file) FILE = file; P = { v: 1, n: 0, pins: [], seen: Object.create(null) }; shard = ''; gone = null; blocked = false;
  let t; try { t = fs.readFileSync(FILE, 'utf8'); } catch (e) { blocked = e.code !== 'ENOENT'; return; }
  try {
    const j = JSON.parse(t); if (!j || !Array.isArray(j.pins)) throw new Error('no pins'); P.n = Math.max(0, Math.floor(Number(j.n)) || 0);
    for (const x of j.pins.slice(0, MAX)) { const root = x && vec(x.root); if (!root) continue; const loc = vec(x.loc);
      P.pins.push({ id: clean(x.id, 20), name: clean(x.name, 40) || 'PIN', auto: !!x.auto, type: TYPES.includes(x.type) ? x.type : 'pin', note: clean(x.note, 80), keep: !!x.keep, t: Number(x.t) || 0, shard: clean(x.shard, 60), sys: clean(x.sys, 12), root, body: loc ? clean(x.body, 30) : '', loc, near: clean(x.near, 80), rough: !!x.rough }); }
    for (const [k, v] of Object.entries(j.seen || {}).slice(0, 50)) if (Number.isFinite(v)) P.seen[clean(k, 60)] = v;
  } catch { try { fs.copyFileSync(FILE, FILE + '.damaged'); } catch { } }   // a copy is kept
}
function save() { savedAt = Date.now(); if (blocked) { broken = true; return; } try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(P)); fs.renameSync(FILE + '.tmp', FILE); broken = false; } catch { broken = true; } }
// the server you're on right now ('' = the game runs but hasn't said yet, null = not in the game). Returns true when the list changed
function tick(now, on) {
  if (blocked) { load(); if (blocked) return false; }
  if (on === '') { const had = shard; shard = ''; if (P.pins.some(p => !p.shard)) P.seen[''] = now; if (P.pins.length && Date.now() - savedAt > 60000) save(); return had !== ''; }   // which server isn't known: that is no proof that you left one, nothing is wiped
  const was = P.pins.length, old = shard; if (on) { if (on !== shard) { for (const p of P.pins) if (!p.shard) p.shard = on; delete P.seen['']; } shard = on; } else if (on === null) shard = '';
  if (on !== null) P.seen[on] = now;
  P.pins = P.pins.filter(p => p.keep || now - (P.seen[p.shard] || p.t) <= GRACE);
  for (const k of Object.keys(P.seen)) if (now - P.seen[k] > GRACE) delete P.seen[k];
  const changed = P.pins.length !== was || shard !== old; if (changed || P.pins.length && Date.now() - savedAt > 60000) save(); return changed;
}
// the game is closed: its log says which server you were on last, and when. Exact also when the panel itself wasn't running then
function left(on, t, now) { if (t > (P.seen[on] || 0) && t <= now && P.pins.some(p => p.shard === on)) P.seen[on] = t; }
const find = id => P.pins.find(p => p.id === id);
function add(x) {
  if (blocked) return { ok: false, message: 'The pins file can not be read right now: try again' };
  const root = vec(x.root), loc = vec(x.loc); if (!root) return { ok: false, message: 'No position to save' }; if (P.pins.length >= MAX) return { ok: false, message: 'There are ' + MAX + ' pins already: delete some first' };
  const n = ++P.n, p = { id: 'p' + n + '-' + (x.now || Date.now()).toString(36), name: 'PIN ' + n, auto: true, type: 'pin', note: '', keep: false, t: x.now || Date.now(), shard, sys: clean(x.sys, 12), root, body: loc ? clean(x.body, 30) : '', loc, near: clean(x.near, 80), rough: !!x.rough };
  P.pins.unshift(p); save(); return broken ? { ok: false, message: 'Could not write the pins file' } : { ok: true, id: p.id };
}
function act(op, j) {
  if (op === 'undelete') { if (!gone) return { ok: false, message: 'Nothing to bring back' }; if (P.pins.length >= MAX) return { ok: false, message: 'There are ' + MAX + ' pins already: delete some first' }; P.pins.unshift(gone); gone = null; save(); return { ok: true }; }
  const p = find(j.id); if (!p) return { ok: false, message: 'That pin is gone' };
  if (op === 'name') { const n = clean(j.name, 40); if (!n) return { ok: false, message: 'Type a name' }; p.name = n; p.auto = false; }
  else if (op === 'type') { if (!TYPES.includes(j.type)) return { ok: false, message: 'Unknown kind' }; p.type = j.type; const s = clean(j.suggest, 40); if (p.auto) p.name = (s || j.type.toUpperCase()) + ' ' + (/\d+$/.exec(p.name) || [''])[0]; if (j.type === 'cave') p.keep = true; }   // a cave is there on every server
  else if (op === 'note') p.note = clean(j.note, 80);
  else if (op === 'keep') p.keep = !!j.on;
  else if (op === 'del') { gone = p; P.pins = P.pins.filter(x => x !== p); }
  else return { ok: false, message: 'Unknown' };
  save(); return broken ? { ok: false, message: 'Could not write the pins file' } : { ok: true };
}
// pins to show, and the ones that wait on another server
function list(now) {
  const here = p => p.keep || !shard || p.shard === shard || !p.shard, wait = P.pins.filter(p => !here(p));
  return { pins: P.pins.filter(here).map(p => ({ id: p.id, name: p.name, type: p.type, keep: p.keep, near: p.near, sys: p.sys, t: p.t, rough: p.rough })), waiting: wait.length, wipeMin: wait.length ? Math.max(0, Math.ceil(Math.min(...wait.map(p => GRACE - (now - (P.seen[p.shard] || p.t)))) / 60e3)) : 0, shard, canUndo: !!gone };
}
module.exports = { load, save, tick, left, add, act, list, find, clean, TYPES, GRACE };
