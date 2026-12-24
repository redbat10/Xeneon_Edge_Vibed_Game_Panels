// Export the panel's keyboard binds as a Star Citizen control profile that anyone can import in-game
// (Options > Keybindings > Control Profiles). Only keyboard/mouse binds are exported, never joystick binds.
// Usage: node tools/export-sc-keys.js [LIVE|PTU] [outFile]
'use strict';
const fs = require('fs'), path = require('path');
// only the panel's own actions (those on your layout), never the rest of your keyboard binds:
// importing this must not replace a friend's own controls
function exportKeys(SC, ch, out, only) {
if (!only) { try { const custom = require('../custom'), layout = require('../layout'); only = custom.actionsUsed(custom.load(path.join(__dirname, '..'), layout.PAGES || layout)); } catch (e) { throw new Error('the list of panel actions could not be read, nothing exported: ' + e.message); } }
const keep = new Set(only);   // no list = no export: never all of your keys
out = out || path.join(__dirname, '..', 'share-keys', 'layout_SC_Edge_MFD_exported.xml');
const src = path.join(SC, ch, 'user', 'client', '0', 'Profiles', 'default', 'actionmaps.xml');
const x = fs.readFileSync(src, 'utf8');
const maps = [];
for (const m of x.matchAll(/<actionmap name="([^"]+)">([\s\S]*?)<\/actionmap>/g)) {
  const acts = [];
  for (const a of m[2].matchAll(/<action name="([^"]+)">([\s\S]*?)<\/action>/g)) {
    if (!keep.has(a[1])) continue;
    const kb = [...a[2].matchAll(/<rebind input="((?:kb|mo)1_[^"]+)"[^>]*\/>/g)].map(r => r[1]).filter(i => !/_ $/.test(i));
    if (kb.length) acts.push(`  <action name="${a[1]}">\n${kb.map(i => `   <rebind input="${i}"/>`).join('\n')}\n  </action>`);
  }
  if (acts.length) maps.push(` <actionmap name="${m[1]}">\n${acts.join('\n')}\n </actionmap>`);
}
const count = maps.reduce((n, m) => n + (m.match(/<rebind/g) || []).length, 0);
const xml = `<ActionMaps version="1" optionsVersion="2" rebindVersion="2" profileName="SC_Edge_MFD">
 <CustomisationUIHeader label="SC_Edge_MFD" description="Keyboard binds used by the SC Edge MFD panel (spare keys only)" image="">
  <devices>
   <keyboard instance="1"/>
   <mouse instance="1"/>
  </devices>
 </CustomisationUIHeader>
 <modifiers />
${maps.join('\n')}
</ActionMaps>
`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, xml);
return { ok: true, count, file: out };
}
module.exports = { exportKeys };
if (require.main === module) { const r = exportKeys(require('../scdir').find(), process.argv[2] || 'LIVE', process.argv[3]); console.log(`exported ${r.count} keyboard binds -> ${r.file}`); }
