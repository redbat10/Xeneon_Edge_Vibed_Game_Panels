// SC Edge MFD: the game-log reader behind the HAULING, LOGBOOK and STASH pages.
// Copyright (C) 2026 redbat10 (written with Claude). GPL-3.0-or-later: see LICENSE and COPYING-NOTICE.md.
//
// Reads Star Citizen's Game.log (live) and the old logs in logbackups (once, in the background) and keeps:
//   contracts and their objectives (hauling: "Deliver 0/7 SCU of Aluminum to Levski", ticked off as the game
//   completes them), where you are (station inventory requests), refinery "work order completed" notices,
//   commodity sales/purchases (SCU, aUEC, commodity code), shop purchases, aUEC awards, blueprints, and the
//   inventory moves (item, from container, to container) for the stash page.
// Read-only: it never writes to the game folder. Its own memory is cache\gamelog.json.
// What the game writes was checked against our own 4.10 logs; the list of useful lines and the way to follow
// contracts across sessions were learned from VerseKit (Xharig) and Edge Cockpit (pcanilho), both GPL-3.0:
// see NOTICE.md. No code was copied from them; the patterns below are written for this panel.
'use strict';
const fs = require('fs');
const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

// a line is only looked at when it contains one of these
const MARK_RE = /Added notification "|<CLocalMissionPhaseMarker::CreateMarker>|<ObjectiveUpserted>|<EndMission>|<MissionEnded>|SendCommodity(?:Sell|Buy)Request|Commodity Transaction Response Error|SShopBuyRequest|<RequestLocationInventory>|<Query Inventory>|<Update Inventory Location>|<AccountLoginCharacterStatus_Character>|OnClientSpawned|<Add Inventory Management Move>/;
const TS_RE = /^<(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z)>/;

// ---------------------------------------------------------------- background reader (worker thread)
// Reads whole old logs in 8 MB pieces and sends back only the interesting lines, so a 2.6 GB runaway log
// never blocks the panel.
if (!isMainThread && workerData && workerData.gamelogWorker) {
  const G = new RegExp(MARK_RE.source, 'g');
  for (const f of workerData.files) {
    // could not open (antivirus, lock, gone): an error, not "read", so it is tried again next start
    let fd; try { fd = fs.openSync(f.path, 'r'); } catch (e) { parentPort.postMessage({ type: 'error', name: f.name, message: e.message }); continue; }
    try {
      const head = Buffer.alloc(400); fs.readSync(fd, head, 0, 400, 0);
      const km = /<(\d{4}-\d\d-\d\dT[\d:.]+Z)>/.exec(head.toString('latin1')); const key = km ? km[1] : null;
      const CH = 8 << 20, buf = Buffer.alloc(CH); let pos = 0, rest = '';
      while (pos < f.size) {
        const n = fs.readSync(fd, buf, 0, Math.min(CH, f.size - pos), pos); if (n <= 0) break; pos += n;
        const text = rest + buf.toString('utf8', 0, n); const cut = text.lastIndexOf('\n');
        const body = cut >= 0 ? text.slice(0, cut) : ''; rest = cut >= 0 ? text.slice(cut + 1) : text;
        if (rest.length > 1 << 20) rest = '';                 // a broken giant line: drop it
        const lines = []; let m, last = -1; G.lastIndex = 0;
        while ((m = G.exec(body))) {
          const a = body.lastIndexOf('\n', m.index) + 1; if (a <= last) continue;
          let b = body.indexOf('\n', m.index); if (b < 0) b = body.length;
          lines.push(body.slice(a, b).replace(/\r$/, '')); last = a; G.lastIndex = b;
        }
        if (lines.length) parentPort.postMessage({ type: 'lines', key, lines });
      }
      if (rest && MARK_RE.test(rest)) parentPort.postMessage({ type: 'lines', key, lines: [rest.replace(/\r$/, '')] });
      parentPort.postMessage({ type: 'file', name: f.name, size: f.size, key });
    } catch (e) { parentPort.postMessage({ type: 'error', name: f.name, message: e.message }); }
    finally { try { fs.closeSync(fd); } catch { } }
  }
  parentPort.postMessage({ type: 'done' });
  return;
}

