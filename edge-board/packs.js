// Game panel packs: load, check, install, remove, share. Plain Node.js (no packages).
//
// A pack is a folder (or a .zip of one) with a game.json in it. See GAME-PANELS.md for the full format. Short version:
//   { "format": 1, "id": "mygame", "name": "My Game", "version": "1.0", "author": "you", "description": "...",
//     "process": "MyGame.exe",                       // how the board knows the game is running; keys go ONLY to this window
//     "panel": { "type": "buttons", "columns": 6, "buttons": [ { "label": "Map", "keys": "KeyM", "icon": "map" } ] } }
//   panel types:  "buttons" (made with the board's panel maker, no code)
//                 "page"    (your own index.html in the pack; it can press keys through /<id>/api/press)
//                 "url"     (a page from the pack's own local program, e.g. Star Citizen's panel; "service" says what to start)
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
// files a pack may contain (anything else is refused, so a pack can't smuggle in programs unless it says it runs one)
const PAGE_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.css', '.json', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico',
  '.woff', '.woff2', '.ttf', '.txt', '.md', '.mp3', '.ogg', '.wav']);
const MAX_FILES = 3000, MAX_BYTES = 300 * 2 ** 20, MAX_JSON = 2 ** 20;

// ---------- game keys: KeyboardEvent.code names -> scan code (0x100 = extended key)
const SCAN = {
  Escape: 0x01, Digit1: 0x02, Digit2: 0x03, Digit3: 0x04, Digit4: 0x05, Digit5: 0x06, Digit6: 0x07, Digit7: 0x08, Digit8: 0x09, Digit9: 0x0A, Digit0: 0x0B,
  Minus: 0x0C, Equal: 0x0D, Backspace: 0x0E, Tab: 0x0F, KeyQ: 0x10, KeyW: 0x11, KeyE: 0x12, KeyR: 0x13, KeyT: 0x14, KeyY: 0x15, KeyU: 0x16, KeyI: 0x17,
  KeyO: 0x18, KeyP: 0x19, BracketLeft: 0x1A, BracketRight: 0x1B, Enter: 0x1C, ControlLeft: 0x1D, KeyA: 0x1E, KeyS: 0x1F, KeyD: 0x20, KeyF: 0x21,
  KeyG: 0x22, KeyH: 0x23, KeyJ: 0x24, KeyK: 0x25, KeyL: 0x26, Semicolon: 0x27, Quote: 0x28, Backquote: 0x29, ShiftLeft: 0x2A, Backslash: 0x2B,
  KeyZ: 0x2C, KeyX: 0x2D, KeyC: 0x2E, KeyV: 0x2F, KeyB: 0x30, KeyN: 0x31, KeyM: 0x32, Comma: 0x33, Period: 0x34, Slash: 0x35, ShiftRight: 0x36,
  NumpadMultiply: 0x37, AltLeft: 0x38, Space: 0x39, CapsLock: 0x3A, F1: 0x3B, F2: 0x3C, F3: 0x3D, F4: 0x3E, F5: 0x3F, F6: 0x40, F7: 0x41, F8: 0x42,
  F9: 0x43, F10: 0x44, ScrollLock: 0x46, Numpad7: 0x47, Numpad8: 0x48, Numpad9: 0x49, NumpadSubtract: 0x4A, Numpad4: 0x4B, Numpad5: 0x4C,
  Numpad6: 0x4D, NumpadAdd: 0x4E, Numpad1: 0x4F, Numpad2: 0x50, Numpad3: 0x51, Numpad0: 0x52, NumpadDecimal: 0x53, IntlBackslash: 0x56,
  F11: 0x57, F12: 0x58, NumpadEnter: 0x11C, ControlRight: 0x11D, NumpadDivide: 0x135, AltRight: 0x138, Home: 0x147, ArrowUp: 0x148,
  PageUp: 0x149, ArrowLeft: 0x14B, ArrowRight: 0x14D, End: 0x14F, ArrowDown: 0x150, PageDown: 0x151, Insert: 0x152, Delete: 0x153,
};
const MODS = new Set(['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight']);
// "ControlLeft+ShiftLeft+F7" -> { mods: [0x1D, 0x2A], key: 0x41 }. Windows keys are not allowed (they would leave the game).
function parseKeys(s) {
  const parts = String(s || '').split('+').map(x => x.trim()).filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const mods = [], keys = [];
  for (const p of parts) { if (!(p in SCAN)) return null; (MODS.has(p) ? mods : keys).push(p); }
  if (keys.length > 1) return null;
  const key = keys.length ? keys[0] : mods.pop();                // a lone modifier is allowed (e.g. hold Shift)
  if (!key) return null;
  // Windows acts on these itself (switch window, Start menu, Task Manager): they would leave the game
  const has = x => mods.concat(key).some(m => m.startsWith(x));
  if (has('Alt') && ['Tab', 'Escape', 'Space'].includes(key) || has('Control') && key === 'Escape') return null;
  const order = ['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight'];   // Ctrl/Shift/Alt always first
  mods.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { mods: mods.map(m => SCAN[m]), key: SCAN[key], text: mods.concat(key).join('+') };
}

