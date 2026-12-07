// Edge Board page logic. Talks to edge_board.py through WebKit's message handler (no network server).
const send = (action, arg, touch, ptype) => {
  try { window.webkit.messageHandlers.edge.postMessage({ action, arg, touch: !!touch, ptype: ptype || null }); } catch (e) { /* plain browser preview */ }
};
const $ = id => document.getElementById(id);
let CONF = null;
// Extension points for private add-ons (addons.local/): they register pages, Games-menu cards and hooks here.
const EB = window.EdgeBoard = { send, $, pages: {}, games: [], gotoHandlers: [], dockHooks: [], confHooks: [], running: {}, manual: null };

drawIcons();

// ---- clock (runs locally every second)
function tickClock() {
  const d = new Date();
  const h24 = CONF && CONF.clock_24h;
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  if (!h24) h = h % 12 || 12;
  $('clock').firstChild.nodeValue = (h24 ? String(h).padStart(2, '0') : h) + ':' + String(d.getMinutes()).padStart(2, '0');
  $('secs').textContent = ':' + String(d.getSeconds()).padStart(2, '0');
  $('ampm').textContent = h24 ? '' : ampm;
  $('dow').textContent = d.toLocaleDateString('en-US', { weekday: 'long' });
  $('day').textContent = d.getDate();
  $('mon').textContent = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}
setInterval(tickClock, 1000); tickClock();

// ---- layout: hide what's switched off, adapt to the board width (Discord docked = 2/3 width)
function applyConf(conf, docked) {
  CONF = conf;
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
  const width = window.innerWidth;
  document.body.classList.toggle('narrow', width < 2000 && width >= 1000);
  document.body.classList.toggle('tiny', width < 1000);
  const wasDocked = $('btn-dock').classList.contains('on');
  $('btn-dock').classList.toggle('on', !!docked);
  if (wasDocked !== !!docked) EB.dockHooks.forEach(f => { try { f(!!docked); } catch (e) { console.error(e); } });
  $('dock-lbl').textContent = docked ? 'Undock' : 'Dock';
  buildLaunchers(conf.launchers || []);
  EB.confHooks.forEach(f => { try { f(conf, docked); } catch (e) { console.error(e); } });
}

let launcherKey = '';
function buildLaunchers(list) {
  const key = JSON.stringify(list);
  if (key === launcherKey) return;
  launcherKey = key;
  const g = $('b-launchers');
  g.innerHTML = '';
  for (const app of list) {
    const btn = document.createElement('button');
    btn.dataset.act = 'launch'; btn.dataset.arg = app.name;
    btn.innerHTML = '<span class="ico" data-ico="' + (app.icon || 'app') + '"></span><em></em>';
    btn.querySelector('em').textContent = app.name;
    g.appendChild(btn);
  }
  drawIcons(g);
}

// ---- data from Python
const fmt = (v, s = '') => (v === null || v === undefined) ? '--' : Math.round(v) + s;
function bar(id, pct, hot) { const e = $(id); e.style.width = Math.max(0, Math.min(100, pct || 0)) + '%'; e.classList.toggle('hot', !!hot); }

window.edgeUpdate = (d) => {
  if (d.conf) applyConf(d.conf, d.discord_docked);
  const s = d.sensors || {};
  if (s.cpu) {
    $('cpu-temp').textContent = fmt(s.cpu.temp); $('cpu-load').textContent = fmt(s.cpu.load, '%');
    $('cpu-ccd').textContent = fmt(s.cpu.ccd1, '°') + ' / ' + fmt(s.cpu.ccd2, '°');
    bar('cpu-bar', s.cpu.load, s.cpu.temp >= 90);
  }
  if (s.gpu) {
    $('gpu-temp').textContent = fmt(s.gpu.temp); $('gpu-load').textContent = fmt(s.gpu.load, '%');
    $('gpu-vram').textContent = (s.gpu.vram_used / 1024).toFixed(1) + ' / ' + Math.round(s.gpu.vram_total / 1024) + ' GB';
    $('gpu-pwr').textContent = fmt(s.gpu.power, ' W') + ' / ' + fmt(s.gpu.fan, '%');
    bar('gpu-bar', s.gpu.load, s.gpu.temp >= 83);
  }
  if (s.ram) {
    $('ram-used').textContent = s.ram.used + ' / ' + Math.round(s.ram.total) + ' GB';
    $('ram-temp').textContent = fmt(s.ram.temp, '°C');
    bar('ram-bar', 100 * s.ram.used / s.ram.total, false);
  }
  $('nvme-temp').textContent = fmt(s.nvme, '°C');
  if (d.audio) window.edgeAudio(d.audio);
  showWeather(d.weather);
};

