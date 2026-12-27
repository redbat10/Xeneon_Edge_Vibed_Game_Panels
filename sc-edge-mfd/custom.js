// User customisation for the panel: pages, tiles on a grid, side-panel cards, colours, auto page switching, display size.
// Saved in custom.json next to this file. Anything missing falls back to the defaults built from layout.js.
'use strict';
const fs = require('fs'), path = require('path');

const GRID = { cols: 24, rows: 16 };
const SPECIAL = ['pins', 'haul', 'stash'];   // pages the panel draws itself (no buttons)
const BLOCKED = ['v_self_destruct', 'v_eject', 'v_emergency_exit'];
const SIDE_CARDS = [['alerts', 'Alerts: downed, dead, overdose'], ['speed', 'Speed, heading, height above ground, air density'], ['shields', 'Shields'], ['ship', 'Ship: hull, fuel, boost'], ['shieldBars', 'Shield bars in the SHIP card (COMBAT page)'], ['warnings', 'Warning lights'],
  ['weapons', 'Weapons (combat page)'], ['quantum', 'Quantum travel'], ['countermeasures', 'Countermeasures'], ['vitals', 'Vitals'],
  ['environment', 'Environment / air'], ['location', 'Location'], ['minerals', 'Mining: ores where you are + RS table (Mining page, mining/scan mode)'], ['contract', 'Tracked contract and time left'], ['crimestat', 'CrimeStat']];
const HEADER_ITEMS = [['server', 'Server FPS'], ['shard', 'Shard name'], ['fps', 'Your FPS'], ['ping', 'Ping'], ['net', 'Lag: packet loss (you) and hitches (server), only when there are any'], ['temps', 'CPU / GPU temperatures (from the Edge Board)'], ['power', 'Power draw: CPU + GPU together (from the Edge Board)'], ['sub', 'Mode / role / seat line']];
const STATES = [['ON_FOOT', 'On foot / EVA'], ['SEATED', 'Pilot seat, no mode'], ['GUNNER', 'Gunner seat'], ['CREW', 'Other crew seat (engineer, co-pilot...)'], ['FLIGHT', 'Flight'], ['COMBAT', 'Combat (guns)'], ['MISSILE', 'Missiles'],
  ['TURRET', 'Turret'], ['MINING', 'Mining'], ['SALVAGE', 'Salvage'], ['SCANNING', 'Scanning'], ['QUANTUM_NAVIGATION', 'Quantum navigation'], ['REFUEL', 'Refuelling']];
const DEFAULT_AUTO = { ON_FOOT: 'foot', SEATED: 'flight', GUNNER: 'gunner', CREW: 'flight', FLIGHT: 'flight', COMBAT: 'combat', MISSILE: 'combat', TURRET: 'gunner', MINING: 'mining',
  SALVAGE: 'salvage', SCANNING: 'flight', QUANTUM_NAVIGATION: 'flight', REFUEL: 'flight' };
const DEFAULT_DISPLAY = { mode: 'window', width: 1600, side: 'left', discord: true, discordHideMembers: false, rail: true, railWidth: 112, sidePanel: true, sideWidth: 430, alwaysShow: false,
  // how the panel is used (each its own choice; the defaults keep the Edge setup as it was):
  // where: 'edge' (XENEON EDGE) | 'monitor' (a normal window on any screen) | 'none' (no window: Stream Deck only)
  // monitor: '' = automatic (first screen that isn't the main one or the Edge) or a screen name like \\.\DISPLAY2
  // onTop: keep the monitor window above other windows; start: 'withGame' | 'shortcut' | 'manual'; streamDeck: Stream Deck keys on/off
  where: 'edge', monitor: '', onTop: true, start: 'withGame', streamDeck: false, windowButtons: true };   // windowButtons: false = the monitor window is information only (buttons on the Stream Deck)
