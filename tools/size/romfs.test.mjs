import { deepEqual, throws } from 'node:assert/strict';
import { test } from 'node:test';
import { readBuildLog, readRomfs } from './romfs.mjs';

const generated = `
    /* this code assumes a little endian target platform */
    static const uint32_t node_0[] = {
    0x03000080, /* compression_flag_bit + file length */
    0x02000000,0x10000000, /* data_block_length, offset to data_block */
    /* file name 'ab' */
    0x00006261,
    0x00000201,
    0 }; /* end-of-node */
    const uint32_t *gs_romfs[] = { node_0, 0 };
`;

test('reads stored payload and structure bytes separately from logical bytes', () => {
  const [{ bytes, ...inode }] = readRomfs(generated);
  deepEqual(inode, {
    name: 'ab', logicalBytes: 3, compressed: true, blocks: 1, storedBytes: 2, structureBytes: 20,
  });
  deepEqual(bytes, Buffer.from('8000000300000002000000106162000001020000', 'hex'));
  throws(() => readRomfs(generated.replace('0x10000000', '0x0c000000')), /block offset/);
});

test('reads the Init source list and cross-check total from the build log', () => {
  const log = `#13 15.1 writing romfs data to './obj/gsromfs1_.c'
#13 15.1 including: './Resource/Init/gs_fonts.ps'
#13 15.2 Total %rom% structure size is 20 bytes.`;
  deepEqual(readBuildLog(log), { mergedInputs: ['Resource/Init/gs_fonts.ps'], structureBytes: 20 });
  throws(() => readBuildLog(log.replace('gsromfs1_', 'xpsromfs1_')), /Missing gsromfs1/);
});
