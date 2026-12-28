import { deepEqual, equal, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { measureWasm, readSections } from './wasm.mjs';

const header = Buffer.from('0061736d01000000', 'hex');

test('accounts for every byte of a valid synthetic module', () => {
  const codeAndData = Buffer.from([
    1, 4, 1, 0x60, 0, 0, // one function type with no parameters or results
    3, 2, 1, 0, // one function of type zero
    10, 4, 1, 2, 0, 0x0b, // one empty function body
    11, 1, 0, // no data segments
  ]);
  const custom = Buffer.from([0, 0x80, 1, 1, 0x78, ...Buffer.alloc(126)]);
  const wasm = Buffer.concat([header, codeAndData, custom, custom]);
  equal(WebAssembly.validate(wasm), true);

  const report = measureWasm(wasm);
  equal(report.accountedBytes, wasm.length);
  equal(report.transfer.rawBytes, wasm.length);
  deepEqual(report.sections.map(({ name, payloadBytes, framingBytes }) => [name, payloadBytes, framingBytes]), [
    ['Type', 4, 2], ['Function', 2, 2], ['Code', 4, 2], ['Data', 1, 2],
    ['Custom', 128, 3], ['Custom', 128, 3],
  ]);
});

test('rejects incorrect headers, invalid lengths and truncated payloads', () => {
  throws(() => readSections(header.subarray(0, 7)), /version 1/);
  for (const tail of [[0], [0, 0x80], [0, 0xff, 0xff, 0xff, 0xff, 0x10]]) {
    throws(() => readSections(Buffer.concat([header, Buffer.from(tail)])), /u32 LEB128/);
  }
  throws(() => readSections(Buffer.concat([header, Buffer.from([0, 2, 0])])), /Truncated section/);
});
