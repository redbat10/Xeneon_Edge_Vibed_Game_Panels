// CryXmlB (binary XML used inside Data.p4k) -> {tag, attrs, children, content}. Also handles plain-text XML loosely.
'use strict';
function parseCryXml(buf) {
  if (buf.toString('latin1', 0, 7) !== 'CryXmlB') return null;
  const u = o => buf.readUInt32LE(o);
  const nodeTable = u(12), nodeCount = u(16), attrTable = u(20), childTable = u(28), strData = u(36);
  const s = off => { const st = strData + off; let e = st; while (buf[e]) e++; return buf.toString('utf8', st, e); };
  if (nodeCount > 1e6 || nodeTable + nodeCount * 28 > buf.length) throw new Error('damaged game file');
  const nodes = [];
  let built = 0;
  for (let i = 0; i < nodeCount; i++) {
    const o = nodeTable + i * 28;
    nodes.push({ tag: s(u(o)), content: s(u(o + 4)), ac: buf.readUInt16LE(o + 8), cc: buf.readUInt16LE(o + 10), fa: buf.readInt32LE(o + 16), fc: buf.readInt32LE(o + 20) });
  }
  const build = (i, depth = 0) => {   // every node once, not too deep: a damaged file can't go round in circles
    const n = nodes[i], attrs = Object.create(null); if (!n || depth > 200 || ++built > nodeCount) throw new Error('damaged game file');
    for (let a = 0; a < n.ac; a++) { const o = attrTable + (n.fa + a) * 8; attrs[s(u(o))] = s(u(o + 4)); }
    const children = [];
    for (let c = 0; c < n.cc; c++) children.push(build(u(childTable + (n.fc + c) * 4), depth + 1));
    return { tag: n.tag, attrs, children, content: n.content };
  };
  return build(0);
}

// Tiny tolerant text-XML parser (for actionmaps.xml): elements + attributes only.
function parseTextXml(text) {
  const root = { tag: '#root', attrs: {}, children: [] }, stack = [root];
  const re = /<(\/?)([A-Za-z_][\w.\-:]*)((?:\s+[\w.\-:]+\s*=\s*"[^"]*")*)\s*(\/?)>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g;
  let m;
  while ((m = re.exec(text))) {
    if (!m[2]) continue;
    if (m[1]) { stack.pop(); continue; }
    const attrs = {}; const ar = /([\w.\-:]+)\s*=\s*"([^"]*)"/g; let a;
    while ((a = ar.exec(m[3] || ''))) attrs[a[1]] = a[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const node = { tag: m[2], attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!m[4]) stack.push(node);
  }
  return root.children[0] || root;
}
module.exports = { parseCryXml, parseTextXml };
