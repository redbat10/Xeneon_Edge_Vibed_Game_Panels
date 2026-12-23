// Keybind resolution (Star Citizen defaults from Data.p4k + your actionmaps.xml) and key sending via Windows SendInput.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const p4k = require('./p4k');
const { parseCryXml, parseTextXml } = require('./cryxml');

// ---------- bindings ----------
// a finished .tmp file takes the real file's place; if another program (antivirus, backup) holds the real one, write into it instead
function swapIn(file, data) { fs.writeFileSync(file + '.tmp', data); try { fs.renameSync(file + '.tmp', file); } catch { fs.writeFileSync(file, data); try { fs.unlinkSync(file + '.tmp'); } catch { } } }
function loadBindings(scDir, channel, cacheDir) {
  const chDir = path.join(scDir, channel);
  const p4kPath = path.join(chDir, 'Data.p4k');
  const st = fs.statSync(p4kPath);
  const cache = path.join(cacheDir, `defaultProfile-${channel}-${st.size}.xml`);
  let raw;
  const read = () => { raw = p4k.extract(p4kPath, 'Data/Libs/Config/defaultProfile.xml'); fs.mkdirSync(cacheDir, { recursive: true }); swapIn(cache, raw); };
  const parse = () => { const p = parseCryXml(raw) || parseTextXml(raw.toString('utf8')); if (!p || !p.children || !p.children.some(c => c.tag === 'actionmap')) throw new Error('no actions in defaultProfile.xml'); return p; };
  const cached = fs.existsSync(cache); if (cached) raw = fs.readFileSync(cache); else read();
  let prof; try { prof = parse(); } catch (e) { if (!cached) throw e; read(); prof = parse(); }   // a damaged copy is read from the game again
  const modes = {};
  const am = prof.children.find(c => c.tag === 'ActivationModes');
  (am ? am.children : []).forEach(m => modes[m.attrs.name] = m.attrs);
  const actions = Object.create(null); // name -> {map, kb, mode}; no built-in names like 'constructor'
  for (const m of prof.children.filter(c => c.tag === 'actionmap')) {
    for (const a of m.children.filter(c => c.tag === 'action')) {
      const name = a.attrs.name;
      const kbChild = a.children.find(c => c.tag === 'keyboard');
      const kb = ((kbChild && kbChild.attrs.input) || a.attrs.keyboard || '').trim();
      const mode = (kbChild && kbChild.attrs.activationMode) || a.attrs.activationMode || '';
      if (!actions[name]) actions[name] = { map: m.attrs.name, kb, mode, def: kb };
    }
  }
  // user overrides
  const userXml = path.join(chDir, 'user', 'client', '0', 'Profiles', 'default', 'actionmaps.xml');
  let overrides = 0;
  if (fs.existsSync(userXml)) {
    const u = parseTextXml(fs.readFileSync(userXml, 'utf8'));
    const walk = n => {
      if (n.tag === 'action' && n.attrs.name) {
        for (const r of n.children.filter(c => c.tag === 'rebind')) {
          const inp = r.attrs.input || '';
          if (/^kb\d+_/.test(inp)) {
            const key = inp.replace(/^kb\d+_/, '').trim();
            const a = actions[n.attrs.name] || (actions[n.attrs.name] = { map: '?', mode: '' });
            a.kb = key; if (r.attrs.activationMode) a.mode = r.attrs.activationMode; overrides++;
          }
        }
      }
      (n.children || []).forEach(walk);
    };
    walk(u);
  }
  return { actions, modes, overrides, source: cache };
}