// ---------------------------------------------------------------- memory
let FILE = path.join(__dirname, 'cache', 'gamelog.json');
const CAP = { events: 600, trades: 600, moves: 5000, sessions: 80 };
const ZERO = '00000000-0000-0000-0000-000000000000';
function fresh() {
  return { v: 2, owner: null, done: {}, last: {}, lastN: {}, sessions: {}, cur: null, contracts: {}, events: [], trades: [], moves: [],
    locNames: {}, here: null, zone: null, manual: {}, blueprints: {}, marks: {} };
}
let M = fresh(), version = 0, saveTimer = null, onChange = () => { }, logf = () => { };
let backfill = { running: false, files: 0, doneFiles: 0, started: 0, finished: 0 };
let liveQueue = [], liveBytes = 0, live = { key: null }, qNeedKey = true;   // queue: live text while old logs are read; null = a reset
const pass = new Map();   // per session, this reading: the saved last time and how many lines at exactly that time were read before
let pendingLoc = null;                                   // a named station inventory request, waiting for its number

function load() {
  let raw; try { raw = fs.readFileSync(FILE, 'utf8'); } catch { return; }   // no file yet
  try { const j = JSON.parse(raw.replace(/^\uFEFF/, '')), f = fresh(); if (!j || j.v !== 2) return; const m = Object.assign(fresh(), j);
    for (const k of Object.keys(f)) if (f[k] && typeof f[k] === 'object' && (!m[k] || typeof m[k] !== 'object' || Array.isArray(f[k]) !== Array.isArray(m[k]))) throw new Error('wrong ' + k);
    for (const [k, x] of Object.entries(m.marks)) {   // damaged entries would stop the whole page
      if (!x || typeof x.t !== 'string' || !x.o || typeof x.o !== 'object' || !Array.isArray(x.q)) { delete m.marks[k]; continue; }
      for (const [o, y] of Object.entries(x.o)) if (!y || !Array.isArray(y.p) || y.p.length !== 3 || !y.p.every(Number.isFinite)) delete x.o[o]; }
    M = m; }
  catch (e) { try { fs.copyFileSync(FILE, FILE + '.damaged'); } catch { } logf('gamelog file could not be used (' + e.message + '), copy kept: reading the logs again'); }
}
function save() {
  if (saveTimer) return;   // at most every 4 s, also when the log never goes quiet
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(M)); fs.renameSync(FILE + '.tmp', FILE); }
    catch (e) { logf('gamelog save failed:', e.message); }
  }, 4000);
}
function changed() { version++; if (backfill.running) return; save(); onChange(version); }   // old logs: one save/notice when done

// ---------------------------------------------------------------- one line
const clip = (s, n = 120) => String(s == null ? '' : s).slice(0, n);
// kept in time order (an old log can be read late), so the cap always drops the oldest
const addSorted = (arr, item) => { let i = arr.length; while (i > 0 && arr[i - 1].t > item.t) i--; arr.splice(i, 0, item); };
const pushCap = (arr, item, cap) => { addSorted(arr, item); if (arr.length > cap) arr.splice(0, arr.length - cap); };
const seenKey = new Set();                               // events already recorded (a restarted bridge re-reads the live log)
const evKey = e => e.t + '|' + e.k + '|' + (e.x || '') + '|' + (e.n || '');
function addEvent(e) {
  const k = evKey(e);
  if (seenKey.has(k)) return false; seenKey.add(k);
  addSorted(M.events, e);
  if (M.events.length > CAP.events) for (const x of M.events.splice(0, M.events.length - CAP.events)) seenKey.delete(evKey(x));   // keep the set small
  return true;
}
function rebuildSeen() { seenKey.clear(); for (const e of M.events) seenKey.add(evKey(e)); }