window.edgeAudio = (a) => {
  $('vol-pct').textContent = a.muted ? 'Muted' : (a.volume === null ? '--' : a.volume + '%');
  const mute = $('btn-mute'); mute.classList.toggle('alert', !!a.muted);
  icon(mute.querySelector('.ico'), a.muted ? 'volmute' : 'vol');
  const mic = $('btn-mic'); mic.classList.toggle('alert', !!a.mic_muted);
  icon(mic.querySelector('.ico'), a.mic_muted ? 'micoff' : 'mic');
  $('mic-lbl').textContent = a.mic_muted ? 'Mic off' : 'Mic on';
};

function showWeather(w) {
  if (!w || !w.current) {
    $('wx-temp').textContent = '--°';
    $('wx-desc').textContent = (CONF && CONF.weather && CONF.weather.lat) ? 'Weather loading…' : 'Set your town in settings';
    return;
  }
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

// ---- buttons: works with touch and mouse; touch also triggers "pointer return"
// Linux delivers one finger tap twice: as a touch, then as an emulated mouse click. Ignore that echo
// (a mouse/pen press within 800 ms of a touch), or toggles like Dock/Mute flip twice and look dead.
let lastTouch = 0;
document.addEventListener('pointerdown', (ev) => {
  if (ev.pointerType === 'touch') lastTouch = Date.now();
  else if (Date.now() - lastTouch < 800) return;
  const btn = ev.target.closest('button, [role=button]');
  if (!btn) { if (ev.pointerType === 'touch') send('tap', null, true); return; }
  btn.classList.add('pressed'); setTimeout(() => btn.classList.remove('pressed'), 180);
  if (ON_RELEASE.includes(btn.dataset.act)) { pending = { btn, id: ev.pointerId, touch: ev.pointerType === 'touch', type: ev.pointerType }; return; }
  if (btn.dataset.act === 'page') goto(btn.dataset.arg);
  send(btn.dataset.act, btn.dataset.arg || null, ev.pointerType === 'touch', ev.pointerType);
});
// Docking Discord resizes the board. If that happens while the finger is still down, the board never sees the
// finger lift and ignores the NEXT tap (Undock looked dead). So these buttons act when the finger lifts.
const ON_RELEASE = ['discord'];
let pending = null;
document.addEventListener('pointerup', (ev) => {
  if (!pending || ev.pointerId !== pending.id) return;
  const p = pending; pending = null;
  send(p.btn.dataset.act, p.btn.dataset.arg || null, p.touch, p.type);
});
document.addEventListener('pointercancel', (ev) => { if (pending && ev.pointerId === pending.id) pending = null; });
window.addEventListener('resize', () => CONF && applyConf(CONF, $('btn-dock').classList.contains('on')));

// ---- pages: 'board', 'games', 'pack' (a game panel pack, shown in its own separate view), plus add-on pages
let shownPage = null;
function showPage(p) {
  if (p !== shownPage) { shownPage = p; send('page_shown', p === 'pack' ? 'pack:' + (openPackId || '') : p); }
  document.body.classList.toggle('gamepage', p !== 'board');
  $('page-games').classList.toggle('hidden', p !== 'games');
  $('page-pack').classList.toggle('hidden', p !== 'pack');
  for (const [name, pg] of Object.entries(EB.pages)) {
    if (pg.el) pg.el.classList.toggle('hidden', p !== name);
    if (p === name && pg.onShow) pg.onShow(); else if (p !== name && pg.onHide) pg.onHide();
  }
}
function goto(arg) {
  arg = String(arg || 'board');
  if (arg === 'games') { EB.manual = 'games'; showPage('games'); drawGames(); return; }
  if (arg === 'board') { EB.manual = 'board'; showPage('board'); return; }
  for (const h of EB.gotoHandlers) { try { if (h(arg)) return; } catch (e) { console.error(e); } }
  EB.manual = 'board'; showPage('board');
}
EB.showPage = showPage; EB.goto = goto; EB.shown = () => shownPage;
EB.docked = () => $('btn-dock').classList.contains('on');
EB.setRunning = (id, on) => { EB.running[id] = !!on; $('btn-games').classList.toggle('on', Object.values(EB.running).some(Boolean)); };

// ---- game panel packs (installed in ~/.local/share/edge-board/games, same format as the Windows Edge Board)
let PACKS = [], openPackId = null;
function openPack(id) { openPackId = id; EB.manual = 'board'; showPage('pack'); }
window.edgePacks = (list) => {
  PACKS = list || [];
  for (const k of Object.keys(EB.running)) if (k.startsWith('pack:')) delete EB.running[k];
  for (const p of PACKS) EB.running['pack:' + p.id] = !!p.running;
  EB.setRunning('_', false);
  if (shownPage === 'games') drawGames();
};
window.edgePackOpened = (id) => { openPackId = id; if (shownPage !== 'pack') { EB.manual = 'board'; showPage('pack'); } };
window.edgePackClosed = (to) => { openPackId = null; if (shownPage === 'pack') goto(to === 'games' ? 'games' : 'board'); };
let toastT = 0;
window.edgeToast = (text) => { const t = $('toast'); t.textContent = text; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 2500); };
EB.toast = window.edgeToast;

