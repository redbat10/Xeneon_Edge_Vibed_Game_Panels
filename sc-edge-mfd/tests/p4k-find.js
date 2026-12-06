// List Data.p4k entries whose name matches a pattern (read-only).
const fs=require('fs');const p=process.argv[2], re=new RegExp(process.argv[3],'i');
const fd=fs.openSync(p,'r');const size=fs.fstatSync(fd).size;
const rd=(pos,len)=>{const b=Buffer.alloc(len);fs.readSync(fd,b,0,len,pos);return b;};
const tail=rd(size-(1<<20),1<<20);const loc=tail.lastIndexOf(Buffer.from([0x50,0x4b,0x06,0x07]));
const z=rd(Number(tail.readBigUInt64LE(loc+8)),56);const cdSize=Number(z.readBigUInt64LE(40)),cdOff=Number(z.readBigUInt64LE(48));
let pos=cdOff,end=cdOff+cdSize,buf=Buffer.alloc(0),n=0;
while(true){if(buf.length<65536&&pos<end){const k=Math.min(16<<20,end-pos);buf=Buffer.concat([buf,rd(pos,k)]);pos+=k;}
 if(buf.length<46||buf.readUInt32LE(0)!==0x02014b50)break;
 const nl=buf.readUInt16LE(28),xl=buf.readUInt16LE(30),cl=buf.readUInt16LE(32);const name=buf.toString('latin1',46,46+nl);
 if(re.test(name)&&n++<(+process.argv[4]||40))console.log(name);buf=buf.subarray(46+nl+xl+cl);}
