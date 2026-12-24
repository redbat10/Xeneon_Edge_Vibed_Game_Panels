// SC Edge MFD: the STASH page's memory: refinery orders, refined ores you own (with quality), minerals you want.
// Copyright (C) 2026 redbat10 (written with Claude). GPL-3.0-or-later: see LICENSE and COPYING-NOTICE.md.
//
// You type (or later, approve) what the game doesn't log: what went into a refinery order, its time and cost, the
// quality of your ores. The game log (gamelog.js) adds what it does know: "refinery order completed at <station>"
// marks an order ready, and a logged sale of an ore you hold is offered to take off your stock (you approve it).
// Kept in cache\stash.json. Nothing is sent anywhere.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let FILE = path.join(__dirname, 'cache', 'stash.json');
const METHODS = ['Cormack', 'Dinyx Solventation', 'Electrostarolysis', 'Ferron Exchange', 'Gaskin Process', 'Kazen Winnowing',
  'Pyrometric Chromalysis', 'Thermonatic Deposition', 'XCR Reaction'];
const fresh = () => ({ v: 1, since: new Date().toISOString(), orders: [], stock: [], wanted: [], sales: {}, crafts: [] });
let RECIPES = () => ({});   // set by bridge.js: blueprint recipes from the mining data
function setRecipes(fn) { RECIPES = fn; }
const r3 = n => Math.round(n * 1000) / 1000;
let D = fresh();
let UNREAD = false;   // the file is there but could not be read (another program holds it): never save over it

function load(file, log = () => { }) {
  if (file) FILE = file;
  D = fresh();
  let raw; UNREAD = false;
  try { raw = fs.readFileSync(FILE, 'utf8'); } catch (e) { UNREAD = e.code !== 'ENOENT'; if (UNREAD) log('stash file is busy (' + e.code + '): it is read again at the next tap'); return D; }   // no file yet: start empty
  try { const j = JSON.parse(raw.replace(/^\uFEFF/, '')); if (!j || j.v !== 1) throw new Error('unknown format');
    const d = Object.assign(fresh(), j);   // a hand-edited or half-synced file must not kill the page
    if (!['orders', 'stock', 'wanted', 'crafts'].every(k => Array.isArray(d[k])) || !d.sales || typeof d.sales !== 'object' || Array.isArray(d.sales)) throw new Error('damaged lists');
    const row = x => x && typeof x === 'object'; for (const s of d.stock) if (row(s)) { s.name = String(s.name || '?'); s.station = String(s.station || 'Unknown'); s.t = String(s.t || new Date().toISOString()); s.scu = Number(s.scu) || 0; }
    d.stock = d.stock.filter(row); d.orders = d.orders.filter(o => row(o) && !isNaN(Date.parse(o.start)) && Number.isFinite(o.mins) && Math.abs(o.mins) < 1e6); d.crafts = d.crafts.filter(c => row(c) && Array.isArray(c.used));   // hand-edited lines
    D = d; }
  catch (e) {   // a damaged file is kept aside (never overwritten) and the page starts empty
    const bad = FILE + '.damaged-' + Date.now(); try { fs.renameSync(FILE, bad); } catch { }
    log('stash file could not be read (' + e.message + '), kept as ' + path.basename(bad));
  }
  return D;
}
function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(D)); fs.renameSync(FILE + '.tmp', FILE);
}

// ---- checking what the panel sends (it is touch input, but never trust it)
const str = (v, n = 60) => { const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f<>"`]/g, '').trim().slice(0, n) : '';
  return /^(__proto__|constructor|prototype)$/i.test(s) ? '' : s; };
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const id = () => crypto.randomBytes(6).toString('hex');
const KEYS = new Map();   // key() runs for every stock line on every refresh: remember the answers
const key = n => { const s = String(n || ''); let k = KEYS.get(s); if (k !== undefined) return k;
  k = s.toLowerCase().replace(/\(ore\)|\(raw\)/g, '').replace(/[^a-z]/g, '').replace('quantanium', 'quantainium');
  if (KEYS.size > 5000) KEYS.clear(); KEYS.set(s, k); return k; };
