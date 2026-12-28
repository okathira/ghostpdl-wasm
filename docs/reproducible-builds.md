# Reproducible Ghostscript builds

`compile.sh` defaults `SOURCE_DATE_EPOCH` to midnight UTC on the `GS_REVISIONDATE` recorded in the pinned GhostPDL submodule's `base/version.mak`. GhostPDL's `mkromfs` uses it for embedded filesystem timestamps. For a native build with the matching Emscripten SDK, you can set `SOURCE_DATE_EPOCH` to positive Unix seconds before running `npm run build`. An invalid value fails the build. This includes zero, which `mkromfs` would replace with the current time. The standard Docker build derives the timestamp inside the container.

From a clean checkout of the same commit, initialize the pinned submodule and run two uncached Linux Docker builds. Use two independent Docker runners for the same isolation as CI.

```sh
git -c core.autocrlf=false submodule update --init --depth 1
docker build --no-cache --pull --output type=local,dest=dist/repro-1 .
docker build --no-cache --pull --output type=local,dest=dist/repro-2 .
(cd dist/repro-1 && sha256sum gs.js gs.wasm) > dist/repro-1/sha256sums.txt
(cd dist/repro-2 && sha256sum gs.js gs.wasm) > dist/repro-2/sha256sums.txt
diff -u dist/repro-1/sha256sums.txt dist/repro-2/sha256sums.txt
```

The Reproducibility workflow checks `gs.js` and `gs.wasm` on separate Ubuntu 24.04 runners and reports both SHA-256 manifests. Byte-for-byte equality assumes the same source, build options, target architecture and toolchain. The Dockerfile uses mutable image tags. Compare the resolved base image digests in the build logs when investigating a mismatch, and use the same digests to repeat a measurement later. The check covers the two raw build outputs. The optional Binaryen output, npm tarballs and release metadata are outside its scope.
