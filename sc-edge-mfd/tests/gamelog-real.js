// Reads the real Star Citizen logs (read-only) into a throwaway memory file and prints what the pages would show.
// node tests/gamelog-real.js <LIVE folder> <scratch file>
const gl = require('../gamelog'); const fs = require('fs'), path = require('path');
const dir = process.argv[2], file = process.argv[3]; try { fs.unlinkSync(file); } catch { }
const t0 = Date.now();
gl.start({ liveDir: dir, file, log: (...a) => console.log(...a) });
const iv = setInterval(() => {
  const s = gl.summary(); if (s.backfill.running) return;
  clearInterval(iv);
  gl.feed(fs.readFileSync(path.join(dir, 'Game.log'), 'utf8'));
  const x = gl.summary(g => ({ '98aa6a70-80e7-41d7-9128-9692053d57a2': 'Construction Materials' })[g]);
  const M = gl._state();
  console.log('secs', Math.round((Date.now() - t0) / 1000), 'sessions', Object.keys(M.sessions).length, 'contracts', Object.keys(M.contracts).length, 'ended', Object.values(M.contracts).filter(c => c.end).length);
  console.log('here', JSON.stringify(x.here), 'zone', JSON.stringify(x.zone), 'locNames', JSON.stringify(M.locNames));
  console.log('open contracts', x.contracts.length); for (const c of x.contracts) console.log('  ', c.title, c.obj.map(o => o.kind + ':' + o.text + (o.done ? ' ✓' : '')).join(' | '));
  console.log('stops', JSON.stringify(x.stops).slice(0, 600));
  console.log('session', JSON.stringify(x.session));
  const kinds = {}; for (const e of M.events) kinds[e.k] = (kinds[e.k] || 0) + 1; console.log('events', JSON.stringify(kinds), 'trades', M.trades.length, 'failed', M.trades.filter(t => t.failed).length, 'moves', M.moves.length, 'blueprints', x.blueprints);
  console.log('haul contracts ever:'); for (const c of Object.values(M.contracts).filter(c => Object.values(c.obj).some(o => o.kind === 'drop')).slice(-4)) console.log('  ', c.title, c.end, Object.values(c.obj).map(o => o.what + ' ' + o.scu + ' -> ' + o.at + (o.done ? ' ✓' : '')).join(' | '));
  console.log('trades', JSON.stringify(x.trades.slice(0, 3)));
  console.log('refinery', JSON.stringify(x.refinery.slice(0, 3)));
  gl.flush(); process.exit(0);
}, 500);
