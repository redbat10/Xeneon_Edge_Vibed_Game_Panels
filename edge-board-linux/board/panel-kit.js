// panel-kit.js: the small helper every game panel page can use. Load it with  <script src="/_/panel-kit.js"></script>
// Same API as the Windows Edge Board, so one panel works on both.
//
//   EdgePanel.press('ControlLeft+F1')          tap a key combo in the game (only reaches the game while it is in front)
//   EdgePanel.press('KeyF', 600)               hold it 600 ms (for "hold to ..." binds), 30-1500 ms
//   EdgePanel.state()                          -> Promise { id, name, running, process, fps }  (fps is null on Linux)
//   EdgePanel.onState(fn, everyMs = 2000)      call fn(state) now and every few seconds
//   EdgePanel.fit(designWidth, designHeight)   scale a fixed-size design to any touchscreen
//
// Key names are the browser's KeyboardEvent.code names: KeyA..KeyZ, Digit0..Digit9, F1..F12, Numpad0..Numpad9,
// ControlLeft, ShiftLeft, AltLeft (and Right), Space, Enter, Escape, Tab, ArrowUp, Home, PageUp, Insert, Delete, Minus, ...
// The full list: GAME-PANELS.md. Windows/Super keys are never sent.
'use strict';
window.EdgePanel = (function () {
  const base = location.pathname.split('/').slice(0, 2).join('/');   // "/<pack id>"
  async function press(keys, ms) {
    try {
      const r = await fetch(base + '/api/press', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keys, ms: ms || 100 }) });
      return await r.json();
    } catch (e) { return { ok: false, why: 'board not answering' }; }
  }
  async function state() { try { return await (await fetch(base + '/api/state', { cache: 'no-store' })).json(); } catch (e) { return { running: false }; } }
  function onState(fn, every) {   // keeps going even if fn throws once
    const tick = async () => { try { fn(await state()); } catch (e) { console.error(e); } setTimeout(tick, every || 2000); }; tick(); }
  function fit(w, h) {
    const apply = () => { document.documentElement.style.zoom = Math.min(innerWidth / w, innerHeight / h); };
    addEventListener('resize', apply); apply();
  }
  return { press, state, onState, fit };
})();