// "Deliver 0/7 SCU of Aluminum to Levski" -> parts the hauling page can use
const qty = s => Math.min(+s, 100000);   // no ship holds more: a silly number must not keep the planner busy
function objectiveParts(text) {
  let m = /^Deliver (\d+)\s*\/\s*(\d+) SCU of (.+?) to (.+)$/i.exec(text);
  if (m) return { kind: 'drop', have: qty(m[1]), scu: qty(m[2]), what: clip(m[3], 60), at: clip(m[4], 80) };
  m = /^(?:Collect|Pick ?up|Retrieve|Load|Acquire)\s+(?:(\d+)\s*(?:\/\s*(\d+))?\s*SCU of\s+)?(.+?)\s+(?:from|at)\s+(.+)$/i.exec(text);
  if (m) return { kind: 'pick', scu: m[2] ? qty(m[2]) : m[1] ? qty(m[1]) : null, what: clip(m[3], 60), at: clip(m[4], 80) };
  m = /^(?:Go to|Travel to|Head to|Return to|Deliver .+? to)\s+(.+)$/i.exec(text);
  if (m) return { kind: 'go', at: clip(m[1], 80) };
  return { kind: 'other' };
}
const prettyPlace = id => clip(String(id).replace(/^(Stanton|Pyro|Nyx)\d*[a-z]?_/i, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2'), 60);
const inv = s => { if (!s || s === 'INVALID') return null; const p = s.split(':'); return p[1] === 'Location' ? 'l:' + p[2] : p[1] === 'Container' ? 'c:' + p[0] : clip(s, 40); };

function contract(id, t, s) {
  let c = M.contracts[id];
  if (!c) c = M.contracts[id] = { id, title: '', t, s, seen: s, end: null, endT: null, obj: {} };
  if (s) c.seen = s;
  return c;
}

// where a contract's pick-ups and drop-offs are: the game logs a position (no name) for each when you accept it. Comes just BEFORE the
// "Contract Accepted" line, also for contracts that aren't yours, so they are kept apart and only used for contracts you have
function mark(raw, t) {
  const m = /missionId \[([0-9a-f-]{36})\].*?contract \[([^\]]*)\].*?objectiveId \[((?:pickup|dropoff)_[\w-]{1,80})\], markerEntityId \[(\d+)\], zoneHostId \[(\d+)\], position \[x: (-?[\d.]+), y: (-?[\d.]+), z: (-?[\d.]+)\]/.exec(raw); if (!m) return;
  const k = M.marks[m[1]] || (M.marks[m[1]] = { t, def: clip(m[2], 100), o: {}, e: 0, q: [] }); if (+m[4] <= k.e) return; k.e = +m[4]; const more = m[3][0] === 'p' && k.q.length < 400 && Date.parse(t) - Date.parse(k.t) < 5000; if (more) k.q.push(m[3]);
  if (k.o['m_' + m[3]] || Object.keys(k.o).length >= 40) { if (more && M.contracts[m[1]]) changed(); return; }   // the repeats say which cargo is where
  k.o['m_' + m[3]] = { h: m[5], p: [+m[6], +m[7], +m[8]] }; const ids = Object.keys(M.marks); if (ids.length > 80) for (const i of ids.sort((a, b) => M.marks[a].t.localeCompare(M.marks[b].t)).slice(0, ids.length - 80)) if (!M.contracts[i] || M.contracts[i].end) delete M.marks[i]; if (M.contracts[m[1]]) changed(); else if (!backfill.running) save();   // other contracts' spots are no news for the page
}
// which cargo is at which pick-up: after naming each pick-up once, the game repeats one pick-up per cargo line, in the order of the
// lines (seen: Levski, Tressler, Tressler, Tressler for four lines). Used only when that pattern is exact -> [pick-up per line] or null
function pickPerLine(q, n) {
  const all = [...new Set(q)], r = q.slice(); for (const a of all) r.splice(r.indexOf(a), 1);
  return all.length > 1 && n > 1 && r.length >= n && r.length % n === 0 && r.every((x, i) => x === r[i % n]) && all.every(a => r.slice(0, n).includes(a)) ? r.slice(0, n) : null;
}
function line(raw, key) {
  const tm = TS_RE.exec(raw); if (!tm) return;
  const t = tm[1];
  if (raw.includes('CreateMarker>')) return mark(raw, t);   // also from lines read before: a spot counts once, and a panel updated in the middle of a session has them all
  if (key) {
    let p = pass.get(key); if (!p) pass.set(key, p = { t: M.last[key] || null, left: (M.last[key] && M.lastN[key]) || 0 });
    if (M.last[key] && t < M.last[key]) return;            // already read (a restarted bridge re-reads the live log)
    if (p.left > 0 && t === p.t) { p.left--; return; }       // lines at exactly the last time read: skip as many as were read
    if (M.last[key] === t) M.lastN[key] = (M.lastN[key] || 0) + 1; else { M.last[key] = t; M.lastN[key] = 1; }
    if (!M.sessions[key]) M.sessions[key] = { owner: null, spawn: null };
  }
  const S = key ? M.sessions[key] : null;
  const me = M.owner;
  const player = (/Player ?\[([^\]]*)\]/.exec(raw) || [])[1];
  const mine = !player || !me || player === me || player === (S && S.owner);

  if (raw.includes('Added notification "')) {
    const m = /Added notification "([\s\S]*?)" \[\d+\] to queue\..*?MissionId: \[([0-9a-f-]*)\], ObjectiveId: \[([^\]]*)\]/.exec(raw);
    if (!m) return;
    const body = m[1].replace(/\s*" "\s*/g, ' ').replace(/:\s*$/, '').trim(), mid = m[2] !== ZERO ? m[2] : '', oid = m[3];
    let x;
    if ((x = /^Contract (Accepted|Complete|Failed|Withdrawn):\s*(.+)$/.exec(body)) && mid) {
      const c = contract(mid, t, key); c.title = clip(x[2], 120);
      if (x[1] === 'Accepted') { if (!c.end && !c.acc) { c.acc = 1; addEvent({ t, k: 'accepted', x: c.title }); } }   // once, even if re-announced
      else { const end = { Complete: 'done', Failed: 'failed', Withdrawn: 'withdrawn' }[x[1]];
        if (!c.end || c.end === 'expired') { c.end = end; c.endT = t; untwin(c); }
        if (!c.ev) { c.ev = 1; addEvent({ t, k: c.end, x: c.title }); } }
      return changed();
    }
    if ((x = /^(New Objective|Objective Complete|Objective Withdrawn):\s*(.+)$/.exec(body)) && mid) {
      const c = contract(mid, t, key), id = clip(oid || ('t:' + x[2]), 120), ok = 'o_' + id;   // keys are prefixed: game text can never name __proto__
      const o = c.obj[ok] || (c.obj[ok] = { id, text: clip(x[2], 140), t, done: false, gone: false, ...objectiveParts(x[2]) });
      if (x[1] === 'Objective Complete') o.done = true;
      if (x[1] === 'Objective Withdrawn') o.gone = true;
      return changed();
    }
    if ((x = /^Awarded ([\d,.]+) aUEC$/.exec(body))) { if (addEvent({ t, k: 'award', n: Number(x[1].replace(/,/g, '')) })) changed(); return; }
    if ((x = /^(?:A|\d+) Refinery Work Orders? (?:has|have) been Completed at (.+)$/.exec(body))) { if (addEvent({ t, k: 'refinery', x: clip(x[1], 80) })) changed(); return; }
    if ((x = /^Received Blueprint:\s*(.+)$/.exec(body))) {
      const n = clip(x[1].replace(/\s*\([^)]*\)\s*$/, ''), 80);
      const bk = 'b_' + n.toLowerCase();
      if (!M.blueprints[bk]) { M.blueprints[bk] = { n, t }; addEvent({ t, k: 'blueprint', x: n }); changed(); }
      return;
    }
    const oldZone = M.zone && M.zone.t && t < M.zone.t;   // an old log never overwrites where you are now
    if ((x = /^(Entering|Leaving) Armistice Zone/.exec(body))) { if (oldZone) return; M.zone = Object.assign({}, M.zone, { armistice: x[1] === 'Entering', t }); return changed(); }
    if ((x = /^Entered (.+?) Jurisdiction/.exec(body))) { if (oldZone) return; M.zone = Object.assign({}, M.zone, { jur: clip(x[1], 50), t }); return changed(); }
    return;
  }
  let m;
  if ((m = /<ObjectiveUpserted>.*?mission_id ([0-9a-f-]+) - objective_id (\S+) - state MISSION_OBJECTIVE_STATE_(\w+)/.exec(raw))) {
    const c = M.contracts[m[1]]; if (!c) return;
    c.seen = key || c.seen;
    const o = c.obj['o_' + m[2]]; if (!o) return;
    const done = m[3] === 'COMPLETED', gone = /WITHDRAWN|FAILED|ABANDONED/.test(m[3]);
    if (done && !o.done) { o.done = true; o.doneT = t; changed(); } else if (gone && !o.gone) { o.gone = true; changed(); }
    return;
  }
  if ((m = /<EndMission>.*?MissionId\[([0-9a-f-]+)\].*?CompletionType\[(\w+)\]/.exec(raw))) {
    if (!mine) return;
    const c = M.contracts[m[1]]; if (!c) return;
    const end = { Complete: 'done', Fail: 'failed', Abandon: 'abandoned', Deactivate: 'expired' }[m[2]] || 'ended';
    if (!c.end || (c.end === 'expired' && end === 'done')) { c.end = end; c.endT = t; untwin(c); changed(); }
    if (!c.ev && c.title && end !== 'done') { c.ev = 1; addEvent({ t, k: end, x: c.title }); }   // 'done' is logged by the Contract Complete notice that follows
    return;
  }
  if ((m = /<MissionEnded>.*?mission_id ([0-9a-f-]+) - mission_state MISSION_STATE_(\w+)/.exec(raw))) {
    const c = M.contracts[m[1]]; if (!c || c.end) return;
    c.end = { COMPLETED: 'done', FAILED: 'failed', EXPIRED: 'expired', WITHDRAWN: 'withdrawn' }[m[2]] || 'ended'; c.endT = t; untwin(c); return changed();
  }
  if ((m = /SendCommodity(Sell|Buy)Request.*?shopName\[([^\]]*)\].*?(?:amount|price)\[([\d.]+)\].*?resourceGUID\[([0-9a-f-]+)\].*?quantity\[([\d.]+)( cSCU)?\]/.exec(raw))) {
    if (!mine) return;
    const scu = m[6] ? Number(m[5]) / 100 : Number(m[5]);
    const tr = { t, k: m[1] === 'Sell' ? 'sell' : 'buy', shop: clip(m[2], 80), guid: m[4].toLowerCase(), scu: Math.round(scu * 100) / 100, auec: Math.round(Number(m[3])), s: key };
    if (M.trades.some(o => o.t === t && o.k === tr.k && o.guid === tr.guid && o.scu === tr.scu && o.auec === tr.auec && o.shop === tr.shop)) return;
    pushCap(M.trades, tr, CAP.trades); return changed();
  }
  if ((m = /Commodity Transaction Response Error.*?result\[(\w+)\].*?type\[(Selling|Buying)\]/.exec(raw))) {
    // the game only writes a line when a trade fails: drop the trade asked for just before
    const k = m[2] === 'Selling' ? 'sell' : 'buy', ms = Date.parse(t);
    for (let i = M.trades.length - 1; i >= 0; i--) { const o = M.trades[i]; if (o.t > t) continue; if (ms - Date.parse(o.t) > 15000) break;
      if (o.k === k && !o.failed) { o.failed = clip(m[1], 40); changed(); break; } }
    return;
  }
  if ((m = /SShopBuyRequest.*?shopName\[([^\]]*)\].*?client_price\[([\d.]+)\].*?itemName\[([^\]]*)\]\s*quantity\[(\d+)/.exec(raw))) {
    if (!mine) return;
    if (addEvent({ t, k: 'shop', x: clip(m[3], 80), n: Math.round(Number(m[2])), q: Number(m[4]), shop: clip(m[1], 80) })) changed();
    return;
  }
  if ((m = /<RequestLocationInventory>.*?requested inventory for Location\[([^\]]+)\]/.exec(raw))) {
    if (!mine || (M.here && M.here.t && t < M.here.t)) return;
    pendingLoc = { name: prettyPlace(m[1]), id: clip(m[1], 80), ms: Date.parse(t) };
    M.here = { name: pendingLoc.name, id: pendingLoc.id, t, num: M.here && M.here.num };
    return changed();
  }
  if ((m = /<Query Inventory>.*?Inventory\[\d+:Location:(\d+)\]/.exec(raw))) {
    const dt = pendingLoc ? Date.parse(t) - pendingLoc.ms : -1;
    if (pendingLoc && dt >= 0 && dt < 5000) { M.locNames[m[1]] = pendingLoc.name; if (M.here) M.here.num = m[1]; pendingLoc = null; changed(); }
    return;
  }
  if ((m = /<Update Inventory Location>.*?Location \[(\d+)\] -> \[(\d+)\]/.exec(raw))) {
    if (!mine || (M.here && M.here.t && t < M.here.t)) return;
    const n = m[2];
    M.here = n === '0' ? { name: null, num: '0', t, away: true } : { name: M.locNames[n] || null, num: n, t };
    return changed();
  }
  if ((m = /<AccountLoginCharacterStatus_Character>.*?\bgeid (\d+).*?\bname ([\w-]+)/.exec(raw))) {
    if (S) S.owner = m[2];
    if (!key || !M.cur || key >= M.cur) M.owner = m[2];   // an old log's character never replaces the current one
    return;
  }
  if (raw.includes('OnClientSpawned')) { if (S && !S.spawn) S.spawn = t; return; }
  if ((m = /<Add Inventory Management Move>.*?Type\[(\w+)\] SourceInventory\[([^\]]*)\] TargetInventory\[([^\]]*)\] ItemClass\[([^\]]*)\]/.exec(raw))) {
    if (!mine) return;
    pushCap(M.moves, { t, ty: m[1], from: inv(m[2]), to: inv(m[3]), item: clip(m[4], 90), s: key }, CAP.moves);
    return changed();
  }
}

