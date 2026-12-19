// Stream Deck feed for the SC panel (GPL-3.0-or-later, see LICENSE).
// The SC Panel Stream Deck plugin (streamdeck/) asks the bridge for:
//   GET /api/deck          live flags (gear down, lights on, ...) so keys light up like the panel buttons
//   GET /api/deck/buttons  every button of your customized panel (page / group / label) for the key's settings
//   GET /api/deck/image    the key picture: the panel's own icon and label in the ship's colours (SVG)
// Presses go through the same POST /api/press as panel taps, so the key binds stay in one place.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { scFlags, scWantedPage } = require('./flags');

let SH = null, shKey = '';   // shared.js (icons + ship colours) run in a sandbox, reloaded when the icon set changes
function shared(dir) {
  try {
    let st = 0; try { st = fs.statSync(path.join(dir, 'icons', 'icons.json')).mtimeMs; } catch { }
    const key = st + ':' + fs.statSync(path.join(dir, 'shared.js')).mtimeMs;
    if (SH && shKey === key) return SH;
    let icons = {};
    if (st) try { icons = JSON.parse(fs.readFileSync(path.join(dir, 'icons', 'icons.json'), 'utf8')); } catch { if (SH) return SH; }   // read mid-write: keep the last good set, retry next call
    const ctx = { console: { log() { }, warn() { }, error() { } } };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(dir, 'shared.js'), 'utf8') + '\n;this.__icon = icon; this.__themes = THEMES; this.__set = j => { SVGI = j; resolveAliases(); };', ctx, { timeout: 2000 });
    ctx.__set(icons);
    SH = ctx; shKey = key; return SH;
  } catch (e) { if (SH) return SH; throw e; }   // shared.js missing / mid-edit: the last good copy keeps the keys drawn
}

// the ship's maker colours while you sit in it (same rule as the panel), with your own colour changes on top
function theme(dir, S, custom) {
  const sh = shared(dir), T = sh.__themes;
  const v = S.vehicle && S.vehicle.state;
  const loco = String(S.actor && S.actor.state && S.actor.state.locomotion || '').replace('ACTOR_LOCOMOTION_STATE_', '');
  const seated = !loco || loco === 'SEATED';
  const code = seated && v && (v.class_name || v.name) ? String(v.class_name || v.name).split('_')[0].toUpperCase() : 'DEFAULT';
  const useShip = !(custom && custom.options && custom.options.shipColors === false);
  const key = T[code] && useShip ? code : 'DEFAULT';
  const own = (custom && custom.themes && custom.themes[key]) || {};
  return { key, acc: own.acc || T[key].acc, acc2: own.acc2 || T[key].acc2, line: T[key].line, dim: T[key].dim };
}

function feed(dir, S, custom) {
  const f = scFlags(S);
  const wanted = custom && custom.options && custom.options.autoPages === false ? null : scWantedPage(S, custom && custom.pages, custom && custom.auto);
  const known = !!(S.vehicle && S.vehicle.state && S.vehicle.state.name) || !!(S.weapons && S.weapons.settings);
  const t = theme(dir, S, custom);
  return { ok: true, gameRunning: S.gameRunning === true, live: !!S.connected, known, flags: f, theme: t.key + ':' + t.acc + ':' + t.acc2, wanted, info: info(S) };   // colours too: a colour change redraws the keys
}

