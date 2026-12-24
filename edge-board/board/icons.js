// Simple line icons (drawn for Edge Board, public domain). Usage: <span class="ico" data-ico="name"></span>
const ICONS = {
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  gpu: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="9" cy="12" r="3"/><circle cx="16" cy="12" r="2"/><path d="M6 18v3M10 18v3"/>',
  ram: '<rect x="2" y="7" width="20" height="10" rx="1"/><path d="M6 11v2M10 11v2M14 11v2M18 11v2M5 17v3M19 17v3"/>',
  vol: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
  volmute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>',
  volup: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 12h5M19.5 9.5v5"/>',
  voldown: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 12h5"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/>',
  micoff: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8M3 3l18 18"/>',
  prev: '<path d="M19 5L9 12l10 7zM5 5v14"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  next: '<path d="M5 5l10 7-10 7zM19 5v14"/>',
  discord: '<path d="M7 7c3-1.5 7-1.5 10 0M7 17c3 1.5 7 1.5 10 0M6 7c-2 3-2.5 6-2 10 1.5 1.2 3 2 5 2l1-2M18 7c2 3 2.5 6 2 10-1.5 1.2-3 2-5 2l-1-2"/><circle cx="9.5" cy="12.5" r="1.2"/><circle cx="14.5" cy="12.5" r="1.2"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  terminal: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 9l3 3-3 3M12 15h6"/>',
  steam: '<circle cx="12" cy="12" r="9"/><circle cx="15" cy="10" r="2.5"/><circle cx="9" cy="15" r="1.8"/><path d="M10.6 14l2.6-2.2"/>',
  sword: '<path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>',
  charge: '<path d="M4 12h12M12 6l6 6-6 6"/><path d="M4 7l3 5-3 5"/>',
  advance: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  follow: '<circle cx="12" cy="6" r="3"/><path d="M6 21v-3a6 6 0 0 1 12 0v3"/>',
  flag: '<path d="M5 22V3M5 4h12l-3 4 3 4H5"/>',
  fallback: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  bow: '<path d="M5 3c8 3 11 8 11 16M5 3v16h11M3 21l18-18M17 3h4v4"/>',
  horse: '<path d="M6 21l2-7-3-3 4-6 4 1 5 4-2 3-3-1-1 9"/>',
  face: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  ai: '<rect x="5" y="7" width="14" height="12" rx="2"/><path d="M12 3v4M9 12h.01M15 12h.01M9 16h6"/>',
  people: '<circle cx="9" cy="7" r="3"/><circle cx="17" cy="8" r="2.5"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M15 21v-2a4 4 0 0 1 6-3.5"/>',
  bag: '<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
  person: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-1a8 8 0 0 1 16 0v1"/>',
  banner: '<path d="M6 3h12v16l-6-4-6 4z"/>',
  crown: '<path d="M3 18h18L19 7l-4 4-3-6-3 6-4-4z"/>',
  scroll: '<path d="M7 4h11v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1h10v1a2 2 0 0 0 2 2M7 4a2 2 0 0 0-2 2v11M10 8h5M10 12h5"/>',
  gamepad: '<path d="M6 9h12a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L15 14H9l-1.6 1.8A3 3 0 0 1 2 14v-1a4 4 0 0 1 4-4z"/><path d="M7 11v3M5.5 12.5h3M15 12h.01M17.5 13h.01"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9a3 3 0 0 0-3-1.5c-1.7 0-3 .9-3 2.2 0 2.9 6 1.6 6 4.6 0 1.3-1.3 2.2-3 2.2a3 3 0 0 1-3-1.5M12 6v1.5M12 16.5V18"/>',
  home: '<path d="M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5"/>',
  tree: '<circle cx="12" cy="4" r="2"/><circle cx="5" cy="13" r="2"/><circle cx="19" cy="13" r="2"/><circle cx="12" cy="20" r="2"/><path d="M11 6l-5 5M13 6l5 5M6.5 14.5l4.5 4M17.5 14.5l-4.5 4M12 6v12"/>',
  map: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/>',
  flask: '<path d="M9 2h6M10 2v6L5 18a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-10V2M7.5 14h9"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  leave: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
  app: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 12h6M12 9v6"/>',
  power: '<path d="M12 2v10"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/>',
  light: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  door: '<path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18"/><circle cx="15" cy="12" r="1"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>',
  camera: '<path d="M3 8a2 2 0 0 1 2-2h2l2-3h6l2 3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/>',
  chat: '<path d="M4 4h16v12H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
  heal: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 7v10M7 12h10"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  reload: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  jump: '<path d="M12 20V5M6 11l6-6 6 6"/><path d="M4 21h16"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2 2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 15A8 8 0 1 1 9 4a7 7 0 0 0 11 11z"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 18z"/>',
  rain: '<path d="M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  snow: '<path d="M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 15z"/><path d="M8 19h.01M12 21h.01M16 19h.01M10 22h.01M14 18h.01"/>',
  storm: '<path d="M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 15z"/><path d="M13 15l-2 4h3l-2 4"/>',
  fog: '<path d="M4 9h16M2 13h20M5 17h14"/>',
};
function icon(el, name) { if (el._ico === name) return; el._ico = name; el.innerHTML = '<svg viewBox="0 0 24 24">' + (ICONS[name] || ICONS.app) + '</svg>'; }
function drawIcons(root) { (root || document).querySelectorAll('[data-ico]').forEach(e => icon(e, e.dataset.ico)); }
// WMO weather codes (open-meteo) -> icon + words
function wmo(code, day) {
  if (code === 0) return [day ? 'sun' : 'moon', 'Clear'];
  if (code <= 2) return [day ? 'sun' : 'moon', 'Partly cloudy'];
  if (code === 3) return ['cloud', 'Overcast'];
  if (code <= 48) return ['fog', 'Fog'];
  if (code <= 67 || (code >= 80 && code <= 82)) return ['rain', code <= 57 ? 'Drizzle' : 'Rain'];
  if (code <= 77 || code === 85 || code === 86) return ['snow', 'Snow'];
  return ['storm', 'Thunderstorm'];
}
