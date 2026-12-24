// Stream Deck relay, panel side: tells the bridge what you can tap on the panel right now (page tabs, STASH / HAULING
// tabs and actions, the open form's boxes, keypad, CAPTURE, SAVE ...) and does the taps the Stream Deck sends back.
// So the deck can do everything the panel's touch screen can, and the window on a 2nd monitor can be information only.
(function () {
  'use strict';
  if (/[?&]mfd=1\b/.test(location.search)) return;   // the slide-over MFD: the main panel speaks for the deck
  const FORM_SEL = '[data-fb],[data-ff],[data-fk],[data-fsub],[data-fs],[data-fm],[data-fo],[data-fp],[data-fx],[data-fc],[data-fpk],[data-fdd],[data-flm]';
  const PAGE_SEL = '.subtab,[data-sv],[data-sf]:not([data-sf="moveOne"]),[data-so],[data-hv],[data-tick],[data-lp],[data-mine]';
  // group names on the deck, in the order the deck shows them (the most used first)
  const GROUPS = [['fb', 'Actions'], ['ff', 'Boxes'], ['fk', 'Keypad'], ['fsub', 'Scanning'], ['fs', 'Place'], ['fm', 'Method'],
    ['fo', 'Add ore'], ['fp', 'Add ore'], ['fx', 'Remove'], ['fc', 'How many'], ['fpk', 'Parts'], ['fdd', 'Use from'], ['flm', 'Use from'],
    ['sv', 'Tabs'], ['v', 'Views'], ['hv', 'Tabs'], ['sf', 'Add'], ['so', 'Actions'], ['tick', 'Tick off'], ['lp', 'Cargo'], ['mine', 'Mining']];
  let els = [], sig = '', sentAt = 0, sending = false, failAt = 0, seq = 0, shape = '';
  // seq: raised when what can be tapped moves (keys added / removed / another page or form), so a tap from a key the deck
  // hasn't redrawn yet is dropped instead of hitting a neighbour with the same name (Remove ✕, SCU boxes ...)
  const shapeOf = s => JSON.stringify([s.mode, s.title, s.page, s.keys.map(k => k.i + ':' + k.g)]);
  // Stream Deck keys switched off: the Edge page stops scanning and posting. The monitor window keeps relaying: its own
  // keyboard typing (panel-window.ps1 form watch + /api/deck/tap keys) reads the same surface.
  const off = () => !WIN && typeof DISPLAY !== 'undefined' && DISPLAY.streamDeck !== true;
  let ID = ''; try { ID = sessionStorage.getItem('mfd.deckId') || ''; } catch { }   // kept over a reload, so the deck's taps still reach this panel
  if (!ID) { ID = Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem('mfd.deckId', ID); } catch { } }
  const WIN = /[?&]win=1\b/.test(location.search);   // which panel this is: Edge or the monitor window
  const short = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 26);
  function groupOf(el) { for (const [k, name] of GROUPS) if (el.dataset[k] !== undefined) return name; return 'More'; }
  function collect() {
    const form = document.getElementById('sform'), formOpen = !!(form && form.classList.contains('show'));
    const root = formOpen ? form : document.getElementById('groups');
    const list = root ? [...root.querySelectorAll(formOpen ? FORM_SEL : PAGE_SEL)].filter(el => !el.closest('.btn[data-t]')) : [];
    const order = name => { const i = GROUPS.findIndex(g => g[1] === name); return i < 0 ? 99 : i; };
    // a box says which ore it's for when there are several (Gold SCU, Gold QUALITY ...)
    const many = formOpen && form.querySelectorAll('.frow .nm').length > 1;
    const lab = el => { const nm = many && el.dataset.ff && el.closest('.frow') && el.closest('.frow').querySelector('.nm'); return (nm ? short(nm).split(' ')[0] + ' ' : '') + short(el); };
    const keys = list.map((el, i) => ({ i, g: groupOf(el), label: lab(el) || '?', on: el.classList.contains('on') || el.classList.contains('busy') }))
      .filter(k => k.label !== '?' || k.g === 'Keypad');
    keys.sort((a, b) => order(a.g) - order(b.g) || a.i - b.i);
    const title = formOpen ? (short(form.querySelector('h3')) || 'FORM') : '';
    const pages = (typeof LAYOUT !== 'undefined' ? scTabs(S, LAYOUT, false) : []).map(p => ({ id: p.id, label: p.label, icon: p.icon || '' }));
    return { list, surface: { id: ID, win: WIN, mode: formOpen ? 'form' : 'page', title, page: typeof page !== 'undefined' ? page : '', auto: typeof manualUntil !== 'undefined' ? Date.now() > manualUntil : true, pages, keys } };
  }
  async function tick() {
    if (sending || off() || Date.now() - failAt < 3000) return;   // bridge down / refusing: try again in 3 s, not 3 times a second
    const { list, surface } = collect(), sh = shapeOf(surface);
    if (sh !== shape) { shape = sh; seq++; }
    surface.seq = seq;
    const s = JSON.stringify(surface);
    els = list;
    if (s === sig && Date.now() - sentAt < 4000) return;   // changed, or a heartbeat every 4 s so the deck knows the panel is there
    sending = true;
    try {
      const r = await fetch('/api/deck/surface', { method: 'POST', headers: { 'x-mfd': '1', 'content-type': 'application/json' }, body: s, signal: AbortSignal.timeout(3000) });
      if (r.ok) { sig = s; sentAt = Date.now(); } else failAt = Date.now();
    } catch { failAt = Date.now(); } finally { sending = false; }
  }
  function tapEl(el) {   // the panel's handlers listen to pointerdown / pointerup / click: send all three, like a finger tap
    const o = { bubbles: true, cancelable: true, pointerId: 99, isPrimary: true, pointerType: 'touch' };
    try { el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); } catch { }
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }
  function goPage(id) {
    if (typeof LAYOUT === 'undefined' || !LAYOUT.some(p => p.id === id && !p.hidden)) return;
    page = id; openFolder = null; mineView = null; manualUntil = Date.now() + 45000; renderRail(); renderPage();
  }
  function onTap(m) {
    if (m.to && m.to !== ID) return;   // another panel (Edge and window both open): the deck talks to one only
    if (off()) return;
    if (m.page) return goPage(m.page);
    if (m.next || m.prev) {
      if (typeof LAYOUT === 'undefined') return;
      const ps = LAYOUT.filter(p => !p.hidden), i = ps.findIndex(p => p.id === page); if (!ps.length) return;
      return goPage(ps[i < 0 ? (m.prev ? ps.length - 1 : 0) : (i + (m.prev ? -1 : 1) + ps.length) % ps.length].id);   // on a hidden page: first / last
    }
    if (m.auto) { manualUntil = 0; return; }
    if (m.key) {   // the keyboard's number pad (numpad.ps1)
      if (m.key === 'next') m.nextBox = 1;
      else {
        const list = collect().list, want = m.key === 'back' ? '⌫' : m.key;
        const el = m.key === 'save' ? list.find(e => /^(SAVE|ADD ALL|CRAFT)$/.test(short(e)) && e.dataset.fb) : list.find(e => e.dataset.fk === want);
        if (el) tapEl(el); setTimeout(tick, 60); return;
      }
    }
    if (m.nextBox) {   // the form's next box (SCU > QUALITY > ... > the next ore's SCU), round and round
      const boxes = collect().list.filter(el => el.dataset.ff !== undefined); if (!boxes.length) return;
      const cur = boxes.findIndex(el => el.classList.contains('on')); tapEl(boxes[(cur + 1) % boxes.length]); setTimeout(tick, 60); return;
    }   // the panel's own auto switching picks the page on its next update
    if (m.i !== undefined) {   // same spot, same name, and the deck saw the panel as it is now (seq): the panel hasn't changed under the key
      const c = collect(), el = c.list[m.i];
      const fresh = typeof m.seq !== 'number' || (m.seq === seq && shapeOf(c.surface) === shape);
      if (fresh && el && (!m.label || m.label.endsWith(short(el)))) tapEl(el); setTimeout(tick, 60);
    }
  }
  window.deckRelay = { onTap, collect, tick };
  setInterval(tick, 300);
})();