// How long to hold a key so SC's activation mode fires once.
function holdFor(mode, modes) {
  const m = modes[mode];
  if (!m) return 100;   // about 3-6 game frames, like a quick finger press
  const press = parseFloat(m.pressTriggerThreshold);
  const rel = parseFloat(m.releaseTriggerThreshold);
  if (press > 0) return Math.round(press * 1000) + 150;  // delayed_press*: hold past threshold
  if (rel > 0) return Math.min(100, Math.round(rel * 1000) - 50); // tap*: release before threshold
  return 100;
}
function isDoubleTap(mode) { return /double_tap/.test(mode || ''); }
function isHoldMode(mode) { return /^(hold|all|delayed_hold.*|hold_no_retrigger)$/.test(mode || ''); }

// ---------- scan codes ----------
const SC = { escape: 1, '1': 2, '2': 3, '3': 4, '4': 5, '5': 6, '6': 7, '7': 8, '8': 9, '9': 10, '0': 11, minus: 12, equals: 13, backspace: 14, tab: 15,
  q: 16, w: 17, e: 18, r: 19, t: 20, y: 21, u: 22, i: 23, o: 24, p: 25, lbracket: 26, rbracket: 27, enter: 28, lctrl: 29,
  a: 30, s: 31, d: 32, f: 33, g: 34, h: 35, j: 36, k: 37, l: 38, semicolon: 39, apostrophe: 40, grave: 41, lshift: 42, backslash: 43,
  z: 44, x: 45, c: 46, v: 47, b: 48, n: 49, m: 50, comma: 51, period: 52, slash: 53, rshift: 54, np_multiply: 55, lalt: 56, space: 57, capslock: 58,
  f1: 59, f2: 60, f3: 61, f4: 62, f5: 63, f6: 64, f7: 65, f8: 66, f9: 67, f10: 68, numlock: 69, scrolllock: 70,
  np_7: 71, np_8: 72, np_9: 73, np_subtract: 74, np_4: 75, np_5: 76, np_6: 77, np_add: 78, np_1: 79, np_2: 80, np_3: 81, np_0: 82, np_period: 83,
  f11: 87, f12: 88 };
const EXT = { rctrl: 29, ralt: 56, np_divide: 53, np_enter: 28, home: 71, up: 72, pgup: 73, left: 75, right: 77, end: 79, down: 80, pgdn: 81, insert: 82, delete: 83 };
const MOUSE = { mouse1: 1, mouse2: 2, mouse3: 3, mouse4: 4, mouse5: 5, mwheel_up: 'wu', mwheel_down: 'wd' };

// "lalt+n" -> [{sc, ext}] or {mouse}
function parseCombo(kb) {
  if (!kb) return null;
  const keys = [], mouse = [];
  for (let part of kb.toLowerCase().split('+')) {
    part = part.trim();
    if (!part) return null;
    if (part in SC) keys.push(SC[part] + ':0');
    else if (part in EXT) keys.push(EXT[part] + ':1');
    else if (part in MOUSE) mouse.push(MOUSE[part]);
    else return null; // axis or unknown -> not pressable
  }
  if (mouse.length > 1) return null;
  // modifiers first, whatever order the game wrote them in ("f6+lalt" must press Left Alt, then F6)
  const MODS = new Set([SC.lalt, SC.lshift, SC.rshift, SC.lctrl, EXT.rctrl, EXT.ralt].filter(x => x !== undefined).map(String));
  keys.sort((a, b) => (MODS.has(b.split(':')[0]) ? 1 : 0) - (MODS.has(a.split(':')[0]) ? 1 : 0));
  return { keys, mouse: mouse[0] || null };
}

