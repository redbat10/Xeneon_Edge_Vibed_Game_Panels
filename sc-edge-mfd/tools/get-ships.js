// Download each ship's top view and side profile from FleetYards.net (images are CIG's; FleetYards' fan-content rules apply).
// Saves icons/ships/<id>-top.webp, <id>-side.webp and icons/ships/index.json. Already-downloaded files are skipped, so it can be re-run.
// Usage: node tools/get-ships.js [--only argo_mole,drak_cutlass_black]
'use strict';
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', 'icons', 'ships');
const API = 'https://api.fleetyards.net/v1/models';
const oi = process.argv.indexOf('--only');
const only = (oi > 0 ? process.argv[oi + 1] || '' : (process.argv.find(a => a.startsWith('--only=')) || '').slice(7)).split(',').filter(Boolean);
const wait = ms => new Promise(r => setTimeout(r, ms));
// accept only real WebP/PNG/JPEG images under 2 MB; report whether a WebP has transparency
function check(buf) {
  if (buf.length > 2e6) return 'too big';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  return 'not an image';
}
async function get(url, tries = 3) {
  if (!/^https:\/\/([a-z0-9-]+\.)*fleetyards\.net\//i.test(url)) throw new Error('not a FleetYards address');   // never anywhere else, whatever their list says
  for (let i = 0; ; i++) {
    try { const r = await fetch(url, { headers: { 'user-agent': 'sc-edge-mfd (personal fan tool)' }, signal: AbortSignal.timeout(30000) }); if (!/^https:\/\/([a-z0-9-]+\.)*fleetyards\.net\//i.test(r.url)) throw new Error('sent on to another site'); if (!r.ok) throw new Error('HTTP ' + r.status); return r; }
    catch (e) { if (i + 1 >= tries) throw e; await wait(2000 * (i + 1)); }
  }
}
(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const idxFile = path.join(DIR, 'index.json');
  const index = fs.existsSync(idxFile) ? JSON.parse(fs.readFileSync(idxFile, 'utf8')) : {};
  let models = [], page = 1, pages = 1;
  do { const j = await (await get(`${API}?perPage=240&page=${page}`)).json(); models.push(...j.items); pages = j.meta.pagination.totalPages; page++; } while (page <= pages && page <= 20);
  console.log('ships listed:', models.length);
  let got = 0, skipped = 0, bytes = 0; const bad = [];
  for (const m of models) {
    const id = String(m.scIdentifier || '').toLowerCase();
    if (!/^[a-z0-9_]+$/.test(id)) { bad.push((m.slug || '?') + ' (no game id)'); continue; }
    if (only.length && !only.includes(id)) continue;
    const plain = (x, n) => String(x || '').replace(/[<>"`]/g, '').slice(0, n), entry = { name: plain(m.name, 80), maker: plain(m.manufacturer && m.manufacturer.code, 20), slug: plain(m.slug, 80) };
    for (const [view, key] of [['top', 'topView'], ['side', 'portView']]) {
      const md = m.media && m.media[key], url = md && (md.mediumUrl || md.smallUrl);
      if (!url) continue;
      const file = `${id}-${view}.webp`, full = path.join(DIR, file);
      if (fs.existsSync(full)) { entry[view] = file; skipped++; continue; }
      try {
        const res = await get(url); if (Number(res.headers.get('content-length')) > 2e6) throw new Error('too big'); const buf = Buffer.from(await res.arrayBuffer()), kind = check(buf);
        if (kind !== 'webp') throw new Error(kind);
        fs.writeFileSync(full + '.tmp', buf); fs.renameSync(full + '.tmp', full); entry[view] = file; got++; bytes += buf.length;
      } catch (e) { bad.push(`${id} ${view} (${e.message})`); }
      await wait(150);   // be polite to their server
    }
    if (entry.top || entry.side) index[id] = entry;
  }
  fs.writeFileSync(idxFile, JSON.stringify(index, null, 0));
  console.log(`downloaded ${got} images (${(bytes / 1e6).toFixed(1)} MB), already had ${skipped}, ships in index ${Object.keys(index).length}`);
  if (bad.length) console.log('problems:', bad.length, bad.slice(0, 25).join('; '));
})().catch(e => { console.error('failed:', e.message); process.exit(1); });
