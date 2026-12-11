const fs=require('fs');const steps=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));(async()=>{const list=await (await fetch('http://127.0.0.1:29461/json')).json();const pg=list.find(t=>t.type==='page'&&t.url.includes('29440'));
const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w={};ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&w[m.id])w[m.id](m)};
const call=(method,params)=>new Promise(r=>{w[++id]=r;ws.send(JSON.stringify({id,method,params}))});
await call('Emulation.setDeviceMetricsOverride',{width:2560,height:720,deviceScaleFactor:1,mobile:false});
for(const [k,v] of steps){ if(k==='eval'){const m=await call('Runtime.evaluate',{expression:v,awaitPromise:true,returnByValue:true});const r=m.result.exceptionDetails?('ERR '+m.result.exceptionDetails.exception.description):m.result.result.value;if(r!==undefined)console.log(String(r).slice(0,400));}
 else if(k==='wait') await new Promise(r=>setTimeout(r,v)); else if(k==='shot'){const m=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(v,Buffer.from(m.result.data,'base64'));console.log('shot',v);} }
ws.close()})();