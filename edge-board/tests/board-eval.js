// Runs one JS expression in the live board page (its Chrome on DevTools port 29451) and prints the result.
//   node tests\board-eval.js "goto('games')"
const expr = process.argv[2];
(async () => {
  const pages = await (await fetch('http://127.0.0.1:29451/json')).json();
  const pg = pages.find(p => p.type === 'page' && p.url.startsWith('http://127.0.0.1:29450/') && !p.url.includes('/settings') && !p.url.includes('/games'));
  if (!pg) { console.log('board page not found'); process.exit(1); }
  const ws = new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } }));
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id === 1) { console.log(JSON.stringify(d.result.result.value ?? d.result.exceptionDetails ?? d.result.result)); ws.close(); } };
})();
