// SC Panel - Stream Deck plugin (GPL-3.0-or-later, part of the SC Edge MFD: see LICENSE in the panel folder).
// Two kinds of key: "Panel button" = one button you pick; "Auto key" = follows the panel page that fits what you're
// doing (on foot / flight / combat / mining ...), so a deck filled with Auto keys sets itself up like the Edge panel.
// Each key = one button of your SC panel. It presses through the panel service on this PC (127.0.0.1:29430,
// the same /api/press the panel uses, so your key binds stay in one place) and lights up like the panel button.
// No packages: Node's own WebSocket + fetch. Talks to nothing but Stream Deck and 127.0.0.1.
'use strict';
const args = {}; for (let i = 2; i < process.argv.length - 1; i += 2) args[process.argv[i].replace(/^-+/, '')] = process.argv[i + 1];
const BRIDGE = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.SC_PANEL_URL || '') ? process.env.SC_PANEL_URL : 'http://127.0.0.1:29430';   // tests point it at a mock panel
const ACTION = 'com.redbat10.scpanel.button', AUTO = 'com.redbat10.scpanel.auto';
const devices = new Map();   // device id -> { cols, rows, page, sub, manualUntil }
let PAGES = null, pagesVer = -1, pagesAt = 0;
const guesses = new Map();   // two-action toggles on Auto keys: last pressed, by panel button id (kept while the page changes)
const keys = new Map();   // context -> { settings, look, holdTimer, downAt, guess }
let ws = null, live = null, liveAt = 0, pollTimer = null;
const LOG = require('path').join(__dirname, 'plugin.log');
const log = (...a) => { try { const fs = require('fs'); try { if (fs.statSync(LOG).size > 200000) fs.rmSync(LOG); } catch { } fs.appendFileSync(LOG, new Date().toISOString() + ' ' + a.join(' ') + '\n'); } catch { } };   // size-capped

function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