const OPTIONS = [['autoPages', 'Switch pages automatically (on foot, flight, mining...)'], ['roleTabs', 'Tabs for where you are go to the top (on foot, pilot seat, gunner seat)'], ['shipColors', 'Colour the panel to match the ship maker'], ['litAccent', 'Buttons that are on glow in the ship colour (off: green)'],
  ['shipPictures', 'Show ship pictures on SHIP > STATUS'], ['cursorSwap', 'Ctrl+Alt+E moves the mouse to/from the Edge'], ['keyLabels', 'Show the key on each button'],
  ['standbyClock', 'Clock screen while waiting for the game'],
  ['gameLog', 'HAULING page: read the game log (contracts, deliveries, sales, refinery done, where you are)'],
  ['gameLogHistory', 'HAULING page: also read your old game logs once, for the logbook history'],
  ['mfd', 'MFD button: slides a working ship MFD over the Discord space, tap again to close it'],
  ['mfdCockpit', 'The MFD looks and works like the one in your cockpit (off = the simple SHIP pages)'],
  ['showLocation', 'Use /showlocation: type it in the game chat and the RS table picks the belt from your position (only a short location line is used, never what another program copied)'],
  ['placeList', 'STASH and HAULING: a list of the places in each system (downloaded once from the Star Citizen Wiki)'],
  ['pins', 'PINS: save where you are and find the way back (page, and a PINS button on the MFD)'],
  ['guideRead', 'PINS: read your position from the top right corner of the game after r_DisplayInfo 2 (only while following or dropping a pin and the game is in front; the picture is never saved or sent)'],
  ['shipParts', 'MFD: list the parts your ship is sold with (looked up once per ship in the Star Citizen Wiki)'],
  ['setupKeys', 'Offer SET UP KEYS (adds spare keys to your game keybind file; most buttons no longer need it since 5.0)'],
  ['cursorFix', 'After an action sent straight to the game, tap Escape (emotes) or F (everything else) to clear the Windows cursor 5.0 shows over the game'],
  ['sendToGame', 'Send actions straight to the game when it offers them (switch off to always use your keybinds; 5.0 shows the Windows cursor after a straight-to-game action)']];
const OFF_FIRST = ['guideRead'];   // these start switched off
const BTN_KEYS = ['a', 'a2', 'app', 'appLabel', 'appIcon', 'label', 'icon', 'lit', 'avail', 'on', 'off', 'hold', 'ms', 'confirm'];

// ---------- defaults from layout.js ----------
function btn(b, x, y, w, h, style) {
  const t = { t: 'btn', x, y, w, h };
  for (const k of BTN_KEYS) if (b[k] !== undefined) t[k] = b[k];
  if (style) t.style = style;
  return t;
}
function defaultPages(PAGES) {
  return PAGES.map(p => {
    if (p.custom === 'ship') return { id: p.id, label: p.label, icon: p.icon, hidden: false, kind: 'ship', views: shipViews(p) };
    if (SPECIAL.includes(p.custom)) return { id: p.id, label: p.label, icon: p.icon, hidden: false, kind: p.custom };   // drawn by the panel, no buttons
    const tiles = [], n = p.groups.length, bh = Math.max(2, Math.floor((GRID.rows - n) / n));
    let y = 0;
    for (const g of p.groups) {
      tiles.push({ t: 'label', x: 0, y, w: GRID.cols, h: 1, label: g.title }); y++;
      const list = g.folder && g.buttons.length > 8 ? g.buttons.slice(0, 7) : g.buttons;
      const per = Math.min(8, list.length + (g.folder && g.buttons.length > 8 ? 1 : 0)), w = Math.floor(GRID.cols / Math.max(per, 1));
      list.forEach((b, i) => tiles.push(btn(b, i * w, y, w, bh)));
      if (g.folder && g.buttons.length > 8) tiles.push({ t: 'folder', x: 7 * w, y, w, h: bh, label: 'All ' + titleCase(g.title), icon: 'folder', items: g.buttons.map(b => btn(b, 0, 0, 1, 1)) });
      y += bh;
    }
    return { id: p.id, label: p.label, icon: p.icon, hidden: false, kind: 'grid', tiles };
  });
}
function shipViews(p) {
  const G = id => p.groups.find(g => g.id === id) || { buttons: [], title: id };
  const col = (g, x, w, y0, rows, style) => { const out = [{ t: 'label', x, y: y0, w, h: 1, label: g.title, lit: g.lit }];
    const n = g.buttons.length, h = Math.max(1, Math.floor(rows / Math.max(n, 1)));
    g.buttons.forEach((b, i) => out.push(btn(b, x, y0 + 1 + i * h, w, h, style))); return out; };
  const config = [...col(G('cfg-flight'), 0, 8, 0, 15, 'row'), ...col(G('cfg-gunnery'), 8, 8, 0, 15, 'row'), ...col(G('cfg-hud'), 16, 8, 0, 15, 'row')];
  const sys = G('diag-systems');
  const diag = [{ t: 'label', x: 0, y: 0, w: 12, h: 1, label: 'SYSTEMS' }, ...sys.buttons.map((b, i) => btn(b, (i % 4) * 3, 1 + Math.floor(i / 4) * 7, 3, 7)),
    ...col(G('diag-actions'), 12, 6, 0, 12, 'row'), { t: 'widget', widget: 'diaglive', x: 18, y: 0, w: 6, h: 16 }];
  const power = [...col(G('pwr-wpn'), 0, 6, 0, 14), ...col(G('pwr-eng'), 6, 6, 0, 14), ...col(G('pwr-shd'), 12, 6, 0, 14), ...col(G('pwr-main'), 18, 6, 0, 14),
    { t: 'widget', widget: 'note', x: 0, y: 15, w: 24, h: 1, text: "Pip levels aren't sent by the game: check the in-game power screen. MAX / MIN press briefly and jump to the end." }];
  return { config: { tiles: config }, diag: { tiles: diag }, power: { tiles: power } };
}
function titleCase(t) { return String(t).toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()); }
function defaults(PAGES) {
  return { version: 2, pages: defaultPages(PAGES), auto: { ...DEFAULT_AUTO }, side: Object.fromEntries(SIDE_CARDS.map(([k]) => [k, true])),
    header: Object.fromEntries(HEADER_ITEMS.map(([k]) => [k, true])), options: Object.fromEntries(OPTIONS.map(([k]) => [k, !OFF_FIRST.includes(k)])), themes: {}, display: { ...DEFAULT_DISPLAY } };
}
// catalog: what each known action looks like by default (label, icon, lit, on/off...), so the customizer can suggest them
function catalog(PAGES) {
  const c = {};
  for (const p of PAGES) for (const g of p.groups) for (const b of g.buttons) if (b.a && !c[b.a]) { const o = {}; for (const k of BTN_KEYS) if (b[k] !== undefined) o[k] = b[k]; c[b.a] = o; }
  return c;
}

