const k=require('../keys');const {PAGES}=require('../layout');const {parseTextXml}=require('../cryxml');const fs=require('fs');
const b=k.loadBindings('D:/RSI/StarCitizen','LIVE',__dirname+'/../cache');
const names=[...new Set(PAGES.flatMap(p=>p.groups.flatMap(g=>g.buttons.map(x=>x.a))))];
const plan=k.planBindings(b,names);console.log('plan',plan.length);plan.slice(0,5).forEach(p=>console.log(' ',JSON.stringify(p)));
const r=k.applyBindings(__dirname+'/fake','LIVE',plan);console.log('applied',r.count);
const x=parseTextXml(fs.readFileSync(r.file,'utf8'));const found={};
(function w(n,map){if(n.tag==='actionmap')map=n.attrs.name;if(n.tag==='action')for(const c of n.children)if(c.tag==='rebind'&&/^kb1_/.test(c.attrs.input))found[n.attrs.name]=(found[n.attrs.name]||[]).concat(map+':'+c.attrs.input);(n.children||[]).forEach(c=>w(c,map));})(x);
let ok=0;for(const p of plan){const f=found[p.action]||[];if(f.includes(p.map+':kb1_'+p.kb)&&f.length===1)ok++;else console.log('BAD',p.action,f);}
console.log('verified',ok,'/',plan.length);
// joystick rebinds preserved?
const before=(fs.readFileSync('D:/RSI/StarCitizen/LIVE/user/client/0/Profiles/default/actionmaps.xml','utf8').match(/<rebind /g)||[]).length;
const after=(fs.readFileSync(r.file,'utf8').match(/<rebind /g)||[]).length;console.log('rebinds before',before,'after',after);
