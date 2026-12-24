// The key helper dies with keys down: the next one lets go of them, also when that one dies too. Uses F13-like harmless keys only:
// Left Ctrl for a moment, nothing else.  Takes the keyboard's Ctrl for about 15 s, so it's not in run-all.sh.  node tests/helper-crash-test.js
const { KeySender, parseCombo } = require('../keys.js'), { execFileSync } = require('child_process'), wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const ctrl = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', "Add-Type -Namespace W -Name K -MemberDefinition '[DllImport(\"user32.dll\")] public static extern short GetAsyncKeyState(int k);'; ([W.K]::GetAsyncKeyState(0xA2) -band 0x8000) -ne 0"]).toString().trim() === 'True';
const log = () => { }, up = async s => { for (let i = 0; i < 200 && !s.ready; i++) await wait(100); return s.ready; }, combo = parseCombo('lctrl'), wheel = parseCombo('lctrl+mwheel_up');
(async () => {
  const a = new KeySender(log); ok(await up(a), 'the helper starts');
  a.target = 'nosuchgame'; a.down(combo); await wait(300); ok(!ctrl(), 'the game is not in front: the key does not go down'); a.up(combo); a.target = '';
  a.wheel(wheel); await wait(500); ok(!ctrl() && !a.held.size, 'Ctrl + wheel: Ctrl is let go again');
  a.down(combo); await wait(300); ok(ctrl(), 'Ctrl is down'); a.ps.kill(); await wait(500); ok(a.dead && a.held.size === 1, 'the helper died, the key is remembered');
  const b = new KeySender(log); b.takeOver(a); b.ps.kill(); await wait(500); ok(b.held.size === 1, 'the next one died before it could let go: still remembered');
  const c = new KeySender(log); c.takeOver(b); await up(c); await wait(600); ok(!ctrl(), 'the one after that let go of Ctrl'); ok(!c.held.size, 'and the list is empty');
  c.stop(); await wait(900); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
