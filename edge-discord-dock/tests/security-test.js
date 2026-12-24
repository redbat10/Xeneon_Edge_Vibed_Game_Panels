// What a website may not do to the dock helper, and the installer/uninstaller leaving other files alone. Never moves Discord:
// only an unknown address and /status are used.  node tests/security-test.js [folder with dock.ps1]
const { spawn, spawnSync } = require('child_process'), net = require('net'), fs = require('fs'), os = require('os'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms));
const SRC = path.resolve(process.argv[2] || path.join(__dirname, '..')), P = 29532; let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const raw = parts => new Promise(async r => { let o = ''; const s = net.connect(P, '127.0.0.1'); s.on('data', d => o += d); s.on('close', () => r((/^HTTP\/1\.1 (\d+)/.exec(o) || [])[1] || 'closed')); s.on('error', () => r('closed'));
  for (const p of parts) { s.write(p); await wait(120); } });
const H = `Host: 127.0.0.1:${P}\r\n`, SITE = 'Origin: https://evil.example\r\nSec-CH-UA: "Google Chrome";v="140"\r\nUser-Agent: Mozilla/5.0 Chrome/140\r\n';
const ps = (...a) => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ...a], { encoding: 'utf8', timeout: 90000 });
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-')); fs.copyFileSync(path.join(SRC, 'dock.ps1'), path.join(dir, 'dock.ps1'));
  const s = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir, 'dock.ps1'), '-Port', P], { stdio: 'ignore' });
  try {
    let up = 'closed'; for (let i = 0; i < 60 && up === 'closed'; i++) { await wait(500); up = await raw([`GET /status HTTP/1.1\r\n${H}\r\n`]); }
    ok(up === '200', 'a widget can ask for the status'); ok(await raw([`POST /nope HTTP/1.1\r\n${H}Origin: null\r\nContent-Length: 0\r\n\r\n`]) === '404', 'a widget tap gets through (unknown address here, so nothing moves)');
    ok(await raw([`GET /status HTTP/1.1\r\n`, `${H}`, `\r\n`]) === '200', 'headers that arrive in pieces are fine');
    ok(await raw([`POST /nope HTTP/1.1\r\n${H}${SITE}\r\n`]) === '403', 'a website is refused');
    ok(['403', 'closed'].includes(await raw([`POST /nope HTTP/1.1\r\n${H}${SITE}Content-Length: 40\r\n\r\n\r\nOrigin:\r\nSec-CH-UA:\r\nUser-Agent:\r\n`])), 'a website hiding fake headers in the message is refused');
    ok(['403', 'closed'].includes(await raw([`POST /nope?x=${'a'.repeat(8100)} HTTP/1.1\r\n${H}${SITE}\r\n`])), 'a website pushing its headers past the end is refused');
    ok(await raw([`POST /nope HTTP/1.1\r\n${H}Origin: https://evil.example\r\nOrigin: null\r\n\r\n`]) === 'closed', 'the same header twice is refused');
    ok(['403', 'closed'].includes(await raw([`GET /status HTTP/1.1\r\nHost: 127.0.0.1:x.evil.example\r\n\r\n`])), 'an odd host name is refused');
  } catch (e) { ok(false, 'crashed ' + e.message); }
  spawnSync('taskkill', ['/PID', s.pid, '/F', '/T']);
  // installer into a folder that already has your files: must stop before anything else happens
  const inst = fs.readFileSync(path.join(SRC, 'install.ps1'), 'utf8'), a = inst.indexOf('$same = '), b = inst.indexOf('if ($same) {'), full = path.join(dir, 'mine'); fs.mkdirSync(full); fs.writeFileSync(path.join(full, 'holiday.jpg'), 'x');
  const part = d => { const f = path.join(dir, 'part.ps1'); fs.writeFileSync(f, `$Auto=$true; $src='${SRC}'; $InstallDir='${d}'\n${inst.slice(a, b)}\n'WOULD INSTALL'`); return ps(f).stdout; };
  ok(!/WOULD INSTALL/.test(part(full)), 'a folder with your own files in it is not used'); fs.mkdirSync(path.join(dir, 'empty')); ok(/WOULD INSTALL/.test(part(path.join(dir, 'empty'))), 'an empty folder is fine');
  fs.writeFileSync(path.join(full, 'installed-by-installer.txt'), ''); ok(/WOULD INSTALL/.test(part(full)), 'updating an earlier install is fine');
  // the uninstaller's clean-up command really deletes its folder (a copy in temp)
  const un = fs.readFileSync(path.join(SRC, 'uninstall.ps1'), 'utf8'), i = un.indexOf('  $sys = '), j = un.indexOf('\n', un.indexOf('Start-Process', i)), gone = path.join(dir, 'gone'); fs.mkdirSync(gone); fs.writeFileSync(path.join(gone, 'a.txt'), 'x');
  const f = path.join(dir, 'un.ps1'); fs.writeFileSync(f, `$target='${gone}'\n${un.slice(i, j)}`); ps(f); for (let k = 0; k < 30 && fs.existsSync(gone); k++) await wait(500); ok(i > 0 && !fs.existsSync(gone), 'the uninstaller still removes its own folder');
  await wait(500); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { } console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
