// Mining data for the panel: rock signatures (RS) and which ores spawn where.
// Source: the Star Citizen Wiki's game-data dump (github.com/StarCitizenWiki/scunpacked-data), which is pulled from the
// game's own files every patch. It is CIG's game data published by the Wiki for fan use, so it is NOT shipped with this
// panel: you fetch it yourself with "Update mining data" and a processed copy is kept in cache\mining-data.json.
const fs = require('fs'), path = require('path');

const REPO = 'StarCitizenWiki/scunpacked-data';
const RAW = `https://raw.githubusercontent.com/${REPO}/master/resources/`;
const FILE = path.join(__dirname, 'cache', 'mining-data.json');
const GROUPS = { SpaceShip_Mineables: 'ship', GroundVehicle_Mineables: 'roc', FPS_Mineables: 'fps', 'FPS mineables': 'fps' };
const TIERS = ['Legendary', 'Epic', 'Rare', 'Uncommon', 'Common'];

// "Quantainium (Raw)" -> "Quantanium", "Raw Silicon" -> "Silicon", "Hephaestanite (R)" -> "Hephaestanite"
function oreName(s) {
  s = String(s || '').replace(/\s*\((Raw|Ore|R)\)\s*$/i, '').replace(/^Raw\s+/i, '').trim();
  return s === 'Quantainium' ? 'Quantanium' : s;
}

// resources.json + locations.json (+ version string) -> the compact table the panel uses
function build(resources, locations, version) {
  const R = new Map(resources.map(r => [r.UUID, r]));
  const ores = new Map();          // `${kind}|${name}` -> { name, kind, sig, tier, with: [secondary ores] }
  const rock = (r, kind) => {
    const c = r.Composition || {}, parts = c.Parts || [];
    const name = oreName(c.DepositName || (parts[0] && parts[0].Name) || r.Name);
    const key = kind + '|' + name;
    if (!ores.has(key)) {
      const tier = TIERS.find(t => new RegExp(t, 'i').test(r.Key || '')) || '';
      const main = oreName(parts[0] && parts[0].Name);
      const sec = [...new Set(parts.map(p => oreName(p.Name)).filter(n => n && n !== main))];
      ores.set(key, { name: String(name), kind, sig: Number(r.Signature) || null, tier, with: sec.map(String) });
    }
    return ores.get(key);
  };
  const out = [];
  for (const prov of locations) {
    const groups = {};
    for (const g of prov.Groups || []) {
      const kind = GROUPS[g.GroupName]; if (!kind) continue;
      const deps = (g.Deposits || []).map(d => ({ r: R.get(d.ResourceUUID), p: d.RelativeProbability || 0 })).filter(d => d.r && d.r.Kind === 'mineable');
      const sum = deps.reduce((a, d) => a + d.p, 0) || 1;
      const list = groups[kind] = groups[kind] || [];
      for (const d of deps) {
        const o = rock(d.r, kind), have = list.find(x => x.ore === o.name);
        if (have) have.pct += 100 * d.p / sum; else list.push({ ore: o.name, pct: 100 * d.p / sum });
      }
    }
    for (const k in groups) { if (!groups[k].length) { delete groups[k]; continue; } groups[k].forEach(x => x.pct = Math.round(x.pct * 10) / 10); groups[k].sort((a, b) => b.pct - a.pct); }
    if (!Object.keys(groups).length) continue;
    const names = [...new Set((prov.Locations || []).map(l => l.Name).filter(Boolean).map(String))];
    if (!names.length) continue;
    const sys = String((prov.Locations[0] || {}).System || ''), type = String((prov.Locations[0] || {}).Type || '');
    out.push({ id: String(prov.Provider && prov.Provider.Name || names[0]), system: sys, type, label: label(names, type), names, ...groups });
  }
  out.sort((a, b) => a.system.localeCompare(b.system) || a.label.localeCompare(b.label));
  const list = [...ores.values()].filter(o => o.sig);
  list.sort((a, b) => a.sig - b.sig || a.name.localeCompare(b.name));
  return { version: version || 'unknown', fetched: new Date().toISOString(), source: 'Star Citizen Wiki, github.com/' + REPO, ores: list, locations: out };
}

// a short name for a place that covers several spots: "Mining bases (51)", "PYR1 + PYR2 Lagrange", "HUR L1 / HUR L4"
function label(names, type) {
  if (names.length <= 3) return names.join(' / ');
  const mb = names.filter(n => /^(Mining Base #|RMB-)/.test(n)).length; if (mb >= names.length * 0.8) return 'Mining bases (' + mb + ')';
  if (type === 'lagrange') { const pre = [...new Set(names.map(n => n.replace(/\s*L\d$/, '')))];
    if (pre.length < names.length) return pre.join(' + ') + ' Lagrange'; if (names.length <= 5) return names.join(' / '); }
  return names[0] + ' +' + (names.length - 1) + ' more';
}
function load() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return null; } }

// download (only when the user presses Update), process, save; the old copy stays if anything fails
async function update() {
  const get = async (url, json = true) => {
    const r = await fetch(url, { headers: { 'User-Agent': 'sc-edge-mfd', Accept: json ? 'application/json' : '*/*' }, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(url.split('/').slice(-1)[0] + ': HTTP ' + r.status);
    return r.json();
  };
  let version = 'unknown';
  try { const c = await get(`https://api.github.com/repos/${REPO}/commits?per_page=1`); version = String(c[0].commit.message).split('\n')[0].slice(0, 60); } catch { }
  const [res, loc] = await Promise.all([get(RAW + 'resources.json'), get(RAW + 'locations.json')]);
  if (!Array.isArray(res) || !Array.isArray(loc)) throw new Error('unexpected data format');
  const d = build(res, loc, version);
  if (d.ores.length < 10 || d.locations.length < 5) throw new Error('data looks incomplete (' + d.ores.length + ' ores, ' + d.locations.length + ' places)');
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(d)); fs.renameSync(FILE + '.tmp', FILE);
  return { ok: true, version: d.version, ores: d.ores.length, locations: d.locations.length };
}

module.exports = { build, load, update, oreName, FILE };
