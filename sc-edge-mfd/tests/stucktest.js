// KeySender test against a Notepad scratch tab: types text, then deliberately holds Ctrl and stops the sender,
// and checks that Ctrl was released (no stuck keys).
const { spawnSync } = require('child_process');
const path = require('path');
const k = require('../keys');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ps = f => { const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, f)], { encoding: 'utf8' }); return ((r.stdout || '') + (r.stderr ? '\nSTDERR ' + r.stderr.slice(0, 400) : '')).trim(); };
(async () => {
  const s = new k.KeySender(() => { });
  for (let i = 0; i < 50 && !s.ready; i++) await sleep(100);
  console.log(ps('front-scratch.ps1'));
  const fg = await s.foreground(); console.log('foreground process:', fg);
  if (!/notepad/i.test(fg)) { console.log('ABORT'); s.stop(); return; }
  for (const key of ['space', 'lshift+m', 'f', 'd']) { await s.tap(k.parseCombo(key), 60); await sleep(60); }
  s.down(k.parseCombo('lctrl')); await sleep(200);           // leave Ctrl held on purpose
  s.stop();                                                   // must release it
  await new Promise(r => s.ps.on('exit', r));
  console.log('sender exited; modifier check:');
  console.log(ps('release-mods.ps1').split('\n').filter(l => /Ctrl/.test(l)).join('\n'));
})();
