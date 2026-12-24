// Downloads JSON with a size limit, so a broken or swapped file can't fill the PC's memory.  GPL-3.0-or-later, see LICENSE.
'use strict';
async function getJson(url, { max = 20e6, ms = 20000 } = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': 'sc-edge-mfd', Accept: 'application/json' }, signal: AbortSignal.timeout(ms) }), what = url.split('?')[0].split('/').pop();
  if (!r.ok) throw new Error(what + ': HTTP ' + r.status);
  const parts = []; let n = 0;
  for await (const c of r.body) { n += c.length; if (n > max) throw new Error(what + ': larger than expected, stopped'); parts.push(c); }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
module.exports = { getJson };
