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

// "Quantainium (Raw)" -> "Quantainium", "Raw Silicon" -> "Silicon", "Hephaestanite (R)" -> "Hephaestanite"
// One spelling for Quantainium everywhere (screen scans, stash, ore chips): the data also has "Quantanium".
function oreName(s) {
  s = String(s || '').replace(/\s*\((Raw|Ore|R)\)\s*$/i, '').replace(/^Raw\s+/i, '').trim();
  return s === 'Quantanium' ? 'Quantainium' : s;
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
      const deps = (g.Deposits || []).map(d => ({ r: R.get(d.ResourceUUID), p: d.RelativeProbability || 0, c: d.Clustering })).filter(d => d.r && d.r.Kind === 'mineable');
      const sum = deps.reduce((a, d) => a + d.p, 0) || 1;
      const list = groups[kind] = groups[kind] || [];
      for (const d of deps) {
        const o = rock(d.r, kind), c = d.c || {}, n = v => Math.max(1, Math.min(30, Math.round(Number(v)) || 1)), big = n(c.MaxSize), few = c.ProbabilityOfClustering >= 1 ? n(c.MinSize) : 1;   // rocks per cluster, over every place it spawns
        o.max = Math.max(o.max || 1, big); o.min = Math.min(o.min || few, few);
        const have = list.find(x => x.ore === o.name);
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
// blueprints.json -> { 'lower-case name': { n, type, secs, parts: [{ name, choose, options: [{ name, amt, unit, minQ }] }] } }
// A part is one slot of the recipe (Frame, Emitter...): usually one material; a few slots let you pick 2 of 3.
// what a blueprint makes, in words: "Armor · Heavy · Arms", "Ship weapon · Size 3 · Grade A"
const TYPE_WORDS = { WeaponGun: 'Ship weapon', WeaponPersonal: 'Personal weapon', WeaponAttachment: 'Weapon attachment', WeaponMining: 'Mining laser',
  PowerPlant: 'Power plant', Cooler: 'Cooler', Shield: 'Shield generator', Radar: 'Radar', QuantumDrive: 'Quantum drive', TractorBeam: 'Tractor beam',
  MiningModifier: 'Mining module', SalvageModifier: 'Salvage module', SalvageHead: 'Salvage head', DockingCollar: 'Docking collar', Container: 'Container', Cargo: 'Cargo' };
const ARMOR_PART = { Helmet: 'Helmet', Torso: 'Core', Arms: 'Arms', Legs: 'Legs', Backpack: 'Backpack', Undersuit: 'Undersuit' };
function describe(o) {
  o = o || {}; const ty = String(o.Type || ''), sub = String(o.Subtype || ''), cls = String(o.Class || '');
  const bits = [];
  const am = /^Char_Armor_(\w+)/.exec(ty);
  if (am) { bits.push('Armor'); const w = /^(Light|Medium|Heavy)/i.exec(sub) || /_(light|medium|heavy)_/i.exec(cls); if (w) bits.push(w[1][0].toUpperCase() + w[1].slice(1).toLowerCase()); bits.push(ARMOR_PART[am[1]] || am[1]); return bits.join(' · '); }
  bits.push(TYPE_WORDS[ty] || ty.replace(/_/g, ' ') || 'Item');
  if (ty === 'WeaponPersonal' && /^(Small|Medium|Large)$/.test(sub)) bits.push(sub);
  if (ty === 'WeaponAttachment' && sub && sub !== 'UNDEFINED') bits.push(sub);
  const sz = /(?:^|_)s0?(\d)(?:_|$)/i.exec(cls); if (sz && !/^Char_|WeaponPersonal|WeaponAttachment/.test(ty)) bits.push('Size ' + sz[1]);
  const g = Number(o.Grade); if (g >= 1 && g <= 4 && !/^Char_|WeaponPersonal|WeaponAttachment/.test(ty)) bits.push('Grade ' + 'ABCD'[g - 1]);
  return bits.join(' · ');
}
// base stats of the crafted item, from the game data's ship-items.json / fps-items.json. Each stat names the quality
// modifier that changes it (mod), so the craft screen can show base -> with your materials.
// Returns { cls: 'Military' | 'Ballistic' | ..., stats: [{ l: label, v: number, u: unit, mod: modifier name, txt?: text }] }
function itemStats(it) {
  const s = it && it.stdItem; if (!s) return null;
  const dd = s.DescriptionData || {}, out = [], num = v => Number.isFinite(Number(v)) ? Number(v) : null;
  const add = (l, v, u, mod, dp) => { v = num(v); if (v != null && v !== 0) out.push({ l, v: dp != null ? Math.round(v * 10 ** dp) / 10 ** dp : v, u: u || '', mod: mod || '' }); };
  const mode = ((s.Weapon || {}).Modes || [])[0] || {};
  const ty = String(it.type || '');
  if (/^Char_Armor/.test(ty)) {
    const dr = /([\d.]+)\s*%/.exec(dd['Damage Reduction'] || ''); if (dr) add('Damage reduction', dr[1], '%', 'Damage Mitigation');
    const t = s.TemperatureResistance || {}; add('Min temp', t.Minimum, '°C', 'Min Temp'); add('Max temp', t.Maximum, '°C', 'Max Temp');
    const rp = /([\d.]+)/.exec(dd['Radiation Protection'] || ''); if (rp) add('Radiation protection', rp[1], 'REM');
    if (dd['Carrying Capacity']) out.push({ l: 'Carrying capacity', txt: String(dd['Carrying Capacity']).slice(0, 20) });
  } else if (ty === 'WeaponPersonal' || ty === 'WeaponGun') {
    add('Damage per second', mode.Dps, '', '', 1); add('Damage per shot', mode.Alpha, '', 'Impact Force', 1);
    add('Fire rate', mode.RoundsPerMinute || (s.Weapon || {}).RateOfFire, 'rpm', 'Fire Rate');
    add('Magazine', (s.Weapon || {}).Capacity, '');
    const rg = /([\d.]+)\s*m/.exec(dd['Effective Range'] || ''); add('Range', rg ? rg[1] : (s.Weapon || {}).EffectiveRange, 'm');
    if (ty === 'WeaponGun') add('Health', (s.Durability || {}).Health, '', 'Integrity');
  } else if (ty === 'Shield') {
    add('Shield HP', (s.Shield || {}).MaxShieldHealth, '', 'Max. Shield Strength'); add('Regen', (s.Shield || {}).MaxShieldRegen, '/s');
    add('Health', (s.Durability || {}).Health, '', 'Integrity');
  } else if (ty === 'PowerPlant' || ty === 'Cooler') {
    const g = ((s.ResourceNetwork || {}).Generation) || {}, st = (((s.ResourceNetwork || {}).States) || [])[0] || {}, sig = st.Signature || {};
    if (ty === 'PowerPlant') { const p = ((st.Deltas || []).find(x => x.Type === 'Generation') || {}).Rate; add('Power output', g.Power || p, 'pips', 'Power Pips'); }
    else add('Coolant', g.Coolant, '', 'Coolant Rating');
    add('EM signature', sig.EM, ''); add('IR signature', sig.IR, ''); add('Health', (s.Durability || {}).Health, '', 'Integrity');
  } else if (ty === 'QuantumDrive') {
    const q = s.QuantumDrive || {}, j = q.StandardJump || {};
    add('Speed', j.DriveSpeed ? j.DriveSpeed / 1000 : null, 'km/s', 'Quantum Speed', 0); add('Fuel use', q.QuantumFuelRequirement, '', 'Quantum Fuel Burn', 5);
    add('Spool', j.SpoolUpTime, 's'); add('Cooldown', j.CooldownTime, 's'); add('Health', (s.Durability || {}).Health, '', 'Integrity');
  } else if (ty === 'Radar') {
    add('Health', (s.Durability || {}).Health, '', 'Integrity');
  } else if (ty === 'WeaponMining') {
    const lp = /([\d.]+)/.exec(dd['Mining Laser Power'] || ''); if (lp) add('Laser power', lp[1], '', 'Laser Power');
    for (const k of ['Optimal Range', 'Maximum Range', 'Resistance', 'Laser Instability', 'Module Slots']) if (dd[k]) out.push({ l: k, txt: String(dd[k]).slice(0, 24) });
    add('Health', (s.Durability || {}).Health, '', 'Integrity');
  } else {
    for (const [k, v] of Object.entries(dd)) if (!/Manufacturer|Item Type|Size|Grade|Class/.test(k)) out.push({ l: String(k).slice(0, 30), txt: String(v).slice(0, 30) });
    add('Health', (s.Durability || {}).Health, '', 'Integrity');
  }
  const cls = dd.Class ? String(dd.Class).slice(0, 20) : '';
  const grade = dd.Grade && !/^[A-D]$/.test(String(dd.Grade)) ? String(dd.Grade).slice(0, 16) : '';
  return { cls, grade, mfr: String((s.Manufacturer || {}).Name || dd.Manufacturer || '').slice(0, 40), stats: out.slice(0, 8) };
}
function addStats(recs, lists) {
  const want = new Set(Object.values(recs).map(r => r.cls).filter(Boolean)), found = {};
  for (const list of lists) if (Array.isArray(list)) for (const it of list) { const c = String(it && it.className || '').toLowerCase(); if (want.has(c) && !found[c]) found[c] = itemStats(it); }
  // a class found in an earlier file keeps those stats (else " · Military" was added twice)
  let n = 0; for (const r of Object.values(recs)) { const st = !r.stats && found[r.cls]; if (st) { r.stats = st.stats; if (st.grade) r.what = r.what.replace(/Grade [A-D]/, st.grade); if (st.cls) r.what += ' · ' + st.cls; if (st.mfr) r.mfr = st.mfr; n++; } }
  return n;
}
function recipes(list) {
  const out = {};
  // how a part's material quality changes the item: { name, lo: multiplier at Q0, hi: at Q1000, fmt }
  const mods = g => (g && Array.isArray(g.Modifiers) ? g.Modifiers : []).filter(m => m && m.ModifierRange && Number.isFinite(Number(m.ModifierRange.AtMinQuality)))
    .map(m => ({ name: String(m.Name || m.Key || '').slice(0, 40), lo: Number(m.ModifierRange.AtMinQuality), hi: Number(m.ModifierRange.AtMaxQuality), qMin: Number((m.QualityRange || {}).Min) || 0, qMax: Number((m.QualityRange || {}).Max) || 1000 })).slice(0, 6);
  const leaf = n => n && (n.Kind === 'resource' || n.Kind === 'item') ? { name: String(n.Name).slice(0, 40), amt: Number(n.Kind === 'resource' ? n.QuantityScu : n.Quantity) || 0,
    unit: n.Kind === 'resource' ? 'SCU' : 'pcs', minQ: Number(n.MinQuality) || 0 } : null;
  const firstLeaf = n => leaf(n) || (n && (n.Children || []).map(firstLeaf).find(Boolean)) || null;
  function parts(g) {
    if (!g) return [];
    const kids = (g.Children || []).filter(Boolean), need = Number(g.RequiredCount) || kids.length;
    if (kids.every(k => leaf(k))) return [{ name: String(g.Name || g.Key || 'Part').slice(0, 40), choose: Math.min(need, kids.length), options: kids.map(leaf), mods: mods(g) }];
    if (need >= kids.length) return kids.flatMap(k => leaf(k) ? [{ name: String(g.Name || 'Part').slice(0, 40), choose: 1, options: [leaf(k)], mods: mods(g) }] : parts(k));
    return [{ name: kids.map(k => k.Name).filter(Boolean).slice(0, 3).join(' / ').slice(0, 60) || 'Pick', choose: need,
      options: kids.map(k => { const l = firstLeaf(k); return l && { ...l, part: String(k.Name || '').slice(0, 40), mods: mods(k) }; }).filter(Boolean) }];
  }
  for (const b of list) try {   // one odd blueprint is skipped, not the whole list
    const n = b && b.Output && b.Output.Name, t = b && b.Tiers && b.Tiers[0];
    if (!n || !t || !t.Requirements || out[String(n).toLowerCase()]) continue;
    const ps = (t.Requirements.Children || []).filter(Boolean).flatMap(c => leaf(c) ? [{ name: 'Material', choose: 1, options: [leaf(c)] }] : parts(c)).filter(p => p.options.length);
    out[String(n).toLowerCase()] = { n: String(n).slice(0, 80), type: String(b.Output.Type || '').slice(0, 40), what: describe(b.Output), cls: String(b.Output.Class || '').toLowerCase().slice(0, 80), secs: Number(t.CraftTimeSeconds) || 0, parts: ps };
  } catch { }
  return out;
}
// a copy saved before the Quantainium spelling was settled still reads with the one spelling
function load() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8').replace(/"Quantanium"/g, '"Quantainium"')); } catch { return null; } }

// download (only when the user presses Update), process, save; the old copy stays if anything fails, and when only a side
// file (recipes, item stats, cargo names) fails, that part is carried over from the old copy and named in "skipped"
async function update() {
  const get = url => require('./net').getJson(url, { max: 80e6, ms: 180000 });
  const old = load() || {}, skipped = [];
  let version = 'unknown';
  try { const c = await get(`https://api.github.com/repos/${REPO}/commits?per_page=1`); version = String(c[0].commit.message).split('\n')[0].slice(0, 60); } catch { }
  const [res, loc, com] = await Promise.all([get(RAW + 'resources.json'), get(RAW + 'locations.json'), get(RAW + 'commodities.json').catch(() => null)]);
  if (!Array.isArray(res) || !Array.isArray(loc)) throw new Error('unexpected data format');
  const d = build(res, loc, version);
  // commodity codes -> names: the game log names sold/bought cargo only by its code (hauling tab, logbook)
  // blueprint recipes (what each craft needs) for the STASH page; the panel only shows the ones you have received
  try { const bp = await get(`https://raw.githubusercontent.com/${REPO}/master/blueprints.json`); if (Array.isArray(bp)) d.recipes = recipes(bp); } catch { }
  if (!d.recipes || !Object.keys(d.recipes).length) { skipped.push('recipes'); delete d.recipes; if (old.recipes) d.recipes = old.recipes; }
  // base stats + class (Military, Ballistic...) for the crafted items: two bigger files (about 16 + 28 MB), only what the panel shows is kept
  else {
    let statsLost = false;
    for (const f of ['ship-items.json', 'fps-items.json']) { try { addStats(d.recipes, [await get(`https://raw.githubusercontent.com/${REPO}/master/${f}`)]); } catch { skipped.push(f); statsLost = true; } }
    if (statsLost && old.recipes) for (const [k, r] of Object.entries(d.recipes)) { const o = old.recipes[k]; if (!r.stats && o && o.stats) { r.stats = o.stats; r.what = o.what; if (o.mfr) r.mfr = o.mfr; } }
  }
  if (Array.isArray(com)) { d.commodities = {}; for (const c of com) if (c && /^[0-9a-f-]{36}$/i.test(c.UUID || '') && c.Name) d.commodities[String(c.UUID).toLowerCase()] = String(c.Name).slice(0, 60); }
  else { skipped.push('commodities'); if (old.commodities) d.commodities = old.commodities; }
  if (d.ores.length < 10 || d.locations.length < 5) throw new Error('data looks incomplete (' + d.ores.length + ' ores, ' + d.locations.length + ' places)');
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(d)); fs.renameSync(FILE + '.tmp', FILE);
  return { ok: true, version: d.version, ores: d.ores.length, locations: d.locations.length, skipped };
}

module.exports = { build, load, update, oreName, recipes, addStats, itemStats, FILE };