// ---- Games menu: the normal board, add-on games, installed packs, and "+ Install games"
let GAMES_INFO = {}, gamesAsked = false;
window.edgeGamesInfo = (d) => { GAMES_INFO = d || {}; drawGames(); };
function gameCards() {
  const cards = [{ id: 'board', name: 'Edge Board', open: 'board', customize: 'board', ico: 'cpu',
    status: () => ({ running: false, text: 'Your normal board: clock, weather, PC stats, buttons' }) }];
  for (const g of EB.games) cards.push(g);
  for (const p of PACKS) cards.push({ id: 'pack-' + p.id, name: p.name, pack: p.id, customize: p.type === 'buttons' ? 'pack:' + p.id : null,
    ico: p.icon ? null : 'gamepad', img: p.icon,
    status: () => ({ running: !!p.running, text: !p.ok ? 'This panel has problems: open Game panels on your PC' : p.running ? 'Running' : 'Not running' }) });
  cards.push({ id: 'install', name: '+ Install games', manager: true, ico: 'plus',
    status: () => ({ running: false, text: 'Install, make, remove or share game panels (opens on your main screen)' }) });
  return cards;
}
function drawGames() {
  if (!gamesAsked) { gamesAsked = true; send('games_info'); }
  const box = $('games-list'), cards = gameCards();
  const key = cards.map(g => g.id + (g.img ? '*' : '')).join('|');
  if (box.dataset.key !== key) {
    box.dataset.key = key; box.innerHTML = '';
    for (const g of cards) {
      const c = document.createElement('div');
      c.className = 'gcard'; c.setAttribute('role', 'button'); c.id = 'game-' + g.id;
      if (g.pack) { c.dataset.act = 'open_pack'; c.dataset.arg = g.pack; }
      else if (g.manager) { c.dataset.act = 'games_manager'; c.classList.add('home'); }
      else { c.dataset.act = 'page'; c.dataset.arg = g.open; }
      c.innerHTML = (g.customize ? '<button class="gcust" data-act="customize" data-arg="' + g.customize + '"><span class="ico" data-ico="app"></span><em>Customize</em></button>' : '') +
        '<div class="gicon"></div><div class="gtext"><h2></h2><div class="gst"><i></i><span></span></div><div class="gopen">' +
        (g.manager ? 'Tap to open' : 'Tap to open the panel') + '</div></div>';
      c.querySelector('h2').textContent = g.name;
      if (g.ico) { c.classList.add('home'); c.querySelector('.gicon').innerHTML = '<span class="ico" data-ico="' + g.ico + '"></span>'; }
      if (g.img) c.querySelector('.gicon').style.backgroundImage = 'url(' + g.img + ')';
      box.appendChild(c);
    }
    drawIcons(box);
  }
  for (const g of cards) {
    const c = $('game-' + g.id), st = g.status(), info = GAMES_INFO[g.id] || {};
    if (info.icon && !c.dataset.icon) { c.dataset.icon = 1; c.querySelector('.gicon').style.backgroundImage = 'url(' + info.icon + ')'; }
    c.classList.toggle('running', st.running);
    c.querySelector('.gst span').textContent = st.text;
  }
}
EB.drawGames = drawGames;

// ---- add-ons: Python tells us which extra files to load (none in a plain install), then we say 'ready'
window.edgeAddons = (w) => {
  const css = (w && w.css) || [], js = (w && w.js) || [];
  for (const href of css) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
  let i = 0;
  const next = () => {
    if (i >= js.length) { send('ready'); return; }
    const s = document.createElement('script'); s.src = js[i++]; s.async = false;
    s.onload = next; s.onerror = () => { console.error('add-on not loaded: ' + s.src); next(); };
    document.body.appendChild(s);
  };
  next();
};
showPage('board');
send('hello');
if (!window.webkit) window.edgeAddons({});   // plain browser preview
