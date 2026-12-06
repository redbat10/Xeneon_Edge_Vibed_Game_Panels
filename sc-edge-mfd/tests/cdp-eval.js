const expr = process.argv[2];
(async () => {
  const list = await (await fetch('http://127.0.0.1:29431/json')).json();
  const pg = list.find(t => t.type === 'page' && t.url.includes('29430'));
  const ws = new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) { console.log(JSON.stringify(m.result.result.value)); ws.close(); } };
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }));
})();
