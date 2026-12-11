
const custom=require('../custom'); const {PAGES}=require('../layout');
const d=custom.defaults(PAGES); const old=JSON.parse(JSON.stringify(d)); old.pages=old.pages.filter(p=>p.kind!=='haul'); old.pages[0].label='MY FOOT';
const s=custom.sanitize(old,PAGES); console.log(s.pages.map(p=>p.id+':'+p.kind+(p.hidden?'(h)':'')).join(' '), s.pages[0].label);
const hid=JSON.parse(JSON.stringify(d)); hid.pages.find(p=>p.kind==='haul').hidden=true; console.log('hidden kept:', custom.sanitize(hid,PAGES).pages.find(p=>p.kind==='haul').hidden);
console.log('used ok', custom.actionsUsed(s).length>10, 'options', Object.keys(s.options).filter(k=>/gameLog/.test(k)));
