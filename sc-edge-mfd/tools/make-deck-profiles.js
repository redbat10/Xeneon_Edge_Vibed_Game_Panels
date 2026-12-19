// Builds the ready-made "SC Panel" Stream Deck profiles that ship inside the plugin (one per deck size), all filled with
// Auto keys. The format copies a profile exported by the Stream Deck app 8.0 (package.json + Profiles/<id>.sdProfile/...).
// Stream Deck offers them when the plugin is first installed; users can change them like any profile.
//   node tools/make-deck-profiles.js
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const PLUGIN = path.join(__dirname, '..', 'streamdeck', 'com.redbat10.scpanel.sdPlugin');
const OUT = path.join(PLUGIN, 'profiles');
// DeviceType numbers from Elgato's manifest docs; DeviceModel = the model string the app writes into exports
const DECKS = [
  { file: 'SC Panel (Virtual)', type: 11, model: 'UI Stream Deck', cols: 3, rows: 2 },      // from the user's own export
  { file: 'SC Panel (15 keys)', type: 0, model: '20GBA9901', cols: 5, rows: 3 },            // Stream Deck MK.2 / original
  { file: 'SC Panel (32 keys)', type: 2, model: '20GAT9901', cols: 8, rows: 4 },            // Stream Deck XL
  { file: 'SC Panel (Mini)', type: 1, model: '20GAI9901', cols: 3, rows: 2 },               // Stream Deck Mini
  { file: 'SC Panel (Neo)', type: 9, model: '20GBJ9901', cols: 4, rows: 2 },                // Stream Deck Neo
  { file: 'SC Panel (Plus)', type: 7, model: '20GBD9901', cols: 4, rows: 2 },               // Stream Deck + (keys only)
];
const VERSION = JSON.parse(fs.readFileSync(path.join(PLUGIN, 'manifest.json'), 'utf8')).Version;
const uuid = () => crypto.randomUUID();
const autoKey = () => ({ ActionID: uuid(), LinkedTitle: true, Name: 'Auto key', Plugin: { Name: 'SC Panel', UUID: 'com.redbat10.scpanel', Version: VERSION },
  Resources: null, Settings: {}, State: 0, States: [{ FontFamily: '', FontSize: 12, FontStyle: '', FontUnderline: false, OutlineThickness: 2, ShowTitle: false, TitleAlignment: 'bottom', TitleColor: '#ffffff' }],
  UUID: 'com.redbat10.scpanel.auto' });

// ---- minimal zip writer (deflate), like the Edge Board's packs.js
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(entries) {   // [{ name, data (Buffer) or null for a folder }]
  const parts = [], central = []; let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name), raw = e.data || Buffer.alloc(0), comp = e.data ? zlib.deflateRawSync(raw) : raw, method = e.data ? 8 : 0, crc = crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(method, 8); h.writeUInt32LE(0x5A210000, 10);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26);
    parts.push(h, name, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(method, 10); c.writeUInt32LE(0x5A210000, 12);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(e.data ? 0 : 0x10, 38); c.writeUInt32LE(off, 42);
    central.push(c, name); off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

fs.mkdirSync(OUT, { recursive: true });
const manifestProfiles = [];
for (const d of DECKS) {
  const prof = uuid().toUpperCase(), home = uuid(), page = uuid(), J = o => Buffer.from(JSON.stringify(o));
  const actions = {}; for (let r = 0; r < d.rows; r++) for (let c = 0; c < d.cols; c++) actions[c + ',' + r] = autoKey();
  const base = 'Profiles/' + prof + '.sdProfile/';
  const files = [
    { name: 'package.json', data: J({ AppVersion: '8.0.0.24582', DeviceModel: d.model, DeviceSettings: null, FormatVersion: 1, OSType: 'Windows', OSVersion: '10.0', RequiredPlugins: ['com.redbat10.scpanel'] }) },
    { name: 'Profiles/', data: null }, { name: base, data: null },
    { name: base + 'manifest.json', data: J({ Device: { Model: d.model, UUID: '' }, Name: 'SC Panel', Pages: { Current: '00000000-0000-0000-0000-000000000000', Default: home, Pages: [page] }, Version: '3.0' }) },
    { name: base + 'Profiles/', data: null },
    { name: base + 'Profiles/' + home.toUpperCase() + '/', data: null }, { name: base + 'Profiles/' + home.toUpperCase() + '/Images/', data: null },
    { name: base + 'Profiles/' + home.toUpperCase() + '/manifest.json', data: J({ Controllers: [{ Actions: null, Type: 'Keypad' }], Icon: '', Name: '' }) },
    { name: base + 'Profiles/' + page.toUpperCase() + '/', data: null }, { name: base + 'Profiles/' + page.toUpperCase() + '/Images/', data: null },
    { name: base + 'Profiles/' + page.toUpperCase() + '/manifest.json', data: J({ Controllers: [{ Actions: actions, Type: 'Keypad' }], Icon: '', Name: '' }) },
  ];
  fs.writeFileSync(path.join(OUT, d.file + '.streamDeckProfile'), zip(files));
  manifestProfiles.push({ Name: 'profiles/' + d.file, DeviceType: d.type, Readonly: false, DontAutoSwitchWhenInstalled: true, AutoInstall: true });
  console.log('made', d.file, d.cols + 'x' + d.rows);
}
// register them in the plugin manifest
const mf = path.join(PLUGIN, 'manifest.json'), m = JSON.parse(fs.readFileSync(mf, 'utf8'));
m.Profiles = manifestProfiles; fs.writeFileSync(mf, JSON.stringify(m, null, 2));
console.log('manifest: ' + manifestProfiles.length + ' profiles');
