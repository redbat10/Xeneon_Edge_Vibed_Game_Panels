// SC Edge MFD bridge: Star Citizen local telemetry (gRPC 127.0.0.1:2942) -> web page for the Xeneon Edge.
// No external packages. Run: node bridge.js [--mock] [--port 29430] [--sc-dir <folder with LIVE/PTU>] [--channel LIVE]
'use strict';
const http = require('http');
const http2 = require('http2');
const fs = require('fs');
const path = require('path');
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
    if (fs.existsSync(cache)) schema = JSON.parse(fs.readFileSync(cache));
    else {
      log('Reading telemetry schema from', pick.exe, '(one time per game patch)');
      const s = pb.loadSchema(pick.exe);
      schema = { messages: s.messages, enums: s.enums, services: s.services };
      fs.mkdirSync(path.dirname(cache), { recursive: true });
      fs.writeFileSync(cache, JSON.stringify(schema));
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
function getSender() { if (!sender || sender.ps.exitCode !== null) sender = new keys.KeySender(log); return sender; }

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
  return { grid: custom.GRID, pages, auto: CUSTOM.auto, side: CUSTOM.side, header: CUSTOM.header, options: CUSTOM.options, themes: CUSTOM.themes, display: CUSTOM.display };
}
// every game action with its in-game name and current key (for the customizer's action picker)
let actionList = null, actionListKey = '';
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
  const out = [];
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
function press(name, phase, ms) {
  if (phase === 'up' && routeFor(name) === 'key' && !holding.has(name)) earlyUp.set(name, Date.now());
  const run = () => pressNow(name, phase, ms);
  const p = keyQueue.then(run, run);
  keyQueue = p.catch(() => { });
  return p;
}
async function pressNow(name, phase, ms) {
  if (BLOCKED.has(name)) return { ok: false, status: 'BLOCKED_BY_PANEL' };
  const route = routeFor(name);
  if (route === 'api') {
    if (phase === 'down') { holding.set(name, { started: Date.now() }); return { ok: true, status: 'HOLDING' }; }
    let hold;
    if (phase === 'up') { const h = holding.get(name); holding.delete(name); hold = h ? Math.max(100, Date.now() - h.started) : undefined; }
    return trigger(name, hold);
  }
  if (route !== 'key') return { ok: false, status: 'NO_KEY', message: 'No key bound. Use Set up keys.' };
  const { combo, mode } = comboFor(name);
  const s = getSender();
  for (let i = 0; i < 40 && !s.ready; i++) await new Promise(r => setTimeout(r, 100));
  if (!s.ready) return { ok: false, status: 'KEY_SENDER_STARTING' };
  if (phase !== 'up' && KEY_TARGET !== '*') {
    const fg = (await s.foreground()).toLowerCase();
    if (!fg.startsWith(KEY_TARGET)) return { ok: false, status: 'GAME_NOT_IN_FRONT', message: 'Click into Star Citizen first (front window is ' + (fg || 'unknown') + ')' };
  }
  const wheel = combo.mouse === 'wu' || combo.mouse === 'wd';
  if (phase === 'down') {
    const old = holding.get(name);   // a second 'down' (lost lift, two fingers): let the first one go before holding again
    if (old) { holding.delete(name); clearTimeout(old.safety); if (old.wheelTimer) clearInterval(old.wheelTimer); else s.up(old.combo); }
    if (wheel) { s.down(combo); const t = setInterval(() => s.down(combo), 90); holding.set(name, { combo, wheelTimer: t }); }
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
  if (wheel) { s.down(combo); return { ok: true, status: 'KEY' }; }
  const hold = ms ? Math.max(30, Math.min(1500, Number(ms) || 0)) : keys.holdFor(mode, bindings.modes);
  await s.tap(combo, hold, keys.isDoubleTap(mode) ? 2 : 1);
  return { ok: true, status: 'KEY' };
}

function scRunning() {
  // null = couldn't tell (tasklist failed): the caller keeps what it knew, a hiccup must not read as "game closed"
  return new Promise(r => execFile('tasklist', ['/FI', 'IMAGENAME eq StarCitizen.exe', '/NH'], { windowsHide: true, timeout: 10000 }, (e, out) => r(e ? null : /StarCitizen\.exe/i.test(out || ''))));
}
// Is StarCitizen.exe running? (checked every 4 s; drives the MFD window showing/hiding)
function scExePath() {
  return new Promise(r => execFile('powershell.exe', ['-NoProfile', '-Command', '(Get-Process StarCitizen -ErrorAction SilentlyContinue | Select-Object -First 1).Path'], { windowsHide: true }, (e, out) => r((out || '').trim())));
}
let checking = false;
async function checkGame() {
  if (checking) return; checking = true;   // a slow tasklist must not overlap the next check
  let r; try { r = MOCK ? !args.includes('--mock-idle') : await scRunning(); } finally { checking = false; }
  if (r === null || r === state.gameRunning) return;
  state.gameRunning = r; dirty = true;
  if (r && !MOCK) {
    const exe = await scExePath();
    const m = exe.match(/\\([^\\]+)\\Bin64\\StarCitizen\.exe$/i);
    runningChannel = m ? m[1] : null;
    state.actions = []; schemaKey = ''; bindKey = ''; ensureSchema(); ensureBindings();
  }
  log('Star Citizen', r ? 'started' + (runningChannel ? ' (' + runningChannel + ')' : '') : 'closed');
}
setInterval(checkGame, 4000);

async function setupKeys(apply) {
  ensureBindings();
  if (!bindings) return { ok: false, message: 'Keybinds not loaded' };
  const names = custom.actionsUsed(CUSTOM).filter(n => !BLOCKED.has(n));
  const plan = keys.planBindings(bindings, names);
  if (!apply) return { ok: true, plan };
  if (await scRunning() !== false) return { ok: false, message: 'Close Star Citizen first, it overwrites keybinds when it exits.' };
  const pc = pickChannel(); if (!pc) return { ok: false, message: 'Star Citizen folder not found' };
  const r = keys.applyBindings(SC_DIR, pc.ch, plan);   // the same channel the plan was made from
  bindKey = ''; ensureBindings();
  log('Set up keys: added', r.count, 'binds; backup', r.backup);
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
    const pg = list.find(t => t.type === 'page' && String(t.url).includes(':' + PORT));
    if (!pg) throw new Error('MFD page not found in Chrome');
    const ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('cdp connect failed')); });
    ws.onclose = () => { if (cdp === ws) cdp = null; };
    return (cdp = ws);
  })().finally(() => { cdpConnecting = null; });
  return cdpConnecting;
}
async function cdpSend(method, params) { const ws = await cdpConnect(); ws.send(JSON.stringify({ id: ++cdpId, method, params })); }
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
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', path.join(HERE, 'snip.ps1'), '-Out', SCAN_PNG, '-Last', last, '-Title', title, ...extra],
      { timeout: 150000, windowsHide: true }, (err, stdout) => {
        scanBusy = false;
        let out; try { out = JSON.parse(String(stdout).trim().split(/\r?\n/).pop()); } catch { out = { ok: false, message: err ? err.message : 'no answer from the scan window' }; }
        if (out.ok && Array.isArray(out.rect)) { boxes[kind] = out.rect; try { fs.writeFileSync(SCAN_BOXES, JSON.stringify(boxes)); } catch { } out.v = Date.now(); }
        log('scan', kind, out.ok ? 'box ' + out.rect.join(',') : (out.cancelled ? 'cancelled' : out.message));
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
  if (on && !glWasOn && (glStarted || gameLog.pos > 0)) { gameLog.pos = 0; gameLog.partial = ''; gamelog.liveReset(); }
  glWasOn = on;
  if (glStarted && on && liveDir) { const h = CUSTOM.options.gameLogHistory !== false; if (h && glHist === false) gamelog.startBackfill(liveDir); glHist = h; }
  if (glStarted || !on) return;
  glStarted = true; glHist = CUSTOM.options.gameLogHistory !== false;
  gamelog.start({ liveDir, history: CUSTOM.options.gameLogHistory !== false, file: MOCK ? path.join(HERE, 'cache', 'gamelog-mock.json') : undefined,
    onChange: v => { state.log.gl = v; dirty = true; }, log });
}
// commodity codes -> names come with the mining data (Update mining data)
const commodityName = g => { if (!COMMOD) COMMOD = ((require('./mining').load() || {}).commodities) || {}; return COMMOD[g] || null; };
process.on('exit', () => { try { gamelog.flush(); } catch { } });

