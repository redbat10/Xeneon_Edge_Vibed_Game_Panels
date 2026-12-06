// Turn downloaded/extracted SVGs (untrusted) into plain shapes: icons/icons.json { name: { vb, d } }.
// Sources: icons/raw (wiki + game-icons), icons/raw-game (the game's own UI icons, prefixed "g-").
// Kept: svg/g/path/circle/ellipse/rect/polygon/polyline/line, geometry numbers, simple transforms, fill-rule, stroke width/caps.
// Every colour becomes currentColor (or none), so icons take the theme colour. Everything else (scripts, styles, links, images,
// event handlers, gradients, masks) is dropped.
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'icons');
const SRC = [['raw', ''], ['raw-game', 'g-']];
const NUM = /^[-+0-9.eE,\s]*$/, PATHD = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\-+eE \n\r\t]*$/;
const TRANSFORM = /^(\s*(matrix|translate|scale|rotate|skewX|skewY)\(\s*[-+0-9.eE ,]*\)\s*,?)+$/;
const SHAPES = { path: ['d'], circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'], rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  polygon: ['points'], polyline: ['points'], line: ['x1', 'y1', 'x2', 'y2'], g: [] };
const STYLE_KEYS = ['fill', 'stroke', 'stroke-width', 'fill-rule', 'clip-rule', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'display'];
function attrs(tag) { const a = {}; const re = /([a-zA-Z:_-]+)\s*=\s*"([^"]*)"|([a-zA-Z:_-]+)\s*=\s*'([^']*)'/g; let m; while ((m = re.exec(tag))) a[m[1] || m[3]] = m[2] !== undefined ? m[2] : m[4]; return a; }
function styleMap(css) { const o = {}; for (const part of String(css || '').split(';')) { const i = part.indexOf(':'); if (i > 0) o[part.slice(0, i).trim()] = part.slice(i + 1).trim(); } return o; }
function classRules(t) {   // .cls-1{fill:#fff;}  .a,.b{...}
  const rules = {};
  for (const st of t.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || []) {
    const css = st.replace(/<\/?style[^>]*>/gi, '').replace(/<!\[CDATA\[|\]\]>/g, '');
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) for (const sel of m[1].split(',')) { const c = sel.trim().match(/^\.([A-Za-z0-9_-]+)$/); if (c) rules[c[1]] = { ...(rules[c[1]] || {}), ...styleMap(m[2]) }; }
  }
  return rules;
}
const paint = v => v === undefined ? undefined : /^(none|transparent)$/i.test(v) ? 'none' : 'currentColor';
function convert(t) {
  const svg = t.match(/<svg\b[^>]*>/i); if (!svg) return null;
  const sa = attrs(svg[0]);
  let vb = sa.viewBox || (sa.width && sa.height ? `0 0 ${parseFloat(sa.width)} ${parseFloat(sa.height)}` : '0 0 512 512');
  if (!NUM.test(vb)) vb = '0 0 512 512';
  const rules = classRules(t);
  const body = t.slice(svg.index + svg[0].length).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<defs[\s\S]*?<\/defs>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(clipPath|mask|linearGradient|radialGradient|pattern|symbol|title|desc|metadata|text)\b[\s\S]*?<\/\1>/gi, '');
  let out = '', depth = 0, shapes = 0, skip = 0;
  const re = /<(\/?)([a-zA-Z]+)\b([^>]*?)(\/?)>/g; let m;
  while ((m = re.exec(body))) {
    const close = m[1] === '/', tag = m[2].toLowerCase(), self = m[4] === '/';
    if (!(tag in SHAPES)) continue;
    if (skip) { if (tag === 'g' && !self) skip += close ? -1 : 1; continue; }   // inside a hidden group
    if (close) { if (tag === 'g' && depth > 0) { out += '</g>'; depth--; } continue; }
    const a = attrs(m[3]);
    const st = { ...(a.class ? a.class.split(/\s+/).reduce((o, c) => ({ ...o, ...(rules[c] || {}) }), {}) : {}), ...styleMap(a.style) };
    for (const k of STYLE_KEYS) if (a[k] !== undefined) st[k] = a[k];
    if (st.display === 'none') { if (tag === 'g' && !self) skip = 1; continue; }
    const parts = []; let bad = false;
    for (const k of SHAPES[tag]) { const v = a[k]; if (v === undefined) continue; if (k === 'd' ? !PATHD.test(v) : !NUM.test(v)) { bad = true; break; } parts.push(`${k}="${v.replace(/\s+/g, ' ').trim()}"`); }
    if (bad) { if (tag === 'g' && !self) skip = 1; continue; }
    if (tag === 'rect' && /^0?$/.test(a.x || '') && /^0?$/.test(a.y || '') && `0 0 ${a.width} ${a.height}` === vb && !a.stroke) continue;   // full background
    if (a.transform && TRANSFORM.test(a.transform)) parts.push(`transform="${a.transform}"`);
    const f = paint(st.fill), s = paint(st.stroke);
    if (f) parts.push(`fill="${f}"`); if (s) parts.push(`stroke="${s}"`);
    for (const k of ['stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity']) { const v = st[k] !== undefined ? String(st[k]).replace('px', '') : undefined; if (v !== undefined && NUM.test(v)) parts.push(`${k}="${v}"`); }
    for (const k of ['fill-rule', 'clip-rule']) if (/^(evenodd|nonzero)$/.test(st[k] || '')) parts.push(`${k}="${st[k]}"`);
    for (const k of ['stroke-linecap', 'stroke-linejoin']) if (/^(round|square|butt|miter|bevel)$/.test(st[k] || '')) parts.push(`${k}="${st[k]}"`);
    if (tag === 'g') { if (self) continue; out += `<g ${parts.join(' ')}>`; depth++; continue; }
    if (tag === 'path' && /^\s*M\s*0[ ,]0\s*h\s*512\s*v\s*512\s*H\s*0\s*z\s*$/i.test(a.d || '')) continue;   // game-icons background square
    out += `<${tag} ${parts.join(' ')}/>`; shapes++;
  }
  out += '</g>'.repeat(depth);
  return shapes ? { vb, d: out } : null;
}
const result = {}, report = [];
for (const [dir, prefix] of SRC) {
  const D = path.join(ROOT, dir); if (!fs.existsSync(D)) continue;
  for (const f of fs.readdirSync(D).filter(x => x.toLowerCase().endsWith('.svg'))) {
    const r = convert(fs.readFileSync(path.join(D, f), 'utf8'));
    if (r) result[prefix + f.replace(/\.svg$/i, '')] = r; else report.push(dir + '/' + f);
  }
}
for (const k of ['brand-glsn', 'brand-uee']) delete result[k];   // render badly
fs.writeFileSync(path.join(ROOT, 'icons.json'), JSON.stringify(result));
console.log('clean icons:', Object.keys(result).length, '-> icons/icons.json', report.length ? `| no usable shapes: ${report.join(', ')}` : '');
