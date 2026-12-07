// Builds an iCUE widget (.icuewidget) that shows the panel inside iCUE on the XENEON EDGE.
// The widget is a thin frame: the panel itself (and all key presses) still come from the bridge on this PC,
// so the bridge must be running (Start MFD / RSI Launcher shortcut). Packed with Corsair's own icuewidget CLI.
'use strict';
const fs = require('fs'), path = require('path');
const { execFile } = require('child_process');

function cliPath(here) {
  for (const p of [path.join(here, 'vendor', 'icuewidget-cli', 'node-bin', 'icuewidget.js')]) if (fs.existsSync(p)) return p;
  return null;
}
function manifest(port) {
  return {
    author: 'SC Edge MFD (fan project)',
    id: 'com.scedgemfd.panel',
    name: 'SC Edge MFD',
    description: 'Star Citizen touch MFD. Unofficial fan project, not affiliated with Cloud Imperium Games. Needs the SC Edge MFD service running on this PC.',
    version: (() => { const m = Math.floor((Date.now() - Date.UTC(2026, 0, 1)) / 60000); return '1.' + Math.floor(m / 1440) + '.' + (m % 1440); })(),   // always rising
    preview_icon: 'resources/icon.svg',
    min_framework_version: '1.0.0',
    min_app_version: '5.47',
    os: [{ platform: 'windows' }],
    supported_devices: [{ type: 'dashboard_lcd' }],
    interactive: true,
    permissions: [{ type: 'url', domain: '127.0.0.1', port }],
  };
}
function indexHtml(port) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>'SC Edge MFD'</title>
  <link rel="icon" href="resources/icon.svg" type="image/svg+xml" />
  <meta name="x-icue-property" content="panelPort" data-label="'Panel service port'" data-type="textfield" data-default="'${port}'" />
  <script id="x-icue-groups" type="application/json">
  [ { "title": "'SC Edge MFD'", "properties": ["panelPort"] } ]
  </script>
  <link rel="stylesheet" href="styles/main.css" />
</head>
<body>
  <div id="off"><b>SC EDGE MFD</b><span>Waiting for the panel service on this PC. Start it with the "Start MFD" shortcut (or the RSI Launcher shortcut).</span></div>
  <iframe id="f" allow="autoplay"></iframe>
  <script>
    var port = '${port}', shown = false;
    function readPort() { try { if (typeof panelPort !== 'undefined' && /^[0-9]{2,5}$/.test(String(panelPort))) port = String(panelPort); } catch (e) {} }
    function check() {
      readPort();
      var base = 'http://127.0.0.1:' + port;
      // no-cors: we only need to know the service answers (the panel itself loads in the frame below)
      fetch(base + '/api/state', { cache: 'no-store', mode: 'no-cors' }).then(function () {
        if (!shown) { var f = document.getElementById('f'); f.src = base + '/?embed=icue'; f.style.display = 'block'; document.getElementById('off').style.display = 'none'; shown = true; }
      }).catch(function () {
        if (shown) { document.getElementById('f').style.display = 'none'; document.getElementById('f').src = 'about:blank'; document.getElementById('off').style.display = 'flex'; shown = false; }
      });
    }
    icueEvents = { onICUEInitialized: function () { shown = false; check(); }, onDataUpdated: function () { shown = false; check(); } };
    setInterval(check, 4000); check();
  </script>
</body>
</html>
`;
}
const CSS = `    html, body { margin: 0; height: 100%; background: #05090d; overflow: hidden; font-family: Bahnschrift, 'Segoe UI', sans-serif; }
    iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: none; }
    #off { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #b8d4e0; text-align: center; gap: 10px; }
    #off b { color: #35c4ff; letter-spacing: .2em; font-size: 22px; }
    #off span { color: #3c5868; font-size: 15px; max-width: 80%; }
`;
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="SC Edge MFD">
  <rect width="128" height="128" rx="24" fill="#05090d"/>
  <rect x="14" y="40" width="100" height="48" rx="6" fill="none" stroke="#35c4ff" stroke-width="5"/>
  <path d="M26 52h16v24H26zM48 52h16v24H48zM70 52h16v24H70z" fill="#35c4ff" opacity=".85"/>
  <path d="M92 52h10v24H92z" fill="#ffb347"/>
</svg>
`;
function run(cmd, args, opts) {
  return new Promise(res => execFile(cmd, args, { windowsHide: true, timeout: 60000, ...opts }, (e, out, err) => res({ code: e ? (e.code || 1) : 0, out: String(out || '') + String(err || '') })));
}
async function build(here, port, log = () => { }) {
  const cli = cliPath(here); if (!cli) return { ok: false, message: 'Corsair widget packer not found (vendor/icuewidget-cli).' };
  const dist = path.join(here, 'dist'), dir = path.join(dist, 'sc-edge-mfd');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest(port), null, 2));
  fs.writeFileSync(path.join(dir, 'index.html'), indexHtml(port));
  fs.writeFileSync(path.join(dir, 'resources', 'icon.svg'), ICON);
  fs.mkdirSync(path.join(dir, 'styles'), { recursive: true }); fs.writeFileSync(path.join(dir, 'styles', 'main.css'), CSS);
  fs.writeFileSync(path.join(dir, 'translation.json'), JSON.stringify({ widget_name: 'SC Edge MFD' }, null, 2));
  const before = new Set(fs.readdirSync(dist));
  const env = { ...process.env, ICUEWIDGET_NO_UPDATE_CHECK: '1', NO_COLOR: '1' };
  const r = await run(process.execPath, [cli, 'package', dir], { cwd: dist, env });
  log('iCUE export:', r.out.replace(/\s+/g, ' ').slice(0, 400));
  if (r.code) return { ok: false, message: 'Packer said: ' + r.out.replace(/[\u2500-\u257f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 400) };
  const made = fs.readdirSync(dist).filter(f => f.endsWith('.icuewidget')).map(f => ({ f, t: fs.statSync(path.join(dist, f)).mtimeMs })).sort((a, b) => b.t - a.t)[0];
  if (!made) return { ok: false, message: 'Packer finished but no .icuewidget file appeared.' };
  const target = path.join(dist, 'sc-edge-mfd.icuewidget');
  if (made.f !== 'sc-edge-mfd.icuewidget') fs.renameSync(path.join(dist, made.f), target);
  return { ok: true, file: target, newFile: !before.has('sc-edge-mfd.icuewidget') };
}
module.exports = { build };