// ---------- Game.log follower: things the telemetry feed doesn't send (helmet on/off) ----------
// Helmet moves are logged as: <AttachmentReceived> Player[name] Attachment[<class>_<id>, <class>, <id>] ... Port[<port>]
// Port[Armor_Helmet] = on your head; anything else (hand, helmethook_attach on the hip, ...) = off.
const gameLog = { file: null, pos: 0, partial: '' };
function parseLogLines(text) {
  for (const line of text.split(/\r?\n/)) {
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
  const pick = pickChannel(); if (!pick) return;
  const f = path.join(SC_DIR, pick.ch, 'Game.log');
  ensureGamelog(path.join(SC_DIR, pick.ch));
  let st; try { st = fs.statSync(f); } catch { return; }
  if (gameLog.file !== f || st.size < gameLog.pos) {           // new channel or the game started a fresh log
    gameLog.file = f; gameLog.pos = 0; gameLog.partial = ''; state.log.helmet = null; dirty = true; gamelog.liveReset();
  }
  if (st.size === gameLog.pos) return;
  const fd = fs.openSync(f, 'r');
  try {
    const len = Math.min(st.size - gameLog.pos, 8 << 20);   // 8 MB a pass: a huge log is caught up in small steps, the panel stays responsive
    const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, gameLog.pos); gameLog.pos += len;
    const text = gameLog.partial + buf.toString('utf8');
    const cut = text.lastIndexOf('\n');
    gameLog.partial = cut >= 0 ? text.slice(cut + 1) : text;
    if (gameLog.partial.length > 1 << 20) gameLog.partial = '';   // a broken giant line is dropped
    const body = cut >= 0 ? text.slice(0, cut) : '';
    parseLogLines(body);
    if (glStarted && glOn()) try { gamelog.feed(body); } catch (e) { log('gamelog error:', e.message); }
  } finally { fs.closeSync(fd); }
}
setInterval(() => { if (!MOCK) try { followGameLog(); } catch (e) { log('Game.log read error:', e.message); } }, 700);

