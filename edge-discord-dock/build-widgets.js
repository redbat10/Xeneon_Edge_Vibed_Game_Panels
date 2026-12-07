// Builds the three Edge Discord Dock iCUE widgets (Clock + Discord, Date + Discord, Discord button)
// into dist/*.icuewidget with Corsair's own packer (vendor/icuewidget-cli, Apache-2.0).
// The readable sources are written to widgets/<name>/ as well. Usage: node build-widgets.js
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const HERE = __dirname, PORT = 29432;
const CLI = path.join(HERE, 'vendor', 'icuewidget-cli', 'node-bin', 'icuewidget.js');

const SLOTS = "[{'key':'left','value':'Left third'},{'key':'middle','value':'Middle third'},{'key':'right','value':'Right third'},{'key':'left2','value':'Left two-thirds'},{'key':'right2','value':'Right two-thirds'},{'key':'full','value':'Whole Edge'}]";
const P = {
  dockSlot: `<meta name="x-icue-property" content="dockSlot" data-label="'Discord goes to'" data-type="combobox" data-default="'right'" data-values="${SLOTS}" />`,
  buttonSide: `<meta name="x-icue-property" content="buttonSide" data-label="'Button side'" data-type="combobox" data-default="'right'" data-values="[{'key':'left','value':'Left'},{'key':'right','value':'Right'}]" />`,
  hideMembers: `<meta name="x-icue-property" content="hideMembers" data-label="'Hide Discord member list while it is down'" data-type="switch" data-default="false" />`,
  mouseHotkey: `<meta name="x-icue-property" content="mouseHotkey" data-label="'Ctrl+Alt+E moves the mouse between screens'" data-type="switch" data-default="true" />`,
  mouseBack: `<meta name="x-icue-property" content="mouseBack" data-label="'Put the mouse back after touching Discord'" data-type="switch" data-default="true" />`,
  use24h: `<meta name="x-icue-property" content="use24h" data-label="'24-hour clock'" data-type="switch" data-default="false" />`,
  showSeconds: `<meta name="x-icue-property" content="showSeconds" data-label="'Show seconds'" data-type="switch" data-default="true" />`,
  textColor: `<meta name="x-icue-property" content="textColor" data-label="'Text colour'" data-type="color" data-default="'#ffffff'" />`,
  accentColor: `<meta name="x-icue-property" content="accentColor" data-label="'Button colour'" data-type="color" data-default="'#ff8a1f'" />`,
  backgroundColor: `<meta name="x-icue-property" content="backgroundColor" data-label="'Background'" data-type="color" data-default="'#000000'" />`,
};
const WIDGETS = {
  clock: { id: 'clock', name: 'Clock + Discord', props: ['dockSlot', 'buttonSide', 'hideMembers', 'mouseBack', 'mouseHotkey', 'use24h', 'showSeconds', 'textColor', 'accentColor', 'backgroundColor'] },
  date: { id: 'date', name: 'Date + Discord', props: ['dockSlot', 'buttonSide', 'hideMembers', 'mouseBack', 'mouseHotkey', 'textColor', 'accentColor', 'backgroundColor'] },
  button: { id: 'button', name: 'Discord Button', props: ['dockSlot', 'hideMembers', 'mouseBack', 'mouseHotkey', 'textColor', 'accentColor', 'backgroundColor'] },
};
const GROUPS = w => JSON.stringify([
  { title: "'Discord'", properties: w.props.filter(p => ['dockSlot', 'hideMembers', 'mouseBack', 'mouseHotkey'].includes(p)) },
  { title: "'Look'", properties: w.props.filter(p => !['dockSlot', 'hideMembers', 'mouseBack', 'mouseHotkey'].includes(p)) },
]);
const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm4 6.2a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zm4 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zm4 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z"/></svg>`;