// ---------------------------------------------------------------- live log (fed by bridge.js's follower)
function liveReset() {
  if (backfill.running) { liveQueue.push(null); qNeedKey = true; return; }   // in order with the queued text
  live.key = null; pass.clear();                                            // the log is read again from its start
}
function feed(text) {
  if (backfill.running) {   // keep only what will be used: the first stamped line (session key) and the marked lines
    const keep = [];
    for (const raw of text.split(/\r?\n/)) { if (qNeedKey && TS_RE.test(raw)) { keep.push(raw); qNeedKey = false; } else if (MARK_RE.test(raw)) keep.push(raw); }
    if (!keep.length) return;
    const s = keep.join('\n'); liveQueue.push(s); liveBytes += s.length;
    while (liveBytes > 256e6 && liveQueue.length > 1) { const x = liveQueue.shift(); liveBytes -= x ? x.length : 0; }
    return;
  }
  for (const raw of text.split(/\r?\n/)) {
    if (!live.key) { const k = TS_RE.exec(raw); if (k) { live.key = k[1]; if (M.cur !== live.key) { M.cur = live.key; trimSessions(); changed(); } } }
    if (MARK_RE.test(raw)) line(raw, live.key);
  }
}
function trimSessions() {
  const keys = Object.keys(M.sessions).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - CAP.sessions))) { delete M.sessions[k]; delete M.last[k]; delete M.lastN[k]; }
  // finished contracts are forgotten after 60 days, unfinished ones once their session is gone (the logbook keeps the history)
  const old = new Date(Date.now() - 60 * 864e5).toISOString();
  for (const [id, c] of Object.entries(M.contracts)) if ((c.end && (c.endT || c.t) < old) || (!c.end && !M.sessions[c.seen])) delete M.contracts[id];
  for (const k of Object.keys(M.manual)) if (!M.contracts[k.split('|')[0]]) delete M.manual[k];
}