// ---------- SendInput helper (one long-lived PowerShell process) ----------
const CS = String.raw`
using System; using System.Runtime.InteropServices; using System.Threading;
public static class SCK {
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, sc; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct MI { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public KI k; [FieldOffset(0)] public MI m; }
  [StructLayout(LayoutKind.Sequential)] struct IN { public uint type; public U u; }
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, IN[] i, int size);
  public static int Sent = 0, Failed = 0, LastErr = 0;
  static System.Collections.Generic.HashSet<int> held = new System.Collections.Generic.HashSet<int>();
  static System.Collections.Generic.HashSet<string> heldMouse = new System.Collections.Generic.HashSet<string>();
  public static void ReleaseAll() {
    foreach (var k in new System.Collections.Generic.List<int>(held)) Key(k >> 1, (k & 1) == 1, true);
    foreach (var b in new System.Collections.Generic.List<string>(heldMouse)) Mouse(b, true);
    held.Clear(); heldMouse.Clear(); }
  static void Key(int sc, bool ext, bool up) { int id = (sc << 1) | (ext ? 1 : 0); if (up) held.Remove(id); else held.Add(id); var i = new IN[1]; i[0].type = 1; i[0].u.k.sc = (ushort)sc; i[0].u.k.flags = 8u | (ext ? 1u : 0u) | (up ? 2u : 0u);
    if (SendInput(1, i, Marshal.SizeOf(typeof(IN))) == 1) Sent++; else { Failed++; LastErr = Marshal.GetLastWin32Error(); } }
  public static string Stats() { return "sent=" + Sent + " failed=" + Failed + " lastErr=" + LastErr + " size=" + Marshal.SizeOf(typeof(IN)); }
  static void Mouse(string b, bool up) { if (b != "wu" && b != "wd") { if (up) heldMouse.Remove(b); else heldMouse.Add(b); } var i = new IN[1]; i[0].type = 0; uint f = 0; uint d = 0;
    if (b == "wu") { f = 0x800; d = 120; } else if (b == "wd") { f = 0x800; d = unchecked((uint)-120); }
    else if (b == "1") f = up ? 4u : 2u; else if (b == "2") f = up ? 0x10u : 8u; else if (b == "3") f = up ? 0x40u : 0x20u;
    else { f = up ? 0x100u : 0x80u; d = (uint)(b == "4" ? 1 : 2); }
    if ((b == "wu" || b == "wd") && up) return;
    i[0].u.m.flags = f; i[0].u.m.data = d; SendInput(1, i, Marshal.SizeOf(typeof(IN))); }
  // keys "29:0,49:0"  mouse "" or "1"
  public static void Down(string keys, string mouse) { foreach (var k in Split(keys)) { var p = k.Split(':'); Key(int.Parse(p[0]), p[1]=="1", false); Thread.Sleep(50);} if (mouse != "-") Mouse(mouse, false); }
  public static void Up(string keys, string mouse) { if (mouse != "-") Mouse(mouse, true); var a = Split(keys); Array.Reverse(a); foreach (var k in a) { var p = k.Split(':'); Key(int.Parse(p[0]), p[1]=="1", true); Thread.Sleep(40);} }
  static string[] Split(string s) { return (s.Length == 0 || s == "-") ? new string[0] : s.Split(','); }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  public static int ForegroundPid() { int pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); return pid; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  // the SC Panel monitor window has the keyboard (you clicked it) and a key button was pressed: hand the keyboard back
  // to the game first. Only from our own window, never from any other program.
  public static void GameFront(string proc) {
    IntPtr fg = GetForegroundWindow(); var sb = new System.Text.StringBuilder(64); GetWindowText(fg, sb, 64);
    if (sb.ToString() != "SC Panel") return;
    foreach (var p in System.Diagnostics.Process.GetProcessesByName(proc)) {
      IntPtr h = p.MainWindowHandle; if (h == IntPtr.Zero) continue;
      int fpid; uint a = (uint)GetWindowThreadProcessId(fg, out fpid), me = GetCurrentThreadId();
      AttachThreadInput(a, me, true); SetForegroundWindow(h); AttachThreadInput(a, me, false);
      Thread.Sleep(80); return;
    }
  }
}`;
const PS_LOOP = `
Add-Type -TypeDefinition @'
${CS}
'@
[Console]::Out.WriteLine('READY'); [Console]::Out.Flush()
while ($true) {
  $l = [Console]::In.ReadLine(); if ($l -eq $null) { [SCK]::ReleaseAll(); break }
  $p = $l.Split(' ')
  try {
    switch ($p[0]) {
      'D' { [SCK]::Down($p[1], $p[2]) }
      'U' { [SCK]::Up($p[1], $p[2]) }
      'R' { [SCK]::ReleaseAll() }
      'S' { [Console]::Out.WriteLine('STATS ' + [SCK]::Stats()); [Console]::Out.Flush() }
      'G' { [SCK]::GameFront($p[1]) }
      'F' { $fp = [SCK]::ForegroundPid(); $n = ''; try { $n = (Get-Process -Id $fp).ProcessName } catch {}; [Console]::Out.WriteLine('FG ' + $p[1] + ' ' + $n); [Console]::Out.Flush() }
    }
  } catch { [Console]::Out.WriteLine('ERR ' + $_); [Console]::Out.Flush() }
}`;

