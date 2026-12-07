// Minimal protobuf reader + schema extraction from StarCitizen.exe (no external packages).
'use strict';
const fs = require('fs');

function readVarint(buf, pos) {
  let result = 0n, shift = 0n, b;
  do {
    if (pos >= buf.length) throw new Error('varint past end');
    b = buf[pos++];
    result |= BigInt(b & 0x7f) << shift;
    shift += 7n;
    if (shift > 70n) throw new Error('varint too long');
  } while (b & 0x80);
  return [result, pos];
}

// Raw decode: returns list of {no, wt, val} where val is BigInt (wt0), Buffer (wt2), Buffer(4/8 bytes) for fixed.
function rawFields(buf, start = 0, end = buf.length, strict = true) {
  const out = [];
  let pos = start;
  while (pos < end) {
    let tag; [tag, pos] = readVarint(buf, pos);
    const no = Number(tag >> 3n), wt = Number(tag & 7n);
    if (no === 0) throw new Error('field 0');
    let val;
    if (wt === 0) { [val, pos] = readVarint(buf, pos); }
    else if (wt === 1) { val = buf.subarray(pos, pos + 8); pos += 8; }
    else if (wt === 5) { val = buf.subarray(pos, pos + 4); pos += 4; }
    else if (wt === 2) { let len; [len, pos] = readVarint(buf, pos); len = Number(len); if (pos + len > end) throw new Error('len past end'); val = buf.subarray(pos, pos + len); pos += len; }
    else throw new Error('bad wire type ' + wt);
    if (pos > end) throw new Error('past end');
    out.push({ no, wt, val });
  }
  return out;
}

const str = b => b.toString('utf8');

function parseDesc(buf, spec) {
  // spec: {fieldNo: [name, kind, repeated]} kind: 'str' | 'int' | 'bool' | sub-spec object
  const obj = {};
  for (const f of rawFields(buf)) {
    const s = spec[f.no];
    if (!s) continue;
    const [name, kind, rep] = s;
    let v;
    if (kind === 'str') v = str(f.val);
    else if (kind === 'int') v = Number(BigInt.asIntN(32, f.val));
    else if (kind === 'bool') v = f.val !== 0n;
    else v = parseDesc(f.val, kind);
    if (rep) (obj[name] = obj[name] || []).push(v); else obj[name] = v;
  }
  return obj;
}

const EnumValue = { 1: ['name', 'str'], 2: ['number', 'int'] };
const Enum = { 1: ['name', 'str'], 2: ['value', EnumValue, true] };
const Field = { 1: ['name', 'str'], 3: ['number', 'int'], 4: ['label', 'int'], 5: ['type', 'int'], 6: ['type_name', 'str'], 9: ['oneof_index', 'int'], 17: ['proto3_optional', 'bool'] };
const Message = { 1: ['name', 'str'], 2: ['field', Field, true], 4: ['enum_type', Enum, true] };
Message[3] = ['nested_type', Message, true];
const Method = { 1: ['name', 'str'], 2: ['input_type', 'str'], 3: ['output_type', 'str'], 5: ['client_streaming', 'bool'], 6: ['server_streaming', 'bool'] };
const Service = { 1: ['name', 'str'], 2: ['method', Method, true] };
const FileD = { 1: ['name', 'str'], 2: ['package', 'str'], 3: ['dependency', 'str', true], 4: ['message_type', Message, true], 5: ['enum_type', Enum, true], 6: ['service', Service, true], 12: ['syntax', 'str'] };
const FILE_FIELDS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);

// Find a serialized FileDescriptorProto whose name field is `name`; walk fields until they stop making sense.
function findFileDescriptor(exe, name) {
  const needle = Buffer.from(name);
  let idx = -1;
  while ((idx = exe.indexOf(needle, idx + 1)) !== -1) {
    if (exe[idx - 2] !== 0x0a || exe[idx - 1] !== needle.length) continue;
    const start = idx - 2;
    let pos = start, lastGood = start, sawPackage = false;
    try {
      while (pos < exe.length) {
        let tag, p; [tag, p] = readVarint(exe, pos);
        const no = Number(tag >> 3n), wt = Number(tag & 7n);
        if (!FILE_FIELDS.has(no)) break;
        if (wt === 2) { let len; [len, p] = readVarint(exe, p); p += Number(len); }
        else if (wt === 0) { [, p] = readVarint(exe, p); }
        else break;
        if (no === 2) sawPackage = true;
        pos = p; lastGood = p;
      }
    } catch { /* stop */ }
    if (!sawPackage) continue;
    // Shrink until it parses cleanly with the descriptor schema.
    for (let end = lastGood; end > start; ) {
      try { const d = parseDesc(exe.subarray(start, end), FileD); if (d.package) return d; } catch { }
      break;
    }
  }
  return null;
}

function loadSchema(exePath) {
  const exe = fs.readFileSync(exePath);
  const files = ['sc/game/telemetry/v1/types.proto', 'sc/game/telemetry/v1/api.proto'].map(n => findFileDescriptor(exe, n));
  if (files.some(f => !f)) throw new Error('telemetry schema not found in ' + exePath);
  // Build lookup: full name -> message/enum
  const messages = {}, enums = {};
  const services = [];
  for (const f of files) {
    const pkg = '.' + f.package;
    const walkMsg = (m, prefix) => {
      const full = prefix + '.' + m.name;
      messages[full] = m;
      (m.enum_type || []).forEach(e => enums[full + '.' + e.name] = e);
      (m.nested_type || []).forEach(n => walkMsg(n, full));
    };
    (f.message_type || []).forEach(m => walkMsg(m, pkg));
    (f.enum_type || []).forEach(e => enums[pkg + '.' + e.name] = e);
    (f.service || []).forEach(s => services.push({ ...s, full: f.package + '.' + s.name }));
  }
  return { files, messages, enums, services };
}

