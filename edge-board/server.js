// Edge Board for Windows: the local service behind the board page.
// Plain Node.js (no packages). Listens on 127.0.0.1 only.
//   node server.js [--port 29450] [--cdp-port 29451] [--pack-port 29452]
// Serves board/ (the page, settings, game panels manager), live data (/api/state), actions (/api/act), taps from the host
// window (/api/tap), the host's instructions (/api/host: which screen, show, Discord docked or not) and game panel packs.
// Game panel packs are served from a SECOND port (29452), so a pack's page can never use the board's own controls
// (settings, app buttons): it can only show itself and press keys into its own game while that game is in front.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
// Windows' own programs by full path: a file with the same name in the current folder can't run instead
const WIN = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32'), WINEXE = { powershell: path.join(WIN, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), tasklist: path.join(WIN, 'tasklist.exe'), rundll32: path.join(WIN, 'rundll32.exe'), wscript: path.join(WIN, 'wscript.exe'), explorer: path.join(WIN, '..', 'explorer.exe') };
const os = require('os');
const { spawn, execFile } = require('child_process');

const ROOT = __dirname;
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(opt('port', 29450));
const CDP_PORT = Number(opt('cdp-port', 29451));
const PACK_PORT = Number(opt('pack-port', 29452));
const P = require('./packs');
const CACHE = path.join(ROOT, 'cache');
const CONF_FILE = path.join(ROOT, 'config.json');
fs.mkdirSync(CACHE, { recursive: true });

const LOG = path.join(CACHE, 'server.log');
let logN = 0;
function log(...a) { try {
  if (logN++ % 200 === 0 && fs.existsSync(LOG) && fs.statSync(LOG).size > 5e6) fs.renameSync(LOG, LOG + '.old');   // never more than about 10 MB of log
  fs.appendFileSync(LOG, new Date().toISOString() + ' ' + a.join(' ') + '\n'); } catch { } }

// last line of defence for an 8-hour session: log anything unexpected and keep running
process.on('uncaughtException', e => { try { log('unexpected error (kept running):', e && e.stack || e); } catch { } });
process.on('unhandledRejection', e => { try { log('unexpected error (kept running):', e && e.stack || e); } catch { } });

// ---------- settings (config.json = your changes on top of config.default.json)
const DEFAULTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.default.json'), 'utf8'));
// apps.local.json (optional, your own, never shared): companion apps a game panel may dock, e.g. a tool you use next to a game
try { const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps.local.json'), 'utf8')); delete L._note; DEFAULTS.apps = Object.assign({}, DEFAULTS.apps, L); } catch { }
function merge(d, u) {
  if (Array.isArray(d)) return Array.isArray(u) ? u : d;
  if (d && typeof d === 'object') { const o = {}; for (const k of new Set([...Object.keys(d), ...Object.keys(u || {})])) o[k] = k in d ? merge(d[k], (u || {})[k]) : u[k]; return o; }
  return u === undefined || u === null && d !== null ? d : u;
}
// settings from disk go through the same checks as settings saved from the page (a hand-edited or old file can't crash us);
// a leading BOM (Windows PowerShell 5.1 writes one) is ignored
let CONF = loadConf();
function loadConf() {
  let raw = {}, txt = null; try { txt = fs.readFileSync(CONF_FILE, 'utf8').replace(/^\uFEFF/, ''); } catch { }   // no file yet: the defaults
  if (txt !== null) try { raw = JSON.parse(txt); } catch (e) {   // damaged: keep a copy, or the next save would replace your settings for good
    try { if (!fs.readdirSync(ROOT).some(n => n.startsWith('config.json.damaged-'))) fs.copyFileSync(CONF_FILE, CONF_FILE + '.damaged-' + Date.now()); } catch { } log('config.json could not be read, copy kept:', e.message); }
  try { return sanitize(raw); } catch (e) { console.error('config.json ignored:', e.message); return sanitize({}); }
}
// written next to it and swapped in: a crash or power cut in the middle of a save can't leave half a settings file
// (if another program holds the real file, write into it instead)
function saveConf(c) { const j = JSON.stringify(c, null, 2); fs.writeFileSync(CONF_FILE + '.tmp', j); try { fs.renameSync(CONF_FILE + '.tmp', CONF_FILE); } catch { fs.writeFileSync(CONF_FILE, j); try { fs.unlinkSync(CONF_FILE + '.tmp'); } catch { } } }
function sanitize(c) {
  const o = merge(DEFAULTS, c);
  o.accent = /^#[0-9a-f]{6}$/i.test(o.accent) ? o.accent : DEFAULTS.accent;
  o.volume_step = [1, 2, 5, 10].includes(Number(o.volume_step)) ? Number(o.volume_step) : 5;
  o.mode = o.mode === 'icue' ? 'icue' : 'board';   // board = the Edge Board owns the screen; icue = iCUE does, we only show for games
  o.discord_third = ['left', 'middle', 'right'].includes(o.discord_third) ? o.discord_third : 'right';
  if (o.mode === 'board' && o.discord_third === 'middle') o.discord_third = 'right';   // the board can only make room at a side
  for (const g of ['widgets', 'buttons']) for (const k of Object.keys(o[g])) o[g][k] = o[g][k] !== false;
  for (const k of ['enabled', 'clock_24h', 'discord_hide_members', 'pointer_return']) o[k] = !!o[k];
  o.sensors.source = ['auto', 'lhm', 'hwinfo', 'none'].includes(o.sensors.source) ? o.sensors.source : 'auto';
  o.sensors.fps = ['auto', 'presentmon', 'hwinfo', 'none'].includes(o.sensors.fps) ? o.sensors.fps : 'auto';
  o.sensors.presentmon = typeof o.sensors.presentmon === 'string' && /\.exe$/i.test(o.sensors.presentmon) ? o.sensors.presentmon : '';
  o.screen = /^(auto|\\\\\.\\DISPLAY\d{1,2})$/.test(o.screen) ? o.screen : 'auto';
  for (const [id, g] of Object.entries(o.games || {})) {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || !g || typeof g !== 'object') { delete o.games[id]; continue; }
    if ('enabled' in g) g.enabled = g.enabled !== false; if ('auto_open' in g) g.auto_open = g.auto_open !== false; if ('icue_profile' in g) g.icue_profile = !!g.icue_profile;
  }
  // companion apps (apps.local.json + settings): programs YOU set up that a game panel may ask to dock on the Edge. Panels can't add any.
  for (const [id, a] of Object.entries(o.apps || {})) {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id) || !a || typeof a !== 'object' || !/^[\w .()-]{1,60}\.exe$/i.test(String(a.process || ''))) { delete o.apps[id]; continue; }
    a.name = String(a.name || id).slice(0, 40); a.enabled = a.enabled !== false; a.size = ['third', 'two-thirds', 'most'].includes(a.size) ? a.size : 'most';
    a.back = a.back === 'home' ? 'home' : 'behind';   // Back: tuck it behind the board (stays on the Edge) | send it to its spot on the main screen
    a.panel = String(a.panel || '').slice(0, 60);
    // the app's own exe on a local drive (not a launcher, not a network share)
    a.exe = typeof a.exe === 'string' && /^[A-Za-z]:\\/.test(a.exe) && path.basename(a.exe).toLowerCase() === String(a.process).toLowerCase() ? a.exe.slice(0, 400) : '';
    a.home = /^https:\/\/[\w./-]{1,200}$/.test(String(a.home || '')) ? a.home : '';   // only a plain https link (it becomes a link in Settings)
    a.process = String(a.process);
  }
  o.weather.units = o.weather.units === 'C' ? 'C' : 'F';
  o.launchers = (o.launchers || []).filter(a => a && a.name && a.command).slice(0, 8)
    .map(a => ({ name: String(a.name).slice(0, 20), icon: String(a.icon || 'app').replace(/[^a-z]/g, '') || 'app', command: String(a.command).slice(0, 400) }));
  return o;
}