// ---------------------------------------------------------------- old logs (once, in the background)
function startBackfill(liveDir) {
  if (backfill.running) return;
  const dir = path.join(liveDir, 'logbackups');
  let names = []; try { names = fs.readdirSync(dir).filter(n => /\.log$/i.test(n)); } catch { }
  const present = new Set(names);
  for (const n of Object.keys(M.done)) if (!present.has(n)) delete M.done[n];
  const files = [];
  for (const n of names) { let st; try { st = fs.statSync(path.join(dir, n)); } catch { continue; }
    if (M.done[n] === st.size) continue; files.push({ name: n, path: path.join(dir, n), size: st.size, mtime: st.mtimeMs }); }
  if (!files.length) { backfill.finished = Date.now(); return; }
  // oldest first, judged by the first timestamp inside (names and dates of copied logs sort wrongly)
  for (const f of files) { try { const fd = fs.openSync(f.path, 'r'), b = Buffer.alloc(400); fs.readSync(fd, b, 0, 400, 0); fs.closeSync(fd);
    f.key = (/<(\d{4}-\d\d-\d\dT[\d:.]+Z)>/.exec(b.toString('latin1')) || [])[1] || ''; } catch { f.key = ''; } }
  files.sort((a, b) => (a.key || '').localeCompare(b.key || ''));
  backfill = { running: true, files: files.length, doneFiles: 0, started: Date.now(), finished: 0 };
  qNeedKey = true; for (const k of [...pass.keys()]) if (k !== live.key) pass.delete(k);   // an old log may be read again from its start
  logf('gamelog: reading', files.length, 'old log(s) in the background');
  const w = new Worker(__filename, { workerData: { gamelogWorker: true, files } });
  w.on('message', msg => {
    if (msg.type === 'lines') { for (const l of msg.lines) line(l, msg.key); }
    else if (msg.type === 'file') { backfill.doneFiles++; M.done[msg.name] = msg.size; }
    else if (msg.type === 'error') { backfill.doneFiles++; logf('gamelog: could not read', msg.name, msg.message); }
    else if (msg.type === 'done') finish();
  });
  w.on('error', e => { logf('gamelog worker error:', e.message); finish(); });
  w.on('exit', () => { if (backfill.running) finish(); });
  function finish() {
    if (!backfill.running) return;
    backfill.running = false; backfill.finished = Date.now(); trimSessions();
    logf('gamelog: old logs read in', Math.round((Date.now() - backfill.started) / 1000), 's');
    const q = liveQueue; liveQueue = []; liveBytes = 0; for (const t of q) { if (t === null) liveReset(); else feed(t); }
    changed();
  }
}

