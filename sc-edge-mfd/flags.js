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
    gear: /DEPLOY/.test(st.gear || ''), vtol: /DEPLOY/.test(st.vtol || ''), lights: !!v.lights_enabled,
    pwr: !!pw.powerplants, pwrEng: !!pw.engines, pwrShd: !!(pw.shield_generators || pw.shield_emitters), pwrWpn: !!pw.weapons,
    modeNav: mm === 'NAVIGATION', modeScm: mm === 'SCM', qt: qt === 'ALIGNING' || qt === 'TRAVELING',
    decoupled: set.ifcs_coupled ? !set.ifcs_coupled.active : false, esp: !!(set.ifcs_esp && set.ifcs_esp.active),
    gsafe: !!(set.ifcs_g_safe && set.ifcs_g_safe.active), prox: !!(set.ifcs_proximity_assist && set.ifcs_proximity_assist.active),
    locked: /LOCKED$/.test(v.doors && v.doors.lock_state || '') && !/UNLOCKED/.test(v.doors.lock_state),
    lockKnown: /(UN)?LOCKED$/.test(v.doors && v.doors.lock_state || ''),
    doorsOpen: /OPENED$/.test(v.doors && v.doors.open_state || ''), doorsKnown: /(OPENED|CLOSED)$/.test(v.doors && v.doors.open_state || ''),
    gimbalLocked: !!(w.settings && w.settings.gimbals_locked), stagger: !!(w.settings && w.settings.staggered_fire),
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
// which page fits what you're doing (customizer > Auto pages); null = don't switch. Shared by the panel and the Stream Deck keys.
function scWantedPage(S, pages, AUTO) {
  const a = S.actor && S.actor.state || {};
  const loco = E(a.locomotion, 'ACTOR_LOCOMOTION_STATE_'), op = E(a.operator_mode, 'ACTOR_OPERATOR_MODE_');
  const ok = id => id && (pages || []).some(p => p.id === id && !p.hidden) ? id : null;   // set in the customizer; '' = don't switch
  AUTO = AUTO || {};
  if (loco === 'ON_FOOT' || loco === 'EVA') return ok(AUTO.ON_FOOT);
  if (op && op !== 'INACTIVE' && AUTO[op] !== undefined) return ok(AUTO[op]);
  if (loco === 'SEATED') return ok(AUTO.SEATED);
  return null;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { scFlags, scWantedPage }; else { root.scFlags = scFlags; root.scWantedPage = scWantedPage; }
})(typeof window !== 'undefined' ? window : this);
