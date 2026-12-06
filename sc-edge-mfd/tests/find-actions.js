const k=require('../keys');const b=k.loadBindings('D:/RSI/StarCitizen','PTU',__dirname+'/../cache');
const re=new RegExp(process.argv[2],'i');
for(const [n,a] of Object.entries(b.actions)) if(re.test(n)) console.log(a.map.padEnd(22),n.padEnd(50),(a.kb||'-').padEnd(12),a.mode);
