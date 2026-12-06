// Screenshot a test page in a separate background tab of the panel's Chrome (never touches the panel tab).
// Usage: node tests/cdp-shot.js <url> <outPrefix> <step1Js>|<step2Js>...   (each step: run JS, wait, screenshot)
'use strict';
const fs = require('fs');
const [url, out, steps = ''] = process.argv.slice(2);
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const t = await (await fetch('http://127.0.0.1:29431/json/new?' + encodeURIComponent('about:blank'), { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = e => { const m = JSON.parse(e.data); if (pend[m.id]) { pend[m.id](m); delete pend[m.id]; } };
  const send = (method, params = {}) => new Promise(r => { pend[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  const errs = [];
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); });
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: +(process.env.SHOT_W || 1600), height: +(process.env.SHOT_H || 720), deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await wait(4000);
  const list = steps ? steps.split('|') : [''];
  for (let i = 0; i < list.length; i++) {
    if (list[i]) { const r = await send('Runtime.evaluate', { expression: list[i], returnByValue: true, awaitPromise: true }); console.log(`step ${i}:`, JSON.stringify(r.result?.result?.value)); }
    await wait(1500);
    const s = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`${out}-${i}.png`, Buffer.from(s.result.data, 'base64'));
  }
  console.log('errors:', errs.length ? errs.join(' || ') : 'none');
  ws.close(); await fetch('http://127.0.0.1:29431/json/close/' + t.id);
})().catch(e => { console.error(e); process.exit(1); });
