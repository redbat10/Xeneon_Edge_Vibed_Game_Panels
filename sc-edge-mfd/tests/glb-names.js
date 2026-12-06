// List the part names inside a .glb 3D model (reads only its JSON table of contents; no code runs).
// Usage: node tests/glb-names.js <file.glb>
'use strict';
const fs = require('fs');
const b = fs.readFileSync(process.argv[2]);
if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB file');
const len = b.readUInt32LE(12), type = b.readUInt32LE(16);
if (type !== 0x4e4f534a) throw new Error('first chunk is not JSON');
const g = JSON.parse(b.slice(20, 20 + len).toString('utf8'));
const nodes = g.nodes || [], meshes = g.meshes || [], mats = g.materials || [];
console.log(`file ${(b.length / 1e6).toFixed(1)} MB | nodes ${nodes.length} | meshes ${meshes.length} | materials ${mats.length} | generator: ${g.asset && g.asset.generator}`);
// tree of named nodes
const kids = new Set(nodes.flatMap(n => n.children || []));
const roots = ((g.scenes && g.scenes[g.scene || 0] && g.scenes[g.scene || 0].nodes) || nodes.map((_, i) => i).filter(i => !kids.has(i)));
const lines = [];
const walk = (i, d) => { const n = nodes[i]; if (lines.length > 400) return;
  lines.push('  '.repeat(d) + (n.name || '(no name)') + (n.mesh !== undefined ? `  [mesh: ${(meshes[n.mesh] && meshes[n.mesh].name) || n.mesh}]` : ''));
  (n.children || []).forEach(c => walk(c, d + 1)); };
roots.forEach(r => walk(r, 0));
console.log(lines.join('\n'));
console.log('materials:', mats.map(m => m.name).join(', ').slice(0, 600));
