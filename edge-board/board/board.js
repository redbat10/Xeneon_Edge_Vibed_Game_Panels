// Edge Board page logic (Windows). Talks to server.js on 127.0.0.1 (poll /api/state, POST /api/act).
'use strict';
const $ = id => document.getElementById(id);
const send = (act, arg) => fetch('/api/act', { method: 'POST', headers: { 'x-eb': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ act, arg: arg ?? null }) })
  .then(r => r.json()).catch(() => ({ ok: false }));
let CONF = null, LAST = null;

drawIcons();

// ---- clock (runs locally every second)
function tickClock() {
  const d = new Date(), h24 = CONF && CONF.clock_24h;
  let h = d.getHours(); const ampm = h >= 12 ? 'PM' : 'AM';
  if (!h24) h = h % 12 || 12;
  $('clock').firstChild.nodeValue = (h24 ? String(h).padStart(2, '0') : h) + ':' + String(d.getMinutes()).padStart(2, '0');
  txt($('secs'), ':' + String(d.getSeconds()).padStart(2, '0'));
  txt($('ampm'), h24 ? '' : ampm);
  if (d.getDate() !== clockDay) {   // the date parts only change at midnight
    clockDay = d.getDate();
    $('dow').textContent = d.toLocaleDateString('en-US', { weekday: 'long' });
    $('day').textContent = d.getDate();
    $('mon').textContent = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }
}
let clockDay = -1;
// only touch what changed: every rewrite makes the browser work the whole page out again
function txt(el, v) { v = String(v); if (el._t !== v) { el._t = v; el.textContent = v; } }
setInterval(tickClock, 1000); tickClock();

// ---- size: the board is drawn for a screen 720 px tall (XENEON EDGE) and scaled to yours; game panels scale themselves
let zoomNow = 1;
function rescale() {
  let z = Math.max(0.4, Math.min(2.5, innerHeight / 720));
  if (innerWidth / z < 760) z = Math.max(0.3, innerWidth / 760);      // narrow screens: keep at least 760 design px across
  zoomNow = shown.startsWith('game:') ? 1 : z;
  document.documentElement.style.zoom = zoomNow;
  const gb = document.querySelector('.gbtns'); if (gb) gb.style.zoom = shown.startsWith('game:') ? z : 1;
}
const effWidth = () => innerWidth / (zoomNow || 1);
// ---- layout: hide what's switched off, adapt to the board width (Discord docked = 2/3 width)
let confKey = '';
function applyConf(conf, docked) {
  rescale();
  const key = JSON.stringify(conf) + docked + innerWidth + 'x' + innerHeight + shown;
  if (key === confKey) return; confKey = key; CONF = conf;
  document.documentElement.style.setProperty('--accent', conf.accent || '#ff8a1f');
  const w = conf.widgets || {};
  for (const k of ['cpu', 'gpu', 'memory']) $('t-' + k).classList.toggle('hidden', w[k] === false);
  $('t-clock').classList.toggle('hidden', w.clock === false && w.date === false && w.weather === false);
  $('clock').parentElement.classList.toggle('hidden', w.clock === false);
  $('date').classList.toggle('hidden', w.date === false);
  $('weather').classList.toggle('hidden', w.weather === false);
  $('buttons').classList.toggle('hidden', w.buttons === false);
  const b = conf.buttons || {};
  for (const k of ['volume', 'mic', 'media', 'discord_dock', 'games', 'launchers']) $('b-' + k).classList.toggle('hidden', b[k] === false);
  const W = effWidth();
  document.body.classList.toggle('narrow', W < 2000 && W >= 1300);
  document.body.classList.toggle('compact', W < 1300 && W >= 760);
  document.body.classList.toggle('tiny', W < 760);
  $('btn-dock').classList.toggle('on', !!docked);
  $('dock-lbl').textContent = docked ? 'Undock' : 'Dock';
  $('btn-gdock').classList.toggle('on', !!docked);                       // same Dock button on the game panel page
  $('gdock-lbl').textContent = docked ? 'Undock' : 'Dock';
  $('btn-gdock').classList.toggle('hidden', b.discord_dock === false);
  buildLaunchers(conf.launchers || []);
}
let launcherKey = '';
function buildLaunchers(list) {
  const key = JSON.stringify(list); if (key === launcherKey) return; launcherKey = key;
  const g = $('b-launchers'); g.innerHTML = '';
  for (const app of list) {
    const btn = document.createElement('button');
    btn.dataset.act = 'launch'; btn.dataset.arg = app.name;
    btn.innerHTML = '<span class="ico" data-ico="' + (app.icon || 'app') + '"></span><em></em>';
    btn.querySelector('em').textContent = app.name;
    g.appendChild(btn);
  }
  drawIcons(g);
}

