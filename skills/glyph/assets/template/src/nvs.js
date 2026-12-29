// Minimal ESP-IDF NVS partition image writer (format v2, single namespace, string and u8 values).
// Checked byte-for-byte against ESP-IDF's nvs_partition_gen.py (test/fixtures/nvs-golden.*).

const PAGE = 4096;
const ENTRIES_PER_PAGE = 126;
const TYPE_U8 = 0x01;
const TYPE_STR = 0x21;
const NS_TYPE = 0x01;

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

// zlib.crc32(data, start) semantics (what nvs_partition_gen.py uses, with start 0xFFFFFFFF).
export function crc32(buf, start = 0) {
  let c = (start ^ 0xffffffff) >>> 0;
  for (const b of buf) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const NVS_CRC = (buf) => crc32(buf, 0xffffffff);

function entryHeader({ ns, type, span, key }) {
  const e = Buffer.alloc(32, 0xff);
  e[0] = ns; e[1] = type; e[2] = span; e[3] = 0xff;
  const k = Buffer.alloc(16, 0); Buffer.from(key, 'utf8').copy(k);
  k.copy(e, 8);
  return e;
}
const sealEntry = (e) => { e.writeUInt32LE(NVS_CRC(Buffer.concat([e.subarray(0, 4), e.subarray(8, 32)])), 4); return e; };

// items: [{ key, type: 'string' | 'u8', value }]. Returns a Buffer of exactly `size` bytes.
export function buildNvs(namespace, items, size = 0x5000) {
  if (namespace.length > 15) throw new Error(`NVS namespace "${namespace}" is longer than 15 characters.`);
  const entries = [];
  const nsEntry = entryHeader({ ns: 0, type: NS_TYPE, span: 1, key: namespace });
  nsEntry[24] = 1;                                   // namespace index
  entries.push(sealEntry(nsEntry));
  for (const { key, type, value } of items) {
    if (key.length > 15) throw new Error(`NVS key "${key}" is longer than 15 characters.`);
    if (type === 'u8') {
      const e = entryHeader({ ns: 1, type: TYPE_U8, span: 1, key });
      e[24] = value ? 1 : 0;
      entries.push(sealEntry(e));
    } else if (type === 'string') {
      const data = Buffer.concat([Buffer.from(value, 'utf8'), Buffer.from([0])]);
      if (data.length > 4000) throw new Error(`NVS string "${key}" is too long.`);
      const dataEntries = Math.ceil(data.length / 32);
      const e = entryHeader({ ns: 1, type: TYPE_STR, span: 1 + dataEntries, key });
      e.writeUInt16LE(data.length, 24); e.writeUInt16LE(0xffff, 26); e.writeUInt32LE(NVS_CRC(data), 28);
      entries.push(sealEntry(e));
      const padded = Buffer.alloc(dataEntries * 32, 0xff); data.copy(padded);
      for (let i = 0; i < dataEntries; i++) entries.push(padded.subarray(i * 32, (i + 1) * 32));
    } else throw new Error(`Unsupported NVS type "${type}" for "${key}".`);
  }
  if (entries.length > ENTRIES_PER_PAGE) throw new Error('Too many settings to fit one NVS page.');
  if (size < PAGE * 3 || size % PAGE) throw new Error('NVS partition size must be at least 3 pages and a multiple of 4096.');

  const out = Buffer.alloc(size, 0xff);
  // page 0 header: state ACTIVE, seq 0, version 0xFE (v2), crc over bytes 4..27
  out.writeUInt32LE(0xfffffffe, 0); out.writeUInt32LE(0, 4); out[8] = 0xfe;
  out.writeUInt32LE(NVS_CRC(out.subarray(4, 28)), 28);
  // entry state bitmap: 2 bits per entry, 0b10 = written, 0b11 = empty
  const bitmap = out.subarray(32, 64); bitmap.fill(0xff);
  entries.forEach((_, i) => { bitmap[i >> 2] &= ~(1 << ((i % 4) * 2)); });
  entries.forEach((e, i) => e.copy(out, 64 + i * 32));
  return out;
}
