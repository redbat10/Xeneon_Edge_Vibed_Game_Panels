// Builds the Edge Board's iCUE widgets into icue-widgets\dist\*.icuewidget with Corsair's own packer
// (vendor\icuewidget-cli, Apache-2.0). Readable sources go to icue-widgets\src\<name>\.   Usage: node tools\build-icue-widgets.js
//
// Two kinds:
//   Buttons (need the Edge Board running):  Discord + Games, Clock + Discord + Games, Button row
//   Our board's tiles inside iCUE (need NOTHING else): Clock & Weather, CPU, GPU (+FPS), System
//     - temperatures/loads come from iCUE's own sensors (Sensors plugin), FPS from iCUE's own FPS plugin,
//       weather straight from open-meteo.com. The Edge Board doesn't have to be installed for these.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'icue-widgets'), PORT = 29450;
const CLI = path.join(ROOT, 'vendor', 'icuewidget-cli', 'node-bin', 'icuewidget.js');
const ICONS_JS = fs.readFileSync(path.join(ROOT, 'board', 'icons.js'), 'utf8');   // our own line icons (public domain)
// always rising (iCUE only updates an imported widget to a higher version): 2.<days since 2026>.<minute of that day>
const VERSION = (() => { const m = Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 60000); return '2.' + Math.floor(m / 1440) + '.' + (m % 1440); })();

