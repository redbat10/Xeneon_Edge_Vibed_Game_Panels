// Replays the real PTU Game.log through the same rule and prints every helmet state change.
const fs = require('fs');
const text = fs.readFileSync('D:/RSI/StarCitizen/PTU/Game.log', 'utf8');
let last = null;
for (const line of text.split(/\r?\n/)) {
  if (!line.includes('<AttachmentReceived>')) continue;
  const m = line.match(/Player\[([^\]]*)\] Attachment\[[^,]*, ([^,\]]+), [^\]]*\].*?Port\[([^\]]+)\]/);
  if (!m) continue;
  const [, player, cls, port] = m;
  if (!/helmet/i.test(cls) || /necksock|hair|visor/i.test(cls)) continue;
  const st = port === 'Armor_Helmet' ? 'ON ' : 'off';
  console.log(line.slice(12, 20), st, port.padEnd(24), cls, player);
  last = st;
}
console.log('current helmet state:', last);