// ---------- zip (read + write), enough for packs: stored and deflated files
function readZip(file) {
  if (fs.statSync(file).size > MAX_BYTES) throw new Error('zip is too big (over 300 MB)');
  const b = fs.readFileSync(file);
  let e = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip file');
  const count = b.readUInt16LE(e + 10); let p = b.readUInt32LE(e + 16);
  if (count > MAX_FILES) throw new Error('too many files in the zip');
  const out = []; let total = 0;
  for (let n = 0; n < count; n++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('broken zip');
    const method = b.readUInt16LE(p + 10), csize = b.readUInt32LE(p + 20), usize = b.readUInt32LE(p + 24);
    const nl = b.readUInt16LE(p + 28), xl = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), lho = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + nl).replace(/\\/g, '/'); p += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    total += usize; if (total > MAX_BYTES) throw new Error('zip is too big (over 300 MB)');
    const d0 = lho + 30 + b.readUInt16LE(lho + 26) + b.readUInt16LE(lho + 28), raw = b.subarray(d0, d0 + csize);
    let data = null;
    if (method === 0) data = raw;
    else if (method === 8) { try { data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, usize) }); } catch { throw new Error('broken or oversized file in the zip: ' + name); } }
    if (!data) throw new Error('zip uses an unsupported compression: ' + name);
    if (data.length !== usize) throw new Error('file size in the zip does not match: ' + name);   // the size limit above relies on the declared size
    out.push({ name, data });
  }
  return out;
}
function writeZip(file, entries) {   // entries: [{ name, data }]
  const parts = [], central = []; let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8'), comp = zlib.deflateRawSync(e.data), crc = zlib.crc32(e.data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(e.data.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(e.data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, name, comp); central.push(c, name); off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  fs.writeFileSync(file, Buffer.concat([...parts, cd, end]));
}

