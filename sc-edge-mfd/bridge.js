// SC Edge MFD bridge: Star Citizen local telemetry (gRPC 127.0.0.1:2942) -> web page for the Xeneon Edge.
// No external packages. Run: node bridge.js [--mock] [--port 29430] [--sc-dir <folder with LIVE/PTU>] [--channel LIVE]
'use strict';
const http = require('http');
const http2 = require('http2');
const fs = require('fs');
const path = require('path');
// Windows' own programs by full path: a file with the same name in the current folder can't run instead
const WIN = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32'), WINEXE = { powershell: path.join(WIN, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), tasklist: path.join(WIN, 'tasklist.exe'), rundll32: path.join(WIN, 'rundll32.exe'), wscript: path.join(WIN, 'wscript.exe'), explorer: path.join(WIN, '..', 'explorer.exe') };
const pb = require('./pb');
const keys = require('./keys');
const { PAGES } = require('./layout');
const custom = require('./custom');
const p4k = require('./p4k');
const { execFile } = require('child_process');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const MOCK = args.includes('--mock');
const KEYS_ONLY = args.includes('--keys-only'); // ignore the game's button API (testing)
const PORT = Number(opt('port', 29430));
const SC_DIR = require('./scdir').find(opt('sc-dir'));   // found automatically (launcher log, common folders) unless given
const GAME_ADDR = opt('game', 'http://127.0.0.1:2942');
const KEY_TARGET = (opt('key-target', 'StarCitizen') || '').toLowerCase(); // keys are only sent when this program is in front
const HERE = __dirname;
let MINING_BUSY = false;   // one mining-data download at a time
const LOG = path.join(HERE, 'bridge.log');
// keep the log from growing for months: over 2 MB it becomes bridge.log.old at the next start
try { if (fs.statSync(LOG).size > 2e6) fs.renameSync(LOG, LOG + '.old'); } catch { }
const SVC = '/sc.game.telemetry.v1.GameTelemetryService/';

function log(...a) {
  const line = new Date().toISOString() + ' ' + a.join(' ');
  console.log(line);
  try { fs.appendFileSync(LOG, line + '\n'); } catch { }
}

// last line of defence for an 8-hour session: log anything unexpected and keep running
process.on('uncaughtException', e => { try { log('unexpected error (kept running):', e && e.stack || e); } catch { } });
process.on('unhandledRejection', e => { try { log('unexpected error (kept running):', e && e.stack || e); } catch { } });

// ---------- pick channel (LIVE/PTU/...) by most recent Game.log ----------
let runningChannel = null; // channel folder of the StarCitizen.exe that is running right now
function pickChannel() {
  const forced = opt('channel') || runningChannel;
  let best = null;
  for (const ch of (forced ? [forced] : safeList(SC_DIR))) {
    const exe = path.join(SC_DIR, ch, 'Bin64', 'StarCitizen.exe');
    if (!fs.existsSync(exe)) continue;
    const logf = path.join(SC_DIR, ch, 'Game.log');
    const t = fs.existsSync(logf) ? fs.statSync(logf).mtimeMs : 0;
    if (!best || t > best.t) best = { ch, exe, t };
  }
  return best;
}
function safeList(d) { try { return fs.readdirSync(d); } catch { return []; } }

// ---------- schema (cached per exe size+mtime) ----------
let schema = null, schemaKey = '', canTrigger = false, channel = null;
function ensureSchema() {
  const pick = pickChannel();
  if (!pick) { if (!schema) log('No StarCitizen.exe found under', SC_DIR); return; }
  let st; try { st = fs.statSync(pick.exe); } catch (e) { return; }   // the launcher may be patching it: try again next round
  const key = pick.exe + '|' + st.size + '|' + st.mtimeMs;
  if (key === schemaKey) return;
  if (key === schemaFail.key && Date.now() - schemaFail.at < 60000) return;   // it just failed: heavy re-read once a minute, not every 3 s
  const cache = path.join(HERE, 'cache', 'schema-' + pick.ch + '-' + st.size + '.json');
  try {
    let saved = null; if (fs.existsSync(cache)) try { saved = JSON.parse(fs.readFileSync(cache)); } catch { log('Saved schema is damaged: reading it from the game again'); }
    if (saved && saved.messages) schema = saved;
    else {
      log('Reading telemetry schema from the', pick.ch, 'game (one time per game patch)');
      const s = pb.loadSchema(pick.exe);
      schema = { messages: s.messages, enums: s.enums, services: s.services };
      fs.mkdirSync(path.dirname(cache), { recursive: true });
      fs.writeFileSync(cache + '.tmp', JSON.stringify(schema)); fs.renameSync(cache + '.tmp', cache);
    }
    schemaKey = key; channel = pick.ch;
    const methods = (schema.services[0]?.method || []).map(m => m.name);
    canTrigger = methods.includes('TriggerGameAction');
    log('Schema ready:', pick.ch, 'methods:', methods.join(', '));
  } catch (e) { if (schemaFail.key !== key) log('Schema error:', e.message); schemaFail = { key, at: Date.now() }; }
}
let schemaFail = { key: '', at: 0 }, bindFail = { key: '', at: 0 };

// ---------- keybinds ----------
let bindings = null, bindKey = '';
function ensureBindings() {
  const pick = pickChannel(); if (!pick) return;
  const um = path.join(SC_DIR, pick.ch, 'user', 'client', '0', 'Profiles', 'default', 'actionmaps.xml');
  const p4 = path.join(SC_DIR, pick.ch, 'Data.p4k');
  const k = pick.ch + '|' + (fs.existsSync(um) ? fs.statSync(um).mtimeMs : 0) + '|' + (fs.existsSync(p4) ? fs.statSync(p4).size : 0);
  if (k === bindKey) return;
  if (k === bindFail.key && Date.now() - bindFail.at < 60000) return;   // same as above for the keybinds
  try { bindings = keys.loadBindings(SC_DIR, pick.ch, path.join(HERE, 'cache')); bindKey = k; log('Keybinds loaded:', Object.keys(bindings.actions).length, 'actions,', bindings.overrides, 'keyboard rebinds'); dirtyLayout = true; }
  catch (e) { if (bindFail.key !== k) log('Keybind load error:', e.message); bindFail = { key: k, at: Date.now() }; }
}
let dirtyLayout = true;
let sender = null;
let senderAt = 0, senderFails = 0;
function getSender() {
  if (sender && !sender.dead && sender.ps.exitCode === null) return sender;
  // it keeps dying (antivirus, policy): wait longer each time, up to 5 minutes, instead of starting PowerShell over and over
  // it had worked for a minute: a new start. Keys still down: never wait longer than 20 s, somebody has to let go of them
  if (sender && sender.readyAt && sender.diedAt - sender.readyAt > 60000) senderFails = 0;
  if (sender && senderFails && Date.now() - senderAt < Math.min(sender.held.size ? 20000 : 300000, 5000 * 2 ** senderFails)) return sender;
  const old = sender; if (old) senderFails++;
  senderAt = Date.now(); sender = new keys.KeySender(log); sender.target = KEY_TARGET === '*' ? '' : KEY_TARGET; if (old) sender.takeOver(old);
  return sender;
}

setInterval(() => { if (sender && sender.dead && sender.held.size) getSender(); if (!state.pos) lastXYZ = null; }, 1000).unref();   // died with a key down: don't wait for the next button
// /showlocation in the game's chat: the helper looks once a second whether the game copied a position
setInterval(() => {
  if (MOCK || !state.gameRunning || CUSTOM.options.showLocation === false) return;
  const s = getSender(); if (!s.ready) return;
  watchLocation(s);
  s.send('C StarCitizen');
  if (state.pos && !state.pos.near && lastXYZ && require('./places').load()) lookAround(state.pos, lastXYZ);   // the game hadn't said which system you're in yet
}, 1000).unref();
function watchLocation(s) {
  if (!s.onLocation) s.onLocation = p => { gotPosition(p); state.dropped = false; dirty = true; log('got a position from /showlocation'); };
}
let lastXYZ = null;   // only here, in memory: never sent to a page, logged or saved
function gotPosition(p) {
  try { guide.fix(guide.fromChat([p.x, p.y, p.z], require('./flags').scSystem(state)), 'chat'); guide.nextLook = 0; guide.tick(); } catch (e) { log('guide:', e.message); }
  const pos = state.pos = { r: Math.hypot(p.x, p.y, p.z), t: Date.now() }; lastXYZ = p; lookAround(pos, p);
}
function lookAround(pos, p) {
  const places = require('./places');
  const look = () => { const n = places.nearest(p, require('./flags').scSystem(state)); if (n && state.pos === pos) { Object.assign(pos, n); dirty = true; } };
  if (places.load()) look(); else places.list().then(look).catch(e => log('places:', e.message));   // the map of the system: fetched the first time you ask
}
// the MY POSITION button: Enter opens the chat line, /showlocation, Enter. Runs in the key queue, so no other press gets in between
const SHOW_LOC = 'panel_showlocation';
async function askPosition() {
  if (CUSTOM.options.showLocation === false) return { ok: false, status: 'OFF', message: '/showlocation is switched off (customizer, Options)' };
  if (MOCK) { state.pos = { r: 15e9, t: Date.now(), here: { name: 'Levski', km: 60 }, near: ['Levski'] }; state.dropped = false; dirty = true; return { ok: true, status: 'MOCK' }; }
  const gs = state.game && state.game.state;
  if (state.connected && gs && !/_IN_GAME$/.test(gs) || state.life && Date.now() - state.life.t < 60000) return { ok: false, status: 'NOT_NOW', message: 'Not in a menu, while loading or while you are down' };   // the keys would do something else there
  const s = getSender(), wait = ms => new Promise(r => setTimeout(r, ms)), target = 'StarCitizen', front = async () => (await s.foreground()).toLowerCase() === target.toLowerCase();
  for (let i = 0; i < 30 && !s.ready; i++) await wait(100);
  s.send('G ' + target);   // our own monitor window had the keyboard: hand it back
  if (!s.ready || !(await front())) return { ok: false, status: 'NOT_IN_FRONT', message: 'Star Citizen is not the window in front' };
  watchLocation(s); s.send('C ' + target);
  const enter = keys.parseCombo('enter');
  await s.tap(enter, 50, 1); await wait(300);
  if (!(await front())) return { ok: false, status: 'NOT_IN_FRONT', message: 'Star Citizen is not the window in front' };
  // pasted: the game ignores typed characters, and real letter keys would work the ship. Not pasted = no second Enter
  if (!(await s.paste(target, '/showlocation'))) {
    if (await front()) await s.tap(keys.parseCombo('escape'), 50, 1);   // close the chat line again, or the next key would be typed into it
    return { ok: false, status: 'NOT_PASTED', message: 'Could not paste into the chat: try again' };
  }
  await wait(400);
  if (!(await front())) return { ok: false, status: 'NOT_IN_FRONT', message: 'Star Citizen is not the window in front' };
  const before = state.pos && state.pos.t; await s.tap(enter, 50, 1);
  return { ok: true, answer: () => positionAnswer(s, target, before) };
}
async function positionAnswer(s, target, before) {   // outside the key queue: other buttons, and letting go of a held one, don't wait for this
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 15; i++) { await wait(200); s.send('C ' + target); if (state.pos && state.pos.t !== before) return { ok: true, status: 'KEY' }; }
  return { ok: false, status: 'NO_POSITION', message: 'No position came back: open the chat window in the game (F12) and try again' };
}
function comboFor(name) {
  if (!bindings) return null;
  const a = bindings.actions[name];
  let c = a && keys.parseCombo(a.kb);
  if (!c && keys.WHEEL_ALIAS[name]) c = keys.parseCombo(keys.WHEEL_ALIAS[name]);
  if (!c) return null;
  const kb = a && keys.parseCombo(a.kb) ? a.kb : keys.WHEEL_ALIAS[name];
  return { combo: c, kb, mode: (a && a.mode) || '' };
}
function routeFor(name) {
  if (name === SHOW_LOC) return 'key';   // the panel's own
  // options default to on, so the switch is "send straight to the game": off = always the keybind when there is one
  // (in 5.0, actions sent through the telemetry make the Windows cursor show over the game)
  if (CUSTOM.options.sendToGame === false && comboFor(name)) return 'key';
  if (!KEYS_ONLY && state.actions.includes(name)) return 'api';
  if (comboFor(name)) return 'key';
  if (canTrigger && !state.connected) return 'api-later';
  return 'none';
}
// ---------- customisation (custom.json) ----------
let CUSTOM = custom.load(HERE, PAGES);
function withRoute(t) {
  const o = { ...t };
  if (t.t === 'btn' && t.a) { const c = comboFor(t.a); o.route = routeFor(t.a); o.kb = c ? c.kb : ''; }   // also swap tiles (action + app): the panel shows the action when the app is off
  else if (t.t === 'btn' && t.app) o.route = 'app';   // companion app (set up in the Edge Board): the board docks it, no game key
  else if (t.t === 'btn') o.route = 'status';
  if (t.items) o.items = t.items.map(withRoute);
  return o;
}
function layoutWithRoutes() {
  const pages = CUSTOM.pages.map(p => p.kind === 'ship'
    ? { ...p, views: Object.fromEntries(Object.entries(p.views).map(([k, v]) => [k, { tiles: v.tiles.map(withRoute) }])) }
    : p.tiles ? { ...p, tiles: p.tiles.map(withRoute) } : { ...p });
  return { version: CUSTOM.version, grid: custom.GRID, pages, auto: CUSTOM.auto, side: CUSTOM.side, header: CUSTOM.header, options: CUSTOM.options, themes: CUSTOM.themes, display: CUSTOM.display };
}
// every game action with its in-game name and current key (for the customizer's action picker)
let actionList = null, actionListKey = '';
// an item's name as the game shows it: KLWE_LaserRepeater_S3_1024... -> CF-337 Panther Repeater (from the game's own text file)
let itemNames = null;
function itemName(raw) {
  const ch = String(channel || 'LIVE').toLowerCase();
  if (!itemNames || itemNames.ch !== ch) {   // kept only when it could be read: the file may come later
    const map = new Map(); map.ch = ch;
    try { for (const l of fs.readFileSync(path.join(HERE, 'cache', 'global-' + ch + '.ini'), 'utf8').split(/\r?\n/)) { const m = /^item_name_?([^=,]+)(?:,P)?=(.+)$/i.exec(l); if (m) map.set(m[1].toLowerCase(), m[2].trim()); } itemNames = map; } catch { return ''; }
  }
  const k = String(raw || '').toLowerCase().replace(/_\d{5,}$/, ''); return itemNames.get(k) || '';
}
function listActions() {
  ensureBindings();
  const pick = pickChannel(); if (!pick || !bindings) return [];
  if (actionList && actionListKey === bindKey) return actionList;
  const { parseCryXml, parseTextXml } = require('./cryxml');
  const dp = fs.readdirSync(path.join(HERE, 'cache')).filter(f => f.startsWith('defaultProfile-' + pick.ch + '-')).sort().pop();
  const labels = {};
  try {
    const iniF = path.join(HERE, 'cache', 'global-' + pick.ch.toLowerCase() + '.ini');
    if (!fs.existsSync(iniF)) { const raw = p4k.extract(path.join(SC_DIR, pick.ch, 'Data.p4k'), 'Data/Localization/english/global.ini'); if (raw) fs.writeFileSync(iniF, raw); }
    for (const line of fs.readFileSync(iniF, 'utf8').split(/\r?\n/)) { const i = line.indexOf('='); if (i > 0 && /^ui_/i.test(line)) labels[line.slice(0, i).replace(/^\uFEFF/, '').replace(/,P$/, '').toLowerCase()] = line.slice(i + 1); }
  } catch (e) { log('Labels:', e.message); }
  const out = [{ a: SHOW_LOC, map: 'panel', label: 'My Position (/showlocation)', cat: 'Panel', kb: 'enter' }];
  try {
    const raw = fs.readFileSync(path.join(HERE, 'cache', dp));
    const prof = parseCryXml(raw) || parseTextXml(raw.toString('utf8'));
    for (const m of prof.children.filter(c => c.tag === 'actionmap')) for (const a of m.children) {
      if (!a.attrs || a.tag !== 'action' || !a.attrs.name || custom.BLOCKED.includes(a.attrs.name)) continue;
      const lab = String(a.attrs.UILabel || '').replace(/^@/, '').toLowerCase();
      const c = comboFor(a.attrs.name);
      out.push({ a: a.attrs.name, map: m.attrs.name, label: labels[lab] || '', cat: a.attrs.Category || '', kb: c ? c.kb : '' });
    }
  } catch (e) { log('Action list:', e.message); }
  actionList = out; actionListKey = bindKey; return out;
}

