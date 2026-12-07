// Turns a button game panel (games\<id>\game.json, "buttons" type) into an iCUE widget, so it can sit on an iCUE profile
// linked to the game. Its buttons ask the Edge Board to press that panel's own keys (only into the game, only while it's
// in front). Built with Corsair's packer (vendor\icuewidget-cli).   build(game, outDir) -> Promise of the .icuewidget's path
'use strict';
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const ROOT = path.join(__dirname, '..'), PORT = 29450;
const CLI = path.join(ROOT, 'vendor', 'icuewidget-cli', 'node-bin', 'icuewidget.js');
const semver = v => { const n = String(v || '1').split('.').map(x => parseInt(x, 10) || 0).concat(0, 0).slice(0, 3); return n.join('.'); };   // iCUE wants 1.2.3
// data inside an inline <script>: "<" escaped so a label like </script> can't end the script early
const js = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const ascii = s => String(s).replace(/[^\x20-\x7e]/g, '').replace(/[<>&"']/g, '').trim();   // iCUE wants plain ASCII in the header

async function build(g, outDir) {
  if (!fs.existsSync(CLI)) throw new Error("Corsair's widget packer isn't in this copy (vendor\\icuewidget-cli)");
  const name = ascii(g.name) || g.id, title = 'Game panel - ' + name;
  const dir = path.join(ROOT, 'cache', 'icue-panel', g.id); fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'resources'), { recursive: true });
  const buttons = g.panel.buttons.map((b, i) => ({ i, label: b.label || b.keys, icon: b.icon || '', color: b.color || '', group: b.group || '', keys: !!b.keys }));
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
    author: ascii(g.author) || 'Edge Board panel maker', id: 'com.edgeboard.panel.' + g.id.replace(/[^a-z0-9]/g, ''), name: title,
    description: 'The ' + name + ' button panel from the Edge Board. Buttons press the game keys only while ' + ascii(g.process) + ' is the window in front. Needs the Edge Board running on this PC.',
    version: semver(g.version), preview_icon: 'resources/icon.svg', min_framework_version: '1.0.0', min_app_version: '5.47',
    os: [{ platform: 'windows' }], supported_devices: [{ type: 'dashboard_lcd' }], interactive: true,
    permissions: [{ type: 'url', domain: '127.0.0.1', port: PORT }],
  }, null, 2));
  fs.writeFileSync(path.join(dir, 'translation.json'), JSON.stringify({ widget_name: title }, null, 2));
  const icons = fs.readFileSync(path.join(ROOT, 'board', 'icons.js'), 'utf8');
  fs.writeFileSync(path.join(dir, 'resources', 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="24" fill="#0d0d0d"/><g transform="translate(24 24) scale(3.33)" fill="none" stroke="#ff8a1f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="10" rx="5"/><path d="M7 10v4M5 12h4M15 11h.01M18 13h.01"/></g></svg>`);
  fs.writeFileSync(path.join(dir, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>'${title}'</title>
  <link rel="icon" href="resources/icon.svg" type="image/svg+xml" />
  <meta name="x-icue-property" content="columns" data-label="'Columns'" data-type="combobox" data-default="'${g.panel.columns}'" data-values="['2','3','4','5','6','7','8','10','12']" />
  <meta name="x-icue-property" content="showTitle" data-label="'Show the title'" data-type="switch" data-default="true" />
  <meta name="x-icue-property" content="accent" data-label="'Accent colour'" data-type="color" data-default="'#ff8a1f'" />
  <meta name="x-icue-property" content="background" data-label="'Background'" data-type="color" data-default="'#000000'" />
  <script id="x-icue-groups" type="application/json">
  [{"title": "'Panel'", "properties": ["columns", "showTitle"]}, {"title": "'Look'", "properties": ["accent", "background"]}]
  </script>
</head>
<body>
  <h1 id="title"></h1><div id="grid"></div><div id="note"></div>
  <style>
    * { box-sizing: border-box; margin: 0; } html, body { height: 100%; overflow: hidden; background: var(--bg, #000); color: #fff; font-family: "Segoe UI", sans-serif; user-select: none; }
    body { display: flex; flex-direction: column; padding: 8px; gap: 8px; }
    h1 { font-size: 20px; letter-spacing: 3px; color: var(--accent, #ff8a1f); text-transform: uppercase; flex: none; }
    #grid { flex: 1; display: grid; gap: 8px; grid-auto-rows: 1fr; min-height: 0; }
    button { border: 0; border-radius: 10px; background: #1a1a1a; color: #fff; font: inherit; font-size: 18px; font-weight: 600; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 4px; min-width: 0; min-height: 0; overflow: hidden; padding: 4px; cursor: pointer; }
    button .ico { width: 34px; height: 34px; color: var(--c, var(--accent, #ff8a1f)); display: inline-flex; }
    button .ico svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    button:active { background: var(--c, var(--accent, #ff8a1f)); color: #000; } button.nokey { opacity: .35; } button.refused { outline: 2px solid #ff3b30; }
    #note { position: fixed; left: 8px; right: 8px; bottom: 4px; text-align: center; font-size: 13px; color: #ffb35c; }
  </style>
  <script>
${icons}
  </script>
  <script>
  'use strict';
  // ${title}: made from the Edge Board panel maker. Each button asks the Edge Board (127.0.0.1:${PORT}) to press that
  // panel's own keys; the Edge Board only does it while ${ascii(g.process)} is the window in front.
  var GAME = '${g.id}', NAME = ${js(name)}, BUTTONS = ${js(buttons)};
  function opt(n, d) { try { var v = window[n]; return v === undefined || v === null || v === '' ? d : v; } catch (e) { return d; } }
  function say(t) { var n = document.getElementById('note'); n.textContent = t; clearTimeout(say.t); say.t = setTimeout(function () { n.textContent = ''; }, 2500); }
  function draw() {
    document.documentElement.style.setProperty('--accent', opt('accent', '#ff8a1f')); document.documentElement.style.setProperty('--bg', opt('background', '#000000'));
    var t = document.getElementById('title'); t.textContent = NAME; t.style.display = opt('showTitle', true) ? '' : 'none';
    var grid = document.getElementById('grid'); grid.innerHTML = ''; grid.style.gridTemplateColumns = 'repeat(' + opt('columns', '${g.panel.columns}') + ', 1fr)';
    BUTTONS.forEach(function (b) {
      var el = document.createElement('button'); el.innerHTML = (b.icon ? '<span class="ico" data-ico="' + b.icon + '"></span>' : '') + '<span></span>';
      el.lastChild.textContent = b.label; if (b.color) el.style.setProperty('--c', b.color); if (!b.keys) el.classList.add('nokey');
      el.addEventListener('click', function () {
        if (!b.keys) return say('No key set for ' + b.label);
        fetch('http://127.0.0.1:${PORT}/w/press?game=' + GAME + '&b=' + b.i, { method: 'POST' }).then(function (r) { return r.json(); }).then(function (r) {
          if (!r.ok) { el.classList.add('refused'); setTimeout(function () { el.classList.remove('refused'); }, 900);
            say(r.why === 'game not in front' ? NAME + ' is not the window in front: key not sent' : 'Not sent: ' + (r.why || 'error')); }
        }).catch(function () { say('Edge Board not running'); });
      });
      grid.appendChild(el);
    });
    drawIcons(grid);
  }
  icueEvents = { onICUEInitialized: draw, onDataUpdated: draw };
  draw();
  </script>
</body>
</html>
`);
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, name.replace(/[^\w .-]/g, '').replace(/\s+/g, ' ').trim() + ' game panel.icuewidget');
  // in the background with a time limit, so the board keeps answering taps while Corsair's packer runs
  const out = await new Promise((res, rej) => execFile(process.execPath, [CLI, 'package', dir, '-o', file],
    { cwd: ROOT, env: { ...process.env, ICUEWIDGET_NO_UPDATE_CHECK: '1', NO_COLOR: '1' }, encoding: 'utf8', timeout: 30000, windowsHide: true },
    (e, so, se) => e ? rej(new Error(e.killed ? "Corsair's packer took too long" : (String(se || e.message).trim().split('\n').pop() || 'packer failed'))) : res(so)));
  if (/Warnings/.test(out)) fs.writeFileSync(path.join(dir, 'packer-warnings.txt'), out);
  return file;
}
module.exports = { build };