class KeySender {
  constructor(log) {
    this.log = log; this.ready = false; this.dead = false; this.waiters = new Map(); this.asked = 0; this.held = new Set();   // held: what is down right now, so a new helper can let go of it if this one dies
    const enc = Buffer.from(PS_LOOP, 'utf16le').toString('base64');
    this.ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let buf = '';
    this.ps.stdout.on('data', d => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line === 'READY') { this.ready = true; log('Key sender ready'); }
        else if (line.startsWith('FG ')) { const [, n, name] = /^FG (\d+) ?(.*)$/.exec(line) || []; const w = this.waiters.get(+n); if (w) w(name || ''); }
        else if (line) log('keysender:', line);
      }
    });
    this.ps.stderr.on('data', d => log('keysender err:', String(d).trim()));
    this.ps.on('exit', c => { this.ready = false; this.dead = true; for (const w of [...this.waiters.values()]) w(''); log('Key sender exited', c); });
    // could not start (antivirus, policy) or writing after it died: log it, never take the panel service down
    this.ps.on('error', e => { this.ready = false; this.dead = true; log('Key sender failed:', e.message); });
    this.ps.stdin.on('error', e => { this.ready = false; this.dead = true; log('Key sender pipe:', e.message); });
  }
  send(cmd) { if (this.ps.exitCode === null && !this.ps.killed) try { this.ps.stdin.write(cmd + '\n'); } catch (e) { this.log('Key sender write:', e.message); } }
  down(combo) { const c = `${combo.keys.join(',') || '-'} ${combo.mouse || '-'}`; this.held.add(c); this.send('D ' + c); }
  up(combo) { const c = `${combo.keys.join(',') || '-'} ${combo.mouse || '-'}`; if (!this.dead && this.ps.exitCode === null) this.held.delete(c); this.send('U ' + c); }   // helper gone: stays on the list for the next one
  // the front window's process name; every question has a number, so a late answer never goes to a newer question
  foreground() {
    return new Promise(r => {
      const n = ++this.asked, w = v => { clearTimeout(t); this.waiters.delete(n); r(v); };
      const t = setTimeout(() => w(''), 1500);
      this.waiters.set(n, w); this.send('F ' + n);
    });
  }
  async tap(combo, holdMs, times = 1) {
    for (let t = 0; t < times; t++) {
      this.down(combo); await sleep(holdMs); this.up(combo);
      if (t < times - 1) await sleep(70);
    }
  }
  takeOver(old) { for (const c of old.held) this.send('U ' + c); old.held.clear(); old.stop(); }   // the old helper died with keys down
  releaseAll() { this.held.clear(); this.send('R'); }
  // Release everything, close stdin so the helper exits by itself; force-kill only as a last resort.
  stop() { try { this.send('R'); this.ps.stdin.end(); setTimeout(() => { try { this.ps.kill(); } catch { } }, 1500).unref(); } catch { } }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Mouse-axis defaults that have a wheel equivalent.