const holding = new Map(); // action -> {combo, started, wheelTimer}
// All key presses go through one queue, in the order they arrive, so two presses never overlap
// (overlapping Left Alt + F5 and F5 confused the game). A release that arrives before its press is remembered,
// and the press is then let go straight away instead of being held until the 8 s safety release.
let keyQueue = Promise.resolve();
const earlyUp = new Map();
let askingPos = false, apiBusy = false;
const isTarget = name => KEY_TARGET === '*' || String(name).toLowerCase() === KEY_TARGET;   // exactly the game, not a program whose name only starts like it
function press(name, phase, ms) {
  if (name === SHOW_LOC) {
    if (phase === 'up') return Promise.resolve({ ok: true, status: 'RELEASED' });
    if (askingPos) return Promise.resolve({ ok: false, status: 'BUSY', message: 'Already asking the game' });   // one at a time: each one types in the chat
    askingPos = true; const q = keyQueue.then(askPosition, askPosition); keyQueue = q.catch(() => { });
    return q.then(r => r.answer ? r.answer() : r).finally(() => { askingPos = false; });
  }
  if (phase === 'up' && routeFor(name) === 'key' && !holding.has(name)) earlyUp.set(name, Date.now());
  const held = phase === 'up' && holding.get(name);
  if (held && held.combo && apiBusy) return pressNow(name, phase, ms);   // the game is slow to answer another button: letting go of a key doesn't wait for that
  const run = () => pressNow(name, phase, ms);
  const p = keyQueue.then(run, run);
  keyQueue = p.catch(() => { });
  return p;
}
// 5.0 bug: an action sent straight to the game (telemetry) makes the Windows cursor show over the game. A quick key tap
// clears it (found by redbat10): Escape twice for emotes (right away, it doesn't stop the emote), F for everything else
// (ship actions). Setting cursorFix, on unless switched off; only when the game is the front window.
async function cursorFix(name) {
  if (CUSTOM.options.cursorFix === false || MOCK) return;
  try {
    const emote = /^emote/i.test(name);
    await new Promise(r => setTimeout(r, emote ? 128 : 8));
    const s = getSender(); if (!s.ready) return;
    const inFront = async () => isTarget(await s.foreground());
    if (!(await inFront())) { log('cursor fix skipped: game not in front'); return; }
    // 8 ms after the action (emotes 128 ms: shorter and the first tap often did nothing); emotes: Escape twice, each held 10 ms, 16 ms apart; ship actions: one F held 80 ms
    if (emote) { const esc = keys.parseCombo('escape'); await s.tap(esc, 10, 1); await new Promise(r => setTimeout(r, 16)); if (await inFront()) await s.tap(esc, 10, 1); }   // second tap only if the game is still in front
    else await s.tap(keys.parseCombo('f'), 80, 1);
    log('cursor fix:', emote ? 'Escape x2' : 'F', 'after', name);
  } catch { }
}
async function pressNow(name, phase, ms) {
  if (BLOCKED.has(name)) return { ok: false, status: 'BLOCKED_BY_PANEL' };
  const was = phase === 'up' && holding.get(name);   // a held KEY is let go the way it went down, even if the button's route changed meanwhile
  if (was && was.combo) { holding.delete(name); earlyUp.delete(name); clearTimeout(was.safety); if (was.wheelTimer) clearInterval(was.wheelTimer); else getSender().up(was.combo); return { ok: true, status: 'RELEASED' }; }
  const route = routeFor(name);
  if (was && route !== 'api') { holding.delete(name); return { ok: true, status: 'RELEASED' }; }   // pressed straight in the game, and that link is gone
  if (route === 'api') {
    if (phase === 'down' && !MOCK && !holdable.has(name)) {   // the game doesn't allow holding this one: one press per touch
      const out = await trigger(name); holding.set(name, { started: Date.now(), tapped: true });
      if (out.ok) await cursorFix(name);
      return out;
    }
    if (phase === 'down') { holding.set(name, { started: Date.now() }); return { ok: true, status: 'HOLDING' }; }
    let hold;
    if (phase === 'up') { const h = holding.get(name); holding.delete(name); if (h && h.tapped) return { ok: true, status: 'RELEASED' }; hold = h ? Math.max(100, Date.now() - h.started) : undefined; }
    const out = await trigger(name, hold);
    if (out.ok) await cursorFix(name);   // inside the press queue: the next button waits until the fix is done
    return out;
  }
  if (route !== 'key') return { ok: false, status: 'NO_KEY', message: 'No key bound. Use Set up keys.' };
  // turret keys are everyday keys (E, Q, A, D...) that do something else while you walk
  if (/^turret_/.test(name) && phase !== 'up' && /_(ON_FOOT|EVA)$/.test(state.actor && state.actor.state && state.actor.state.locomotion || '')) return { ok: false, status: 'NOT_IN_TURRET', message: 'Sit in a turret first' };
  const { combo, mode } = comboFor(name);
  const s = getSender();
  for (let i = 0; i < 40 && !s.ready; i++) await new Promise(r => setTimeout(r, 100));
  if (!s.ready) return { ok: false, status: 'KEY_SENDER_STARTING' };
  if (phase !== 'up' && KEY_TARGET !== '*') {
    let fg = (await s.foreground()).toLowerCase();
    if (!isTarget(fg) && fg === 'powershell') { s.send('G StarCitizen'); fg = (await s.foreground()).toLowerCase(); }   // our monitor window had the keyboard: give it to the game, then press
    if (!isTarget(fg)) return { ok: false, status: 'GAME_NOT_IN_FRONT', message: 'Click into Star Citizen first (front window is ' + (fg || 'unknown') + ')' };
  }
  const wheel = combo.mouse === 'wu' || combo.mouse === 'wd';
  if (phase === 'down') {
    const old = holding.get(name);   // a second 'down' (lost lift, two fingers): let the first one go before holding again
    if (old) { holding.delete(name); clearTimeout(old.safety); if (old.wheelTimer) clearInterval(old.wheelTimer); else s.up(old.combo); }
    if (wheel) {   // scrolls while held, but only while the game is in front (checked about twice a second)
      s.wheel(combo); let busy = false; const t = setInterval(async () => { if (busy) return; busy = true; const front = isTarget(await s.foreground()); busy = false;
        const h = holding.get(name); if (!front || !h || h.wheelTimer !== t) clearInterval(t); else s.wheel(combo); }, 90);
      holding.set(name, { combo, wheelTimer: t }); }
    else { s.down(combo); holding.set(name, { combo }); }
    const eu = earlyUp.get(name); earlyUp.delete(name);
    if (eu && Date.now() - eu < 3000) {       // finger already lifted: short hold, then let go
      await new Promise(r => setTimeout(r, 400)); const h = holding.get(name); holding.delete(name);
      if (h) { if (h.wheelTimer) clearInterval(h.wheelTimer); else s.up(h.combo); }
      return { ok: true, status: 'KEY' };
    }
    const h0 = holding.get(name); if (h0) h0.safety = setTimeout(() => { if (holding.get(name) === h0) press(name, 'up'); }, 8000);   // safety release: only THIS hold
    return { ok: true, status: 'HOLDING' };
  }
  if (phase === 'up') {
    earlyUp.delete(name);
    const h = holding.get(name); holding.delete(name);
    if (h) { clearTimeout(h.safety); if (h.wheelTimer) clearInterval(h.wheelTimer); else s.up(h.combo); }
    return { ok: true, status: 'RELEASED' };
  }
  if (wheel) { s.wheel(combo); return { ok: true, status: 'KEY' }; }
  const hold = ms ? Math.max(30, Math.min(1500, Number(ms) || 0)) : keys.holdFor(mode, bindings.modes);
  await s.tap(combo, hold, keys.isDoubleTap(mode) ? 2 : 1);
  return { ok: true, status: 'KEY' };
}

