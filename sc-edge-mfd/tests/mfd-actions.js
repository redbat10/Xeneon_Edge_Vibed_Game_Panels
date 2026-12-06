const k=require('../keys');const b=k.loadBindings('D:/RSI/StarCitizen','PTU',__dirname+'/../cache');
const rows=Object.entries(b.actions).filter(([n,a])=>a.map==='vehicle_mfd');
for(const [n,a] of rows) console.log(n.padEnd(48), (a.kb||'-').padEnd(14), a.mode);
console.log(rows.length,'actions');
