import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

export const fixtures = [
  "text_graphic_image.pdf",
  "text_graph_image_cmyk_rgb.pdf",
  "annots.pdf",
];

export function readPdf(name) {
  return readFile(new URL(`../ghostpdl/examples/${name}`, import.meta.url));
}

export function readWasm(directory) {
  return readFile(resolve(directory, "gs.wasm"));
}

export async function loadFactory(directory) {
  const { default: load } = await import(pathToFileURL(resolve(directory, "gs.js")));
  return load;
}

export function initialize(load, module) {
  return load({
    instantiateWasm(imports, receiveInstance) {
      const instance = new WebAssembly.Instance(module, imports);
      receiveInstance(instance, module);
      return instance.exports;
    },
  });
}

export function render(gs, pdf) {
  gs.FS.writeFile("input.pdf", pdf);
  const status = gs.callMain([
    "-q", "-dBATCH", "-dNOPAUSE", "-dLastPage=2", "-r144",
    "-sDEVICE=png16m", "-sOutputFile=page-%d.png", "input.pdf",
  ]);
  assert.equal(status, 0, "Ghostscript PDF render failed");
  const names = gs.FS.readdir("/").filter(name => /^page-\d+\.png$/.test(name)).sort();
  assert.ok(names.length, "Ghostscript produced no pages");
  return names.map(name => gs.FS.readFile(name));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const directory = process.argv[2];
  const [load, bytes, pdf] = await Promise.all([
    loadFactory(directory), readWasm(directory), readPdf(fixtures[0]),
  ]);

  // Each trial starts in a new process so V8 cannot reuse the prior trial's module.
  const startCompile = performance.now();
  const module = await WebAssembly.compile(bytes);
  const compileMs = performance.now() - startCompile;

  const startInit = performance.now();
  const gs = await initialize(load, module);
  const initMs = performance.now() - startInit;

  // Exercise the rendering code before timing it. Start the timed render with a
  // fresh instance of the same compiled module and a fresh virtual filesystem.
  render(gs, pdf);
  const warmed = await initialize(load, module);
  const startRender = performance.now();
  render(warmed, pdf);
  const renderMs = performance.now() - startRender;
  process.stdout.write(JSON.stringify({ variant: basename(directory), compileMs, initMs, renderMs }));
}