// ---------- helper.ps1 (sound, media keys, icons): one long-running PowerShell, one JSON line per command
let helper = null, helperQ = [], helperBuf = '';
// the helper is restarted when it dies or stops answering, but never faster than every 2 s doubling to 60 s (a PC that
// blocks it, e.g. antivirus or locked-down PowerShell, must not get a new powershell.exe every poll)
let helperNext = 0, helperWait = 2000, helperTimeouts = 0, helperStarted = 0;
function startHelper() {
  const me = helper = spawn(WINEXE.powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'helper.ps1')], { windowsHide: true });
  helperQ = []; helperBuf = ''; helperTimeouts = 0; helperStarted = Date.now();
  helper.stdout.setEncoding('utf8');   // names with accents (José, Müller) must survive; helper.ps1 talks UTF-8 too
  helper.stdout.on('data', d => {
    helperBuf += d; let i;
    while ((i = helperBuf.indexOf('\n')) >= 0) {
      const line = helperBuf.slice(0, i).trim(); helperBuf = helperBuf.slice(i + 1);
      if (!line || line === '{"ready":true}') continue;
      const cb = helperQ.shift(); try { cb && cb(JSON.parse(line)); } catch { cb && cb({ ok: false }); }
    }
  });
  helper.stderr.on('data', d => log('helper:', String(d).trim()));
  const gone = () => { if (helper !== me) return;   // a late event from an older helper must not touch the current one
    helper = null; for (const cb of helperQ) cb({ ok: false }); helperQ = [];
    helperWait = Date.now() - helperStarted < 15000 ? Math.min(60000, helperWait * 2) : 2000; helperNext = Date.now() + helperWait; };
  helper.on('error', e => { log('helper failed:', e.message); gone(); });
  helper.stdin.on('error', () => { });
  helper.on('exit', gone);
}
function help(cmd) {
  return new Promise(res => {
    if (!helper) { if (Date.now() < helperNext) return res({ ok: false, why: 'helper restarting' }); startHelper(); }
    const me = helper;
    const t = setTimeout(() => { res({ ok: false, why: 'timeout' });
      if (helper === me && ++helperTimeouts >= 3) { log('helper stopped answering: restarting it'); try { me.kill(); } catch { } } }, 8000);
    helperQ.push(r => { clearTimeout(t); helperTimeouts = 0; res(r); });
    try { helper.stdin.write(JSON.stringify(cmd) + '\n'); } catch { }
  });
}

// Game key presses wait in line behind each other. More than 3 s of them waiting = refuse, or fast taps on a long press would
// look like a helper that hangs, and restarting it in the middle of a press leaves the key down.
let pressWait = 0;
async function pressKey(game, k, ms) {
  if (pressWait + ms > 3000) return { ok: false, why: 'busy' };
  pressWait += ms; try { return await help({ cmd: 'press', game, mods: k.mods, key: k.key, ms }); } finally { pressWait -= ms; }
}

// Windows' Open dialog waits for you as long as it takes: run it in its own short-lived helper so sound, media keys and
// game keys keep working meanwhile (the shared helper answers within seconds and gives up after 8)
function pickDialog(o) {
  if (process.env.EB_TEST_PICK) return Promise.resolve({ ok: true, path: process.env.EB_TEST_PICK });   // tests only (tests\install-flow-test.js)
  return new Promise(res => {
    const h = spawn(WINEXE.powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'helper.ps1')], { windowsHide: true });
    h.stdout.setEncoding('utf8');
    let buf = '', done = false; const end = r => { if (done) return; done = true; clearTimeout(t); try { h.stdin.end(); } catch { } setTimeout(() => { try { h.kill(); } catch { } }, 3000); res(r); };
    const t = setTimeout(() => end({ ok: false, why: 'no file picked in 10 minutes' }), 600e3);
    h.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (l === '{"ready":true}') { h.stdin.write(JSON.stringify(Object.assign({ cmd: 'pick' }, o)) + '\n'); continue; }
      if (l) { try { end(JSON.parse(l)); } catch { end({ ok: false, why: 'picker failed' }); } } } });
    h.on('error', () => end({ ok: false, why: 'picker failed' })); h.on('exit', () => end({ ok: false, why: 'cancelled' }));
    h.stdin.on('error', () => { });
  });
}

