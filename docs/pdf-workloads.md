# Japanese and large PDF checks

Run from the repository root with the normal build in `dist/`, the dependencies installed with `npm ci --ignore-scripts`, and Google Chrome installed. The existing `npm test` and `npm run test:chrome` jobs include the lightweight Japanese check.

The Japanese fixture is generated from scratch and contains no embedded font or ToUnicode stream. It requests the Adobe-Japan1 CID collection using `HeiseiMin-W3` and the predefined horizontal `UniJIS-UCS2-H` CMap. The default build supplies a CID substitute from its ROM filesystem (Droid Sans Fallback in the tested build), so no host or downloaded font is needed. The test checks the positions and shapes of three glyphs and exact text extraction from both the source and the `pdfwrite` output. The raster probes cover the bundled substitute for this horizontal sample. Coverage is limited to these glyphs and this CMap.

## Manual large workload

```sh
node test/profile-pdf-workload.mjs node
node test/profile-pdf-workload.mjs chrome
```

The default workload has 12 pages with one 1536 × 1536 seeded grayscale image per page and a page-specific marker. Optional positional arguments set the page count (2–16) and even image side (256–2048). At the upper bound the source has 64 MiB of image samples plus PDF syntax. Both runtimes rewrite with `pdfwrite` using lossless grayscale compression, then render every rewritten page at 72 dpi and check page count, order, dimensions, image content and margins. This workload exercises large input and output files. Raster memory at higher resolutions is outside its scope. The manual workload is outside the default test suite and has no performance thresholds.

Each conversion uses a fresh Ghostscript instance. The test's `instantiateWasm` callback discovers the exported `WebAssembly.Memory` by type and records `buffer.byteLength` after initialization, after writing the input to the virtual filesystem, and after `callMain` returns. These byte counts describe allocated linear-memory capacity. The amount used inside that capacity is unmeasured. WebAssembly linear memory cannot shrink, so the final capacity is the maximum reached through `callMain` and a final value equal to the post-initialization value indicates zero growth after initialization. Stage time in milliseconds covers instance creation, input copying and `callMain` and excludes WASM compilation, fixture generation, output decoding and pixel checks.

The Node command also reports process RSS in bytes before and after the workload plus Node's lifetime maximum RSS in KiB. Emscripten's MEMFS keeps the input and output file contents in JavaScript memory, where they can contribute to process RSS independently of WASM linear-memory capacity. The process totals also include other resident allocations and can vary with the runtime and garbage collection. The Chrome command executes the workload in a page and has no OS-level renderer or browser RSS measurement. Run each command in a fresh process and compare measurements only with matching inputs and builds.
