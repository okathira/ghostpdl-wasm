# WASM and embedded resource size

The **WASM size analysis** workflow builds the existing Dockerfile's `build` stage. Its job summary and short-lived `wasm-size-report` artifact include the WASM section table, transfer sizes, ROMFS group totals, and a per-file JSON inventory.

For an existing artifact, run `node tools/size/report.mjs dist/gs.wasm`. To include ROMFS attribution, supply the unmodified build's generated C and verbose build log, and use the same GhostPDL checkout that supplied the Docker build context.

```sh
node --test tools/size/*.test.mjs
node tools/size/report.mjs gs.wasm gsromfs1.c build.log ghostpdl size.json
```

## Reading the measurements

- The section table counts each section's payload and its ID and LEB128 length, plus the eight-byte module header. The total must equal the file length. gzip level 9 and Brotli quality 11 are whole-file measurements with the Node codec versions recorded in the report. Transfer sizes depend on the server's compression settings.
- Each generated ROMFS inode supplies its path, logical length, compression flag, and actual stored block lengths. Logical length is the byte count after any PostScript compaction and before zlib compression. Source sizes come from the named build inputs. The merged `gs_init.ps` source size adds the main file and inputs named in the mkromfs include log. A source can contribute both to a merged file and to its own ROMFS entry.
- The GhostPDL build invokes mkromfs with `-c` for zlib compression, `-b` for uncompressed payloads, `-C` to compact PostScript, and `-B` to turn off compaction. The generator defaults to zlib level 6 with 16 KiB uncompressed blocks. The standard fonts are uncompressed in ROMFS. CIDFSubst and ICC profiles use zlib, while CMaps use both PostScript compaction and zlib. Init includes a merged and compacted `gs_init.ps`, plus separate files with compaction controlled by the build arguments.
- Inode bytes include payload, headers, block descriptors, paths, and padding. Their sum must agree with mkromfs's printed total. The trailing zero words and wasm32 pointer table are counted separately from the C declarations. The report reconstructs the zero-initialized memory from the default build's active data segments, then searches it for the exact inode bytes before the trailing words. The WASM data column counts physically encoded segment bytes at matched addresses. The remaining bytes can include segment metadata, other static data, pointer and terminator bytes, and any unmatched inode bytes. This accounting does not predict the raw or compressed size change from rebuilding with resources removed.

## Compatibility implications

| Resource | What to verify before changing it |
| --- | --- |
| Fonts | PDFs and PostScript that rely on built-in fonts or substitute fonts can change glyph shapes, metrics, and layout. |
| CIDFSubst | Ghostscript's PDF and PostScript paths fall back to DroidSansFallback for missing CID fonts. Exercise unembedded CJK fonts and compare glyph coverage and rendering. |
| CMaps | Named and inherited CMaps are used for composite fonts. Exercise CJK PDFs with horizontal and vertical writing and check glyph mapping and text extraction. |
| ICC profiles | The color manager loads defaults from the embedded profile directory. Compare grayscale, RGB, and CMYK conversions, including PDF input with output intents. |
| Init | The interpreter loads the merged startup program for operators, resources, and font setup. Verify interpreter startup and representative PDF and PostScript execution. |

The measurement uses the default build and preserves its resources. The compatibility implications follow from the interpreter's lookup paths and need targeted fixtures if a future change removes or rearranges inputs.