// information-only keys for spare room on the deck (most useful first): green = fine, amber = watch it, red = bad
function info(S) {
  const a = S.actor || {}, vit = a.vitals || {}, env = a.environment || {}, out = [];
  const pct = x => x && typeof x.current === 'number' && x.max > 0 ? Math.round(100 * x.current / x.max) : null;   // missing value: no key, never 'NaN%' in green
  if (env.breathable_atmosphere !== undefined) out.push(env.breathable_atmosphere
    ? { id: 'air', label: 'Breathable', icon: 'g-visor-icon-lungs', state: 'good' }
    : { id: 'air', label: 'Not breathable', icon: 'g-visor-icon-lungs-critical-alt', state: 'bad' });
  const o2 = pct(vit.oxygen); if (o2 !== null) out.push({ id: 'o2', label: 'Oxygen ' + o2 + '%', icon: 'g-visor-O2Tank', state: o2 < 25 ? 'bad' : o2 < 50 ? 'warn' : 'good' });
  const hp = pct(vit.health); if (hp !== null) out.push({ id: 'hp', label: 'Health ' + hp + '%', icon: 'g-visor-HealthIcon', state: hp < 30 ? 'bad' : hp < 60 ? 'warn' : 'good' });
  if (typeof env.external_temperature === 'number') { const c = Math.round(env.external_temperature); out.push({ id: 'temp', label: 'Outside ' + c + '°', icon: 'g-visor-TempExtIcon', state: c < -40 || c > 60 ? 'warn' : 'good' }); }
  return out;
}

// every pressable button of the customized panel: id = page/view/index, so a key keeps pointing at the same button
function buttons(layout) {
  const out = [];
  const add = (page, view, tiles) => {
    let group = '';
    const one = (t, id, grp) => {
      if (t.t !== 'btn' && t.t !== undefined) return;
      if (!(t.a || t.lit)) return;
      out.push({ id, page: page.label + (view ? ' ' + view.toUpperCase() : ''), group: grp,
        label: t.label || t.a, a: t.a || '', a2: t.a2 || '', lit: t.lit || '', on: t.on || null, off: t.off || null, icon: t.icon || '',
        hold: !!t.hold, ms: t.ms || 0, confirm: !!t.confirm, status: !t.a || t.route === 'status' });
    };
    tiles.forEach((t, i) => {
      const base = page.id + (view ? '/' + view : '') + '/' + i;
      if (t.t === 'label') group = t.label || '';
      else if (t.t === 'btn') one(t, base, group);
      else if (t.t === 'folder') (t.items || []).forEach((b, j) => one({ ...b, t: 'btn' }, base + '.' + j, t.label || group));   // folder pages (All Emotes ...)
    });
  };
  for (const p of layout.pages || []) {
    if (p.tiles) add(p, '', p.tiles);
    if (p.views) for (const [k, v] of Object.entries(p.views)) add(p, k, v.tiles || []);
  }
  return out;
}