function scRunning() {
  // null = couldn't tell (tasklist failed): the caller keeps what it knew, a hiccup must not read as "game closed"
  return new Promise(r => execFile(WINEXE.tasklist, ['/FI', 'IMAGENAME eq StarCitizen.exe', '/NH'], { windowsHide: true, timeout: 10000 }, (e, out) => r(e ? null : /StarCitizen\.exe/i.test(out || ''))));
}
// Is StarCitizen.exe running? (checked every 4 s; drives the MFD window showing/hiding)
function scExePath() {
  return new Promise(r => execFile(WINEXE.powershell, ['-NoProfile', '-Command', '(Get-Process StarCitizen -ErrorAction SilentlyContinue | Select-Object -First 1).Path'], { windowsHide: true }, (e, out) => r((out || '').trim())));
}
let checking = false;
async function checkGame() {
  if (checking) return; checking = true;   // a slow tasklist must not overlap the next check
  let r; try { r = MOCK ? !args.includes('--mock-idle') : await scRunning(); } finally { checking = false; }
  if (r === null || r === state.gameRunning) return;
  if (state.gameRunning === false && r) shardNow = '';   // a new game: the old log's server says nothing
  state.gameRunning = r; dirty = true;
  if (r && !MOCK) {
    const exe = await scExePath();
    const m = exe.match(/\\([^\\]+)\\Bin64\\StarCitizen\.exe$/i);
    runningChannel = m ? m[1] : null;
    if (!state.connected) state.actions = [];   // keep a list the live stream already fetched (the bridge may start with the game already up)
    schemaKey = ''; bindKey = ''; ensureSchema(); ensureBindings();
    setTimeout(refreshActions, 3000);   // the stream may already be connected: fetch the game's action list again
  }
  if (!r) { contractKept = null; state.arrived = state.pos = null; state.dropped = false; state.life = null; }   // the next session starts somewhere else
  log('Star Citizen', r ? 'started' + (runningChannel ? ' (' + runningChannel + ')' : '') : 'closed');
}
setInterval(checkGame, 4000);

async function setupKeys(apply) {
  if (CUSTOM.options.setupKeys === false) return { ok: false, message: 'Set up keys is switched off (customizer, Options)' };
  ensureBindings();
  if (!bindings) return { ok: false, message: 'Keybinds not loaded' };
  const names = custom.actionsUsed(CUSTOM).filter(n => !BLOCKED.has(n));
  const plan = keys.planBindings(bindings, names);
  if (!apply) return { ok: true, plan };
  if (await scRunning() !== false) return { ok: false, message: 'Close Star Citizen first, it overwrites keybinds when it exits.' };
  const pc = pickChannel(); if (!pc) return { ok: false, message: 'Star Citizen folder not found' };
  const r = keys.applyBindings(SC_DIR, pc.ch, plan);   // the same channel the plan was made from
  bindKey = ''; ensureBindings();
  log('Set up keys: added', r.count, 'binds; backup', path.basename(r.backup));
  return { ok: true, added: r.count, backup: r.backup };
}

// ---------- taps forwarded from the no-focus host window -> Chrome page via DevTools protocol ----------
const CDP_PORT = Number(opt('cdp-port', 29431));
let cdp = null, cdpId = 0;
let cdpConnecting = null;   // taps arriving while connecting share one attempt
function cdpConnect() {
  if (cdp && cdp.readyState === 1) return Promise.resolve(cdp);
  if (cdpConnecting) return cdpConnecting;
  cdpConnecting = (async () => {
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
    const pg = list.find(t => t.type === 'page' && [`http://127.0.0.1:${PORT}/`, `http://localhost:${PORT}/`].some(u => String(t.url).startsWith(u)));
    if (!pg) throw new Error('MFD page not found in Chrome');
    const ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('cdp connect failed')); });
    ws.onclose = () => { if (cdp === ws) cdp = null; };
    return (cdp = ws);
  })().finally(() => { cdpConnecting = null; });
  return cdpConnecting;
}
async function cdpSend(method, params) {
  const msg = () => JSON.stringify({ id: ++cdpId, method, params });
  try { const ws = await cdpConnect(); ws.send(msg()); }
  catch (e) {   // the link to the panel page dropped (page reloaded, Chrome restarted): connect again once and resend, so the tap isn't lost
    log('tap link lost, reconnecting:', e.message); try { cdp && cdp.close(); } catch { } cdp = null;
    const ws = await cdpConnect(); ws.send(msg());
  }
}
// ---------- monitors for the customizer's "Which monitor" list (asked from Windows, kept 30 s) ----------
let screensCache = null, screensAt = 0;
let screensRun = null;
function listScreens() {
  if (screensAt && Date.now() - screensAt < 30000) return Promise.resolve(screensCache || []);   // failures cached too: no pile-up of PowerShell runs
  if (screensRun) return screensRun;
  return screensRun = new Promise(resolve => {
    execFile(WINEXE.powershell, ['-NoProfile', '-Command', PS_SCREENS], { timeout: 15000, windowsHide: true }, (err, out) => {
      let list = []; try { list = [].concat(JSON.parse(String(out).trim())).map(s => ({ name: String(s.name), w: +s.w, h: +s.h, primary: !!s.primary, edge: +s.w === 2560 && +s.h === 720 })); } catch { }
      if (list.length) screensCache = list;
      screensAt = Date.now(); screensRun = null;
      resolve(list.length ? list : (screensCache || []));
    });
  });
}
const PS_SCREENS = "Add-Type -Name D -Namespace S -MemberDefinition '[DllImport(\"user32.dll\")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'; try { [S.D]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}; Add-Type -AssemblyName System.Windows.Forms; ConvertTo-Json -Compress @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object { @{ name = $_.DeviceName; w = $_.Bounds.Width; h = $_.Bounds.Height; primary = $_.Primary } })";

async function forwardTap(t) {
  const type = { down: 'mousePressed', up: 'mouseReleased', move: 'mouseMoved' }[t.type];
  if (!type) return;
  await cdpSend('Input.dispatchMouseEvent', { type, x: Number(t.x), y: Number(t.y), button: 'left', buttons: t.type === 'up' ? 0 : 1, clickCount: 1, pointerType: 'mouse' });
}

// ---------- game-log reader for the HAULING page (gamelog.js): on/off in the customizer's Options ----------
// ---------- SCAN: snapshot of the main monitor, you draw a box with the mouse (snip.ps1); the panel page reads it ----------
const SCAN_PNG = path.join(HERE, 'cache', 'scan', 'last.png'), SCAN_BOXES = path.join(HERE, 'cache', 'scan', 'boxes.json');
let scanBusy = false;
try { fs.rmSync(SCAN_PNG, { force: true }); } catch { }   // nothing left over from before
function runSnip(kind, mode) {
  if (scanBusy) return Promise.resolve({ ok: false, message: 'A scan is already open on your main monitor' });
  scanBusy = true;
  let boxes = {}; try { boxes = JSON.parse(fs.readFileSync(SCAN_BOXES, 'utf8')); } catch { }
  const title = kind === 'ore' ? 'Drag a box around the ore tooltip BAR only (Gold | 644 | 0.051 SCU)' : kind === 'item' ? 'Drag a box around the item name line in the tooltip'
    : 'Drag a box around the refinery order (materials, time, cost)';
  const last = Array.isArray(boxes[kind]) ? boxes[kind].join(',') : '';
  // CAPTURE: read the saved box again, no window shown
  if (mode === 'capture' && !last) { scanBusy = false; return Promise.resolve({ ok: false, message: 'No saved box yet: press DRAW first' }); }
  const extra = mode === 'capture' ? ['-Rect', last] : [];
  return new Promise(resolve => {
    try { fs.mkdirSync(path.dirname(SCAN_PNG), { recursive: true }); fs.rmSync(SCAN_PNG, { force: true }); } catch { }
    execFile(WINEXE.powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', path.join(HERE, 'snip.ps1'), '-Out', SCAN_PNG, '-Last', last, '-Title', title, ...extra],
      { timeout: 150000, windowsHide: true }, (err, stdout) => {
        scanBusy = false;
        let out; try { out = JSON.parse(String(stdout).trim().split(/\r?\n/).pop()); } catch { out = null; }
        if (!out || typeof out !== 'object' || (out.ok && !Array.isArray(out.rect))) out = { ok: false, message: err ? err.message : 'no answer from the scan window' };
        if (out.ok && Array.isArray(out.rect)) { boxes[kind] = out.rect; try { fs.writeFileSync(SCAN_BOXES, JSON.stringify(boxes)); } catch { } out.v = Date.now(); }
        log('scan', kind, out.ok ? 'box ' + out.rect.join(',') : (out.cancelled ? 'cancelled' : out.message));
        if (!out.ok) try { fs.rmSync(SCAN_PNG, { force: true }); } catch { }   // cancelled or failed: no picture stays behind
        if (out.ok) setTimeout(() => { try { if (fs.statSync(SCAN_PNG).mtimeMs <= out.v) fs.rmSync(SCAN_PNG, { force: true }); } catch { } }, 60000);   // never left on disk if the panel didn't fetch it
        resolve(out);
      });
  });
}

const gamelog = require('./gamelog');
const stash = require('./stash');
stash.load(MOCK ? path.join(HERE, 'cache', 'stash-mock.json') : undefined, log);
let RECIPES = null;   // blueprint recipes come with the mining data (Update data)
stash.setRecipes(() => { if (!RECIPES) RECIPES = ((require('./mining').load() || {}).recipes) || {}; return RECIPES; });
let glStarted = false, COMMOD = null;
const glOn = () => !CUSTOM.options || CUSTOM.options.gameLog !== false;
let glWasOn = false, glHist = null;
function ensureGamelog(liveDir) {
  const on = glOn();
  // switched back on: read the current log again from the top (lines already read are skipped by their time)
  if (on && !glWasOn && (glStarted || gameLog.pos > 0)) { gameLog.pos = 0; gameLog.partial = ''; gameLog.dec = null; gamelog.liveReset(); }
  glWasOn = on;
  if (glStarted && on && liveDir) { const h = CUSTOM.options.gameLogHistory !== false; if (h && glHist === false) gamelog.startBackfill(liveDir); glHist = h; }
  if (glStarted || !on) return;
  glStarted = true; glHist = CUSTOM.options.gameLogHistory !== false;
  gamelog.start({ liveDir, history: CUSTOM.options.gameLogHistory !== false, file: MOCK ? path.join(HERE, 'cache', 'gamelog-mock.json') : undefined,
    onChange: v => { state.log.gl = v; dirty = true; }, log });
}
// commodity codes -> names come with the mining data (Update mining data)
const locateMark = (m, hint, marks) => { const d = require('./places').load(); return d && d.map ? require('./route').locate(m, d, hint, marks, HAUL.spots) : null; };
const commodityName = g => { if (!COMMOD) COMMOD = ((require('./mining').load() || {}).commodities) || {}; return COMMOD[g] || null; };
process.on('exit', () => { if (glStarted) try { gamelog.flush(); } catch { } });   // only after start() loaded the saved file, or an empty set would replace it

