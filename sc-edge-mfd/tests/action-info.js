const {parseCryXml}=require('../cryxml');const fs=require('fs'),path=require('path');
const dir=path.join(__dirname,'..','cache');const ch=process.argv[2],name=process.argv[3];
const f=fs.readdirSync(dir).find(x=>x.startsWith('defaultProfile-'+ch+'-'));const r=parseCryXml(fs.readFileSync(path.join(dir,f)));
for(const m of r.children.filter(c=>c.tag==='actionmap'))for(const a of m.children)if(a.attrs&&a.attrs.name===name)console.log(m.attrs.name,JSON.stringify(a.attrs));
