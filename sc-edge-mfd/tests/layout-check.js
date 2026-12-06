const k=require('../keys');const {PAGES}=require('../layout');
const api=new Set(require('../mock-actions.json').map(a=>a.action_name));
const b=k.loadBindings('D:/RSI/StarCitizen','LIVE',__dirname+'/../cache');
const missing=[],unbound=[];let n=0;
for(const p of PAGES)for(const g of p.groups)for(const x of g.buttons){n++;const a=b.actions[x.a];
 if(!a){missing.push(x.a);continue;}
 if(!k.parseCombo(a.kb)) unbound.push(x.a+(api.has(x.a)?' (API ok in 5.0)':''));}
console.log('buttons',n,'\nNOT IN GAME:',missing.join(' '),'\nNO KEY:',[...new Set(unbound)].join('\n  '));