// ---------- state ----------
const state = {
  connected: false, mock: MOCK, channel: null, canTrigger: false, actions: [],
  lastFrameAt: 0, events: [], gameRunning: null, // null = not checked yet
  log: { helmet: null },                          // from Game.log: 'on' | 'off' | null (unknown)
  vehicle: null, weapons: null, actor: null, game: null, turret: null,
};
const SECTIONS = ['vehicle', 'weapons', 'actor', 'turret', 'game'];
let dirty = true;

function applyFrame(f) {
  for (const s of SECTIONS) if (f[s] !== undefined) { state[s] = f[s]; dirty = true; }
  if (f.events && f.events.events) {
    for (const e of f.events.events) state.events.unshift({ t: Date.now(), type: e.type });
    state.events = state.events.slice(0, 8); dirty = true;
  }
  state.lastFrameAt = Date.now();
}

// ---------- gRPC over node:http2 ----------
let client = null;
function getClient() {
  if (client && !client.closed && !client.destroyed) return client;
  client = http2.connect(GAME_ADDR);
  client.on('error', () => { });
  client.on('close', () => { client = null; });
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
        const len = buf.readUInt32BE(1);
        if (buf.length < 5 + len) break;
        const body = buf.subarray(5, 5 + len); buf = buf.subarray(5 + len);
        try { last = pb.decodeMessage(schema, resType, body); if (onMsg) onMsg(last); } catch (e) { log('decode error', e.message); }
      }
    });
    req.on('end', () => { clearTimeout(timer); if (status && status !== '0') reject(new Error('grpc ' + status + ' ' + (() => { try { return decodeURIComponent(msg); } catch { return msg; } })())); else resolve(last); });
    req.on('error', e => { clearTimeout(timer); reject(e); });
    req.end(frameMsg(pb.encodeMessage(schema, reqType, reqObj || {})));
  });
}
const T = n => '.sc.game.telemetry.v1.' + n;

let lastWhy = '';
async function streamLoop() {
  for (;;) {
    ensureSchema(); ensureBindings();
    if (schema) {
      try {
        if (canTrigger && !state.actions.length) {
          try {
            const r = await grpcCall('ListTriggerableActions', T('ListTriggerableActionsRequest'), T('ListTriggerableActionsResponse'), {});
            state.actions = (r && r.actions || []).map(a => a.action_name);
            log('Game offers', state.actions.length, 'touch actions');
          } catch (e) { /* game not up yet */ }
        }
        await grpcCall('TelemetryStream', T('TelemetryStreamRequest'), T('TelemetryStreamResponse'), {}, {
          stream: true,
          onMsg: f => { if (!state.connected) { state.connected = true; dirty = true; log('Connected to Star Citizen telemetry'); } applyFrame(f); },
        });
      } catch (e) { const why = String(e.code || e.message); if (why !== lastWhy) { lastWhy = why; if (state.gameRunning) log('Telemetry not available:', why); } }
    }
    if (state.connected) { log('Telemetry stream ended'); }
    state.connected = false; state.actions = []; dirty = true;
    if (client) { try { client.close(); } catch { } client = null; }
    await new Promise(r => setTimeout(r, 3000));
  }
}

