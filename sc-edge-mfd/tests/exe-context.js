// Print printable strings around each occurrence of a needle in a big binary (read-only).
const fs=require('fs');const buf=fs.readFileSync(process.argv[2]);const needle=Buffer.from(process.argv[3]);
let i=-1,n=0;
while((i=buf.indexOf(needle,i+1))!==-1&&n++<6){
  const s=buf.subarray(Math.max(0,i-1500),i+1500).toString('latin1').split(/[^\x20-\x7e]+/).filter(x=>x.length>=4);
  console.log('=== hit',n,'at',i,'\n',s.join(' | ').slice(0,2600));
}
