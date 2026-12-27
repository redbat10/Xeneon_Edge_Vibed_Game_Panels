// The corner reader on real screenshots: each is read with letter shapes that were learned WITHOUT it.  node tests/eye-test.js
const fs = require('fs'), path = require('path'), { read, prep } = require('../eye'); let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const num = s => s.split('Pos: ')[1].split(' ').map(x => parseFloat(x) * (x.endsWith('km') ? 1000 : 1)), D = path.join(__dirname, 'eye');
let ms = 0, n = 0, seen;
for (const f of fs.readdirSync(D)) {
  const j = JSON.parse(fs.readFileSync(path.join(D, f))), pic = { w: j.w, h: j.h, pix: Buffer.from(j.pix, 'base64') }; seen = pic;
  const t = Date.now(), r = read(pic, prep(j.font)); ms += Date.now() - t; n++; const cam = /CamDir:\s*(-?\d+)\s+(-?\d+)\s+(-?\d+)/.exec(j.cam).slice(1).map(Number);
  ok(r && String(r.root) === String(num(j.root)) && String(r.rows[r.rows.length - 1]) === String(num(j.loc)) && String(r.cam) === String(cam), f + (r ? ` ${r.root} · view ${r.cam}` : ' not read'));
}
console.log('     ' + (ms / n).toFixed(0) + ' ms each');
const noise = (a, seed = 1) => { const p = Buffer.from(seen.pix); let s = seed; for (let i = 0; i < p.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; p[i] = Math.max(0, Math.min(255, p[i] + (s % (2 * a + 1)) - a)); } return { ...seen, pix: p }; };
const good = read(seen); let wrong = 0, none = 0; for (let i = 1; i <= 40; i++) { const r = read(noise(20 + i * 3, i)); if (!r) none++; else if (String(r.root) !== String(good.root)) wrong++; }
ok(!wrong, `a noisy picture is refused, never read wrong (40 tries, ${none} refused)`);
ok(!read({ ...seen, pix: Buffer.alloc(seen.pix.length, 90) }), 'no text there: nothing is read');
{ const p = Buffer.from(seen.pix); for (let y = 6 + 13 * 6; y < 6 + 13 * 7; y++) for (let x = 200; x < 260; x++) p[y * seen.w + x] = 128; ok(!read({ ...seen, pix: p }), 'something in front of a number: refused'); }
{ // facing past -99: the line is one character longer, so FOV sits where its letters were never learned
  const F = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'eye-font.json'))).g, t = 'CamDir: -173   1   96 FOV: 83 Focal: 3.00 FStop: 64.0', p = Buffer.from(seen.pix), known = new Set(Object.keys(F));
  for (let y = 17; y < 31; y++) for (let x = 0; x < seen.w; x++) p[y * seen.w + x] = 60; let miss = 0;
  [...t].reverse().forEach((ch, k) => { const x = seen.w - 13 - 7.5 * k - (t.length % 2) * .5, xi = Math.floor(x); let a = F[ch + (x === xi ? 0 : 1)]; if (!a) { miss++; a = F[ch + (x === xi ? 1 : 0)]; } if (a) for (let i = 0; i < 80; i++) p[(19 + (i >> 3)) * seen.w + xi + (i & 7)] = Math.min(255, a[i * 2] + a[i * 2 + 1] * .6); });
  const r = read({ ...seen, pix: p }); ok(r && String(r.cam) === '-173,1,96', `facing past -99: view ${r && r.cam} (${miss} letters never seen there)`); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