// Typed decode using schema -> plain JS object (enums as names, int64 as Number).
const T = { DOUBLE: 1, FLOAT: 2, INT64: 3, UINT64: 4, INT32: 5, FIXED64: 6, FIXED32: 7, BOOL: 8, STRING: 9, MESSAGE: 11, BYTES: 12, UINT32: 13, ENUM: 14, SFIXED32: 15, SFIXED64: 16, SINT32: 17, SINT64: 18 };

function decodeScalar(type, wt, val) {
  switch (type) {
    case T.DOUBLE: return val.readDoubleLE(0);
    case T.FLOAT: return val.readFloatLE(0);
    case T.INT64: return Number(BigInt.asIntN(64, val));
    case T.UINT64: return Number(val);
    case T.INT32: return Number(BigInt.asIntN(32, val));
    case T.UINT32: return Number(BigInt.asUintN(32, val));
    case T.FIXED32: return val.readUInt32LE(0);
    case T.SFIXED32: return val.readInt32LE(0);
    case T.FIXED64: return Number(val.readBigUInt64LE(0));
    case T.SFIXED64: return Number(val.readBigInt64LE(0));
    case T.BOOL: return val !== 0n;
    case T.SINT32: case T.SINT64: { const n = val; return Number((n >> 1n) ^ -(n & 1n)); }
    default: return null;
  }
}

function decodeMessage(schema, typeName, buf) {
  const m = schema.messages[typeName];
  if (!m) return null;
  const byNo = {};
  (m.field || []).forEach(f => byNo[f.number] = f);
  const obj = {};
  for (const rf of rawFields(buf)) {
    const f = byNo[rf.no];
    if (!f) continue;
    const rep = f.label === 3;
    const push = v => { if (rep) (obj[f.name] = obj[f.name] || []).push(v); else obj[f.name] = v; };
    if (f.type === T.MESSAGE) push(decodeMessage(schema, f.type_name, rf.val));
    else if (f.type === T.STRING) push(str(rf.val));
    else if (f.type === T.BYTES) push(rf.val.toString('base64'));
    else if (f.type === T.ENUM) {
      const nums = rf.wt === 2 ? rawPackedVarints(rf.val) : [rf.val];
      const e = schema.enums[f.type_name];
      nums.forEach(n => { const v = (e && (e.value || []).find(x => BigInt(x.number) === n)); push(v ? v.name : Number(n)); });
    } else if (rf.wt === 2 && rep) {
      // packed repeated scalars
      const size = (f.type === T.FLOAT || f.type === T.FIXED32 || f.type === T.SFIXED32) ? 4 : (f.type === T.DOUBLE || f.type === T.FIXED64 || f.type === T.SFIXED64) ? 8 : 0;
      if (size) for (let i = 0; i + size <= rf.val.length; i += size) push(decodeScalar(f.type, size === 4 ? 5 : 1, rf.val.subarray(i, i + size)));
      else rawPackedVarints(rf.val).forEach(n => push(decodeScalar(f.type, 0, n)));
    } else push(decodeScalar(f.type, rf.wt, rf.val));
  }
  return obj;
}

function rawPackedVarints(buf) { const out = []; let p = 0; while (p < buf.length) { let v; [v, p] = readVarint(buf, p); out.push(v); } return out; }

// Minimal encoder for requests (string / varint / bool fields only).
function encVarint(n) { n = BigInt.asUintN(64, BigInt(n));   // negatives as 64-bit (protobuf's rule): the loop always ends
  const b = []; do { let x = Number(n & 0x7fn); n >>= 7n; if (n) x |= 0x80; b.push(x); } while (n); return Buffer.from(b); }
function encodeMessage(schema, typeName, obj) {
  const m = schema.messages[typeName]; const parts = [];
  for (const f of (m.field || [])) {
    const v = obj[f.name]; if (v === undefined || v === null) continue;
    if (f.type === T.STRING) { const b = Buffer.from(String(v)); parts.push(encVarint((f.number << 3) | 2), encVarint(b.length), b); }
    else if ([T.INT32, T.INT64, T.UINT32, T.UINT64, T.BOOL, T.ENUM].includes(f.type)) {
      let n = typeof v === 'boolean' ? (v ? 1 : 0) : v;
      if (f.type === T.ENUM && typeof v === 'string') { const e = schema.enums[f.type_name]; n = (e.value.find(x => x.name === v) || { number: 0 }).number; }
      parts.push(encVarint(f.number << 3), encVarint(n));
    }
  }
  return Buffer.concat(parts);
}

module.exports = { loadSchema, decodeMessage, encodeMessage, rawFields };

if (require.main === module) {
  const s = loadSchema(process.argv[2]);
  if (process.argv[3] === '--json') { console.log(JSON.stringify({ messages: s.messages, enums: s.enums, services: s.services }, null, 1)); return; }
  for (const sv of s.services) { console.log('SERVICE', sv.full); sv.method.forEach(m => console.log('  ', m.name, m.input_type, '->', m.output_type, m.server_streaming ? '(stream)' : '')); }
  console.log('messages:', Object.keys(s.messages).length, 'enums:', Object.keys(s.enums).length);
}