// ---------- reading and checking a pack
function safeRel(name) {   // a file path inside a pack: no drive letters, no "..", no hidden tricks
  const n = name.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!n || n.startsWith('/') || /^[a-z]:/i.test(n) || n.split('/').some(s => s === '..' || s === '' || /[<>:"|?*\x00-\x1f]/.test(s) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))) return null;
  return n;
}
// files: [{ name, data }] relative to the pack root (game.json at the top, or inside one top folder)
function checkPack(files) {
  const problems = [];
  let root = '';
  if (!files.some(f => f.name === 'game.json')) {
    const tops = new Set(files.map(f => f.name.split('/')[0]));
    const gj = files.find(f => /^[^/]+\/game\.json$/.test(f.name));
    if (tops.size === 1 && gj) root = gj.name.split('/')[0] + '/';
    else throw new Error('no game.json found (it must be at the top of the pack)');
  }
  const list = [], seen = new Set();
  for (const f of files) {
    if (!f.name.startsWith(root)) continue;
    const rel = safeRel(f.name.slice(root.length)); if (!rel) throw new Error('unsafe file path in the pack: ' + f.name);
    // Windows treats Game.json, game.json and "game.json." as the same file: a second copy could replace the checked one
    if (rel.split('/').some(p => /[. ]$/.test(p))) throw new Error('file name ends in a dot or space: ' + f.name);
    const key = rel.toLowerCase(); if (seen.has(key)) throw new Error('the pack has the same file twice: ' + f.name); seen.add(key);
    list.push({ name: rel, data: f.data });
  }
  if (list.find(f => f.name === 'game.json').data.length > MAX_JSON) throw new Error('game.json is too big');
  let g; try { g = JSON.parse(list.find(f => f.name === 'game.json').data.toString('utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Error('game.json is not valid JSON: ' + e.message); }
  const game = normalize(g, problems); delete game.builtin;   // only packs that ship with the board are built in
  game.exe = '';   // where the game is on the maker's PC means nothing here (and a network path would make this PC contact another one)
  const svc = game.panel.service;
  const runs = svc ? (svc.node ? 'node ' + svc.node : svc.exe) : null;
  for (const f of list) {
    const ext = path.extname(f.name).toLowerCase();
    if (!PAGE_EXT.has(ext) && !(runs && game.panel.type === 'url')) problems.push('file type not allowed in a pack: ' + f.name);
  }
  if (runs) {
    const file = svc.node || svc.exe;
    if (!list.some(f => f.name === file)) problems.push('the program it says it runs is not in the pack: ' + file);
  }
  if (game.panel.type === 'page' && !list.some(f => f.name === game.panel.page)) problems.push('panel page missing: ' + game.panel.page);
  return { game, files: list, problems, runs, bytes: list.reduce((a, f) => a + f.data.length, 0) };
}
const BUILTIN = { starcitizen: 'starcitizen' };   // packs that ship with the board
const RESERVED_IDS = new Set(['board', 'games', 'frame', 'wait', 'settings', 'api', 'w', 'icon']);
const NOT_A_GAME = new Set(['explorer.exe', 'cmd.exe', 'powershell.exe', 'pwsh.exe', 'windowsterminal.exe', 'conhost.exe', 'openconsole.exe', 'wt.exe',
  'chrome.exe', 'msedge.exe', 'firefox.exe', 'brave.exe', 'opera.exe', 'vivaldi.exe', 'discord.exe', 'notepad.exe', 'regedit.exe', 'mmc.exe', 'taskmgr.exe',
  'rundll32.exe', 'mshta.exe', 'wscript.exe', 'cscript.exe', 'node.exe', 'python.exe', 'code.exe', 'steam.exe', 'steamwebhelper.exe', 'epicgameslauncher.exe', 'icue.exe',
  // terminals, remote control, password managers, mail, office, other chat: a key press there can do real harm
  'mintty.exe', 'bash.exe', 'sh.exe', 'wsl.exe', 'wslhost.exe', 'alacritty.exe', 'wezterm-gui.exe', 'wezterm.exe', 'kitty.exe', 'putty.exe', 'hyper.exe', 'tabby.exe', 'warp.exe', 'conemu.exe', 'conemu64.exe', 'cmder.exe', 'ssh.exe',
  'powershell_ise.exe', 'mstsc.exe', 'anydesk.exe', 'teamviewer.exe', 'searchhost.exe', 'searchapp.exe', 'startmenuexperiencehost.exe', 'shellexperiencehost.exe', 'applicationframehost.exe', 'svchost.exe', 'textinputhost.exe', 'powertoys.exe',
  'powertoys.powerlauncher.exe', 'keepass.exe', 'keepassxc.exe', '1password.exe', 'bitwarden.exe', 'lastpass.exe', 'dashlane.exe', 'enpass.exe', 'protonpass.exe', 'outlook.exe', 'olk.exe', 'thunderbird.exe', 'winword.exe', 'excel.exe', 'powerpnt.exe',
  'onenote.exe', 'notepad++.exe', 'wordpad.exe', 'sublime_text.exe', 'devenv.exe', 'cursor.exe', 'idea64.exe', 'pycharm64.exe', 'webstorm64.exe', 'rider64.exe', 'slack.exe', 'teams.exe', 'ms-teams.exe', 'telegram.exe', 'whatsapp.exe', 'signal.exe',
  'zoom.exe', 'skype.exe', 'discordcanary.exe', 'discordptb.exe', 'chromium.exe', 'arc.exe', 'librewolf.exe', 'waterfox.exe', 'tor.exe', 'iexplore.exe', 'msiexec.exe', 'control.exe', 'systemsettings.exe', 'services.exe', 'wmplayer.exe', 'edge board.exe']);
function normalize(g, problems = []) {
  if (!g || typeof g !== 'object') g = {};
  const s = (v, n) => String(v == null ? '' : v).slice(0, n);
  const o = { format: 1, id: s(g.id, 40).toLowerCase(), name: s(g.name, 40), version: s(g.version || '1.0', 20).replace(/[^\w.+-]/g, '') || '1.0', author: s(g.author, 60),
    description: s(g.description, 300), process: s(g.process, 80), exe: /^[A-Za-z]:\\[^:]*$/.test(s(g.exe, 400)) ? s(g.exe, 400) : '', auto_open: g.auto_open !== false };
  if (g.builtin && BUILTIN[o.id] === g.builtin) o.builtin = g.builtin;   // only the shipped ids may be built in
  if (!ID_RE.test(o.id)) problems.push('id must be lowercase letters, numbers and dashes: "' + o.id + '"');
  if (RESERVED_IDS.has(o.id)) problems.push('"' + o.id + '" is a name the board uses itself: pick another id');
  if (NOT_A_GAME.has(o.process.toLowerCase())) problems.push('"' + o.process + '" is a Windows, browser or chat program, not a game: a panel may only press keys into a game');
  if (!o.name) problems.push('name is missing');
  if (!/^[^\\/:*?"<>|]+\.exe$/i.test(o.process)) problems.push('process must be the game\'s .exe name (like MyGame.exe), got "' + o.process + '"');
  const p = g.panel && typeof g.panel === 'object' ? g.panel : {}; const t = p.type;
  if (t === 'buttons') {
    const buttons = (Array.isArray(p.buttons) ? p.buttons : []).slice(0, 96).map(b => {
      const k = b && b.keys ? parseKeys(b.keys) : null;
      if (b && b.keys && !k) problems.push('button "' + s(b.label, 30) + '": unknown key "' + s(b.keys, 60) + '"');
      return { label: s(b && b.label, 30), keys: k ? k.text : '', icon: s(b && b.icon, 20).replace(/[^a-z0-9]/g, ''), ms: Math.max(30, Math.min(1500, Number(b && b.ms) || 100)),
        color: /^#[0-9a-f]{6}$/i.test(b && b.color) ? b.color : '', group: s(b && b.group, 30) };
    });
    o.panel = { type: 'buttons', columns: Math.max(2, Math.min(12, Number(p.columns) || 6)), buttons };
  } else if (t === 'page') {
    const page = safeRel(s(p.page || 'index.html', 200)); if (!page) problems.push('panel page path is not allowed');
    o.panel = { type: 'page', page: page || 'index.html' };
  } else if (t === 'url') {
    const url = s(p.url, 200); if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(url)) problems.push('panel url must be on this PC (http://127.0.0.1:<port>/)');
    o.panel = { type: 'url', url };
    if (p.service) {
      const sv = {}; if (p.service.node) sv.node = safeRel(s(p.service.node, 200)); else if (p.service.exe) sv.exe = safeRel(s(p.service.exe, 200));
      if (!sv.node && !sv.exe) problems.push('service must be { "node": "file.js" } or { "exe": "file.exe" } inside the pack');
      sv.check = s(p.service.check || '/', 100); o.panel.service = sv;
    }
  } else { problems.push('panel.type must be "buttons", "page" or "url"'); o.panel = { type: 'broken' }; }   // never without a panel: one bad game.json must not stop the board
  return o;
}

// ---------- the packs folder
function create(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const api = {
    dir,
    list() {   // all installed packs (bad ones are skipped and reported)
      const out = Object.create(null);
      for (const id of fs.readdirSync(dir)) {
        const f = path.join(dir, id, 'game.json'); if (!ID_RE.test(id) || !fs.existsSync(f)) continue;
        try { const probs = []; const g = normalize(JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')), probs); if (g.id === id) out[id] = Object.assign(g, { problems: probs }); } catch { }
      }
      return out;
    },
    read(source) {   // a .zip file or a folder -> checked pack (not installed yet)
      let files;
      if (fs.statSync(source).isDirectory()) {
        files = []; let total = 0;
        (function walk(d, rel) {
          for (const n of fs.readdirSync(d)) {
            const p = path.join(d, n), r = rel ? rel + '/' + n : n, st = fs.lstatSync(p); if (st.isSymbolicLink()) continue;   // a link could point at any file of yours
            if (st.isDirectory()) walk(p, r); else { total += st.size; if (files.length >= MAX_FILES || total > MAX_BYTES) throw new Error('folder is too big for a pack'); files.push({ name: r, data: fs.readFileSync(p) }); }
          }
        })(source, '');
      } else files = readZip(source);
      return checkPack(files);
    },
    install(pack) {   // writes into games/<id>, replacing an older copy
      const target = path.join(dir, pack.game.id), tmp = target + '.new-' + Date.now();
      const game = Object.assign({}, pack.game); delete game.problems; delete game.builtin;   // the checked copy, not the raw file
      try { for (const f of pack.files) { const p = path.join(tmp, ...f.name.split('/')); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.name === 'game.json' ? JSON.stringify(game, null, 2) : f.data); } }
      catch (e) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } throw e; }   // disk full: nothing half-made stays behind
      // swap in: old copy aside first, so a locked file can't leave you with half a pack
      const old = target + '.old-' + Date.now();
      if (fs.existsSync(target)) fs.renameSync(target, old);
      try { fs.renameSync(tmp, target); } catch (e) { if (fs.existsSync(old)) fs.renameSync(old, target); throw e; }
      if (fs.existsSync(old)) try { fs.rmSync(old, { recursive: true, force: true }); } catch { }
      return pack.game.id;
    },
    save(g) {   // a "buttons" pack from the panel maker
      const probs = []; const game = normalize(g, probs); if (game.panel.type !== 'buttons') probs.push('only button panels can be saved here');
      if (probs.length) return { ok: false, problems: probs };
      const d = path.join(dir, game.id); fs.mkdirSync(d, { recursive: true });
      const f = path.join(d, 'game.json'); const j = JSON.stringify(game, null, 2); fs.writeFileSync(f + '.tmp', j); try { fs.renameSync(f + '.tmp', f); } catch { fs.writeFileSync(f, j); try { fs.unlinkSync(f + '.tmp'); } catch { } }   // never half a panel
      return { ok: true, id: game.id, game };
    },
    remove(id) { if (!ID_RE.test(id)) return false; const d = path.join(dir, id); if (!fs.existsSync(path.join(d, 'game.json'))) return false; fs.rmSync(d, { recursive: true, force: true }); return true; },
    exportZip(id, outFile) {   // share a pack: <name>.edgepanel.zip
      const d = path.join(dir, id), entries = [];
      (function walk(p, rel) { for (const n of fs.readdirSync(p)) { const f = path.join(p, n), r = rel ? rel + '/' + n : n, st = fs.lstatSync(f); if (st.isSymbolicLink() || /\.(log|tmp|local\.\w+)$/i.test(n)) continue; if (st.isDirectory()) walk(f, r); else entries.push({ name: r, data: fs.readFileSync(f) }); } })(d, '');
      // the game's .exe path on YOUR PC is personal: leave it out of the shared copy
      const gj = entries.find(e => e.name === 'game.json'); if (gj) { const g = JSON.parse(gj.data.toString('utf8')); delete g.exe; gj.data = Buffer.from(JSON.stringify(g, null, 2)); }
      writeZip(outFile, entries); return outFile;
    },
  };
  return api;
}

module.exports = { create, parseKeys, readZip, writeZip, checkPack, normalize, SCAN, PAGE_EXT };
