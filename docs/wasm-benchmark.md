# WASM benchmark

The [WASM optimization benchmark](../.github/workflows/wasm-benchmark.yml) resolves the Dockerfile's base images once per run and records their digests in the job summary. It builds each variant on a separate Ubuntu 24.04 runner using the same GhostPDL submodule, image digests and linker settings. Each build runs the existing Node and Chrome checks. A separate job downloads the builds and compares them on one runner. The job summary and three-day JSON artifact hold the measurements and both file hashes for each build.

To compare existing builds, initialize the GhostPDL submodule, install dependencies with `npm ci --ignore-scripts`, and run the following under Node 24. Each input directory must have a distinct name and contain `gs.js` and `gs.wasm`. The first directory is the pixel reference. For a SIMD experiment, pass the scalar build first and the SIMD build second.

```sh
node scripts/benchmark-wasm.mjs dist/benchmark.json dist/baseline dist/variant
```

The benchmark first compares decoded RGB pixels from three upstream PDFs covering text, vectors, images, color and annotations. It reports per-page changed pixel counts, the largest channel delta and RGB root mean square error on the 0–255 scale. It also records SHA-256 and sizes in bytes for each raw file, gzip level 9 and Brotli quality 11.

Timing uses two discarded rounds and twelve measured rounds with rotating and reversed variant order. A fresh Node process per trial keeps the prior trial's V8 module cache out of the compilation measurement. The timer starts after reading the WASM bytes. Compile time measures when `WebAssembly.compile` resolves. V8 can continue optimizing functions afterward. Initialization measures instantiation and Emscripten runtime startup with a precompiled module. A PDF warmup exercises the same compiled module before a fresh instance renders the representative PDF at 144 dpi, including writing the input and reading the PNGs from the virtual filesystem. The summary shows the median, first and third quartiles, and interquartile range for each phase. The results characterize this Node workload and runner. Chrome is covered by the functional checks.

## SIMD experiment

Select `simd` when dispatching the benchmark. A pull request that changes `scripts/inspect-wasm-simd.sh` selects that comparison automatically. It uses the default `-Os` build, `-Os -msimd128` and an optional `-Os -msimd128 -msse2` build. Each variant uses the same linker flags and records the result of GhostPDL's `configure` SSE2 probe. The comparison job uses `wasm-opt --print` from the pinned SDK image to count static SIMD instructions in the final modules. These counts describe the whole binary and do not indicate how often a PDF exercises those instructions.

In the GhostPDL 10.08.1 experiment with Emscripten 7.0.5, `configure` reported SSE2 support for `-msimd128 -msse2`. The subsequent build failed in `base/gscdevn.c` with incompatible `bool` types, so that variant yielded no artifact or runtime results.

WebKit added fixed-width Wasm SIMD in Safari 16.4. A module that uses SIMD fails Wasm validation on an engine without that feature, including stock Safari 15.4. A future optional SIMD build would need runtime feature detection and a portable fallback to preserve the existing Safari floor. [WebKit Safari 16.4 release notes](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/) · [WebAssembly feature status](https://webassembly.org/features/) · [WebAssembly JavaScript API](https://webassembly.github.io/spec/js-api/#dom-webassembly-compile).
