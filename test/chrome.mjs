import assert from "node:assert/strict";
import test from "node:test";
import { openChromePage } from "./chrome-helpers.mjs";
import { runChromePdfWorkload } from "./chrome-pdf-workloads.mjs";
import { letterAt300Dpi, pdfExamples } from "./pdf-raster.mjs";

async function compareRenders(t, page, { name, dpi, dimensions, rewrite = false }) {
  let reference;
  for (const inline of [false, true]) {
    const mode = inline ? "Preloaded wasmBinary" : "Adjacent gs.wasm";
    t.diagnostic(mode);
    const result = await page.evaluate(async ({ name, dpi, rewrite, inline, mode }) => {
      const { default: load } = await import("/gs.js");
      const { countPixels } = await import("/pdf-raster.mjs");

      async function fetchBytes(path) {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`Failed to fetch ${path}: ${response.status}`);
        return response.arrayBuffer();
      }

      const wasmBinary = inline ? await fetchBytes("/gs.wasm") : undefined;
      async function convert(input, data, device, output, options) {
        const gs = await load(inline ? { wasmBinary, locateFile: () => "/missing.wasm" } : {});
        gs.FS.writeFile(input, data);
        const status = gs.callMain([
          "-q", "-dBATCH", "-dNOPAUSE", `-sDEVICE=${device}`,
          ...options, `-sOutputFile=${output}`, input,
        ]);
        if (status !== 0) throw new Error(`${name} (${mode}): ${device} exited with status ${status}`);
        return gs.FS.readFile(output);
      }

      const source = new Uint8Array(await fetchBytes(`/examples/${name}`));
      const pdf = rewrite
        ? await convert("input.pdf", source, "pdfwrite", "copy.pdf", ["-dPDFSETTINGS=/ebook"])
        : source;
      const png = await convert(
        rewrite ? "copy.pdf" : name, pdf, "png16m", "page.png", ["-dFirstPage=1", "-dLastPage=1", `-r${dpi}`],
      );
      const bitmap = await createImageBitmap(new Blob([png], { type: "image/png" }));
      const { width, height } = bitmap;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d");
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const { data } = context.getImageData(0, 0, width, height);
      // Compare all decoded RGBA bytes without serializing them through Playwright.
      const digest = await crypto.subtle.digest("SHA-256", data);
      return { width, height, ...countPixels(data), digest: Array.from(new Uint8Array(digest)) };
    }, { name, dpi, rewrite, inline, mode });

    assert.deepEqual([result.width, result.height], dimensions, `${mode}: unexpected dimensions`);
    const minPixels = dpi === 300 ? 1000 : 0;
    assert.ok(result.dark > minPixels && result.light > minPixels, `${mode}: expected dark and light pixels`);
    if (dpi === 300) assert.ok(result.chromatic > minPixels, `${mode}: expected chromatic content`);
    if (reference) assert.deepEqual(result.digest, reference, "loading modes rendered different pixels");
    reference = result.digest;
  }
}

test("Chrome renders PDFs with either WASM loading mode", { timeout: 60_000 }, async (t) => {
  const rewriteExample = "text_graphic_image.pdf";
  const examples = pdfExamples.filter(({ chrome }) => chrome);
  const names = new Set([rewriteExample, ...examples.map(({ name }) => name)]);
  const routes = [
    ["/pdf-raster.mjs", { contentType: "text/javascript", path: "test/pdf-raster.mjs" }],
    ...[...names].map((name) => [
      `/examples/${name}`, { contentType: "application/pdf", path: `ghostpdl/examples/${name}` },
    ]),
  ];
  const page = await openChromePage(t, routes);

  await t.test("rewrites and renders a PDF at 72 dpi", (t) =>
    compareRenders(t, page, {
      name: rewriteExample, dpi: 72, dimensions: [612, 792], rewrite: true,
    }));
  for (const { name } of examples) {
    await t.test(`renders the first page of ${name} at 300 dpi`, (t) =>
      compareRenders(t, page, { name, dpi: 300, dimensions: letterAt300Dpi }));
  }
});

test("substitutes, rewrites, redraws and extracts Japanese text in Chrome", { timeout: 60_000 }, async (t) => {
  await runChromePdfWorkload(t);
});