// ---------- settings shown in iCUE (each becomes a global variable in the widget)
const q = s => "'" + s.replace(/'/g, "\\'") + "'";
const prop = (name, label, type, def, extra = '') => `<meta name="x-icue-property" content="${name}" data-label="${q(label)}" data-type="${type}" data-default="${def}"${extra} />`;
const combo = (name, label, def, list) => prop(name, label, 'combobox', q(def), ` data-values="[${list.map(([k, v]) => `{'key':${q(k)},'value':${q(v)}}`).join(',')}]"`);
const sensor = (name, label, def) => prop(name, label, 'sensors-combobox', def);
const P = {
  dockSlot: combo('dockSlot', 'Discord goes to', 'right', [['left', 'Left third'], ['middle', 'Middle third'], ['right', 'Right third']]),
  hideMembers: prop('hideMembers', "Hide Discord's member list while it is down (English Discord only)", 'switch', 'false'),
  showGames: prop('showGames', 'Games button', 'switch', 'true'),
  showDiscord: prop('showDiscord', 'Discord button', 'switch', 'true'),
  layout: combo('layout', 'Buttons', 'row', [['row', 'Side by side'], ['column', 'Stacked']]),
  buttonSide: combo('buttonSide', 'Buttons on the', 'right', [['left', 'Left'], ['right', 'Right']]),
  use24h: prop('use24h', '24-hour clock', 'switch', 'false'),
  showSeconds: prop('showSeconds', 'Show seconds', 'switch', 'true'),
  town: prop('town', 'Town (for the weather)', 'textfield', q('')),
  units: combo('units', 'Temperature', 'F', [['F', 'Fahrenheit'], ['C', 'Celsius']]),
  showWeather: prop('showWeather', 'Weather', 'switch', 'true'),
  showDate: prop('showDate', 'Date', 'switch', 'true'),
  cpuTemp: sensor('cpuTemp', 'CPU temperature', "plugins.Sensorsdataprovider.getDefaultSensorIdBlock('temperature', 'package')"),
  cpuLoad: sensor('cpuLoad', 'CPU load', "plugins.Sensorsdataprovider.getDefaultSensorIdBlock('load')"),
  ccd1: sensor('ccd1', 'CCD1 temperature (AMD, optional)', q('')),
  ccd2: sensor('ccd2', 'CCD2 temperature (AMD, optional)', q('')),
  gpuTemp: sensor('gpuTemp', 'GPU temperature', "plugins.Sensorsdataprovider.getDefaultSensorIdBlock('temperature')"),
  gpuLoad: sensor('gpuLoad', 'GPU load', "plugins.Sensorsdataprovider.getDefaultSensorIdBlock('load')"),
  gpuExtra: sensor('gpuExtra', 'Extra GPU reading (optional, e.g. power or fan)', q('')),
  showFps: prop('showFps', 'FPS while a game runs (iCUE FPS)', 'switch', 'true'),
  sys1: sensor('sys1', 'Reading 1', q('')), sys1Label: prop('sys1Label', 'Reading 1 label', 'textfield', q('RAM temp')),
  sys2: sensor('sys2', 'Reading 2', q('')), sys2Label: prop('sys2Label', 'Reading 2 label', 'textfield', q('SSD temp')),
  sys3: sensor('sys3', 'Reading 3', q('')), sys3Label: prop('sys3Label', 'Reading 3 label', 'textfield', q('')),
  sysTitle: prop('sysTitle', 'Title', 'textfield', q('System')),
  rowVolume: prop('rowVolume', 'Volume buttons', 'switch', 'true'), rowMic: prop('rowMic', 'Mic mute', 'switch', 'true'),
  rowMedia: prop('rowMedia', 'Media keys', 'switch', 'true'), rowDock: prop('rowDock', 'Discord dock', 'switch', 'true'),
  rowGames: prop('rowGames', 'Games', 'switch', 'true'),
  accent: prop('accent', 'Accent colour', 'color', q('#ff8a1f')),
  textColor: prop('textColor', 'Text colour', 'color', q('#ffffff')),
  tileColor: prop('tileColor', 'Tile colour', 'color', q('#0d0d0d')),
  background: prop('background', 'Background', 'color', q('#000000')),
};
const LOOK = ['accent', 'textColor', 'tileColor', 'background'];
const W = {
  buttons: { name: 'Discord + Games', kind: 'buttons', helper: true, props: ['showDiscord', 'showGames', 'dockSlot', 'hideMembers', 'layout'], design: [400, 300, 300],
    desc: 'Discord and Games buttons in the Edge Board style. Discord moves your real Discord onto the Edge; Games opens the Edge Board game panels over iCUE.' },
  clockbuttons: { name: 'Clock + Discord + Games', kind: 'clockbuttons', helper: true, props: ['showDiscord', 'showGames', 'dockSlot', 'hideMembers', 'buttonSide', 'use24h', 'showSeconds', 'showDate'], design: [840, 344, 700],
    desc: 'A clock with the Discord and Games buttons beside it.' },
  row: { name: 'Button row', kind: 'row', helper: true, props: ['rowVolume', 'rowMic', 'rowMedia', 'rowDock', 'rowGames', 'dockSlot', 'hideMembers'], design: [1400, 130, 1400],
    desc: 'The Edge Board button row: volume, mic mute, media keys, Discord dock, Games.' },
  clock: { name: 'Clock and Weather', kind: 'clock', props: ['town', 'units', 'use24h', 'showSeconds', 'showDate', 'showWeather'], design: [800, 560, 640], net: true,
    desc: 'The Edge Board clock with date and weather (open-meteo.com, free, no account).' },
  cpu: { name: 'CPU', kind: 'cpu', props: ['cpuTemp', 'cpuLoad', 'ccd1', 'ccd2'], design: [600, 560, 420], sensors: true,
    desc: 'The Edge Board CPU tile: temperature, load bar, CCD temps. Readings from iCUE.' },
  gpu: { name: 'GPU', kind: 'gpu', props: ['gpuTemp', 'gpuLoad', 'gpuExtra', 'showFps'], design: [600, 560, 420], sensors: true, fps: true,
    desc: 'The Edge Board GPU tile: temperature, load bar, FPS while a game runs. Readings from iCUE.' },
  system: { name: 'System', kind: 'system', props: ['sysTitle', 'sys1', 'sys1Label', 'sys2', 'sys2Label', 'sys3', 'sys3Label'], design: [480, 560, 360], sensors: true,
    desc: 'The Edge Board System tile: up to three readings of your choice (RAM temp, SSD temp...). Readings from iCUE.' },
};

// ---------- look (the board's own style, scaled to whatever slot iCUE gives the widget)
const CSS = `:root { --accent: #ff8a1f; --fg: #fff; --tile: #0d0d0d; --bg: #000; --line: #222; --dim: #9a9a9a; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { height: 100%; overflow: hidden; background: var(--bg); color: var(--fg); user-select: none;
  font-family: "Segoe UI Variable Display", "Segoe UI", sans-serif; }
body { display: flex; padding: 10px; gap: 10px; }
.tile { flex: 1; background: var(--tile); border: 1px solid var(--line); border-radius: 14px; padding: 20px 26px; display: flex; flex-direction: column;
  justify-content: space-evenly; gap: 10px; min-width: 0; }
.tile h2 { font-size: 28px; font-weight: 700; display: flex; align-items: center; gap: 10px; }
.big { font-size: 128px; font-weight: 800; line-height: 1; white-space: nowrap; } .big small { font-size: 44px; color: var(--dim); margin-left: 4px; font-weight: 600; }
.row { display: flex; justify-content: space-between; font-size: 28px; gap: 10px; } .row b { font-weight: 700; white-space: nowrap; } .dim { color: var(--dim); }
.bar { height: 14px; background: #1c1c1c; border-radius: 6px; overflow: hidden; } .bar i { display: block; height: 100%; width: 0; background: var(--accent); transition: width .6s; }
.bar i.hot { background: #ff3b30; }
.ico { display: inline-flex; width: 34px; height: 34px; color: var(--accent); }
.ico svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.fps { margin-left: auto; font-size: 26px; color: var(--dim); font-weight: 600; } .fps b { color: var(--accent); font-size: 34px; font-weight: 800; }
.hidden { display: none !important; }
/* wide, short slot (e.g. iCUE's 840x344): tiles go side by side - title + big number left, details right */
body.wide .tile:not(.center) { display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto 1fr auto auto auto; column-gap: 40px; align-content: center; }
body.wide .tile:not(.center) > h2 { grid-column: 1; grid-row: 1; } body.wide .tile:not(.center) > .big { grid-column: 1; grid-row: 2 / span 4; align-self: center; }
body.wide .tile:not(.center) > .bar, body.wide .tile:not(.center) > .row { grid-column: 2; align-self: center; }
body.wide.system .tile > .row { grid-column: 1 / span 2; }
body.wide .center { flex-direction: row; justify-content: space-evenly; } body.wide .center #date { flex-direction: column; align-items: center; gap: 0; }
body.wide #clock { font-size: 150px; }
.center { align-items: center; text-align: center; justify-content: center; }
.clockwrap { display: flex; align-items: center; gap: 14px; justify-content: center; }
#clock { font-size: 170px; font-weight: 800; line-height: .95; font-variant-numeric: tabular-nums; } #secs { font-size: 76px; color: var(--accent); }
#ampm { font-size: 50px; font-weight: 700; color: var(--dim); }
#date { display: flex; gap: 18px; align-items: baseline; justify-content: center; font-size: 38px; } #dow { font-weight: 700; } #day { font-size: 54px; font-weight: 800; color: var(--accent); }
.weather { display: flex; align-items: center; justify-content: center; gap: 18px; font-size: 28px; }
#wx-temp { font-size: 54px; font-weight: 800; } .wx-days { display: flex; gap: 20px; margin-left: 10px; font-size: 21px; color: var(--dim); }
.wx-days div { text-align: center; } .wx-days b { color: var(--fg); display: block; font-size: 25px; } .big-ico { width: 72px; height: 72px; }
.btns { display: flex; gap: 10px; flex: none; } .btns.column { flex-direction: column; } body.solo .btns { flex: 1; }
button { flex: 1; min-width: 110px; border: 0; border-radius: 12px; background: #1a1a1a; color: var(--fg); font: inherit; font-size: 22px; font-weight: 600;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 6px 12px; cursor: pointer; }
button em { font-style: normal; } button .ico { width: 44px; height: 44px; }
button:active { background: var(--accent); color: #000; } button:active .ico { color: #000; }
button.on { background: color-mix(in srgb, var(--accent) 22%, #000); outline: 2px solid var(--accent); }
button.alert { background: #5a0c0c; outline: 2px solid #ff3b30; } button.off { opacity: .35; }
#rowbox .group { flex: 1; } #rowbox .group:has(#v-mic), #rowbox .group:has(#b-dock), #rowbox .group:has(#b-games) { flex: .45; }
.group { display: flex; gap: 8px; background: var(--tile); border: 1px solid var(--line); border-radius: 14px; padding: 8px; }
#note { position: fixed; left: 10px; right: 10px; bottom: 6px; text-align: center; font-size: 15px; color: #ffb35c; }
`;
const BODY = {
  buttons: `<div class="btns" id="btns"></div>`,
  clockbuttons: `<section class="tile center"><div class="clockwrap"><div id="clock">--:--<span id="secs"></span></div><div id="ampm"></div></div>
  <div id="date"><span id="dow"></span><span id="day"></span><span id="mon"></span></div></section><div class="btns column" id="btns"></div>`,
  row: `<div id="rowbox" style="display:flex;gap:10px;flex:1"></div>`,
  clock: `<section class="tile center"><div class="clockwrap"><div id="clock">--:--<span id="secs"></span></div><div id="ampm"></div></div>
  <div id="date"><span id="dow"></span><span id="day"></span><span id="mon"></span></div>
  <div class="weather" id="weather"><span class="ico big-ico" id="wx-ico" data-ico="cloud"></span><div><div id="wx-temp">--°</div><div id="wx-desc" class="dim">Set your town in this widget's settings</div></div><div class="wx-days" id="wx-days"></div></div></section>`,
  cpu: `<section class="tile"><h2><span class="ico" data-ico="cpu"></span>CPU</h2><div class="big"><span id="t">--</span><small id="tu">°C</small></div>
  <div class="bar"><i id="bar"></i></div><div class="row"><span>Load</span><b id="load">--%</b></div><div class="row dim" id="ccdrow"><span>CCD1 / CCD2</span><b id="ccd">-- / --</b></div></section>`,
  gpu: `<section class="tile"><h2><span class="ico" data-ico="gpu"></span>GPU<span id="fps" class="fps hidden"><b id="fpsv">--</b> FPS</span></h2>
  <div class="big"><span id="t">--</span><small id="tu">°C</small></div><div class="bar"><i id="bar"></i></div><div class="row"><span>Load</span><b id="load">--%</b></div>
  <div class="row dim" id="xrow"><span id="xl"></span><b id="xv">--</b></div></section>`,
  system: `<section class="tile"><h2><span class="ico" data-ico="ram"></span><span id="title">System</span></h2>
  <div class="row" id="r1"><span id="l1"></span><b id="v1">--</b></div><div class="row dim" id="r2"><span id="l2"></span><b id="v2">--</b></div><div class="row dim" id="r3"><span id="l3"></span><b id="v3">--</b></div></section>`,
};

// ---------- behaviour (one script for all widgets; KIND picks the parts)
const SCRIPT = `
'use strict';
// Edge Board iCUE widget. Settings come from iCUE as global variables (the meta tags above).
//#HELPER
var API = 'http://127.0.0.1:${PORT}/w/';
//#END
function g(name, def) { try { var v = window[name]; return (v === undefined || v === null || v === '') ? def : v; } catch (e) { return def; } }
function $(id) { return document.getElementById(id); }
// fit the design size into iCUE's slot (small, wide, full...): scale by height, let the width follow
// DESIGN = [width, height, narrowest width it still fits]. Tiles in a wide, short slot switch to a side-by-side layout.
function fit() {
  var wide = /^(cpu|gpu|system)$/.test(KIND) && innerWidth / innerHeight > 1.7;
  document.body.classList.toggle('wide', wide);
  var h = wide ? 330 : DESIGN[1], minW = wide ? 620 : DESIGN[2];
  var z = Math.max(0.2, Math.min(3, innerHeight / h, innerWidth / minW));
  document.documentElement.style.zoom = z; }
function look() { var r = document.documentElement.style; r.setProperty('--accent', g('accent', '#ff8a1f')); r.setProperty('--fg', g('textColor', '#ffffff'));
  r.setProperty('--tile', g('tileColor', '#0d0d0d')); r.setProperty('--bg', g('background', '#000000')); }
function two(n) { return (n < 10 ? '0' : '') + n; }
function tickClock() {
  if (!$('clock')) return; var d = new Date(), h24 = g('use24h', false), h = d.getHours();
  $('clock').firstChild.nodeValue = (h24 ? two(h) : (h % 12 || 12)) + ':' + two(d.getMinutes());
  $('secs').textContent = g('showSeconds', true) ? ':' + two(d.getSeconds()) : ''; $('ampm').textContent = h24 ? '' : (h < 12 ? 'AM' : 'PM');
  $('date').classList.toggle('hidden', !g('showDate', true));
  $('dow').textContent = d.toLocaleDateString('en-US', { weekday: 'long' }); $('day').textContent = d.getDate();
  $('mon').textContent = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}
//#WEATHER
// ---- weather (open-meteo.com, free, no account; only the town's coordinates are sent)
var wxKey = '', wxAt = 0;
function wmo(c, day) { if (c === 0 || c <= 2) return [day ? 'sun' : 'moon', c === 0 ? 'Clear' : 'Partly cloudy']; if (c === 3) return ['cloud', 'Overcast']; if (c <= 48) return ['fog', 'Fog'];
  if (c <= 67 || (c >= 80 && c <= 82)) return ['rain', c <= 57 ? 'Drizzle' : 'Rain']; if (c <= 77 || c === 85 || c === 86) return ['snow', 'Snow']; return ['storm', 'Thunderstorm']; }
function weather(force) {
  if (!$('weather')) return; $('weather').classList.toggle('hidden', !g('showWeather', true));
  var town = String(g('town', '')).trim(), units = g('units', 'F'), key = town + '|' + units;
  if (!town) { $('wx-desc').textContent = "Set your town in this widget's settings"; return; }
  if (!force && key === wxKey && Date.now() - wxAt < 15 * 60e3) return; wxKey = key; wxAt = Date.now();
  fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=' + encodeURIComponent(town)).then(function (r) { return r.json(); }).then(function (geo) {
    var p = geo.results && geo.results[0]; if (!p) { $('wx-desc').textContent = 'Town not found: ' + town; return; }
    return fetch('https://api.open-meteo.com/v1/forecast?latitude=' + p.latitude + '&longitude=' + p.longitude + '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=3' +
      (units === 'F' ? '&temperature_unit=fahrenheit' : '')).then(function (r) { return r.json(); }).then(function (d) {
      var c = d.current, w = wmo(c.weather_code, c.is_day); $('wx-ico').dataset.ico = w[0]; drawIcons($('weather'));
      $('wx-temp').textContent = Math.round(c.temperature_2m) + '°'; $('wx-desc').textContent = w[1] + ' · ' + p.name;
      var days = $('wx-days'); days.innerHTML = '';
      d.daily.time.slice(0, 3).forEach(function (t, i) { var e = document.createElement('div'); e.innerHTML = '<b></b><span></span>';
        e.querySelector('b').textContent = Math.round(d.daily.temperature_2m_max[i]) + '° / ' + Math.round(d.daily.temperature_2m_min[i]) + '°';
        e.querySelector('span').textContent = i === 0 ? 'Today' : new Date(t + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' }); days.appendChild(e); });
    });
  }).catch(function () { $('wx-desc').textContent = 'Weather not reachable'; wxKey = ''; });
}
//#END
// ---- iCUE's own sensors (Sensors plugin): our own small request helper (requestId + asyncResponse, as Corsair documents)
var SP = null, reqN = 1, waiting = {};
function sensorsUp() { SP = window.plugins && window.plugins.Sensorsdataprovider; if (!SP) return;
  SP.asyncResponse.connect(function (id, v) { var cb = waiting[id]; if (cb) { delete waiting[id]; cb(v); } }); readSensors(); }
function ask(method, sid, cb) { if (!SP || !sid) return cb(null); var id = reqN++; waiting[id] = cb; setTimeout(function () { if (waiting[id]) { delete waiting[id]; cb(null); } }, 4000);
  try { SP[method](id, sid); } catch (e) { delete waiting[id]; cb(null); } }
function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n; }
function show(id, sid, unitId) { ask('getSensorValue', sid, function (v) { var n = num(v); if ($(id)) $(id).textContent = n == null ? '--' : Math.round(n);
  if (unitId) ask('getSensorUnits', sid, function (u) { if ($(unitId) && u) $(unitId).textContent = String(u).replace(/^C$/, '°C').replace(/^F$/, '°F'); }); }); }
function readSensors() {   // without iCUE, ask() answers null: labels and layout still show
  if (KIND === 'cpu' || KIND === 'gpu') {
    var tid = g(KIND === 'cpu' ? 'cpuTemp' : 'gpuTemp', ''), lid = g(KIND === 'cpu' ? 'cpuLoad' : 'gpuLoad', '');
    show('t', tid, 'tu');
    ask('getSensorValue', lid, function (v) { var n = num(v); $('load').textContent = n == null ? '--%' : Math.round(n) + '%'; $('bar').style.width = Math.max(0, Math.min(100, n || 0)) + '%'; });
  }
  if (KIND === 'cpu') { var c1 = g('ccd1', ''), c2 = g('ccd2', ''); $('ccdrow').classList.toggle('hidden', !c1 && !c2);
    ask('getSensorValue', c1, function (a) { ask('getSensorValue', c2, function (b) { var x = num(a), y = num(b); $('ccd').textContent = (x == null ? '--' : Math.round(x) + '°') + ' / ' + (y == null ? '--' : Math.round(y) + '°'); }); }); }
  if (KIND === 'gpu') { var xs = g('gpuExtra', ''); $('xrow').classList.toggle('hidden', !xs);
    if (xs) { ask('getSensorName', xs, function (n) { $('xl').textContent = n || 'Extra'; }); ask('getSensorValue', xs, function (v) { ask('getSensorUnits', xs, function (u) { var n = num(v); $('xv').textContent = n == null ? '--' : Math.round(n) + ' ' + (u || ''); }); }); } }
  if (KIND === 'system') { $('title').textContent = g('sysTitle', 'System');
    [1, 2, 3].forEach(function (i) { var sid = g('sys' + i, ''); $('r' + i).classList.toggle('hidden', !sid); $('l' + i).textContent = g('sys' + i + 'Label', ['', 'RAM temp', 'SSD temp', ''][i]);
      if (sid) ask('getSensorValue', sid, function (v) { ask('getSensorUnits', sid, function (u) { var n = num(v); $('v' + i).textContent = n == null ? '--' : Math.round(n) + (u === 'C' ? '°C' : u === 'F' ? '°F' : ' ' + (u || '')); }); }); }); }
}
// ---- iCUE's own FPS reading (FPS plugin)
var FP = null;
function fpsUp() { FP = window.plugins && window.plugins.Fpsdataprovider; if (!FP) return;
  FP.asyncResponse.connect(function (id, v) { var cb = waiting[id]; if (cb) { delete waiting[id]; cb(v); } }); readFps(); }
// one question at a time; no answer in 3 s (no game running) = hide the FPS and forget the question
var fpsAsk = null;
function readFps() { if (!FP || !$('fps')) return; if (!g('showFps', true)) { $('fps').classList.add('hidden'); return; }
  if (fpsAsk !== null) return;
  var id = fpsAsk = reqN++, t = setTimeout(function () { if (waiting[id]) { delete waiting[id]; $('fps').classList.add('hidden'); } if (fpsAsk === id) fpsAsk = null; }, 3000);
  waiting[id] = function (v) { clearTimeout(t); if (fpsAsk === id) fpsAsk = null; var n = num(v); $('fps').classList.toggle('hidden', !(n > 0)); if (n > 0) $('fpsv').textContent = Math.round(n); };
  try { FP.getCurrentFps(id); } catch (e) { clearTimeout(t); delete waiting[id]; fpsAsk = null; } }
//#HELPER
// ---- buttons: ask the Edge Board on this PC (it does what iCUE widgets aren't allowed to: move Discord, keys, sound)
var ST = null;
function call(name, qs, post) { return fetch(API + name + (qs ? '?' + qs : ''), { method: post ? 'POST' : 'GET', cache: 'no-store' })
  .then(function (r) { return r.json(); }).then(function (s) { ST = s; paint(); return s; }).catch(function () { ST = null; paint(); }); }
function dockQs() { return 'slot=' + encodeURIComponent(g('dockSlot', 'right')) + '&members=' + (g('hideMembers', false) ? 1 : 0); }
function btn(id, ico, label, onTap) { var b = document.createElement('button'); b.id = id; b.innerHTML = '<span class="ico" data-ico="' + ico + '"></span><em></em>';
  b.querySelector('em').textContent = label; b.addEventListener('click', onTap); return b; }
function buildButtons() {
  var box = $('btns'); if (box) { box.innerHTML = ''; box.className = 'btns' + (KIND === 'clockbuttons' || g('layout', 'row') === 'column' ? ' column' : '');
    if (g('showDiscord', true)) box.appendChild(btn('b-dock', 'discord', 'Dock', function () { call('dock', dockQs(), true); }));
    if (g('showGames', true)) box.appendChild(btn('b-games', 'gamepad', 'Games', function () { call('games', '', true); }));
    if (KIND === 'clockbuttons') document.body.style.flexDirection = g('buttonSide', 'right') === 'left' ? 'row-reverse' : 'row'; }
  var row = $('rowbox'); if (row) { row.innerHTML = '';
    function grp(on, list) { if (!on) return; var d = document.createElement('div'); d.className = 'group'; list.forEach(function (b) { d.appendChild(b); }); row.appendChild(d); }
    var A = function (a, arg) { return function () { call('act', 'a=' + a + (arg ? '&arg=' + arg : ''), true); }; };
    grp(g('rowVolume', true), [btn('v-down', 'voldown', '', A('volume', 'down')), btn('v-mute', 'vol', '--', A('volume', 'mute')), btn('v-up', 'volup', '', A('volume', 'up'))]);
    grp(g('rowMic', true), [btn('v-mic', 'mic', 'Mic', A('mic'))]);
    grp(g('rowMedia', true), [btn('m-prev', 'prev', '', A('media', 'Previous')), btn('m-play', 'play', '', A('media', 'PlayPause')), btn('m-next', 'next', '', A('media', 'Next'))]);
    grp(g('rowDock', true), [btn('b-dock', 'discord', 'Dock', function () { call('dock', dockQs(), true); })]);
    grp(g('rowGames', true), [btn('b-games', 'gamepad', 'Games', function () { call('games', '', true); })]); }
  drawIcons(); paint();
}
function paint() {
  var off = !ST || !ST.on, note = $('note');
  if (note) note.textContent = !ST ? 'Edge Board not running' : !ST.on ? 'Edge Board is switched off' : '';
  var d = $('b-dock'); if (d) { d.classList.toggle('off', off); d.classList.toggle('on', !!(ST && ST.docked)); d.querySelector('em').textContent = ST && ST.docked ? 'Undock' : 'Dock'; }
  var gm = $('b-games'); if (gm) { gm.classList.toggle('off', off); gm.classList.toggle('on', !!(ST && (ST.page !== 'board' || (ST.games && ST.games.length)))); }
  var vm = $('v-mute'), mic = $('v-mic'), a = ST && ST.audio;   // each one only if it is switched on in the widget
  if (a && vm) { vm.querySelector('em').textContent = a.muted ? 'Muted' : (a.volume == null ? '--' : a.volume + '%'); vm.classList.toggle('alert', !!a.muted); }
  if (a && mic) { mic.classList.toggle('alert', !!a.mic_muted); mic.querySelector('em').textContent = a.mic_muted ? 'Mic off' : 'Mic'; }
  document.querySelectorAll('#rowbox button').forEach(function (b) { b.classList.toggle('off', off); });
}
//#END
function apply() { look(); fit(); drawIcons(); tickClock(); if (typeof weather === 'function') weather(false); if (typeof buildButtons === 'function') buildButtons(); readSensors(); readFps(); }
icueEvents = { onICUEInitialized: apply, onDataUpdated: apply };
pluginSensorsdataproviderEvents = { onInitialized: sensorsUp };
pluginFpsdataproviderEvents = { onInitialized: fpsUp };
addEventListener('resize', fit);
setInterval(tickClock, 1000); if (typeof weather === 'function') setInterval(function () { weather(false); }, 60e3); setInterval(readSensors, 2000); setInterval(readFps, 1000);
if (HELPER) { setInterval(function () { call('status'); }, 1500); call('status'); }
if (typeof pluginSensorsdataprovider_initialized !== 'undefined' && pluginSensorsdataprovider_initialized) sensorsUp();
if (typeof pluginFpsdataprovider_initialized !== 'undefined' && pluginFpsdataprovider_initialized) fpsUp();
apply();
`;
const PREVIEW = ico => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="24" fill="#0d0d0d" stroke="#222"/><g transform="translate(24 24) scale(3.33)" fill="none" stroke="#ff8a1f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${(ICONS_JS.match(new RegExp('\\n  ' + ico + ": '([^']*)'")) || [, ''])[1]}</g></svg>`;
const ICO = { buttons: 'gamepad', clockbuttons: 'gamepad', row: 'vol', clock: 'sun', cpu: 'cpu', gpu: 'gpu', system: 'ram' };

