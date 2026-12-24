// Read one file out of Star Citizen's Data.p4k (a ZIP64 archive, entries stored or zstd). Read-only, no packages.
'use strict';
const fs = require('fs');
const zlib = require('zlib');

function readAt(fd, pos, len) { const b = Buffer.alloc(len); let got = 0; while (got < len) { const n = fs.readSync(fd, b, got, len - got, pos + got); if (!n) break; got += n; } return b.subarray(0, got); }

function findCentralDir(fd, size) {
  const tailLen = Math.min(size, 1 << 20);
  const tail = readAt(fd, size - tailLen, tailLen);
  const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('no end-of-central-directory');
  let cdSize = tail.readUInt32LE(eocd + 12), cdOff = tail.readUInt32LE(eocd + 16), count = tail.readUInt16LE(eocd + 10);
  const loc = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x06, 0x07]), eocd);
  if (loc >= 0) {
    const z64off = Number(tail.readBigUInt64LE(loc + 8));
    const z = readAt(fd, z64off, 56);
    if (z.readUInt32LE(0) !== 0x06064b50) throw new Error('bad zip64 record');
    count = Number(z.readBigUInt64LE(32)); cdSize = Number(z.readBigUInt64LE(40)); cdOff = Number(z.readBigUInt64LE(48));
  }
  return { cdOff, cdSize, count };
}

function* centralEntries(fd, cdOff, cdSize) {
  const CH = 16 << 20;
  let buf = Buffer.alloc(0), filePos = cdOff, end = cdOff + cdSize;
  for (;;) {
    if (buf.length < 65536 && filePos < end) { const n = Math.min(CH, end - filePos); buf = Buffer.concat([buf, readAt(fd, filePos, n)]); filePos += n; }
    if (buf.length < 46 || buf.readUInt32LE(0) !== 0x02014b50) return;
    const method = buf.readUInt16LE(10);
    let csize = buf.readUInt32LE(20), usize = buf.readUInt32LE(24);
    const nlen = buf.readUInt16LE(28), xlen = buf.readUInt16LE(30), clen = buf.readUInt16LE(32);
    let lho = buf.readUInt32LE(42);
    const name = buf.toString('latin1', 46, 46 + nlen);
    // zip64 extra
    let p = 46 + nlen; const xe = p + xlen;
    while (p + 4 <= xe) {
      const id = buf.readUInt16LE(p), sz = buf.readUInt16LE(p + 2); let q = p + 4;
      if (id === 0x0001) {
        if (usize === 0xffffffff) { usize = Number(buf.readBigUInt64LE(q)); q += 8; }
        if (csize === 0xffffffff) { csize = Number(buf.readBigUInt64LE(q)); q += 8; }
        if (lho === 0xffffffff) { lho = Number(buf.readBigUInt64LE(q)); q += 8; }
      }
      p += 4 + sz;
    }
    const extra = buf.subarray(46 + nlen, xe);
    yield { name, method, csize, usize, lho, extra };
    buf = buf.subarray(46 + nlen + xlen + clen);
  }
}

// nothing the panel needs is near this big: a damaged or swapped archive can't fill the memory
const MAX = 128e6, CAP = { maxOutputLength: MAX };
function extract(p4kPath, wanted) {
  const fd = fs.openSync(p4kPath, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const { cdOff, cdSize } = findCentralDir(fd, size);
    const want = wanted.toLowerCase().replace(/\//g, '\\');
    for (const e of centralEntries(fd, cdOff, cdSize)) {
      if (e.name.toLowerCase().replace(/\//g, '\\') !== want) continue;
      const lh = readAt(fd, e.lho, 30);
      if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error('bad local header');
      const dataOff = e.lho + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
      if (e.csize > MAX || e.usize > MAX) throw new Error('unexpectedly large file in the game archive');
      const raw = readAt(fd, dataOff, e.csize);
      if (e.method === 0) return raw;
      if (e.method === 100) return zlib.zstdDecompressSync(raw, CAP);
      if (e.method === 8) return zlib.inflateRawSync(raw, CAP);
      throw new Error('unsupported method ' + e.method + ' (maybe encrypted)');
    }
    return null;
  } finally { fs.closeSync(fd); }
}

// one pass: every entry whose name matches `re` -> { name: Buffer }
function extractMatching(p4kPath, re, max = 500) {
  if (typeof zlib.zstdDecompressSync !== 'function') throw new Error('This Node.js (' + process.version + ') is too old to read the game files: use the runtime\\node.exe that comes with the panel, or Node 24 or newer');
  const fd = fs.openSync(p4kPath, 'r'), out = {};
  try {
    const { cdOff, cdSize } = findCentralDir(fd, fs.fstatSync(fd).size);
    for (const e of centralEntries(fd, cdOff, cdSize)) {
      if (!re.test(e.name) || e.csize > MAX || e.usize > MAX) continue;
      if (Object.keys(out).length >= max) break;
      const lh = readAt(fd, e.lho, 30);
      if (lh.readUInt32LE(0) !== 0x04034b50) continue;
      const raw = readAt(fd, e.lho + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28), e.csize);
      try { out[e.name] = e.method === 0 ? raw : e.method === 100 ? zlib.zstdDecompressSync(raw, CAP) : e.method === 8 ? zlib.inflateRawSync(raw, CAP) : null; } catch { }
    }
    return out;
  } finally { fs.closeSync(fd); }
}

module.exports = { extract, extractMatching };
if (require.main === module) {
  const out = extract(process.argv[2], process.argv[3]);
  if (!out) { console.error('not found'); process.exit(1); }
  if (process.argv[4]) fs.writeFileSync(process.argv[4], out); else process.stdout.write(out.subarray(0, 600));
}
