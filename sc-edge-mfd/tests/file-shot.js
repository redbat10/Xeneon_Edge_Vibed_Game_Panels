// Screenshot a local HTML file in a background tab of the panel's Chrome. Usage: node tests/file-shot.js <file.html> <out.png> [w] [h]
const fs=require('fs');const [f,out,w=1600,h=900]=process.argv.slice(2);
(async()=>{const t=await(await fetch('http://127.0.0.1:29431/json/new?about:blank',{method:'PUT'})).json();const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
let id=0;const pend={};ws.onmessage=e=>{const m=JSON.parse(e.data);if(pend[m.id]){pend[m.id](m);delete pend[m.id]}};const send=(method,params={})=>new Promise(r=>{pend[++id]=r;ws.send(JSON.stringify({id,method,params}))});
await send('Emulation.setDeviceMetricsOverride',{width:+w,height:+h,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:'file:///'+f.split(String.fromCharCode(92)).join('/')});await new Promise(r=>setTimeout(r,1500));
const s=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(out,Buffer.from(s.result.data,'base64'));ws.close();await fetch('http://127.0.0.1:29431/json/close/'+t.id);console.log('ok')})();