// Stream Deck draws keys with a simple SVG renderer: no nested <svg>, no currentColor. So place the icon with a plain
// transform and write the colour in directly.
function iconGroup(vb, attrs, inner, col, top) {
  const [vx, vy, vw, vh] = vb.split(/[\s,]+/).map(Number), s = 64 / Math.max(vw || 24, vh || 24);
  const tx = 40 + (64 - vw * s) / 2 - vx * s, ty = top + (64 - vh * s) / 2 - vy * s;
  const fix = x => String(x).replace(/currentColor/g, col);
  return `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})"${fix(attrs)}>${fix(inner)}</g>`;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// key picture, 144 x 144: icon on top, label below; lit = glowing in the maker's highlight colour, known-off = accent border
function image(dir, S, custom, q) {
  const sh = shared(dir), t = theme(dir, S, custom);
  const state = q.state;   // 'on' | 'off' | 'unknown' | 'offline'
  const offline = state === 'offline';
  const STATUS = { good: '#4be38a', warn: '#ffc83d', bad: '#ff4d4d' }, st = STATUS[state];   // info keys: the panel's own ok / warn / bad colours
  const col = offline ? '#5a6470' : st || (state === 'on' ? t.acc2 : t.acc);
  const border = offline ? '#2a3038' : st || (state === 'on' ? t.acc2 : state === 'off' ? t.acc : t.line);
  let svgIcon = ''; if (q.icon) try { svgIcon = sh.__icon(String(q.icon).replace(/[^\w-]/g, '')); } catch { }   // no icon: a text key (keypad, tabs, places)
  // place the icon: strip the outer <svg> and nest it in its own viewBox
  const m = /^<svg([^>]*)>([\s\S]*)<\/svg>$/.exec(svgIcon || '');
  const vb = m && (/viewBox="([^"]+)"/.exec(m[1]) || [])[1] || '0 0 24 24';
  const attrs = m ? m[1].replace(/viewBox="[^"]*"/, '') : '';
  const words = String(q.label || '').slice(0, 28).split(/\s+/), lines = [];
  for (const w of words) { if (lines.length && (lines[lines.length - 1] + ' ' + w).length <= 11) lines[lines.length - 1] += ' ' + w; else lines.push(w); }
  const lab = m ? lines.slice(0, 2) : lines.slice(0, 3);
  const longest = Math.max(...lab.map(l => l.length), 1);
  const fs_ = m ? (lab.some(l => l.length > 9) ? 17 : 20) : longest <= 2 ? 64 : longest <= 6 ? 30 : longest <= 9 ? 24 : 19;   // text keys: big, centred
  const y0 = m ? (lab.length > 1 ? 102 : 116) : 72 + fs_ * .35 - (lab.length - 1) * (fs_ + 3) / 2;
  const glow = state === 'on' || state === 'bad' ? `<rect x="6" y="6" width="132" height="132" rx="14" fill="${col}" opacity=".16"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">` +
    `<rect width="144" height="144" fill="#05090d"/>${glow}` +
    `<rect x="4" y="4" width="136" height="136" rx="16" fill="none" stroke="${border}" stroke-width="${state === 'on' ? 5 : 3}"${state === 'unknown' ? ' stroke-dasharray="1 0"' : ''}/>` +
    (m ? iconGroup(vb, attrs, m[2], col, lab.length > 1 ? 14 : 22) : '') +
    lab.map((l, i) => `<text x="72" y="${(y0 + i * (fs_ + 3)).toFixed(1)}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${fs_}" fill="${offline ? '#6b7480' : '#e8f4ff'}">${esc(l)}</text>`).join('') +
    (offline ? `<text x="72" y="136" text-anchor="middle" font-family="Segoe UI, Arial" font-size="12" fill="#6b7480">PANEL OFF</text>` : '') +
    `</svg>`;
}

// pages for the Auto keys: each page's buttons in panel order (top row first), essential ones before folder items (emotes)
function pages(layout) {
  const all = buttons(layout), out = [];
  for (const p of layout.pages || []) {
    if (p.hidden) continue;
    const mine = all.filter(b => b.id.split('/')[0] === p.id && !b.status);
    if (!mine.length) continue;   // HAULING / STASH have no buttons: the keys stay on the last page
    const pos = b => { const parts = b.id.split('/'); return parts[parts.length - 1]; };
    const plain = mine.filter(b => !pos(b).includes('.')), folder = mine.filter(b => pos(b).includes('.'));
    // groups as on the panel (PERSONAL, WEAPON, ...); 'folder' = non-essential ones the panel folds (All Emotes): one folder key
    const groups = [];
    for (const b of plain) { const name = b.group || p.label; let g = groups.find(x => x.title === name && !x.folder); if (!g) groups.push(g = { title: name, folder: false, buttons: [] }); g.buttons.push(b); }
    for (const b of folder) { const name = b.group || 'More'; let g = groups.find(x => x.title === name && x.folder); if (!g) groups.push(g = { title: name, folder: true, buttons: [] }); g.buttons.push(b); }
    // the panel shows a folded group's first few buttons AND an 'All <Group>' folder: on the deck the folder alone is enough
    // (only the buttons the folder really has: a customized group may hold others, which stay)
    for (const f of groups.filter(g => g.folder)) {
      const i = groups.findIndex(g => !g.folder && ('all ' + g.title).toLowerCase() === f.title.toLowerCase());
      if (i < 0) continue;
      const inFolder = new Set(f.buttons.map(b => b.a));
      groups[i].buttons = groups[i].buttons.filter(b => !inFolder.has(b.a));
      if (!groups[i].buttons.length) groups.splice(i, 1);
    }
    out.push({ id: p.id, label: p.label, icon: p.icon || '', groups });
  }
  return out;
}

module.exports = { feed, buttons, pages, image, theme };
