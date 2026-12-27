import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright-core";
import { PNG } from "pngjs";

test("Chrome rewrites and renders a PDF with either WASM loading mode", { timeout: 60_000 }, async (t) => {
  const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true });
  t.after(() => browser.close());
  t.diagnostic(`Chrome ${browser.version()}`);

  const page = await browser.newPage();
  const origin = "https://ghostscript.test";
  const routes = new Map([
    ["/", { contentType: "text/html", body: "<!doctype html><title>Ghostscript</title>" }],
    ["/gs.js", { contentType: "text/javascript", path: "dist/gs.js" }],
    ["/gs.wasm", { contentType: "application/wasm", path: "dist/gs.wasm" }],
    ["/sample.pdf", { contentType: "application/pdf", path: "ghostpdl/examples/text_graphic_image.pdf" }],
  ]);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    const response = url.origin === origin && routes.get(url.pathname);
    return response ? route.fulfill(response) : route.abort();
  });
  await page.goto(origin);

  let reference;
  for (const inline of [false, true]) {
    t.diagnostic(inline ? "Preloaded wasmBinary" : "Adjacent gs.wasm");
    const bytes = await page.evaluate(async (inline) => {
      const { default: load } = await import("/gs.js");
      const wasmBinary = inline ? await fetch("/gs.wasm").then(r => r.arrayBuffer()) : undefined;
      async function convert(input, data, device, output, options) {
        const gs = await load(inline ? { wasmBinary, locateFile: () => "/missing.wasm" } : {});
        gs.FS.writeFile(input, data);
        const status = gs.callMain([
          "-q", "-dBATCH", "-dNOPAUSE", `-sDEVICE=${device}`,
          ...options, `-sOutputFile=${output}`, input,
        ]);
        if (status !== 0) throw new Error(`${device} failed with status ${status}`);
        return gs.FS.readFile(output);
      }
      const sample = new Uint8Array(await fetch("/sample.pdf").then(r => r.arrayBuffer()));
      const pdf = await convert("input.pdf", sample, "pdfwrite", "copy.pdf", ["-dPDFSETTINGS=/ebook"]);
      const png = await convert("copy.pdf", pdf, "png16m", "page.png", ["-dLastPage=1", "-r72"]);
      return Array.from(png);
    }, inline);
    const { width, height, data } = PNG.sync.read(Buffer.from(bytes));
    assert.deepEqual([width, height], [612, 792]);
    assert.ok(data.some((v, i) => i % 4 === 0 && v < 100) &&
      data.some((v, i) => i % 4 === 0 && v > 240), "expected both dark and light pixels");
    if (reference) assert.ok(data.equals(reference), "loading modes rendered different pixels");
    reference = data;
  }
});
