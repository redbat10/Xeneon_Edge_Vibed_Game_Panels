// MY POSITION's paste, for real, into a scratch window of its own. Uses the clipboard and takes the keyboard for 10 s, so it's
// not part of run-all.sh.  node tests/paste-test.js
const { KeySender } = require('../keys.js'), { spawn, execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paste-')), out = path.join(dir, 'text.txt'), ps1 = path.join(dir, 'win.ps1'), wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
fs.writeFileSync(ps1, `Add-Type -AssemblyName System.Windows.Forms
$f = New-Object Windows.Forms.Form; $f.Text = 'paste test'; $f.Width = 500; $f.Height = 160; $f.TopMost = $true
$t = New-Object Windows.Forms.TextBox; $t.Dock = 'Fill'; $t.Multiline = $true; $f.Controls.Add($t)
$tm = New-Object Windows.Forms.Timer; $tm.Interval = 9000; $tm.Add_Tick({ [IO.File]::WriteAllText($env:OUTF, $t.Text); $f.Close() }); $tm.Start()
$f.Add_Shown({ $f.Activate(); [void]$t.Focus() }); [void]$f.ShowDialog()`);
const copy = t => execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Set-Clipboard -Value $env:CT'], { env: { ...process.env, CT: t } });
(async () => {
  const s = new KeySender((...a) => { const t = a.join(' '); if (!/CLIXML|Preparing/.test(t)) console.log('     ' + t.slice(0, 300)); }), got = []; s.onLocation = p => got.push(p);
  for (let i = 0; i < 200 && !s.ready; i++) await wait(100); ok(s.ready, 'the helper compiles and starts');
  ok(await s.paste('NoSuchGame', '/showlocation') === false, 'the game is not in front: nothing is pasted');
  spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1], { env: { ...process.env, OUTF: out }, stdio: 'ignore' }); await wait(3000);
  const f = await s.foreground();
  if (!/^powershell$/i.test(f)) console.log('skipped: the test window did not get the keyboard (' + f + ' has it)');
  else {
    ok(await s.paste('powershell', '/showlocation'), 'pasted into the window in front');
    s.send('C NoSuchGame'); await wait(300);   // starts watching
    copy('Coordinates: x:-9641618500.000000 y:-11490709200.000000 z:-94000.000000'); await wait(200); s.send('C NoSuchGame'); await wait(400); ok(!got.length, 'a location line from another program is not used');
    await wait(7000); ok(fs.existsSync(out) && fs.readFileSync(out, 'utf8') === '/showlocation', 'exactly the command arrived');
  }
  s.stop(); await wait(900); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { } console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