// ---------- Game.log follower: things the telemetry feed doesn't send (helmet on/off) ----------
// Helmet moves are logged as: <AttachmentReceived> Player[name] Attachment[<class>_<id>, <class>, <id>] ... Port[<port>]
// Port[Armor_Helmet] = on your head; anything else (hand, helmethook_attach on the hip, ...) = off.
const gameLog = { file: null, pos: 0, partial: '' };
function parseLogLines(text) {
  for (const line of text.split(/\r?\n/)) {
    if (line.includes('<Join PU>')) { const j = /^<[\dT:.Z-]+> \[Notice\] <Join PU> address\[[^\]]*\] port\[\d+\] shard\[([\w.-]{3,60})\]/.exec(line); if (j) shardNow = j[1]; }   // which game server: pins belong to it
    if (!line.includes('<AttachmentReceived>')) continue;
    const m = line.match(/Player\[([^\]]*)\] Attachment\[[^,]*, ([^,\]]+), [^\]]*\].*?Port\[([^\]]+)\]/);
    if (!m) continue;
    const [, player, cls, port] = m;
    if (!/helmet/i.test(cls) || /necksock|hair|visor/i.test(cls)) continue;
    const me = state.actor && state.actor.state && state.actor.state.player_name;
    if (me && player && player !== me) continue;
    const on = port === 'Armor_Helmet';
    if (state.log.helmet !== (on ? 'on' : 'off')) dirty = true;
    state.log.helmet = on ? 'on' : 'off'; state.log.helmetItem = cls; state.log.helmetPort = port;
  }
}
function followGameLog() {
  gameLog.caught = false;   // until this look has read it to the end
  const pick = pickChannel(); if (!pick) return;
  const f = path.join(SC_DIR, pick.ch, 'Game.log');
  ensureGamelog(path.join(SC_DIR, pick.ch));
  let st; try { st = fs.statSync(f); } catch { return; }
  if (gameLog.file !== f || st.size < gameLog.pos || gameLog.ino !== st.ino) {           // new channel or the game started a fresh log
    gameLog.file = f; gameLog.ino = st.ino; gameLog.caught = false; gameLog.pos = 0; gameLog.partial = ''; gameLog.dec = null; state.log.helmet = null; shardNow = ''; dirty = true; gamelog.liveReset();
  }
  gameLog.mtime = st.mtimeMs; if (st.size === gameLog.pos) { gameLog.caught = true; return; }
  const fd = fs.openSync(f, 'r');
  try {
    const len = Math.min(st.size - gameLog.pos, 8 << 20);   // 8 MB a pass: a huge log is caught up in small steps, the panel stays responsive
    const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, gameLog.pos); gameLog.pos += len; gameLog.caught = gameLog.pos >= st.size;
    if (!gameLog.dec) gameLog.dec = new (require('string_decoder').StringDecoder)('utf8');   // a letter cut at the 8 MB edge stays whole
    const text = gameLog.partial + gameLog.dec.write(buf);
    const cut = text.lastIndexOf('\n');
    gameLog.partial = cut >= 0 ? text.slice(cut + 1) : text;
    if (gameLog.partial.length > 1 << 20) gameLog.partial = '';   // a broken giant line is dropped
    const body = cut >= 0 ? text.slice(0, cut) : '';
    parseLogLines(body);
    if (glStarted && glOn()) try { gamelog.feed(body); } catch (e) { log('gamelog error:', e.message); }
  } finally { fs.closeSync(fd); }
}
setInterval(() => { if (!MOCK) try { followGameLog(); } catch (e) { log('Game.log read error:', e.message); } }, 700);

if (MOCK && opt('mock-log')) { let at = 0; setInterval(() => { try { const b = fs.readFileSync(opt('mock-log')); if (b.length > at) { ensureGamelog(null); gamelog.feed(b.toString('utf8', at)); at = b.length; } } catch { } }, 300); }   // tests: a log that grows

let shardNow = '';   // the game server you're on, from the log
// ---------- state ----------
const state = {
  connected: false, mock: MOCK, channel: null, canTrigger: false, actions: [],
  lastFrameAt: 0, events: [], gameRunning: null, // null = not checked yet
  dropped: false,                                 // you came out of quantum on the way (Aaron Halo...): nobody knows where
  arrived: null,                                  // { name, id, t } where your last quantum jump ended (the game doesn't name belts)
  pos: null,                                      // { r, t } how far from the middle of the system you were at your last /showlocation (metres)
  life: null,                                     // { is: 'DOWNED' | 'DEAD', t } from the game's events, null when up
  log: { helmet: null },                          // from Game.log: 'on' | 'off' | null (unknown)
  vehicle: null, weapons: null, actor: null, game: null, turret: null,
};
const SECTIONS = ['vehicle', 'weapons', 'actor', 'turret', 'game'];
let dirty = true;

const around = name => { try { return require('./places').around(name, require('./flags').scSystem(state)); } catch { return []; } };
const seenAt = {};             // when each section was last sent
let trip = null;               // the quantum jump going on: where to, and how far it still is
let contractKept = null;       // the game sends a contract's details once per revision, then only the revision number
function applyFrame(f) {
  const now = Date.now();
  for (const s of SECTIONS) {
    if (f[s] !== undefined) { state[s] = f[s]; seenAt[s] = now; dirty = true; }
    else if (state[s] && now - (seenAt[s] || 0) > 1000) { state[s] = null; dirty = true; }   // no longer sent: e.g. the ship after you stood up
  }
  const q = f.vehicle && f.vehicle.state && f.vehicle.state.quantum_travel, going = q && /_TRAVELING$/.test(q.state || '');
  if (going) {
    if (!trip || now - trip.at > 3000) { trip = { far: 0 }; if (state.arrived || state.pos || state.dropped) { state.arrived = state.pos = null; state.dropped = false; dirty = true; } }   // you left that place
    trip.at = now;
    if (q.destination && (q.destination.display_name || q.destination.id)) { trip.name = q.destination.display_name || q.destination.id; trip.id = q.destination.id; }
    if (q.remaining_distance_m > 0) { trip.left = q.remaining_distance_m; trip.far = Math.max(trip.far, trip.left); }
  } else if (trip && q) {   // out of quantum: arrived, unless you were stopped well short of it
    if (state.pos) { state.pos = null; dirty = true; }   // asked on the way: no longer where you are
    if (now - trip.at > 3000) { }   // you stood up on the way, or the link was gone: nobody knows how it ended
    else if (trip.name && !(trip.far > 0 && trip.left > trip.far * .05 && trip.left > 5e6)) { state.arrived = { name: trip.name, id: trip.id, t: now, near: around(trip.name) }; dirty = true; log('arrived by quantum'); }
    else if (trip.name) { state.dropped = true; dirty = true; log('came out of quantum on the way'); }
    trip = null;
  }
  const tc = f.actor && f.actor.state && f.actor.state.tracked_contract;
  if (tc && tc.details) contractKept = { rev: tc.revision, details: tc.details };
  else if (tc && contractKept && contractKept.rev === tc.revision) tc.details = contractKept.details;
  if (tc && tc.details && glStarted && glOn()) try { gamelog.tracked(tc.details); } catch (e) { log('gamelog error:', e.message); }
  if (f.events && f.events.events) {
    for (const e of f.events.events) {
      state.events.unshift({ t: now, type: e.type });
      const k = String(e.type || '').replace('GAME_EVENT_TYPE_ACTOR_', '');
      if (k === 'DOWNED' || k === 'DEAD') state.life = { is: k, t: now };
      else if (/^(SPAWN|RESPAWN|ENTER_SEAT|LEAVE_SEAT)$/.test(k)) state.life = null;   // up again
      if (/^(SPAWN|RESPAWN)$/.test(k)) { state.arrived = state.pos = trip = null; state.dropped = false; guide.forget(); }   // woke up somewhere else
    }
    state.events = state.events.slice(0, 8); dirty = true;
  }
  state.lastFrameAt = Date.now();
}

// ---------- gRPC over node:http2 ----------
let client = null;
function getClient() {
  if (client && !client.closed && !client.destroyed) return client;
  const me = client = http2.connect(GAME_ADDR);
  client.on('error', () => { });
  client.on('close', () => { if (client === me) client = null; });   // a late close of an old link must not drop the new one
  return client;
}
// 5.0: clients must send 'authorization: Bearer <passphrase>'. The game generates it and saves it in the
// profile (attributes.xml); it can also be typed into cache/passphrase.txt or passed with --passphrase.
function readPassphrase() {
  const forced = opt('passphrase'); if (forced) return forced;
  try { const t = fs.readFileSync(path.join(HERE, 'cache', 'passphrase.txt'), 'utf8').trim(); if (t) return t; } catch { }
  const pick = pickChannel(); if (!pick) return '';
  try {   // user.cfg wins (we set it there), then the game-generated one in the profile
    const c = fs.readFileSync(path.join(SC_DIR, pick.ch, 'user.cfg'), 'utf8').match(/^\s*server\.game\.telemetry\.passphrase\s*=\s*(\S+)/m);
    if (c) return c[1];
  } catch { }
  try {
    const x = fs.readFileSync(path.join(SC_DIR, pick.ch, 'user', 'client', '0', 'Profiles', 'default', 'attributes.xml'), 'utf8');
    const m = x.match(/<Attr name="[^"]*[Pp]assphrase[^"]*" value="([^"]*)"/);
    return m ? m[1] : '';
  } catch { return ''; }
}
function frameMsg(buf) { const h = Buffer.alloc(5); h.writeUInt32BE(buf.length, 1); return Buffer.concat([h, buf]); }

function grpcCall(method, reqType, resType, reqObj, { stream = false, onMsg, timeoutMs = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    let c; try { c = getClient(); } catch (e) { return reject(e); }
    const hdr = { ':method': 'POST', ':path': SVC + method, 'content-type': 'application/grpc', te: 'trailers' };
    const pass = readPassphrase(); if (pass) hdr.authorization = 'Bearer ' + pass;
    const req = c.request(hdr);
    let buf = Buffer.alloc(0), last = null, status = null, msg = '';
    const timer = stream ? null : setTimeout(() => { req.close(); reject(new Error('timeout')); }, timeoutMs);
    req.on('response', h => { if (h['grpc-status'] !== undefined) { status = h['grpc-status']; msg = h['grpc-message'] || ''; } });
    req.on('trailers', h => { status = h['grpc-status']; msg = h['grpc-message'] || ''; });
    req.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 5) {
        const len = buf.readUInt32BE(1); if (len > 32e6) { buf = Buffer.alloc(0); req.close(); return reject(new Error('message too large')); }
        if (buf.length < 5 + len) break;
        const body = buf.subarray(5, 5 + len); buf = buf.subarray(5 + len);
        try { last = pb.decodeMessage(schema, resType, body); if (onMsg) onMsg(last); } catch (e) { log('decode error', e.message); }
      }
    });
    req.on('end', () => { clearTimeout(timer); if (status && status !== '0') reject(new Error('grpc ' + status + ' ' + (() => { try { return decodeURIComponent(msg); } catch { return msg; } })())); else resolve(last); });
    req.on('error', e => { clearTimeout(timer); reject(e); });
    req.on('close', () => { clearTimeout(timer); reject(new Error('closed')); });   // ended without saying so: the loop connects again (no effect after a normal end)
    req.end(frameMsg(pb.encodeMessage(schema, reqType, reqObj || {})));
  });
}
const T = n => '.sc.game.telemetry.v1.' + n;

let lastWhy = '';
// the game's list of actions it can do itself (5.0 telemetry); fetched when the stream connects and again after a game start
let actRetry = null;
let holdable = new Set();   // actions the game lets us hold; holding any other one is refused
async function refreshActions() {
  if (actRetry) { clearTimeout(actRetry); actRetry = null; }   // only one retry timer at a time
  if (!schema || !canTrigger || state.actions.length || MOCK) return;
  try {
    const r = await grpcCall('ListTriggerableActions', T('ListTriggerableActionsRequest'), T('ListTriggerableActionsResponse'), {});
    state.actions = (r && r.actions || []).map(a => a.action_name); dirty = true;
    holdable = new Set((r && r.actions || []).filter(a => a.holdable).map(a => a.action_name));
    log('Game offers', state.actions.length, 'touch actions');
    if (!state.actions.length && state.gameRunning) actRetry = setTimeout(refreshActions, 5000);   // empty list: the game isn't ready yet
  } catch { if (state.gameRunning) actRetry = setTimeout(refreshActions, 5000); }   // game not ready yet: try again
}
async function streamLoop() {
  for (;;) {
    ensureSchema(); ensureBindings();
    if (schema) {
      try {
        if (canTrigger && !state.actions.length) await refreshActions();
        await grpcCall('TelemetryStream', T('TelemetryStreamRequest'), T('TelemetryStreamResponse'), {}, {
          stream: true,
          onMsg: f => { if (!state.connected) { state.connected = true; dirty = true; log('Connected to Star Citizen telemetry'); } applyFrame(f); },
        });
      } catch (e) { const why = String(e.code || e.message); if (why !== lastWhy) { lastWhy = why; if (state.gameRunning) log('Telemetry not available:', why); } }
    }
    if (state.connected) { log('Telemetry stream ended'); }
    state.connected = false; state.actions = []; dirty = true; trip = null; state.life = null;   // the contract text is kept: the game doesn't send it again after a short drop
    if (client) { try { client.close(); } catch { } client = null; }
    await new Promise(r => setTimeout(r, 3000));
  }
}