// ---------- sensors
const S = { cpu: {}, gpu: {}, ram: {}, nvme: null, source: { temps: 'none' } };
let lastCpu = null;
function cpuLoad() {
  const t = os.cpus().reduce((a, c) => { for (const k in c.times) a[k] = (a[k] || 0) + c.times[k]; return a; }, {});
  const total = Object.values(t).reduce((a, b) => a + b, 0), idle = t.idle;
  let load = null;
  if (lastCpu) { const dt = total - lastCpu.total; load = dt > 0 ? 100 * (1 - (idle - lastCpu.idle) / dt) : null; }
  lastCpu = { total, idle }; return load;
}
function nvidia() {
  return new Promise(res => execFile('nvidia-smi', ['--query-gpu=temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw,fan.speed', '--format=csv,noheader,nounits'],
    { windowsHide: true, timeout: 4000 }, (e, out) => {
      if (e) return res(null);
      const v = String(out).split('\n')[0].split(',').map(x => parseFloat(x));
      res({ temp: v[0], load: v[1], vram_used: v[2], vram_total: v[3], power: v[4], fan: isNaN(v[5]) ? null : v[5] });
    }));
}
// LibreHardwareMonitor's own local web page (only if you installed it and switched its web server on)
function getJson(url, ms = 2500) {
  return new Promise(res => {
    const r = http.get(url, { timeout: ms }, rs => { let b = ''; rs.on('data', d => b += d); rs.on('error', () => res(null)); rs.on('end', () => { try { res(JSON.parse(b)); } catch { res(null); } }); });
    r.on('error', () => res(null)); r.on('timeout', () => { r.destroy(); res(null); });
  });
}
function lhmPick(tree) {
  // Picks the board's numbers from LibreHardwareMonitor's sensor tree (names as LHM 0.9.x reports them).
  const out = {}; const num = s => { const m = /-?[\d.]+/.exec(String(s || '').replace(',', '.')); return m ? parseFloat(m[0]) : null; };
  const max = (k, v) => { if (v != null && (out[k] == null || v > out[k])) out[k] = v; };
  (function walk(n, trail) {
    const t = trail.concat(n.Text || '');
    if (n.Value !== undefined && n.Value !== '' && /°C/.test(n.Value)) {
      const name = (n.Text || '').trim(), where = t.join(' / '), v = num(n.Value);
      if (/AMD Ryzen|Intel\(R\) Core|Core\(TM\)|\bCPU\b/i.test(t[t.length - 3] || '') || /AMD Ryzen|Intel.*Core/i.test(where)) {
        if (/^Core \(Tctl\/Tdie\)$|^CPU Package$|^Core \(Tctl\)$/i.test(name) && out.cpu == null) out.cpu = v;   // the CPU's own main reading
        const m = /^CCD\s*#?(\d)\s*\(Tdie\)$/i.exec(name); if (m) out['ccd' + m[1]] = v;               // core die temps, not the L3 cache ones
      }
      if (/^DIMM\s*#?\d+$/i.test(name)) max('ram', v);                                                     // hottest RAM stick
      if (/^(Composite Temperature|Temperature)$/i.test(name) && /SSD|NVMe|Rocket|Samsung|WD|Crucial|Kingston|SPCC|INTEL SSD/i.test(where)) max('nvme', v);   // hottest SSD
    }
    // CPU power: the package reading ("Package" on AMD, "CPU Package" on Intel), in W
    if (n.Value !== undefined && / W$/.test(n.Value) && /AMD Ryzen|Intel.*Core|\bCPU\b/i.test(t.join(' / ')) && /^(CPU )?Package$/i.test((n.Text || '').trim()) && out.cpupower == null) out.cpupower = num(n.Value);
    for (const c of n.Children || []) walk(c, t);
  })(tree, []);
  if (out.cpu == null) (function w2(n) { if (/Package|Tctl/i.test(n.Text || '') && /°C/.test(n.Value || '') && out.cpu == null) out.cpu = num(n.Value); for (const c of n.Children || []) w2(c); })(tree);
  return out;
}
// HWiNFO (Settings > Shared Memory Support) -> the board's numbers
function hwPick(list) {
  const out = {}; const max = (k, v) => { if (v != null && (out[k] == null || v > out[k])) out[k] = v; };
  for (const r of list) {
    if (r.t === 'temp') {
      if (/^CPU \(Tctl\/Tdie\)$|^CPU Package$|^CPU \(Tctl\)$/i.test(r.l) && out.cpu == null) out.cpu = r.v;
      const m = /^CPU CCD\s*(\d)\s*\(Tdie\)$/i.exec(r.l); if (m) out['ccd' + m[1]] = r.v;
      if (/^DIMM/i.test(r.s) || /^DIMM.*Temperature/i.test(r.l)) max('ram', r.v);
      if (/S\.M\.A\.R\.T|NVMe|SSD/i.test(r.s) && /Drive Temperature|^Temperature$|Composite/i.test(r.l)) max('nvme', r.v);
    }
    if (/^Framerate( \(Presented\))?$|^Framerate \(Displayed\)$/i.test(r.l) && out.fps == null) out.fps = r.v;
    if (/^CPU Package Power$/i.test(r.l) && out.cpupower == null) out.cpupower = r.v;   // HWiNFO's CPU package power (W)
  }
  return out;
}
// LibreHardwareMonitor's tree -> the same flat list HWiNFO gives ({ s: sensor, l: label, u: unit, t: type, v: value })
function lhmFlat(tree) {
  const GROUP = { Temperatures: 'temp', Voltages: 'volt', Fans: 'fan', Load: 'usage', Clocks: 'clock', Powers: 'power', Currents: 'current', Data: 'other', Throughput: 'other', Controls: 'other' };
  const out = [], num = x => { const m = /-?[\d.]+/.exec(String(x || '').replace(',', '.')); return m ? parseFloat(m[0]) : null; };
  (function walk(n, hw, grp) {
    const kids = n.Children || [];
    if (n.Text in GROUP) grp = n.Text;                                         // "Temperatures", "Load", ...
    else if (kids.some(k => k.Text in GROUP)) hw = n.Text;                      // a piece of hardware (its children are groups)
    if (!kids.length && grp && n.Value) {
      const v = num(n.Value); if (v != null) out.push({ s: hw, l: n.Text, u: n.Value.replace(/^[\s\d.,-]+/, '').trim(), t: GROUP[grp], v });
    }
    for (const k of kids) walk(k, hw, grp);
  })(tree, '', '');
  return out;
}
let SENSORS = [];   // every reading from the active source (for sensor tiles and game panels)
async function pollSensors() {
  const g = await nvidia(); if (g) S.gpu = g;
  S.cpu.load = cpuLoad();
  const tot = os.totalmem() / 2 ** 30, free = os.freemem() / 2 ** 30;
  S.ram = { used: +(tot - free).toFixed(1), total: tot, temp: S.ram.temp ?? null };
  const want = CONF.sensors.source;   // auto | lhm | hwinfo | none
  let p = null, src = 'none', why = '';
  if (want === 'auto' || want === 'lhm') {
    const lu = process.env.EB_TEST_LHM_URL || CONF.sensors.lhm_url;   // the env one is for tests only (a dead port = 'LHM not running')
    let lhm = null; try { lhm = /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(lu) ? await getJson(lu) : null; } catch { }
    if (lhm) { p = lhmPick(lhm); src = 'LibreHardwareMonitor'; SENSORS = lhmFlat(lhm); } else why = 'LibreHardwareMonitor not running (or its web server is off)';
  }
  if (!p && (want === 'auto' || want === 'hwinfo')) {
    const h = await help({ cmd: 'hwinfo', name: process.env.EB_TEST_HWINFO || '' });   // the env name is for tests only
    if (h && h.ok) { p = hwPick(h.readings); src = 'HWiNFO'; SENSORS = h.readings; } else why = (want === 'hwinfo' || !why) ? (h && h.why) || 'HWiNFO not answering' : why + '; ' + ((h && h.why) || 'no HWiNFO');
  }
  if (p) { S.cpu.power = p.cpupower ?? null; S.cpu.temp = p.cpu ?? null; S.cpu.ccd1 = p.ccd1 ?? null; S.cpu.ccd2 = p.ccd2 ?? null; S.ram.temp = p.ram ?? null; S.nvme = p.nvme ?? null; S.hwfps = p.fps ?? null; }
  else { S.cpu.power = null; S.cpu.temp = S.cpu.ccd1 = S.cpu.ccd2 = S.ram.temp = S.nvme = S.hwfps = null; SENSORS = []; }
  S.source = { temps: src === 'none' ? 'none' : src, why: p ? '' : (want === 'none' ? 'switched off in settings' : why) };
}

// ---------- FPS: PresentMon (Intel, open source) while a game from the Games menu runs, else HWiNFO's own FPS reading
let pmRetryAt = 0;
let PM = null, pmKey = '', pmWhy = '', FPS = { value: null, app: null, source: null };
const pmFrames = {};   // exe name (lowercase) -> [[arrivalMs, msBetweenPresents], ...]
function presentMonExe() { const c = CONF.sensors.presentmon || path.join(ROOT, 'tools', 'PresentMon.exe'); return fs.existsSync(c) ? c : null; }
function pollFps() {
  const mode = CONF.sensors.fps;   // auto | presentmon | hwinfo | none
  const games = Object.entries(PACKS).filter(([id]) => RUNNING[id]).map(([, g]) => g.process.toLowerCase()).sort();
  const exe = presentMonExe(), usePm = (mode === 'auto' || mode === 'presentmon') && exe && games.length;
  const key = usePm ? games.join('|') : '';
  if (key !== pmKey || (usePm && !PM && Date.now() > pmRetryAt)) {   // start / restart / stop PresentMon to follow the running games (a failed one: once a minute)
    if (PM) { try { PM.kill(); } catch { } PM = null; }
    pmKey = key;
    if (usePm) {
      const args = ['--output_stdout', '--no_console_stats', '--stop_existing_session', '--session_name', 'EdgeBoardFPS', '--no_track_input', '--terminate_on_proc_exit'];
      for (const gname of games) args.push('--process_name', gname);
      const me = PM = spawn(exe, args, { windowsHide: true }); let head = null, buf = '', err = '';
      PM.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
        const cols = line.split(','); if (!head) { head = cols; continue; }
        const ai = head.indexOf('Application'), fi = [head.indexOf('MsBetweenPresents'), head.indexOf('msBetweenPresents'), head.indexOf('MsBetweenAppStart')].find(x => x >= 0);
        if (ai < 0 || fi == null) continue;
        const app = (cols[ai] || '').toLowerCase(), ms = parseFloat(cols[fi]); if (!(ms > 0 && ms < 2000)) continue;
        if (pmWhy) pmWhy = '';   // frames are coming in: any old problem is gone
        (pmFrames[app] = pmFrames[app] || []).push([Date.now(), ms]); } });
      PM.stderr.on('data', d => { err += d; });
      // these belong to THIS PresentMon only: a late event from an older one must not touch the new one
      PM.on('error', e => { if (PM !== me) return; pmWhy = 'PresentMon failed to start: ' + e.message; PM = null; pmRetryAt = Date.now() + 60000; });
      PM.on('exit', code => { if (PM !== me) return;
        pmWhy = /access|denied|privilege|elevat|administrator/i.test(err) ? 'PresentMon needs admin or the "Performance Log Users" group (sign out and in after adding)' : (code ? 'PresentMon stopped (' + code + ')' : '');
        log('presentmon exit', code, err.trim().slice(0, 200)); PM = null; pmRetryAt = Date.now() + 60000; });   // try again in a minute, not every second
      log('presentmon started for', games.join(', '));
    }
  }
  // the game in front gets the number (else the busiest running game)
  const now = Date.now(); let best = null;
  for (const [app, list] of Object.entries(pmFrames)) {
    while (list.length && now - list[0][0] > 1500) list.shift();
    if (!list.length) { delete pmFrames[app]; continue; }
    const avg = list.reduce((a, x) => a + x[1], 0) / list.length, fps = 1000 / avg;
    if (!best || fps > best.fps) best = { app, fps };
  }
  if (best) FPS = { value: Math.round(best.fps), app: best.app, source: 'PresentMon' };
  else if ((mode === 'auto' || mode === 'hwinfo') && S.hwfps != null && S.source.temps === 'HWiNFO') FPS = { value: Math.round(S.hwfps), app: null, source: 'HWiNFO' };
  else FPS = { value: null, app: null, source: null, why: mode === 'none' ? 'off' : !games.length ? 'no game from the Games menu running' : pmWhy || (exe ? '' : 'no FPS source installed') };
}
const safe = f => () => Promise.resolve().then(f).catch(e => log('poll', e.message));
// one run at a time: a slow answer (nvidia-smi, the helper) must not pile up more runs behind it
const solo = f => { let busy = false; const run = safe(f); return async () => { if (busy) return; busy = true; try { await run(); } finally { busy = false; } }; };
const sensorTick = solo(pollSensors); setInterval(sensorTick, 2000); sensorTick();
setInterval(() => { try { pollFps(); } catch (e) { log('fps', e.message); } }, 1000);
process.on('exit', () => { try { PM && PM.kill(); } catch { } });

// ---------- sound
let AUDIO = { volume: null, muted: null, mic_muted: null };
async function pollAudio() { const a = await help({ cmd: 'get' }); if (a && 'volume' in a) AUDIO = a; }
const audioTick = solo(pollAudio); setInterval(audioTick, 1500); audioTick();

// ---------- weather (open-meteo.com: free, no account; only the town's coordinates are sent)
let WX = null, wxKey = '';
function getHttps(url) {
  return new Promise(res => {
    const r = require('https').get(url, { timeout: 10000 }, rs => { let b = ''; rs.on('data', d => b += d); rs.on('error', () => res(null)); rs.on('end', () => { try { res(JSON.parse(b)); } catch { res(null); } }); });
    r.on('error', () => res(null)); r.on('timeout', () => { r.destroy(); res(null); });
  });
}
async function pollWeather(force) {
  const w = CONF.weather; if (!CONF.widgets.weather || w.lat == null) { WX = null; return; }
  const key = w.lat + ',' + w.lon + ',' + w.units; if (!force && key === wxKey && WX && Date.now() - WX.at < 15 * 60e3) return;
  const u = 'https://api.open-meteo.com/v1/forecast?latitude=' + w.lat + '&longitude=' + w.lon +
    '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=3' +
    (w.units === 'F' ? '&temperature_unit=fahrenheit' : '');
  const d = await getHttps(u);
  if (d && d.current) { WX = { at: Date.now(), place: w.name, current: d.current, daily: d.daily }; wxKey = key; }
  else if (key !== wxKey) { WX = null; wxKey = ''; }   // new town but no forecast yet: don't keep showing the old town
}
setInterval(safe(pollWeather), 60e3); safe(pollWeather)();