const CSS = `html, body { margin: 0; height: 100%; overflow: hidden; }
body { background: var(--bg, #000); color: var(--txt, #fff); font-family: 'Segoe UI', Bahnschrift, sans-serif; container-type: size; display: flex; align-items: stretch; user-select: none; }
body.right { flex-direction: row; } body.left { flex-direction: row-reverse; }
#face { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: center; }
#btn { flex: none; width: clamp(70px, 17cqw, 160px); margin: 6% 3%; border-radius: 14px; border: 2px solid color-mix(in srgb, var(--acc) 55%, transparent);
  color: var(--acc); background: color-mix(in srgb, var(--acc) 8%, transparent); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6%;
  font: 600 clamp(11px, 5cqh, 18px)/1.1 'Segoe UI', sans-serif; cursor: pointer; transition: background .15s, box-shadow .15s; }
#btn svg { width: 46%; max-height: 38%; }
#btn .arr { font-size: 1.4em; line-height: 1; }
#btn.down { background: var(--acc); color: var(--bg, #000); box-shadow: 0 0 18px color-mix(in srgb, var(--acc) 60%, transparent); }
#btn.off { opacity: .35; border-style: dashed; }
#btn:active { transform: scale(.96); }
body.solo #btn { flex: 1; width: auto; margin: 5%; font-size: clamp(12px, 9cqh, 30px); }
body.solo #btn svg { width: auto; height: 34%; max-height: none; }
/* clock: like iCUE's: bold condensed digits, seconds over AM/PM */
.clk { display: flex; align-items: center; gap: 1.5cqh; font-family: Bahnschrift, 'Segoe UI', sans-serif; font-variation-settings: 'wdth' 75, 'wght' 700; font-stretch: condensed; font-weight: 700; }
.clk .hm { font-size: min(44cqh, 19cqw); line-height: 1; letter-spacing: -.01em; }
.clk .side { display: flex; flex-direction: column; justify-content: center; font-size: min(15cqh, 6.5cqw); line-height: 1.05; }
.clk .ap { color: color-mix(in srgb, var(--txt) 75%, transparent); }
/* date: day name, big thin number, month year */
.date { display: flex; flex-direction: column; align-items: center; line-height: 1.05; }
.date .dn { font-size: min(10cqh, 6cqw); font-weight: 400; }
.date .d { font-size: min(42cqh, 24cqw); font-weight: 300; line-height: 1; }
.date .my { font-size: min(10cqh, 6cqw); font-weight: 400; }
`;
function html(w) {
  const metas = w.props.map(p => '  ' + P[p]).join('\n');
  const face = w.id === 'clock' ? `<div id="face"><div class="clk"><span class="hm" id="hm">--:--</span><span class="side"><span id="ss">00</span><span class="ap" id="ap"></span></span></div></div>`
    : w.id === 'date' ? `<div id="face"><div class="date"><span class="dn" id="dn"></span><span class="d" id="dd"></span><span class="my" id="my"></span></div></div>` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>'Edge Discord - ${w.name}'</title>
  <link rel="icon" href="resources/icon.svg" type="image/svg+xml" />
${metas}
  <script id="x-icue-groups" type="application/json">
  ${GROUPS(w)}
  </script>
  <link rel="stylesheet" href="styles/main.css" />
</head>
<body class="${w.id === 'button' ? 'solo' : 'right'}">
  ${face}
  <div id="btn" class="off" title="Edge Discord Dock">${ICON}<span id="bl">Discord</span><span class="arr" id="ba">▼</span></div>
  <script>
  // Edge Discord Dock widget (${w.name}). Settings come from iCUE as global variables (see the meta tags above).
  // The Discord button asks the Edge Discord Dock helper on this PC (127.0.0.1:${PORT}) to move Discord.
  var KIND = '${w.id}', API = 'http://127.0.0.1:${PORT}';
  function g(name, def) { try { var v = window[name]; return (v === undefined || v === null || v === '') ? def : v; } catch (e) { return def; } }
  function opts() { return 'slot=' + encodeURIComponent(g('dockSlot', 'right')) + '&members=' + (g('hideMembers', false) ? 1 : 0) + '&hotkey=' + (g('mouseHotkey', true) ? 1 : 0) + '&mouseback=' + (g('mouseBack', true) ? 1 : 0); }
  function apply() {
    var r = document.documentElement.style;
    r.setProperty('--txt', g('textColor', '#ffffff')); r.setProperty('--acc', g('accentColor', '#ff8a1f')); r.setProperty('--bg', g('backgroundColor', '#000000'));
    if (KIND !== 'button') document.body.className = g('buttonSide', 'right') === 'left' ? 'left' : 'right';
    tick(); poll();
  }
  function show(st) {
    var b = document.getElementById('btn');
    if (!st) { b.className = 'off'; document.getElementById('bl').textContent = 'Dock off'; document.getElementById('ba').textContent = ''; b.title = 'Start the Edge Discord Dock helper on this PC'; return; }
    b.className = st.down ? 'down' : ''; b.title = '';
    document.getElementById('bl').textContent = st.discord ? 'Discord' : 'No Discord';
    document.getElementById('ba').textContent = st.down ? '▲' : '▼';
  }
  function call(path, method) {
    return fetch(API + path + '?' + opts(), { method: method || 'GET', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (st) { show(st); return st; }).catch(function () { show(null); });
  }
  function poll() { call('/status'); }
  var busy = false;
  document.getElementById('btn').addEventListener('click', function () { if (busy) return; busy = true; call('/toggle', 'POST').then(function () { setTimeout(function () { busy = false; }, 400); }); });
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function tick() {
    var d = new Date();
    if (KIND === 'clock') {
      var h = d.getHours(), h24 = g('use24h', false);
      document.getElementById('hm').textContent = (h24 ? two(h) : two(h % 12 || 12)) + ':' + two(d.getMinutes());
      document.getElementById('ss').textContent = g('showSeconds', true) ? two(d.getSeconds()) : '';
      document.getElementById('ap').textContent = h24 ? '' : (h < 12 ? 'AM' : 'PM');
    } else if (KIND === 'date') {
      document.getElementById('dn').textContent = d.toLocaleDateString(undefined, { weekday: 'long' });
      document.getElementById('dd').textContent = d.getDate();
      document.getElementById('my').textContent = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    }
  }
  icueEvents = { onICUEInitialized: apply, onDataUpdated: apply };
  setInterval(tick, 1000); setInterval(poll, 2000); apply();
  </script>
</body>
</html>
`;
}
const PREVIEW = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="24" fill="#000"/><g transform="translate(24 24) scale(3.3)" fill="#ff8a1f">${ICON.replace(/<\/?svg[^>]*>/g, '').replace('currentColor', '#ff8a1f')}</g></svg>`;

const dist = path.join(HERE, 'dist'); fs.mkdirSync(dist, { recursive: true });
for (const w of Object.values(WIDGETS)) {
  const dir = path.join(HERE, 'widgets', 'edge-discord-' + w.id);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const d of ['resources', 'styles']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
    author: 'Edge Discord Dock (fan project)', id: 'com.edgediscorddock.' + w.id, name: 'Edge Discord - ' + w.name,
    description: w.name + '. Tap the Discord button to move your Discord window onto the Edge and back. Needs the Edge Discord Dock helper running on this PC. Not affiliated with Discord or Corsair.',
    version: (() => { const m = Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 60000); return '1.' + Math.floor(m / 1440) + '.' + (m % 1440); })(),preview_icon: 'resources/icon.svg', min_framework_version: '1.0.0', min_app_version: '5.47',   // version always rises
    os: [{ platform: 'windows' }], supported_devices: [{ type: 'dashboard_lcd' }], interactive: true,
    permissions: [{ type: 'url', domain: '127.0.0.1', port: PORT }],
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'index.html'), html(w));
  fs.writeFileSync(path.join(dir, 'styles', 'main.css'), CSS);
  fs.writeFileSync(path.join(dir, 'resources', 'icon.svg'), PREVIEW);
  fs.writeFileSync(path.join(dir, 'translation.json'), JSON.stringify({ widget_name: 'Edge Discord - ' + w.name }, null, 2));
  const target = 'Edge-Discord-' + w.name.replace(/[^A-Za-z]+/g, '-').replace(/-$/, '') + '.icuewidget';
  const out = execFileSync(process.execPath, [CLI, 'package', dir, '-o', path.join(dist, target)], { cwd: HERE, env: { ...process.env, ICUEWIDGET_NO_UPDATE_CHECK: '1', NO_COLOR: '1' }, encoding: 'utf8' });
  console.log(w.name.padEnd(18), '->', 'dist\\' + target, /Warnings/.test(out) ? '(PACKER WARNINGS: ' + out.slice(out.indexOf('Warnings')).replace(/[\u2500-\u257f]/g, '').replace(/\s+/g, ' ').slice(0, 300) + ')' : '(ok, no warnings)');
}