const WHEEL_ALIAS = { __proto__: null, v_increase_mining_throttle: 'mwheel_up', v_decrease_mining_throttle: 'mwheel_down',
  v_salvage_increase_beam_spacing: 'mwheel_up', v_salvage_decrease_beam_spacing: 'mwheel_down' };

// ---------- "Set up keys": give unbound panel actions a free keyboard combo in actionmaps.xml ----------
// Only call with Star Citizen closed (the game rewrites actionmaps.xml on exit). Backs the file up first.
function planBindings(bindings, actionNames) {
  const norm = s => s.toLowerCase().split('+').map(x => x.trim()).sort().join('+');
  const used = new Set(Object.values(bindings.actions).map(a => norm(a.kb || '')).filter(Boolean));
  const mods = ['rctrl', 'ralt+rshift', 'rctrl+rshift', 'rctrl+ralt'];
  const keys = ['np_0', 'np_1', 'np_2', 'np_3', 'np_4', 'np_5', 'np_6', 'np_7', 'np_8', 'np_9', 'np_add', 'np_subtract', 'np_multiply', 'np_divide', 'np_period',
    'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12', 'insert', 'home', 'pgup', 'delete', 'end', 'pgdn'];
  const pool = [];
  for (const m of mods) for (const k of keys) { const c = m + '+' + k; if (!used.has(norm(c))) pool.push(c); }
  const plan = [];
  for (const name of actionNames) {
    const a = bindings.actions[name];
    if (!a || a.map === '?' || !/^[\w.-]+$/.test(name + a.map) || parseCombo(a.kb) || WHEEL_ALIAS[name]) continue;
    const combo = pool.shift(); if (!combo) break;
    plan.push({ action: name, map: a.map, kb: combo });
  }
  return plan;
}
function applyBindings(scDir, channel, plan) {
  const file = path.join(scDir, channel, 'user', 'client', '0', 'Profiles', 'default', 'actionmaps.xml');
  if (!fs.existsSync(file)) throw new Error('actionmaps.xml not found (bind one key in game once, then retry)');
  let xml = fs.readFileSync(file, 'utf8');
  const backup = file.replace(/\.xml$/, '.before-edge-mfd-' + new Date().toISOString().replace(/[:.]/g, '-') + '.xml');
  fs.copyFileSync(file, backup);
  const nl = xml.includes('\r\n') ? '\r\n' : '\n';
  for (const p of plan) {
    const actRe = new RegExp('(<actionmap name="' + p.map + '">[\\s\\S]*?)(<action name="' + p.action + '">)([\\s\\S]*?)(</action>)');
    const mapRe = new RegExp('<actionmap name="' + p.map + '">');
    const rebind = '<rebind input="kb1_' + p.kb + '"/>';
    const m = xml.match(actRe);
    if (m && !m[1].includes('</actionmap>')) {
      // action exists in this map: drop old kb rebind, add ours
      const inner = m[3].replace(/\s*<rebind input="kb\d+_[^"]*"\s*\/>/g, '');
      xml = xml.replace(actRe, (all, a, b, c, d) => a + b + inner + nl + '    ' + rebind + nl + '   ' + d);
    } else if (mapRe.test(xml)) {
      xml = xml.replace(mapRe, s => s + nl + '   <action name="' + p.action + '">' + nl + '    ' + rebind + nl + '   </action>');
    } else {
      xml = xml.replace(/(\s*)<\/ActionProfiles>/, nl + '  <actionmap name="' + p.map + '">' + nl + '   <action name="' + p.action + '">' + nl + '    ' + rebind + nl + '   </action>' + nl + '  </actionmap>$1</ActionProfiles>');
    }
  }
  swapIn(file, xml);   // swapped in whole: never half a keybind file
  return { file, backup, count: plan.length };
}

module.exports = { WHEEL_ALIAS, planBindings, applyBindings, loadBindings, parseCombo, holdFor, isDoubleTap, isHoldMode, KeySender, SC, EXT };