// Actions we never send from a touch screen.
const BLOCKED = new Set(['v_self_destruct', 'v_eject', 'v_emergency_exit']);
// what the game answers, in plain words
const WHY = {
  RATE_LIMITED: 'Too many presses: wait a second', MAP_INACTIVE: 'Not available right now (wrong seat, or not in a ship)',
  FILTERED: 'The game is blocking this right now (menu, loading or cutscene)', UNKNOWN_ACTION: "This game version doesn't have this action",
  HOLD_NOT_ALLOWED: "The game doesn't allow holding this one: tap it", FAILED: "The game couldn't do that right now",
  GAME_HAS_NO_BUTTON_API_YET: "This game version can't be pressed directly: it needs a key" };
async function trigger(action, holdMs) {
  let r; apiBusy = true; try { r = await triggerNow(action, holdMs); }
  catch (e) { r = { ok: false, status: 'ERROR', message: /grpc 16/.test(e.message) ? 'The game refused the telemetry passphrase' : /grpc 8/.test(e.message) ? WHY.RATE_LIMITED
    : /grpc (7|9|12)/.test(e.message) ? 'Switch on Game Telemetry Actions in the game (Options, Comms tab)' : 'The game did not answer (' + e.message + ')' }; }
  apiBusy = false;
  if (!r.ok && WHY[r.status]) r.message = WHY[r.status];
  return r;
}
async function triggerNow(action, holdMs) {
  if (BLOCKED.has(action)) return { ok: false, status: 'BLOCKED_BY_PANEL' };
  if (MOCK) { mockAction(action); return { ok: true, status: 'MOCK_API' }; }
  if (!canTrigger) return { ok: false, status: 'GAME_HAS_NO_BUTTON_API_YET' };
  if (state.actions.length && !state.actions.includes(action)) return { ok: false, status: 'UNKNOWN_ACTION' };
  const req = { action_name: action }; if (holdMs) req.hold_ms = Math.max(0, Math.min(10000, Math.round(Number(holdMs) || 0)));   // never negative (would hang the encoder)
  const r = await grpcCall('TriggerGameAction', T('TriggerGameActionRequest'), T('TriggerGameActionResponse'), req, { timeoutMs: 4000 + (req.hold_ms || 0) });
  const st = (r && r.status) || 'UNSPECIFIED';
  return { ok: /_OK$/.test(st), status: st.replace('TRIGGER_GAME_ACTION_STATUS_', ''), message: r && r.message };
}

// ---------- mock data for testing without the game ----------
let mockT = 0;
const mockShip = { gear: 'DEPLOYED', lights: false, mode: 'SCM', qt: false, decoupled: false, power: true };
function mockAction(a) {
  if (a === 'v_toggle_landing_system') mockShip.gear = mockShip.gear === 'DEPLOYED' ? 'RETRACTED' : 'DEPLOYED';
  if (a === 'v_lights') mockShip.lights = !mockShip.lights;
  if (a === 'v_master_mode_cycle') mockShip.mode = mockShip.mode === 'SCM' ? 'NAVIGATION' : 'SCM';
  if (a === 'v_ifcs_vector_decoupling_toggle') mockShip.decoupled = !mockShip.decoupled;
  if (a === 'v_power_toggle') mockShip.power = !mockShip.power;
  log('MOCK action', a);
}
function mockLoop() {
  state.connected = true; state.canTrigger = true; channel = 'MOCK';
  // HAULING page preview: a made-up log (tests/fake), read fresh each start
  try { const smp = path.join(HERE, 'tests', 'fake', 'gamelog-sample.log');
    if (fs.existsSync(smp)) { try { fs.unlinkSync(path.join(HERE, 'cache', 'gamelog-mock.json')); } catch { } ensureGamelog(null); gamelog.feed(fs.readFileSync(smp, 'utf8')); } } catch (e) { log('mock gamelog:', e.message); }
  state.actions = JSON.parse(fs.readFileSync(path.join(HERE, 'mock-actions.json'))).map(a => a.action_name);
  setInterval(() => {
    mockT += 0.1; state.log.helmet = Math.floor(mockT / 6) % 2 ? 'off' : 'on';
    // cycle through situations every 12 s so every page gets exercised
    const argv = k => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').slice(k.length + 3);
const MOCK_SHIP = argv('mock-ship') || 'DRAK_Cutlass_Black', MOCK_SHIP_NAME = argv('mock-ship-name'), MOCK_HULL_CYCLE = process.argv.includes('--mock-hull-cycle');
const MOCK_ROLE = (argv('mock-role') || 'PILOT').toUpperCase();   // --mock-role=gunner | crew
const MOCK_ENDS = Date.now() + 47 * 60e3;
const phases = ['ON_FOOT', 'FLIGHT', 'QUANTUM_NAVIGATION', 'COMBAT', 'MINING', 'SALVAGE'];
    const phase = phases[Math.floor(mockT / 12) % phases.length];
    const seated = phase !== 'ON_FOOT';
    const qtState = phase === 'QUANTUM_NAVIGATION' ? (mockT % 12 < 4 ? 'ALIGNING' : 'TRAVELING') : 'IDLE';
    applyFrame({
      vehicle: seated ? { state: {
        // --mock-ship=CRUS_Star_Runner tests another ship; --mock-ship-name="..." a renamed ship; hull drifts 100% -> 10% so colours can be checked
        name: MOCK_SHIP_NAME || MOCK_SHIP, class_name: MOCK_SHIP, manufacturer: 'Test', type: 'VEHICLE_TYPE_SPACESHIP',
        lights_enabled: mockShip.lights, health: MOCK_HULL_CYCLE ? 1 - 0.9 * ((mockT % 30) / 30) : 0.87,
        doors: { open_state: 'DOOR_OPEN_STATE_CLOSED', lock_state: 'DOOR_LOCK_STATE_LOCKED' },
        annunciators: { pwr: 'ANNUNCIATOR_STATE_NOMINAL', wpn: 'ANNUNCIATOR_STATE_NOMINAL', thr: 'ANNUNCIATOR_STATE_NOMINAL', shld: Math.sin(mockT) > 0.8 ? 'ANNUNCIATOR_STATE_MINOR_FLASHING' : 'ANNUNCIATOR_STATE_NOMINAL', cool: 'ANNUNCIATOR_STATE_NOMINAL', qdrv: 'ANNUNCIATOR_STATE_OFF', radr: 'ANNUNCIATOR_STATE_NOMINAL', prox: 'ANNUNCIATOR_STATE_OFF', hit: 'ANNUNCIATOR_STATE_OFF', misl: 'ANNUNCIATOR_STATE_OFF' },
        flight: {
          state: { is_landed: false, gear: 'VEHICLE_COMPONENT_DEPLOYMENT_STATE_' + mockShip.gear },
          settings: { ifcs_coupled: { enabled: true, active: !mockShip.decoupled }, ifcs_esp: { enabled: true, active: true }, ifcs_g_safe: { enabled: true, active: true }, ifcs_proximity_assist: { enabled: true, active: false }, ifcs_speed_limiter: { enabled: true, active: true },
            ifcs_cruise_mode: { enabled: true, active: false }, ifcs_proximity_assist_landing: { enabled: true, active: true }, ifcs_gravity_compensation: { enabled: true, active: true }, ifcs_wind_compensation: { enabled: true, active: false } },
          instruments: { speed: 180 + 60 * Math.sin(mockT / 3), radar_altitude: 640 + 200 * Math.sin(mockT / 4), atmospheric_density: 0.82, hydrogen_fuel: 0.72, quantum_fuel: 0.55, g_meter: { current: 1.2 + Math.sin(mockT), max: 9 }, boost: { engaged: false, output: 0, reserves: 0.9 }, altitude: 12500, heading: (mockT * 10) % 360, vertical_speed_indicator: 3.2 },
        },
        power: { powerplants: mockShip.power, engines: mockShip.power, weapons: true, coolers: true, life_support: true, shield_generators: true, shield_emitters: true, sensors: true },
        shields: { level: 0.9, faces: [0.95, 0.9, 0.6 + 0.3 * Math.sin(mockT), 0.85, 0.7, 0.25] },
        master_mode: { mode: 'VEHICLE_MASTER_MODE_' + (phase === 'QUANTUM_NAVIGATION' ? 'NAVIGATION' : mockShip.mode), spooled: true },
        quantum_travel: { state: 'QUANTUM_TRAVEL_STATE_' + qtState, spool_ratio: Math.min(1, (mockT % 12) / 4), calibration_ratio: Math.min(1, (mockT % 12) / 3),
          destination: { display_name: 'Port Tressler' }, eta_seconds: qtState === 'TRAVELING' ? 12 - (mockT % 12) : undefined, remaining_distance_m: 8.4e9 },
      } } : {},
      weapons: seated ? { preset_name: 'All guns', weapons: [{ name: 'CF-337 Panther', is_powered: true, ready_to_fire: true, contained_in_preset: true }, { name: 'CF-337 Panther', is_powered: true, ready_to_fire: true, contained_in_preset: true }, { name: 'M5A Cannon', is_powered: true, ready_to_fire: false, contained_in_preset: true }, { name: 'Ardor Turret', is_powered: false, ready_to_fire: false, contained_in_preset: false }], countermeasures: [{ type: 'COUNTERMEASURE_TYPE_DECOY', amount: 18 }, { type: 'COUNTERMEASURE_TYPE_NOISE', amount: 6 }] } : {},
      actor: {
        vitals: { health: { current: 92, max: 100 }, oxygen: { current: 80, max: 100 }, hunger: { current: 64, max: 100 }, thirst: { current: 41, max: 100 }, body_temperature: { current: 37, max: 100 }, heart_rate: 72 + 10 * Math.sin(mockT), gravity: seated ? 0 : 1, pressure: 1 },
        state: { locomotion: seated ? 'ACTOR_LOCOMOTION_STATE_SEATED' : 'ACTOR_LOCOMOTION_STATE_ON_FOOT', crew_role: seated ? 'ACTOR_CREW_ROLE_' + MOCK_ROLE : 'ACTOR_CREW_ROLE_UNSPECIFIED', seat_name: seated ? (MOCK_ROLE === 'PILOT' ? 'Pilot' : 'Top Turret') : '', uec_balance: 1250000,
          operator_mode: seated ? 'ACTOR_OPERATOR_MODE_' + phase : undefined, crime_stat: 0, player_name: 'TestPilot',
          location: { hierarchy: [{ display_name: 'Stanton' }, { display_name: 'microTech' }, { display_name: 'New Babbage' }], armistice_zone: !seated, jurisdiction: { display_name: 'microTech' } },
          tracked_contract: { revision: 1, details: { ends_at_unix_ms: MOCK_ENDS, title: 'Cargo haul: Port Tressler', current_objective: { text: 'Deliver 32 SCU to Port Tressler' }, objectives_completed: 1, objectives_total: 3 } } },
        environment: { external_temperature: -12, breathable_atmosphere: !seated },
      },
      game: { state: 'GAME_STATE_IN_GAME', debug: { fps: 92 + 5 * Math.sin(mockT), network: { ping_ms: 48, packet_loss_percent: 1.4 }, server: { fps: 28, hitch_count: 2 }, shard_name: 'US-East 1b' } },
    });
  }, 100);
}

// ---------- web server ----------
const clients = new Set();
let deckSurface = null;   // what the panel shows that the Stream Deck can tap (deck-relay.js)

// ---------- pins: places to find again, and the way back ----------
const pins = require('./pins'), { Guide, place } = require('./guide'), eye = new (require('./eye').Eye)(log);
pins.load(MOCK ? path.join(HERE, 'cache', 'pins-mock.json') : undefined);
const system = () => require('./flags').scSystem(state), placesData = () => require('./places').load(), guideReads = () => CUSTOM.options.guideRead === true && CUSTOM.options.pins !== false;
let mockEye = null;   // tests (--mock-eye): a made-up reading, 700 m from where the last pin was left, closing in
if (MOCK && args.includes('--mock-eye')) { let n = 0; mockEye = () => { const x = 700 - 20 * n++, l = [532266, 472288 + Math.max(0, x), 708109]; return { root: [l[0] + 12850457093, l[1], l[2]], rows: [l], cam: [0, 0, 20] }; }; }
const guide = new Guide({ now: Date.now, state: () => state, places: placesData, system, reading: guideReads, log,
  eye: () => MOCK ? Promise.resolve(mockEye && mockEye()) : state.gameRunning ? eye.look() : (eye.why = 'front', Promise.resolve(null)), why: () => MOCK ? 'unreadable' : eye.why,
  changed: () => { state.guide = guide.out; dirty = true; } });
