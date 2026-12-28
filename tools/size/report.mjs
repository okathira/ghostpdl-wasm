import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { measureRomfs } from './romfs.mjs';
import { measureWasm } from './wasm.mjs';

const [wasmPath, cPath, logPath, sourceRoot, jsonPath] = process.argv.slice(2);
if (![1, 5].includes(process.argv.length - 2)) {
  console.error('Usage: node tools/size/report.mjs gs.wasm [gsromfs1.c build.log ghostpdl report.json]');
  process.exit(1);
}

const wasm = readFileSync(wasmPath);
const { headerBytes, sections, accountedBytes, transfer } = measureWasm(wasm);
const sha256 = createHash('sha256').update(wasm).digest('hex');
const bytes = (size) => size.toLocaleString('en-US');
const row = (...cells) => `| ${cells.join(' | ')} |`;
console.log(`## WASM size

SHA-256: \`${sha256}\`

| Raw bytes | gzip level 9 | Brotli quality 11 |
| ---: | ---: | ---: |
${row(bytes(transfer.rawBytes), bytes(transfer.gzipBytes), bytes(transfer.brotliBytes))}

Node ${transfer.node}, zlib ${transfer.zlib}, Brotli ${transfer.brotli}.

| WASM section | Payload bytes | Framing bytes | Total bytes |
| --- | ---: | ---: | ---: |
${row('Module header', 0, bytes(headerBytes), bytes(headerBytes))}`);
for (const section of sections) {
  console.log(row(section.name, bytes(section.payloadBytes), bytes(section.framingBytes),
    bytes(section.payloadBytes + section.framingBytes)));
}
const payloadBytes = sections.reduce((total, section) => total + section.payloadBytes, 0);
console.log(row('Total (checked)', bytes(payloadBytes), bytes(accountedBytes - payloadBytes), bytes(accountedBytes)));

if (cPath) {
  const dataSections = sections.filter((section) => section.id === 11);
  if (dataSections.length !== 1) throw new Error('Expected one WASM data section for ROMFS accounting');
  const { payloadOffset, payloadBytes: dataBytes } = dataSections[0];
  const data = wasm.subarray(payloadOffset, payloadOffset + dataBytes);
  const romfs = measureRomfs(readFileSync(cPath, 'utf8'), readFileSync(logPath, 'utf8'), sourceRoot, data);
  writeFileSync(jsonPath, `${JSON.stringify({ sha256, headerBytes, sections, transfer, romfs }, null, 2)}\n`);

  console.log(`
## Embedded ROMFS

| Group | Files | zlib files | Source bytes | Logical bytes | Stored payload bytes | Inode bytes | WASM data bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${romfs.categories.map((group) => row(group.name, group.files, group.compressed, bytes(group.sourceBytes),
    bytes(group.logicalBytes), bytes(group.storedBytes), bytes(group.structureBytes), bytes(group.wasmBytes))).join('\n')}

- Stored payload total: **${bytes(romfs.storedBytes)} bytes**.
- Inode headers and padding: **${bytes(romfs.structureBytes - romfs.storedBytes)} bytes**.
- Inode total confirmed by mkromfs log: **${bytes(romfs.structureBytes)} bytes**. The generated C also declares ${bytes(romfs.trailingWordsBytes)} bytes of inode terminators and a ${bytes(romfs.pointerTableBytes)}-byte wasm32 pointer table.
- Byte-for-byte matches in reconstructed WASM initial memory cover **${romfs.matchedFiles} of ${romfs.files.length} inodes** and **${bytes(romfs.matchedStructureBytes)} bytes**. Of these, **${bytes(romfs.matchedWasmBytes)} bytes** are physically encoded in the data section's segments. The data section has **${bytes(romfs.dataRemainderBytes)} bytes** outside these matches.

### Largest stored files

| ROMFS path | Source bytes | Logical bytes | Stored payload bytes |
| --- | ---: | ---: | ---: |
${romfs.files.slice(0, 10).map((file) => row(`\`${file.name}\``, bytes(file.sourceBytes),
    bytes(file.logicalBytes), bytes(file.storedBytes))).join('\n')}`);
}
