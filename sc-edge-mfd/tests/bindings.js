const k=require('../keys');
const b=k.loadBindings(process.argv[2] || 'C:/Program Files/Roberts Space Industries/StarCitizen','LIVE',require('path').join(__dirname, '..', 'cache'));
console.log('actions',Object.keys(b.actions).length,'overrides',b.overrides);
for(const n of ['v_toggle_landing_system','v_toggle_qdrive_engagement','v_power_toggle','v_lights','v_flightready','v_master_mode_cycle_long','v_toggle_mining_mode','v_salvage_toggle_fire_left','v_weapon_countermeasure_decoy_launch','v_invoke_ping','mobiglas','emote_wave','v_ifcs_toggle_esp']){const a=b.actions[n];console.log(n,JSON.stringify(a),'combo',JSON.stringify(k.parseCombo(a&&a.kb)),'hold',a&&k.holdFor(a.mode,b.modes));}
