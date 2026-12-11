
const expr = process.argv[2], wait_s = +process.argv[3] || 150;
(async () => {
  const list = await (await fetch('http://127.0.0.1:29461/json')).json();
  const pg = list.find(t => t.type === 'page' && t.url.includes('29440'));
  const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const w = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && w[m.id]) w[m.id](m); };
  const call = (method, params) => new Promise(r => { w[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  const m = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: wait_s * 1000 });
  console.log(JSON.stringify(m.result.exceptionDetails ? m.result.exceptionDetails.exception.description : m.result.result.value)); ws.close();
})();