// ---------- games: one "pack" per game in games\ (Star Citizen comes built in; more from Games > Install games)
const packs = P.create(path.join(ROOT, 'games'));
let PACKS = packs.list();
const reloadPacks = () => { PACKS = packs.list(); };
const gconf = id => Object.assign({ enabled: true, auto_open: (PACKS[id] || {}).auto_open !== false }, (CONF.games || {})[id] || {});
function scPanelDir() {   // where the Star Citizen Edge MFD lives (its own package)
  const set = (CONF.games.starcitizen || {}).panel_dir; if (set) return set;
  for (const d of [path.join(ROOT, '..', 'sc-edge-mfd'), path.join(ROOT, '..', 'SC-Edge-MFD'), path.join(process.env.LOCALAPPDATA || '', 'Programs', 'SC Edge MFD')])
    if (fs.existsSync(path.join(d, 'bridge.js'))) return d;
  return path.join(ROOT, '..', 'sc-edge-mfd');
}
const scFound = () => fs.existsSync(path.join(scPanelDir(), 'bridge.js'));
const RUNNING = {};
const iconTry = {};   // a game that won't show its icon (anti-cheat) is asked every 10 minutes, not every 3 s
let gamesBusy = false;
function pollGames() {
  if (gamesBusy) return; gamesBusy = true;   // a stuck tasklist is ended after 10 s, and never joined by a second one
  const done = names => {
    gamesBusy = false; if (!names || !names.size) return;
    pollApps(names);   // the same process list serves the companion apps (one tasklist every 3 s, not two)
    const anyBefore = Object.values(RUNNING).some(Boolean);
    for (const [id, g] of Object.entries(PACKS)) {
      RUNNING[id] = names.has(g.process.toLowerCase());
      if (RUNNING[id] && !iconFile(id) && Date.now() - (iconTry[id] || 0) > 600e3) { iconTry[id] = Date.now(); gameIcon(id).catch(() => { }); }   // first time a game runs: take its icon
    }
    // your game closed: a docked companion app goes back to its own spot
    if (anyBefore && !Object.values(RUNNING).some(Boolean) && typeof APP_DOCKED !== 'undefined' && APP_DOCKED) { log('game closed, app undocked', APP_DOCKED); APP_DOCKED = null; }
    if (anyBefore && !Object.values(RUNNING).some(Boolean) && typeof APP_TUCKED !== 'undefined' && APP_TUCKED) { log('game closed, tucked app sent home', APP_TUCKED); APP_TUCKED = null; }
  };
  // the helper asks Windows directly; starting tasklist for it cost 20 times as much. Helper not answering: tasklist after all
  help({ cmd: 'procs' }).then(r => {
    if (r && r.ok && Array.isArray(r.names) && r.names.length > 5) return done(new Set(r.names.map(n => String(n).toLowerCase() + '.exe')));
    execFile(WINEXE.tasklist, ['/FO', 'CSV', '/NH'], { windowsHide: true, maxBuffer: 4 << 20, timeout: 10000 }, (e, out) =>
      done(e ? null : new Set(String(out).split('\n').map(l => (l.split('","')[0] || '').replace(/^"/, '').toLowerCase()))));
  }).catch(() => { gamesBusy = false; });
}
setInterval(pollGames, 3000); pollGames();

// ---------- companion apps (from apps.local.json): start one and dock its window on the Edge, next to the game panel
let APP_TUCKED = null;   // id of an app tucked behind the board (Back with back='behind'); it stays on the Edge
let APP_DOCKED = null;   // id of the docked app (the host window moves it, like Discord)
const APP_RUN = {};      // is it running
function pollApps(names) {
  {
    for (const [id, a] of Object.entries(CONF.apps || {})) APP_RUN[id] = names.has(a.process.toLowerCase());
    if (APP_DOCKED && !APP_RUN[APP_DOCKED] && Date.now() - appStarted > 60000) { log('app closed, undocked', APP_DOCKED); APP_DOCKED = null; }
    if (APP_TUCKED && !APP_RUN[APP_TUCKED]) APP_TUCKED = null;   // closed: next time it starts normally
    appInfo().then(i => { APP_INFO = i; }).catch(() => { });
  }
}
let appStarted = 0, APP_INFO = {};
// where an app's .exe is: the picked one, the running copy, else a search of the usual folders. The search result is cached
// (a miss for 5 minutes), so an app that's switched on but not installed doesn't walk the disk every 3 s.
const EXE_CACHE = {};   // id -> { path, at }
// folders where any website's download lands: what is found there is only shown in Settings, never started before you picked it
const looseExe = f => ['Downloads', 'Desktop', 'Documents'].some(d => f.toLowerCase().startsWith(path.join(os.homedir(), d).toLowerCase() + path.sep));
function keepAppExe(id, exe) {   // you started this copy yourself: remember it
  const a = CONF.apps[id]; if (!a || a.exe && fs.existsSync(a.exe) || !exe) return;
  const c = JSON.parse(JSON.stringify(CONF)); c.apps[id].exe = exe; const next = sanitize(c); if (next.apps[id] && next.apps[id].exe) { saveConf(next); CONF = next; }
}
async function findAppExe(id, { ignoreSaved = false, fresh = false } = {}) {
  const a = CONF.apps[id]; if (!a) return null;
  if (!ignoreSaved && a.exe && fs.existsSync(a.exe)) return a.exe;
  if (APP_RUN[id]) { const r = await help({ cmd: 'exepath', exe: a.process }); if (r && r.ok) { keepAppExe(id, r.path); return (EXE_CACHE[id] = { path: r.path, at: Date.now() }).path; } }
  const c = EXE_CACHE[id];
  if (!fresh && c && (c.path ? fs.existsSync(c.path) : Date.now() - c.at < 30 * 60e3)) return c.path;   // the search blocks everything for a moment: rarely by itself (Dock and settings always look again)
  const f = searchAppExe(a); EXE_CACHE[id] = { path: f, at: Date.now() }; return f;
}
function searchAppExe(a) {
  const home = os.homedir(), roots = [path.join(home, 'Downloads'), path.join(home, 'Desktop'), path.join(home, 'Documents'), path.join(home, 'Games'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs'), process.env.ProgramFiles, process.env['ProgramFiles(x86)'], 'C:\\Games', 'D:\\Games'].filter(Boolean);
  const want = a.process.toLowerCase();
  const look = (d, depth) => { let list; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return null; }
    for (const e of list) if (e.isFile() && e.name.toLowerCase() === want) return path.join(d, e.name);
    if (depth > 0) for (const e of list) if (e.isDirectory() && !/^(\$|node_modules|windows|_internal|cache)/i.test(e.name)) { const f = look(path.join(d, e.name), depth - 1); if (f) return f; }
    return null; };
  for (const r of roots) { const f = look(r, 3); if (f) return f; }
  return null;
}
const appLast = {};   // id -> last start/dock request time: a panel can't hammer an app with requests
async function appInfo() {
  const out = {};
  for (const [id, a] of Object.entries(CONF.apps || {})) if (a.enabled) out[id] = { name: a.name, size: a.size, back: a.back, ready: !!(APP_RUN[id] || await findAppExe(id)), running: !!APP_RUN[id], docked: APP_DOCKED === id, home: a.home };
  return out;
}
async function appAct(id, what) {
  const a = (CONF.apps || {})[id]; if (!a || !a.enabled) return { ok: false, why: 'not set up' };
  const dock = what === 'dock' || (what === 'toggle' && APP_DOCKED !== id);
  if (!dock) { if (APP_DOCKED === id) { APP_DOCKED = null; APP_TUCKED = CONF.apps[id] && CONF.apps[id].back === 'behind' ? id : null; } log('app undock', id, APP_TUCKED ? '(tucked behind the board)' : ''); return { ok: true, docked: false }; }
  if (Date.now() - (appLast[id] || 0) < 2000) return { ok: false, why: 'busy' }; appLast[id] = Date.now();
  if (!APP_RUN[id]) {
    const exe = await findAppExe(id, { fresh: true }); if (!exe) return { ok: false, why: 'not found', home: a.home };
    if (exe !== a.exe && looseExe(exe)) return { ok: false, why: 'start it yourself once, or pick it in Settings', home: a.home };
    const started = await new Promise(res => {   // a start that fails (admin rights, antivirus, deleted) must not take the board down
      let c; try { c = spawn(exe, [], { cwd: path.dirname(exe), detached: true, stdio: 'ignore', windowsHide: false }); } catch (e) { log('app start failed', id, e.message); return res(false); }
      c.once('spawn', () => { c.unref(); res(true); }); c.once('error', e => { log('app start failed', id, e.message); res(false); }); });
    if (!started) return { ok: false, why: 'could not start it' };
    APP_RUN[id] = true; appStarted = Date.now(); log('app start', id, exe);
  }
  APP_DOCKED = id; APP_TUCKED = null; log('app dock', id); return { ok: true, docked: true };
}
// where the docked app goes: the side away from Discord (left if Discord isn't docked); a third, two thirds, or most of what's
// left (all but a 300-px strip where the board shows a big Back button). The host works out the pixels.
// the tucked app's process name (stays on the Edge behind the board), unless it's gone or the board is off
function appTuck() {
  const a = APP_TUCKED && !APP_DOCKED && CONF.enabled && CONF.apps[APP_TUCKED]; return a && APP_RUN[APP_TUCKED] ? a.process.replace(/\.exe$/i, '') : null;
}
function appPlace() {
  const a = APP_DOCKED && CONF.apps[APP_DOCKED]; if (!a || !CONF.enabled) return null;
  const dDocked = DOCKED && (CONF.buttons.discord_dock || CONF.mode === 'icue'), dSide = DOCK_SLOT || CONF.discord_third;
  return { proc: a.process.replace(/\.exe$/i, ''), side: dDocked && dSide === 'left' ? 'right' : 'left', size: a.size };
}
async function findExe(id) {
  const g = PACKS[id]; if (!g) return null;
  if (g.builtin === 'starcitizen') {   // the SC panel's own folder finder knows where the game is
    const c = CONF.games.starcitizen || {}; if (c.exe && fs.existsSync(c.exe)) return c.exe;
    try { const d = require(path.join(scPanelDir(), 'scdir.js')).find(); for (const ch of ['LIVE', 'PTU', 'EPTU', 'TECH-PREVIEW']) { const e = path.join(d, ch, 'Bin64', 'StarCitizen.exe'); if (fs.existsSync(e)) return e; } } catch { }
  }
  if (g.exe && /^[A-Za-z]:\\/.test(g.exe) && fs.existsSync(g.exe)) return g.exe;   // a local drive only, never a network path
  if (RUNNING[id]) { const r = await help({ cmd: 'exepath', exe: g.process }); if (r && r.ok) return r.path; }
  return null;
}
function iconFile(id) {   // the pack's own icon.png, else the one taken from the game's .exe on this PC
  const own = path.join(packs.dir, id, 'icon.png'); if (fs.existsSync(own)) return own;
  const png = path.join(CACHE, 'icon-' + id + '.png'); return fs.existsSync(png) ? png : null;
}
async function gameIcon(id) {
  const have = iconFile(id); if (have) return have;
  const png = path.join(CACHE, 'icon-' + id + '.png'), exe = await findExe(id); if (!exe) return null;
  const r = await help({ cmd: 'icon', exe, png }); return r.ok && fs.existsSync(png) ? png : null;   // from your own install, never shipped
}
function panelUrl(id) {
  const g = PACKS[id]; if (!g) return null;
  if (g.builtin === 'starcitizen') return (CONF.games.starcitizen || {}).panel_url || 'http://127.0.0.1:29430/';
  return g.panel.type === 'url' ? g.panel.url : 'http://127.0.0.1:' + PACK_PORT + '/' + id + '/';
}
// a "url" pack's own program (e.g. a game data reader): start it hidden if its page doesn't answer
function ensureService(id) {
  const g = PACKS[id]; if (!g) return Promise.resolve(false);
  if (g.builtin === 'starcitizen') return ensureScBridge();
  if (g.panel.type !== 'url' || !g.panel.service) return Promise.resolve(true);
  if ((g.problems || []).length) { log('pack service not started, the pack has problems:', id); return Promise.resolve(false); }
  return new Promise(res => {
    const sv = g.panel.service, u = g.panel.url.replace(/\/$/, '') + (sv.check.startsWith('/') ? sv.check : '/' + sv.check);
    let done = false;
    const start = () => {
      if (done) return; done = true;
      const dir = path.join(packs.dir, id), file = path.join(dir, ...(sv.node || sv.exe).split('/'));
      if (!fs.existsSync(file)) return res(false);
      const cmd = sv.node ? process.execPath : file, args = sv.node ? [file] : [];
      spawn(cmd, args, { cwd: dir, detached: true, stdio: 'ignore', windowsHide: true }).on('error', e => log('pack service failed', id, e.message)).unref();
      log('started pack service', id); setTimeout(() => res(true), 2500);
    };
    const r = http.get(u, { timeout: 1500 }, rs => { rs.resume(); if (!done) { done = true; res(true); } });
    r.on('error', start); r.on('timeout', () => { r.destroy(); start(); });
  });
}
// the SC panel's service (bridge.js) must run for its page; start it hidden like its own host does
function ensureScBridge() {
  return new Promise(res => {
    const u = panelUrl('starcitizen').replace(/\/$/, '') + '/api/state';
    let done = false;
    const start = () => {
      if (done) return; done = true;
      const dir = scPanelDir(); if (!fs.existsSync(path.join(dir, 'bridge.js'))) return res(false);
      const node = fs.existsSync(path.join(dir, 'runtime', 'node.exe')) ? path.join(dir, 'runtime', 'node.exe') : process.execPath;
      spawn(node, [path.join(dir, 'bridge.js')], { cwd: dir, detached: true, stdio: 'ignore', windowsHide: true }).on('error', e => log('SC bridge start failed', e.message)).unref();
      log('started SC panel bridge'); setTimeout(() => res(true), 2500);
    };
    const r = http.get(u, { timeout: 1500 }, rs => { rs.resume(); if (!done) { done = true; res(true); } });
    r.on('error', start); r.on('timeout', () => { r.destroy(); start(); });
  });
}

// ---------- Discord dock (the host window moves the real Discord; this only keeps the wanted state)
let DOCKED = false, DOCK_SLOT = null;   // DOCK_SLOT: a side picked by an iCUE widget's own setting (else the board's setting)
// ---------- which page the board shows (it reports it); iCUE widgets can ask it to open one
let PAGE = 'board', GOTO = { page: null, n: 0, done: 0 };
const shownOverIcue = () => PAGE !== 'board' || GOTO.n > GOTO.done;   // in iCUE mode the board only shows for the Games menu / a game panel

// ---------- actions from the board
function run(cmd) {   // start an app (its own window takes focus, which is what you want when you tap an app button)
  const expanded = cmd.replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? m);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(expanded)) return spawn(WINEXE.rundll32, ['url.dll,FileProtocolHandler', expanded], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', e => log('launch failed', e.message)).unref();   // no cmd: an & in a link stays part of the link
  spawn(expanded, { shell: true, detached: true, stdio: 'ignore', windowsHide: false }).on('error', e => log('launch failed', e.message)).unref();
}
async function act(a, arg) {
  switch (a) {
    case 'volume':
      if (arg === 'up') AUDIO = await help({ cmd: 'step', pct: CONF.volume_step });
      else if (arg === 'down') AUDIO = await help({ cmd: 'step', pct: -CONF.volume_step });
      else if (arg === 'mute') AUDIO = await help({ cmd: 'mute' });
      return { ok: true, audio: AUDIO };
    case 'mic': AUDIO = await help({ cmd: 'mic' }); return { ok: true, audio: AUDIO };
    case 'media': await help({ cmd: 'media', key: { Previous: 'prev', PlayPause: 'play', Next: 'next' }[arg] || arg }); return { ok: true };
    case 'app': return appAct(String(arg && arg.id || ''), String(arg && arg.do || 'toggle'));
    case 'all_home': { DOCKED = false; DOCK_SLOT = null; APP_DOCKED = null; APP_TUCKED = null; log('everything sent home (installer/uninstaller)'); return { ok: true }; }   // before a stop: Discord + app back to the main screen
    case 'apps': return { ok: true, apps: await appInfo() };
    case 'discord_home': if (DOCKED) log('discord dock', false); DOCKED = false; DOCK_SLOT = null; DOCK_MEMBERS = null; return { ok: true, docked: false };   // only ever sends it back
    case 'discord': DOCKED = !DOCKED; if (!DOCKED) { DOCK_SLOT = null; DOCK_MEMBERS = null; } log('discord dock', DOCKED); return { ok: true, docked: DOCKED };
    case 'launch': { const app = CONF.launchers.find(x => x.name === arg); if (!app) return { ok: false }; run(app.command); return { ok: true }; }
    case 'customize':
      if (arg === 'board') { run('http://127.0.0.1:' + PORT + '/settings'); return { ok: true }; }
      if (arg === 'games') { run('http://127.0.0.1:' + PORT + '/games'); return { ok: true }; }       // Install games / make a panel
      if (arg === 'starcitizen' && scFound()) {
        const vbs = path.join(scPanelDir(), 'open-customizer.vbs');
        if (fs.existsSync(vbs)) { await ensureScBridge(); spawn(WINEXE.wscript, [vbs], { detached: true, stdio: 'ignore' }).on('error', e => log('customizer failed', e.message)).unref(); return { ok: true }; }
        return { ok: false, why: 'SC customizer not found' };
      }
      if (PACKS[arg]) { run('http://127.0.0.1:' + PORT + '/games#' + arg); return { ok: true }; }
      return { ok: false };
    case 'screen': {   // Edge brightness/contrast (the monitor's own setting, DDC/CI); arg = { brightness, contrast } or nothing to just read
      const o = { cmd: 'screen', dev: HOST.on || '' }, v = x => Math.max(0, Math.min(100, Math.round(Number(x))));
      if (arg && arg.brightness != null && isFinite(arg.brightness)) o.brightness = v(arg.brightness);
      if (arg && arg.contrast != null && isFinite(arg.contrast)) o.contrast = v(arg.contrast);
      return await help(o);
    }
    case 'open_game': return { ok: await ensureService(arg) };
    default: return { ok: false, why: 'unknown action' };
  }
}

// ---------- taps from the host window -> the board page in its own Chrome (DevTools on loopback)
let cdp = null, cdpId = 0, PAGE_DPR = 1;
let DOCK_MEMBERS = null;   // null: use the board's setting
let HOST = { on: '', w: 0, h: 0 };   // the screen the host put the board on (it reports it every poll)
// one connection to the board page, shared: taps that arrive while it is connecting wait for the same attempt
let cdpConnecting = null;
function cdpConnect() {
  if (cdp && cdp.readyState === 1) return Promise.resolve(cdp);
  if (cdpConnecting) return cdpConnecting;
  cdpConnecting = (async () => {
    const pages = await getJson('http://127.0.0.1:' + CDP_PORT + '/json');
    const pg = (pages || []).find(p => p.type === 'page' && p.url.startsWith('http://127.0.0.1:' + PORT + '/') && !p.url.includes('/settings'));
    if (!pg) throw new Error('board page not found');
    const ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('cdp connect failed')); });
    ws.onclose = () => { if (cdp === ws) cdp = null; };   // only forget THIS socket
    if (cdp && cdp !== ws) try { cdp.close(); } catch { }
    return (cdp = ws);
  })().finally(() => { cdpConnecting = null; });
  return cdpConnecting;
}
async function cdpSend(method, params) {
  const msg = () => JSON.stringify({ id: ++cdpId, method, params });
  try { const ws = await cdpConnect(); ws.send(msg()); }
  catch (e) {   // the link to the page dropped (page reloaded, Chrome restarted): connect again once and resend, so the tap isn't lost
    log('tap link lost, reconnecting:', e.message); try { cdp && cdp.close(); } catch { } cdp = null;
    const ws = await cdpConnect(); ws.send(msg());
  }
}
// one tap message after the other: a lift must never overtake its press (e.g. while the link to the page reconnects)
let tapQ = Promise.resolve();
const tap = t => { const p = tapQ.then(() => Promise.race([tapNow(t), new Promise((r, no) => setTimeout(() => no(new Error('page did not answer')), 5000).unref())])); tapQ = p.catch(() => { }); return p; };
async function tapNow(t) {
  const x = Number(t.x) / PAGE_DPR, y = Number(t.y) / PAGE_DPR;   // host sends real pixels; the page works in scaled ones
  if (!Number.isFinite(x) || !Number.isFinite(y) || !['down', 'up', 'move'].includes(t.type)) return;
  if (t.type === 'down') await cdpSend('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', pointerType: 'mouse' });
  const type = t.type === 'down' ? 'mousePressed' : t.type === 'up' ? 'mouseReleased' : 'mouseMoved';
  await cdpSend('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: t.type === 'up' ? 0 : 1, clickCount: 1, pointerType: 'mouse' });
}

// ---------- HTTP
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json' };
// board pages: only their own code, frames only from this PC, and no website may show the board inside itself
const PAGE_CSP = "default-src 'self' 'unsafe-inline' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-src http://127.0.0.1:* http://localhost:*; frame-ancestors 'self'";
function send(res, code, body, type) { res.writeHead(code, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': PAGE_CSP }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); }
function body(req) { return new Promise(res => { let b = ''; req.on('data', d => { b += d; if (b.length > 1e6) req.destroy(); }); req.on('end', () => { try { res(JSON.parse(b || '{}')); } catch { res(null); } }); }); }
function gameInfo(id) {
  const g = PACKS[id], c = gconf(id);
  return { name: g.name, running: !!RUNNING[id], enabled: c.enabled !== false, auto_open: c.auto_open !== false && !c.icue_profile, icue_profile: !!c.icue_profile, icon: iconFile(id) ? '/icon/' + id : null,
    panel_url: panelUrl(id), type: g.panel.type, builtin: g.builtin || null, version: g.version, author: g.author, description: g.description,
    process: g.process, buttons: g.panel.type === 'buttons' ? g.panel.buttons.length : null, service: g.panel.service ? (g.panel.service.node || g.panel.service.exe) : null,
    missing: g.builtin === 'starcitizen' && !scFound() ? 'Needs the SC Edge MFD package (not found)' : null, problems: g.problems || [] };
}
function state() {
  const games = {}; for (const id of Object.keys(PACKS)) games[id] = gameInfo(id);
  return { goto: GOTO, conf: CONF, sensors: S, fps: FPS, audio: AUDIO, weather: WX, docked: DOCKED, apps: Object.fromEntries(Object.entries(APP_INFO).map(([k, v]) => [k, { ...v, docked: APP_DOCKED === k }])), games, host: HOST, now: Date.now() };
}
// ---------- game panel packs: install / make / remove / share (from the Game panels page on your main screen)
const PENDING = new Map();   // checked-but-not-installed packs, by a one-time token
function packSummary(pk, from) {
  const have = PACKS[pk.game.id];
  return { id: pk.game.id, name: pk.game.name, version: pk.game.version, author: pk.game.author, description: pk.game.description,
    process: pk.game.process, type: pk.game.panel.type, buttons: pk.game.panel.type === 'buttons' ? pk.game.panel.buttons.length : null,
    runs: pk.runs, files: pk.files.length, bytes: pk.bytes, problems: pk.problems, from,
    replaces: have ? (have.builtin ? 'BUILT-IN' : have.name + ' ' + have.version) : null };
}
async function packApi(name, b) {
  switch (name) {
    case 'list': reloadPacks(); return { ok: true, games: Object.fromEntries(Object.keys(PACKS).map(id => [id, gameInfo(id)])), sc_dir: scPanelDir(), sc_found: scFound() };
    case 'get': { const g = PACKS[b.id]; return g ? { ok: true, game: g } : { ok: false }; }
    case 'pick': {   // Windows' Open dialog on your main screen -> check the pack, don't install yet
      const r = b.kind === 'folder' ? await pickDialog({ kind: 'folder', title: 'Pick the game panel folder (the one with game.json in it)' })
        : await pickDialog({ kind: 'file', filter: 'Game panel packs (*.zip)|*.zip', title: 'Pick a game panel pack (.zip)' });
      if (!r || !r.ok) return { ok: false, why: (r && r.why) || 'cancelled' };
      try { const pk = packs.read(r.path), token = require('crypto').randomBytes(16).toString('hex'); PENDING.clear(); PENDING.set(token, pk); setTimeout(() => PENDING.delete(token), 600e3).unref();   // up to 300 MB: not kept all session
        return { ok: true, token, pack: packSummary(pk, r.path) }; }
      catch (e) { return { ok: false, why: e.message, from: r.path }; }
    }
    case 'install': {
      const pk = PENDING.get(b.token); if (!pk) return { ok: false, why: 'pick the pack again' };
      if (pk.problems.length) return { ok: false, why: 'this pack has problems: ' + pk.problems.join('; ') };
      if (PACKS[pk.game.id] && PACKS[pk.game.id].builtin) return { ok: false, why: 'a built-in game panel has that id' };
      PENDING.delete(b.token); const id = packs.install(pk); reloadPacks(); log('installed game panel', id); return { ok: true, id };
    }
    case 'save': {   // the panel maker (button panels)
      const g = b.game || {}; const old = PACKS[String(g.id || '')];
      if (old && (old.builtin || old.panel.type !== 'buttons')) return { ok: false, problems: ['that id belongs to another kind of panel; pick a different id'] };
      if (old && b.isNew) return { ok: false, problems: ['there is already a panel with the id "' + g.id + '"'] };
      if (old && old.exe && !g.exe) g.exe = old.exe;
      const r = packs.save(g); if (r.ok) { reloadPacks(); log('saved game panel', r.id); } return r;
    }
    case 'remove': {
      const g = PACKS[b.id]; if (!g) return { ok: false }; if (g.builtin) return { ok: false, why: 'built in: switch it off instead' };
      const ok = packs.remove(b.id); try { fs.unlinkSync(path.join(CACHE, 'icon-' + b.id + '.png')); } catch { } reloadPacks(); log('removed game panel', b.id); return { ok };
    }
    case 'export': {   // share: <Name>.edgepanel.zip in Downloads, shown in Explorer
      const g = PACKS[b.id]; if (!g || g.builtin) return { ok: false, why: 'built-in panels are shared with the board itself' };
      const dl = path.join(os.homedir(), 'Downloads'); fs.mkdirSync(dl, { recursive: true });
      const out = path.join(dl, g.name.replace(/[^\w .-]/g, '').trim().replace(/\s+/g, ' ') + ' ' + g.version + '.edgepanel.zip');
      packs.exportZip(b.id, out); spawn(WINEXE.explorer, ['/select,', out], { detached: true, stdio: 'ignore' }).unref(); return { ok: true, file: out };
    }
    case 'pickexe': {   // the game's .exe: its name tells the board the game is running, its icon goes on the card
      const r = await pickDialog({ kind: 'file', filter: 'Programs (*.exe)|*.exe', title: 'Pick the game\'s .exe (the program that runs while you play)' });
      return r && r.ok ? { ok: true, path: r.path, process: path.basename(r.path) } : { ok: false, why: 'cancelled' };
    }
    case 'scdir': {
      const r = await pickDialog({ kind: 'folder', title: 'Pick the SC Edge MFD folder (the one with bridge.js in it)' });
      if (!r || !r.ok) return { ok: false, why: 'cancelled' };
      if (!fs.existsSync(path.join(r.path, 'bridge.js'))) return { ok: false, why: 'no bridge.js in that folder' };
      const c = JSON.parse(JSON.stringify(CONF)); c.games.starcitizen = Object.assign({}, c.games.starcitizen, { panel_dir: r.path });
      const next = sanitize(c); saveConf(next); CONF = next; return { ok: true, dir: r.path };
    }
    case 'exe': { const e = await findExe(b.id); return { ok: !!e, path: e || '', process: PACKS[b.id] ? PACKS[b.id].process : '' }; }
    case 'icue': {   // export a button panel as an iCUE widget (Downloads\<Name>.icuewidget), built by Corsair's packer
      const g = PACKS[b.id]; if (!g || g.panel.type !== 'buttons') return { ok: false, why: 'only button panels can become iCUE widgets' };
      try { const f = await require('./tools/icue-panel').build(g, path.join(os.homedir(), 'Downloads'));
        spawn(WINEXE.explorer, ['/select,', f], { detached: true, stdio: 'ignore' }).unref(); return { ok: true, file: f }; }
      catch (e) { log('icue export', e.message); return { ok: false, why: e.message.slice(0, 300) }; }
    }
    case 'game': {   // switches per game: on/off, open by itself when the game starts
      if (!PACKS[b.id]) return { ok: false };
      const c = JSON.parse(JSON.stringify(CONF)); c.games[b.id] = Object.assign({}, c.games[b.id], { enabled: b.enabled !== false, auto_open: b.auto_open !== false, icue_profile: !!b.icue_profile });
      const next = sanitize(c); saveConf(next); CONF = next; return { ok: true };
    }
  }
  return { ok: false, why: 'unknown' };
}
// ---------- iCUE widgets (our Discord/Games buttons and board tiles inside iCUE)
// iCUE widgets are web pages that may only fetch from 127.0.0.1:29450; they can't send our x-eb header without a CORS
// preflight, so they get their own small /w/ API: answered for any non-website origin (iCUE sends file:// / null / none),
// refused for any http(s) website, and limited to what a widget button does.
// A website can hide behind "Origin: null" (a sandboxed frame), but the usual browsers say who they are in headers a
// page can't change, so those are refused. iCUE's own web engine names none of these brands, so its widgets are never caught.
// Not caught: a plain Chromium build without a brand of its own (it looks the same as iCUE's engine).
const fromBrowser = h => /Google Chrome|Microsoft Edge|Brave|Opera|Vivaldi/i.test(h['sec-ch-ua'] || '') || /Firefox\/|Edg\/|OPR\/|Version\/[\d.]+ .*Safari\//.test(h['user-agent'] || '');
function widgetOk(req) { const o = req.headers.origin; if (o && /^https?:/i.test(o)) return false; return !((o || req.method !== 'GET') && fromBrowser(req.headers)); }
function wsend(res, code, b) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(b)); }
function widgetStatus() {
  const running = Object.entries(PACKS).filter(([id]) => RUNNING[id] && gconf(id).enabled !== false).map(([id, g]) => ({ id, name: g.name }));
  return { ok: true, on: CONF.enabled, mode: CONF.mode, docked: DOCKED, slot: DOCK_SLOT || CONF.discord_third, page: PAGE, games: running, audio: AUDIO, fps: FPS.value };
}
async function widgetApi(name, q) {
  if (name === 'status') return widgetStatus();
  if (!CONF.enabled) return Object.assign(widgetStatus(), { ok: false, why: 'Edge Board is switched off' });
  if (name === 'dock') {
    const slot = q.get('slot'); if (['left', 'middle', 'right'].includes(slot) && !DOCKED) DOCK_SLOT = CONF.mode === 'board' && slot === 'middle' ? null : slot;
    if (q.has('members')) DOCK_MEMBERS = q.get('members') !== '0';   // the widget's own "hide member list" switch: for this docking only, your board setting stays
    await act('discord'); return widgetStatus();
  }
  if (name === 'games') {   // open the Games menu over iCUE (or close it again if it's showing)
    const page = PAGE === 'board' ? 'games' : 'board';
    GOTO = { page, n: GOTO.n + 1, done: GOTO.done }; return Object.assign(widgetStatus(), { page });
  }
  if (name === 'press') {   // a game panel exported as an iCUE widget: press button #b of that panel (only its own keys, only into its game)
    const g = PACKS[q.get('game')], b = g && g.panel.type === 'buttons' ? g.panel.buttons[Number(q.get('b'))] : null;
    const k = b && P.parseKeys(b.keys); if (!k) return { ok: false, why: 'no such button' };
    const r = await pressKey(g.process, k, b.ms || 100);
    log('widget press', q.get('game'), k.text, r && r.ok ? 'sent' : (r && r.why) || 'failed'); return r || { ok: false };
  }
  if (name === 'act') {   // the button-row tile: volume, mic, media keys, app buttons
    const a = q.get('a'), arg = q.get('arg');
    if (!['volume', 'mic', 'media'].includes(a)) return { ok: false, why: 'not a widget action' };   // never app launching from a widget
    const r = await act(a, arg); return Object.assign(widgetStatus(), { done: r && r.ok !== false });
  }
  return { ok: false, why: 'unknown' };
}
const server = http.createServer(async (req, res) => {
  let url; try { url = new URL(req.url, 'http://127.0.0.1'); } catch { return send(res, 400, 'bad address', 'text/plain'); }   // e.g. "//": answer it, don't leave it hanging
  const wm = /^\/w\/([a-z]+)$/.exec(url.pathname);
  if (wm) {
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || !widgetOk(req)) return wsend(res, 403, { ok: false, why: 'forbidden' });
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST' }); return res.end(); }
    if (wm[1] !== 'status' && req.method !== 'POST') return wsend(res, 405, { ok: false, why: 'use POST' });
    try { return wsend(res, 200, await widgetApi(wm[1], url.searchParams)); } catch (e) { log('widget', e.message); return wsend(res, 500, { ok: false }); }
  }
  // only this PC: loopback Host header (stops other websites / DNS rebinding); acting requests need our own header
  const hostOk = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '');
  const acting = req.method !== 'GET' || url.pathname === '/api/tap';
  if (!hostOk || (acting && req.headers['x-eb'] !== '1')) return send(res, 403, 'forbidden', 'text/plain');
  try {
    if (req.method === 'GET') {
      if (url.pathname === '/api/state') {
        if (req.headers['x-eb'] === '1') {   // only our own page may change these (a website could load the URL as an image, but can't add the header)
          const d = parseFloat(url.searchParams.get('dpr')); if (d > 0.5 && d < 5) PAGE_DPR = d;
          const pg = url.searchParams.get('page'); if (pg && /^(board|games|game:[a-z0-9-]{1,40})$/.test(pg)) PAGE = pg;
          const done = Number(url.searchParams.get('goto_done')); if (done >= 0 && done <= GOTO.n) GOTO.done = done;
        }
        return send(res, 200, state());
      }
      if (url.pathname === '/api/host') {
        if (url.searchParams.has('on') && req.headers['x-eb'] === '1') HOST = { on: url.searchParams.get('on').slice(0, 40), w: +url.searchParams.get('w') || 0, h: +url.searchParams.get('h') || 0 };
        return send(res, 200, { screen: CONF.screen, enabled: CONF.enabled && (CONF.mode === 'board' || shownOverIcue()), mode: CONF.mode, power: CONF.enabled, docked: CONF.enabled && DOCKED && (CONF.buttons.discord_dock || CONF.mode === 'icue'), third: DOCK_SLOT || CONF.discord_third, hideMembers: DOCK_MEMBERS === null ? CONF.discord_hide_members : DOCK_MEMBERS, pointerReturn: CONF.pointer_return, app: appPlace(), tuck: appTuck() });
      }
      if (url.pathname === '/api/screens') { const r = await help({ cmd: 'screens' }); return send(res, 200, Object.assign({ host: HOST, want: CONF.screen }, r || {})); }
      if (url.pathname === '/api/keys') return send(res, 200, Object.keys(P.SCAN));
      if (url.pathname === '/api/sensors') return send(res, 200, { source: S.source, fps: FPS, readings: SENSORS });
      if (url.pathname === '/api/tap') { tap(Object.fromEntries(url.searchParams)).catch(e => log('tap', e.message)); return send(res, 200, { ok: true }); }
      if (url.pathname === '/api/geocode') {
        const q = (url.searchParams.get('q') || '').slice(0, 80);
        const d = await getHttps('https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=' + encodeURIComponent(q));
        return send(res, 200, (d && d.results) || []);
      }
      const ic = /^\/icon\/([a-z0-9-]{1,40})$/.exec(url.pathname);   // ids may contain dashes
      if (ic && PACKS[ic[1]]) { const p = await gameIcon(ic[1]); return p ? send(res, 200, fs.readFileSync(p), 'image/png') : send(res, 404, 'no icon', 'text/plain'); }
      if (url.pathname === '/help/game-panels') return send(res, 200, fs.readFileSync(path.join(ROOT, 'GAME-PANELS.md')), 'text/plain; charset=utf-8');
      let f = url.pathname === '/' ? 'index.html' : url.pathname === '/settings' ? 'settings.html' : url.pathname === '/games' ? 'games.html' : url.pathname.slice(1);
      f = path.normalize(path.join(ROOT, 'board', f));
      if (!f.startsWith(path.join(ROOT, 'board') + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(res, 404, 'not found', 'text/plain');
      return send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)] || 'application/octet-stream');
    }
    if (req.method === 'POST' && url.pathname === '/api/app-exe') {   // settings: where a companion app's .exe is (found, or picked by you)
      const b = await body(req) || {}, id = String(b.id || ''); if (!(CONF.apps || {})[id]) return send(res, 200, { ok: false });
      if (b.pick) { const r = await pickDialog({ kind: 'file', filter: 'Programs (*.exe)|*.exe', title: 'Pick ' + CONF.apps[id].name + "'s .exe" });
        return send(res, 200, r && r.ok ? { ok: true, path: r.path } : { ok: false, why: 'cancelled' }); }
      const f = await findAppExe(id, { ignoreSaved: true, fresh: true });
      return send(res, 200, { ok: !!f, path: f || '' });
    }
    if (req.method === 'POST' && url.pathname === '/api/act') { const b = await body(req); return send(res, 200, b ? await act(b.act, b.arg) : { ok: false }); }
    if (req.method === 'POST' && url.pathname === '/api/config') {
      const b = await body(req); if (!b) return send(res, 400, { ok: false });
      const next = sanitize(b); saveConf(next); CONF = next; safe(() => pollWeather(true))(); log('settings saved');
      return send(res, 200, { ok: true, conf: CONF });
    }
    const pa = /^\/api\/packs\/([a-z]+)$/.exec(url.pathname);
    if (req.method === 'POST' && pa) { const b = await body(req); return send(res, 200, await packApi(pa[1], b || {})); }
    if (req.method === 'POST' && url.pathname === '/api/config/reset') { try { fs.unlinkSync(CONF_FILE); } catch { } CONF = loadConf(); return send(res, 200, { ok: true, conf: CONF }); }
    send(res, 404, 'not found', 'text/plain');
  } catch (e) { log('error', req.url, e.stack); send(res, 500, { ok: false, why: e.message }); }
});
server.on('error', e => { log('listen failed', e.message); process.exit(1); });