// ---- live data
const fmt = (v, s = '') => (v === null || v === undefined || isNaN(v)) ? '--' : Math.round(v) + s;
function bar(id, pct, hot) { const e = $(id), v = 'scaleX(' + Math.round(Math.max(0, Math.min(100, pct || 0))) / 100 + ')'; if (e._v !== v) { e._v = v; e.style.transform = v; } e.classList.toggle('hot', !!hot); }
function update(d) {
  LAST = d; appsToPanel(d.apps); appStrip(d.apps); sensorsToPanel(d.sensors);
  applyConf(d.conf, d.docked);
  const s = d.sensors || {};
  if (s.cpu) {
    // no CPU temperature without a sensor reader: show the load as the big number instead of "--"
    const t = s.cpu.temp;
    txt($('cpu-temp'), t == null ? fmt(s.cpu.load) : fmt(t));
    txt($('cpu-temp').nextElementSibling, t == null ? '% load' : '°C');
    txt($('cpu-load'), fmt(s.cpu.load, '%'));
    txt($('cpu-ccd'), s.cpu.ccd1 == null ? 'n/a' : fmt(s.cpu.ccd1, '°') + ' / ' + fmt(s.cpu.ccd2, '°'));
    bar('cpu-bar', s.cpu.load, t >= 90);
  }
  if (s.gpu && s.gpu.temp != null) {
    txt($('gpu-temp'), fmt(s.gpu.temp)); txt($('gpu-load'), fmt(s.gpu.load, '%'));
    txt($('gpu-vram'), (s.gpu.vram_used / 1024).toFixed(1) + ' / ' + Math.round(s.gpu.vram_total / 1024) + ' GB');
    txt($('gpu-pwr'), fmt(s.gpu.power, ' W') + ' / ' + fmt(s.gpu.fan, '%'));
    bar('gpu-bar', s.gpu.load, s.gpu.temp >= 83);
  } else {   // reader closed / stopped sharing: don't leave the last reading up as if it were live
    for (const k of ['gpu-temp', 'gpu-load', 'gpu-vram', 'gpu-pwr']) txt($(k), '--');
    bar('gpu-bar', 0, false);
  }
  if (s.ram && s.ram.total) {
    txt($('ram-used'), s.ram.used.toFixed(1) + ' / ' + Math.round(s.ram.total) + ' GB');
    txt($('ram-temp'), s.ram.temp == null ? 'n/a' : fmt(s.ram.temp, '°C'));
    bar('ram-bar', 100 * s.ram.used / s.ram.total, false);
  } else { txt($('ram-used'), '--'); txt($('ram-temp'), '--'); bar('ram-bar', 0, false); }
  txt($('nvme-temp'), s.nvme == null ? 'n/a' : fmt(s.nvme, '°C'));
  const f = d.fps || {};   // FPS only while a game runs (PresentMon or HWiNFO)
  $('fps').classList.toggle('hidden', f.value == null || (CONF.widgets && CONF.widgets.fps === false));
  if (f.value != null) txt($('fps-v'), f.value);
  showAudio(d.audio || {});
  showWeather(d.weather);
  games(d.games || {});
}
function showAudio(a) {
  txt($('vol-pct'), a.muted ? 'Muted' : (a.volume == null ? '--' : a.volume + '%'));
  const mute = $('btn-mute'); mute.classList.toggle('alert', !!a.muted);
  icon(mute.querySelector('.ico'), a.muted ? 'volmute' : 'vol');
  const mic = $('btn-mic'); mic.classList.toggle('alert', !!a.mic_muted); mic.classList.toggle('off', a.mic_muted == null);
  icon(mic.querySelector('.ico'), a.mic_muted ? 'micoff' : 'mic');
  txt($('mic-lbl'), a.mic_muted == null ? 'No mic' : a.mic_muted ? 'Mic off' : 'Mic on');
}
let wxShown = '';
function showWeather(w) {
  if (!w || !w.current) {
    $('wx-temp').textContent = '--°';
    $('wx-desc').textContent = (CONF && CONF.weather && CONF.weather.lat != null) ? 'Weather loading…' : 'Set your town in settings';
    wxShown = ''; return;
  }
  if (wxShown === String(w.at)) return; wxShown = String(w.at);
  const c = w.current, [ico, words] = wmo(c.weather_code, c.is_day);
  icon($('wx-ico'), ico);
  $('wx-temp').textContent = Math.round(c.temperature_2m) + '°';
  $('wx-desc').textContent = words + (w.place ? ' · ' + w.place.split(',')[0] : '');
  const days = $('wx-days'); days.innerHTML = '';
  (w.daily && w.daily.time || []).slice(0, 3).forEach((t, i) => {
    const el = document.createElement('div');
    const name = i === 0 ? 'Today' : new Date(t + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' });
    el.innerHTML = '<b></b><span></span>';
    el.querySelector('b').textContent = Math.round(w.daily.temperature_2m_max[i]) + '° / ' + Math.round(w.daily.temperature_2m_min[i]) + '°';
    el.querySelector('span').textContent = name;
    days.appendChild(el);
  });
}

// ---- pages: 'board' | 'games' | 'game:<id>'
let shown = 'board', manual = null;   // manual = a Leave / pick that holds until the game starts or stops
const wasRunning = {};
function showPage(p) {
  shown = p; rescale(); confKey = '';
  document.body.classList.toggle('page', p !== 'board');
  $('page-games').classList.toggle('hidden', p !== 'games');
  $('page-game').classList.toggle('hidden', !p.startsWith('game:'));
  if (p === 'games') drawGames();
  if (p.startsWith('game:')) openGame(p.slice(5)); else { $('game-frame').removeAttribute('src'); }
}
async function openGame(id) {
  const g = (LAST && LAST.games || {})[id]; if (!g) return showPage('board');
  if (g.missing) { send('customize', 'games'); return showPage('games'); }   // e.g. SC panel not installed: open the Game panels page instead
  const f = $('game-frame'); if (f.dataset.game === id && f.getAttribute('src')) return;
  $('game-wait').classList.remove('hidden');
  await send('open_game', id);           // starts the game panel's own service if it isn't running
  if (shown !== 'game:' + id) return;    // you pressed Leave while it was starting: don't load it hidden
  f.dataset.game = id; f.src = g.panel_url;
  document.querySelector('.gbtns').classList.toggle('top', g.type !== 'url');   // button/page panels: Dock + Leave top-right
  f.onload = () => $('game-wait').classList.add('hidden');
}
function goto(arg) {
  manual = arg;
  showPage(arg === 'games' ? 'games' : arg === 'board' ? 'board' : 'game:' + arg);
}

// ---- Games menu: first card = the board itself, then one card per Windows game
function drawGames() {
  const box = $('games-list'), gs = (LAST && LAST.games) || {};
  const list = [{ id: 'board', name: 'Edge Board', board: true }].concat(Object.entries(gs).filter(([, g]) => g.enabled).map(([id, g]) => Object.assign({ id }, g)));
  if (box.dataset.key !== list.map(g => g.id).join()) {
    box.dataset.key = list.map(g => g.id).join(); box.innerHTML = '';
    for (const g of list) {
      const c = document.createElement('div');
      c.className = 'gcard'; c.setAttribute('role', 'button'); c.dataset.act = 'page'; c.dataset.arg = g.board ? 'board' : g.id; c.id = 'gcard-' + g.id;
      c.innerHTML = '<button class="gcust" data-act="customize" data-arg="' + g.id + '"><span class="ico" data-ico="app"></span><em>Customize</em></button>' +
        '<div class="gicon">' + (g.board ? '<span class="ico" data-ico="home"></span>' : '') + '</div>' +
        '<div class="gtext"><h2></h2><div class="gst"><i></i><span></span></div><div class="gopen"></div></div>';
      c.querySelector('h2').textContent = g.name;
      c.querySelector('.gopen').textContent = g.board ? (CONF && CONF.mode === 'icue' ? 'Tap to go back to iCUE' : 'Tap to go back to the board') : g.missing ? 'Tap to set it up (on your main screen)' : 'Tap to open the panel';
      box.appendChild(c);
    }
    drawIcons(box);
  }
  for (const g of list) {
    const c = $('gcard-' + g.id);
    if (g.board) { c.querySelector('.gst').innerHTML = '<span>' + (CONF && CONF.mode === 'icue' ? 'Hide this and show your iCUE widgets' : 'Your normal board: clock, weather, PC stats, buttons') + '</span>';
      c.querySelector('h2').textContent = CONF && CONF.mode === 'icue' ? 'iCUE' : 'Edge Board'; continue; }
    if (g.icon && !c.dataset.icon) { c.dataset.icon = 1; c.querySelector('.gicon').style.backgroundImage = 'url(' + g.icon + ')'; }
    c.classList.toggle('running', !!g.running); c.classList.toggle('missing', !!g.missing);
    c.querySelector('.gst span').textContent = g.missing ? g.missing : g.running ? 'Running · live info' : 'Not running';
  }
}
function games(gs) {
  let any = false;
  // the panel on screen was removed or switched off (Game panels page): back to the board
  if (shown.startsWith('game:') && !(gs[shown.slice(5)] && gs[shown.slice(5)].enabled)) { manual = null; showPage('board'); }
  for (const [id, g] of Object.entries(gs)) {
    if (!g.enabled) continue;
    any = any || g.running;
    if (wasRunning[id] !== undefined && g.running !== wasRunning[id]) {
      manual = null;                                              // game started/stopped: automatic again
      if (g.running && g.auto_open) showPage('game:' + id);
      else if (!g.running && shown === 'game:' + id) showPage('board');
    }
    wasRunning[id] = g.running;
  }
  $('btn-games').classList.toggle('on', any);                     // lit while a game runs
  if (shown === 'games') drawGames();
}

// ---- buttons (taps arrive as mouse events from the host window; a real mouse works the same)
document.addEventListener('pointerdown', ev => {
  const btn = ev.target.closest('button, [role=button]'); if (!btn || !btn.dataset.act) return;   // buttons with their own click handler (e.g. Back) skip this
  ev.stopPropagation();
  btn.classList.add('pressed'); setTimeout(() => btn.classList.remove('pressed'), 180);
  pending = { btn, id: ev.pointerId };
  if (btn.dataset.act !== 'discord') { fire(btn); pending = null; }
}, true);
// Dock resizes the board: act when the finger lifts, or the board misses the lift and ignores the next tap
let pending = null;
document.addEventListener('pointerup', ev => { if (pending && ev.pointerId === pending.id) { const p = pending; pending = null; if (ev.clientX >= 0) fire(p.btn);   // far off the board = the touch was cut off: no press
  } });
document.addEventListener('pointercancel', ev => { if (pending && ev.pointerId === pending.id) pending = null; });
function fire(btn) {
  const act = btn.dataset.act, arg = btn.dataset.arg || null;
  if (act === 'page') return goto(arg);
  send(act, arg).then(r => {
    if (r && r.audio) showAudio(r.audio);
    if (r && 'docked' in r && LAST) { LAST.docked = r.docked; applyConf(LAST.conf, r.docked); }
  });
}
window.addEventListener('resize', () => { rescale(); confKey = ''; LAST && update(LAST); });

let first = true, gotoDone = -1;   // -1: take the current request count on the first poll without acting on old ones
async function poll() {
  try {
    const r = await fetch('/api/state?dpr=' + devicePixelRatio + '&page=' + encodeURIComponent(shown) + '&goto_done=' + gotoDone, { cache: 'no-store', headers: { 'x-eb': '1' }, signal: AbortSignal.timeout(4000) });
    const d = await r.json(); update(d);
    if (d.goto && gotoDone > d.goto.n) gotoDone = d.goto.n;   // the service restarted (its counter began again at 0)
    if (gotoDone < 0) gotoDone = d.goto ? d.goto.n : 0;                                               // just loaded: never replay old requests
    else if (d.goto && d.goto.n > gotoDone) { gotoDone = d.goto.n; if (d.goto.page) goto(d.goto.page); }   // an iCUE widget asked for a page
  } catch { }
  if (first && LAST) { first = false; if (location.hash.length > 1) goto(location.hash.slice(1)); }   // #games / #starcitizen (previews, tests)
  setTimeout(poll, 1000);
}
poll();

// ---------- companion apps: the game panel in the frame may ask to dock an app YOU set up in settings
// Messages only count from the game panel frame. Panels can't add apps or start anything else.
let appsSent = '';
// where the open panel comes from: anything else that ends up in that frame is not listened to and told nothing
function frameOrigin() { try { return new URL($('game-frame').src).origin; } catch { return 'null'; } }
const mayAskApps = () => { const g = (LAST && LAST.games || {})[$('game-frame').dataset.game]; return !!g && g.type === 'url'; };   // panels with their own program (like Star Citizen's); a shared page or button panel may not start apps
function appsToPanel(apps, force) {
  const f = $('game-frame'), j = JSON.stringify(apps || {}); if (!f || !f.contentWindow || (!force && j === appsSent)) return;
  appsSent = j; f.contentWindow.postMessage({ type: 'eb-apps', apps: apps || {} }, frameOrigin());
}
window.addEventListener('message', async e => {
  const f = $('game-frame'); if (!f || e.source !== f.contentWindow || e.origin !== frameOrigin() || !e.data || typeof e.data !== 'object') return;
  if (e.data.type === 'eb-discord-home') {   // the panel wants the space Discord is docked in: only ever sends Discord back, never docks it
    if (!LAST || !LAST.docked) return;
    const r = await send('discord_home');
    if (r && 'docked' in r) { LAST.docked = r.docked; applyConf(LAST.conf, r.docked); }
    return;
  }
  if (!mayAskApps()) return;
  if (e.data.type === 'eb-apps?') return appsToPanel(LAST && LAST.apps, true);
  if (e.data.type === 'eb-app' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(String(e.data.id || ''))) {
    const r = await send('app', { id: e.data.id, do: ['dock', 'undock', 'toggle'].includes(e.data.do) ? e.data.do : 'toggle' });
    f.contentWindow.postMessage({ type: 'eb-app-result', id: e.data.id, result: r }, frameOrigin());
    const st = await send('apps'); if (st && st.apps) { if (LAST) LAST.apps = st.apps; appsToPanel(st.apps, true); }
  }
});

// CPU/GPU temperatures for the game panel's header (it can't read sensors itself)
function sensorsToPanel(s) {
  const f = $('game-frame'); if (!f || !f.contentWindow || !f.getAttribute('src') || !s) return;
  const cw = s.cpu && s.cpu.power, gw = s.gpu && s.gpu.power;   // power draw: CPU package + graphics card, in W (null if unknown)
  const msg = { type: 'eb-sensors', cpu: s.cpu ? s.cpu.temp : null, gpu: s.gpu ? s.gpu.temp : null,
    cpuW: cw ?? null, gpuW: gw ?? null, totalW: cw != null && gw != null ? cw + gw : null };
  const k = JSON.stringify(msg); if (k === sensorsSent && f === sensorsFrame) return;   // only when a value changed
  sensorsSent = k; sensorsFrame = f; f.contentWindow.postMessage(msg, frameOrigin());
}
let sensorsSent = '', sensorsFrame = null;
// a companion app docked across most of the Edge: the board is only a slim strip, so it shows a big Back button + the clock
function appStrip(apps) {
  const e = Object.entries(apps || {}).find(([, a]) => a.docked), on = !!(e && (e[1].size === 'most' || innerWidth < 520));
  document.body.classList.toggle('appstrip', on);
  let box = $('appstrip');
  if (!on) { if (box) box.remove(); return; }
  if (!box) {
    box = document.createElement('div'); box.id = 'appstrip';
    box.innerHTML = '<div class="as-time"></div><div class="as-date"></div><button class="as-back"><span class="as-arrow">◀</span><span>Back</span><small></small></button>';
    box.querySelector('.as-back').addEventListener('click', () => { send('app', { id: box.dataset.id, do: 'undock' }); appStrip({}); });   // full board right away
    document.body.appendChild(box);
  }
  box.dataset.id = e[0]; box.querySelector('small').textContent = e[1].back === 'home' ? e[1].name + ' goes back to its own spot' : e[1].name + ' waits behind the board';
  const n = new Date(); box.querySelector('.as-time').textContent = n.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  box.querySelector('.as-date').textContent = n.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}