// each widget only carries the code it uses (the packer checks every address against the widget's permissions)
function part(src, w) {
  return src.replace(/\/\/#(HELPER|WEATHER)\n([\s\S]*?)\/\/#END\n?/g, (m, k, body) => (k === 'HELPER' ? w.helper : w.net) ? body : '');
}
fs.rmSync(OUT, { recursive: true, force: true });
const dist = path.join(OUT, 'dist'); fs.mkdirSync(dist, { recursive: true });
const report = [];
for (const [id, w] of Object.entries(W)) {
  const dir = path.join(OUT, 'src', 'edge-board-' + id); for (const d of ['resources', 'styles']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  const title = 'Edge Board - ' + w.name;
  const perms = []; if (w.helper) perms.push({ type: 'url', domain: '127.0.0.1', port: PORT }); if (w.net) perms.push({ type: 'url', domain: 'api.open-meteo.com' }, { type: 'url', domain: 'geocoding-api.open-meteo.com' });
  const plugins = []; if (w.sensors) plugins.push('widgetbuilder.sensorsdataprovider:Sensors:1.0'); if (w.fps) plugins.push('widgetbuilder.fpsdataprovider:Fps:1.0');
  const manifest = { author: 'Edge Board (fan project)', id: 'com.edgeboard.' + id, name: title,
    description: w.desc + (w.helper ? ' Needs the Edge Board running on this PC.' : ' Needs nothing else installed.') + ' Free, public domain; not affiliated with Corsair.',
    version: VERSION, preview_icon: 'resources/icon.svg', min_framework_version: '1.0.0', min_app_version: '5.47',
    os: [{ platform: 'windows' }], supported_devices: [{ type: 'dashboard_lcd' }], interactive: !!w.helper };
  if (perms.length) manifest.permissions = perms; if (plugins.length) manifest.required_plugins = plugins;
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const props = w.props.concat(LOOK);
  const groups = [{ title: "'" + w.name + "'", properties: w.props }, { title: "'Look'", properties: LOOK }];
  fs.writeFileSync(path.join(dir, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>'${title}'</title>
  <link rel="icon" href="resources/icon.svg" type="image/svg+xml" />
${props.map(p => '  ' + P[p]).join('\n')}
  <script id="x-icue-groups" type="application/json">
  ${JSON.stringify(groups)}
  </script>
  <link rel="stylesheet" href="styles/main.css" />
</head>
<body class="${id}${id === 'buttons' ? ' solo' : ''}">
  ${BODY[id]}
  ${w.helper ? '<div id="note"></div>' : ''}
  <script>
${ICONS_JS}
  </script>
  <script>
  var KIND = '${id}', HELPER = ${!!w.helper}, DESIGN = ${JSON.stringify(w.design)};
${part(SCRIPT, w)}
  </script>
</body>
</html>
`);
  fs.writeFileSync(path.join(dir, 'styles', 'main.css'), CSS);
  fs.writeFileSync(path.join(dir, 'resources', 'icon.svg'), PREVIEW(ICO[id]));
  fs.writeFileSync(path.join(dir, 'translation.json'), JSON.stringify({ widget_name: title }, null, 2));
  const target = 'Edge-Board-' + w.name.replace(/[^A-Za-z]+/g, '-').replace(/-$/, '') + '.icuewidget';
  const out = execFileSync(process.execPath, [CLI, 'package', dir, '-o', path.join(dist, target)], { cwd: ROOT, env: { ...process.env, ICUEWIDGET_NO_UPDATE_CHECK: '1', NO_COLOR: '1' }, encoding: 'utf8' });
  report.push(w.name.padEnd(24) + ' -> icue-widgets\\dist\\' + target + (/Warnings/.test(out) ? '  WARNINGS: ' + out.slice(out.indexOf('Warnings')).replace(/[\u2500-\u257f]/g, '').replace(/\s+/g, ' ').slice(0, 400) : '  (ok, no warnings)'));
}
console.log(report.join('\n'));
