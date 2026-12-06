const fs=require('fs'),path=require('path');
const dir=path.join(__dirname,'..','cache');
const pick=ch=>fs.readdirSync(dir).filter(f=>f.startsWith('schema-'+ch+'-')).map(f=>JSON.parse(fs.readFileSync(path.join(dir,f))))[0];
const live=pick('LIVE'),ptu=pick('PTU');
const short=n=>n.replace('.sc.game.telemetry.v1.','');
const T={1:'double',2:'float',3:'int64',4:'uint64',5:'int32',8:'bool',9:'string',12:'bytes',13:'uint32'};
const typ=f=>f.type==11||f.type==14?short(f.type_name):T[f.type]||f.type;
for(const [k,m] of Object.entries(ptu.messages)){
  const lm=live.messages[k];const lf=new Set((lm&&lm.field||[]).map(f=>f.name));
  const fields=(m.field||[]).map(f=>(lm&&lf.has(f.name)?'':'+')+f.name+':'+typ(f)+(f.label==3?'[]':''));
  console.log((lm?'':'NEW ')+short(k)+' { '+fields.join(', ')+' }');
}
for(const [k,e] of Object.entries(ptu.enums)){const le=live.enums[k];const lv=new Set((le&&le.value||[]).map(v=>v.name));
  console.log('ENUM '+(le?'':'NEW ')+short(k)+': '+e.value.map(v=>(le&&lv.has(v.name)?'':'+')+v.name.replace(/^[A-Z_]+?_(?=[A-Z]+$)/,'')).join(' '));}
console.log('services:',ptu.services.map(s=>s.method.map(m=>m.name).join(',')).join(' | '));