// stations keep their digits: CRU-L1 is not CRU-L5. "HUR-L1" also matches a longer name for it ("HUR-L1 Green Glade Station")
const placeKey = n => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const samePlace = (a, b) => { a = placeKey(a); b = placeKey(b); if (a === b) return true; if (a.length > b.length) [a, b] = [b, a]; return a.length >= 4 && b.startsWith(a) && !/\d/.test(b[a.length]); };
const unitOf = s => s.unit === 'pcs' ? 'pcs' : 'SCU';
function cleanOre(o) {
  const name = str(o && o.name, 40), scu = num(o && o.scu, 0.001, 100000);
  if (!name || scu === null) return null;
  const q = o.q === '' || o.q == null ? null : num(o.q, 0, 1000);
  return { name, scu: r3(scu), q: q === null ? null : Math.round(q) };
}

// ---- changes from the panel; each returns { ok, message? }. If saving fails, the change is undone.
function act(op, j) {
  if (UNREAD) { load(); if (UNREAD) return { ok: false, message: 'Your stash file is in use by another program: try again in a moment' }; }
  const before = JSON.stringify(D);
  try { return act1(op, j); }
  catch (e) { D = JSON.parse(before); return { ok: false, message: 'Could not save: ' + e.message }; }
}
function act1(op, j) {
  j = j && typeof j === 'object' ? j : {};
  if (op === 'addOrder') {
    const ores = (Array.isArray(j.ores) ? j.ores : []).slice(0, 12).map(cleanOre).filter(Boolean);
    const station = str(j.station, 60), mins = num(j.mins, 0, 60 * 24 * 14);
    if (!station || !ores.length || mins === null) return { ok: false, message: 'Needs a station, at least one ore and a time' };
    if (D.orders.length >= 300) D.orders = D.orders.filter(o => o.state !== 'collected').slice(-250);
    D.orders.push({ id: id(), station, method: METHODS.includes(j.method) ? j.method : '', ores, cost: num(j.cost, 0, 1e9) || 0,
      start: new Date().toISOString(), mins: Math.round(mins), state: 'running' });
    save(); return { ok: true };
  }
  const order = D.orders.find(o => o.id === j.id);
  if (op === 'delOrder') { if (!order) return { ok: false }; D.orders = D.orders.filter(o => o !== order); save(); return { ok: true }; }
  if (op === 'collect') {   // refined ores go into stock at that station
    if (!order || order.state === 'collected') return { ok: false };
    if (D.stock.length + order.ores.length > 2000) return { ok: false, message: 'Stock list is full: remove old lines first' };
    order.state = 'collected'; order.collectedT = new Date().toISOString();
    for (const o of order.ores) D.stock.push({ id: id(), station: order.station, name: o.name, scu: o.scu, q: o.q, t: order.collectedT, from: 'refinery' });
    save(); return { ok: true };
  }
  if (op === 'addStock') {
    const o = cleanOre(j), station = str(j.station, 60);
    if (!o || !station) return { ok: false, message: 'Needs a place, an ore and SCU' };
    if (D.stock.length >= 2000) return { ok: false, message: 'Stock list is full' };
    D.stock.push({ id: id(), station, ...o, unit: j.unit === 'pcs' ? 'pcs' : 'SCU', t: new Date().toISOString(), from: 'typed' }); save(); return { ok: true };
  }
  if (op === 'addMany') {   // an approved inventory scan: every line is checked first, then all are added together
    const station = str(j.station, 60), list = Array.isArray(j.items) ? j.items : [];
    if (!station) return { ok: false, message: 'Pick the place these are at' };
    if (list.length > 80) return { ok: false, message: 'At most 80 lines at a time: add these in two goes' };
    const clean = list.map(cleanOre);
    if (!clean.length || clean.some(x => !x)) return { ok: false, message: 'Every line needs a name and an amount' };
    if (D.stock.length + clean.length > 2000) return { ok: false, message: 'Stock list is full' };
    const t = new Date().toISOString();
    clean.forEach((o, i) => D.stock.push({ id: id(), station, ...o, unit: list[i].unit === 'pcs' ? 'pcs' : 'SCU', t, from: 'scan' }));
    save(); return { ok: true, message: 'Added ' + clean.length + ' to your stock at ' + station };
  }
  const item = D.stock.find(s => s.id === j.id);
  if (op === 'setStock') {
    if (!item) return { ok: false };
    const scu = num(j.scu, 0, 100000); if (scu === null) return { ok: false, message: 'SCU must be a number' };
    const q = j.q === undefined ? undefined : j.q === null || j.q === '' ? null : num(j.q, 0, 1000);
    if (q === null && j.q !== null && j.q !== '' && j.q !== undefined) return { ok: false, message: 'Quality must be 0 to 1000' };
    if (scu === 0) D.stock = D.stock.filter(s => s !== item); else item.scu = r3(scu);
    if (q !== undefined) item.q = q;
    const st = str(j.station, 60); if (st) item.station = st;   // moved to another place
    save(); return { ok: true };
  }
  if (op === 'moveStation') {   // everything listed at one place goes to another (it was added at the wrong station)
    const from = str(j.from, 60), to = str(j.to, 60);
    if (!from || !to) return { ok: false, message: 'Pick where to move it' };
    let n = 0; for (const x of D.stock) if (x.station === from) { x.station = to; n++; }
    if (!n) return { ok: false, message: 'Nothing listed at ' + from };
    save(); return { ok: true, message: 'Moved ' + n + ' line' + (n > 1 ? 's' : '') + ' to ' + to };
  }
  if (op === 'moveItems') {   // chosen lines (or part of a line) go to another place: { to, items: [{ id, scu }] }
    const to = str(j.to, 60), list = (Array.isArray(j.items) ? j.items : []).slice(0, 500).map(x => ({ s: D.stock.find(s => s.id === (x && x.id)), n: num(x && x.scu, 0.001, 100000) }));
    if (!to) return { ok: false, message: 'Pick the place it is at now' };
    if (!list.length) return { ok: false, message: 'Tick what you moved' };
    if (new Set(list.map(x => x.s)).size !== list.length || list.some(x => !x.s)) return { ok: false, message: 'Your stock changed meanwhile: open this again' };
    if (list.some(x => x.n === null || x.n > x.s.scu + 1e-9)) return { ok: false, message: 'You can only move what you have there' };
    if (list.every(x => x.s.station === to)) return { ok: false, message: 'It is already listed at ' + to };
    for (const { s, n } of list) { if (s.station === to) continue;
      if (n >= s.scu - 1e-9) s.station = to;
      else { s.scu = r3(s.scu - n); D.stock.push({ ...s, id: id(), station: to, scu: r3(n) }); } }
    save(); return { ok: true, message: 'Moved to ' + to };
  }
  if (op === 'delStock') { if (!item) return { ok: false }; D.stock = D.stock.filter(s => s !== item); save(); return { ok: true }; }
  if (op === 'sale') {     // a logged sale: take it off your stock, or leave the stock alone
    const k = str(j.key, 120), sale = PENDING.get(k);
    if (D.sales[k]) return { ok: false, message: 'Already done' };   // a second tap never takes it twice
    if (!sale) return { ok: false, message: 'Refresh the page and try again' };   // e.g. the bridge restarted since the page loaded
    D.sales[k] = j.take ? 'taken' : 'ignored';
    if (j.take) {
      let left = sale.scu; const here = placeKey(j.here);
      const mine = D.stock.filter(s => key(s.name) === key(sale.what) && unitOf(s) === 'SCU')   // sales are in SCU, never pieces
        .sort((a, b) => (placeKey(b.station) === here) - (placeKey(a.station) === here) || a.t.localeCompare(b.t));   // where you are first, oldest first
      for (const s of mine) { if (left <= 0) break; const n = Math.min(s.scu, left); s.scu = r3(s.scu - n); left = r3(left - n); }
      D.stock = D.stock.filter(s => s.scu > 0);
    }
    const ks = Object.keys(D.sales); if (ks.length > 1500) for (const x of ks.slice(0, ks.length - 1000)) delete D.sales[x];
    save(); return { ok: true };
  }
  if (op === 'craft') {   // take a blueprint's materials off your stock (best quality first, where you are first)
    const plan = craftPlan(str(j.bp, 80), j.count, j.picks, str(j.here, 60), j.lots);
    if (!plan.ok) return plan;
    const used = [];
    for (const m of plan.needs) for (const { s, n } of m.take) {   // craftPlan already shared the lines out between parts
      if (s.scu < n - 1e-9) throw new Error('stock changed');
      s.scu = r3(s.scu - n); used.push({ id: s.id, station: s.station, name: s.name, q: s.q, unit: unitOf(s), t: s.t, from: s.from, amt: n });
    }
    D.stock = D.stock.filter(s => s.scu > 0);
    D.crafts.push({ id: id(), t: new Date().toISOString(), bp: plan.bp, count: plan.count, used });
    if (D.crafts.length > 200) D.crafts.splice(0, D.crafts.length - 200);
    save(); return { ok: true, message: 'Crafted ' + plan.count + ' × ' + plan.bp };
  }
  if (op === 'undoCraft') {   // put the materials of the last craft back
    const c = D.crafts[D.crafts.length - 1]; if (!c) return { ok: false, message: 'Nothing to undo' };
    for (const u of c.used) { const s = D.stock.find(x => x.id === u.id);
      if (s) s.scu = r3(s.scu + u.amt); else D.stock.push({ id: u.id, station: u.station, name: u.name, scu: u.amt, q: u.q, unit: u.unit, t: u.t, from: u.from }); }   // unit: gems are pieces, not SCU
    D.crafts.pop(); save(); return { ok: true, message: 'Put back the materials for ' + c.bp };
  }
  if (op === 'wanted') {
    const name = str(j.name, 40); if (!name) return { ok: false };
    D.wanted = D.wanted.filter(w => w !== name); if (j.on) D.wanted.unshift(name); D.wanted = D.wanted.slice(0, 8);
    save(); return { ok: true };
  }
  return { ok: false, message: 'unknown action' };
}

