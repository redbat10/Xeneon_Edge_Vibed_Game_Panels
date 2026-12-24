// Live state -> button light flags (gear down, lights on, ...). Shared by the panel page (mfd.html), the bridge's
// Stream Deck feed (/api/deck) and tests, so a Stream Deck key lights up exactly like the panel button.
// GPL-3.0-or-later, see LICENSE.
(function (root) {
'use strict';
const E = (s, pre) => String(s || '').replace(pre, '');   // a number from a newer game build must not throw
function scFlags(S) {
  const v = S.vehicle && S.vehicle.state || {}, fl = v.flight || {}, st = fl.state || {}, set = fl.settings || {}, pw = v.power || {}, w = S.weapons || {};
  const mm = E(v.master_mode && v.master_mode.mode, 'VEHICLE_MASTER_MODE_');
  const qt = E(v.quantum_travel && v.quantum_travel.state, 'QUANTUM_TRAVEL_STATE_');
  return {
    gear: /_(DEPLOYED|DEPLOYING)$/.test(st.gear || ''), vtol: /_(DEPLOYED|DEPLOYING)$/.test(st.vtol || ''), lights: !!v.lights_enabled,
    pwr: !!pw.powerplants, pwrEng: !!pw.engines, pwrShd: !!(pw.shield_generators || pw.shield_emitters), pwrWpn: !!pw.weapons,
    modeNav: mm === 'NAVIGATION', modeScm: mm === 'SCM', qt: qt === 'ALIGNING' || qt === 'TRAVELING',
    decoupled: set.ifcs_coupled ? !set.ifcs_coupled.active : false, esp: !!(set.ifcs_esp && set.ifcs_esp.active),
    gsafe: !!(set.ifcs_g_safe && set.ifcs_g_safe.active), prox: !!(set.ifcs_proximity_assist && set.ifcs_proximity_assist.active),
    locked: /LOCKED$/.test(v.doors && v.doors.lock_state || '') && !/UNLOCKED/.test(v.doors.lock_state),
    lockKnown: /(UN)?LOCKED$/.test(v.doors && v.doors.lock_state || ''),
    doorsOpen: /OPENED$/.test(v.doors && v.doors.open_state || ''), doorsKnown: /(OPENED|CLOSED)$/.test(v.doors && v.doors.open_state || ''),
    gimbalLocked: !!(w.settings && w.settings.gimbals_locked), stagger: !!(w.settings && w.settings.staggered_fire),
    transform: /_(DEPLOYED|DEPLOYING)$/.test(st.transformation || ''),
    helmet: !!(S.log && S.log.helmet === 'on'),
    limiter: !!(set.ifcs_speed_limiter && set.ifcs_speed_limiter.active),
    gcomp: !!(set.ifcs_gravity_compensation && set.ifcs_gravity_compensation.active),
    wind: !!(set.ifcs_wind_compensation && set.ifcs_wind_compensation.active),
    coupled: set.ifcs_coupled ? !!set.ifcs_coupled.active : false,
    cruise: !!(set.ifcs_cruise_mode && set.ifcs_cruise_mode.active), cruiseAvail: set.ifcs_cruise_mode ? set.ifcs_cruise_mode.enabled !== false && Object.keys(set.ifcs_cruise_mode).length > 0 : undefined,
    landAssist: !!(set.ifcs_proximity_assist_landing && set.ifcs_proximity_assist_landing.active),
    stability: !!(set.ifcs_stability && set.ifcs_stability.active), spacebrake: !!set.ifcs_spacebreak_enables_boost,
    coursePred: !!set.course_prediction, hudLabels: !!set.advanced_hud_labels,
    advHud: !!(set.advanced_hud_enabled_scm || set.advanced_hud_enabled_nav), nightVis: !!set.flight_light_amplification || !!(S.turret && S.turret.light_amplification),
    precLines: !!(w.settings && w.settings.precision_lines), fadePips: !!(w.settings && w.settings.use_fading_pips), lagPips: !!(w.settings && w.settings.use_lag_pips),
    singlePip: !!(w.settings && w.settings.use_single_pips), magnified: !!(w.settings && w.settings.magnified_ui), fallbackConv: !!(w.settings && w.settings.fallback_convergence_distance),
    pwrCool: !!pw.coolers, pwrLife: !!pw.life_support, pwrSens: !!pw.sensors, pwrGrav: !!pw.gravity_generators,
  };
}
// in a gunner seat, or running a remote turret from another seat
function scGunner(S) {
  const a = S.actor && S.actor.state || {};
  return E(a.locomotion, 'ACTOR_LOCOMOTION_STATE_') === 'SEATED' && (E(a.crew_role, 'ACTOR_CREW_ROLE_') === 'GUNNER' || E(a.operator_mode, 'ACTOR_OPERATOR_MODE_') === 'TURRET');
}
// the tabs to show, in order. GUNNER takes the place of FLIGHT and COMBAT in a gunner seat and isn't shown otherwise;
// with `sort`, the tabs for where you are come first. The list is never longer than without GUNNER.
function scTabs(S, pages, sort) {
  const all = (pages || []).filter(p => !p.hidden), g = all.some(p => p.id === 'gunner'), gun = g && scGunner(S);
  const list = all.filter(p => p.id === 'gunner' ? gun : !(gun && (p.id === 'flight' || p.id === 'combat')));
  if (!sort) return list;
  const loco = E(S.actor && S.actor.state && S.actor.state.locomotion, 'ACTOR_LOCOMOTION_STATE_');
  const top = loco === 'ON_FOOT' || loco === 'EVA' ? ['foot'] : loco !== 'SEATED' ? [] : gun ? ['gunner'] : ['flight', 'combat'];
  return [...top.map(id => list.find(p => p.id === id)).filter(Boolean), ...list.filter(p => !top.includes(p.id))];
}
// ---- mining: which place's ores to show ----
const placeText = s => ' ' + String(s || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9#']+/g, ' ').trim() + ' ';
// places that lie inside a belt (the game never names the belt itself, only the place you jumped to)
const IN_BELT = [[/ (levski|delamar|glaciem|qv services?) /, 'glaciem ring'], [/ (keeger|people'?s service station|qv breaker) /, 'keeger belt']];
// belts by how far they are from the middle of the system, in metres. Glaciem measured at Levski: 15.0 million km
const BELTS = { nyx: [['Glaciem Ring', 13.5e9, 16.5e9], ['Keeger Belt', 44e9, 52e9]], stanton: [['HPP_AaronHalo', 19.3e9, 21.6e9]] };
function scSystem(S) {   // 'Nyx System' -> 'nyx'; '' while the game doesn't say
  const h = S.actor && S.actor.state && S.actor.state.location && S.actor.state.location.hierarchy || [];
  for (const x of h) { const m = / (stanton|pyro|nyx) /.exec(placeText(x.display_name)) || /^(stanton|pyro|nyx)/.exec(String(x.id || '').toLowerCase()); if (m) return m[1]; }
  return '';
}
function placeByName(name, list) {
  const q = placeText(name), belt = IN_BELT.find(b => b[0].test(q)), want = belt && belt[1];
  let best = null, len = 0;
  for (const l of list) for (const n of [...(l.names || []), l.label]) {
    const t = placeText(n), k = t.trim(); if (!k || /^(stanton|pyro|nyx)( system)?$/.test(k)) continue;   // a whole system is not a place
    if ((k === want || q.includes(t)) && t.length > len) { best = l; len = t.length; }   // the longest name wins: Pyro IV, not Pyro I
  }
  return best;
}
// { p: place, auto, why } or null. The game's own location first, then where you last arrived by quantum. A place picked by hand
// counts until you go somewhere else, and only in its own system.
function scMinePlace(S, locations, pick) {
  const sys = scSystem(S), all = (locations || []).filter(l => l.type !== 'cave'), list = sys ? all.filter(l => String(l.system).toLowerCase() === sys) : all;
  const h = S.actor && S.actor.state && S.actor.state.location && S.actor.state.location.hierarchy || [];
  const picked = pick && list.find(l => l.id === pick.id), here = scPlaceKey(S);
  if (picked && pick.at === here) return { p: picked, auto: false };
  const old = picked && !S.dropped && !S.arrived && !S.pos ? { p: picked, auto: false } : null;   // picked earlier: only while nothing says you moved
  for (const x of h.slice().reverse()) { const p = placeByName(x.display_name, list); if (p) return { p, auto: true, why: 'game' }; }
  let a = S.arrived && placeByName(S.arrived.name, list);
  if (S.arrived && !a) for (const n of S.arrived.near || []) if ((a = placeByName(n, list))) break;   // a station without its own entry: what it lies at
  if (S.pos) {   // /showlocation
    for (const n of S.pos.near || []) { const p = placeByName(n, list); if (p) return { p, auto: true, why: 'position' }; }   // close to a moon, station or base with its own rocks
    const b = (BELTS[sys] || []).find(x => S.pos.r >= x[1] && S.pos.r <= x[2]), p = b && list.find(l => l.id === b[0] || l.label === b[0]);
    if (p) return { p, auto: true, why: 'position' };
    if (a && a.type === 'belt') return null;   // you flew out of the belt you had jumped to
  }
  if (a) return { p: a, auto: true, why: 'jump', from: S.arrived.name };
  return old;
}
const scPlaceKey = S => (S.actor && S.actor.state && S.actor.state.location && S.actor.state.location.hierarchy || []).map(x => x.display_name).join('/') + '|' + (S.arrived ? S.arrived.t : '') + (S.pos ? '|' + S.pos.t : '');
// which page fits what you're doing (customizer > Auto pages); null = don't switch. Shared by the panel and the Stream Deck keys.
function scWantedPage(S, pages, AUTO) {
  const a = S.actor && S.actor.state || {};
  const role = E(a.crew_role, 'ACTOR_CREW_ROLE_');   // PILOT, GUNNER or CREW, while seated
  const loco = E(a.locomotion, 'ACTOR_LOCOMOTION_STATE_'), op = E(a.operator_mode, 'ACTOR_OPERATOR_MODE_');
  const ok = id => id && (pages || []).some(p => p.id === id && !p.hidden) ? id : null;   // set in the customizer; '' = don't switch
  AUTO = AUTO || {};
  if (loco === 'ON_FOOT' || loco === 'EVA') return ok(AUTO.ON_FOOT);
  // your seat decides unless you're in a mode of its own (mining, salvage, scanning...): a mining turret still opens MINING
  const noMode = !op || op === 'INACTIVE' || op === 'FLIGHT' || op === 'UNSPECIFIED';
  if (loco === 'SEATED' && role === 'GUNNER' && (noMode || op === 'COMBAT' || op === 'TURRET') && AUTO.GUNNER !== undefined) return ok(AUTO.GUNNER) || (AUTO.GUNNER ? ok('combat') : null);   // GUNNER page hidden: COMBAT
  if (op === 'TURRET' && AUTO.TURRET) return ok(AUTO.TURRET) || ok('combat');
  if (role === 'CREW' && noMode && AUTO.CREW !== undefined) return ok(AUTO.CREW);
  if (op && op !== 'INACTIVE' && AUTO[op] !== undefined) return ok(AUTO[op]);
  if (loco === 'SEATED') return ok(AUTO.SEATED);
  return null;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { scFlags, scWantedPage, scGunner, scTabs, scMinePlace, scPlaceKey, scSystem }; else { root.scMinePlace = scMinePlace; root.scPlaceKey = scPlaceKey; root.scSystem = scSystem; root.scTabs = scTabs; root.scFlags = scFlags; root.scWantedPage = scWantedPage; }
})(typeof window !== 'undefined' ? window : this);