// Actions we never send from a touch screen.
const BLOCKED = new Set(['v_self_destruct', 'v_eject', 'v_emergency_exit']);
async function trigger(action, holdMs) {
  if (BLOCKED.has(action)) return { ok: false, status: 'BLOCKED_BY_PANEL' };
  if (MOCK) { mockAction(action); return { ok: true, status: 'MOCK_API' }; }
  if (!canTrigger) return { ok: false, status: 'GAME_HAS_NO_BUTTON_API_YET' };
  if (state.actions.length && !state.actions.includes(action)) return { ok: false, status: 'UNKNOWN_ACTION' };
  const req = { action_name: action }; if (holdMs) req.hold_ms = Math.max(0, Math.min(5000, Math.round(Number(holdMs) || 0)));   // never negative (would hang the encoder)
  const r = await grpcCall('TriggerGameAction', T('TriggerGameActionRequest'), T('TriggerGameActionResponse'), req);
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
          instruments: { speed: 180 + 60 * Math.sin(mockT / 3), hydrogen_fuel: 0.72, quantum_fuel: 0.55, g_meter: { current: 1.2 + Math.sin(mockT), max: 9 }, boost: { engaged: false, output: 0, reserves: 0.9 }, altitude: 12500, heading: (mockT * 10) % 360, vertical_speed_indicator: 3.2 },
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
        state: { locomotion: seated ? 'ACTOR_LOCOMOTION_STATE_SEATED' : 'ACTOR_LOCOMOTION_STATE_ON_FOOT', crew_role: seated ? 'ACTOR_CREW_ROLE_PILOT' : 'ACTOR_CREW_ROLE_UNSPECIFIED', seat_name: seated ? 'Pilot' : '', uec_balance: 1250000,
          operator_mode: seated ? 'ACTOR_OPERATOR_MODE_' + phase : undefined, crime_stat: 0, player_name: 'TestPilot',
          location: { hierarchy: [{ display_name: 'Stanton' }, { display_name: 'microTech' }, { display_name: 'New Babbage' }], armistice_zone: !seated },
          tracked_contract: { details: { title: 'Cargo haul: Port Tressler', current_objective: { text: 'Deliver 32 SCU to Port Tressler' }, objectives_completed: 1, objectives_total: 3 } } },
        environment: { external_temperature: -12, breathable_atmosphere: !seated },
      },
      game: { state: 'GAME_STATE_IN_GAME', debug: { fps: 92 + 5 * Math.sin(mockT), network: { ping_ms: 48, packet_loss_percent: 0 }, server: { fps: 28 }, shard_name: 'US-East 1b' } },
    });
  }, 100);
}

// ---------- web server ----------
const clients = new Set();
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

