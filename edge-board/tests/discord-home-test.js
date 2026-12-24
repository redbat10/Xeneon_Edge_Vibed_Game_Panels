// "Send Discord home" can be asked any number of times and never docks it. Spare port, touches no window.  node tests/discord-home-test.js
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms));
const P = 29560, U = `http://127.0.0.1:${P}`; let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const url = '/api/act';
  const s = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--port', P, '--cdp-port', P + 1, '--pack-port', P + 2], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { await wait(250); try { await fetch(U + '/'); break; } catch { } }
    const act = async (a, h = { 'x-eb': '1' }) => { const r = await fetch(U + url, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ act: a, arg: null }) }); return { code: r.status, j: await r.json().catch(() => ({})) }; };
    for (let i = 1; i <= 3; i++) { const r = await act('discord_home'); ok(r.j.ok && r.j.docked === false, 'asked ' + i + ' time(s): Discord is home ' + JSON.stringify(r)); }
    ok((await act('discord_home', {})).code === 403, 'without the board header it is refused');
  } catch (e) { ok(false, 'crashed: ' + e.message); }
  s.kill(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
