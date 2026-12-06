const fs=require('fs'),k=require('../keys');
const P='D:/RSI/StarCitizen/PTU/user/client/0/Profiles/default/';
const pairs=x=>{const m=new Map();const re=/<actionmap name="([^"]+)">([\s\S]*?)<\/actionmap>/g;let a;while((a=re.exec(x))){const re2=/<action name="([^"]+)">\s*((?:<rebind [^>]*\/>\s*)+)<\/action>/g;let b;while((b=re2.exec(a[2])))for(const r of b[2].match(/input="[^"]*"/g))m.set(a[1]+'|'+b[1]+'|'+r,1);}return m;};
// what we wrote at 17:18 = LIVE file with sticks swapped
const live=fs.readFileSync('D:/RSI/StarCitizen/LIVE/user/client/0/Profiles/default/actionmaps.before-edge-mfd-2026-12-05T02-47-54-276Z.xml','utf8');
const wrote=pairs(live.replace(/input="js(\d)_/g,(m,n)=>'input="js'+(n==='1'?'2':n==='2'?'1':n)+'_'));
const kept=pairs(fs.readFileSync(P+'actionmaps.before-edge-mfd-2026-12-05T02-47-54-297Z.xml','utf8'));
const ptuDef=k.loadBindings('D:/RSI/StarCitizen','PTU',__dirname+'/../cache').actions;
let lost=0,lostNotInPtu=0,lostStick={js1:0,js2:0};const sample=[];
for(const key of wrote.keys()){if(kept.has(key))continue;lost++;const[map,act,inp]=key.split('|');if(!ptuDef[act])lostNotInPtu++;const s=inp.match(/js(\d)/);if(s)lostStick['js'+s[1]]=(lostStick['js'+s[1]]||0)+1;if(sample.length<8)sample.push(key);}
console.log('wrote',wrote.size,'kept',kept.size,'lost',lost,'| lost actions not in 5.0:',lostNotInPtu,'| lost by stick',lostStick);
console.log(sample.join('\n'));
const keptStick={};for(const key of kept.keys()){const s=key.match(/js(\d)/);keptStick[s[1]]=(keptStick[s[1]]||0)+1;}console.log('kept by stick',keptStick);
const real=m=>[...m.keys()].filter(k=>!/_ "$/.test(k));
const w=real(wrote),kk=new Set(real(kept));
console.log('REAL binds (not blank): wrote',w.length,'kept',kk.size,'real lost',w.filter(x=>!kk.has(x)).length);
console.log(w.filter(x=>!kk.has(x)).slice(0,15).join('\n'));
const {parseCryXml}=require('../cryxml');const dir=__dirname+'/../cache/';
const dp=parseCryXml(fs.readFileSync(dir+fs.readdirSync(dir).find(f=>f.startsWith('defaultProfile-PTU-'))));
const djs={};for(const m of dp.children.filter(c=>c.tag==='actionmap'))for(const a of m.children){if(a.tag!=='action')continue;const c=a.children.find(x=>x.tag==='joystick');djs[m.attrs.name+'|'+a.attrs.name]=((c&&c.attrs.input)||a.attrs.joystick||'').trim();}
let same=0,diff=[];for(const x of w.filter(x=>!kk.has(x))){const[map,act,inp]=x.split('|');const v=inp.match(/input="js\d_([^"]*)"/)[1];const d=djs[map+'|'+act]||'';if(d===v)same++;else diff.push(x+'  (default: '+(d||'none')+')');}
console.log('real-lost that equal the 5.0 default on stick 1:',same,'| truly lost:',diff.length);console.log(diff.join('\n'));