setInterval(() => { if (guide.pin) try { if (CUSTOM.options.pins === false || state.gameRunning === false) guide.stop(); else guide.tick(); } catch (e) { log('guide:', e.message); } }, 250).unref();
const pinsMoved = () => { state.log.pins = (state.log.pins || 0) + 1; dirty = true; };
let lastShip = null;   // what you last sat in: the name for a SHIP or VEHICLE pin
setInterval(() => {
  const v = state.vehicle && state.vehicle.state, seated = /SEATED$/.test(state.actor && state.actor.state && state.actor.state.locomotion || '');
  if (v && seated && v.class_name && (!lastShip || lastShip.c !== v.class_name)) lastShip = { c: v.class_name, name: /_\d{6,}$|^[A-Z]{3,5}_/.test(v.name || '') ? '' : String(v.name || ''), ground: /GROUND|GRAVLEV|WHEEL|TRACK/i.test(v.type || '') };
}, 2000).unref();
setInterval(() => {   // wiped 30 minutes after you left the server they were made on
  if (state.gameRunning === null || !MOCK && !state.gameRunning && !gameLog.caught) return;   // not known, or no log to say when you left: never wipe on a guess
  if (!MOCK && !state.gameRunning) for (const k of new Set([shardNow, ''])) pins.left(k, gameLog.mtime, Date.now());
  if (pins.tick(Date.now(), MOCK ? 'mock_shard' : state.gameRunning ? (gameLog.caught ? shardNow : '') : null)) { if (guide.pin && !pins.find(guide.pin.id)) guide.stop(); pinsMoved(); }
}, 5000).unref();
let dropping = false;
async function dropPin() {   // the corner text when you allowed that (nothing is typed), else /showlocation
  if (dropping) return { ok: false, message: 'Already saving a pin' }; dropping = true;
  try {
    const sys = system(), pause = ms => new Promise(r => setTimeout(r, ms)), gen0 = guide.gen; let me = null, src = '';
    if (!placesData() || !placesData().map) await soon(require('./places').list().catch(e => log('places:', e.message)), 6000);   // needed to know the planet you stand on
    // a reading that can't be right has to come twice, here as well. Asked again every time: you may switch reading off meanwhile
    for (let i = 0, no = 0; i < 6 && !me && guideReads(); i++) {
      const r = MOCK ? mockEye && mockEye() : await eye.look(); if (!guideReads() || gen0 !== guide.gen) break;
      if (r) { const p = place(r, placesData(), sys); if (guide.fix({ ...p }, 'screen')) { me = p; src = 'screen'; } else await pause(400); }
      else if (MOCK || eye.why === 'front') break; else if (eye.wait) { for (let k = 0; k < 20 && eye.wait; k++) await pause(400); } else if (++no > 1) break;   // GUIDE is looking just now: after that
    }
    if (gen0 !== guide.gen) return { ok: false, message: 'Not saved: you moved meanwhile. Try again' };
    if (!me) {
      const r = await press(SHOW_LOC); if (!r.ok) return { ok: false, message: r.message || 'The game gave no position' };
      if (!MOCK && !lastXYZ) return { ok: false, message: 'The game gave no position' };
      me = guide.fromChat(MOCK ? [6469015532, -3793790989, 708162] : [lastXYZ.x, lastXYZ.y, lastXYZ.z], sys || (MOCK ? 'nyx' : '')); src = 'chat';
      if (gen0 !== guide.gen) return { ok: false, message: 'Not saved: you moved meanwhile. Try again' };
    }
    const near = require('./places').nearest({ x: me.root[0], y: me.root[1], z: me.root[2] }, me.sys), h = state.actor && state.actor.state && state.actor.state.location && state.actor.state.location.hierarchy || [], spot = h.length > 3 ? h[h.length - 1].display_name : '';
    const out = pins.add({ sys: me.sys, root: me.root, body: me.body, loc: me.loc, rough: me.rough, near: spot || me.body || me.by || (near && near.here ? near.here.name + (near.here.km > 1 ? ', ' + near.here.km.toLocaleString('en-US') + ' km' : '') : '') });
    if (out.ok) { log('pin saved from', src === 'screen' ? 'the corner text' : '/showlocation'); pinsMoved(); if (me.rough) out.message = src === 'screen' ? "Saved, but only roughly: the planet turns, and its own numbers in the corner couldn't be read" : "Saved, but planets turn: on the ground this only stays right with r_DisplayInfo 2 (see DIRECTIONS)"; }
    return out;
  } finally { dropping = false; }
}
async function pinAct(j) {
  const op = String(j.op || ''); if (CUSTOM.options.pins === false) return { ok: false, message: 'PINS is switched off (customizer, Options)' };
  if (op === 'drop') return dropPin();
  if (op === 'guide') { const p = pins.find(j.id); if (!p) return { ok: false, message: 'That pin is gone' }; if (!placesData() || !placesData().map) require('./places').list().then(() => guide.pin && guide.tick()).catch(e => log('places:', e.message)); guide.start(p); return { ok: true }; }
  if (op === 'stop') { guide.stop(); if (!dropping) eye.stop(); return { ok: true }; }
  if (op === 'update') return press(SHOW_LOC);
  if (op === 'reading') { if ((CUSTOM.options.guideRead === true) === (j.on === true)) return { ok: true }; CUSTOM = custom.save(HERE, { ...CUSTOM, options: { ...CUSTOM.options, guideRead: j.on === true } }, PAGES, true); dirtyLayout = true; if (!guideReads()) eye.stop(); else guide.nextLook = 0; return { ok: true }; }
  const ship = lastShip && (lastShip.name || itemName('vehicle_name' + lastShip.c.replace(/_\d{5,}$/, '')) || lastShip.c.replace(/_\d{5,}$/, '').split('_').slice(1).join(' '));
  const out = pins.act(op, op === 'type' ? { ...j, suggest: lastShip && (j.type === 'vehicle' ? lastShip.ground : j.type === 'ship' && !lastShip.ground) ? ship : '' } : j);
  if (out.ok) { if (guide.pin && guide.pin.id === j.id) { const p = pins.find(j.id); if (p) guide.pin = p; else guide.stop(); } pinsMoved(); } return out;
}
// ---------- hauling: the best order ----------
const HAUL_FILE = path.join(HERE, 'cache', MOCK ? 'haul-mock.json' : 'haul.json'); let HAUL = { used: 0, caps: {}, from: {}, to: {}, spots: [], ship: null };
try { const h = JSON.parse(fs.readFileSync(HAUL_FILE, 'utf8')); HAUL = { used: Math.max(0, Number(h.used) || 0), caps: Object.assign(Object.create(null), h.caps), from: Object.assign(Object.create(null), h.from), to: Object.assign(Object.create(null), h.to), spots: (Array.isArray(h.spots) ? h.spots : []).filter(s => s && Array.isArray(s.p) && s.p.length === 3 && s.p.every(Number.isFinite) && typeof s.name === 'string').slice(-100), ship: h.ship && typeof h.ship.c === 'string' ? { c: h.ship.c.slice(0, 80), name: String(h.ship.name || '').slice(0, 80) } : null }; } catch { }
const saveHaul = () => { try { fs.mkdirSync(path.dirname(HAUL_FILE), { recursive: true }); fs.writeFileSync(HAUL_FILE + '.tmp', JSON.stringify(HAUL)); fs.renameSync(HAUL_FILE + '.tmp', HAUL_FILE); } catch (e) { log('haul settings:', e.message); } };
// a download the page shouldn't wait for: goes on without it after a moment, and the page asks again when it is there
function soon(p, ms) { let late = false; return Promise.race([p.then(v => { if (late) { state.log.pl = (state.log.pl || 0) + 1; dirty = true; } return v; }), new Promise(r => setTimeout(() => { late = true; r(null); }, ms))]); }
async function haulPlan(j) {
  if (lastShip && !lastShip.ground && (!HAUL.ship || HAUL.ship.c !== lastShip.c)) { HAUL.ship = { c: lastShip.c, name: lastShip.name }; saveHaul(); }   // the ship you haul with: not the bike you just rode, and kept over a restart
  if (!glOn()) return { ok: false, message: 'Reading the game log is switched off' };
  if (!glStarted) return { ok: false, message: 'Still reading the game log' };
  if ((!placesData() || !placesData().map) && CUSTOM.options.placeList !== false) await soon(require('./places').list().catch(e => log('places:', e.message)), 2500);   // first: the log's positions need it
  let g = gamelog.summary(commodityName, locateMark); const num = v => Math.max(0, Math.min(100000, Math.round(Number(v)) || 0)), ship = HAUL.ship && require('./parts').clean(HAUL.ship.c) || '', ids = new Set(g.contracts.map(c => c.id));
  if (j.cap !== undefined) { if (num(j.cap)) HAUL.caps[ship || 'any'] = num(j.cap); else delete HAUL.caps[ship || 'any']; }   // down to 0 = back to what the ship holds as sold
  if (j.used !== undefined) HAUL.used = num(j.used);
  const toKey = (c, at) => c + '|' + String(at || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80);
  if (j.c && ids.has(j.c) && j.at) { const f = String(j.to || '').replace(/[<>"\u0000-\u001f]/g, '').slice(0, 60), k = toKey(j.c, j.at); if (f) HAUL.to[k] = f; else delete HAUL.to[k]; }
  else if (j.c && ids.has(j.c)) { const f = String(j.from || '').replace(/[<>"\u0000-\u001f]/g, '').slice(0, 60), k = j.o ? j.c + '|' + String(j.o).slice(0, 120) : j.c; if (!j.o) for (const x of Object.keys(HAUL.from)) if (x.startsWith(j.c + '|')) delete HAUL.from[x]; if (f) HAUL.from[k] = f; else delete HAUL.from[k];
    const c = g.contracts.find(x => x.id === j.c); if (f && f !== '-' && !j.o && c && c.pickSpot) { HAUL.spots = HAUL.spots.filter(s => s.p.join() !== c.pickSpot.join()); HAUL.spots.push({ p: c.pickSpot, name: f }); delete HAUL.from[k]; g = gamelog.summary(commodityName, locateMark); pinsMoved(); } }   // told once: this spot is known from now on
  if (ids.size && (MOCK || gameLog.caught) && !g.backfill.running) for (const k of Object.keys(HAUL.from)) if (!ids.has(k.split('|')[0])) delete HAUL.from[k]; if (ids.size && (MOCK || gameLog.caught) && !g.backfill.running) for (const k of Object.keys(HAUL.to)) if (!ids.has(k.split('|')[0])) delete HAUL.to[k];
  if (j.cap !== undefined || j.used !== undefined || j.c) saveHaul();
  const sold = ship && CUSTOM.options.shipParts !== false ? await soon(require('./parts').cargo(ship).catch(() => null), 2500) : null, own = HAUL.caps[ship || 'any'], cap = own === undefined ? sold : own;
  const picksOf = c => c.obj.filter(x => x.kind === 'pick' && !x.done && x.at), fromOf = (c, o) => { const f = HAUL.from[c.id + '|' + o.id] || !(c.dark && o.fromAt) && HAUL.from[c.id]; if (f) return f === '-' ? '' : f; if (c.pickUnknown || c.dark && !o.fromAt) return 'Pick-up not known'; const ps = picksOf(c); return o.fromAt ? (ps.some(x => x.at === o.fromAt) ? o.fromAt : '') : (ps[0] || {}).at || ''; };   // its pick-up is ticked off: it is aboard
  const loads = g.contracts.flatMap(c => { const ps = picksOf(c), pl = n => (ps.find(x => x.at === n) || {}).place, l = c.obj.filter(o => o.kind === 'drop' && !o.done).map(o => { const to = HAUL.to[toKey(c.id, o.at)]; return { c: c.id, o: o.id, what: o.what, scu: Math.max(0, o.scu - (o.have || 0)), at: o.at, to: to || o.at, toPlace: to ? undefined : o.place, from: fromOf(c, o), fromPlace: pl(fromOf(c, o)), title: c.title, picks: ps.map(x => x.at), sure: ps.length < 2 || !!o.fromAt || !!HAUL.from[c.id] || !!HAUL.from[c.id + '|' + o.id] }; });
    // several pick-ups and no word on what comes from where: every one of them still has to be visited
    if (l.length && !HAUL.from[c.id]) for (const x of ps) if (!l.some(y => y.from === x.at)) l.push({ ...l[0], o: x.id, what: 'part of this load', scu: 0, visit: true, from: x.at, fromPlace: x.place }); return l; });
  const lh = state.actor && state.actor.state && state.actor.state.location && state.actor.state.location.hierarchy || [], known = require('./route').finder(placesData());   // the most exact of these that is a known place
  const here = [...lh.slice(1).reverse().map(x => x.display_name), state.pos && state.pos.here && state.pos.here.name, state.arrived && state.arrived.name, g.here && g.here.name].find(n => n && known(n, system())) || '';
  const plan = await require('./route').planSoon({ loads, cap: cap ? Math.max(0, cap - HAUL.used) : null, here, near: system(), places: placesData() });
  if (!plan) return haulPlan({});   // something changed meanwhile: all of it again, not half old and half new
  // places the list doesn't know, and the ones you filled in: tap to say where that is
  const where = []; for (const l of loads) if ((plan.lost.includes(l.to) || l.to !== l.at) && !where.some(w => w.c === l.c && w.at === l.at)) where.push({ c: l.c, at: l.at, to: l.to === l.at ? '' : l.to, title: l.title });
  const bodies = {}; for (const [s, m] of Object.entries(placesData() && placesData().map || {})) bodies[s] = m.bodies.map(b => b[0]).sort();
  return { ...plan, where, bodies, bare: g.contracts.filter(c => !c.obj.length).map(c => c.title), cap: cap || 0, used: HAUL.used, sold, ship: HAUL.ship ? !/^[A-Z]{3,5}_/.test(HAUL.ship.name) && HAUL.ship.name || ship.split('_').slice(1).join(' ') : '', here, noPlaces: !placesData() || !placesData().map,
    contracts: [...new Set(loads.map(l => l.c))].map(c => ({ c, title: loads.find(l => l.c === c).title, from: [...new Set(loads.filter(l => l.c === c).map(l => l.from).filter(Boolean))].join(' + '), ask: !HAUL.from[c] && loads.some(l => l.c === c && l.from === 'Pick-up not known'), picks: loads.find(l => l.c === c).picks, loads: loads.filter(l => l.c === c && !l.visit).map(l => ({ o: l.o, what: l.what, scu: l.scu, from: l.from, sure: l.sure })), scu: loads.filter(l => l.c === c).reduce((n, l) => n + l.scu, 0) })) };
}

function publicState() {
  const lv = layoutVersion; return { ...state, channel, canTrigger: MOCK || canTrigger, layoutVersion: lv, stale: state.connected && Date.now() - state.lastFrameAt > 5000 };
}
let layoutVersion = 0, lastActionsLen = -1;
setInterval(() => {
  if (dirtyLayout || state.actions.length !== lastActionsLen) { dirtyLayout = false; lastActionsLen = state.actions.length; layoutVersion++; dirty = true; }
  if (!dirty) return; dirty = false;
  const data = 'data: ' + JSON.stringify(publicState()) + '\n\n';
  for (const r of clients) sse(r, data);
}, 100); // 10 updates/s to the panel
setInterval(() => { for (const r of clients) sse(r, ': ping\n\n'); }, 15000);
// a frozen tab or sleeping tablet stops reading: past 1 MB waiting, drop it (it reconnects when it wakes) instead of buffering all night
function sse(r, data) { if (r.writableLength > 1e6) { clients.delete(r); try { r.destroy(); } catch { } return; } r.write(data); }

// an unexpected error answers 500 instead of leaving the page waiting for ever
const server = http.createServer((req, res) => handle(req, res).catch(e => { log('request error', (req.url || '').split('?')[0], e && e.stack || e); try { if (!res.headersSent) res.writeHead(500); res.end(); } catch { } }));
async function handle(req, res) {
  let url; try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }   // e.g. "//": a bad address must not stop the service
  // Only the panel page and the host window may act: block other websites (no CORS, custom header required,
  // and the Host header must be our loopback address to stop DNS-rebinding tricks).
  const hostOk = /^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '');
  // another website: it could never read an answer, now it doesn't even get one (your own address bar and the Edge Board are fine)
  if (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] !== 'navigate') { res.writeHead(403); return res.end(); }
  const acting = req.method !== 'GET' || /^\/api\/(tap|places|ship-parts|gamelog)$/.test(url.pathname);   // these can start a download
  if (!hostOk || (acting && req.headers['x-mfd'] !== '1')) { res.writeHead(403); return res.end('forbidden'); }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/mfd.html')) {
    let buf; try { buf = fs.readFileSync(path.join(HERE, 'mfd.html')); } catch { res.writeHead(404); return res.end('mfd.html is missing: unzip the panel again'); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "object-src 'none'; base-uri 'none'; frame-ancestors 'self' http://127.0.0.1:* http://localhost:*" });   // only pages on this PC may show it in a frame
    return res.end(buf);
  }
  if (req.method === 'GET' && url.pathname === '/ship-mfd.html') {   // the slide-over cockpit MFD
    let buf; try { buf = fs.readFileSync(path.join(HERE, 'ship-mfd.html')); } catch { res.writeHead(404); return res.end('ship-mfd.html is missing: unzip the panel again'); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "object-src 'none'; base-uri 'none'; frame-ancestors 'self' http://127.0.0.1:* http://localhost:*" });
    return res.end(buf);
  }
  if (req.method === 'GET' && url.pathname === '/api/places') {   // STASH: every station, city and outpost, per system
    (CUSTOM.options.placeList === false ? Promise.resolve(null) : require('./places').list()).catch(e => { log('places:', e.message); return null; }).then(stops => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify({ stops })); });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/ship-parts') {   // what the ship you sit in is sold with (Power, Diagnostics)
    const v = state.vehicle && state.vehicle.state, ask = CUSTOM.options.shipParts === false || !v ? Promise.resolve(null) : require('./parts').get(v.class_name);   // the model, never the name you gave your ship
    ask.catch(() => null).then(parts => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify({ parts })); });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/mfd') {   // how each of its buttons reaches the game, and the guns' real names
    ensureBindings();
    let src = ''; try { src = fs.readFileSync(path.join(HERE, 'ship-mfd.html'), 'utf8'); } catch { }
    const names = new Set([...custom.actionsUsed(CUSTOM), ...(src.match(/\bv_[a-z0-9_]+[a-z0-9]\b/g) || [])]);
    for (const k of ['weapons', 'engine', 'shields']) for (const d of ['increase', 'decrease', 'max', 'min']) names.add('v_engineering_assignment_' + k + '_' + d);
    names.add('v_engineering_assignment_reset');
    const guns = {}; for (const w of state.weapons && state.weapons.weapons || []) { const n = itemName(w.name); if (n) guns[w.name] = n; }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ routes: Object.fromEntries([...names].map(n => [n, routeFor(n)])), names: guns }));
  }
  // ship pictures: only plain file names from icons/ships
  const sm = req.method === 'GET' && url.pathname.match(/^\/ships\/([a-z0-9_]+-(?:top|side)\.webp|index\.json)$/);
  if (sm) {
    try {
      const buf = fs.readFileSync(path.join(HERE, 'icons', 'ships', sm[1]));
      res.writeHead(200, { 'content-type': sm[1].endsWith('.json') ? 'application/json' : 'image/webp', 'cache-control': sm[1].endsWith('.json') ? 'no-store' : 'max-age=86400' });
      return res.end(buf);
    } catch { res.writeHead(404); return res.end(); }
  }
  // text reader for the SCAN buttons: tesseract.js files from vendor/tesseract (fixed names only), the parser, the last crop
  const vm = req.method === 'GET' && url.pathname.match(/^\/vendor\/tesseract\/(tesseract\.min\.js|worker\.min\.js|tesseract-core-simd-lstm\.wasm\.js|eng\.traineddata)$/);
  if (vm) {
    try { const buf = fs.readFileSync(path.join(HERE, 'vendor', 'tesseract', vm[1]));
      res.writeHead(200, { 'content-type': vm[1].endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/octet-stream', 'cache-control': 'max-age=86400' }); return res.end(buf); }
    catch { res.writeHead(404); return res.end(); }
  }
  // digit shapes for the refinery number reader: learned ones in cache/, else the seed shipped with the panel
  if (req.method === 'GET' && url.pathname === '/ocr-digits.json') {
    let buf = null; for (const f of [path.join(HERE, 'cache', 'ocr-digits.json'), path.join(HERE, 'ocr-digits-seed.json')]) { try { buf = fs.readFileSync(f); break; } catch { } }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(buf || '{}');
  }
  if (req.method === 'POST' && url.pathname === '/api/ocr-digits') {
    if (req.headers['x-mfd'] !== '1') { res.writeHead(403); return res.end(); }
    let body = ''; req.on('data', c => { body += c; if (body.length > 200000) req.destroy(); });
    req.on('end', () => {
      let ok = false;
      try { const j = JSON.parse(body), out = {};
        for (const [d, list] of Object.entries(j)) { if (!/^\d$/.test(d) || !Array.isArray(list)) continue;
          out[d] = list.slice(-8).filter(v => Array.isArray(v) && v.length === 96 && v.every(n => typeof n === 'number' && n >= 0 && n <= 1)); }
        if (!Object.values(out).some(l => l.length)) throw new Error('empty');   // never save an empty set over the learned shapes
        fs.mkdirSync(path.join(HERE, 'cache'), { recursive: true });
        const f = path.join(HERE, 'cache', 'ocr-digits.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(out)); fs.renameSync(f + '.tmp', f); ok = true; } catch { }
      res.writeHead(ok ? 200 : 400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok }));
    });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/ocr-parse.js') {
    let buf; try { buf = fs.readFileSync(path.join(HERE, 'ocr-parse.js')); } catch { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(buf);
  }
  if (req.method === 'GET' && url.pathname === '/scan/last.png') {
    if (req.headers['x-mfd'] !== '1') { res.writeHead(403); return res.end(); }   // only the panel's own fetch (a web page can't send this header)
    // read once, then deleted: a snapshot of your screen is never left lying around
    try { const buf = fs.readFileSync(SCAN_PNG); fs.rmSync(SCAN_PNG, { force: true }); res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); return res.end(buf); }
    catch { res.writeHead(404); return res.end(); }
  }
  if (req.method === 'GET' && url.pathname === '/api/scan/boxes') {
    let bx = {}; try { bx = JSON.parse(fs.readFileSync(SCAN_BOXES, 'utf8')); } catch { }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify(Object.fromEntries(Object.keys(bx).map(k => [k, true]))));
  }
  if (req.method === 'POST' && url.pathname === '/api/scan') {
    let body = ''; req.on('data', d => { body += d; if (body.length > 500) req.destroy(); });
    req.on('end', () => { let kind = 'refinery', mode = 'draw'; try { const j = JSON.parse(body || '{}'); kind = ['ore', 'item', 'refinery'].includes(j.kind) ? j.kind : j.kind === 'inventory' ? 'ore' : 'refinery'; mode = j.mode === 'capture' ? 'capture' : 'draw'; } catch { }
      runSnip(kind, mode).then(out => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); }); });
    return;
  }
  if (req.method === 'GET' && ['/shared.js', '/flags.js', '/pins-ui.js', '/deck-relay.js'].includes(url.pathname)) {
    let buf; try { buf = fs.readFileSync(path.join(HERE, url.pathname.slice(1))); } catch { res.writeHead(404); return res.end(); }   // a missing file (partial copy) must not leave the page waiting
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(buf);
  }
  // Stream Deck relay: the panel says what can be tapped on it now; the deck's taps are passed back to the panel
  if (req.method === 'POST' && (url.pathname === '/api/deck/surface' || url.pathname === '/api/deck/tap')) {
    if (req.headers['x-mfd'] !== '1') { res.writeHead(403); return res.end(); }
    let body = ''; req.on('data', c => { body += c; if (body.length > 200000) req.destroy(); });
    req.on('end', () => {
      let j = null; try { j = JSON.parse(body || '{}'); } catch { }
      if (j && url.pathname === '/api/deck/surface') {
        // Edge and window both open: the deck follows ONE panel: the window when "where" is monitor, else the Edge page
        const now = Date.now(), s = { ...j, at: now }, cur = deckSurface && now - deckSurface.at < 8000 ? deckSurface : null;
        const wantWin = CUSTOM.display.where === 'monitor', fits = x => !!x.win === wantWin;
        if (!cur || cur.id === s.id || (fits(s) && !fits(cur))) deckSurface = s;
      }
      else if (j && !(deckSurface && Date.now() - deckSurface.at < 8000)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":false,"message":"no panel open"}'); }
      else if (j) { const msg = 'event: decktap\ndata: ' + JSON.stringify({ to: deckSurface.id, i: j.i, label: j.label, page: j.page, next: j.next, prev: j.prev, auto: j.auto, nextBox: j.nextBox, seq: typeof j.seq === 'number' ? j.seq : undefined, key: typeof j.key === 'string' ? j.key.slice(0, 5) : undefined }) + '\n\n'; for (const r of clients) sse(r, msg); }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}');
    });
    return;
  }
  // Stream Deck plugin (streamdeck/): live flags, the button list, key pictures. Read-only; presses use /api/press like the panel.
  if (req.method === 'GET' && url.pathname.startsWith('/api/deck')) {
    if (req.headers['x-mfd'] !== '1') { res.writeHead(403); return res.end(); }   // only the plugin (a web page can't send this header)
    try {
      const deck = require('./deck');
      if (url.pathname === '/api/deck') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ ...deck.feed(HERE, state, CUSTOM), enabled: CUSTOM.display.streamDeck === true, layoutVersion, surface: deckSurface && Date.now() - deckSurface.at < 8000 ? deckSurface : null })); }
      if (url.pathname === '/api/deck/pages') { ensureBindings(); res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ pages: deck.pages(layoutWithRoutes()), layoutVersion })); }
      if (url.pathname === '/api/deck/buttons') { ensureBindings(); res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify(deck.buttons(layoutWithRoutes()))); }
      if (url.pathname === '/api/deck/image') {
        const q = { icon: (url.searchParams.get('icon') || '').slice(0, 60), label: (url.searchParams.get('label') || '').slice(0, 40), state: ['on', 'off', 'unknown', 'offline', 'good', 'warn', 'bad'].includes(url.searchParams.get('state')) ? url.searchParams.get('state') : 'unknown' };
        res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' }); return res.end(deck.image(HERE, state, CUSTOM, q));
      }
    } catch (e) { log('deck error', e.message); res.writeHead(500); return res.end(); }
    res.writeHead(404); return res.end();
  }
  if (req.method === 'GET' && url.pathname === '/icons.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    try { return res.end(fs.readFileSync(path.join(HERE, 'icons', 'icons.json'))); } catch { return res.end('{}'); }
  }
  if (req.method === 'GET' && url.pathname === '/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write('data: ' + JSON.stringify(publicState()) + '\n\n');
    clients.add(res); req.on('close', () => clients.delete(res));
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/state') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(publicState()));
  }
  if (req.method === 'GET' && url.pathname === '/api/layout') {
    ensureBindings();
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(layoutWithRoutes()));
  }
  if (req.method === 'POST' && (url.pathname === '/api/press' || url.pathname === '/api/setup-keys')) {
    let body = ''; req.on('data', d => { body += d; if (body.length > 1000) req.destroy(); });
    req.on('end', async () => {
      let out;
      try {
        const j = JSON.parse(body || '{}');
        out = url.pathname === '/api/press' ? await press(String(j.a || ''), j.phase || 'tap', j.ms) : await setupKeys(!!j.apply);
        if (url.pathname === '/api/press') log('press', String(j.a).replace(/[^\w.-]/g, '?').slice(0, 90), /^(up|down)$/.test(j.phase) ? j.phase : 'tap', '->', out.status);
      } catch (e) { out = { ok: false, status: 'ERROR', message: e.message }; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  if (req.method === 'GET' && (url.pathname === '/editor' || url.pathname === '/editor.html')) {
    let buf; try { buf = fs.readFileSync(path.join(HERE, 'editor.html')); } catch { res.writeHead(404); return res.end('editor.html is missing: unzip the panel again'); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "object-src 'none'; base-uri 'none'; frame-ancestors 'self' http://127.0.0.1:* http://localhost:*" });   // only pages on this PC may show it in a frame
    return res.end(buf);
  }
  // mining data (RS table + ores per place): read the saved copy; update only when the user presses Update
  if (req.method === 'GET' && url.pathname === '/api/mining') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify(require('./mining').load() || { missing: true }));
  }
  if (req.method === 'POST' && url.pathname === '/api/mining/update') {
    if (MINING_BUSY) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: false, message: 'already updating' })); }
    MINING_BUSY = true;
    if (CUSTOM.options.placeList !== false || CUSTOM.options.showLocation !== false) require('./places').update().catch(e => log('places:', e.message));
    require('./mining').update().then(r => { COMMOD = null; RECIPES = null; log('mining data updated', r.version, r.ores, 'ores', r.locations, 'places'); return r; },
      e => { log('mining data update failed:', e.message); return { ok: false, message: e.message }; })
      .then(r => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(r)); }).finally(() => { MINING_BUSY = false; });
    return;
  }
  // HAULING page data (contracts, stops, money, logbook) from the game log
  if (req.method === 'GET' && url.pathname === '/api/gamelog') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    if (!glOn()) return res.end(JSON.stringify({ off: true }));
    // ROUTE shows its stops in the best order
    haulPlan({}).then(p => (p.steps || []).map(s => ({ at: s.at, sys: s.sys, via: s.via, ids: s.drop.map(x => x.c + '|' + x.o), part: [...s.drop, ...s.load].some(x => x.part), lines: [...s.drop.map(x => ['drop', x]), ...s.load.map(x => ['pick', x])].map(([kind, x]) => ({ kind, scu: x.scu, what: x.what })) }))).catch(e => { log('haul order:', e.message); return []; }).then(order => res.end(JSON.stringify({ ...gamelog.summary(commodityName, locateMark), order }))).catch(e => { log('hauling page:', e.message); res.destroy(); });
    return;
  }
  // STASH page: refinery orders, ores, wanted minerals (stash.js) plus what the game log knows
  if (req.method === 'GET' && url.pathname === '/api/stash') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    const g = glOn() ? gamelog.summary(commodityName, locateMark) : null;
    return res.end(JSON.stringify({ ...stash.summary(g), blueprints: g ? g.bpList : [], here: g && g.here, gameLog: !!g }));
  }
  if (req.method === 'POST' && url.pathname === '/api/stash') {
    let body = ''; req.on('data', d => { body += d; if (body.length > 20000) req.destroy(); });
    req.on('end', () => { let out; try { const j = JSON.parse(body || '{}'); out = stash.act(String(j.op || ''), j); } catch (e) { out = { ok: false, message: e.message }; }
      if (out.ok) { state.log.st = (state.log.st || 0) + 1; dirty = true; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/pins') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ ...pins.list(Date.now()), reading: CUSTOM.options.guideRead === true, off: CUSTOM.options.pins === false })); }
  if (req.method === 'POST' && (url.pathname === '/api/pins' || url.pathname === '/api/haul-plan')) {
    let body = ''; req.on('data', d => { body += d; if (body.length > 4000) req.destroy(); });
    req.on('end', async () => { let out; try { const j = JSON.parse(body || '{}') || {}; out = url.pathname === '/api/pins' ? await pinAct(j) : await haulPlan(j); } catch (e) { out = { ok: false, message: e.message }; log('pins/haul:', e.message); }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/gamelog/tick') {   // tick a hauling line by hand (the game logs no partial deliveries)
    let body = ''; req.on('data', d => { body += d; if (body.length > 2000) req.destroy(); });
    req.on('end', () => { let ok = false; try { const j = JSON.parse(body || '{}'); ok = gamelog.setManual(String(j.c || '').slice(0, 80), String(j.o || '').slice(0, 120), !!j.on); } catch { }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok })); });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/custom') {
    ensureBindings();
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ custom: layoutWithRoutes(), defaults: custom.defaults(PAGES), catalog: custom.catalog(PAGES), grid: custom.GRID,
      sideCards: custom.SIDE_CARDS, headerItems: custom.HEADER_ITEMS, optionList: custom.OPTIONS, states: custom.STATES, gameRunning: state.gameRunning, channel, scDir: SC_DIR,
      hasCustom: fs.existsSync(path.join(HERE, 'custom.json')), exportFile: fs.existsSync(path.join(HERE, 'dist', 'sc-edge-mfd.icuewidget')) ? path.join(HERE, 'dist', 'sc-edge-mfd.icuewidget') : '' }));
  }
  if (req.method === 'GET' && url.pathname === '/api/actions') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify(listActions()));
  }
  if (req.method === 'GET' && url.pathname === '/api/screens') {    // the customizer's monitor list (name, size, main screen, the Edge)
    if (req.headers['x-mfd'] !== '1') { res.writeHead(403); return res.end(); }   // asks Windows (a PowerShell run): only the customizer's own fetch
    return listScreens().then(list => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(list)); });
  }
  if (req.method === 'GET' && url.pathname === '/api/display') {    // for the host window
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ ...CUSTOM.display, cursorSwap: CUSTOM.options.cursorSwap }));
  }
  if (req.method === 'POST' && ['/api/custom', '/api/custom/reset', '/api/export-icue', '/api/export-keys', '/api/open-folder'].includes(url.pathname)) {
    let body = ''; req.on('data', d => { body += d; if (body.length > 600000) req.destroy(); });
    req.on('end', async () => {
      let out;
      try {
        if (url.pathname === '/api/custom') { const d = JSON.parse(body || '{}'); if (d && d.options && d.options.guideRead === undefined) d.options.guideRead = CUSTOM.options.guideRead;   // not touched in the editor: what the panel says counts
          CUSTOM = custom.save(HERE, d, PAGES); if (!guideReads()) eye.stop(); out = { ok: true }; log('Customisation saved'); }
        else if (url.pathname === '/api/custom/reset') { custom.reset(HERE); CUSTOM = custom.load(HERE, PAGES); if (!guideReads()) eye.stop(); out = { ok: true }; log('Customisation reset to defaults'); }
        else if (url.pathname === '/api/export-icue') out = await require('./icue-export').build(HERE, PORT, log);
        else if (url.pathname === '/api/export-keys') { const pk = pickChannel(); out = pk ? require('./tools/export-sc-keys').exportKeys(SC_DIR, pk.ch, undefined, custom.actionsUsed(CUSTOM)) : { ok: false, message: 'Star Citizen not found' }; }
        else {   // show an exported file in Explorer (fixed paths only)
          const which = (JSON.parse(body || '{}').which === 'keys') ? path.join(HERE, 'share-keys', 'layout_SC_Edge_MFD_exported.xml') : path.join(HERE, 'dist', 'sc-edge-mfd.icuewidget');
          execFile(WINEXE.explorer, ['/select,', which]); out = { ok: true };
        }
        dirtyLayout = true;
      } catch (e) { out = { ok: false, message: e.message }; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/tap') {
    // ?type=down|move|up&x=..&y=..  (from mfd-host.ps1; loopback only)
    forwardTap({ type: url.searchParams.get('type'), x: url.searchParams.get('x'), y: url.searchParams.get('y') })
      .then(() => { res.writeHead(204); res.end(); })
      .catch(e => { res.writeHead(503); res.end(e.message); });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/action') {
    let body = ''; req.on('data', d => { body += d; if (body.length > 1000) req.destroy(); });
    req.on('end', async () => {
      let out;
      try { const j = JSON.parse(body || '{}'); out = await trigger(String(j.action || ''), j.hold_ms); }
      catch (e) { out = { ok: false, status: 'ERROR', message: e.message }; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  res.writeHead(404); res.end('not found');
}
server.listen(PORT, '127.0.0.1', () => log(`SC Edge MFD bridge on http://127.0.0.1:${PORT}/ ${MOCK ? '(MOCK DATA)' : ''}`));
server.on('error', e => { log('Server error:', e.message); process.exit(1); });

ensureBindings();
getSender(); // start the key sender now so the first tap is instant
checkGame();
if (MOCK) mockLoop(); else streamLoop();
process.on('exit', () => { if (sender) sender.stop(); eye.stop(); });
process.on('SIGINT', () => process.exit(0));
