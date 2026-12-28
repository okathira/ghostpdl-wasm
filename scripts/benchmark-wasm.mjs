import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { cpus, release } from "node:os";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { PNG } from "pngjs";
import { fixtures, initialize, loadFactory, readPdf, readWasm, render } from "./benchmark-wasm-trial.mjs";

const [reportPath, ...variantPaths] = process.argv.slice(2);
assert.ok(reportPath && variantPaths.length, "Usage: node scripts/benchmark-wasm.mjs REPORT.json BASELINE_DIR [VARIANT_DIR...]");
const variants = variantPaths.map(path => ({ path: resolve(path), name: basename(resolve(path)) }));
assert.equal(new Set(variants.map(({ name }) => name)).size, variants.length, "Variant directory names must be unique");
const reference = variants[0].name;
const warmupRounds = 2;
const measuredRounds = 12;
const metrics = ["compileMs", "initMs", "renderMs"];
const os = (await readFile("/etc/os-release", "utf8").catch(error => {
  if (error.code !== "ENOENT") throw error;
  return "";
})).match(/^PRETTY_NAME="([^"]+)"/m)?.[1] ?? process.platform;
const environment = {
  os, kernel: release(), arch: process.arch, cpu: cpus()[0]?.model, logicalCpus: cpus().length,
  node: process.version, v8: process.versions.v8,
};
const settings = { reference, warmupRounds, measuredRounds, renderDpi: 144, maxPages: 2, timingFixture: fixtures[0] };
console.log(`### WASM benchmark

${environment.os} (${environment.kernel}, ${environment.arch}), ${environment.cpu} (${environment.logicalCpus} logical CPUs), Node ${environment.node}, V8 ${environment.v8}.

Baseline \`${reference}\`. PDF rendering uses \`png16m\` at 144 dpi for the first two pages available.`);

function comparePixels(expected, actual) {
  assert.deepEqual([actual.width, actual.height], [expected.width, expected.height], "Page dimensions changed");
  let changed = 0;
  let max = 0;
  let squaredError = 0;
  for (let i = 0; i < expected.data.length; i += 4) {
    let pixelMax = 0;
    for (let channel = 0; channel < 3; channel++) {
      const delta = Math.abs(expected.data[i + channel] - actual.data[i + channel]);
      pixelMax = Math.max(pixelMax, delta);
      squaredError += delta ** 2;
    }
    if (pixelMax) changed++;
    max = Math.max(max, pixelMax);
  }
  const pixels = expected.width * expected.height;
  return { changed, pixels, max, rmse: Math.sqrt(squaredError / (pixels * 3)) };
}

// Compare decoded RGB before timing. PNG metadata and compression can differ
// without changing what a reader sees.
const referencePages = new Map();
const comparisons = [];
console.log(`
| Variant | PDF | Page | Dimensions | Changed pixels | Max channel delta | RGB RMSE |
| --- | --- | ---: | --- | ---: | ---: | ---: |`);
for (const { path, name } of variants) {
  const load = await loadFactory(path);
  const module = await WebAssembly.compile(await readWasm(path));
  for (const fixture of fixtures) {
    const outputs = render(await initialize(load, module), await readPdf(fixture));
    const pages = outputs.map(bytes => PNG.sync.read(Buffer.from(bytes)));
    if (name === reference) referencePages.set(fixture, pages);
    const expected = referencePages.get(fixture);
    assert.equal(pages.length, expected.length, `${name}: ${fixture} page count changed`);
    for (const [index, page] of pages.entries()) {
      const { width, height } = page;
      const { changed, pixels, max, rmse } = comparePixels(expected[index], page);
      comparisons.push({ name, fixture, page: index + 1, width, height, changed, pixels, max, rmse });
      console.log(`| ${name} | ${fixture} | ${index + 1} | ${width} × ${height} | ${changed}/${pixels} (${(100 * changed / pixels).toFixed(4)}%) | ${max} | ${rmse.toFixed(4)} |`);
    }
  }
}

const sizes = [];
console.log(`
| Variant | File | Raw bytes | gzip -9 bytes | Brotli quality 11 bytes | SHA-256 |
| --- | --- | ---: | ---: | ---: | --- |`);
for (const { path, name } of variants) {
  for (const file of ["gs.wasm", "gs.js"]) {
    const bytes = await readFile(resolve(path, file));
    const raw = bytes.length;
    const gzip = gzipSync(bytes, { level: 9 }).length;
    const brotli = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    sizes.push({ name, file, raw, gzip, brotli, sha256 });
    console.log(`| ${name} | ${file} | ${raw} | ${gzip} | ${brotli} | \`${sha256}\` |`);
  }
}

const trial = fileURLToPath(new URL("./benchmark-wasm-trial.mjs", import.meta.url));
const samples = [];
for (let round = 0; round < warmupRounds + measuredRounds; round++) {
  const position = round - warmupRounds;
  const rotation = (position + variants.length * warmupRounds) % variants.length;
  const order = [...variants.slice(rotation), ...variants.slice(0, rotation)];
  if (Math.floor(position / variants.length) % 2 !== 0) order.reverse();
  for (const [index, { path }] of order.entries()) {
    const sample = JSON.parse(execFileSync(process.execPath, [trial, path], { encoding: "utf8" }));
    samples.push({ round: round + 1, position: index + 1, warmup: position < 0, ...sample });
  }
}

function quantile(sorted, fraction) {
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  return sorted[lower] + (sorted[Math.ceil(position)] - sorted[lower]) * (position - lower);
}

const timings = variants.map(({ name }) => {
  const measured = samples.filter(sample => sample.variant === name && !sample.warmup);
  const statistics = Object.fromEntries(metrics.map(metric => {
    const sorted = measured.map(sample => sample[metric]).sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    return [metric, { median: quantile(sorted, 0.5), q1, q3, iqr: q3 - q1 }];
  }));
  return { name, count: measured.length, statistics };
});
console.log(`
After ${warmupRounds} discarded rounds, ${measuredRounds} rounds rotate and reverse the variant order. Each trial uses a fresh Node process and preloaded bytes. Compile is the wall time to resolve \`WebAssembly.compile\` in that process and can overlap with later V8 tier-up. Init is Emscripten startup and instantiation with the compiled module. Render includes input and output in the in-memory filesystem for \`${fixtures[0]}\` after one untimed render on the same compiled module.

| Variant | n | Cold compile (ms) | Precompiled init (ms) | Warm PDF render (ms) |
| --- | ---: | ---: | ---: | ---: |`);
for (const { name, count, statistics } of timings) {
  const cells = metrics.map(key => {
    const { median, q1, q3, iqr } = statistics[key];
    return `${median.toFixed(2)} [${q1.toFixed(2)}–${q3.toFixed(2)}], IQR ${iqr.toFixed(2)}`;
  });
  console.log(`| ${name} | ${count} | ${cells.join(" | ")} |`);
}

console.log(`
<details>
<summary>Individual timings (ms)</summary>

| Round | Position | Warmup | Variant | Compile | Init | Render |
| ---: | ---: | --- | --- | ---: | ---: | ---: |`);
for (const sample of samples) {
  const { round, position, warmup, variant } = sample;
  console.log(`| ${round} | ${position} | ${warmup} | ${variant} | ${metrics.map(key => sample[key].toFixed(3)).join(" | ")} |`);
}
console.log("\n</details>");
await writeFile(reportPath, JSON.stringify({ environment, settings, comparisons, sizes, timings, samples }, null, 2) + "\n");
