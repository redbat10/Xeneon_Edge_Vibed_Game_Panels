// Ask a port for the game's telemetry stream; print gRPC headers and the first frame (read-only).
const http2 = require('http2'), pb = require('../pb'), fs = require('fs'), path = require('path');
const port = process.argv[2];
const dir = path.join(__dirname, '..', 'cache');
const schema = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find(f => f.startsWith('schema-PTU-')))));
const c = http2.connect('http://127.0.0.1:' + port);
c.on('error', e => { console.log('connect error', e.code || e.message); process.exit(0); });
const req = c.request({ ':method': 'POST', ':path': '/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream', 'content-type': 'application/grpc', te: 'trailers' });
req.on('response', h => console.log('headers', JSON.stringify(h)));
req.on('trailers', h => console.log('trailers', JSON.stringify(h)));
let buf = Buffer.alloc(0), n = 0;
req.on('data', d => { buf = Buffer.concat([buf, d]); while (buf.length >= 5 && buf.length >= 5 + buf.readUInt32BE(1)) { const len = buf.readUInt32BE(1); const msg = pb.decodeMessage(schema, '.sc.game.telemetry.v1.TelemetryStreamResponse', buf.subarray(5, 5 + len)); buf = buf.subarray(5 + len);
  if (n++ < 1) { const s = JSON.stringify(msg); console.log('frame sections:', Object.keys(msg).join(','), '\n', s.replace(/"uec_balance":\d+/, '"uec_balance":"hidden"').slice(0, 1500)); } } });
req.on('end', () => { console.log('stream ended, frames', n); process.exit(0); });
req.on('error', e => { console.log('request error', e.code || e.message); process.exit(0); });
req.end(Buffer.from([0, 0, 0, 0, 0]));
setTimeout(() => { console.log('frames in 3 s:', n); process.exit(0); }, 3000);
