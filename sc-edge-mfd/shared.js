// Shared by the panel (mfd.html) and the customizer (editor.html): icon drawing and maker colours.
// ---------------- icons (hand-drawn, 24x24 stroke) ----------------
const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  chest: '<path d="M3 10h18v9H3zM3 10c0-3 2-5 4-5h10c2 0 4 2 4 5M3 14h18"/><rect x="10.5" y="12.5" width="3" height="3.5" rx=".6"/>',
  foot: '<circle cx="12" cy="4.5" r="2"/><path d="M12 7v7M8 10h8M12 14l-3 7M12 14l3 7"/>',
  flight: '<path d="M12 3l2 7 7 3-7 2-2 6-2-6-7-2 7-3z"/>',
  combat: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.2"/>',
  mining: '<path d="M4 20l7-7M14 4l6 6M10 8l6 6M13 5c3-1 5 0 6 1M5 13c-1 3 0 5 1 6"/>',
  salvage: '<path d="M4 12h5l2-4 2 8 2-4h5"/><rect x="3" y="4" width="18" height="16" rx="2"/>',
  nav: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  mobi: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 11h6M7 14h3"/><circle cx="17" cy="12" r="1.5"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  torch: '<path d="M8 3h8l-1 6H9zM9 9h6v4l-1 8h-4l-1-8z"/><path d="M12 13v2"/>',
  visor: '<path d="M3 11c0-4 4-7 9-7s9 3 9 7v3c-3 2-6 3-9 3s-6-1-9-3z"/><path d="M7 11h10"/>',
  helmet: '<path d="M4 15a8 8 0 0116 0v3H4z"/><path d="M8 15h8v-3H8z"/>',
  cam: '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3"/>',
  lower: '<path d="M3 8h12l3 3M15 8v5M7 8v3"/><path d="M14 18l3 3 3-3M17 13v8"/>',
  ship: '<path d="M2 14l10-8 10 8-4 1-6-3-6 3z"/><path d="M12 12v6"/>',
  gun: '<path d="M3 9h14l3 2v2H9l-1 4H5l1-4H3z"/>',
  gun2: '<path d="M2 10h17l3 2v1H8l-1 4H4l1-4H2z"/><path d="M12 13v3"/>',
  pistol: '<path d="M4 8h13v4H11l-1 5H6l1-5H4z"/>',
  gadget: '<rect x="5" y="5" width="14" height="14" rx="3"/><circle cx="12" cy="12" r="3"/>',
  reload: '<path d="M20 12a8 8 0 11-3-6.3M20 4v5h-5"/>',
  firemode: '<path d="M5 6h3M5 12h3M5 18h3M12 6h7M12 12h7M12 18h7"/>',
  wrench: '<path d="M14 6a4 4 0 015 5l-9 9-3-3 9-9a4 4 0 01-2-2z"/>',
  holster: '<path d="M8 3h8l-1 18H9z"/><path d="M9 8h6"/>',
  wave: '<path d="M8 13V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v7c0 4-3 7-6 7-2 0-4-1-5-3l-3-5a1.5 1.5 0 012.5-1.5L8 13"/>',
  salute: '<path d="M3 13l8-8 3 3-8 8zM14 8l6-1M11 5l1-3"/>',
  point: '<path d="M3 12h13M12 8l4 4-4 4"/><circle cx="20" cy="12" r="1.5"/>',
  yes: '<path d="M5 12l5 5 9-10"/>', no: '<path d="M6 6l12 12M18 6L6 18"/>',
  come: '<path d="M18 12H6M10 8l-4 4 4 4"/>', wait: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cheer: '<path d="M7 21v-8l-3-7M17 21v-8l3-7M7 13h10"/>', laugh: '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 2.5 3 4 3s3-1 4-3zM8.5 9.5h1M14.5 9.5h1"/>',
  clap: '<path d="M8 20l-4-8 6-7 3 2-3 4 5-2 2 3-5 3 4 2-2 3z"/>', sit: '<path d="M7 4v8h8v8M7 12v8M15 12l3-4"/>',
  dance: '<circle cx="13" cy="4" r="2"/><path d="M13 6l-2 6 4 3-2 6M11 12l-5-2M15 9l4-3"/>',
  ready: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  power: '<path d="M12 3v8M6.3 7.3a8 8 0 1011.4 0"/>',
  gear: '<path d="M12 4v8"/><circle cx="12" cy="16" r="4"/><path d="M5 6h14"/>',
  vtol: '<path d="M4 9h6M14 9h6M7 9v3M17 9v3M10 9l2 6 2-6"/><path d="M12 15v5"/>',
  lights: '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0012 3z"/>',
  atc: '<path d="M12 21V11M8 21h8M12 11a3 3 0 100-6 3 3 0 000 6zM6 4a9 9 0 000 9M18 4a9 9 0 010 9"/>',
  dock: '<rect x="8" y="3" width="8" height="6" rx="1"/><path d="M12 9v4M8 13h8l-2 8h-4z"/>',
  nv: '<circle cx="8" cy="12" r="4"/><circle cx="16" cy="12" r="4"/><path d="M12 12h0"/>',
  scm: '<path d="M4 12h16M12 4v16"/><circle cx="12" cy="12" r="5"/>',
  qt: '<path d="M3 12h4M17 12h4M7 8l10 8M7 16l10-8"/><circle cx="12" cy="12" r="2.5"/>',
  decouple: '<path d="M4 12h6M14 12h6M10 8v8M14 8v8"/>',
  esp: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/>',
  gsafe: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M14 10h-3v5h3v-2h-1"/>',
  gsafeon: '<mask id="gsfm"><rect width="24" height="24" fill="#fff"/><path d="M14.6 9.4h-4.1v6.2h4.1v-2.6h-1.6" stroke="#000" stroke-width="2.2" fill="none"/></mask><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" fill="currentColor" mask="url(#gsfm)"/>',   // G-Safe on: solid shield, G cut out
  gsafeoff: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M14.6 9.4h-4.1v6.2h4.1v-2.6h-1.6" stroke-width="2.8"/>',   // G-Safe off: outlined shield, bold G
  proxoff: '<g opacity=".4"><path d="M3 18h18M6 18c0-6 3-10 6-10s6 4 6 10"/><path d="M12 8V4"/></g><path d="M4 4l16 16"/>',
  prox: '<path d="M3 18h18M6 18c0-6 3-10 6-10s6 4 6 10"/><path d="M12 8V4"/>',
  ping: '<circle cx="12" cy="12" r="2"/><path d="M7 7a7 7 0 000 10M17 7a7 7 0 010 10M4 4a11 11 0 000 16M20 4a11 11 0 010 16"/>',
  dooropen: '<path d="M4 21V3h10v18M14 5l6 2v14l-6-2"/>', doorclose: '<rect x="5" y="3" width="14" height="18" rx="1"/><circle cx="15" cy="12" r="1"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 017.5-2"/>',
  port: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M8 12h8M8 7v10"/>',
  hail: '<path d="M4 5h16v10H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
  thruster: '<path d="M8 3h8v8l-4 4-4-4z"/><path d="M10 17l-1 4M14 17l1 4M12 16v5"/>',
  crosshair: '<circle cx="12" cy="12" r="6"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
  missile: '<path d="M5 19l3-3M14 4l6 6-9 9-6-6zM14 4h6v6"/>',
  gimbal: '<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="3" ry="8"/>',
  aim: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="2"/>',
  stagger: '<path d="M4 7h4M4 12h8M4 17h12"/>',
  flare: '<path d="M12 3c2 4 5 5 5 9a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3 1-5 1-8z"/>',
  noise: '<path d="M3 12h2l2-6 3 12 3-14 3 16 2-8h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  next: '<path d="M9 6l6 6-6 6"/>', prev: '<path d="M15 6l-6 6 6 6"/>',
  reset: '<path d="M4 12a8 8 0 103-6.3M4 4v5h5"/>',
  lock1: '<circle cx="12" cy="12" r="8"/><path d="M11 9l2-1v8"/>', lock2: '<circle cx="12" cy="12" r="8"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 2-5 3-5 6h5"/>',
  lock3: '<circle cx="12" cy="12" r="8"/><path d="M9.5 8.5h5l-3 3a2.5 2.5 0 11-2.2 3.8"/>',
  unlocktgt: '<circle cx="12" cy="12" r="8"/><path d="M8 8l8 8"/>',
  pin: '<path d="M9 3h6l-1 6 3 3H7l3-3zM12 12v9"/>', clear: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  auto: '<circle cx="12" cy="12" r="8"/><path d="M8.5 16l3.5-9 3.5 9M10 13h4"/>',
  laser: '<path d="M3 12h4M17 12h4"/><rect x="7" y="9" width="10" height="6" rx="1"/><path d="M21 9l-2 3 2 3"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  m1: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M11 9l2-1v8"/>',
  m2: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 2-5 3-5 6h5"/>',
  m3: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9.5 8.5h5l-3 3a2.5 2.5 0 11-2.2 3.8"/>',
  scan: '<circle cx="12" cy="12" r="8"/><path d="M12 12l6-4"/><circle cx="12" cy="12" r="3"/>',
  left: '<path d="M14 6l-6 6 6 6M20 12H8"/>', right: '<path d="M10 6l6 6-6 6M4 12h12"/>',
  fracture: '<path d="M12 3l-2 6 4 2-3 5 2 5M6 7l4 2M18 9l-4 2"/>', disint: '<circle cx="6" cy="6" r="1"/><circle cx="12" cy="8" r="1"/><circle cx="18" cy="6" r="1"/><circle cx="8" cy="14" r="1"/><circle cx="16" cy="14" r="1"/><circle cx="12" cy="19" r="1"/>',
  all: '<path d="M4 8h16M4 12h16M4 16h16"/>', axis: '<path d="M12 3v18M3 12h18M12 3l-2 2M12 3l2 2M21 12l-2-2M21 12l-2 2"/>',
  gearup: '<path d="M12 4v4"/><circle cx="12" cy="12" r="3"/><path d="M5 6h14M4 17h16"/><path d="M9 20l3-3 3 3"/>',
  lightsoff: '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0012 3z" opacity=".45"/><path d="M4 4l16 16"/>',
  vtoloff: '<path d="M3 12h18M7 12v-2M17 12v-2M12 12v6"/><path d="M15 9l3 3-3 3"/>',
  poweroff: '<path d="M12 3v8M6.3 7.3a8 8 0 1011.4 0" opacity=".45"/><path d="M4 4l16 16"/>',
  gunoff: '<path d="M3 9h14l3 2v2H9l-1 4H5l1-4H3z" opacity=".45"/><path d="M4 4l16 16"/>',
  shieldoff: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" opacity=".45"/><path d="M4 4l16 16"/>',
  thrusteroff: '<path d="M8 3h8v8l-4 4-4-4z" opacity=".45"/><path d="M4 4l16 16"/>',
  limiter: '<path d="M4 16a8 8 0 1116 0"/><path d="M12 16l4-5"/><path d="M4 20h16"/>',
  limiteroff: '<path d="M4 16a8 8 0 1116 0" opacity=".45"/><path d="M12 16l4-5" opacity=".45"/><path d="M4 4l16 16"/>',
  gcomp: '<path d="M12 3v12M8 11l4 4 4-4"/><path d="M5 20h14"/><path d="M5 17h14" opacity=".5"/>',
  gcompoff: '<path d="M12 3v12M8 11l4 4 4-4" opacity=".45"/><path d="M5 20h14"/><path d="M4 4l16 16"/>',
  wind: '<path d="M3 8h11a3 3 0 10-3-3M3 12h15a3 3 0 11-3 3M3 16h7"/>',
  windoff: '<path d="M3 8h11a3 3 0 10-3-3M3 12h15a3 3 0 11-3 3M3 16h7" opacity=".45"/><path d="M4 4l16 16"/>',
  emote: '<circle cx="12" cy="12" r="9"/><path d="M8.5 10h.01M15.5 10h.01M8.5 15c1 1.2 2.2 1.8 3.5 1.8s2.5-.6 3.5-1.8"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3z"/><path d="M14 13h4M16 11v4"/>',
  shipsys: '<path d="M12 3l3 7 6 4v2l-6-1-1 4 2 2v1l-4-1-4 1v-1l2-2-1-4-6 1v-2l6-4z"/>',
  head: '<circle cx="12" cy="9" r="5"/><path d="M5 21c1-4 4-6 7-6s6 2 7 6"/>',
  coupled: '<path d="M4 12h16M8 8v8M16 8v8"/>',
  gimballock: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/>',
  fuel: '<path d="M5 21V5a2 2 0 012-2h6a2 2 0 012 2v16M3 21h14M15 9h2a2 2 0 012 2v6a1.5 1.5 0 003 0V9l-3-3"/><path d="M8 7h4"/>',
};
// Star Citizen / game-icons artwork (icons/icons.json, cleaned to plain shapes) drawn in the theme colour.
let SVGI = {};
// icons.json is drawn into the page: only plain shapes get in, whatever someone put in that file
function cleanIcons(j) {
  const o = Object.create(null), TAG = /<\/?([a-z]+)((?:\s+[a-z][a-z-]*="[^"<>&]*")*)\s*\/?>/gi, OKT = /^(g|path|circle|ellipse|rect|line|polyline|polygon)$/i;
  for (const [k, i] of Object.entries(j || {})) {
    if (!i || typeof i.d !== 'string' || !/^[-+0-9.eE,\s]{1,80}$/.test(String(i.vb))) continue;
    let ok = !/[<>]/.test(i.d.replace(TAG, (m, t, a) => { if (!OKT.test(t) || /\s(on[a-z]*|href|style|src)=|url\(|javascript:/i.test(a)) return '<'; return ''; }));
    if (ok) o[k] = { ...i, vb: String(i.vb), d: i.d };
  }
  return o;
}
// our button icon names -> artwork. A name in OFF gets the same artwork, dimmed, with a slash through it.
// game UI icon by short name: g-common-icon_common_<n> or g-common-<n>
const G = n => SVGI['g-common-icon_common_' + n] ? 'g-common-icon_common_' + n : SVGI['g-common-' + n] ? 'g-common-' + n : SVGI['g-' + n] ? 'g-' + n : n;
// our button icon names -> artwork (game UI icons first, then the wiki set). A name in OFF gets the same artwork dimmed with a slash.
const ALIAS_SRC = { gear: 'landing_gear_down', gearup: 'landing_gear', lights: 'ship_headlight', dooropen: 'door_open', doorclose: 'door_closed',
  lock: 'locked', unlock: 'door_unlocked', port: 'lock_action', qt: 'quantum_travel', nav: 'mode_qn', scm: 'mode_scm', scan: 'mode_sca', ping: 'scanning',
  missile: 'missile', flare: 'infra_red', noise: 'decibel', laser: 'mining_laser_power', fracture: 'icon_mining_fracturecharge', disint: 'icon_mining_explosivecharge',
  shield: 'icon-shield', power: 'power_status', gun: 'guns', gun2: 'missile_rack', esp: 'ESP', gcomp: 'gravity', gsafe: 'gforce_limiter', limiter: 'velocity_limiter',
  gimbal: 'gimbal_mode', gimballock: 'icon_hullscraping_gimbal_lock', vtol: 'VTOL', map: 'starmap_navigate', pin: 'starmap_pin', wrench: 'repair_wrench',
  ship: 'icon_services_retrieve', repack: 'full_canister', inventory: '3D_cargo_boxes', torch: 'light_normal', nv: 'icon_eye', pistol: 'sidearm_pistol', firemode: 'icon_weapon_firemode_rapid',
  lock1: 'frame_target', lock2: 'frame_target', lock3: 'frame_target', auto: 'starmap_target_lock', unlocktgt: 'frame_parent_empty', atc: 'icon-ship-comms-shortcut',
  hail: 'comms_audio_call', dock: 'docking_refuel', foot: 'user', flight: 'flight', combat: 'mode_scm_gun', mining: 'mode_scm_min', salvage: 'mode_scm_sal',
  shipsys: 'icon_contact_type_ship', ready: 'power_charge', thruster: 'sc-mainthruster', wind: 'gi-air-zigzag', helmet: 'gi-visored-helm',
  decouple: 'sc-maneuveringthruster', coupled: 'sc-maneuveringthruster', axis: 'icon_hullscraping_converging_beam', all: 'icon_hullscraping_converging_centre',
  m1: 'icon_mining_laserfocuser', m2: 'icon_mining_laserfocuser', m3: 'icon_mining_laserfocuser', mobi: 'list', stagger: 'icon_weapon_firemode_burst' };
const OFF_SRC = { lightsoff: 'ship_headlight', poweroff: 'power_status', gunoff: 'guns', shieldoff: 'icon-shield', thrusteroff: 'sc-mainthruster', windoff: 'gi-air-zigzag',
  gcompoff: 'gravity', vtoloff: 'VTOL', limiteroff: 'velocity_limiter', espoff: 'ESP', staggeroff: 'icon_weapon_firemode_burst' };
let ALIAS = {}, OFF = {};
function resolveAliases() { ALIAS = {}; OFF = {}; for (const [k, v] of Object.entries(ALIAS_SRC)) ALIAS[k] = G(v); for (const [k, v] of Object.entries(OFF_SRC)) OFF[k] = G(v); }
function art(n, extra = '') { const i = SVGI[n]; return i ? `<svg viewBox="${i.vb}" fill="currentColor" stroke="none"${extra}>${i.d}</svg>` : ''; }
function icon(n) {
  if (SVGI[n]) return art(n);
  if (ALIAS[n] && SVGI[ALIAS[n]]) return art(ALIAS[n]);
  if (OFF[n] && SVGI[OFF[n]]) { const i = SVGI[OFF[n]], v = i.vb.split(' ').map(Number);
    return `<svg viewBox="${i.vb}" fill="currentColor"><g opacity=".4">${i.d}</g><line x1="${v[0]}" y1="${v[1]}" x2="${v[0] + v[2]}" y2="${v[1] + v[3]}" stroke="currentColor" stroke-width="${v[2] / 12}"/></svg>`; }
  return P(ICON[n] || '<circle cx="12" cy="12" r="6"/>');
}

// ---------------- ship colour themes (by manufacturer code at the start of the ship's class name) ----------------
// acc = main colour, acc2 = secondary, line/dim = borders and dim text, glow = rgba of acc
const THEMES = {
  DEFAULT: { acc: '#35c4ff', acc2: '#ffb347', line: '#16303f', dim: '#3c5868', glow: '53,196,255', name: '' },
  ARGO: { acc: '#ff8a1f', acc2: '#ffd24a', line: '#3f2712', dim: '#7a5a3c', glow: '255,138,31', name: 'ARGO' },          // orange (your MOLE MFDs)
  DRAK: { acc: '#ffb21f', acc2: '#ff5a2a', line: '#3d2e10', dim: '#7a6236', glow: '255,178,31', name: 'DRAKE' },         // amber
  AEGS: { acc: '#7fd8ff', acc2: '#ffffff', line: '#14303d', dim: '#4e6e7c', glow: '127,216,255', name: 'AEGIS' },        // ice blue
  RSI:  { acc: '#3aa0ff', acc2: '#9fe0ff', line: '#122a40', dim: '#456782', glow: '58,160,255', name: 'RSI' },           // RSI blue
  ANVL: { acc: '#5dff8a', acc2: '#d6ff5a', line: '#123a22', dim: '#3f7a52', glow: '93,255,138', name: 'ANVIL' },         // military green
  ORIG: { acc: '#f2e6c8', acc2: '#ffcf6a', line: '#3a3426', dim: '#7d7560', glow: '242,230,200', name: 'ORIGIN' },       // white / gold
  MISC: { acc: '#3fe0c8', acc2: '#ffd34a', line: '#103a34', dim: '#3f7a72', glow: '63,224,200', name: 'MISC' },          // teal
  CRUS: { acc: '#5ab4ff', acc2: '#ffffff', line: '#132c45', dim: '#4a6c8c', glow: '90,180,255', name: 'CRUSADER' },      // sky blue
  CNOU: { acc: '#c8ff3f', acc2: '#ff9f2a', line: '#2c3a10', dim: '#6c7a3c', glow: '200,255,63', name: 'C.O.' },          // lime
  ESPR: { acc: '#ff5a5a', acc2: '#ffcf6a', line: '#3d1414', dim: '#7a4848', glow: '255,90,90', name: 'ESPERIA' },        // red
  BANU: { acc: '#ff6a3d', acc2: '#ffb04a', line: '#3d1a12', dim: '#7a4a3c', glow: '255,106,61', name: 'BANU' },         // orange-red + amber (Defender HUD)
  XIAN: { acc: '#9affff', acc2: '#c38bff', line: '#163a3a', dim: '#4e7a7a', glow: '154,255,255', name: "XI'AN" },        // pale cyan
  XNAA: { acc: '#9affff', acc2: '#c38bff', line: '#163a3a', dim: '#4e7a7a', glow: '154,255,255', name: "XI'AN" },
  KRIG: { acc: '#ff7a3f', acc2: '#ffe08a', line: '#3d2012', dim: '#7a5440', glow: '255,122,63', name: 'KRUGER' },
  GAMA: { acc: '#ffe14a', acc2: '#7fd8ff', line: '#3a3410', dim: '#7a7040', glow: '255,225,74', name: 'GATAC' },
  MRAI: { acc: '#e8e8ff', acc2: '#ff6a8a', line: '#2c2c3d', dim: '#6c6c86', glow: '232,232,255', name: 'MIRAI' },
  TMBL: { acc: '#ffa03f', acc2: '#5affc8', line: '#3d2810', dim: '#7a6040', glow: '255,160,63', name: 'TUMBRIL' },
  GRIN: { acc: '#ffd03f', acc2: '#3fa0ff', line: '#3d3210', dim: '#7a6a3c', glow: '255,208,63', name: 'GREYCAT' },
};
