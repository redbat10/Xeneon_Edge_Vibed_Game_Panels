// Sends a few JSON commands to helper.ps1 and prints the answers (read-only ones by default).
//   node tests\helper-cmds.js                -> screens, exepath, screen read, a press for a game that isn't in front
//   node tests\helper-cmds.js '<json>' ...   -> your own commands
const { spawn } = require('child_process'), path = require('path');
const cmds = process.argv.length > 2 ? process.argv.slice(2).map(s => JSON.parse(s)) : [
  { cmd: 'screens' }, { cmd: 'exepath', exe: 'explorer.exe' }, { cmd: 'screen' },
  { cmd: 'press', game: 'NoSuchGame.exe', mods: [0x1D], key: 0x3B, ms: 100 }];
const h = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'helper.ps1')]);
let buf = '', i = 0;
h.stderr.on('data', d => process.stderr.write(d));
h.stdout.on('data', d => {
  buf += d; let n;
  while ((n = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, n).trim(); buf = buf.slice(n + 1);
    if (line === '{"ready":true}') { h.stdin.write(JSON.stringify(cmds[0]) + '\n'); continue; }
    if (!line) continue;
    console.log(cmds[i].cmd + ' -> ' + line);
    if (++i < cmds.length) h.stdin.write(JSON.stringify(cmds[i]) + '\n'); else h.stdin.end();
  }
});
