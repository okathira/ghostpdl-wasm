import { statSync } from 'node:fs';
import { join } from 'node:path';

const blockSize = 16384;
const alignWord = (bytes) => Math.ceil(bytes / 4) * 4;
const sum = (items, key) => items.reduce((total, item) => total + item[key], 0);

// This is the little-endian C initializer emitted by GhostPDL base/mkromfs.c.
// Integer fields within each stored inode are big-endian.
export function readRomfs(cSource) {
  if (!cSource.includes('this code assumes a little endian target platform')) {
    throw new Error('Expected little-endian mkromfs output');
  }
  const nodes = [...cSource.matchAll(/static const uint32_t node_(\d+)\[\]\s*=\s*\{([^}]+)\};/g)];
  const table = cSource.match(/const uint32_t \*gs_romfs\[\]\s*=\s*\{([^}]+)\};/);
  const expectedTable = [...nodes.map((node) => `node_${node[1]}`), '0'].join(',');
  if (!nodes.length || table?.[1].replace(/\s/g, '') !== expectedTable) {
    throw new Error('Unexpected mkromfs node table');
  }

  return nodes.map(([, , initializer]) => {
    const name = initializer.match(/\/\* file name '([^']+)' \*\//)?.[1];
    const words = initializer.replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((word) => word.trim());
    if (!name || words.pop() !== '0' || !words.every((word) => /^0x[0-9a-f]{8}$/.test(word))) {
      throw new Error('Unexpected mkromfs node initializer');
    }
    const bytes = Buffer.alloc(words.length * 4);
    words.forEach((word, index) => bytes.writeUInt32LE(Number(word), index * 4));

    const sizeAndFlag = bytes.readUInt32BE(0);
    const logicalBytes = sizeAndFlag & 0x7fffffff;
    const compressed = sizeAndFlag >= 0x80000000;
    const blocks = Math.ceil(logicalBytes / blockSize);
    const headerBytes = 4 + 8 * blocks + alignWord(Buffer.byteLength(name) + 1);
    let offset = headerBytes;
    let storedBytes = 0;
    for (let block = 0; block < blocks; block += 1) {
      const descriptor = 4 + 8 * block;
      const length = bytes.readUInt32BE(descriptor);
      if (bytes.readUInt32BE(descriptor + 4) !== offset) {
        throw new Error(`Unexpected mkromfs block offset for ${name}`);
      }
      offset += alignWord(length);
      storedBytes += length;
    }
    if (offset !== bytes.length || (!compressed && storedBytes !== logicalBytes)) {
      throw new Error(`Unexpected mkromfs inode size for ${name}`);
    }
    return { name, logicalBytes, compressed, blocks, storedBytes, structureBytes: bytes.length, bytes };
  });
}

export function readBuildLog(log) {
  const build = log.match(
    /writing romfs data to '[^'\n]*\/gsromfs1_[^'\n]*\.c'([\s\S]*?)Total %rom% structure size is (\d+) bytes\./,
  );
  if (!build) throw new Error('Missing gsromfs1 mkromfs output in the Docker build log');
  const mergedInputs = [...build[1].matchAll(/including: '\.\/?([^'\n]+)'/g)]
    .map((match) => match[1]);
  if (!mergedInputs.length) throw new Error('Missing mkromfs merged Init inputs in the build log');
  return { mergedInputs, structureBytes: Number(build[2]) };
}

function category(name) {
  if (name.startsWith('iccprofiles/')) return 'ICC profiles';
  const directories = { Font: 'Fonts', CMap: 'CMaps', CIDFSubst: 'CIDFSubst', Init: 'Init' };
  const resource = name.match(/^Resource\/([^/]+)\//);
  return directories[resource?.[1]] ?? 'Other ROMFS files';
}

export function measureRomfs(cSource, log, sourceRoot, dataSection) {
  const build = readBuildLog(log);
  const files = readRomfs(cSource).map(({ bytes, ...entry }) => {
    const inputs = entry.name === 'Resource/Init/gs_init.ps'
      ? [entry.name, ...build.mergedInputs]
      : [entry.name];
    const sourceBytes = inputs.reduce((total, file) => total + statSync(join(sourceRoot, file)).size, 0);
    return {
      ...entry,
      category: category(entry.name),
      sourceBytes,
      foundInData: dataSection.includes(bytes),
    };
  });
  const storedBytes = sum(files, 'storedBytes');
  const structureBytes = sum(files, 'structureBytes');
  if (structureBytes !== build.structureBytes) {
    throw new Error(`mkromfs log reports ${build.structureBytes} bytes, but C accounts for ${structureBytes}`);
  }

  const categories = [...new Set(files.map((file) => file.category))].map((name) => {
    const group = files.filter((file) => file.category === name);
    return {
      name,
      files: group.length,
      compressed: group.filter((file) => file.compressed).length,
      sourceBytes: sum(group, 'sourceBytes'),
      logicalBytes: sum(group, 'logicalBytes'),
      storedBytes: sum(group, 'storedBytes'),
      structureBytes: sum(group, 'structureBytes'),
    };
  }).sort((a, b) => b.storedBytes - a.storedBytes);

  const matched = files.filter((file) => file.foundInData);
  const matchedStructureBytes = sum(matched, 'structureBytes');
  // Each generated inode has a trailing zero word. The separate pointer table
  // has one 32-bit pointer per node plus a null terminator on wasm32.
  const trailingWordsBytes = 4 * files.length;
  const pointerTableBytes = 4 * (files.length + 1);
  return {
    storedBytes,
    structureBytes,
    trailingWordsBytes,
    pointerTableBytes,
    matchedFiles: matched.length,
    matchedStructureBytes,
    dataRemainderBytes: dataSection.length - matchedStructureBytes,
    mergedInitInputs: build.mergedInputs,
    categories,
    files: files.sort((a, b) => b.storedBytes - a.storedBytes),
  };
}