// ---- crafting: which stock lines a blueprint would use. picks = { partIndex: [optionIndex, ...] } for "pick 2 of 3" parts.
function linesFor(name, minQ, here, unit) {   // unit: only lines counted the same way (SCU or pieces)
  return D.stock.filter(s => key(s.name) === key(name) && (!unit || unitOf(s) === unit) && (s.q == null ? minQ <= 1 : s.q >= minQ))
    .sort((a, b) => (placeKey(b.station) === placeKey(here)) - (placeKey(a.station) === placeKey(here)) || (b.q || 0) - (a.q || 0));
}
function haveOf(name, minQ, unit) { return r3(linesFor(name, minQ, '', unit).reduce((n, s) => n + s.scu, 0)); }
// your stock of a material grouped by quality and station, best quality first (the craft screen's drop-down)
const lotKey = s => (s.q == null ? '-' : s.q) + '|' + s.station;
function lotsOf(name, minQ, unit) {
  const m = new Map();
  for (const s of linesFor(name, minQ, '', unit)) { const k = lotKey(s), l = m.get(k) || { key: k, q: s.q, station: s.station, amt: 0 }; l.amt = r3(l.amt + s.scu); m.set(k, l); }
  return [...m.values()].sort((a, b) => (b.q == null ? -1 : b.q) - (a.q == null ? -1 : a.q) || a.station.localeCompare(b.station));
}
function defaultPicks(r) {   // for a pick-k part: the options you have the most of
  const p = {};
  r.parts.forEach((pt, i) => { if (pt.choose < pt.options.length) p[i] = pt.options.map((o, k) => [k, haveOf(o.name, o.minQ, o.unit) / (o.amt || 1)]).sort((a, b) => b[1] - a[1]).slice(0, pt.choose).map(x => x[0]); });
  return p;
}
// a blueprint's recipe by name. The panel shows game names with look-alike quotes and sends them back that way, so
// 'Arclight "Stormfall" Pistol' is also found without its quotes. (Own keys only: never 'constructor' & co.)
const bare = s => String(s || '').toLowerCase().replace(/[<>"'`\u2018\u2019\u201c\u201d\u2039\u203a\u02cb]/g, '').replace(/\s+/g, ' ').trim();
let BARE = { of: null, map: null };
function findRecipe(name) {
  const R = RECIPES(); if (!R) return null;
  const k = String(name).toLowerCase(); if (Object.hasOwn(R, k)) return R[k];
  if (BARE.of !== R) { BARE = { of: R, map: new Map() }; for (const x of Object.keys(R)) if (!BARE.map.has(bare(x))) BARE.map.set(bare(x), R[x]); }
  return BARE.map.get(bare(name)) || null;
}
function craftPlan(bp, count, picks, here, lots) {
  const r = findRecipe(bp);
  if (!r) return { ok: false, message: 'No recipe for ' + bp + ': press Update data on the MINING page' };
  const n = num(count, 1, 50); if (n === null) return { ok: false, message: 'Count must be 1 to 50' };
  const dp = defaultPicks(r), need = new Map();
  r.parts.forEach((pt, i) => {
    const ch = Math.max(0, Math.min(Number(pt.choose) || 0, pt.options.length));   // data asking to pick more than there are
    let ks = ch >= pt.options.length ? pt.options.map((_, k) => k) : (picks && Array.isArray(picks[i]) ? picks[i] : dp[i]);
    ks = [...new Set(ks.map(Number).filter(k => Number.isInteger(k) && k >= 0 && k < pt.options.length))].slice(0, ch);
    if (ks.length < ch) ks = dp[i] || [];
    for (const k of ks) { const o = pt.options[k], kk = key(o.name) + '|' + o.minQ + '|' + o.unit, m = need.get(kk) || { name: o.name, minQ: o.minQ, unit: o.unit, amt: 0 };
      m.amt = r3(m.amt + o.amt * n); need.set(kk, m); }
  });
  // a chosen lot (one quality at one station) limits that material to those lines; otherwise best quality first
  const chosen = n => lots && typeof lots === 'object' && typeof lots[key(n)] === 'string' ? lots[key(n)] : '';
  const needs = [...need.values()].map(m => { const lk = chosen(m.name), all = linesFor(m.name, m.minQ, here, m.unit);
    return { ...m, lot: lk, lines: lk ? all.filter(s => lotKey(s) === lk) : all, take: [] }; });
  // parts that use the same material share its stock: the strictest quality takes first, each line is used once
  const left = new Map();
  for (const m of [...needs].sort((a, b) => (b.minQ || 0) - (a.minQ || 0))) {
    let want = m.amt;
    for (const s of m.lines) { if (want <= 0) break; const avail = left.has(s) ? left.get(s) : s.scu, n = r3(Math.min(avail, want));
      if (n <= 0) continue; left.set(s, r3(avail - n)); want = r3(want - n); m.take.push({ s, n }); }
    m.want = want;
  }
  const short = needs.filter(m => m.want > 0).map(m => ({ m, have: r3(m.amt - m.want) }));
  const lotText = lk => { const [q, st] = [lk.split('|')[0], lk.slice(lk.indexOf('|') + 1)]; return ` from Q${q === '-' ? '?' : q} at ${st}`; };
  if (short.length) return { ok: false, message: 'Not enough: ' + short.map(x => `${x.m.name} needs ${x.m.amt} ${x.m.unit}${x.m.lot ? lotText(x.m.lot) : x.m.minQ > 1 ? ' (Q' + x.m.minQ + '+)' : ''}, you have ${x.have}`).join('; ') };
  return { ok: true, bp: r.n, count: n, needs };
}
// a received blueprint with its recipe and what you have of each material
function recipeView(b) {
  const r = findRecipe(b.n);
  if (!r) return { n: b.n, t: b.t, recipe: false };
  const dp = defaultPicks(r);
  const parts = r.parts.map((pt, i) => ({ name: pt.name, choose: pt.choose, mods: pt.mods || [], options: pt.options.map((o, k) => ({ ...o, have: haveOf(o.name, o.minQ, o.unit), lots: lotsOf(o.name, o.minQ, o.unit),
    picked: pt.choose >= pt.options.length || (dp[i] || []).includes(k) })) }));
  // how many you can make: a material used by several parts is counted once (at each quality level, everything that
  // needs that level or better must fit in what you have at that level)
  let can = 50; const mats = new Map();
  for (const pt of parts) for (const o of pt.options) if (o.picked && o.amt > 0) { const mk = key(o.name) + '|' + o.unit;
    (mats.get(mk) || mats.set(mk, []).get(mk)).push(o); }
  for (const list of mats.values()) for (const L of new Set(list.map(o => o.minQ || 0))) {
    const amt = list.filter(o => (o.minQ || 0) >= L).reduce((n, o) => n + o.amt, 0);
    can = Math.min(can, Math.floor(haveOf(list[0].name, L, list[0].unit) / amt + 1e-9));
  }
  return { n: r.n, t: b.t, type: r.type, what: r.what || '', mfr: r.mfr || '', stats: Array.isArray(r.stats) ? r.stats : [], secs: r.secs, recipe: true, parts, can };
}

// ---- what the panel gets: orders with "ready" worked out, stock grouped, sales waiting for a yes/no
let PENDING = new Map();
function summary(gl) {
  const now = Date.now(), refin = (gl && gl.refinery) || [], trades = (gl && gl.trades) || [];
  // the game's notice names the station only: each notice readies one order there, the one due first that was placed before it
  // (collected orders keep the notice that came while they ran, so it can't ready the next order there)
  const claimed = new Set(), byGame = new Set(), dueOf = o => Date.parse(o.start) + o.mins * 6e4;
  for (const o of D.orders.filter(o => o.state === 'collected' && o.collectedT).sort((a, b) => dueOf(a) - dueOf(b))) {
    const n = refin.find(e => !claimed.has(e) && samePlace(e.x, o.station) && e.t > o.start && e.t <= o.collectedT);
    if (n) claimed.add(n);
  }
  for (const o of D.orders.filter(o => o.state === 'running').sort((a, b) => dueOf(a) - dueOf(b))) {
    const n = refin.find(e => !claimed.has(e) && samePlace(e.x, o.station) && e.t > o.start);
    if (n) { claimed.add(n); byGame.add(o.id); }
  }
  const orders = D.orders.filter(o => o.state !== 'collected' || now - Date.parse(o.collectedT) < 3 * 864e5).map(o => {
    const due = Date.parse(o.start) + o.mins * 60000;
    const notice = byGame.has(o.id);
    return { ...o, due: new Date(due).toISOString(), left: Math.max(0, Math.round((due - now) / 60000)), ready: o.state === 'running' && (due <= now || !!notice), byGame: !!notice };
  }).sort((a, b) => (a.state === 'collected') - (b.state === 'collected') || a.due.localeCompare(b.due));
  const have = new Set(D.stock.filter(s => unitOf(s) === 'SCU').map(s => key(s.name)));   // sales are in SCU
  PENDING = new Map();
  for (const t of trades) {
    if (t.k !== 'sell' || t.failed || t.t < D.since || !have.has(key(t.what))) continue;
    const k = t.t + '|' + t.guid + '|' + t.scu; if (D.sales[k]) continue;
    PENDING.set(k, { key: k, t: t.t, what: t.what, scu: t.scu, auec: t.auec, shop: t.shop });
  }
  const places = Object.create(null);
  for (const s of D.stock) (places[s.station] = places[s.station] || []).push(s);
  const totals = Object.create(null);
  for (const s of D.stock) { const t = totals[s.name] || (totals[s.name] = { name: s.name, scu: 0, qMin: null, qMax: null });
    t.scu += s.scu; if (s.q != null) { t.qMin = t.qMin == null ? s.q : Math.min(t.qMin, s.q); t.qMax = t.qMax == null ? s.q : Math.max(t.qMax, s.q); } }
  return { orders, stock: Object.entries(places).map(([station, items]) => ({ station, items: items.sort((a, b) => a.name.localeCompare(b.name)) })).sort((a, b) => a.station.localeCompare(b.station)),
    totals: Object.values(totals).map(t => ({ ...t, scu: r3(t.scu) })).sort((a, b) => b.scu - a.scu),
    pending: [...PENDING.values()].slice(0, 10), wanted: D.wanted, methods: METHODS,
    bps: ((gl && gl.bpList) || []).map(recipeView), crafts: D.crafts.slice(-8).reverse().map(c => ({ id: c.id, t: c.t, bp: c.bp, count: c.count })),
    recipes: Object.keys(RECIPES()).length,
    stations: [...new Set([...D.orders.map(o => [o.start, o.station]), ...D.stock.map(s => [s.t, s.station]), ...refin.map(e => [e.t, e.x])]
      .sort((a, b) => String(b[0] || '').localeCompare(String(a[0] || ''))).map(x => x[1]))].slice(0, 16) };   // newest first
}
module.exports = { load, act, summary, setRecipes, craftPlan, METHODS, _data: () => D };
