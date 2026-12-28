// GUIDE's position reader: reads the numbers the game itself writes in the top right corner after r_DisplayInfo 2.
// Off until you switch it on. Only that corner, only while you follow a pin (or drop one) and the game is in front; the picture stays in
// memory, is read once and forgotten. The text is a fixed pixel font, so letters are compared with known shapes, not guessed.
// GPL-3.0-or-later, see LICENSE.
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const PITCH = 7.5, LINE = 13, TOP = 6, RIGHT = 13, IDX = [...Array(80).keys()];
let FONT = null;
function font() { if (!FONT) FONT = prep(JSON.parse(fs.readFileSync(path.join(__dirname, 'eye-font.json'), 'utf8')).g); return FONT; }
function prep(g) {   // { 0: [[char, white[], through[], sum]], 1: ... }  the text sits on whole or half pixels
  const out = [[], []];
  for (const [k, a] of Object.entries(g)) { const c0 = IDX.map(i => a[i * 2]), c1 = IDX.map(i => a[i * 2 + 1] / 100); out[+k.slice(-1)].push([k.slice(0, -1), c0, c1, c1.reduce((s, v) => s + v * v, 1e-6)]); }
  return out;
}
const NUM = new Set('0123456789.-km :'), CAM = new Set('CamDir: 0123456789-.FOVoclStp');
// one line from its right end. stop(text): enough read. Returns { text, bad } or null when a letter fits nothing well
// loose: an unsure letter becomes '?' and reading goes on (for words we don't need); such a line only counts when stop() was reached
function line(p, w, h, row, F, only, max, stop, loose) {
  let best = null;
  for (const odd of [0, 1]) {
    let text = '', sum = 0, ok = true, end = false;
    for (let k = 0; k < max; k++) {
      const x = w - RIGHT - PITCH * k - odd * .5, xi = Math.floor(x), y0 = TOP + LINE * row; if (xi < 0 || y0 + 10 > h) { ok = false; break; }
      let e1 = 1e9, e2 = 1e9, c = '';
      for (const [ch, c0, c1, s] of F[x === xi ? 0 : 1]) {
        if (!only.has(ch)) continue;
        let b = 0; for (const i of IDX) if (c1[i]) b += c1[i] * (p[(y0 + (i >> 3)) * w + xi + (i & 7)] - c0[i]); b = Math.max(0, Math.min(255, b / s));   // the background behind this letter
        let e = 0; for (const i of IDX) { const d = p[(y0 + (i >> 3)) * w + xi + (i & 7)] - c0[i] - c1[i] * b; e += d * d; } e /= 80;
        if (e < e1) { e2 = e1; e1 = e; c = ch; } else if (e < e2) e2 = e;
      }
      if (e1 > 4500 || c !== ' ' && e2 - e1 < 400) { if (!loose) { ok = false; break; } c = '?'; }   // nothing fits, or two letters fit equally well: don't guess
      text = c + text; sum += e1; if (stop(text)) { end = true; break; }
    }
    if (ok && (end || !loose) && (!best || sum / text.length < best.bad)) best = { text, bad: sum / text.length };
  }
  return best;
}
const N = '(-?\\d+\\.\\d{2,4})(k?m)', POS = new RegExp('^: +' + N + ' ' + N + ' ' + N + '$');
// picture -> { cam: [x, y, z] degrees or null, rows: [[x, y, z] metres...] innermost first, root } or null
function read(pic, F = font()) {
  const { pix: p, w, h } = pic, rows = [];
  for (let r = 2; r < 11; r++) {
    const l = line(p, w, h, r, F, NUM, 56, t => t[0] === ':'), m = l && POS.exec(l.text);
    if (!m) { if (rows.length) break; continue; }
    rows.push([1, 3, 5].map(i => Number(m[i]) * (m[i + 1] === 'km' ? 1000 : 1)));   // every number has its own unit
  }
  // the last two lines (SolarSystem and Root) say the same: if they don't, something was misread
  const a = rows[rows.length - 1], b = rows[rows.length - 2]; if (!b || a.some((v, i) => v !== b[i])) return null;
  const c = line(p, w, h, 1, F, CAM, 60, t => t.startsWith('CamDir:'), true), m = c && /^CamDir: *(-?\d+) +(-?\d+) +(-?\d+) [^ ]{4} /.exec(c.text), cam = m && [1, 2, 3].map(i => Number(m[i]));
  return { cam: cam && cam.every(v => Math.abs(v) <= 180) ? cam : null, rows: rows.slice(0, -2), root: a };
}

// ---- the picture: a small helper program, running only while it is needed
const WIN = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
class Eye {
  constructor(log) { this.log = log; this.ps = null; this.wait = null; this.why = ''; this.fails = 0; this.startAt = 0; }
  start() {
    if (this.ps) return true; if (this.fails && Date.now() - this.startAt < Math.min(300000, 5000 * 2 ** this.fails)) return false;   // keeps dying (antivirus): wait longer each time
    this.startAt = Date.now(); this.ready = false; let buf = ''; const ps = this.ps = spawn(WIN, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'eye.ps1')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    ps.stdout.on('data', d => { buf += d; if (buf.length > 2e6) buf = ''; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (this.ps === ps) this.answer(l); } });   // an old helper's late answer counts for nothing
    const gone = () => { if (this.ps === ps) { this.ps = null; this.fails++; this.answer('NO helper'); } }; ps.on('exit', gone); ps.on('error', e => { this.log('corner reader:', e.message); gone(); }); ps.stdin.on('error', () => { });
    return true;
  }
  answer(l) {
    if (l === 'READY') { this.ready = true; return; } const w = this.wait; if (!w) return; this.wait = null; const m = /^PIX (\d+) (\d+) (\S+)$/.exec(l);
    if (!m) { this.why = l.slice(3) || 'helper'; return w(null); }
    this.fails = 0; const pix = Buffer.from(m[3], 'base64'), pw = +m[1], h = +m[2]; if (pix.length !== pw * h) { this.why = 'helper'; return w(null); }
    let r = null; try { r = read({ pix, w: pw, h }); } catch (e) { this.log('corner reader:', e.message); } this.why = r ? '' : 'unreadable'; w(r);
  }
  // null = not read; this.why says why: 'front' (the game isn't in front), 'unreadable' (no text there), 'helper'
  look() {
    clearTimeout(this.idle); this.idle = setTimeout(() => this.stop(), 60000); this.idle.unref();
    if (this.wait) return Promise.resolve(null); if (!this.start()) { this.why = 'helper'; return Promise.resolve(null); }
    return new Promise(done => { const t = setTimeout(() => { if (this.wait) { if (!this.ready) this.fails++; this.stop(); this.why = 'helper'; } }, this.ready ? 8000 : 25000); this.wait = r => { clearTimeout(t); done(r); }; try { this.ps.stdin.write('G\n'); } catch { } });
  }
  stop() { clearTimeout(this.idle); const p = this.ps; this.ps = null; if (p) { try { p.stdin.end(); } catch { } setTimeout(() => { try { p.kill(); } catch { } }, 1500).unref(); } this.answer('NO stopped'); }
}
module.exports = { read, prep, Eye };
