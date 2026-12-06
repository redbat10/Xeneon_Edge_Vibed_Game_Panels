// Quick check of helper.ps1: sound state + game icon extraction. Run: node tests/helper-test.js
const { spawn } = require('child_process');
const path = require('path');
const root = path.join(__dirname, '..');
const p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'helper.ps1')]);
p.stdout.on('data', d => process.stdout.write(d));
p.stderr.on('data', d => process.stdout.write('ERR ' + d));
const cmds = [{ cmd: 'get' }];
for (const exe of ['D:\\RSI\\StarCitizen\\LIVE\\Bin64\\StarCitizen.exe', 'C:\\Program Files\\Roberts Space Industries\\RSI Launcher\\RSI Launcher.exe'])
  cmds.push({ cmd: 'icon', exe, png: path.join(root, 'cache', 'test-' + path.basename(exe, '.exe').replace(/\W/g, '') + '.png') });
for (const c of cmds) p.stdin.write(JSON.stringify(c) + '\n');
p.stdin.end();
