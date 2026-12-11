const fs=require('fs');(async()=>{const list=await (await fetch('http://127.0.0.1:29461/json')).json();const pg=list.find(t=>t.type==='page'&&t.url.includes('29440'));
const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w={};ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&w[m.id])w[m.id](m)};
const call=(method,params)=>new Promise(r=>{w[++id]=r;ws.send(JSON.stringify({id,method,params}))});
await call('Emulation.setDeviceMetricsOverride',{width:1600,height:720,deviceScaleFactor:1,mobile:false});
await call('Runtime.evaluate',{expression:"location.reload()"});await new Promise(r=>setTimeout(r,6000));
await call('Runtime.evaluate',{expression:"page='stash';stashView='bp';renderPage();setTimeout(()=>openForm('craft','Antium Arms'),800);1"});await new Promise(r=>setTimeout(r,2500));
const m=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.argv[2],Buffer.from(m.result.data,'base64'));ws.close();console.log('ok')})();