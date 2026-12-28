import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const header = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]);
const sectionNames = [
  'Custom', 'Type', 'Import', 'Function', 'Table', 'Memory', 'Global',
  'Export', 'Start', 'Element', 'Code', 'Data', 'Data count', 'Tag',
];

function readLeb32(bytes, offset, signed = false) {
  const maxLastByte = signed ? 7 : 15;
  let value = 0;
  for (let i = 0; i < 5 && offset + i < bytes.length; i += 1) {
    const byte = bytes[offset + i];
    const negativeLastByte = signed && byte >= 120 && byte <= 127;
    if (i === 4 && byte > maxLastByte && !negativeLastByte) break;
    value += (byte & 127) * 2 ** (7 * i);
    if (byte < 128) {
      if (signed && (byte & 64)) value -= 2 ** (7 * (i + 1));
      return [value, offset + i + 1];
    }
  }
  throw new Error(`Invalid ${signed ? 'i32' : 'u32'} LEB128 at byte ${offset}`);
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
    const [payloadBytes, payloadOffset] = readLeb32(bytes, offset);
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

export function readDataImage(data) {
  const [count, firstSegment] = readLeb32(data, 0);
  const segments = [];
  let dataOffset = firstSegment;
  let lastEnd = 0;
  for (let i = 0; i < count; i += 1) {
    const [flags, expression] = readLeb32(data, dataOffset);
    if (flags !== 0 || data[expression] !== 0x41) {
      throw new Error('Expected active memory-zero segments with i32.const addresses');
    }
    const [start, endExpression] = readLeb32(data, expression + 1, true);
    if (data[endExpression] !== 0x0b) throw new Error('Invalid data segment offset expression');
    const [size, payloadOffset] = readLeb32(data, endExpression + 1);
    dataOffset = payloadOffset + size;
    const end = start + size;
    // Bound memory use when inspecting a module with a sparse address space.
    if (start < lastEnd || end > 256 * 1024 * 1024 || dataOffset > data.length) {
      throw new Error('Expected ordered, non-overlapping data segments within a 256 MiB image');
    }
    segments.push({ start, end, payloadOffset });
    lastEnd = end;
  }
  if (dataOffset !== data.length) throw new Error('Data segment sizes do not sum to the data section payload');

  const image = Buffer.alloc(lastEnd);
  for (const { start, end, payloadOffset } of segments) {
    data.copy(image, start, payloadOffset, payloadOffset + end - start);
  }
  return { image, segments };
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
