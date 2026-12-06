const k=require('../keys');const b=k.loadBindings('D:/RSI/StarCitizen',(process.env.CH||'PTU'),__dirname+'/../cache');
const norm=s=>s.toLowerCase().split('+').map(x=>x.trim()).sort().join('+');
const used=new Map();for(const[n,a]of Object.entries(b.actions))if(a.kb)used.set(norm(a.kb),(used.get(norm(a.kb))||[]).concat(n));
for(const c of process.argv.slice(2))console.log(c.padEnd(18),used.get(norm(c))||'FREE');