// ---------------------------------------------------------------- what the panel gets
// A contract is open if it has not ended and the game mentioned it in the newest session (the game re-announces
// every running contract after you log in), or in the one before while the newest has only just started.
function openContracts() {
  const keys = Object.keys(M.sessions).sort(), cur = M.cur || keys[keys.length - 1], prev = keys[keys.indexOf(cur) - 1];
  const curS = M.sessions[cur] || {}, curLast = M.last[cur];
  const settled = curS.spawn && curLast && Date.parse(curLast) - Date.parse(curS.spawn) > 5 * 60000;
  const ownerOk = c => { const s = M.sessions[c.s] || {}; return !M.owner || !s.owner || s.owner === M.owner; };
  return Object.values(M.contracts).filter(c => !c.end && ownerOk(c) && (c.seen === cur || (!settled && prev && c.seen === prev)));
}
function summary(commodityName = () => null, locate = null) {
  const open = openContracts().sort((a, b) => a.t.localeCompare(b.t));
  const contracts = open.map(c => ({ id: c.id, title: c.title, t: c.t,
    obj: Object.values(c.obj).filter(o => !o.gone && !(o.live && fromLog(c))).map(o => ({ ...o, done: o.done || !!M.manual[c.id + '|' + o.id], manual: !o.done && !!M.manual[c.id + '|' + o.id] })) }));
  if (locate) for (const c of contracts) {   // add the pick-ups, and where the drop-offs are
    const k = M.marks[c.id]; if (!k) continue; const hint = k.def + ' ' + c.obj.map(o => o.at || '').join(' '), at = Object.entries(k.o).map(([id, m]) => ({ id: id.slice(2), h: m.h, place: locate(m, hint, M.marks) })), drops = at.filter(x => x.id.startsWith('dropoff_') && x.place);
    for (const o of c.obj) { if (o.kind !== 'drop') continue; const g = o.id.replace(/_\d+$/, ''), d = drops.find(x => x.id === o.id) || drops.find(x => x.id.replace(/_\d+$/, '') === g) || (o.live && drops.length === 1 ? drops[0] : null); if (!d) continue; o.place = d.place; if (/^(Stanton|Pyro|Nyx) System$/i.test(o.at || '')) o.at = d.place.name; }
    const what = [...new Set(c.obj.filter(o => o.kind === 'drop' && !o.done).map(o => o.what))].join(', '), ups = at.filter(x => x.id.startsWith('pickup_')), named = [];
    const lines = c.obj.filter(o => o.kind === 'drop' && !o.live).sort((x, y) => (+(/\d+$/.exec(x.id) || [0])[0]) - (+(/\d+$/.exec(y.id) || [0])[0])), per = pickPerLine(k.q || [], lines.length); if (per) lines.forEach((o, i) => { const u = ups.find(x => x.id === per[i]); if (u && u.place) o.fromAt = u.place.name; });
    const whatAt = n => { const l = c.obj.filter(o => o.kind === 'drop' && !o.done && o.fromAt === n).map(o => (o.scu ? o.scu + ' SCU ' : '') + o.what); return l.length ? l.join(', ') : ''; };
    for (const u of ups) if (u.place && !named.some(n => n.at === u.place.name)) { const man = !!M.manual[c.id + '|' + u.id]; named.push({ id: u.id, text: 'Pick up at ' + u.place.name, t: c.t, done: man || !what, gone: false, kind: 'pick', scu: null, what, at: u.place.name, place: u.place, manual: man, mark: 1 }); }
    if (!c.obj.some(o => o.kind === 'pick')) c.obj.unshift(...named.map(n => ({ ...n, what: whatAt(n.at) || (named.length > 1 ? 'part of: ' + n.what : n.what) }))); const dark = ups.filter(u => !u.place); c.pickUnknown = ups.length > 0 && !named.length && !c.obj.some(o => o.kind === 'pick'); c.dark = named.length ? dark.length : 0; if ((c.pickUnknown || c.dark) && dark.length === 1 && Math.hypot(...k.o['m_' + dark[0].id].p) > 20) c.pickSpot = k.o['m_' + dark[0].id].p;
  }
  // stops: every place a hauling objective names, pickups before drop-offs, the place you are at first
  const here = M.here && M.here.name ? M.here.name.toLowerCase() : '';
  const stops = new Map();
  for (const c of contracts) for (const o of c.obj) {
    if (!o.at || o.kind === 'other') continue;
    const k = o.at.toLowerCase(); if (!stops.has(k)) stops.set(k, { at: o.at, here: !!here && (k.includes(here) || here.includes(k)), items: [] });
    stops.get(k).items.push({ c: c.id, o: o.id, kind: o.kind, what: o.what || o.text, scu: o.scu, done: o.done, manual: o.manual, title: c.title });
  }
  const order = s => (s.items.every(i => i.done) ? 2 : 0) + (s.here ? -1 : 0) + (s.items.some(i => i.kind === 'pick' && !i.done) ? 0 : 0.5);
  const stopList = [...stops.values()].sort((a, b) => order(a) - order(b));
  for (const s of stopList) { s.scuLeft = s.items.filter(i => !i.done && i.scu).reduce((n, i) => n + i.scu, 0); }
  // this session's money: sales, purchases, rewards
  const cur = M.cur, sessT = cur || '';
  const tr = M.trades.filter(o => !o.failed && o.t >= sessT);
  const sold = tr.filter(o => o.k === 'sell').reduce((n, o) => n + o.auec, 0), bought = tr.filter(o => o.k === 'buy').reduce((n, o) => n + o.auec, 0);
  const awards = M.events.filter(e => e.k === 'award' && e.t >= sessT).reduce((n, e) => n + (e.n || 0), 0);
  const shop = M.events.filter(e => e.k === 'shop' && e.t >= sessT).reduce((n, e) => n + (e.n || 0), 0);
  const name = g => commodityName(g) || 'Cargo';
  const trades = M.trades.slice(-80).reverse().map(o => ({ ...o, what: name(o.guid) }));
  const events = M.events.slice(-150).reverse();
  return {
    version, here: M.here, zone: M.zone, owner: !!M.owner,
    backfill: { running: backfill.running, files: backfill.files, doneFiles: backfill.doneFiles, finished: backfill.finished },
    contracts, stops: stopList, session: { start: cur, sold, bought, awards, shop, net: sold + awards - bought - shop },
    trades, events, refinery: M.events.filter(e => e.k === 'refinery').slice(-20).reverse(),
    blueprints: Object.keys(M.blueprints).length, moves: M.moves.length,
    bpList: Object.values(M.blueprints).sort((a, b) => b.t.localeCompare(a.t)).slice(0, 400),
  };
}
// the contract you track, from the live feed. Some contracts never get their objectives into the game log: then this is the only
// place that says what to deliver. The feed uses another id than the log, so they are matched by title.
const plainTitle = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), fromLog = c => Object.values(c.obj).some(o => !o.live);
// one of several contracts with the same title ended: what was filled in for the others may have belonged to it. They fill in again when you track them
function untwin(c) { if (!c.twin) return; for (const x of Object.values(M.contracts)) if (x !== c && x.twin && !x.end && plainTitle(x.title) === plainTitle(c.title)) { for (const [k, o] of Object.entries(x.obj)) if (o.live) delete x.obj[k]; delete x.feed; delete x.feedDone; delete x.twin; } asked = ''; }
let asked = '';   // this comes with every live update: the same again needs no work
function tracked(d) {
  const text = clip(d && d.current_objective && d.current_objective.text, 140).trim(), id = clip(d && d.contract_id, 60), title = plainTitle(d && d.title); if (!text || !title || !id || backfill.running) return false;
  const q = [id, text, d.objectives_completed, version].join('|'); if (q === asked) return false; asked = q;
  const open = openContracts().filter(c => plainTitle(c.title) === title), known = open.find(x => x.feed === id), bare = s => String(s || '').replace(/\d+\s*\/\s*(?=\d)/, '');
  if (!known && open.some(x => fromLog(x) && Object.values(x.obj).some(o => bare(o.text) === bare(text)))) return false;   // that one is in the log already, not its twin
  const free = open.filter(x => !x.feed && !fromLog(x)).sort((a, b) => a.t.localeCompare(b.t)), c = known || free[0]; if (!c || fromLog(c)) return false;
  if (!known && free.length > 1) for (const x of free) x.twin = 1;   // same title, no telling which is which: sorted out when one of them ends (untwin)
  let h = 5381; for (const ch of text.replace(/\d+\s*\/\s*(?=\d)/, '')) h = (h * 33 ^ ch.charCodeAt(0)) >>> 0;
  const oid = 'live_' + h.toString(16), k = 'o_' + oid, done = Number(d.objectives_completed) || 0, old = c.obj[k]; if (old && old.text === text && c.feed === id && c.feedDone === done) return false;
  if (done > (c.feedDone || 0)) for (const o of Object.values(c.obj)) if (o.live && o.id !== oid) o.done = true;   // it moved on to the next one
  c.feed = id; c.feedDone = done; c.obj[k] = { ...(old || { id: oid, t: new Date().toISOString(), done: false, gone: false, live: 1 }), text, ...objectiveParts(text) }; changed(); return true;
}
function setManual(cid, oid, on) {
  if (!/^[0-9a-f-]{36}$/.test(cid) || !M.contracts[cid] || !M.contracts[cid].obj['o_' + oid] && !(M.marks[cid] && M.marks[cid].o['m_' + oid])) return false;
  const k = cid + '|' + oid; if (on) M.manual[k] = 1; else delete M.manual[k];
  changed(); return true;
}
function start(opts) {
  onChange = opts.onChange || onChange; logf = opts.log || logf; if (opts.file) FILE = opts.file;
  load(); rebuildSeen();
  if (opts.liveDir && opts.history !== false) startBackfill(opts.liveDir);
}
function flush() { clearTimeout(saveTimer); saveTimer = null; try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(M)); fs.renameSync(FILE + '.tmp', FILE); } catch { } }

module.exports = { startBackfill, start, feed, liveReset, summary, tracked, setManual, flush, objectiveParts, MARK_RE, _line: line, _state: () => M, _reset: () => { asked = ''; M = fresh(); rebuildSeen(); } };
