import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const header = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]);
const sectionNames = [
  'Custom', 'Type', 'Import', 'Function', 'Table', 'Memory', 'Global',
  'Export', 'Start', 'Element', 'Code', 'Data', 'Data count', 'Tag',
];

function readU32(bytes, offset) {
  let value = 0;
  for (let i = 0; i < 5 && offset + i < bytes.length; i += 1) {
    const byte = bytes[offset + i];
    if (i === 4 && byte > 15) break;
    value += (byte & 127) * 2 ** (7 * i);
    if (byte < 128) return [value, offset + i + 1];
  }
  throw new Error(`Invalid u32 LEB128 at byte ${offset}`);
}

export function readSections(bytes) {
  if (!bytes.subarray(0, header.length).equals(header)) {
    throw new Error('Expected a WebAssembly version 1 module');
  }

  const sections = [];
  let offset = header.length;
  while (offset < bytes.length) {
    const start = offset;
    const id = bytes[offset++];
    const [payloadBytes, payloadOffset] = readU32(bytes, offset);
    offset = payloadOffset + payloadBytes;
    if (offset > bytes.length) throw new Error(`Truncated section ${id} at byte ${start}`);
    sections.push({
      id,
      name: sectionNames[id] ?? `Section ${id}`,
      payloadOffset,
      payloadBytes,
      framingBytes: payloadOffset - start,
    });
  }

  const accountedBytes = sections.reduce(
    (total, section) => total + section.framingBytes + section.payloadBytes, header.length,
  );
  if (accountedBytes !== bytes.length) throw new Error('WASM section sizes do not sum to file size');
  return { headerBytes: header.length, sections, accountedBytes };
}

export function measureWasm(bytes) {
  const sections = readSections(bytes);
  return {
    ...sections,
    transfer: {
      rawBytes: bytes.length,
      gzipBytes: gzipSync(bytes, { level: 9 }).length,
      brotliBytes: brotliCompressSync(bytes, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
      }).length,
      node: process.versions.node,
      zlib: process.versions.zlib,
      brotli: process.versions.brotli,
    },
  };
}