// ---------- game panel packs, on their own port (a different "site" to the browser, so packs can't use the board's controls)
// /<id>/            the panel (button panels: the board's own renderer; page packs: their index.html)
// /<id>/<file>      the pack's files (only the safe file types packs.js allows)
// /<id>/api/state   is the game running?          /<id>/api/press   { keys: "ControlLeft+F1", ms: 100 } -> into the game, only if it is in front
// /_/icons.js, /_/panel-kit.js   shared helpers for pack pages
const PACK_HEAD = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  // a pack page may only load its own files and talk to its own port: nothing from the internet, no other local services
  'Content-Security-Policy': "default-src 'self' 'unsafe-inline' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors http://127.0.0.1:" + PORT + ' http://localhost:' + PORT };
function psend(res, code, b, type) { res.writeHead(code, Object.assign({ 'Content-Type': type || 'application/json' }, PACK_HEAD)); res.end(typeof b === 'string' || Buffer.isBuffer(b) ? b : JSON.stringify(b)); }
let pressLogAt = 0;
const packServer = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) return psend(res, 403, 'forbidden', 'text/plain');
    if (url.pathname === '/_/icons.js') return psend(res, 200, fs.readFileSync(path.join(ROOT, 'board', 'icons.js')), TYPES['.js']);
    if (url.pathname === '/_/panel-kit.js') return psend(res, 200, fs.readFileSync(path.join(ROOT, 'templates', 'panel-kit.js')), TYPES['.js']);
    const m = /^\/([a-z0-9][a-z0-9-]{0,39})(\/.*)?$/.exec(url.pathname), g = m && PACKS[m[1]];
    if (!g || g.panel.type === 'url') return psend(res, 404, 'no such game panel', 'text/plain');
    const id = m[1], rest = m[2] || '';
    if (!rest) { res.writeHead(302, { Location: '/' + id + '/' }); return res.end(); }
    if (rest === '/api/state') return psend(res, 200, { id, name: g.name, running: !!RUNNING[id], process: g.process, fps: RUNNING[id] && FPS.app === g.process.toLowerCase() ? FPS.value : (RUNNING[id] && FPS.source === 'HWiNFO' ? FPS.value : null) });
    if (rest === '/api/press') {
      if (req.method !== 'POST' || req.headers['x-pack'] !== '1') return psend(res, 403, { ok: false, why: 'forbidden' });
      if (gconf(id).enabled === false || PAGE !== 'game:' + id) return psend(res, 200, { ok: false, why: 'this panel is not open on the board' });   // no other panel, and no closed one, can press this game's keys
      const b = await body(req), k = b && P.parseKeys(b.keys);
      if (!k) return psend(res, 400, { ok: false, why: 'unknown keys' });
      const r = await pressKey(g.process, k, Math.max(30, Math.min(1500, Number(b.ms) || 100)));
      if (r && r.ok || Date.now() - pressLogAt > 1000) { pressLogAt = Date.now(); log('pack press', id, k.text, r && r.ok ? 'sent' : (r && r.why) || 'failed'); } return psend(res, 200, r || { ok: false });
    }
    if (req.method !== 'GET') return psend(res, 405, 'no', 'text/plain');
    if (rest === '/' && g.panel.type === 'buttons') return psend(res, 200, fs.readFileSync(path.join(ROOT, 'templates', 'buttons-panel.html')), TYPES['.html']);
    let rel; try { rel = rest === '/' ? g.panel.page : decodeURIComponent(rest.slice(1)); } catch { return psend(res, 400, 'bad address', 'text/plain'); }
    const base = path.join(packs.dir, id), f = path.normalize(path.join(base, rel));
    if (!f.startsWith(base + path.sep) || !P.PAGE_EXT.has(path.extname(f).toLowerCase()) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return psend(res, 404, 'not found', 'text/plain');
    const ext = path.extname(f).toLowerCase();
    return psend(res, 200, fs.readFileSync(f), TYPES[ext] || ({ '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.css': TYPES['.css'] }[ext]) || 'application/octet-stream');
  } catch (e) { log('pack error', req.url, e.stack); psend(res, 500, { ok: false }); }
});
packServer.on('error', e => log('pack port failed', e.message));
packServer.listen(PACK_PORT, '127.0.0.1');
server.listen(PORT, '127.0.0.1', () => { log('Edge Board service on http://127.0.0.1:' + PORT); console.log('Edge Board service on http://127.0.0.1:' + PORT); });
process.on('exit', () => { try { helper && helper.kill(); } catch { } });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));
