// PINS as you see it: the list, one pin's settings, and DIRECTIONS. Used by the PINS page and by the slide-over MFD.
// Pins(box, { S: () => live state, toast(text, good) }) -> { update() }.   GPL-3.0-or-later, see LICENSE.
(function (root) {
'use strict';
const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"'`]/g, c => '&#' + c.charCodeAt(0) + ';');
const TYPES = [['ship', 'SHIP', '▲'], ['vehicle', 'VEHICLE', '◆'], ['rock', 'ROCK', '⬢'], ['cave', 'CAVE', '∩'], ['pin', 'OTHER', '●']], sign = t => (TYPES.find(x => x[0] === t) || TYPES[4])[2];
const far = m => m === null || m === undefined ? '' : m < 1000 ? Math.round(m) + ' m' : m < 1e5 ? (m / 1000).toFixed(1) + ' km' : m < 1e9 ? Math.round(m / 1000).toLocaleString('en-US') + ' km' : (m / 1e9).toFixed(2) + ' million km';
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60e3)); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 2880 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; };
const time = s => s < 90 ? s + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h', cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const CSS = `.pinsui{flex:1;min-height:0;height:100%;display:flex;flex-direction:column;gap:8px;overflow-y:auto;scrollbar-width:none;touch-action:none;font-style:normal;text-transform:none;letter-spacing:.02em;color:var(--txt);font-size:16px}.pinsui::-webkit-scrollbar{display:none}.pinsui>*{flex:none}
.pinsui .pb{border:1px solid var(--acc);color:var(--acc);border-radius:6px;padding:0 16px;min-height:50px;display:flex;align-items:center;justify-content:center;text-align:center;font-weight:700;font-size:15px;letter-spacing:.06em;cursor:pointer}.pinsui .pb.on{background:var(--acc);color:#05090d}.pinsui .pb.main{background:color-mix(in srgb,var(--acc) 18%,transparent)}.pinsui .pb.bad{border-color:var(--bad);color:var(--bad)}.pinsui .pb.busy{opacity:.5}
.pinsui .r{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.pinsui .g{flex:1;min-width:0}.pinsui .d{color:#c3d4dc;font-size:15px;line-height:1.35}.pinsui .card{border:1px solid color-mix(in srgb,var(--acc) 35%,transparent);border-radius:6px;padding:8px 10px}.pinsui .nm{font-size:20px;font-weight:700;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pinsui .ls{display:grid;grid-template-columns:repeat(auto-fill,minmax(400px,1fr));gap:8px}.pinsui .sg{font-size:24px;width:30px;text-align:center;color:var(--acc)}.pinsui .kp{border:1px solid var(--ok);color:var(--ok);border-radius:4px;font-size:11px;padding:1px 5px;margin-left:6px}
.pinsui .abc{display:grid;grid-template-columns:repeat(10,1fr);gap:5px}.pinsui .abc .pb{min-height:46px;padding:0;font-size:18px;border-color:color-mix(in srgb,var(--acc) 40%,transparent);color:#fff}.pinsui .in{border:1px solid var(--acc);border-radius:6px;padding:10px 12px;font-size:22px;color:#fff;min-height:50px}
.pinsui .way{display:flex;gap:22px;align-items:center;flex-wrap:wrap}.pinsui .way svg{width:190px;height:190px;flex:none}.pinsui .txt{flex:1 1 180px;min-width:0}.pinsui .way svg.radar{width:440px;height:395px;margin-left:auto}@media(max-width:1000px){.pinsui .way{gap:12px;flex-wrap:nowrap}.pinsui .way svg{width:150px;height:150px}.pinsui .way svg.radar{width:320px;height:287px}.pinsui .turn{font-size:21px}.pinsui .bigd{font-size:40px}}.pinsui .bigd{font-size:52px;line-height:1.05;font-weight:700;color:#fff}.pinsui .turn{font-size:26px;color:var(--acc)}.pinsui .warn{color:#ffcf6a}`;
root.Pins = function (box, o) {
  if (!document.getElementById('pinscss')) { const s = document.createElement('style'); s.id = 'pinscss'; s.textContent = CSS; document.head.append(s); }
  let L = null, ver = null, busy = false, saving = false, view = 'list', id = '', name = '', arm = '', html = '', at = 0, drawn = 0, down = null, help = false;
  const S = () => o.S() || {}, pin = () => L && L.pins.find(p => p.id === id);
  let going = null;   // a load after a change must not settle for one that started before it: wait for that, then ask again
  async function load() { while (going) await going; going = load1(); try { await going; } finally { going = null; } }
  async function load1() { busy = true; at = Date.now(); ver = (S().log || {}).pins; try { const r = await fetch('/api/pins', { cache: 'no-store' }); if (r.ok) L = await r.json(); } catch { } busy = false; draw(); }
  async function post(b) { let r; try { r = await (await fetch('/api/pins', { method: 'POST', headers: { 'x-mfd': '1' }, body: JSON.stringify(b) })).json(); } catch { r = { ok: false, message: 'Panel service not running' }; } if (r.message) o.toast(r.message, r.ok); await load(); return r; }
  const b = (act, text, cls, extra) => `<div class="pb ${cls || ''}" data-p="${act}" ${extra || ''}>${text}</div>`;
  function list() {
    const p = L.pins, g = S().guide;
    return `<div class="r">${b('drop', saving ? 'SAVING…' : '+ LEAVE A PIN HERE', 'main' + (saving ? ' busy' : ''))}${g ? b('show', 'DIRECTIONS TO ' + esc(g.name), 'on') : ''}${L.canUndo ? b('undelete', 'UNDO DELETE') : ''}<span class="g"></span>${b('reading', 'READ POSITION: ' + (L.reading ? 'ON' : 'OFF'), L.reading ? 'on' : '')}${b('help', '?')}</div>
      ${help ? `<div class="card d"><b>READ POSITION</b> reads the numbers the game writes in its top right corner. Turn those on in the game: open the console with the ~ key, type <b>r_DisplayInfo 2</b>, press Enter (0 turns them off; you may need to do it again after a restart). The panel looks only while you follow or leave a pin with the game in front, only at that corner, and never saves or sends the picture.<br>With it OFF, the panel types /showlocation in the chat instead: fine in space, but on a planet it can't give a lasting spot by itself, because planets turn.<br><b>Pins are wiped 30 minutes after you leave the server</b> they were made on. KEEP makes one permanent.</div>` : ''}
      ${p.length ? `<div class="ls">${p.map(x => `<div class="card r"><span class="sg">${sign(x.type)}</span><div class="g"><div class="nm">${esc(x.name)}${x.keep ? '<span class="kp">KEPT</span>' : ''}</div><div class="d">${esc([x.near, x.sys && cap(x.sys), ago(x.t)].filter(Boolean).join(' · '))}${x.rough ? ' <span class="warn">· rough</span>' : ''}</div></div>${b('go', 'GO', 'main', `data-id="${esc(x.id)}"`)}${b('edit', 'EDIT', '', `data-id="${esc(x.id)}"`)}</div>`).join('')}</div>`
        : '<div class="card d">No pins yet. LEAVE A PIN saves where you are: your parked ship, a rock you can\'t break yet, a cave. GO shows the way back.</div>'}
      ${L.waiting ? `<div class="d">${L.waiting} pin${L.waiting > 1 ? 's' : ''} from another server: wiped in ${L.wipeMin} min unless you go back there.</div>` : ''}`;
  }
  function edit() {
    const p = pin(); if (!p) { view = 'list'; return list(); }
    return `<div class="r"><div class="in g">${esc(name)}▏</div>${b('done', 'DONE', 'main')}</div><div class="r">${TYPES.map(t => b('type', t[2] + ' ' + t[1], p.type === t[0] ? 'on' : '', `data-v="${t[0]}"`)).join('')}<span class="g"></span>${b('keep', p.keep ? 'KEEP: ON' : 'KEEP: OFF', p.keep ? 'on' : '')}${b('del', arm === p.id ? 'TAP AGAIN' : 'DELETE', 'bad')}</div>
      <div class="abc">${[...'1234567890QWERTYUIOPASDFGHJKL-ZXCVBNM'].map(c => b('key', c, '', `data-v="${c}"`)).join('')}${b('key', 'SPACE', '', 'data-v=" "')}${b('key', '⌫', '', 'data-v="<"')}${b('clear', 'CLEAR')}</div>
      <div class="d">${p.keep ? 'Kept until you delete it, on every server.' : 'Wiped 30 minutes after you leave this server. KEEP makes it permanent: good for caves; a ship or rock is only there on this server.'}</div>`;
  }
  // the arrow points where to turn; in space the dot also goes up and down
  function arrow(g) {
    if (g.side === undefined) return ''; const c = Math.abs(g.side) < 6 && Math.abs(g.up || 0) < 6 ? 'var(--ok)' : 'var(--acc)';
    if (g.up === undefined) return `<svg viewBox="-100 -100 200 200"><circle r="94" fill="none" stroke="color-mix(in srgb,var(--acc) 40%,transparent)" stroke-width="3"/><path d="M0 -94V-80" stroke="#fff" stroke-width="4"/><path transform="rotate(${g.side})" d="M0 -72L42 52L0 26L-42 52Z" fill="${c}"/></svg>`;
    const k = v => Math.max(-1, Math.min(1, v / 60)) * 78; return `<svg viewBox="-100 -100 200 200"><circle r="94" fill="none" stroke="color-mix(in srgb,var(--acc) 40%,transparent)" stroke-width="3"/><path d="M-94 0H94M0 -94V94" stroke="color-mix(in srgb,var(--acc) 40%,transparent)" stroke-width="2"/><circle r="12" fill="none" stroke="#fff" stroke-width="2"/><circle cx="${k(g.side)}" cy="${-k(g.up)}" r="14" fill="${c}"/></svg>`;
  }
  // the radar, in your ship's colours (--acc, the pin --acc2) and drawn like the one in the cockpit: a disc seen from behind and above, you in the middle, what you face is up. The pin is a
  // dot on a line down to the disc: above it = above you, under it = below you. The range steps with the distance (shown below, right).
  let look = 'both', now3 = null, want3 = null, timer = null; try { look = localStorage.getItem('pins.show') || 'both'; } catch { }
  const R = 150, TS = Math.sin(.65), TC = Math.cos(.65), CAM = 5.3 * R, BL = o => `color-mix(in srgb,var(--acc) ${Math.round(o * 100)}%,transparent)`, RANGE = [200, 500, 1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5];
  const at3 = (x, y, z) => { const k = CAM / (CAM + y * TC - z * TS); return [Math.round(x * k * 10) / 10, Math.round(-(y * TS + z * TC) * k * 10) / 10]; }, pol = (r, deg) => at3(r * Math.sin(deg * Math.PI / 180), r * Math.cos(deg * Math.PI / 180), 0);
  const arc = (r, from, to) => { let d = ''; for (let i = from; i <= to; i += 5) d += (d ? 'L' : 'M') + pol(r, i).join(' '); return d; }, span = g => RANGE.find(r => g.dist <= r) || 1e5;
  const DISC = (() => {
    let ticks = '', big = ''; for (let i = 0; i < 360; i += 5) { const t = `M${pol(R * (i % 30 ? .95 : .9), i).join(' ')}L${pol(R, i).join(' ')}`; if (i % 30) ticks += t; else big += t; }
    const edge = d => `M${pol(R * .27, d).join(' ')}L${pol(R * .88, d).join(' ')}`;
    return `<defs><radialGradient id="pinrad" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${R}"><stop offset="0" stop-color="color-mix(in srgb,var(--acc) 7%,#03080d)" stop-opacity=".9"/><stop offset="1" stop-color="color-mix(in srgb,var(--acc) 30%,#03080d)" stop-opacity=".9"/></radialGradient></defs><path d="${arc(R, 0, 360)}Z" fill="url(#pinrad)" stroke="${BL(.9)}" stroke-width="1.6"/>
      <path d="${arc(R * .88, -50, 50)}L${at3(0, 0, 0).join(' ')}Z" fill="${BL(.13)}"/><path d="${edge(-50)}${edge(50)}" stroke="${BL(.6)}" stroke-width="1.6"/><path d="${arc(R * .95, 0, 360)}${arc(R * .88, 0, 360)}" fill="none" stroke="${BL(.4)}"/><path d="${arc(R * .5, 0, 360)}" fill="none" stroke="${BL(.25)}"/><path d="${arc(R * .27, 0, 360)}" fill="none" stroke="${BL(.6)}" stroke-width="1.4"/>
      <path d="M${pol(R, -90).join(' ')}L${pol(R, 90).join(' ')}M${pol(R, 180).join(' ')}L0 0" stroke="${BL(.3)}"/><path d="${ticks}" stroke="${BL(.45)}"/><path d="${big}" stroke="color-mix(in srgb,var(--acc) 65%,#fff)" stroke-width="2"/>`;
  })();
  function aim(g) {   // [right, ahead, up] on the disc, or null when the direction isn't known
    if (g.side === undefined || g.dist === undefined) return null; const s = g.side * Math.PI / 180, u = g.up !== undefined ? g.up * Math.PI / 180 : Math.atan2(g.high || 0, g.dist || 1), r = Math.min(1, Math.hypot(g.dist, g.up === undefined ? g.high || 0 : 0) / span(g)) * R;
    return [r * Math.cos(u) * Math.sin(s), r * Math.cos(u) * Math.cos(s), r * Math.sin(u)];
  }
  function radar(g) {
    return `<svg class="radar" data-p="look" viewBox="-170 -160 340 320">${DISC}<g class="under"></g><path d="M0 -8L6 5H-6Z" fill="#fff"/><g class="over"></g>
      <g fill="var(--acc)" font-size="19" font-weight="600"><text x="-28" y="153" text-anchor="end">${g.head !== undefined ? g.head + 'º' : ''}</text><text x="28" y="153">${far(span(g))}</text></g>${g.side === undefined ? '<text y="-125" text-anchor="middle" font-size="15" fill="#ffcf6a">direction not read yet</text>' : ''}</svg>`;
  }
  function paint() {
    const s = box.querySelector('.radar'); if (!s) return; const u = s.querySelector('.under'), v = s.querySelector('.over'); if (!now3) { u.innerHTML = v.innerHTML = ''; return; }
    const [x, y, z] = now3, f = at3(x, y, 0), p = at3(x, y, z), on = y / (Math.hypot(x, y, z) || 1) > .994, c = on ? 'var(--ok)' : 'var(--acc2,#ffb347)', az = Math.atan2(x, y) * 180 / Math.PI, m = [pol(R * 1.03, az - 4), pol(R * 1.03, az + 4), pol(R * 1.12, az)].map(q => q.join(' ')).join('L');
    const pic = `<path d="M${m}Z" fill="${c}"/><ellipse cx="${f[0]}" cy="${f[1]}" rx="6" ry="3.6" fill="none" stroke="${c}" stroke-width="1.5"/><path d="M${f[0]} ${f[1]}L${p[0]} ${p[1]}" stroke="${c}" stroke-width="2" ${z < 0 ? 'stroke-dasharray="4 4" opacity=".7"' : ''}/><circle class="dot" cx="${p[0]}" cy="${p[1]}" r="6.5" ${z < 0 ? `fill="#05090d" stroke="${c}" stroke-width="2.5"` : `fill="${c}" stroke="#05090d" stroke-width="1"`}/>`;
    u.innerHTML = z < 0 ? pic : ''; v.innerHTML = z < 0 ? '' : pic;
  }
  function glide(g) {
    want3 = g ? aim(g) : null; if (!want3) { now3 = null; paint(); return; } if (!now3) now3 = want3.slice(); paint(); if (timer) return;
    timer = setInterval(() => { if (!now3 || !want3 || !box.isConnected || !box.querySelector('.radar')) { clearInterval(timer); timer = null; return; } let far3 = 0; now3 = now3.map((a, i) => { const d = want3[i] - a; far3 = Math.max(far3, Math.abs(d)); return a + d * .18; }); if (far3 < .3) { now3 = want3.slice(); clearInterval(timer); timer = null; } paint(); }, 50);
  }
  const WHY = { front: 'The game is not in front, so its corner can\'t be read.', unreadable: 'Can\'t read the corner: type r_DisplayInfo 2 in the console (~ key), or the background is too busy right now.', helper: 'The position reader did not start.' };
  function guide() {
    const g = S().guide; if (!g) return `<div class="r">${b('list', '◂ PINS')}</div><div class="card d">Starting…</div>`;
    const turn = []; if (g.side !== undefined) { turn.push(Math.abs(g.side) < 6 ? 'straight ahead' : `turn ${g.side > 0 ? 'right' : 'left'} ${Math.abs(g.side)}°`); if (g.up !== undefined && Math.abs(g.up) >= 6) turn.push(`${g.up > 0 ? 'up' : 'down'} ${Math.abs(g.up)}°`); }
    const jump = (g.jump || []).map((j, i) => `<div class="card"><div class="d">${i ? 'NEXT BEST' : 'SEARCH THIS IN THE STAR MAP AND JUMP'}</div><div class="nm">${esc(j.name)}</div>${j.dist !== null ? `<div>then ${j.brg !== null ? 'heading ' + j.brg + '°, ' : ''}${far(j.dist)}${j.clear === false ? ' <span class="warn">the long way around the planet</span>' : ''}</div>` : '<div class="d">No jump point known near it.</div>'}</div>`).join('');
    return `<div class="r">${b('list', '◂ PINS')}<div class="g nm">${sign(g.type)} ${esc(g.name)}</div>${g.reading ? '' : b('live', 'TURN ON LIVE DIRECTIONS', 'main') + b('update', 'UPDATE LOCATION')}${b('stop', 'STOP', 'bad')}</div>
      ${g.arrived ? '<div class="card bigd" style="color:var(--ok)">YOU ARE THERE</div>' : ''}${g.mode === 'system' ? `<div class="card nm">This pin is in the ${esc(cap(g.to))} system: go there first.</div>` : ''}
      ${g.jumping ? `<div class="card nm">In quantum travel${g.toGo !== undefined ? (g.toGo > 0 ? ': drop out in ' + far(g.toGo) : ': DROP OUT NOW') : ''}</div>` : ''}
      ${g.dist !== undefined && !g.jumping ? `<div class="way">${look !== 'radar' ? `<div class="arw" data-p="look">${arrow(g)}</div>` : ''}<div class="txt"><div class="bigd">${far(g.dist)}</div><div class="turn">${[g.brg !== undefined && g.brg !== null ? 'steer ' + g.brg + '°' : '', ...turn].filter(Boolean).map(x => `<span style="white-space:nowrap">${x}</span>`).join(' · ')}</div><div class="d">${[g.head !== undefined ? 'you face ' + g.head + '°' : '', Math.abs(g.high || 0) > 30 ? `the pin is ${far(Math.abs(g.high))} ${g.high > 0 ? 'higher' : 'lower'}` : '', g.eta && g.eta < 10800 ? 'about ' + time(g.eta) : '', g.closing ? (g.closing > 0 ? 'getting closer' : 'getting further away') : ''].filter(Boolean).join(' · ')}</div>${g.blocked ? `<div class="warn">${esc(g.blocked)} is in the way: distance is around it.</div>` : ''}</div>${look !== 'arrow' ? radar(g) : ''}</div>` : ''}
      ${g.mode === 'where' && !g.jumping ? g.age !== null && g.age !== undefined ? '<div class="card d">The pin is on another planet or moon. Jump there first: the directions start when you arrive.</div>' : `<div class="card d">Your own position isn't known yet. ${g.reading ? 'Waiting for the numbers in the corner of the game.' : 'Tap TURN ON LIVE DIRECTIONS (needs r_DisplayInfo 2 in the game console), or UPDATE LOCATION for one fix.'}</div>` : ''}
      ${g.trouble ? `<div class="card warn">${WHY[g.trouble] || WHY.helper}</div>` : ''}${g.jumping ? '' : jump}
      ${g.pass ? `<div class="card"><div class="d">CLOSER: DROP OUT ON THE WAY</div><div>Jump ${g.pass.from ? 'from <b>' + esc(g.pass.from) + '</b> ' : ''}to <b>${esc(g.pass.to)}</b> and drop out with <b>${far(g.pass.left)}</b> left. That is ${far(g.pass.miss)} from the pin.</div></div>` : ''}
      ${g.map ? `<div class="d">Star map numbers: ${g.map[0]}° · ${g.map[1]}° · ${(g.map[2] / 1e9).toFixed(2)} million km from the sun</div>` : ''}${g.rough ? '<div class="warn">This pin was saved without r_DisplayInfo 2 near a planet that turns: the spot is only rough.</div>' : ''}
      ${g.age !== null && g.age !== undefined ? `<div class="d">Position ${g.est ? 'worked out from speed and heading, last checked' : 'read'} ${g.age < 5 ? 'just now' : time(g.age - g.age % 5) + ' ago'}</div>` : ''}`;
  }
  function draw() {
    if (!box.isConnected || down) return; drawn = Date.now(); const h = !L ? '<div class="card d">Loading…</div>' : L.off ? '<div class="card d">PINS is switched off (customizer, Options).</div>' : view === 'edit' ? edit() : view === 'guide' ? guide() : list();
    if (h !== html) { html = h; const top = box.scrollTop; box.innerHTML = h; box.scrollTop = top; } glide(view === 'guide' ? S().guide : null);
  }
  async function tap(d) {
    const a = d.p; if (a !== 'del') arm = '';
    if (a === 'drop') { if (saving) return; saving = true; draw(); const r = await post({ op: 'drop' }); saving = false; if (r.ok && r.id) { id = r.id; view = 'edit'; name = (pin() || {}).name || ''; } }
    else if (a === 'go') { id = d.id; const r = await post({ op: 'guide', id }); if (r.ok) view = 'guide'; }
    else if (a === 'look') { look = { both: 'radar', radar: 'arrow', arrow: 'both' }[look] || 'both'; try { localStorage.setItem('pins.show', look); } catch { } }   // tap either one: both > radar only > arrow only
    else if (a === 'show') view = 'guide'; else if (a === 'list') view = 'list'; else if (a === 'help') help = !help;
    else if (a === 'stop') { view = 'list'; await post({ op: 'stop' }); }
    else if (a === 'update') { const r = await post({ op: 'update' }); if (r.ok) o.toast('Location updated', true); }
    else if (a === 'live') { await post({ op: 'reading', on: true }); o.toast('On. The game needs r_DisplayInfo 2 (console, ~ key)', true); }
    else if (a === 'reading') await post({ op: 'reading', on: !L.reading });
    else if (a === 'edit') { id = d.id; name = (pin() || {}).name || ''; view = 'edit'; }
    else if (a === 'key') name = d.v === '<' ? name.slice(0, -1) : (name + (/[A-Z]$/i.test(name) ? d.v.toLowerCase() : d.v)).slice(0, 40); else if (a === 'clear') name = '';
    else if (a === 'done') { const p = pin(); if (p && name.trim() && name.trim() !== p.name) { const r = await post({ op: 'name', id, name }); if (!r.ok) return draw(); } view = 'list'; }
    else if (a === 'type') { const was = (pin() || {}).name, r = await post({ op: 'type', id, type: d.v }); if (r.ok && name === was) name = (pin() || {}).name || name; }
    else if (a === 'keep') await post({ op: 'keep', id, on: !(pin() || {}).keep });
    else if (a === 'del') { if (arm !== id) { arm = id; setTimeout(() => { if (arm === id) { arm = ''; draw(); } }, 4000); } else { arm = ''; view = 'list'; await post({ op: 'del', id }); } }
    else if (a === 'undelete') await post({ op: 'undelete' });
    draw();
  }
  // touch: counts when the finger lifts where it went down; sliding scrolls
  box.addEventListener('pointerdown', e => { e.stopPropagation(); if (down) return; down = { id: e.pointerId, y: e.clientY, x: e.clientX, top: box.scrollTop, el: e.target.closest('[data-p]') }; try { box.setPointerCapture(e.pointerId); } catch { } });
  box.addEventListener('pointermove', e => { if (!down || e.pointerId !== down.id) return; const dy = e.clientY - down.y; if (Math.hypot(dy, e.clientX - down.x) > 12) down.moved = true; if (down.moved) box.scrollTop = down.top - dy; });
  const up = (e, cancel) => { if (!down || e.pointerId !== down.id) return; const d = down; down = null; if (!cancel && !d.moved && d.el) tap({ ...d.el.dataset }); else draw(); };
  box.addEventListener('pointerup', e => { e.stopPropagation(); up(e); }); box.addEventListener('pointercancel', e => up(e, true)); box.addEventListener('lostpointercapture', e => up(e, true));
  if (S().guide) view = 'guide'; load();
  return { update() { const v = (S().log || {}).pins; if (!busy && (v !== ver || Date.now() - at > 30000) && Date.now() - at > 500) load(); else if (view === 'guide' || Date.now() - drawn > 1000) draw(); }, following: () => view === 'guide' && !!S().guide && !S().guide.arrived };
};
})(window);