async function api(pathname, opts = {}) {
  const r = await fetch(BRIDGE + pathname, { ...opts, headers: { 'x-mfd': '1', 'content-type': 'application/json', ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.wait || 2500) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return pathname.startsWith('/api/deck/image') ? r.text() : r.json();
}
async function press(a, phase, ms) {
  if (!a) return { ok: false };
  try { const r = await api('/api/press', { wait: 10000, method: 'POST', body: JSON.stringify({ a, phase, ...(ms ? { ms } : {}) }) }); return r || { ok: false }; }
  catch (e) { return { ok: false, status: 'PANEL_OFF', message: e.message }; }
}

// what a key should look like now: 'on' / 'off' (state known) / 'unknown' / 'offline' (panel service not running)
function lookOf(k) {
  const s = k.settings || {};
  if (!live) return { state: 'offline', label: s.label || 'SC Panel', icon: s.icon || '', why: 'PANEL OFF' };
  if (live.enabled === false) return { state: 'offline', label: s.label || 'SC Panel', icon: s.icon || '', why: 'KEYS OFF' };   // customizer: Stream Deck keys switched off
  const f = live.flags || {}, flag = s.lit;
  if (!flag) return { state: 'unknown', label: s.label || s.a || '?', icon: s.icon || '' };
  const knownFlag = flag === 'locked' ? f.lockKnown : flag === 'doorsOpen' ? f.doorsKnown : live.known;
  if (!knownFlag) {   // no live state: two-action toggles show what you pressed last, with a "?"
    if (s.a2 && k.guess != null) { const lk = k.guess ? s.on : s.off; return { state: 'unknown', label: ((lk && lk[0]) || s.label) + '?', icon: (lk && lk[1]) || s.icon }; }
    return { state: 'unknown', label: s.label, icon: s.icon };
  }
  const on = !!f[flag], lk = on ? s.on : s.off;
  return { state: on ? 'on' : 'off', label: (lk && lk[0]) || s.label, icon: (lk && lk[1]) || s.icon };
}
const imgCache = new Map();
async function draw(ctx, force) {
  const k = keys.get(ctx); if (!k) return;
  const lk = k.nav ? navLook(k) : k.item ? itemLook(k) : k.auto && !k.settings.a && !k.settings.lit ? { state: live ? 'blank' : 'offline', label: '', icon: '', why: live && live.enabled === false ? 'KEYS OFF' : 'PANEL OFF' } : lookOf(k);
  const key = JSON.stringify(lk) + (live ? live.theme : ''), sig = k.sig;
  if (!force && k.drawn === key) { k.shownSig = sig; return; }   // the picture showing already fits what the key does now
  k.drawn = key;
  let uri = imgCache.get(key);   // the finished data: URI, so a page flip doesn't re-encode every key
  if (!uri) {
    let svg, good = true;
    if (lk.state === 'offline') svg = offlineSvg(lk.label, lk.why);
    else if (lk.state === 'blank') svg = '<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="#05090d"/></svg>';
    else { try { svg = await api('/api/deck/image?' + new URLSearchParams({ icon: lk.icon, label: lk.label, state: lk.state })); } catch { svg = offlineSvg(lk.label); good = false; } }
    uri = 'data:image/svg+xml;charset=utf8,' + encodeURIComponent(svg);
    if (good) { if (imgCache.size > 300) imgCache.clear(); imgCache.set(key, uri); }   // a failed fetch is never cached as PANEL OFF
    if (keys.get(ctx) !== k || k.drawn !== key) return;   // a newer picture was asked for while this one loaded: don't paint over it
    if (!good) k.drawn = null;   // try again on the next poll
  }
  send({ event: 'setImage', context: ctx, payload: { image: uri, target: 0 } });
  k.shownSig = sig;
}
function offlineSvg(label, why = 'PANEL OFF') {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="#05090d"/><rect x="4" y="4" width="136" height="136" rx="16" fill="none" stroke="#2a3038" stroke-width="3"/><text x="72" y="70" text-anchor="middle" font-family="Segoe UI, Arial" font-weight="700" font-size="18" fill="#6b7480">${esc(String(label).slice(0, 14))}</text><text x="72" y="100" text-anchor="middle" font-family="Segoe UI, Arial" font-size="13" fill="#6b7480">${why}</text></svg>`;
}

// live state twice a second, only while keys are on screen
let polling = false, triedAt = 0;
async function poll() {
  if (polling || (!live && Date.now() - triedAt < 3000)) return;   // one poll at a time; panel off: try every 3 s, not twice a second
  polling = true; triedAt = Date.now();
  try {
    try { live = await api('/api/deck'); liveAt = Date.now(); }
    catch { if (Date.now() - liveAt > 3000) live = null; }
    if (live && [...keys.values()].some(k => k.auto)) {   // the page list changes only when you customize: fetch it then (or every 30 s)
      if (!PAGES || live.layoutVersion !== pagesVer || Date.now() - pagesAt > 30000) {
        try { const j = await api('/api/deck/pages'); PAGES = j.pages; pagesVer = j.layoutVersion; pagesAt = Date.now(); } catch { }
      }
      afterScan();
      layoutAuto();
    }
    for (const ctx of keys.keys()) draw(ctx);
  } finally { polling = false; }
}

// ---- Auto keys: each device shows one panel page, laid out like the panel:
//  * everything fits: the page's buttons, then one folder key per folded group (All Emotes ▸)
//  * too many for the deck: the first groups open while they fit, the rest become folder keys (WEAPON ▸ ...); a folder opens with ◀ Back first
//  The last key is the page key: tap = next page (like the panel's tabs), hold 0.6 s = back to Auto. Lit = following the game.
function dev(id) { if (!devices.has(id)) devices.set(id, { cols: 0, rows: 0, page: null, sub: 0, folder: null, manualUntil: 0 }); return devices.get(id); }
function itemsFor(pg, d, per) {
  const groups = pg.groups || [];
  const one = b => b.surf ? { kind: 'surf', b } : { kind: 'btn', b };
  if (d.folder !== null) {
    const g = groups.find(x => x.title === d.folder);
    if (g) return [{ kind: 'back' }].concat(g.buttons.map(one));
    d.folder = null;
  }
  const plain = groups.filter(g => !g.folder), folders = groups.filter(g => g.folder);
  const flat = plain.reduce((n, g) => n + g.buttons.length, 0) + folders.length;
  if (flat <= per) return plain.flatMap(g => g.buttons.map(one)).concat(folders.map(g => ({ kind: 'folder', g })));
  // doesn't all fit: open groups in panel order while they fit (the first ones are the most used), the rest become folder keys
  const open = new Set(); let used = groups.length;   // start with every group as one folder key
  groups.forEach((g, i) => { if (!g.folder && used - 1 + g.buttons.length <= per) { open.add(i); used += g.buttons.length - 1; } });
  return groups.flatMap((g, i) => open.has(i) ? g.buttons.map(one) : [{ kind: 'folder', g }]);
}
// a form is open on the panel (refinery order, scan, add ore ...): the deck is just the form's keys. Ores, places and boxes
// are picked on the panel with the mouse; "Next box" steps to the next box. Big decks (20+ keys) show everything at once;
// smaller ones show CANCEL / DRAW BOX / CAPTURE / SAVE / Next box / Keypad ▸, and the keypad opens by itself when a box is picked.
function formItems(sf, n, d) {
  const ks = sf.keys || [], one = k => k ? { kind: 'surf', b: { surf: true, i: k.i, label: k.label, on: k.on, group: k.g, seq: sf.seq } } : null;
  const act = re => one(ks.find(k => k.g === 'Actions' && re.test(k.label))), num = x => one(ks.find(k => k.g === 'Keypad' && k.label === x));
  const cancel = act(/^CANCEL$/), save = act(/^(SAVE|ADD ALL|CRAFT)$/), capture = act(/^CAPTURE$/), draw = act(/^DRAW BOX$/), del = act(/^DELETE$/);
  const hasBoxes = ks.some(k => k.g === 'Boxes'), next = hasBoxes ? { kind: 'next' } : null;
  const nums = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '0', '.', '⌫'].map(num);
  const acts = [cancel, draw, capture, save, next, del].filter(Boolean);
  if (n >= 20) return acts.concat(nums.filter(Boolean));
  if (d.folder === 'Keypad') {
    if (n >= 15) return [['7', '8', '9', '⌫'], ['4', '5', '6', '.'], ['1', '2', '3', '0']].flatMap((r, i) => r.map(num).concat([[next, save, { kind: 'back' }][i]]));
    return [{ kind: 'back' }].concat(nums, [next, save]).filter(Boolean);
  }
  return acts.concat(ks.some(k => k.g === 'Keypad') ? [{ kind: 'folder', g: { title: 'Keypad', folder: false, buttons: [] } }] : []);
}
// DRAW BOX / CAPTURE pressed on the deck: when the panel has read the box, go straight to typing: the keypad comes up
// with a box picked (the first one if the scan didn't pick one), so you check / fix the numbers and press SAVE
function afterScan() {
  const sf = live && live.surface;
  for (const d of devices.values()) {
    if (!d.awaitScan) continue;
    if (!sf || sf.mode !== 'form' || Date.now() - d.awaitScan > 180000) { d.awaitScan = 0; d.sawBusy = false; continue; }   // form closed / gave up
    const busy = !(sf.keys || []).some(k => k.g === 'Actions' && /^(CAPTURE|DRAW BOX)$/.test(k.label));   // SCANNING…: those keys are gone
    if (busy) { d.sawBusy = true; continue; }
    if (!d.sawBusy) continue;
    d.awaitScan = 0; d.sawBusy = false; d.folder = 'Keypad'; d.formBack = false; d.sub = 0;
    if (!(sf.keys || []).some(k => k.g === 'Boxes' && k.on)) api('/api/deck/tap', { method: 'POST', body: JSON.stringify({ nextBox: 1 }) }).catch(() => { });
  }
}
// the panel is open (Edge or window): the deck shows the panel's page, plus what can be tapped on it (STASH tabs, forms ...)
function panelPage(sf) {
  const meta = (sf.pages || []).find(p => p.id === sf.page) || {};
  const base = sf.mode === 'form' ? null : (PAGES || []).find(p => p.id === sf.page);
  const extra = [];
  for (const k of sf.keys || []) { let g = extra.find(x => x.title === k.g); if (!g) extra.push(g = { title: k.g, folder: false, buttons: [] }); g.buttons.push({ surf: true, i: k.i, label: k.label, on: k.on, group: k.g, seq: sf.seq }); }
  return { id: sf.mode === 'form' ? 'form:' + sf.title : sf.page, label: sf.mode === 'form' ? sf.title : meta.label || sf.page, icon: sf.mode === 'form' ? '' : meta.icon || '',
    groups: (base ? base.groups : []).concat(extra) };
}
function layoutAuto() {
  if (!PAGES || !PAGES.length) return;
  const byDev = new Map();
  for (const [ctx, k] of keys) if (k.auto) { if (!byDev.has(k.device)) byDev.set(k.device, []); byDev.get(k.device).push([ctx, k]); }
  for (const [id, list] of byDev) {
    const d = dev(id);
    // the Auto keys in reading order (left to right, top to bottom): any number, anywhere on the deck; the last one is the page key
    list.sort((a, b) => a[1].slot - b[1].slot);
    const n = list.length;
    const sf = live && live.surface;
    let pg;
    if (sf) {   // follow the panel: it already switches pages by itself, and its tabs / forms come along
      pg = panelPage(sf);
      if (d.page !== pg.id) { d.page = pg.id; d.sub = 0; d.folder = null; }
      if (sf.mode === 'form' && d.folder === null && !d.formBack && (sf.keys || []).some(k => k.g === 'Boxes' && k.on)) { d.folder = 'Keypad'; d.sub = 0; }   // a box is picked: keypad up
      if (sf.mode !== 'form') d.formBack = false;
    } else {
      const want = live && live.wanted;
      if (want && want !== d.page && Date.now() > d.manualUntil && PAGES.some(p => p.id === want)) { d.page = want; d.sub = 0; d.folder = null; }
      pg = PAGES.find(p => p.id === d.page); if (!pg) { pg = PAGES[0]; d.page = pg.id; d.sub = 0; d.folder = null; }
    }
    d.auto = sf ? sf.auto : Date.now() > d.manualUntil;
    const form = sf && sf.mode === 'form', navOn = !form || n < 2;   // in a form every key is for the form (no page key)
    const per = Math.max(1, navOn ? n - 1 : n), raw = form ? formItems(sf, n, d) : itemsFor(pg, d, per);
    // more than fits: each screen gets a "More ▸" key at its end (tap = the next keys)
    let items = raw;
    if (raw.length > per && per > 1) {   // inside a folder ◀ Back stays first on every screen
      const back = raw[0] && raw[0].kind === 'back' && per > 2 ? raw[0] : null, rest = back ? raw.slice(1) : raw;
      items = []; const step = per - 1 - (back ? 1 : 0), cnt = Math.ceil(rest.length / step);
      for (let s = 0; s < cnt; s++) { if (back) items.push(back); items.push(...rest.slice(s * step, s * step + step)); while (items.length % per !== per - 1) items.push(null); items.push({ kind: 'more', s, cnt }); } }
    const subs = Math.max(1, Math.ceil(items.length / per));
    if (d.sub >= subs) d.sub = 0;
    d.subs = subs; d.icon = pg.icon;
    d.label = d.folder !== null ? String(d.folder).replace(/^All /i, '') : pg.label;
    const spare = ((live && live.info) || []).slice();   // Breathable, Oxygen, Health, Outside temp: fill empty keys in that order
    list.forEach(([, k], pos) => {
      if (navOn && pos === n - 1 && n > 1) { if (k.holding) { press(k.settings.a, 'up'); k.holding = false; } if (k.holdTimer) { clearTimeout(k.holdTimer); k.holdTimer = null; } if (k.altTimer) { clearTimeout(k.altTimer); k.altTimer = null; } if (!k.nav) k.changedAt = Date.now(); k.sig = 'nav'; k.nav = true; k.item = null; k.settings = {}; return; }
      if (k.navTimer) { clearTimeout(k.navTimer); k.navTimer = null; }   // was the page key a moment ago: no late 'back to Auto'
      k.nav = false;
      let it = items[d.sub * per + pos] || null;
      if (!it && pos < per && !form) { const free = spare.shift(); if (free) it = { kind: 'info', id: free.id }; }   // room left: info keys
      k.item = it && it.kind !== 'btn' ? it : null;
      const b = it && it.kind === 'btn' ? it.b : null;
      // what this key does now: when that changes, presses wait a moment so a key isn't fired before its new picture shows
      const sig = !it ? '' : b ? 'b:' + b.id : it.kind + ':' + (it.b ? it.b.i + '|' + it.b.group : it.g ? it.g.title : it.id || it.s || '');
      if (sig !== k.sig) { k.sig = sig; k.changedAt = Date.now(); }
      const s = b ? { id: b.id, label: b.label, a: b.a, a2: b.a2, lit: b.lit, on: b.on, off: b.off, icon: b.icon, hold: b.hold, ms: b.ms, confirm: b.confirm } : {};
      if ((k.settings && k.settings.id) !== s.id) { if (k.holding) { press(k.settings.a, 'up'); k.holding = false; } if (k.holdTimer) { clearTimeout(k.holdTimer); k.holdTimer = null; } }
      k.settings = s;
      k.guess = s.id && guesses.has(s.id) ? guesses.get(s.id) : null;
    });
  }
}
function itemLook(k) {   // folder and back keys
  if (!live) return { state: 'offline', label: '', icon: '', why: 'PANEL OFF' };
  if (live.enabled === false) return { state: 'offline', label: '', icon: '', why: 'KEYS OFF' };
  if (k.item.kind === 'info') { const x = (live.info || []).find(i => i.id === k.item.id); return x ? { state: x.state, label: x.label, icon: x.icon } : { state: 'blank', label: '', icon: '' }; }
  if (k.item.kind === 'back') return { state: 'unknown', label: '◀ Back', icon: '' };
  if (k.item.kind === 'next') return { state: 'unknown', label: 'Next box ▸', icon: '' };
  if (k.item.kind === 'surf') return { state: k.item.b.on ? 'on' : 'unknown', label: k.item.b.alt ? k.item.b.label + ' hold: new box' : k.item.b.label, icon: '' };   // something on the panel: tab, keypad, CAPTURE ...
  if (k.item.kind === 'more') return { state: 'unknown', label: 'More ▸ ' + (k.item.s + 1) + '/' + k.item.cnt, icon: '' };
  const g = k.item.g, title = String(g.title || '').replace(/^All /i, '');
  return { state: 'unknown', label: title.charAt(0) + title.slice(1).toLowerCase() + ' ▸', icon: g.folder ? 'folder' : (g.buttons[0] && g.buttons[0].icon) || 'folder' };
}
function openItem(k, alt) {
  const d = dev(k.device);
  if (k.item.kind === 'info') return;   // information only: pressing does nothing
  if (k.item.kind === 'next') { api('/api/deck/tap', { method: 'POST', body: JSON.stringify({ nextBox: 1 }) }).catch(() => { }); setTimeout(poll, 150); return; }
  if (k.item.kind === 'more') { d.sub = (d.sub + 1) % Math.max(1, d.subs || 1); layoutAuto(); for (const c of keys.keys()) draw(c); return; }
  if (k.item.kind === 'surf') {   // tap it on the panel
    const b = alt || k.item.b;
    if (/^(DRAW BOX|CAPTURE)$/.test(b.label)) { d.awaitScan = Date.now(); d.sawBusy = false; }   // see afterScan()
    api('/api/deck/tap', { method: 'POST', body: JSON.stringify({ i: b.i, label: b.label, seq: b.seq }) }).catch(() => send({ event: 'showAlert', context: k.ctx }));
    if (b.group === 'Boxes') { d.folder = 'Keypad'; d.sub = 0; }   // picked a box to type in: bring up the keypad (when it's in a folder)
    else if (d.folder !== null && d.folder !== 'Keypad') d.folder = null;   // picked a place / tab / ore: back to the form
    setTimeout(poll, 150); layoutAuto(); for (const c of keys.keys()) draw(c); return;
  }
  if (k.item.kind === 'back') { d.folder = null; d.formBack = true; } else { d.folder = k.item.g.title; d.formBack = false; }   // Back in a form: stay out of the keypad until you open it
  d.sub = 0; d.manualUntil = Date.now() + 45000;   // like opening a folder on the panel: auto pages wait 45 s
  layoutAuto(); for (const c of keys.keys()) draw(c);
}
function navLook(k) {   // the page key: names the page; lit = following the game (Auto), plain = you picked the page
  const d = dev(k.device);
  if (!live) return { state: 'offline', label: 'SC Panel', icon: '', why: 'PANEL OFF' };
  if (live.enabled === false) return { state: 'offline', label: 'SC Panel', icon: '', why: 'KEYS OFF' };
  return { state: d.auto ? 'on' : 'off', label: d.label || 'SC Panel', icon: d.icon || '' };
}
function navDown(ctx) {   // hold 0.6 s = back to Auto (follow what you're doing again)
  const k = keys.get(ctx); k.navTimer = setTimeout(() => {
    k.navTimer = null; const d = dev(k.device); d.manualUntil = 0; d.folder = null; d.sub = 0;
    if (live && live.surface) { api('/api/deck/tap', { method: 'POST', body: JSON.stringify({ auto: 1 }) }).catch(() => { }); setTimeout(poll, 150); return; }
    if (live && live.wanted) d.page = live.wanted;
    layoutAuto(); for (const c of keys.keys()) draw(c);
  }, 600);
}
function navUp(ctx) {   // tap = next page, like clicking through the tabs: On Foot > Flight > Combat > ...
  const k = keys.get(ctx); if (!k.navTimer) return;   // the hold already went back to Auto
  clearTimeout(k.navTimer); k.navTimer = null;
  if (live && live.surface) {   // the panel is open: flip ITS tab, the deck follows (in a form the page key does nothing)
    if (live.surface.mode === 'form') { send({ event: 'showAlert', context: ctx }); return; }
    api('/api/deck/tap', { method: 'POST', body: JSON.stringify({ next: 1 }) }).catch(() => { }); setTimeout(poll, 150); return;
  }
  nextPage(k.device);
}
function nextPage(id) {
  if (!PAGES || !PAGES.length) return;
  const d = dev(id), i = PAGES.findIndex(p => p.id === d.page);
  d.page = PAGES[(i + 1) % PAGES.length].id; d.sub = 0; d.folder = null; d.manualUntil = Date.now() + 45000;   // like a tab tap on the panel: holds 45 s
  layoutAuto(); for (const c of keys.keys()) draw(c);
}
function startPoll() { if (!pollTimer) { poll(); pollTimer = setInterval(poll, 500); } }
function stopPoll() { if (pollTimer && keys.size === 0) { clearInterval(pollTimer); pollTimer = null; } }

async function keyDown(ctx) {
  const k = keys.get(ctx); if (!k) return; const s = k.settings || {};
  if (live && live.enabled === false) { send({ event: 'showAlert', context: ctx }); return; }   // switched off in the customizer: nothing acts, not even tabs
  if (k.nav) { if (PAGES) navDown(ctx); else send({ event: 'showAlert', context: ctx }); return; }
  if (k.auto && k.shownSig !== k.sig && Date.now() - (k.changedAt || 0) < 2500) { send({ event: 'showAlert', context: ctx }); return; }   // the key changed and its new picture isn't up yet: don't fire what you can't see
  if (k.item && k.item.kind === 'surf' && k.item.b.alt) { const alt = k.item.b.alt; k.altTimer = setTimeout(() => { k.altTimer = null; openItem(k, alt); }, 600); return; }   // CAPTURE: hold = DRAW BOX
  if (k.item) { openItem(k); return; }
  // fail closed: no press unless the panel answered recently AND Stream Deck keys are switched on in the customizer
  if (!s.a || !live || live.enabled !== true) { send({ event: 'showAlert', context: ctx }); return; }   // not set up, status-only, panel off or keys off
  k.downAt = Date.now(); k.down = (k.down || 0) + 1; const mine = k.down;
  if (s.confirm) {   // dangerous toggles (power, flight ready): hold the key 0.6 s, like on the panel
    k.holdTimer = setTimeout(async () => { k.holdTimer = null; if (k.down !== mine || !k.isDown) return; k.fired = true; await fire(ctx); }, 600);
    k.isDown = true; return;
  }
  if (s.hold) { k.holding = true; const r = await press(s.a, 'down'); if (!r.ok) send({ event: 'showAlert', context: ctx }); return; }
  await fire(ctx);
}
async function keyUp(ctx) {
  const k = keys.get(ctx); if (!k) return; const s = k.settings || {};
  if (k.nav) { navUp(ctx); return; }
  if (k.altTimer) { clearTimeout(k.altTimer); k.altTimer = null; openItem(k); return; }   // short tap: CAPTURE
  if (s.confirm) { k.isDown = false; if (k.holdTimer) { clearTimeout(k.holdTimer); k.holdTimer = null; send({ event: 'showAlert', context: ctx }); } k.fired = false; return; }
  if (s.hold && s.a && k.holding) { k.holding = false; await press(s.a, 'up'); }
}
async function fire(ctx) {
  const k = keys.get(ctx); const s = k.settings || {};
  let a = s.a, next = null;
  if (s.a2) {   // two-action toggle (open/close, lock/unlock): send whichever flips it; unknown state: alternate
    const f = live && live.flags || {}, flag = s.lit;
    const known = flag === 'locked' ? f.lockKnown : flag === 'doorsOpen' ? f.doorsKnown : live && live.known;
    if (flag && known) a = f[flag] ? s.a2 : s.a;
    else { a = k.guess ? s.a2 : s.a; next = !k.guess; }
  }
  const r = await press(a, 'tap', s.ms || undefined);
  if (r.ok && next !== null) { k.guess = next; if (s.id) guesses.set(s.id, next); }   // only a press that went through flips the guess
  if (!r.ok) { send({ event: 'showAlert', context: ctx }); log('press', a, '->', r.status || '', r.message || ''); }
  draw(ctx);
}

async function sendButtons(ctx) {
  let list = null, err = '';
  try { list = await api('/api/deck/buttons'); } catch (e) { err = 'The SC panel service is not running. Start the panel (or Star Citizen with the panel shortcut) and open this again.'; }
  send({ event: 'sendToPropertyInspector', action: ACTION, context: ctx, payload: { buttons: list, error: err } });
}

function connect() {
  ws = new WebSocket('ws://127.0.0.1:' + args.port);
  ws.onopen = () => { send({ event: args.registerEvent, uuid: args.pluginUUID }); log('connected'); };
  try { for (const dv of JSON.parse(args.info || '{}').devices || []) { const d = dev(dv.id); if (dv.size) { d.cols = dv.size.columns; d.rows = dv.size.rows; } } } catch { }   // key counts per device
  ws.onclose = () => { log('Stream Deck closed the connection'); process.exit(0); };
  ws.onmessage = async ev => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    const ctx = m.context;
    switch (m.event) {
      case 'willAppear': {
        const auto = m.action === AUTO, c = (m.payload && m.payload.coordinates) || { column: 0, row: 0 };
        const d = dev(m.device);
        keys.set(ctx, { ctx, settings: auto ? {} : (m.payload && m.payload.settings) || {}, auto, device: m.device, slot: c.row * (d.cols || 99) + c.column, col: c.column, row: c.row });
        if (auto) layoutAuto(); startPoll(); draw(ctx, true); break;
      }
      case 'deviceDidConnect': case 'deviceDidChange': { const sz = m.deviceInfo && m.deviceInfo.size; if (sz) { const d = dev(m.device); d.cols = sz.columns; d.rows = sz.rows; for (const k of keys.values()) if (k.device === m.device) k.slot = k.row * d.cols + k.col; } break; }
      case 'willDisappear': { const k = keys.get(ctx); if (k) for (const t of ['holdTimer', 'navTimer', 'altTimer']) if (k[t]) clearTimeout(k[t]); if (k && k.holding) press(k.settings.a, 'up'); keys.delete(ctx); stopPoll(); break; }   // a hold key still down when the page switches: let go
      case 'didReceiveSettings': { const k = keys.get(ctx); if (k && !k.auto) { k.settings = m.payload.settings || {}; k.guess = null; draw(ctx, true); } break; }
      case 'keyDown': keyDown(ctx).catch(e => log('keyDown', e.message)); break;
      case 'keyUp': keyUp(ctx).catch(e => log('keyUp', e.message)); break;
      case 'propertyInspectorDidAppear': sendButtons(ctx); break;
      case 'sendToPlugin': if (m.payload && m.payload.want === 'buttons') sendButtons(ctx); break;
    }
  };
}
process.on('uncaughtException', e => log('error', e.stack || e.message));
process.on('unhandledRejection', e => log('rejection', (e && e.stack) || e));
if (require.main === module) connect();
module.exports = { lookOf, _keys: keys, _setLive: l => { live = l; } };   // tests
