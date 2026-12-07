// Runs one JS expression inside the game panel frame of the live board (CDP 29451), in the panel's own JS context.
//   node tests\panel-eval.js "page"
const expr = process.argv[2];
(async () => {
  const list = await (await fetch('http://127.0.0.1:29451/json')).json();
  const pg = list.find(t => t.type === 'page' && t.url.includes('29450'));
  const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let ctx = null, id = 0; const wait = {};
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.method === 'Runtime.executionContextCreated') { const c = m.params.context; if (/:29430$/.test(c.origin) && c.auxData && c.auxData.isDefault) ctx = c.id; }
    if (m.id && wait[m.id]) wait[m.id](m); };
  const call = (method, params) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  await call('Runtime.enable', {}); await new Promise(r => setTimeout(r, 300));
  if (!ctx) { console.log('no game panel frame'); ws.close(); return; }
  const m = await call('Runtime.evaluate', { expression: expr, contextId: ctx, returnByValue: true, includeCommandLineAPI: true });
  console.log(JSON.stringify(m.result.exceptionDetails ? m.result.exceptionDetails.exception.description : m.result.result.value)); ws.close();
})();
