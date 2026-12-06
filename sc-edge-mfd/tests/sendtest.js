// Direct KeySender test against a Notepad scratch tab (no bridge). Prints SendInput stats + what Notepad received.
const { execFileSync, spawnSync } = require('child_process');
const path = require('path');
const k = require('../keys');
const log = (...a) => console.log(...a);
(async () => {
  const s = new k.KeySender(log);
  for (let i = 0; i < 50 && !s.ready; i++) await new Promise(r => setTimeout(r, 100));
  const ps = f => spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, f)], { encoding: 'utf8' }); const ps2 = f => { const r = ps(f); return (r.stdout || '').trim() + (r.stderr ? '\nSTDERR: ' + r.stderr.trim().slice(0, 600) : ''); };
  console.log(ps2('front-scratch.ps1'));
  const fg = await s.foreground(); console.log('foreground process:', fg);
  if (!/notepad/i.test(fg)) { console.log('ABORT: notepad not in front'); s.stop(); return; }
  for (const key of ['h', 'i', 'space', 'lshift+o', 'k']) { await s.tap(k.parseCombo(key), 60); await new Promise(r => setTimeout(r, 80)); }
  // save the scratch tab (Ctrl+S) and read the file from disk as proof
  if (!/keytarget/i.test(require('child_process').spawnSync('powershell',['-NoProfile','-Command',"(Get-Process Notepad | ? MainWindowHandle -ne 0 | select -First 1).MainWindowTitle"],{encoding:'utf8'}).stdout)) { console.log('ABORT before save: front tab is not keytarget'); s.stop(); return; }
  await s.tap(k.parseCombo('lctrl+s'), 60); await new Promise(r => setTimeout(r, 1200));
  console.log('SAVED FILE CONTENT: [' + require('fs').readFileSync(path.join(__dirname, 'keytarget.txt'), 'utf8') + ']');
  s.send('S');
  await new Promise(r => setTimeout(r, 800));
  console.log(ps2('read-scratch.ps1'));
  s.stop();
})();