const server = http.createServer(async (req, res) => {
  let url; try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }   // e.g. "//": a bad address must not stop the service
  // Only the panel page and the host window may act: block other websites (no CORS, custom header required,
  // and the Host header must be our loopback address to stop DNS-rebinding tricks).
  const hostOk = /^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '');
  const acting = req.method !== 'GET' || url.pathname === '/api/tap';
  if (!hostOk || (acting && req.headers['x-mfd'] !== '1')) { res.writeHead(403); return res.end('forbidden'); }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/mfd.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "frame-ancestors 'self' http://127.0.0.1:* http://localhost:*" });   // only pages on this PC may show it in a frame
    return res.end(fs.readFileSync(path.join(HERE, 'mfd.html')));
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
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(fs.readFileSync(path.join(HERE, 'ocr-parse.js')));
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
  if (req.method === 'GET' && url.pathname === '/shared.js') {
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(fs.readFileSync(path.join(HERE, 'shared.js')));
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
        if (url.pathname === '/api/press') log('press', j.a, j.phase || 'tap', '->', out.status);
      } catch (e) { out = { ok: false, status: 'ERROR', message: e.message }; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    });
    return;
  }
  if (req.method === 'GET' && (url.pathname === '/editor' || url.pathname === '/editor.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "frame-ancestors 'self' http://127.0.0.1:* http://localhost:*" });   // only pages on this PC may show it in a frame
    return res.end(fs.readFileSync(path.join(HERE, 'editor.html')));
  }
  // mining data (RS table + ores per place): read the saved copy; update only when the user presses Update
  if (req.method === 'GET' && url.pathname === '/api/mining') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify(require('./mining').load() || { missing: true }));
  }
  if (req.method === 'POST' && url.pathname === '/api/mining/update') {
    if (MINING_BUSY) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: false, message: 'already updating' })); }
    MINING_BUSY = true;
    require('./mining').update().then(r => { COMMOD = null; RECIPES = null; log('mining data updated', r.version, r.ores, 'ores', r.locations, 'places'); return r; },
      e => { log('mining data update failed:', e.message); return { ok: false, message: e.message }; })
      .then(r => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(r)); }).finally(() => { MINING_BUSY = false; });
    return;
  }
  // HAULING page data (contracts, stops, money, logbook) from the game log
  if (req.method === 'GET' && url.pathname === '/api/gamelog') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    if (!glOn()) return res.end(JSON.stringify({ off: true }));
    return res.end(JSON.stringify(gamelog.summary(commodityName)));
  }
  // STASH page: refinery orders, ores, wanted minerals (stash.js) plus what the game log knows
  if (req.method === 'GET' && url.pathname === '/api/stash') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    const g = glOn() ? gamelog.summary(commodityName) : null;
    return res.end(JSON.stringify({ ...stash.summary(g), blueprints: g ? g.bpList : [], here: g && g.here, gameLog: !!g }));
  }
  if (req.method === 'POST' && url.pathname === '/api/stash') {
    let body = ''; req.on('data', d => { body += d; if (body.length > 20000) req.destroy(); });
    req.on('end', () => { let out; try { const j = JSON.parse(body || '{}'); out = stash.act(String(j.op || ''), j); } catch (e) { out = { ok: false, message: e.message }; }
      if (out.ok) { state.log.st = (state.log.st || 0) + 1; dirty = true; }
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
  if (req.method === 'GET' && url.pathname === '/api/display') {    // for the host window
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ ...CUSTOM.display, cursorSwap: CUSTOM.options.cursorSwap }));
  }
  if (req.method === 'POST' && ['/api/custom', '/api/custom/reset', '/api/export-icue', '/api/export-keys', '/api/open-folder'].includes(url.pathname)) {
    let body = ''; req.on('data', d => { body += d; if (body.length > 600000) req.destroy(); });
    req.on('end', async () => {
      let out;
      try {
        if (url.pathname === '/api/custom') { CUSTOM = custom.save(HERE, JSON.parse(body || '{}'), PAGES); out = { ok: true }; log('Customisation saved'); }
        else if (url.pathname === '/api/custom/reset') { custom.reset(HERE); CUSTOM = custom.load(HERE, PAGES); out = { ok: true }; log('Customisation reset to defaults'); }
        else if (url.pathname === '/api/export-icue') out = await require('./icue-export').build(HERE, PORT, log);
        else if (url.pathname === '/api/export-keys') { const pk = pickChannel(); out = pk ? require('./tools/export-sc-keys').exportKeys(SC_DIR, pk.ch, undefined, custom.actionsUsed(CUSTOM)) : { ok: false, message: 'Star Citizen not found' }; }
        else {   // show an exported file in Explorer (fixed paths only)
          const which = (JSON.parse(body || '{}').which === 'keys') ? path.join(HERE, 'share-keys', 'layout_SC_Edge_MFD_exported.xml') : path.join(HERE, 'dist', 'sc-edge-mfd.icuewidget');
          execFile('explorer.exe', ['/select,', which]); out = { ok: true };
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
});
server.listen(PORT, '127.0.0.1', () => log(`SC Edge MFD bridge on http://127.0.0.1:${PORT}/ ${MOCK ? '(MOCK DATA)' : ''}`));
server.on('error', e => { log('Server error:', e.message); process.exit(1); });

ensureBindings();
getSender(); // start the key sender now so the first tap is instant
checkGame();
if (MOCK) mockLoop(); else streamLoop();
process.on('exit', () => { if (sender) sender.stop(); });
process.on('SIGINT', () => process.exit(0));
