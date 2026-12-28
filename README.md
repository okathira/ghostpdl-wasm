# GhostPDL (Ghostscript) WASM built with Emscripten

This package provides a WebAssembly (WASM) build of GhostPDL (Ghostscript). It is built with Emscripten on GitHub Actions.

## Traceability

This project prioritizes supply‑chain traceability and publishes artifacts with npm Package Provenance.

Provenance provides a cryptographically verifiable link from the published package back to:

- the source repository and the exact commit that produced it,
- the GitHub Actions workflow/job that built and published it.

To verify a release, open the npm package page for that version and view its Provenance. Confirm that it references this repository (okathira/ghostpdl-wasm), the exact commit SHA that published the version, and the GitHub Actions workflow defined in .github/workflows/release.yml.

## Installation

```bash
npm install @okathira/ghostpdl-wasm
```

To try the GhostPDL 10.08.1 prerelease, install
`@okathira/ghostpdl-wasm@10.8.1-0`. The npm version omits the leading
zero in the minor number. Check the [runtime targets](#runtime-notes)
before upgrading from 1.x.

## Example Usage

The Emscripten FS and callMain APIs are exported.

### Basic usage

```js
import loadWASM from "@okathira/ghostpdl-wasm";

const run = async () => {
  // Load WASM
  const Module = await loadWASM();

  // Read the source PDF file
  const buffer = await fetch("./example.pdf").then((res) => res.arrayBuffer());
  Module.FS.writeFile("example.pdf", new Uint8Array(buffer));

  // Convert PDF to PDF (example settings)
  Module.callMain([
    "-sDEVICE=pdfwrite",
    "-dPDFSETTINGS=/ebook",
    "-dNOPAUSE",
    "-dBATCH",
    "-sOutputFile=example_output.pdf",
    "example.pdf",
  ]);

  // Read the output PDF file
  const output = Module.FS.readFile("example_output.pdf", {
    encoding: "binary",
  });

  // Create a downloadable file
  const file = new File([output], "example_output.pdf", {
    type: "application/pdf",
  });

  // Create a download button
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.innerText = "Download File";
  document.body.appendChild(a);

  // List files in the root directory
  console.log(Module.FS.readdir("/"));
};

run();
```

### Build artifacts can be imported directly

```js
import wasm from "@okathira/ghostpdl-wasm/gs.wasm";
import js from "@okathira/ghostpdl-wasm/gs.js"; // the same as `import loadWASM from "@okathira/ghostpdl-wasm";`
```

## TypeScript support

Type definitions ship with the package. Importing `@okathira/ghostpdl-wasm`
provides typed factory and module helpers, including the virtual filesystem
(`Module.FS`) and `Module.callMain` entry point.

The default export matches the factory emitted by Emscripten (`Module`), and
the bundled declarations extend `EmscriptenModule` from `@types/emscripten` to
surface `GhostscriptModule` and `GhostscriptModuleFactory` for reuse in your
own typings when needed.

## Runtime notes

The Emscripten 7.0.5 build targets Chrome 93+, Firefox 92+, Safari 15.4+
and Node.js 18.3+. These are SDK targets. CI runs on Node.js 24 and
the stable Chrome installed on the GitHub runner.
By default the loader looks for `gs.wasm` next to the JavaScript module.
If your bundler serves the binary separately, you can supply its bytes:

```js
const wasmBinary = await fetch(wasmURL).then(response => response.arrayBuffer());
const gs = await loadWASM({ wasmBinary });
```

The published artifacts are built with the following key options:

- `EM_LD_FLAGS`: `-sFILESYSTEM=1 -sEXPORTED_RUNTIME_METHODS=FS,callMain -sMODULARIZE=1 -sEXPORT_ES6=1 -sINVOKE_RUN=0 -sALLOW_MEMORY_GROWTH=1 -sINCOMING_MODULE_JS_API=... -sBINARYEN_EXTRA_PASSES=...`
- `GS_CONFIGURE_FLAGS`: `--disable-contrib --disable-cups --disable-dbus --disable-fontconfig --disable-gtk --without-libpaper --without-libidn --without-pdftoraster --without-ijs --without-x --with-drivers=BMP,JPEG,PNG,PS,TIFF`

In short, `Module.FS` and `Module.callMain` are preserved for the usage shown above, and Ghostscript drivers are limited to the listed file-output devices.

## Build and test

Use Node.js 24, npm, Git and Docker with BuildKit and Linux containers.
On Windows, check out the submodule with LF line endings.

```sh
git -c core.autocrlf=false submodule update --init --depth 1
npm ci
npm run build:docker
npm test
npm pack --dry-run
```

Docker generates the configure script with Autoconf and Automake, then
builds only the Ghostscript target with the SDK pinned in the Dockerfile.
It exports `dist/gs.js` and `dist/gs.wasm`. The same commands run on pull
requests and release tags. Releases reuse the tested artifacts.

The tests check TypeScript consumers, both JS entry points and the runtime
version. They convert PostScript to PDF, rewrite that PDF, render it to PNG
and check the dimensions and sample pixels.

With Google Chrome installed, run `npm run test:chrome` after building.
CI runs this on pull requests and release tags. It rewrites a sample PDF
and compares the first page pixel by pixel across the default loader
and the `wasmBinary` option. Playwright Core uses the installed browser
and serves the test files in memory.

For a native Linux build with the matching Emscripten SDK, Autoconf,
Automake and Make available, run `npm run build` instead of the Docker build.
To compare a second optimization pass, run `npm run optimize:docker` after
building. This writes `dist/gs.binaryen.wasm` using the SDK's wasm-opt.

## Dependency updates

Git stores a commit for the GhostPDL submodule. `ghostpdl.version` records
the corresponding release number. To stage both for a specific newer
release, use Bash and the version as spelled by Artifex, for example:

```sh
bash scripts/update-ghostpdl.sh 10.08.1
```

With no argument the script uses the authenticated GitHub CLI to find the
latest [stable distribution](https://github.com/ArtifexSoftware/ghostpdl-downloads/releases/latest)
and fetches the matching `ghostpdl-X.Y.Z` source tag. It rejects release
candidates and downgrades.

The **Update GhostPDL** workflow runs on Mondays or on manual dispatch from
the default branch. It pushes a versioned branch and opens a PR. The
organization and repository must allow GitHub Actions to create pull
requests. If that step is blocked, use the comparison link in the job
summary to open the PR. A maintainer may need to approve the CI run for
a PR created by the workflow token.

Dependabot checks npm, GitHub Actions and Docker weekly. A single npm
patch update in one verified Dependabot commit that only modifies
`package.json` or `package-lock.json` is eligible for automatic merging.
After `check` succeeds, the workflow verifies the signed update metadata
and merges only that exact commit under the branch protection rules.
Other updates need manual review. Use `@dependabot rebase` to refresh a
stale PR. Convert it to a draft or close it to hold the update.
Merging to `main` does not create a tag or publish an npm release.

## Publishing a release

### One-time setup for maintainers

Just before the first prerelease, configure a [trusted publisher](https://docs.npmjs.com/trusted-publishers/)
for `@okathira/ghostpdl-wasm` on npm. Select **GitHub Actions**, owner
`okathira`, repository `ghostpdl-wasm` and workflow filename `release.yml`.
Leave the environment blank. Keep **Allow npm publish** and **Allow npm
dist-tag** unchecked. This permits staging and requires maintainer approval
before a version becomes public.

The first publish must succeed within **two days of registration**.
If the configuration expires, delete it on npm and register it again.

Only the stage job requests a GitHub OIDC token. It runs on a GitHub-hosted
runner with Node.js 26 and npm 11.15.0 or newer. The workflow does not use
`NPM_TOKEN`. Verify the first prerelease and its provenance on npm before
revoking the old token and removing its GitHub secret. Once all publishers
use OIDC, require 2FA and disallow token publishing in the package settings.
A dry run cannot verify the OIDC exchange.

### Release tags

Update the npm package version and lockfile together. Merge the change
into `main`, then tag that commit. Push a tag matching
`v` plus the exact version in `package.json`. For example, `1.2.0` requires
`v1.2.0` and targets `latest`. A version such as `1.2.0-rc.1` requires
`v1.2.0-rc.1` and targets `next` as a prerelease.

The workflow validates the tag, runs the Node and Chrome checks and
submits the tested tarball with `npm stage publish`. The dist-tag is set
at staging time. Review the package, version, channel and provenance in
**Staged Packages** on npm. [Approve with 2FA](https://docs.npmjs.com/staged-publishing/)
to publish. Reject any unexpected submission.

For 30 minutes, the read-only verification job checks the public registry
for the exact tarball integrity and expected dist-tag. GitHub Release
creation requires a match. If approval takes longer, approve on npm first,
then use **Re-run failed jobs** while the build artifacts are available.
This also works if only GitHub Release creation failed. Avoid rerunning
the entire workflow, which would try to stage the same version again.
If staging itself fails, check both Staged Packages and the public registry
before retrying. Stop on any integrity mismatch.

## License

### ghostpdl-wasm (this WASM package)

This package is licensed under the AGPLv3. See [LICENSE](./LICENSE).

### ghostpdl (original Ghostscript)

GhostPDL/Ghostscript is licensed under the AGPLv3. See the original repository: <https://github.com/ArtifexSoftware/ghostpdl>