// ---------- validation (custom.json is user data: trust nothing) ----------
const str = (v, max = 60) => typeof v === 'string' ? v.replace(/[<>\u0000-\u001f]/g, '').slice(0, max) : undefined;
const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const name = v => typeof v === 'string' && /^[A-Za-z0-9_.-]{1,90}$/.test(v) ? v : undefined;
const color = v => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : undefined;
function cleanBtn(t, inFolder) {
  const o = { t: 'btn' };
  if (!inFolder) Object.assign(o, cleanBox(t));
  const a = name(t.a); if (a && !BLOCKED.includes(a)) o.a = a;
  const a2 = name(t.a2); if (o.a && a2 && !BLOCKED.includes(a2)) o.a2 = a2;   // toggle: the 'off' action
  if (typeof t.app === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(t.app) && (!o.a || str(t.appLabel, 40))) o.app = t.app;   // companion app button: the Edge Board docks that app
  if (o.app && o.a) { o.appLabel = str(t.appLabel, 40); if (name(t.appIcon)) o.appIcon = t.appIcon; }   // swap tile: the app button while that app is switched on, else this action
  o.label = str(t.label, 40) || '';
  if (name(t.icon)) o.icon = t.icon;
  if (name(t.lit)) o.lit = t.lit; if (name(t.avail)) o.avail = t.avail;
  for (const k of ['on', 'off']) if (Array.isArray(t[k]) && t[k].length === 2) { const l = str(t[k][0], 40), i = name(t[k][1]); if (l !== undefined && i) o[k] = [l, i]; }
  if (t.hold === true) o.hold = true; if (t.confirm === true) o.confirm = true;
  if (t.ms !== undefined) o.ms = int(t.ms, 30, 1500, 450);
  if (t.style === 'row') o.style = 'row';
  return o;
}
function cleanBox(t) {
  const w = int(t.w, 1, GRID.cols, 3), h = int(t.h, 1, GRID.rows, 3);
  return { x: int(t.x, 0, GRID.cols - w, 0), y: int(t.y, 0, GRID.rows - h, 0), w, h };
}
function cleanTile(t) {
  if (!t || typeof t !== 'object') return null;
  if (t.t === 'btn') return cleanBtn(t);
  if (t.t === 'label') { const o = { t: 'label', ...cleanBox(t), label: str(t.label, 40) || '' }; if (name(t.lit)) o.lit = t.lit; return o; }
  if (t.t === 'folder') return { t: 'folder', ...cleanBox(t), label: str(t.label, 40) || 'Folder', icon: name(t.icon) || 'folder',
    items: (Array.isArray(t.items) ? t.items : []).slice(0, 80).filter(b => b && typeof b === 'object').map(b => cleanBtn(b, true)) };
  if (t.t === 'widget' && ['diaglive', 'note'].includes(t.widget)) { const o = { t: 'widget', widget: t.widget, ...cleanBox(t) }; if (t.widget === 'note') o.text = str(t.text, 200) || ''; return o; }
  return null;
}
const cleanTiles = a => (Array.isArray(a) ? a : []).slice(0, 120).map(cleanTile).filter(Boolean);
// Pages saved exactly as an older version's defaults (never edited) get the new defaults, new buttons included. Edited pages stay as they are.
const OLD_DEFAULTS = { flight: ['e0bbbaa82f51'], mining: ['9bc6845103e4'], 'ship.config': ['c9745029488f'] };
const mark = tiles => require('crypto').createHash('sha1').update(JSON.stringify(tiles)).digest('hex').slice(0, 12);
const freshen = (key, tiles, now) => (Object.hasOwn(OLD_DEFAULTS, key) ? OLD_DEFAULTS[key] : []).includes(mark(tiles)) && now ? cleanTiles(now.tiles) : tiles;
function sanitize(c, PAGES) {
  const d = defaults(PAGES), out = { version: 2 };
  c = c && typeof c === 'object' ? c : {};
  let pages = Array.isArray(c.pages) ? c.pages.slice(0, 20).filter(p => p && typeof p === 'object') : d.pages; if (!pages.length) pages = d.pages;   // a broken entry never wipes the layout
  const ids = new Set();
  out.pages = pages.map(p => {
    let id = name(p.id) || 'page'; while (ids.has(id)) id += '_'; ids.add(id);
    const o = { id, label: str(p.label, 20) || id.toUpperCase(), icon: name(p.icon) || 'flight', hidden: p.hidden === true };
    if (p.kind === 'ship') { o.kind = 'ship'; const v = p.views || {}; o.views = {};
      for (const k of ['config', 'diag', 'power']) o.views[k] = { tiles: v[k] ? cleanTiles(v[k].tiles) : (d.pages.find(x => x.kind === 'ship') || { views: { [k]: { tiles: [] } } }).views[k].tiles }; }
    else if (SPECIAL.includes(p.kind)) o.kind = p.kind;
    else { o.kind = 'grid'; o.tiles = freshen(id, cleanTiles(p.tiles), d.pages.find(x => x.id === id)); }
    if (o.kind === 'ship') { const n = d.pages.find(x => x.kind === 'ship'); o.views.config.tiles = freshen('ship.config', o.views.config.tiles, n && n.views.config); }
    return o;
  });
  // pages added in a newer version appear in an older saved layout too (just before SHIP); hiding one is remembered
  for (const dp of d.pages) if (SPECIAL.includes(dp.kind) && !out.pages.some(p => p.kind === dp.kind)) {
    let id = dp.id; while (ids.has(id)) id += '_'; ids.add(id);
    const at = out.pages.findIndex(p => p.kind === 'ship'); out.pages.splice(at < 0 ? out.pages.length : at, 0, { ...dp, id });
  }
  // layouts saved before the GUNNER page existed get it once (after COMBAT); deleting it later is remembered by the version
  const older = Array.isArray(c.pages) && !(c.version >= 2), gp = d.pages.find(p => p.id === 'gunner');
  if (older && gp && !ids.has('gunner')) { ids.add('gunner'); const at = out.pages.findIndex(p => p.id === 'combat'); out.pages.splice(at < 0 ? out.pages.length : at + 1, 0, { ...gp, tiles: cleanTiles(gp.tiles) }); }
  if (older && c.auto) c = { ...c, auto: { ...c.auto, ...(c.auto.GUNNER === 'combat' && { GUNNER: 'gunner' }), ...(c.auto.TURRET === 'combat' && { TURRET: 'gunner' }) } };
  if (!out.pages.some(p => !p.hidden)) out.pages[0].hidden = false;
  out.auto = {}; for (const [k] of STATES) { const v = c.auto && c.auto[k]; out.auto[k] = v === '' ? '' : (name(v) && out.pages.some(p => p.id === v) ? v : (out.pages.some(p => p.id === DEFAULT_AUTO[k]) ? DEFAULT_AUTO[k] : DEFAULT_AUTO[k] === 'gunner' && out.pages.some(p => p.id === 'combat') ? 'combat' : '')); }
  out.side = {}; for (const [k] of SIDE_CARDS) out.side[k] = !(c.side && c.side[k] === false);
  out.header = {}; for (const [k] of HEADER_ITEMS) out.header[k] = !(c.header && c.header[k] === false);
  out.options = {}; for (const [k] of OPTIONS) out.options[k] = OFF_FIRST.includes(k) ? !!(c.options && c.options[k] === true) : !(c.options && c.options[k] === false);
  out.themes = {}; for (const [k, v] of Object.entries(c.themes || {}).slice(0, 60)) if ((/^[A-Z0-9]{2,6}$/.test(k) || k === 'DEFAULT') && v && typeof v === 'object') { const a = color(v.acc), b = color(v.acc2); if (a || b) out.themes[k] = { ...(a && { acc: a }), ...(b && { acc2: b }) }; }
  const dd = c.display || {}, where = ['edge', 'monitor', 'none'].includes(dd.where) ? dd.where : 'edge';
  out.display = { mode: dd.mode === 'icue' ? 'icue' : 'window', width: int(dd.width, 640, 2560, 1600), side: dd.side === 'right' ? 'right' : 'left', discord: dd.discord !== false, discordHideMembers: dd.discordHideMembers === true,
    rail: dd.rail !== false, railWidth: int(dd.railWidth, 70, 200, 112), sidePanel: dd.sidePanel !== false, sideWidth: int(dd.sideWidth, 250, 700, 430), alwaysShow: dd.alwaysShow === true,
    where, monitor: typeof dd.monitor === 'string' && /^\\\\\.\\DISPLAY\d{1,2}$/.test(dd.monitor) ? dd.monitor : '',
    onTop: dd.onTop !== false, start: ['withGame', 'shortcut', 'manual'].includes(dd.start) ? dd.start : 'withGame', streamDeck: dd.streamDeck === true || where === 'none', windowButtons: dd.windowButtons !== false };
  return out;
}

