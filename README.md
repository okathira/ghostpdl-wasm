# GhostPDL (Ghostscript) WASM

Run Ghostscript in a browser or Node.js with WebAssembly. The package includes the JavaScript loader, the WASM binary and TypeScript declarations.

## Traceability

**Supply chain traceability is a priority for this project.** We publish with [npm provenance](https://docs.npmjs.com/viewing-package-provenance/) to provide a cryptographically verifiable link between the package you install, the source commit and the workflow that built the JavaScript and WebAssembly files.

To trace a release, select your version of [@okathira/ghostpdl-wasm on npm](https://www.npmjs.com/package/@okathira/ghostpdl-wasm) and open its provenance details.

1. Open **Source Commit** and check that the commit in [okathira/ghostpdl-wasm](https://github.com/okathira/ghostpdl-wasm) matches the release tag.
2. Open the `ghostpdl` submodule at that commit to see the exact GhostPDL source used for the build.
3. Open **Build Summary** to inspect the GitHub Actions run. Check that **Build File** points to `.github/workflows/release.yml`.

## Installation

```sh
npm install @okathira/ghostpdl-wasm
```

This installs the stable release (`latest`). To try a prerelease, install `@okathira/ghostpdl-wasm@next`. Check both channels with `npm view @okathira/ghostpdl-wasm dist-tags` first. A previous prerelease can remain on `next` after a stable release ships.

## Example Usage

This example rewrites a PDF using Ghostscript's `/ebook` preset. It accepts a `Uint8Array` (including a Node.js `Buffer`) and returns the new PDF as a `Uint8Array`. The filenames below live in the module's virtual filesystem.

```js
import loadGhostscript from "@okathira/ghostpdl-wasm";

export async function rewritePDF(input) {
  const gs = await loadGhostscript();
  gs.FS.writeFile("input.pdf", input);
  const status = gs.callMain([
    "-q", "-dBATCH", "-dNOPAUSE",
    "-sDEVICE=pdfwrite", "-dPDFSETTINGS=/ebook",
    "-sOutputFile=output.pdf", "input.pdf",
  ]);
  if (status !== 0) throw new Error(`Ghostscript exited with code ${status}`);
  return gs.FS.readFile("output.pdf");
}
```

In a browser, use `await rewritePDF(new Uint8Array(await file.arrayBuffer()))` with a selected `File`. In Node.js, import `readFile` from `node:fs/promises` and use `await rewritePDF(await readFile("input.pdf"))`.

## TypeScript support

The default export is typed. Import `GhostscriptModule` for an initialized instance or `GhostscriptModuleFactory` for the loader.

```ts
import loadGhostscript, { type GhostscriptModule } from "@okathira/ghostpdl-wasm";

const gs: GhostscriptModule = await loadGhostscript();
```

## Runtime notes

- This build targets Chrome 93+, Firefox 92+, Safari 15.4+ and Node.js 18.3+. CI tests Node.js and Chrome. The 1.x packages used an older toolchain. Check these targets before upgrading.
- The package includes Ghostscript for PDF and PostScript. It omits the separate PCL and XPS interpreters. File outputs include PDF, BMP, JPEG, PNG, PostScript and TIFF. Run `gs.callMain(["-h"])` for the device list.
- The default import and `@okathira/ghostpdl-wasm/gs.js` expose the same loader. It looks for `gs.wasm` alongside `gs.js`.
- If your bundler moves the binary, serve the file exported as `@okathira/ghostpdl-wasm/gs.wasm` at a known URL and pass its bytes to the loader. This example uses `/assets/gs.wasm`.

```js
import loadGhostscript from "@okathira/ghostpdl-wasm";

const response = await fetch("/assets/gs.wasm");
if (!response.ok) throw new Error(`WASM request failed: ${response.status}`);
const gs = await loadGhostscript({ wasmBinary: await response.arrayBuffer() });
```

## Which GhostPDL version am I using?

Run these commands in the project where you installed the package. The first shows the npm package version. The second asks the installed Ghostscript binary for its exact upstream version.

```sh
npm ls @okathira/ghostpdl-wasm
node --input-type=module -e "import load from '@okathira/ghostpdl-wasm'; (await load()).callMain(['--version'])"
```

To check a release without running it, open the matching [Git tag](https://github.com/okathira/ghostpdl-wasm/tags) (`v` followed by the npm version) and read `ghostpdl.version` at that tag. For older tags without this file, run `--version` as shown above or match the `ghostpdl` submodule commit to an [upstream tag](https://github.com/ArtifexSoftware/ghostpdl/tags). The [version on main](https://github.com/okathira/ghostpdl-wasm/blob/main/ghostpdl.version) can be ahead of the published package.

## Versioning

| Part of the npm version | What it tells you |
| --- | --- |
| Major and minor | Follow the GhostPDL release line, with leading zeros removed. Older 0.x and 1.x packages used independent numbering. |
| Patch | Increases for both upstream fixes and package changes. |
| Suffix such as `-0` or `-1` | Identifies a prerelease on the `next` channel. |

For example, a loader fix can advance the npm patch from `.2` to `.3` while GhostPDL stays at `.2`. Use `--version` to check the exact upstream version.

Because this package follows GhostPDL's release numbering, minor and patch updates may not provide the backward compatibility expected under Semantic Versioning (SemVer). For example, an SDK update could raise the minimum supported browser version without a major version bump.

If you need reproducible installs, pin the exact package version you tested and commit your lockfile.

## When will a new GhostPDL release be available?

You usually don't need to request an update. Every Monday, [Update GhostPDL](https://github.com/okathira/ghostpdl-wasm/actions/workflows/update-ghostpdl.yml) checks for a new stable upstream release and opens a pull request when needed. A maintainer reviews and merges the update. For a verified GhostPDL update, CI creates the release tag, builds and tests the package, then stages it for a maintainer to approve on npm. There is no fixed publication schedule.

Follow the [update PRs](https://github.com/okathira/ghostpdl-wasm/pulls?q=is%3Apr+in%3Atitle+%22Update+GhostPDL%22) for progress. After a PR merges, check the [release workflow](https://github.com/okathira/ghostpdl-wasm/actions/workflows/release.yml) or run `npm view @okathira/ghostpdl-wasm dist-tags` to see what's available.

Please [open an issue](https://github.com/okathira/ghostpdl-wasm/issues/new) if the weekly checks stop running, an update seems to have stalled during review or release, or a missing fix is blocking your work.

## License

This package is licensed under [AGPL-3.0-or-later](https://github.com/okathira/ghostpdl-wasm/blob/main/LICENSE). See [GhostPDL](https://github.com/ArtifexSoftware/ghostpdl) for the upstream source and license.

---

For builds, tests, dependency updates and releases, see [DEVELOPMENT.md](https://github.com/okathira/ghostpdl-wasm/blob/main/DEVELOPMENT.md).