// ---------- load / save ----------
function file(dir) { return path.join(dir, 'custom.json'); }
function load(dir, PAGES) {
  try { return sanitize(JSON.parse(fs.readFileSync(file(dir), 'utf8')), PAGES); } catch { return defaults(PAGES); }
}
function save(dir, data, PAGES, small) {   // small = one switch flipped on the panel: no backup, or thirty taps would push out all of them
  const clean = sanitize(data, PAGES);
  if (!small && fs.existsSync(file(dir))) {
    const bdir = path.join(dir, 'cache', 'custom-backups'); fs.mkdirSync(bdir, { recursive: true });
    fs.copyFileSync(file(dir), path.join(bdir, 'custom-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'));
    const old = fs.readdirSync(bdir).sort(); while (old.length > 30) fs.unlinkSync(path.join(bdir, old.shift()));   // keep the last 30
  }
  const tmp = file(dir) + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(clean, null, 1)); fs.renameSync(tmp, file(dir));   // never a half-written file
  return clean;
}
function reset(dir) {   // back up, then remove: the defaults take over
  if (!fs.existsSync(file(dir))) return;
  const bdir = path.join(dir, 'cache', 'custom-backups'); fs.mkdirSync(bdir, { recursive: true });
  fs.copyFileSync(file(dir), path.join(bdir, 'custom-' + new Date().toISOString().replace(/[:.]/g, '-') + '-before-reset.json'));
  fs.unlinkSync(file(dir));
}
// actions on the slide-over cockpit MFD (ship-mfd.html) that need a key: the game doesn't offer these to apps
const MFD_KEYS = [...['self_status', 'target_status', 'scanning', 'configuration', 'comms', 'ifcs', 'diagnostics', 'resource_network'].map(v => 'v_mfd_select_view_' + v + '_short'),
  ...['up', 'down', 'left', 'right'].map(d => 'v_mfd_movement_' + d + '_short'), ...['forward', 'back', 'left', 'right'].map(d => 'v_shield_raise_level_' + d), 'v_shield_reset_level'];
// every action the panel can press (for Set up keys)
function actionsUsed(c) {
  const out = new Set(), add = t => { if (t.a) out.add(t.a); if (t.a2) out.add(t.a2); (t.items || []).forEach(add); };   // a2: a toggle's 'off' action needs a key too
  for (const p of c.pages) { if (p.kind === 'ship') Object.values(p.views).forEach(v => v.tiles.forEach(add)); else (p.tiles || []).forEach(add); }
  if (!c.options || (c.options.mfd !== false && c.options.mfdCockpit !== false)) MFD_KEYS.forEach(a => out.add(a));
  out.delete('panel_showlocation');   // the panel's own, not a game action
  return [...out].filter(a => !BLOCKED.includes(a));
}
module.exports = { GRID, BLOCKED, SIDE_CARDS, HEADER_ITEMS, OPTIONS, STATES, DEFAULT_AUTO, DEFAULT_DISPLAY, defaults, catalog, sanitize, load, save, reset, actionsUsed };
